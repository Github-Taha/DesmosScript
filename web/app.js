import { compile } from '../src/index.js';
import { DESMOS_API_KEY, DESMOS_API_VERSION } from './config.js';

const $ = (id) => document.getElementById(id);

const els = {
  editor: $('editor'),
  gutter: $('gutter'),
  cursorPos: $('cursorPos'),
  exampleSelect: $('exampleSelect'),
  resetBtn: $('resetBtn'),
  status: $('status'),
  statusText: $('statusText'),
  statusSub: $('statusSub'),
  copyAllBtn: $('copyAllBtn'),
  copyAllLabel: $('copyAllLabel'),
  outputList: $('outputList'),
  emptyState: $('emptyState'),
  emptyTitle: $('emptyTitle'),
  emptyText: $('emptyText'),
  errorPanel: $('errorPanel'),
  outputScroll: $('outputScroll'),
  lineCount: $('lineCount'),
  guideBtn: $('guideBtn'),
  guideCloseBtn: $('guideCloseBtn'),
  guideDrawer: $('guideDrawer'),
  drawerBackdrop: $('drawerBackdrop'),
  toast: $('toast'),
  graphPane: document.querySelector('.graph-pane'),
  graphStatusText: $('graphStatusText'),
  graphResetBtn: $('graphResetBtn'),
  graphTickerBtn: $('graphTickerBtn'),
  graphTickerLabel: $('graphTickerLabel'),
  graphFullBtn: $('graphFullBtn'),
  graphFullLabel: $('graphFullLabel'),
  desmosGraph: $('desmosGraph'),
  graphLoading: $('graphLoading'),
  graphError: $('graphError'),
  graphErrorText: $('graphErrorText'),
  graphRetryBtn: $('graphRetryBtn'),
};

const STORAGE_KEY = 'desmoscript.playground.v1';
const FALLBACK_SOURCE = `# Welcome to Desmoscript!
let a = 1
fn parabola(x) = a * x^2

plot y = parabola(x)
`;

let examples = [];
let currentExample = null;
let originalSource = '';
let lastResult = null;
let compileTimer = null;
let copyAllTimer = null;
let lastFocused = null;

// ------------------------------------------------------------------- graph
// The right-hand pane is a real Desmos calculator loaded through the Desmos
// API. Expressions are pushed there whenever the program compiles; if the API
// is unavailable (offline, blocked script, bad key) the rest of the
// playground keeps working and shows a friendly error in the graph pane.

const GRAPH_ID_PREFIX = 'desmoscriptExpr';
let graph = null;
let graphReady = false;
let graphFailed = false;
let graphInitToken = 0;
let plottedCount = 0;
let plottedPlotCount = 0;
let lastPlottedText = null;
let graphTickerApplied = false;
let graphTickerActive = false;
let pseudoFullscreen = false;

// ------------------------------------------------------------------- utils

function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Light syntax colouring for generated LaTeX. Input is escaped first. */
function highlightLatex(latex) {
  const re = /\\(?:left|right)?\\[A-Za-z]+|\\.|[{}]|\^|_/g;
  let out = '';
  let last = 0;
  let m;
  while ((m = re.exec(latex)) !== null) {
    out += escapeHtml(latex.slice(last, m.index));
    const tok = m[0];
    let cls = 'lx-cmd';
    if (tok === '{' || tok === '}') cls = 'lx-brace';
    else if (tok === '^' || tok === '_') cls = 'lx-op';
    out += `<span class="${cls}">${escapeHtml(tok)}</span>`;
    last = m.index + tok.length;
  }
  out += escapeHtml(latex.slice(last));
  return out;
}

let toastTimeout = null;
function showToast(message) {
  els.toast.textContent = message;
  els.toast.classList.add('show');
  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => els.toast.classList.remove('show'), 2200);
}

async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fall through to the legacy path */
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-1000px';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

function saveState() {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ exampleId: currentExample?.id ?? null, source: els.editor.value }),
    );
  } catch {
    /* storage can be unavailable (private mode, file://) — not important */
  }
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.source === 'string') return parsed;
  } catch {
    /* ignore */
  }
  return null;
}

// ------------------------------------------------------------------ gutter

function updateGutter() {
  const value = els.editor.value;
  const count = value.split('\n').length;
  const activeLine = lineColAt(els.editor.selectionStart).line;
  let html = '<div class="gutter-inner">';
  for (let i = 1; i <= count; i++) {
    html += `<div class="gutter-line${i === activeLine ? ' active' : ''}">${i}</div>`;
  }
  html += '</div>';
  els.gutter.innerHTML = html;
  syncGutterScroll();
}

function syncGutterScroll() {
  const inner = els.gutter.firstElementChild;
  if (!inner) return;
  inner.style.transform = `translateY(${-els.editor.scrollTop}px)`;
}

function lineColAt(pos) {
  const value = els.editor.value;
  let line = 1;
  let lineStart = 0;
  for (let i = 0; i < pos; i++) {
    if (value.charCodeAt(i) === 10) {
      line++;
      lineStart = i + 1;
    }
  }
  return { line, col: pos - lineStart + 1, lineStart };
}

function updateCursor() {
  const { line, col } = lineColAt(els.editor.selectionStart);
  els.cursorPos.textContent = `Ln ${line}, Col ${col}`;
  const lines = els.gutter.querySelectorAll('.gutter-line');
  lines.forEach((el, idx) => el.classList.toggle('active', idx + 1 === line));
}

function jumpToLine(lineNumber) {
  const text = els.editor.value;
  if (!Number.isFinite(lineNumber) || lineNumber < 1) return;
  const lines = text.split('\n');
  const target = Math.min(lineNumber, lines.length);
  let offset = 0;
  for (let i = 0; i < target - 1; i++) offset += lines[i].length + 1;
  const end = offset + lines[target - 1].length;
  els.editor.focus();
  els.editor.setSelectionRange(offset, end);
  const lineHeight = 22;
  els.editor.scrollTop = Math.max(0, (target - 1) * lineHeight - 70);
  syncGutterScroll();
  updateCursor();
}

// ----------------------------------------------------------------- compile

function scheduleCompile() {
  clearTimeout(compileTimer);
  compileTimer = setTimeout(runCompile, 90);
}

function runCompile() {
  clearTimeout(compileTimer);
  const source = els.editor.value;
  const result = compile(source);
  lastResult = result;
  renderResult(result, source);
  saveState();
}

function setStatus(kind, text, sub = '') {
  els.status.className = `status status-${kind}`;
  els.statusText.textContent = text;
  els.statusSub.textContent = sub;
}

function renderResult(result, source) {
  const selection = { start: els.editor.selectionStart, end: els.editor.selectionEnd };

  if (!result.ok) {
    const err = result.errors[0];
    setStatus('error', 'Error', err.line != null ? `Line ${err.line}, column ${err.col ?? 1}` : '');
    showError(err, source);
    els.outputList.hidden = true;
    els.outputList.innerHTML = '';
    els.emptyState.hidden = true;
    els.lineCount.textContent = '';
    els.copyAllBtn.disabled = true;
    els.copyAllLabel.textContent = 'Copy all equations';
    els.outputScroll.scrollTop = 0;
    void selection;
    refreshGraphStatus();
    return;
  }

  els.errorPanel.hidden = true;
  els.errorPanel.innerHTML = '';

  const lines = result.lines;
  if (lines.length === 0) {
    const blank = source.trim() === '';
    setStatus('empty', 'Empty', '');
    els.emptyTitle.textContent = blank ? 'Start writing Desmoscript' : 'Nothing to plot yet';
    els.emptyText.textContent = blank
      ? 'Add a let, fn, or plot statement on the left. Every line on the right is one expression you can paste into Desmos.'
      : 'Comments compile to nothing. Add a let, fn, or plot statement to see Desmos equations here.';
    els.emptyState.hidden = false;
    els.outputList.hidden = true;
    els.outputList.innerHTML = '';
    els.lineCount.textContent = '0 expressions';
    els.copyAllBtn.disabled = true;
    els.copyAllLabel.textContent = 'Copy all equations';
    syncGraph(result);
    return;
  }

  setStatus('ok', 'Compiled', `${lines.length} expression${lines.length === 1 ? '' : 's'}`);
  els.emptyState.hidden = true;
  els.outputList.hidden = false;
  els.copyAllBtn.disabled = false;
  els.copyAllLabel.textContent = 'Copy all equations';
  els.copyAllBtn.classList.remove('is-copied');
  els.lineCount.textContent = `${lines.length} line${lines.length === 1 ? '' : 's'}`;

  const frag = document.createDocumentFragment();
  lines.forEach((line, i) => {
    const li = document.createElement('li');
    li.className = `out-row kind-${line.kind}`;
    li.dataset.index = String(i);

    const numBtn = document.createElement('button');
    numBtn.type = 'button';
    numBtn.className = 'line-no';
    numBtn.title = 'Copy this expression';
    numBtn.setAttribute('aria-label', `Copy expression ${i + 1}`);
    numBtn.textContent = String(i + 1);

    const main = document.createElement('div');
    main.className = 'line-main';
    const code = document.createElement('code');
    code.className = 'latex';
    code.innerHTML = highlightLatex(line.latex);
    main.appendChild(code);

    const meta = document.createElement('div');
    meta.className = 'line-meta';
    const pill = document.createElement('span');
    pill.className = 'kind-pill';
    pill.textContent = line.kind === 'let' ? 'Value' : line.kind === 'fn' ? 'Function' : line.kind === 'helper' ? 'Helper' : 'Plot';
    meta.appendChild(pill);

    const note = document.createElement('span');
    note.className = 'line-note';
    note.textContent = line.kind === 'plot' ? 'graph expression' : line.note;
    meta.appendChild(note);

    const srcBtn = document.createElement('button');
    srcBtn.type = 'button';
    srcBtn.className = 'source-link';
    srcBtn.textContent = `line ${line.sourceLine}`;
    srcBtn.title = 'Jump to the source line';
    srcBtn.addEventListener('click', () => jumpToLine(line.sourceLine));
    meta.appendChild(srcBtn);
    main.appendChild(meta);

    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'copy-one';
    copyBtn.title = 'Copy this expression';
    copyBtn.setAttribute('aria-label', `Copy expression ${i + 1}`);
    copyBtn.innerHTML =
      '<svg viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="7" y="7" width="9" height="9" rx="1.8"/><path d="M13 7V5.8A1.8 1.8 0 0 0 11.2 4H5.8A1.8 1.8 0 0 0 4 5.8v5.4A1.8 1.8 0 0 0 5.8 13H7"/></svg>';

    const onCopy = async () => {
      const ok = await copyText(line.latex);
      if (!ok) {
        showToast('Could not copy — select the text and copy it manually.');
        return;
      }
      copyBtn.classList.add('is-copied');
      copyBtn.innerHTML =
        '<svg viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m4.5 10.5 3.6 3.6 7.4-8"/></svg>';
      setTimeout(() => {
        copyBtn.classList.remove('is-copied');
        copyBtn.innerHTML =
          '<svg viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="7" y="7" width="9" height="9" rx="1.8"/><path d="M13 7V5.8A1.8 1.8 0 0 0 11.2 4H5.8A1.8 1.8 0 0 0 4 5.8v5.4A1.8 1.8 0 0 0 5.8 13H7"/></svg>';
      }, 1400);
      showToast(`Copied expression ${i + 1} of ${lines.length}`);
    };
    copyBtn.addEventListener('click', onCopy);
    numBtn.addEventListener('click', onCopy);

    li.append(numBtn, main, copyBtn);
    frag.appendChild(li);
  });

  els.outputList.replaceChildren(frag);
  els.outputScroll.scrollTop = 0;
  els.editor.setSelectionRange(selection.start, selection.end);
  syncGraph(result);
}

function showError(err, source) {
  const panel = els.errorPanel;
  panel.innerHTML = '';

  const title = document.createElement('div');
  title.className = 'error-title';
  title.innerHTML =
    '<svg viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="10" cy="10" r="7.2"/><path d="M10 6.2v4.6M10 13.7v.2"/></svg>';
  title.append(`Compile error${err.code ? ` · ${err.code}` : ''}`);
  panel.appendChild(title);

  const message = document.createElement('p');
  message.className = 'error-message';
  message.textContent = err.message;
  panel.appendChild(message);

  const where = document.createElement('div');
  where.className = 'error-where';
  where.textContent = err.line != null ? `Line ${err.line}, column ${err.col ?? 1}` : 'Source location unavailable';
  panel.appendChild(where);

  if (err.line != null) {
    const lines = String(source).split('\n');
    const text = lines[err.line - 1];
    if (text !== undefined) {
      const pre = document.createElement('pre');
      pre.className = 'error-code';
      const col = Math.max(1, err.col ?? 1);
      const codeLine = `${String(err.line).padStart(3, ' ')} | ${text}`;
      const before = document.createTextNode(`${codeLine}\n${' '.repeat(3)} | ${' '.repeat(col - 1)}`);
      const caret = document.createElement('span');
      caret.className = 'caret';
      caret.textContent = '^';
      pre.append(before, caret);
      panel.appendChild(pre);
    }
  }

  panel.hidden = false;
}

// ----------------------------------------------------------------- copy all

async function copyAll() {
  if (!lastResult || !lastResult.ok || lastResult.lines.length === 0) return;
  const count = lastResult.lines.length;
  const ok = await copyText(lastResult.text);
  if (!ok) {
    showToast('Could not copy — select the equations and copy them manually.');
    return;
  }
  els.copyAllBtn.classList.add('is-copied');
  els.copyAllLabel.textContent = 'Copied!';
  showToast(`Copied ${count} expression${count === 1 ? '' : 's'} — paste into Desmos`);
  clearTimeout(copyAllTimer);
  copyAllTimer = setTimeout(() => {
    els.copyAllBtn.classList.remove('is-copied');
    els.copyAllLabel.textContent = 'Copy all equations';
  }, 1700);
}

// ------------------------------------------------------------------- graph

function getDesmosApiKey() {
  try {
    const override = new URLSearchParams(window.location.search).get('apiKey');
    if (override && override.trim()) return override.trim();
  } catch {
    /* ignore malformed query strings */
  }
  return DESMOS_API_KEY;
}

function setGraphUi(state, text) {
  els.graphPane.classList.toggle('is-ready', state === 'ready');
  els.graphPane.classList.toggle('is-error', state === 'error');
  els.graphStatusText.textContent = text;
  els.graphStatusText.title = text;
  els.graphResetBtn.disabled = !graphReady;
}

function isTickerPlaying() {
  return Boolean(
    graph &&
      graphReady &&
      graph.controller &&
      typeof graph.controller.getTickerPlaying === 'function' &&
      graph.controller.getTickerPlaying(),
  );
}

function updateTickerButton() {
  const visible = Boolean(graphTickerActive && graph && graphReady);
  els.graphTickerBtn.hidden = !visible;
  els.graphTickerBtn.disabled = !visible;
  const playing = visible && isTickerPlaying();
  els.graphTickerBtn.classList.toggle('is-playing', playing);
  els.graphTickerBtn.setAttribute('aria-pressed', String(playing));
  const label = playing ? 'Pause ticker' : 'Run ticker';
  els.graphTickerBtn.title = label;
  els.graphTickerBtn.setAttribute('aria-label', label);
  els.graphTickerLabel.textContent = label;
}

function toggleGraphTicker() {
  if (!graph || !graphReady || !graphTickerActive) return;
  const controller = graph.controller;
  if (!controller || typeof controller.dispatch !== 'function') return;
  try {
    controller.dispatch({ type: 'toggle-ticker' });
  } catch (err) {
    console.warn('Desmoscript: could not toggle the ticker', err);
  }
  updateTickerButton();
  refreshGraphStatus();
}

function refreshGraphStatus() {
  if (graphFailed) {
    setGraphUi('error', 'Graph unavailable');
    return;
  }
  if (!graphReady) {
    setGraphUi('loading', 'Loading…');
    return;
  }
  if (lastResult && lastResult.ok) {
    const ticker = lastResult.ticker;
    const tickerText = ticker ? ` · ticker ${isTickerPlaying() ? 'running' : 'paused'}` : '';
    setGraphUi(
      'ready',
      (plottedPlotCount > 0
        ? `${plottedPlotCount} plot${plottedPlotCount === 1 ? '' : 's'} drawn`
        : 'Nothing to plot yet') + tickerText,
    );
    return;
  }
  setGraphUi(
    'ready',
    plottedPlotCount > 0 ? 'Showing last valid graph' : 'Waiting for valid code',
  );
}

// ------------------------------------------------------- graph fullscreen

function isGraphFullscreen() {
  return document.fullscreenElement === els.graphPane || pseudoFullscreen;
}

function resizeGraphSoon() {
  if (!graph) return;
  requestAnimationFrame(() => {
    try {
      if (typeof graph.resize === 'function') graph.resize();
    } catch (err) {
      console.warn('Desmoscript: could not resize graph', err);
    }
  });
}

function updateFullscreenUi() {
  const active = isGraphFullscreen();
  els.graphFullBtn.classList.toggle('is-fullscreen', active);
  els.graphFullBtn.setAttribute('aria-pressed', String(active));
  const text = active ? 'Exit fullscreen' : 'Fullscreen';
  const title = active ? 'Exit fullscreen' : 'Fullscreen graph';
  els.graphFullLabel.textContent = text;
  els.graphFullBtn.title = title;
  els.graphFullBtn.setAttribute('aria-label', title);
  if (els.graphPane.classList.contains('is-pseudo-fullscreen') !== pseudoFullscreen) {
    els.graphPane.classList.toggle('is-pseudo-fullscreen', pseudoFullscreen);
  }
  document.body.classList.toggle('has-faux-fullscreen', pseudoFullscreen);
  resizeGraphSoon();
}

function setPseudoFullscreen(active) {
  pseudoFullscreen = active;
  updateFullscreenUi();
}

async function toggleGraphFullscreen() {
  if (document.fullscreenElement === els.graphPane) {
    try {
      await document.exitFullscreen();
    } catch (err) {
      console.warn('Desmoscript: could not leave fullscreen', err);
    }
    updateFullscreenUi();
    return;
  }
  if (pseudoFullscreen) {
    setPseudoFullscreen(false);
    return;
  }
  const request = els.graphPane.requestFullscreen || els.graphPane.webkitRequestFullscreen;
  if (typeof request === 'function' && document.fullscreenEnabled !== false) {
    try {
      await request.call(els.graphPane, { navigationUI: 'hide' });
      updateFullscreenUi();
      return;
    } catch (err) {
      console.warn('Desmoscript: native fullscreen unavailable, using overlay', err);
    }
  }
  setPseudoFullscreen(true);
}

function isValidView(view) {
  return (
    view &&
    ['left', 'right', 'bottom', 'top'].every((key) => Number.isFinite(view[key])) &&
    view.left < view.right &&
    view.bottom < view.top
  );
}

function fitDefaultView() {
  if (!graph) return;
  try {
    // Examples can specify a comfortable viewport in manifest.json.
    if (currentExample && isValidView(currentExample.view)) {
      const { left, right, bottom, top } = currentExample.view;
      graph.setMathBounds({ left, right, bottom, top });
      return;
    }
    const width = els.desmosGraph.clientWidth || 1;
    const height = els.desmosGraph.clientHeight || 1;
    const half = 10;
    if (width >= height) {
      const halfX = (half * width) / height;
      graph.setMathBounds({ left: -halfX, right: halfX, bottom: -half, top: half });
    } else {
      const halfY = (half * height) / width;
      graph.setMathBounds({ left: -half, right: half, bottom: -halfY, top: half });
    }
  } catch (err) {
    console.warn('Desmoscript: could not reset graph view', err);
  }
}

function loadDesmosScript(apiKey) {
  return new Promise((resolve, reject) => {
    if (window.Desmos && typeof window.Desmos.Calculator === 'function') {
      resolve();
      return;
    }
    document.querySelectorAll('script[data-desmos-api]').forEach((node) => node.remove());
    const script = document.createElement('script');
    const version = encodeURIComponent(DESMOS_API_VERSION);
    script.src = `https://www.desmos.com/api/${version}/calculator.js?apiKey=${encodeURIComponent(apiKey)}`;
    script.async = true;
    script.dataset.desmosApi = 'true';

    let settled = false;
    const finish = (fn, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      fn(value);
    };
    const timer = setTimeout(() => {
      script.remove();
      finish(reject, new Error('The Desmos API took too long to load.'));
    }, 20000);

    script.addEventListener('load', () => {
      if (window.Desmos && typeof window.Desmos.Calculator === 'function') {
        finish(resolve);
      } else {
        script.remove();
        finish(reject, new Error('The Desmos API loaded but did not initialize.'));
      }
    });
    script.addEventListener('error', () => {
      script.remove();
      finish(reject, new Error('Could not download the Desmos API script.'));
    });
    document.head.appendChild(script);
  });
}

function showGraphError() {
  graphFailed = true;
  els.graphLoading.hidden = true;
  els.graphError.hidden = false;
  els.graphStatusText.textContent = 'Graph unavailable';
  els.graphStatusText.title = 'Graph unavailable';
  els.graphResetBtn.disabled = true;
  els.graphPane.classList.remove('is-ready');
  els.graphPane.classList.add('is-error');
  updateTickerButton();
}

async function initGraph() {
  const token = ++graphInitToken;
  graphFailed = false;
  graphReady = false;
  els.graphError.hidden = true;
  els.graphLoading.hidden = false;
  setGraphUi('loading', 'Loading…');

  try {
    await loadDesmosScript(getDesmosApiKey());
    if (token !== graphInitToken) return;

    if (!graph) {
      graph = new window.Desmos.Calculator(els.desmosGraph, {
        expressions: false,
        keypad: false,
        settingsMenu: false,
        zoomButtons: true,
        graphpaper: true,
        border: false,
        actions: true,
      });
      // Handy for debugging in the browser console.
      els.desmosGraph._calculator = graph;
    }

    graphReady = true;
    els.graphLoading.hidden = true;
    els.graphResetBtn.disabled = false;
    plottedCount = 0;
    plottedPlotCount = 0;
    lastPlottedText = null;
    graphTickerApplied = false;
    graphTickerActive = false;
    fitDefaultView();
    if (lastResult && lastResult.ok) syncGraph(lastResult);
    refreshGraphStatus();
  } catch (err) {
    if (token !== graphInitToken) return;
    console.warn('Desmoscript: live graph unavailable', err);
    showGraphError();
  }
}

function removeGraphExpression(index) {
  const id = `${GRAPH_ID_PREFIX}${index}`;
  try {
    if (typeof graph.removeExpression === 'function') {
      graph.removeExpression({ id });
    } else if (typeof graph.setExpression === 'function') {
      graph.setExpression({ id, latex: '' });
    }
  } catch (err) {
    console.warn('Desmoscript: could not remove graph expression', err);
  }
}

function applyTicker(result) {
  if (!graph || !graphReady) return;
  const ticker = result && result.ok ? result.ticker : null;
  let state;
  try {
    state = graph.getState();
  } catch (err) {
    console.warn('Desmoscript: could not read graph state for the ticker', err);
    return;
  }
  if (!state || !state.expressions) return;

  if (ticker) {
    state.expressions.ticker = {
      handlerLatex: ticker.handlerLatex,
      minStepLatex: ticker.minStepLatex,
      playing: Boolean(ticker.playing),
      open: false,
    };
    try {
      graph.setState(state);
      graphTickerApplied = true;
      graphTickerActive = true;
    } catch (err) {
      console.warn('Desmoscript: could not update the ticker', err);
    }
  } else if (graphTickerApplied || state.expressions.ticker) {
    delete state.expressions.ticker;
    try {
      graph.setState(state);
      graphTickerApplied = false;
      graphTickerActive = false;
    } catch (err) {
      console.warn('Desmoscript: could not clear the ticker', err);
    }
  }
  updateTickerButton();
}

function syncGraph(result) {
  if (!graph || !graphReady) return;
  if (!result || !result.ok) {
    refreshGraphStatus();
    return;
  }
  const tickerPart = result.ticker ? JSON.stringify(result.ticker) : '';
  const signature = `${result.text}\n---ticker---\n${tickerPart}`;
  if (signature === lastPlottedText) {
    refreshGraphStatus();
    return;
  }
  const lines = result.lines;
  try {
    // Shorter programs can't leave stale expressions behind.
    for (let i = lines.length; i < plottedCount; i++) removeGraphExpression(i);
    if (lines.length > 0) {
      // Definitions stay in the calculator so plots can use them, but only
      // `plot` statements are drawn. Otherwise Desmos would also sketch every
      // function definition and internal helper as an extra curve.
      graph.setExpressions(
        lines.map((line, i) => ({
          id: `${GRAPH_ID_PREFIX}${i}`,
          latex: line.latex,
          hidden: line.kind === 'fn' || line.kind === 'helper',
        })),
      );
    }
    plottedCount = lines.length;
    plottedPlotCount = lines.filter((line) => line.kind === 'plot').length;
    lastPlottedText = signature;
  } catch (err) {
    console.warn('Desmoscript: could not update graph', err);
  }
  applyTicker(result);
  refreshGraphStatus();
}

// ------------------------------------------------------------------ examples

async function loadExamples() {
  try {
    const res = await fetch('../examples/manifest.json', { cache: 'no-cache' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    examples = Array.isArray(data.examples) ? data.examples : [];
  } catch (err) {
    console.warn('Desmoscript: could not load examples', err);
    examples = [];
  }
  els.exampleSelect.innerHTML = '';
  for (const ex of examples) {
    const opt = document.createElement('option');
    opt.value = ex.id;
    opt.textContent = ex.title;
    if (ex.blurb) opt.title = ex.blurb;
    els.exampleSelect.appendChild(opt);
  }
}

async function fetchExampleSource(ex) {
  const res = await fetch(`../examples/${ex.file}`, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}

function fillExampleSelect(id) {
  if (!examples.some((e) => e.id === id)) return;
  els.exampleSelect.value = id;
}

async function selectExample(ex, { force = false } = {}) {
  if (!ex) {
    setEditorSource(FALLBACK_SOURCE);
    originalSource = FALLBACK_SOURCE;
    currentExample = null;
    runCompile();
    if (graphReady) fitDefaultView();
    return;
  }
  let text;
  try {
    text = await fetchExampleSource(ex);
  } catch (err) {
    showToast(`Could not load example: ${ex.title}`);
    return;
  }
  currentExample = ex;
  originalSource = text;
  fillExampleSelect(ex.id);
  setEditorSource(text.trimEnd() + '\n');
  if (force) els.editor.scrollTop = 0;
  runCompile();
  if (graphReady) fitDefaultView();
}

function setEditorSource(text) {
  els.editor.value = text;
  els.editor.scrollTop = 0;
  els.editor.setSelectionRange(0, 0);
  updateGutter();
  updateCursor();
}

async function onExampleChange() {
  const ex = examples.find((e) => e.id === els.exampleSelect.value);
  if (!ex) return;
  if (currentExample && ex.id === currentExample.id) return;
  await selectExample(ex, { force: true });
}

function resetExample() {
  if (!currentExample) {
    setEditorSource(FALLBACK_SOURCE);
    runCompile();
    showToast('Editor reset');
    return;
  }
  setEditorSource(originalSource.trimEnd() + '\n');
  runCompile();
  els.editor.focus();
  showToast(`Restored “${currentExample.title}”`);
}

// -------------------------------------------------------------- editor keys

function insertTextAtCursor(text) {
  const ok = document.execCommand && document.execCommand('insertText', false, text);
  if (!ok) {
    const start = els.editor.selectionStart;
    const end = els.editor.selectionEnd;
    els.editor.setRangeText(text, start, end, 'end');
    els.editor.dispatchEvent(new Event('input', { bubbles: true }));
  }
}

function getSelectedLineRange() {
  const value = els.editor.value;
  const start = value.lastIndexOf('\n', els.editor.selectionStart - 1) + 1;
  let end = value.indexOf('\n', els.editor.selectionEnd);
  if (end === -1) end = value.length;
  return { start, end };
}

function indentSelection(outdent = false) {
  const value = els.editor.value;
  const selStart = els.editor.selectionStart;
  const selEnd = els.editor.selectionEnd;
  const { start, end } = getSelectedLineRange();
  const segment = value.slice(start, end);
  const lines = segment.split('\n');
  let removedFirst = 0;
  let deltaBeforeSel = 0;
  let deltaTotal = 0;

  const changed = lines.map((line, idx) => {
    let next = line;
    if (outdent) {
      const m = /^ {1,2}/.exec(line);
      const n = m ? m[0].length : 0;
      next = line.slice(n);
      if (idx === 0) removedFirst = n;
      deltaBeforeSel -= n;
      deltaTotal -= n;
    } else {
      next = `  ${line}`;
      deltaTotal += 2;
      if (idx === 0) deltaBeforeSel += 2;
    }
    return next;
  });

  const replacement = changed.join('\n');
  els.editor.setSelectionRange(start, end);
  insertTextAtCursor(replacement);

  if (selStart === selEnd) {
    const pos = Math.max(start, selStart + deltaBeforeSel);
    els.editor.setSelectionRange(pos, pos);
  } else {
    const nextStart = Math.max(start, selStart + deltaBeforeSel);
    const nextEnd = Math.max(nextStart, selEnd + deltaTotal);
    els.editor.setSelectionRange(nextStart, nextEnd);
  }
  updateGutter();
  updateCursor();
}

function onEditorKeyDown(e) {
  const editor = els.editor;

  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
    e.preventDefault();
    runCompile();
    showToast('Compiled');
    return;
  }

  if (e.key === 'Tab') {
    e.preventDefault();
    if (e.shiftKey) {
      indentSelection(true);
    } else {
      const selStart = editor.selectionStart;
      const selEnd = editor.selectionEnd;
      if (selStart !== selEnd && editor.value.slice(selStart, selEnd).includes('\n')) {
        indentSelection(false);
      } else {
        insertTextAtCursor('  ');
      }
    }
    return;
  }

  if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) {
    const { lineStart } = lineColAt(editor.selectionStart);
    const before = editor.value.slice(lineStart, editor.selectionStart);
    const indentMatch = /^[ \t]*/.exec(before);
    let indent = indentMatch ? indentMatch[0] : '';
    if (/\{\s*$/.test(before.trimEnd())) indent += '  ';
    e.preventDefault();
    insertTextAtCursor(`\n${indent}`);
    return;
  }
}

// -------------------------------------------------------------------- drawer

function openGuide() {
  lastFocused = document.activeElement;
  els.guideDrawer.classList.add('open');
  els.guideDrawer.setAttribute('aria-hidden', 'false');
  els.drawerBackdrop.hidden = false;
  document.body.style.overflow = 'hidden';
  els.guideCloseBtn.focus();
}

function closeGuide() {
  if (!els.guideDrawer.classList.contains('open')) return;
  els.guideDrawer.classList.remove('open');
  els.guideDrawer.setAttribute('aria-hidden', 'true');
  els.drawerBackdrop.hidden = true;
  document.body.style.overflow = '';
  if (lastFocused && typeof lastFocused.focus === 'function') lastFocused.focus();
  lastFocused = null;
}

// ----------------------------------------------------------------- init

function wireEvents() {
  els.editor.addEventListener('input', () => {
    updateGutter();
    updateCursor();
    scheduleCompile();
  });
  els.editor.addEventListener('keydown', onEditorKeyDown);
  els.editor.addEventListener('scroll', syncGutterScroll, { passive: true });
  els.editor.addEventListener('click', updateCursor);
  els.editor.addEventListener('keyup', updateCursor);
  els.editor.addEventListener('select', updateCursor);
  els.editor.addEventListener('focus', updateCursor);

  els.exampleSelect.addEventListener('change', onExampleChange);
  els.resetBtn.addEventListener('click', resetExample);
  els.copyAllBtn.addEventListener('click', copyAll);
  els.graphResetBtn.addEventListener('click', fitDefaultView);
  els.graphTickerBtn.addEventListener('click', toggleGraphTicker);
  els.graphFullBtn.addEventListener('click', toggleGraphFullscreen);
  els.graphRetryBtn.addEventListener('click', initGraph);
  document.addEventListener('fullscreenchange', updateFullscreenUi);

  if (typeof ResizeObserver !== 'undefined') {
    let resizeRaf = 0;
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(resizeRaf);
      resizeRaf = requestAnimationFrame(() => {
        if (!graph) return;
        try {
          if (typeof graph.resize === 'function') graph.resize();
        } catch (err) {
          console.warn('Desmoscript: could not resize graph', err);
        }
      });
    });
    observer.observe(els.desmosGraph);
  }

  els.guideBtn.addEventListener('click', openGuide);
  els.guideCloseBtn.addEventListener('click', closeGuide);
  els.drawerBackdrop.addEventListener('click', closeGuide);

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (els.guideDrawer.classList.contains('open')) {
        e.preventDefault();
        closeGuide();
      } else if (pseudoFullscreen) {
        e.preventDefault();
        setPseudoFullscreen(false);
      }
    }
    // Focus trap for the guide drawer.
    if (e.key === 'Tab' && els.guideDrawer.classList.contains('open')) {
      const focusable = els.guideDrawer.querySelectorAll(
        'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
      );
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  });

  // Make the docs links in the guide open in a new tab.
  els.guideDrawer.querySelectorAll('a[href^="http"]').forEach((a) => {
    a.target = '_blank';
    a.rel = 'noopener';
  });
}

async function init() {
  wireEvents();
  // Start loading the Desmos API in parallel with examples and the first compile.
  initGraph();
  await loadExamples();

  const saved = loadState();
  let restored = false;
  if (saved && typeof saved.source === 'string') {
    const ex = examples.find((e) => e.id === saved.exampleId) || null;
    currentExample = ex;
    if (ex) {
      try {
        originalSource = await fetchExampleSource(ex);
      } catch {
        originalSource = saved.source;
      }
      fillExampleSelect(ex.id);
    } else {
      originalSource = FALLBACK_SOURCE;
    }
    setEditorSource(saved.source);
    runCompile();
    restored = true;
  }

  if (!restored) {
    if (examples.length > 0) {
      await selectExample(examples[0]);
    } else {
      currentExample = null;
      originalSource = FALLBACK_SOURCE;
      setEditorSource(FALLBACK_SOURCE);
      runCompile();
    }
  }

  if (graphReady) fitDefaultView();
  updateGutter();
  updateCursor();
}

init();
