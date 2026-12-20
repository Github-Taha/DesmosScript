import { compile } from '../src/index.js';
import { BUILTINS, BUILTIN_CONSTANTS, BUILTIN_DOCS, COLOR_BUILTIN_NAMES, SPECIAL_BUILTINS } from '../src/builtins.js';
import { CURRENT_VERSION, VERSIONS, detectVersionDirective, versionLabel } from '../src/versioning.js';
import { DESMOS_API_KEY, DESMOS_API_VERSION } from './config.js';
import { escapeHtml, extractDocstrings, highlightCodeBlocks, highlightSource } from './highlight.js';

const $ = (id) => document.getElementById(id);

const els = {
  editor: $('editor'),
  editorShell: document.querySelector('.editor-shell'),
  gutter: $('gutter'),
  editorHighlightCode: $('editorHighlightCode'),
  autocomplete: $('autocomplete'),
  autocompleteList: $('autocompleteList'),
  autocompleteDoc: $('autocompleteDoc'),
  functionDoc: $('functionDoc'),
  autoCompileToggle: $('autoCompileToggle'),
  wrapToggle: $('wrapToggle'),
  cursorPos: $('cursorPos'),
  loadExampleBtn: $('loadExampleBtn'),
  examplePanel: $('examplePanel'),
  exampleList: $('exampleList'),
  exampleCurrent: $('exampleCurrent'),
  versionSelect: $('versionSelect'),
  importBtn: $('importBtn'),
  exportBtn: $('exportBtn'),
  rerunBtn: $('rerunBtn'),
  importFileInput: $('importFileInput'),
  editorPane: document.querySelector('.editor-pane'),
  outputPane: document.querySelector('.output-pane'),
  minEditorBtn: $('minEditorBtn'),
  minOutputBtn: $('minOutputBtn'),
  minGraphBtn: $('minGraphBtn'),
  restoreEditorBtn: $('restoreEditorBtn'),
  restoreOutputBtn: $('restoreOutputBtn'),
  restoreGraphBtn: $('restoreGraphBtn'),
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
  debugConsole: $('debugConsole'),
  debugConsoleCount: $('debugConsoleCount'),
  debugLogList: $('debugLogList'),
  guideBtn: $('guideBtn'),
  openOutputBtn: $('openOutputBtn'),
  openEditorBtn: $('openEditorBtn'),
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
const SYNC_CHANNEL_NAME = 'desmoscript.playground.sync';
const DEFAULT_DOCUMENT_TITLE = document.title;
const PAGE_PARAMS = new URLSearchParams(window.location.search);
const OUTPUT_MODE = PAGE_PARAMS.get('view') === 'output';
const INITIAL_LINE = Number(PAGE_PARAMS.get('line'));
const FALLBACK_SOURCE = `# Welcome to Desmoscript!
let a = 1
fn parabola(x) = a * x^2

plot y = parabola(x)
`;

if (OUTPUT_MODE) document.body.classList.add('output-mode');

let examples = [];

let editorWrap = false;
let suppressAutocomplete = false;
let autocompleteState = { items: [], index: 0, start: 0, end: 0 };
let caretMirror = null;
let docCacheSource = null;
let docCache = new Map();
let hoverDocWord = null;
let charWidthCache = null;
let currentExample = null;
let currentFileName = 'program.desmo';
let lastResult = null;
let lastValidResult = null;
let compileTimer = null;
let saveTimer = null;
let autoCompile = true;
let compileDirty = false;
let lastCompiledSource = null;
let copyAllTimer = null;
let lastFocused = null;
let syncChannel = null;
let lastBroadcastKey = null;
let selectedVersion = CURRENT_VERSION;
let manualVersion = false;
let lastDirectiveVersion;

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
let lastGraphStyles = new Map();
let graphTickerApplied = false;
let graphTickerActive = false;
let pseudoFullscreen = false;
const GRID_HELPER_PREFIX = 'desmoscriptGridHelper';
let plottedHelperCount = 0;
let gridActive = false;
let lastGridSignature = null;
let graphAspect = null;
let gridApplyRaf = 0;
let colorApplyRaf = 0;
const liveValues = new Map();
const liveWatchScopes = new Map();
const DEFAULT_GRAPH_SETTINGS = {
  showGrid: true,
  showXAxis: true,
  showYAxis: true,
  xAxisArrowMode: 'NONE',
  yAxisArrowMode: 'NONE',
};

// ------------------------------------------------------------------- utils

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

function clampByte(value) {
  return Math.max(0, Math.min(255, Math.round(value)));
}

function hsvBytes(h, s, v) {
  const hue = ((h % 360) + 360) % 360;
  const saturation = Math.max(0, Math.min(100, s)) / 100;
  const value = Math.max(0, Math.min(100, v)) / 100;
  const c = value * saturation;
  const hp = hue / 60;
  const x = c * (1 - Math.abs((hp % 2) - 1));
  let r = 0;
  let g = 0;
  let b = 0;
  switch (Math.floor(hp)) {
    case 0: r = c; g = x; break;
    case 1: r = x; g = c; break;
    case 2: g = c; b = x; break;
    case 3: g = x; b = c; break;
    case 4: r = x; b = c; break;
    default: r = c; b = x;
  }
  const m = value - c;
  return {
    r: clampByte((r + m) * 255),
    g: clampByte((g + m) * 255),
    b: clampByte((b + m) * 255),
  };
}

function rgbHex(color) {
  return `#${[color.r, color.g, color.b].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

function evaluateColorSpec(spec, getNumber) {
  if (!spec) return null;
  const num = (leaf) => {
    const value = getNumber(leaf);
    return Number.isFinite(value) ? value : null;
  };
  if (spec.op === 'rgb') {
    const values = spec.channels.map(num);
    if (values.some((v) => v === null)) return null;
    return {
      r: clampByte(values[0]),
      g: clampByte(values[1]),
      b: clampByte(values[2]),
    };
  }
  if (spec.op === 'hsv') {
    const values = spec.channels.map(num);
    if (values.some((v) => v === null)) return null;
    return hsvBytes(values[0], values[1], values[2]);
  }
  if (spec.op === 'mix') {
    const a = evaluateColorSpec(spec.a, getNumber);
    const b = evaluateColorSpec(spec.b, getNumber);
    const t = num(spec.amount);
    if (!a || !b || t === null) return null;
    return {
      r: clampByte(a.r * (1 - t) + b.r * t),
      g: clampByte(a.g * (1 - t) + b.g * t),
      b: clampByte(a.b * (1 - t) + b.b * t),
    };
  }
  if (spec.op === 'lighten' || spec.op === 'darken') {
    const color = evaluateColorSpec(spec.color, getNumber);
    const amount = num(spec.amount);
    if (!color || amount === null) return null;
    const target = spec.op === 'lighten' ? 255 : 0;
    return {
      r: clampByte(color.r * (1 - amount) + target * amount),
      g: clampByte(color.g * (1 - amount) + target * amount),
      b: clampByte(color.b * (1 - amount) + target * amount),
    };
  }
  return null;
}

function collectColorLeaves(spec, out) {
  if (!spec) return;
  if (spec.op === 'rgb' || spec.op === 'hsv') {
    for (const leaf of spec.channels) out.push(leaf);
    return;
  }
  if (spec.op === 'mix') {
    collectColorLeaves(spec.a, out);
    collectColorLeaves(spec.b, out);
    out.push(spec.amount);
    return;
  }
  if (spec.op === 'lighten' || spec.op === 'darken') {
    collectColorLeaves(spec.color, out);
    out.push(spec.amount);
  }
}

function ensureLiveValue(latex) {
  let entry = liveValues.get(latex);
  if (entry) return entry;
  entry = { helper: null, value: null, listeners: new Map() };
  liveValues.set(latex, entry);
  if (!graph || !graphReady || typeof graph.HelperExpression !== 'function') return entry;
  try {
    const helper = graph.HelperExpression({ latex });
    entry.helper = helper;
    const read = () => {
      const next = helper.numericValue;
      if (typeof next !== 'number' || !Number.isFinite(next)) return;
      if (next === entry.value) return;
      entry.value = next;
      for (const listener of entry.listeners.values()) {
        try {
          listener(next);
        } catch (err) {
          console.warn('Desmoscript: live value listener failed', err);
        }
      }
    };
    read();
    if (typeof helper.observe === 'function') helper.observe('numericValue', read);
  } catch (err) {
    console.warn(`Desmoscript: could not watch ${latex}`, err);
  }
  return entry;
}

function updateLiveWatches(scope, watches) {
  const previous = liveWatchScopes.get(scope) || new Map();
  const next = new Map(watches);
  for (const [key, watch] of previous) {
    const replacement = next.get(key);
    if (replacement && replacement.latex === watch.latex) continue;
    const entry = liveValues.get(watch.latex);
    if (entry) entry.listeners.delete(`${scope}:${key}`);
  }
  for (const [key, watch] of next) {
    const entry = ensureLiveValue(watch.latex);
    entry.listeners.set(`${scope}:${key}`, watch.fn);
  }
  liveWatchScopes.set(scope, next);
}

function liveNumber(latex) {
  const entry = liveValues.get(latex);
  if (!entry || entry.value === null) return null;
  return entry.value;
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

function saveState(compiled = false) {
  // The output tab is a viewer; only the editor tab owns the saved source.
  if (OUTPUT_MODE) return;
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        exampleId: currentExample?.id ?? null,
        fileName: currentFileName,
        source: els.editor.value,
        version: selectedVersion,
        manualVersion,
        autoCompile,
        compiled: Boolean(compiled),
      }),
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

function broadcastSource(source) {
  if (OUTPUT_MODE) return;
  const key = `${source}\n---version---\n${selectedVersion}\n${manualVersion ? 'manual' : 'auto'}`;
  if (key === lastBroadcastKey) return;
  lastBroadcastKey = key;
  if (!syncChannel) return;
  try {
    syncChannel.postMessage({
      type: 'source',
      source,
      version: selectedVersion,
      manualVersion,
    });
  } catch {
    /* the storage fallback still delivers the saved source */
  }
}

function applyRemoteSource(source, version, manual) {
  if (typeof source !== 'string') return;
  let changed = false;
  if (typeof version === 'string' && VERSIONS.some((entry) => entry.version === version)) {
    const nextManual = Boolean(manual);
    if (selectedVersion !== version || manualVersion !== nextManual) {
      setSelectedVersion(version);
      manualVersion = nextManual;
      changed = true;
    }
  }
  if (els.editor.value !== source) {
    setEditorSource(source);
    changed = true;
  }
  if (!changed) return;
  clearTimeout(compileTimer);
  runCompile();
}

function setupOutputMode() {
  if (els.openOutputBtn) els.openOutputBtn.hidden = OUTPUT_MODE;
  if (els.openEditorBtn) els.openEditorBtn.hidden = !OUTPUT_MODE;
  if (!OUTPUT_MODE) return;
  document.title = 'Output · Desmoscript';
  const footNote = document.querySelector('.output-foot .foot-note');
  if (footNote) {
    footNote.innerHTML = '<strong>Live output</strong> · updates when you edit in the editor tab.';
  }
}

function setupSync() {
  if (typeof BroadcastChannel === 'function') {
    try {
      syncChannel = new BroadcastChannel(SYNC_CHANNEL_NAME);
      syncChannel.addEventListener('message', (event) => {
        const msg = event.data;
        if (OUTPUT_MODE && msg && msg.type === 'source') {
          applyRemoteSource(msg.source, msg.version, msg.manualVersion);
        }
      });
    } catch {
      syncChannel = null;
    }
  }
  window.addEventListener('storage', (event) => {
    if (!OUTPUT_MODE || event.key !== STORAGE_KEY || !event.newValue) return;
    try {
      const parsed = JSON.parse(event.newValue);
      if (parsed && typeof parsed.source === 'string' && parsed.compiled === true) {
        applyRemoteSource(parsed.source, parsed.version, parsed.manualVersion);
      }
    } catch {
      /* ignore malformed storage updates */
    }
  });
}

function openOutputTab() {
  runCompile();
  const url = new URL('./output.html', window.location.href);
  window.open(url.href, '_blank', 'noopener');
}

function setPaneMinimized(name, minimized) {
  const entries = {
    editor: [els.editorPane, els.restoreEditorBtn],
    output: [els.outputPane, els.restoreOutputBtn],
    graph: [els.graphPane, els.restoreGraphBtn],
  };
  const entry = entries[name];
  if (!entry || !entry[0]) return;
  const [pane, restoreBtn] = entry;
  pane.classList.toggle('is-minimized', minimized);
  if (restoreBtn) restoreBtn.setAttribute('aria-expanded', String(!minimized));
  resizeGraphSoon();
}

// ------------------------------------------------------------------ gutter

function getWrappedLineCounts(lines) {
  if (!editorWrap || !els.editorShell) return null;
  const width = Math.max(40, els.editor.clientWidth - 36);
  const measure = document.createElement('div');
  measure.className = 'editor-wrap-measure';
  measure.style.width = `${width}px`;
  const rows = lines.map((line) => {
    const row = document.createElement('div');
    row.textContent = line.length ? line : ' ';
    return row;
  });
  measure.append(...rows);
  els.editorShell.appendChild(measure);
  const counts = rows.map((row) => Math.max(1, Math.round(row.getBoundingClientRect().height / 22)));
  measure.remove();
  return counts;
}

function updateGutter() {
  const value = els.editor.value;
  const lines = value.split('\n');
  const activeLine = lineColAt(els.editor.selectionStart).line;
  const wrapCounts = getWrappedLineCounts(lines);
  let html = '<div class="gutter-inner">';
  for (let i = 1; i <= lines.length; i++) {
    const height = wrapCounts ? ` style="height:${wrapCounts[i - 1] * 22}px"` : '';
    html += `<div class="gutter-line${i === activeLine ? ' active' : ''}"${height}>${i}</div>`;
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

function updateHighlight() {
  if (!els.editorHighlightCode) return;
  // A zero-width space keeps the final empty line in sync after a trailing newline.
  els.editorHighlightCode.innerHTML = `${highlightSource(els.editor.value)}\u200b`;
  syncHighlightScroll();
}

function syncHighlightScroll() {
  const code = els.editorHighlightCode;
  if (!code) return;
  code.style.transform = `translate(${-els.editor.scrollLeft}px, ${-els.editor.scrollTop}px)`;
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
  if (OUTPUT_MODE) {
    const url = new URL('./', window.location.href);
    url.searchParams.set('line', String(lineNumber));
    window.open(url.href, '_blank', 'noopener');
    return;
  }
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

function populateVersionSelect() {
  if (!els.versionSelect) return;
  els.versionSelect.innerHTML = '';
  for (const entry of [...VERSIONS].reverse()) {
    const opt = document.createElement('option');
    opt.value = entry.version;
    opt.textContent = entry.version === CURRENT_VERSION ? `${entry.label} (latest)` : entry.label;
    opt.title = `${entry.title}: ${entry.summary}`;
    els.versionSelect.appendChild(opt);
  }
  els.versionSelect.value = selectedVersion;
}

function setSelectedVersion(version) {
  if (!VERSIONS.some((entry) => entry.version === version)) return false;
  selectedVersion = version;
  if (els.versionSelect) els.versionSelect.value = version;
  return true;
}

function resetVersionSelection() {
  manualVersion = false;
  lastDirectiveVersion = undefined;
  setSelectedVersion(CURRENT_VERSION);
}

function syncVersionFromSource(source) {
  const info = detectVersionDirective(source);
  const key = info.explicit ? info.version || info.raw : null;
  if (key === lastDirectiveVersion) return info;
  const previous = lastDirectiveVersion;
  lastDirectiveVersion = key;
  if (info.explicit) {
    manualVersion = false;
    if (info.version) setSelectedVersion(info.version);
  } else if (previous != null) {
    manualVersion = false;
    setSelectedVersion(CURRENT_VERSION);
  }
  return info;
}

function onVersionChange() {
  if (!els.versionSelect) return;
  const value = els.versionSelect.value;
  if (!VERSIONS.some((entry) => entry.version === value)) return;
  manualVersion = true;
  setSelectedVersion(value);
  runCompile();
  showToast(`Compiling with Desmoscript ${versionLabel(value)}`);
}

function scheduleDraftSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    saveTimer = null;
    saveState();
  }, 300);
}

function scheduleCompile() {
  clearTimeout(compileTimer);
  compileTimer = null;
  if (!autoCompile) {
    if (els.editor.value !== lastCompiledSource) compileDirty = true;
    scheduleDraftSave();
    return;
  }
  compileTimer = setTimeout(() => {
    compileTimer = null;
    runCompile();
  }, 90);
}

function runCompile() {
  clearTimeout(compileTimer);
  clearTimeout(saveTimer);
  compileTimer = null;
  saveTimer = null;
  // Every compile starts the program again from its original values, even
  // when the generated equations did not change. This resets ticker variables
  // and Desmos values instead of keeping their latest runtime state.
  lastPlottedText = null;
  lastGridSignature = null;
  const source = els.editor.value;
  lastCompiledSource = source;
  compileDirty = false;
  const directive = syncVersionFromSource(source);
  const options = !manualVersion && directive.explicit ? undefined : { version: selectedVersion };
  const result = compile(source, options);
  lastResult = result;
  if (result.ok) lastValidResult = result;
  updateDocumentTitle(result.name);
  renderResult(result, source);
  saveState(true);
  broadcastSource(source);
}

function updateDocumentTitle(programName) {
  if (OUTPUT_MODE) {
    document.title = programName ? `${programName} · Output · Desmoscript` : 'Output · Desmoscript';
    return;
  }
  document.title = programName ? `${programName} · Desmoscript` : DEFAULT_DOCUMENT_TITLE;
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
    const where = err.line != null ? `Line ${err.line}, column ${err.col ?? 1}` : '';
    const versionNote = result.version ? `${where ? ' · ' : ''}${versionLabel(result.version)}` : '';
    setStatus('error', 'Error', `${where}${versionNote}`);
    showError(err, source);
    els.outputList.hidden = true;
    els.outputList.innerHTML = '';
    els.emptyState.hidden = true;
    els.lineCount.textContent = '';
    els.copyAllBtn.disabled = true;
    els.copyAllLabel.textContent = 'Copy all equations';
    els.outputScroll.scrollTop = 0;
    void selection;
    renderLogs(result);
    refreshGraphStatus();
    return;
  }

  els.errorPanel.hidden = true;
  els.errorPanel.innerHTML = '';

  const lines = result.lines;
  const logCount = Array.isArray(result.logs) ? result.logs.length : 0;
  if (lines.length === 0) {
    const blank = source.trim() === '';
    if (logCount > 0) {
      setStatus('ok', 'Compiled', `${logCount} log value${logCount === 1 ? '' : 's'} · ${versionLabel(result.version)}`);
      els.emptyTitle.textContent = 'Debug logs only';
      els.emptyText.textContent =
        'This program has no Desmos expressions yet. Values from log statements appear in the debug console below.';
    } else {
      setStatus('empty', 'Empty', versionLabel(result.version));
      els.emptyTitle.textContent = blank ? 'Start writing Desmoscript' : 'Nothing to plot yet';
      els.emptyText.textContent = blank
        ? OUTPUT_MODE
          ? 'Your program in the editor tab is empty. Add a let, fn, or plot statement there to see Desmos equations here.'
          : 'Add a let, fn, or plot statement on the left. Every line on the right is one expression you can paste into Desmos.'
        : 'Comments compile to nothing. Add a let, fn, or plot statement to see Desmos equations here.';
    }
    els.emptyState.hidden = false;
    els.outputList.hidden = true;
    els.outputList.innerHTML = '';
    els.lineCount.textContent = '0 expressions';
    els.copyAllBtn.disabled = true;
    els.copyAllLabel.textContent = 'Copy all equations';
    syncGraph(result);
    renderLogs(result);
    return;
  }

  setStatus(
    'ok',
    'Compiled',
    `${lines.length} expression${lines.length === 1 ? '' : 's'}${logCount > 0 ? ` · ${logCount} log${logCount === 1 ? '' : 's'}` : ''} · ${versionLabel(result.version)}`,
  );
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
    pill.textContent =
      line.kind === 'let'
        ? 'Value'
        : line.kind === 'fn'
          ? 'Function'
          : line.kind === 'helper'
            ? 'Helper'
            : line.kind === 'ticker'
              ? 'Ticker'
              : 'Plot';
    meta.appendChild(pill);

    const note = document.createElement('span');
    note.className = 'line-note';
    note.textContent = line.kind === 'plot' ? 'graph expression' : line.note;
    meta.appendChild(note);

    if (line.style) {
      const chip = document.createElement('span');
      chip.className = 'style-chip';
      chip.title = 'Desmos expression style';
      if (line.style.color || line.style.colorDynamic) {
        const swatch = document.createElement('span');
        swatch.className = 'style-swatch';
        swatch.style.background =
          line.style.color ||
          'linear-gradient(90deg, #ff5f6d, #ffc371, #47e5bc, #5b8cff, #b56bff)';
        chip.appendChild(swatch);
      }
      const parts = [];
      if (line.style.color) parts.push(line.style.color);
      if (line.style.colorDynamic) parts.push('dynamic color');
      if (line.style.fillOpacity != null) parts.push(`fill ${Math.round(line.style.fillOpacity * 100)}%`);
      if (line.style.lineOpacity != null) parts.push(`outline ${Math.round(line.style.lineOpacity * 100)}%`);
      if (line.style.pointOpacity != null) parts.push(`point ${Math.round(line.style.pointOpacity * 100)}%`);
      if (line.style.lineWidth != null) parts.push(`width ${line.style.lineWidth}`);
      if (line.style.pointSize != null) parts.push(`point size ${line.style.pointSize}`);
      if (line.style.lineStyle) parts.push(line.style.lineStyle);
      if (line.style.visibleDynamic) {
        parts.push(`visible ${line.style.visible === false ? 'off' : 'on'} (live)`);
      } else if (line.style.visible === false) {
        parts.push('invisible');
      } else if (line.style.visible === true) {
        parts.push('visible');
      }
      if (line.style.draggableDynamic) {
        parts.push(`draggable ${line.style.draggable === false ? 'off' : 'on'} (live)`);
      } else if (line.style.draggable === false) {
        parts.push('not draggable');
      } else if (line.style.draggable === true) {
        parts.push('draggable');
      }
      if (line.style.clickableDynamic) {
        parts.push(`clickable ${line.style.clickable === false ? 'off' : 'on'} (live)`);
      } else if (line.style.clickable === true) {
        parts.push('clickable');
      } else if (line.style.clickable === false) {
        parts.push('clickable off');
      }
      if (line.style.action) parts.push(`action ${line.style.action}`);
      chip.appendChild(document.createTextNode(parts.join(' · ')));
      meta.appendChild(chip);
    }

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
  renderLogs(result);
}

// ---------------------------------------------------------- debug console

function formatLogNumber(value) {
  if (!Number.isFinite(value)) return String(value);
  if (Number.isInteger(value)) return String(value);
  return String(Number(value.toPrecision(8)));
}

function formatStaticLogValue(entry) {
  if (entry.kind === 'color' && entry.color) return entry.color;
  const value = entry.value;
  if (Array.isArray(value)) {
    if (entry.kind === 'matrix' || entry.kind === 'vector') {
      return `[${value.map((row) => `[${row.map(formatLogNumber).join(', ')}]`).join(', ')}]`;
    }
    if (entry.kind === 'point') return `(${value.map(formatLogNumber).join(', ')})`;
    return `[${value
      .map((item) =>
        Array.isArray(item) ? `(${item.map(formatLogNumber).join(', ')})` : formatLogNumber(item),
      )
      .join(', ')}]`;
  }
  if (typeof value === 'number') return formatLogNumber(value);
  if (value != null) return String(value);
  return null;
}

function renderLogs(result) {
  if (!els.debugConsole || !els.debugLogList) return;
  const logs = result && result.ok && Array.isArray(result.logs) ? result.logs : [];
  if (logs.length === 0) {
    els.debugConsole.hidden = true;
    els.debugLogList.replaceChildren();
    if (els.debugConsoleCount) els.debugConsoleCount.textContent = '';
    updateLiveWatches('logs', new Map());
    return;
  }
  els.debugConsole.hidden = false;
  if (els.debugConsoleCount) {
    els.debugConsoleCount.textContent = `${logs.length} value${logs.length === 1 ? '' : 's'}`;
  }
  const watches = new Map();
  const frag = document.createDocumentFragment();
  logs.forEach((entry, index) => {
    const li = document.createElement('li');
    li.className = 'debug-log-row';

    const name = document.createElement('span');
    name.className = 'debug-log-name';
    name.textContent = entry.name;
    const eq = document.createElement('span');
    eq.className = 'debug-log-eq';
    eq.textContent = '=';
    const valueEl = document.createElement('span');
    valueEl.className = 'debug-log-value';
    li.append(name, eq, valueEl);

    const setValue = (live) => {
      valueEl.replaceChildren();
      if (entry.kind === 'color') {
        const hex = live != null ? live : entry.color || entry.value;
        if (hex) {
          const swatch = document.createElement('span');
          swatch.className = 'debug-log-swatch';
          swatch.style.background = hex;
          valueEl.appendChild(swatch);
          valueEl.appendChild(document.createTextNode(String(hex)));
          return;
        }
      }
      if (typeof live === 'number' && Number.isFinite(live)) {
        valueEl.textContent = formatLogNumber(live);
        return;
      }
      const text = formatStaticLogValue(entry);
      valueEl.textContent = text != null ? text : entry.latex || '…';
    };

    if (entry.kind === 'number' && typeof entry.latex === 'string') {
      setValue(liveNumber(entry.latex));
      watches.set(String(index), {
        latex: entry.latex,
        fn: (next) => setValue(next),
      });
    } else {
      setValue(null);
    }

    if (entry.loop) {
      const badge = document.createElement('span');
      badge.className = 'debug-log-tick';
      badge.textContent = entry.loop;
      badge.title = 'Logged inside this tick loop';
      li.appendChild(badge);
    }

    const lineBtn = document.createElement('button');
    lineBtn.type = 'button';
    lineBtn.className = 'debug-log-line';
    lineBtn.textContent = `line ${entry.sourceLine}`;
    lineBtn.title = 'Jump to the source line';
    lineBtn.addEventListener('click', () => jumpToLine(entry.sourceLine));
    li.appendChild(lineBtn);

    frag.appendChild(li);
  });
  els.debugLogList.replaceChildren(frag);
  updateLiveWatches('logs', watches);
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

function actualCanvasAspect() {
  const node = els.desmosGraph;
  if (!node) return null;
  const width = node.clientWidth;
  const height = node.clientHeight;
  if (!(width > 0 && height > 0)) return null;
  return width / height;
}

function hasActualAspectGrid() {
  return Boolean(
    lastResult &&
      lastResult.ok &&
      lastResult.grid &&
      lastResult.grid.options &&
      lastResult.grid.options.aspect &&
      lastResult.grid.options.aspect.actual,
  );
}

function layoutGraphAspect() {
  const node = els.desmosGraph;
  if (!node) return;
  if (graphAspect === null) {
    node.style.left = '';
    node.style.top = '';
    node.style.right = '';
    node.style.bottom = '';
    node.style.width = '';
    node.style.height = '';
    node.style.transform = '';
    return;
  }
  const shell = node.parentElement;
  const availableWidth = shell ? shell.clientWidth : node.clientWidth;
  const availableHeight = shell ? shell.clientHeight : node.clientHeight;
  if (!(availableWidth > 0 && availableHeight > 0)) return;
  let width = availableWidth;
  let height = width / graphAspect;
  if (height > availableHeight) {
    height = availableHeight;
    width = height * graphAspect;
  }
  const left = Math.max(0, (availableWidth - width) / 2);
  const top = Math.max(0, (availableHeight - height) / 2);
  node.style.left = `${left}px`;
  node.style.top = `${top}px`;
  node.style.right = 'auto';
  node.style.bottom = 'auto';
  node.style.width = `${width}px`;
  node.style.height = `${height}px`;
  node.style.transform = '';
}

function setGraphAspect(aspect) {
  graphAspect =
    typeof aspect === 'number' && Number.isFinite(aspect) && aspect > 0 ? aspect : null;
  layoutGraphAspect();
  resizeGraphSoon();
}

function resizeGraphSoon() {
  if (!graph) return;
  requestAnimationFrame(() => {
    try {
      layoutGraphAspect();
      if (typeof graph.resize === 'function') graph.resize();
      if (hasActualAspectGrid()) scheduleApplyGrid();
    } catch (err) {
      console.warn('Desmoscript: could not resize graph', err);
    }
  });
}

function updateGridAspectHelper(grid, aspect) {
  if (!graph || !graphReady || !Number.isFinite(aspect) || !(aspect > 0)) return;
  const helpers = grid && Array.isArray(grid.helpers) ? grid.helpers : [];
  const index = helpers.findIndex((helper) => helper && helper.role === 'aspect');
  if (index < 0) return;
  const helper = helpers[index];
  try {
    graph.setExpression({ id: gridHelperId(index), latex: `${helper.desmos}=${aspect}`, hidden: true });
  } catch (err) {
    console.warn('Desmoscript: could not update the canvas aspect value', err);
  }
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

function resetTickerState() {
  if (!graph || !graphReady) return;
  try {
    const state = graph.getState();
    if (state && state.expressions && state.expressions.ticker) {
      delete state.expressions.ticker;
      graph.setState(state);
    }
  } catch (err) {
    console.warn('Desmoscript: could not stop the ticker before reset', err);
  }
  graphTickerApplied = false;
  graphTickerActive = false;
  updateTickerButton();
}

/** Remove all program rows so Desmos starts every variable from its source value again. */
function clearProgramExpressions() {
  if (!graph || !graphReady) return;
  resetTickerState();
  // Helpers watching old rows can keep stale values after rows are rebuilt.
  for (const entry of liveValues.values()) {
    try {
      if (entry.helper && typeof entry.helper.unobserveAll === 'function') entry.helper.unobserveAll();
    } catch (err) {
      console.warn('Desmoscript: could not release a live value watch', err);
    }
  }
  liveValues.clear();
  liveWatchScopes.clear();
  for (let i = 0; i < plottedCount; i++) removeGraphExpression(i);
  for (let i = 0; i < plottedHelperCount; i++) removeGraphExpressionById(gridHelperId(i));
  plottedCount = 0;
  plottedPlotCount = 0;
  plottedHelperCount = 0;
  lastGraphStyles = new Map();
  lastPlottedText = null;
  gridActive = false;
  lastGridSignature = null;
}

function resetGraphView() {
  if (!graph || !graphReady) return;
  // Restore the graph defaults and view, then restart the program from its
  // original variable values (including ticker variables and grid helpers).
  try {
    graph.updateSettings(DEFAULT_GRAPH_SETTINGS);
  } catch (err) {
    console.warn('Desmoscript: could not reset graph settings', err);
  }
  setGraphAspect(null);
  gridActive = false;
  lastGridSignature = null;
  fitDefaultView();
  const target = lastResult && lastResult.ok ? lastResult : lastValidResult;
  if (target && target.ok) {
    syncGraph(target, { forceReset: true });
    renderLogs(target);
  } else {
    renderLogs(lastResult);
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
    lastGraphStyles.clear();
    graphTickerApplied = false;
    graphTickerActive = false;
    plottedHelperCount = 0;
    lastGridSignature = null;
    gridActive = false;
    liveValues.clear();
    liveWatchScopes.clear();
    graphAspect = null;
    layoutGraphAspect();
    fitDefaultView();
    if (lastResult && lastResult.ok) {
      syncGraph(lastResult);
      renderLogs(lastResult);
    }
    refreshGraphStatus();
  } catch (err) {
    if (token !== graphInitToken) return;
    console.warn('Desmoscript: live graph unavailable', err);
    showGraphError();
  }
}

function removeGraphExpressionById(id) {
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

function removeGraphExpression(index) {
  removeGraphExpressionById(`${GRAPH_ID_PREFIX}${index}`);
}

function gridHelperId(index) {
  return `${GRID_HELPER_PREFIX}${index}`;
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

function scheduleApplyGrid() {
  if (gridApplyRaf) return;
  gridApplyRaf = requestAnimationFrame(() => {
    gridApplyRaf = 0;
    if (lastResult && lastResult.ok) applyGrid(lastResult);
  });
}

function gridNumeric(options, prop, fallback) {
  const descriptor = options[prop];
  if (!descriptor) return fallback;
  if (Object.prototype.hasOwnProperty.call(descriptor, 'value')) return descriptor.value;
  if (descriptor.dynamic && descriptor.latex) {
    const live = liveNumber(descriptor.latex);
    if (live !== null) return live;
  }
  if (Number.isFinite(descriptor.initial)) return descriptor.initial;
  return fallback;
}

function gridBool(options, prop, fallback) {
  const descriptor = options[prop];
  if (!descriptor) return fallback;
  if (Object.prototype.hasOwnProperty.call(descriptor, 'value')) return Boolean(descriptor.value);
  if (descriptor.dynamic && descriptor.latex) {
    const live = liveNumber(descriptor.latex);
    if (live !== null) return live > 0.5;
  }
  if (typeof descriptor.initial === 'boolean') return descriptor.initial;
  return fallback;
}

function gridArrowsMode(options) {
  const descriptor = options.arrows;
  if (!descriptor) return 'NONE';
  if (typeof descriptor.mode === 'string') return descriptor.mode;
  if (descriptor.dynamic && descriptor.latex) {
    const live = liveNumber(descriptor.latex);
    if (live !== null) return live > 0.5 ? 'BOTH' : 'NONE';
  }
  if (typeof descriptor.initial === 'boolean') return descriptor.initial ? 'BOTH' : 'NONE';
  return 'NONE';
}

function applyGrid(result, { force = false } = {}) {
  if (!graph || !graphReady) return;
  const grid = result && result.ok ? result.grid : null;
  if (!grid) {
    if (gridActive) {
      gridActive = false;
      lastGridSignature = null;
      updateLiveWatches('grid', new Map());
      setGraphAspect(null);
      try {
        graph.updateSettings(DEFAULT_GRAPH_SETTINGS);
      } catch (err) {
        console.warn('Desmoscript: could not reset graph settings', err);
      }
      fitDefaultView();
    }
    return;
  }

  const options = grid.options || {};
  const xSet = 'left' in options || 'right' in options;
  const ySet = 'bottom' in options || 'top' in options;
  const boundsRelated = ['left', 'right', 'bottom', 'top', 'zoom', 'aspect'].some(
    (prop) => prop in options,
  );
  const zoom = gridNumeric(options, 'zoom', 1);
  const aspectIsActual = Boolean(options.aspect && options.aspect.actual);
  if (aspectIsActual) {
    // Actual aspect uses the real graph canvas instead of fitting it to a fixed ratio.
    setGraphAspect(null);
  }
  const actualAspect = aspectIsActual ? actualCanvasAspect() : null;
  const aspect = aspectIsActual
    ? actualAspect
    : 'aspect' in options
      ? gridNumeric(options, 'aspect', null)
      : null;

  let baseLeft = gridNumeric(options, 'left', -10);
  let baseRight = gridNumeric(options, 'right', 10);
  let baseBottom = gridNumeric(options, 'bottom', -10);
  let baseTop = gridNumeric(options, 'top', 10);

  if (aspect !== null && Number.isFinite(aspect) && aspect > 0) {
    if (xSet && !ySet) {
      const height = (baseRight - baseLeft) / aspect;
      baseBottom = -height / 2;
      baseTop = height / 2;
    } else if (!xSet && ySet) {
      const width = (baseTop - baseBottom) * aspect;
      baseLeft = -width / 2;
      baseRight = width / 2;
    } else if (!xSet && !ySet) {
      baseLeft = -10;
      baseRight = 10;
      const height = 20 / aspect;
      baseBottom = -height / 2;
      baseTop = height / 2;
    }
  }

  let bounds = null;
  if (boundsRelated) {
    if (Number.isFinite(zoom) && zoom > 0) {
      const cx = (baseLeft + baseRight) / 2;
      const cy = (baseBottom + baseTop) / 2;
      const halfWidth = (baseRight - baseLeft) / 2 / zoom;
      const halfHeight = (baseTop - baseBottom) / 2 / zoom;
      baseLeft = cx - halfWidth;
      baseRight = cx + halfWidth;
      baseBottom = cy - halfHeight;
      baseTop = cy + halfHeight;
    }
    if (
      [baseLeft, baseRight, baseBottom, baseTop].every((value) => Number.isFinite(value)) &&
      baseLeft < baseRight &&
      baseBottom < baseTop
    ) {
      bounds = { left: baseLeft, right: baseRight, bottom: baseBottom, top: baseTop };
    }
  }

  const showGrid = gridBool(options, 'showGrid', true);
  const showXAxis = gridBool(options, 'xAxis', true);
  const showYAxis = gridBool(options, 'yAxis', true);
  const arrowsMode = gridArrowsMode(options);
  const aspectOut =
    !aspectIsActual && aspect !== null && Number.isFinite(aspect) && aspect > 0 ? aspect : null;
  const stateKey = JSON.stringify({
    bounds,
    showGrid,
    showXAxis,
    showYAxis,
    arrowsMode,
    aspectOut,
    aspectIsActual,
    actualAspect: aspectIsActual ? actualAspect : null,
  });
  if (!force && stateKey === lastGridSignature) return;
  lastGridSignature = stateKey;
  gridActive = true;

  try {
    graph.updateSettings({
      showGrid,
      showXAxis,
      showYAxis,
      xAxisArrowMode: arrowsMode,
      yAxisArrowMode: arrowsMode,
    });
  } catch (err) {
    console.warn('Desmoscript: could not update graph settings', err);
  }
  setGraphAspect(aspectOut);
  if (aspectIsActual) updateGridAspectHelper(grid, actualAspect);
  if (bounds) {
    try {
      graph.setMathBounds(bounds);
    } catch (err) {
      console.warn('Desmoscript: could not update grid bounds', err);
    }
  }
  refreshGraphStatus();
}

function syncGrid(result) {
  const grid = result && result.ok ? result.grid : null;
  if (!grid) {
    updateLiveWatches('grid', new Map());
    applyGrid(result);
    return;
  }
  const watches = new Map();
  for (const [prop, descriptor] of Object.entries(grid.options || {})) {
    if (descriptor && descriptor.dynamic && typeof descriptor.latex === 'string') {
      watches.set(prop, { latex: descriptor.latex, fn: scheduleApplyGrid });
    }
  }
  updateLiveWatches('grid', watches);
  applyGrid(result, { force: true });
}

function scheduleApplyColors() {
  if (colorApplyRaf) return;
  colorApplyRaf = requestAnimationFrame(() => {
    colorApplyRaf = 0;
    applyDynamicColors();
  });
}

function syncColorWatches(result) {
  const watches = new Map();
  const lines = result && result.ok ? result.lines.filter((line) => line.kind !== 'ticker') : [];
  for (const line of lines) {
    const spec = line.style && line.style.colorDynamic;
    if (!spec) continue;
    const leaves = [];
    collectColorLeaves(spec, leaves);
    for (const leaf of leaves) {
      if (leaf && leaf.kind === 'expr' && typeof leaf.latex === 'string') {
        watches.set(leaf.latex, { latex: leaf.latex, fn: scheduleApplyColors });
      }
    }
  }
  updateLiveWatches('colors', watches);
}

function applyDynamicColors() {
  if (!graph || !graphReady || !lastResult || !lastResult.ok) return;
  const lines = lastResult.lines.filter((line) => line.kind !== 'ticker');
  lines.forEach((line, i) => {
    const spec = line.style && line.style.colorDynamic;
    if (!spec) return;
    const rgb = evaluateColorSpec(spec, (leaf) => {
      if (!leaf) return null;
      if (leaf.kind === 'const') return leaf.value;
      if (leaf.kind === 'expr') {
        const live = liveNumber(leaf.latex);
        if (live !== null) return live;
        return Number.isFinite(leaf.initial) ? leaf.initial : null;
      }
      return null;
    });
    if (!rgb) return;
    try {
      graph.setExpression({ id: `${GRAPH_ID_PREFIX}${i}`, color: rgbHex(rgb) });
    } catch (err) {
      console.warn('Desmoscript: could not update a plot color', err);
    }
  });
}

function applyPlotVisibility(index, visible) {
  if (!graph || !graphReady) return;
  try {
    graph.setExpression({ id: `${GRAPH_ID_PREFIX}${index}`, hidden: !visible });
  } catch (err) {
    console.warn('Desmoscript: could not update a plot visibility', err);
  }
}

function applyPlotDraggable(index, draggable) {
  if (!graph || !graphReady) return;
  try {
    graph.setExpression({
      id: `${GRAPH_ID_PREFIX}${index}`,
      dragMode: draggable ? 'AUTO' : 'NONE',
    });
  } catch (err) {
    console.warn('Desmoscript: could not update point dragging', err);
  }
}

function applyPlotClickable(index, actionLatex, enabled) {
  if (!graph || !graphReady || typeof actionLatex !== 'string') return;
  try {
    const controller = graph.controller;
    if (!controller || typeof controller.dispatch !== 'function') {
      console.warn('Desmoscript: this Desmos graph does not support click actions');
      return;
    }
    const id = `${GRAPH_ID_PREFIX}${index}`;
    controller.dispatch({ type: 'set-clickableinfo-prop', id, prop: 'enabled', value: Boolean(enabled) });
    controller.dispatch({ type: 'set-clickableinfo-rule-latex', id, latex: actionLatex });
  } catch (err) {
    console.warn('Desmoscript: could not set a plot click action', err);
  }
}

function syncPlotPropertyWatches(result) {
  const watches = new Map();
  const lines = result && result.ok ? result.lines.filter((line) => line.kind !== 'ticker') : [];
  lines.forEach((line, i) => {
    const style = line.style;
    if (!style) return;
    if (style.visibleDynamic && typeof style.visibleDynamic.latex === 'string') {
      watches.set(`visible:${i}`, {
        latex: style.visibleDynamic.latex,
        fn: (next) => applyPlotVisibility(i, next !== 0),
      });
    }
    if (style.draggableDynamic && typeof style.draggableDynamic.latex === 'string') {
      watches.set(`draggable:${i}`, {
        latex: style.draggableDynamic.latex,
        fn: (next) => applyPlotDraggable(i, next !== 0),
      });
    }
    if (
      style.action &&
      style.actionLatex &&
      style.clickableDynamic &&
      typeof style.clickableDynamic.latex === 'string'
    ) {
      watches.set(`clickable:${i}`, {
        latex: style.clickableDynamic.latex,
        fn: (next) => applyPlotClickable(i, style.actionLatex, next !== 0),
      });
    }
  });
  updateLiveWatches('plotProperties', watches);
  lines.forEach((line, i) => {
    const style = line.style;
    if (!style) return;
    if (style.visibleDynamic) {
      const live = liveNumber(style.visibleDynamic.latex);
      applyPlotVisibility(i, live !== null ? live !== 0 : style.visible !== false);
    }
    if (style.draggableDynamic) {
      const live = liveNumber(style.draggableDynamic.latex);
      applyPlotDraggable(i, live !== null ? live !== 0 : style.draggable !== false);
    }
    if (style.action && style.actionLatex) {
      const live = style.clickableDynamic ? liveNumber(style.clickableDynamic.latex) : null;
      const enabled = style.clickableDynamic
        ? live !== null
          ? live !== 0
          : style.clickable !== false
        : style.clickable !== false;
      applyPlotClickable(i, style.actionLatex, enabled);
    }
  });
}

function syncGraph(result, { forceReset = false } = {}) {
  if (!graph || !graphReady) return;
  if (!result || !result.ok) {
    refreshGraphStatus();
    return;
  }
  const lines = result.lines.filter((line) => line.kind !== 'ticker');
  const helpers = result.grid && Array.isArray(result.grid.helpers) ? result.grid.helpers : [];
  const stylePart = JSON.stringify(lines.map((line) => line.style || null));
  const tickerPart = result.ticker ? JSON.stringify(result.ticker) : '';
  const gridPart = result.grid ? JSON.stringify(result.grid) : '';
  const signature = `${result.text}\n---styles---\n${stylePart}\n---ticker---\n${tickerPart}\n---grid---\n${gridPart}`;
  if (!forceReset && signature === lastPlottedText) {
    refreshGraphStatus();
    return;
  }
  const nextStyles = new Map();
  lines.forEach((line, i) => nextStyles.set(`${GRAPH_ID_PREFIX}${i}`, line.style || null));
  try {
    // Rebuild from scratch on every compile/reset. Updating rows in place can
    // keep the latest variable or slider values inside Desmos, so remove the
    // old rows first and let Desmos evaluate them again from the source values.
    clearProgramExpressions();
    const expressions = lines.map((line, i) => {
      const style = line.style;
      const hidden = line.kind === 'fn' || line.kind === 'helper' || (style && style.visible === false);
      const expression = {
        id: `${GRAPH_ID_PREFIX}${i}`,
        latex: line.latex,
        hidden,
      };
      if (style) {
        if (style.color) expression.color = style.color;
        if (style.fillOpacity != null) expression.fillOpacity = style.fillOpacity;
        if (style.lineOpacity != null) expression.lineOpacity = style.lineOpacity;
        if (style.pointOpacity != null) expression.pointOpacity = style.pointOpacity;
        if (style.lineWidth != null) expression.lineWidth = style.lineWidth;
        if (style.pointSize != null) expression.pointSize = style.pointSize;
        if (style.lineStyle) expression.lineStyle = style.lineStyle;
        if (style.draggable === false) expression.dragMode = 'NONE';
      }
      return expression;
    });
    helpers.forEach((helper, i) => {
      expressions.push({ id: gridHelperId(i), latex: helper.latex, hidden: true });
    });
    if (expressions.length > 0) {
      // Definitions stay in the calculator so plots can use them, but only
      // `plot` statements are drawn. Otherwise Desmos would also sketch every
      // function definition and internal helper as an extra curve.
      graph.setExpressions(expressions);
    }
    lastGraphStyles = nextStyles;
    plottedCount = lines.length;
    plottedHelperCount = helpers.length;
    plottedPlotCount = lines.filter((line) => line.kind === 'plot').length;
    lastPlottedText = signature;
  } catch (err) {
    console.warn('Desmoscript: could not update graph', err);
  }
    applyTicker(result);
    syncGrid(result);
    syncColorWatches(result);
    applyDynamicColors();
    syncPlotPropertyWatches(result);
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
  els.exampleList.innerHTML = '';
  for (const ex of examples) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'example-option';
    btn.dataset.id = ex.id;
    btn.title = ex.blurb || ex.title;
    const title = document.createElement('span');
    title.className = 'example-option-title';
    title.textContent = ex.title;
    btn.appendChild(title);
    if (ex.blurb) {
      const blurb = document.createElement('span');
      blurb.className = 'example-option-blurb';
      blurb.textContent = ex.blurb;
      btn.appendChild(blurb);
    }
    els.exampleList.appendChild(btn);
  }
}

function setExamplePanelOpen(open) {
  if (!els.examplePanel || !els.loadExampleBtn) return;
  els.examplePanel.hidden = !open;
  els.loadExampleBtn.setAttribute('aria-expanded', String(open));
}

async function fetchExampleSource(ex) {
  const res = await fetch(`../examples/${ex.file}`, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}

function setCurrentExample(id) {
  const ex = examples.find((e) => e.id === id) || null;
  if (els.exampleCurrent) {
    els.exampleCurrent.textContent = ex ? ex.title : 'Current program';
  }
  els.exampleList.querySelectorAll('.example-option').forEach((btn) => {
    const active = Boolean(ex && btn.dataset.id === ex.id);
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-current', active ? 'true' : 'false');
  });
}

async function selectExample(ex, { force = false } = {}) {
  if (!ex) {
    resetVersionSelection();
    setEditorSource(FALLBACK_SOURCE);
    currentExample = null;
    currentFileName = 'program.desmo';
    setCurrentExample(null);
    setExamplePanelOpen(false);
    runCompile();
    if (graphReady) resetGraphView();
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
  currentFileName = ex.file || 'program.desmo';
  setCurrentExample(ex.id);
  setExamplePanelOpen(false);
  resetVersionSelection();
  setEditorSource(text.trimEnd() + '\n');
  if (force) els.editor.scrollTop = 0;
  runCompile();
  if (graphReady) resetGraphView();
}

function setEditorSource(text) {
  els.editor.value = text;
  els.editor.scrollTop = 0;
  els.editor.setSelectionRange(0, 0);
  hoverDocWord = null;
  hideFunctionDoc();
  updateGutter();
  updateHighlight();
  updateCursor();
}

async function onExampleOptionClick(event) {
  const btn = event.target.closest('.example-option');
  if (!btn) return;
  const ex = examples.find((e) => e.id === btn.dataset.id);
  if (!ex) return;
  if (currentExample && ex.id === currentExample.id) {
    setExamplePanelOpen(false);
    return;
  }
  await selectExample(ex, { force: true });
}

function safeFileBase(raw, fallback = 'program') {
  const cleaned = String(raw ?? '')
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-')
    .replace(/\s+/g, ' ')
    .replace(/^[\s.-]+|[\s.-]+$/g, '');
  return cleaned || fallback;
}

function exportFileName() {
  const programName = lastResult && lastResult.name;
  if (programName) {
    const base = safeFileBase(programName, '');
    if (base) return /\.desmo$/i.test(base) ? base : `${base}.desmo`;
  }
  const raw = String(currentFileName || 'program.desmo').trim();
  const safe = raw.replace(/[\\/:*?"<>|]+/g, '-') || 'program.desmo';
  return /\.[A-Za-z0-9]+$/.test(safe) ? safe : `${safe}.desmo`;
}

function exportSource() {
  try {
    const source = els.editor.value;
    const name = exportFileName();
    const blob = new Blob([source], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    link.rel = 'noopener';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast(`Exported ${name}`);
  } catch (err) {
    showToast('Could not export this program');
  }
}

function importSourceText(text, name) {
  currentExample = null;
  currentFileName = name || 'program.desmo';
  setCurrentExample(null);
  setExamplePanelOpen(false);
  resetVersionSelection();
  setEditorSource(text);
  runCompile();
  if (graphReady) resetGraphView();
  showToast(`Imported ${currentFileName}`);
  els.editor.focus();
}

function onImportFileChange(event) {
  const input = event.target;
  const file = input.files && input.files[0];
  input.value = '';
  if (!file) return;
  file.text().then(
    (text) => importSourceText(text, file.name),
    () => showToast('Could not read that file'),
  );
}

function resetAndRun() {
  clearTimeout(compileTimer);
  // Force the next compile to resend every expression, helper, ticker, grid,
  // and color update to the live graph from its initial values.
  lastPlottedText = null;
  lastGridSignature = null;
  runCompile();
  showToast(graphReady ? 'Recompiled and ran the program' : 'Recompiled the program');
  els.editor.focus();
}

// -------------------------------------------------------------- editor keys

const EDITOR_KEYWORDS = [
  'let',
  'fn',
  'shape',
  'plot',
  'with',
  'grid',
  'tick',
  'action',
  'update',
  'auto',
  'every',
  'delay',
  'where',
  'for',
  'in',
  'if',
  'then',
  'else',
  'and',
  'or',
  'not',
  'true',
  'false',
  'return',
];

const EDITOR_STYLE_OPTIONS = [
  'color',
  'fill',
  'fillOpacity',
  'outline',
  'lineOpacity',
  'width',
  'lineWidth',
  'pointSize',
  'pointOpacity',
  'lineStyle',
  'solid',
  'dashed',
  'dotted',
  'visible',
  'draggable',
  'clickable',
  'action',
];

const SUGGESTION_LIMIT = 12;
const SUGGESTION_KIND_RANK = {
  variable: 0,
  function: 1,
  'custom function': 1,
  shape: 1,
  action: 1,
  update: 1,
  keyword: 2,
  style: 3,
  constant: 4,
};

function getDocstringMap() {
  const source = els.editor.value;
  if (docCacheSource !== source) {
    docCacheSource = source;
    docCache = extractDocstrings(source);
  }
  return docCache;
}

function normalizeDocEntry(entry) {
  if (!entry) return null;
  const signature = entry.signature || (Array.isArray(entry.signatures) ? entry.signatures.join(' or ') : '');
  const summary = entry.summary || '';
  if (!signature && !summary) return null;
  return { signature, summary };
}

function getFunctionDocInfo(name) {
  if (BUILTIN_DOCS.has(name)) {
    const info = BUILTIN_DOCS.get(name);
    return {
      name,
      kind: info.category === 'Constants' ? 'constant' : 'function',
      ...normalizeDocEntry(info),
    };
  }
  const custom = getDocstringMap().get(name);
  if (custom) {
    return {
      name,
      kind: custom.kind,
      ...normalizeDocEntry(custom),
    };
  }
  return null;
}

function setAutoCompile(next) {
  autoCompile = Boolean(next);
  if (els.autoCompileToggle) {
    els.autoCompileToggle.setAttribute('aria-pressed', String(autoCompile));
    els.autoCompileToggle.textContent = autoCompile ? 'Auto compile: on' : 'Auto compile: off';
    els.autoCompileToggle.title = autoCompile
      ? 'Auto compile is on. Turn off to compile only with Reset & run or Ctrl/⌘ + Enter.'
      : 'Auto compile is off. Press Reset & run or Ctrl/⌘ + Enter to compile your changes.';
  }
  if (!autoCompile) {
    clearTimeout(compileTimer);
    compileTimer = null;
    if (els.editor.value !== lastCompiledSource) compileDirty = true;
  } else if (compileDirty) {
    runCompile();
  }
}

function setEditorWrap(next) {
  editorWrap = Boolean(next);
  els.editor.setAttribute('wrap', editorWrap ? 'soft' : 'off');
  if (els.editorShell) els.editorShell.classList.toggle('is-wrapped', editorWrap);
  if (els.wrapToggle) {
    els.wrapToggle.setAttribute('aria-pressed', String(editorWrap));
    els.wrapToggle.textContent = editorWrap ? 'Wrap: on' : 'Wrap: off';
    els.wrapToggle.title = editorWrap ? 'Turn line wrapping off' : 'Turn line wrapping on';
  }
  updateGutter();
  updateHighlight();
  syncHighlightScroll();
  updateAutocomplete();
}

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
  let deltaBeforeSel = 0;
  let deltaTotal = 0;

  const changed = lines.map((line, idx) => {
    let next = line;
    if (outdent) {
      const m = /^\t|^ {1,2}/.exec(line);
      const n = m ? m[0].length : 0;
      next = line.slice(n);
      deltaBeforeSel -= n;
      deltaTotal -= n;
    } else {
      next = `\t${line}`;
      deltaTotal += 1;
      if (idx === 0) deltaBeforeSel += 1;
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
  updateHighlight();
  updateCursor();
}

function buildSuggestionPool() {
  const pool = new Map();
  const add = (label, kind, entry = null) => {
    if (!label || pool.has(label)) return;
    const doc = normalizeDocEntry(entry);
    pool.set(label, { label, kind, ...(doc ? { doc } : {}) });
  };
  EDITOR_KEYWORDS.forEach((label) => add(label, 'keyword'));
  EDITOR_STYLE_OPTIONS.forEach((label) => add(label, 'style'));
  for (const label of Object.keys(BUILTINS)) add(label, 'function', getFunctionDocInfo(label));
  for (const label of SPECIAL_BUILTINS) add(label, 'function', getFunctionDocInfo(label));
  for (const label of COLOR_BUILTIN_NAMES) add(label, 'function', getFunctionDocInfo(label));
  for (const label of BUILTIN_CONSTANTS.keys()) add(label, 'constant', getFunctionDocInfo(label));

  const source = els.editor.value;
  const customDocs = getDocstringMap();
  for (const [name, info] of customDocs) {
    if (info.kind === 'function') add(name, 'custom function', info);
    else add(name, info.kind, info);
  }
  for (const m of source.matchAll(/\bfn\s+([A-Za-z][A-Za-z0-9_]*)/g)) {
    add(m[1], 'custom function', customDocs.get(m[1]) || null);
  }
  for (const m of source.matchAll(/\bshape\s+([A-Za-z][A-Za-z0-9_]*)/g)) {
    add(m[1], 'shape', customDocs.get(m[1]) || null);
  }
  for (const m of source.matchAll(/\baction\s+([A-Za-z][A-Za-z0-9_]*)/g)) {
    add(m[1], 'action', customDocs.get(m[1]) || null);
  }
  for (const m of source.matchAll(/\bupdate\s+([A-Za-z][A-Za-z0-9_]*)/g)) {
    add(m[1], 'update', customDocs.get(m[1]) || null);
  }
  for (const m of source.matchAll(/\blet\s+([A-Za-z][A-Za-z0-9_]*)/g)) add(m[1], 'variable');
  for (const m of source.matchAll(/^\s*([A-Za-z][A-Za-z0-9_]*)\s*=/gm)) add(m[1], 'variable');
  return [...pool.values()];
}

function getWordAtCursor() {
  const value = els.editor.value;
  const pos = els.editor.selectionStart;
  if (pos !== els.editor.selectionEnd) return null;
  let start = pos;
  while (start > 0 && /[A-Za-z0-9_]/.test(value[start - 1])) start -= 1;
  let end = pos;
  while (end < value.length && /[A-Za-z0-9_]/.test(value[end])) end += 1;
  const prefix = value.slice(start, pos);
  if (!prefix || !/^[A-Za-z_]/.test(prefix)) return null;
  if (start > 0 && value[start - 1] === '.') return null;
  const lineStart = value.lastIndexOf('\n', start - 1) + 1;
  const lineBefore = value.slice(lineStart, start).trimStart();
  if (lineBefore.startsWith('#') || lineBefore.startsWith('//')) return null;
  return { start, end, prefix };
}

function getAutocompleteItems(prefix) {
  const needle = prefix.toLowerCase();
  return buildSuggestionPool()
    .filter((item) => item.label !== prefix && item.label.toLowerCase().startsWith(needle))
    .sort((a, b) => {
      const rank = (SUGGESTION_KIND_RANK[a.kind] ?? 9) - (SUGGESTION_KIND_RANK[b.kind] ?? 9);
      if (rank !== 0) return rank;
      return a.label.localeCompare(b.label);
    })
    .slice(0, SUGGESTION_LIMIT);
}

function renderAutocompleteDoc() {
  const el = els.autocompleteDoc;
  if (!el) return;
  const item = autocompleteState.items[autocompleteState.index];
  const doc = item && item.doc;
  if (!doc || (!doc.signature && !doc.summary)) {
    el.hidden = true;
    el.replaceChildren();
    return;
  }
  const fragment = document.createDocumentFragment();
  if (doc.signature) {
    const signature = document.createElement('span');
    signature.className = 'autocomplete-doc-signature';
    signature.textContent = doc.signature;
    fragment.appendChild(signature);
  }
  if (doc.summary) {
    const summary = document.createElement('span');
    summary.className = 'autocomplete-doc-summary';
    summary.textContent = doc.summary;
    fragment.appendChild(summary);
  }
  el.replaceChildren(fragment);
  el.hidden = false;
}

function renderAutocomplete() {
  if (!els.autocomplete || !els.autocompleteList) return;
  if (autocompleteState.items.length === 0) {
    closeAutocomplete();
    return;
  }
  const fragment = document.createDocumentFragment();
  autocompleteState.items.forEach((item, index) => {
    const li = document.createElement('li');
    li.className = `autocomplete-item${index === autocompleteState.index ? ' is-active' : ''}`;
    li.setAttribute('role', 'option');
    li.setAttribute('aria-selected', String(index === autocompleteState.index));
    const name = document.createElement('span');
    name.className = 'autocomplete-name';
    name.textContent = item.label;
    const kind = document.createElement('span');
    kind.className = 'autocomplete-kind';
    kind.textContent = item.kind;
    li.append(name, kind);
    li.addEventListener('mouseenter', () => {
      if (autocompleteState.index === index) return;
      autocompleteState.index = index;
      renderAutocomplete();
      positionAutocomplete();
    });
    li.addEventListener('mousedown', (event) => {
      event.preventDefault();
      acceptAutocomplete(index);
    });
    fragment.appendChild(li);
  });
  els.autocompleteList.replaceChildren(fragment);
  renderAutocompleteDoc();
  els.autocomplete.hidden = false;
  const active = els.autocompleteList.children[autocompleteState.index];
  if (active && typeof active.scrollIntoView === 'function') {
    active.scrollIntoView({ block: 'nearest' });
  }
}

function ensureCaretMirror() {
  if (caretMirror && caretMirror.isConnected) return caretMirror;
  caretMirror = document.createElement('div');
  caretMirror.className = 'editor-caret-mirror';
  caretMirror.setAttribute('aria-hidden', 'true');
  els.editorShell.appendChild(caretMirror);
  return caretMirror;
}

function getCaretCoordinates() {
  const editor = els.editor;
  const mirror = ensureCaretMirror();
  mirror.classList.toggle('is-wrapped', editorWrap);
  mirror.style.left = `${editor.offsetLeft}px`;
  mirror.style.width = `${editor.clientWidth}px`;
  mirror.textContent = editor.value.slice(0, editor.selectionStart);
  const marker = document.createElement('span');
  marker.textContent = '\u200b';
  mirror.appendChild(marker);
  const shellRect = els.editorShell.getBoundingClientRect();
  const markerRect = marker.getBoundingClientRect();
  return {
    left: markerRect.left - shellRect.left - editor.scrollLeft,
    top: markerRect.bottom - shellRect.top - editor.scrollTop + 2,
  };
}

function positionAutocomplete() {
  if (!els.autocomplete || els.autocomplete.hidden) return;
  const coords = getCaretCoordinates();
  const popup = els.autocomplete;
  const width = popup.offsetWidth;
  const height = popup.offsetHeight;
  const maxLeft = Math.max(8, els.editorShell.clientWidth - width - 8);
  let top = coords.top;
  if (top + height > els.editorShell.clientHeight - 8) {
    top = Math.max(8, coords.top - height - 26);
  }
  popup.style.left = `${Math.min(Math.max(8, coords.left), maxLeft)}px`;
  popup.style.top = `${Math.max(8, top)}px`;
}

function closeAutocomplete() {
  autocompleteState = { items: [], index: 0, start: 0, end: 0 };
  if (els.autocomplete) els.autocomplete.hidden = true;
  if (els.autocompleteList) els.autocompleteList.replaceChildren();
  if (els.autocompleteDoc) {
    els.autocompleteDoc.hidden = true;
    els.autocompleteDoc.replaceChildren();
  }
}

function hideFunctionDoc() {
  if (!els.functionDoc) return;
  els.functionDoc.hidden = true;
  els.functionDoc.replaceChildren();
}

function showFunctionDoc(info, left, top) {
  if (!els.functionDoc || !info) return false;
  const doc = normalizeDocEntry(info);
  if (!doc) return false;
  const fragment = document.createDocumentFragment();
  if (doc.signature) {
    const signature = document.createElement('span');
    signature.className = 'function-doc-signature';
    signature.textContent = doc.signature;
    fragment.appendChild(signature);
  }
  if (doc.summary) {
    const summary = document.createElement('span');
    summary.className = 'function-doc-summary';
    summary.textContent = doc.summary;
    fragment.appendChild(summary);
  }
  els.functionDoc.replaceChildren(fragment);
  els.functionDoc.hidden = false;
  const shell = els.editorShell;
  const width = els.functionDoc.offsetWidth;
  const height = els.functionDoc.offsetHeight;
  const maxLeft = Math.max(8, shell.clientWidth - width - 8);
  const x = Math.min(Math.max(8, left), maxLeft);
  let y = top;
  if (y + height > shell.clientHeight - 8) y = Math.max(8, top - height - 30);
  els.functionDoc.style.left = `${x}px`;
  els.functionDoc.style.top = `${Math.max(8, y)}px`;
  return true;
}

function getFunctionNameAtCursor() {
  const value = els.editor.value;
  const pos = els.editor.selectionStart;
  if (pos !== els.editor.selectionEnd) return null;
  let start = pos;
  let end = pos;
  while (start > 0 && /[A-Za-z0-9_]/.test(value[start - 1])) start--;
  while (end < value.length && /[A-Za-z0-9_]/.test(value[end])) end++;
  const word = value.slice(start, end);
  if (word && /^[A-Za-z_]/.test(word) && value[start - 1] !== '.') {
    const info = getFunctionDocInfo(word);
    if (info && (info.kind === 'function' || info.kind === 'action' || info.kind === 'update')) {
      return word;
    }
  }
  let depth = 0;
  for (let i = pos - 1; i >= 0 && i > pos - 800; i--) {
    const ch = value[i];
    if (ch === ')') depth++;
    else if (ch === '(') {
      if (depth === 0) {
        let e = i;
        while (e > 0 && /[ \t]/.test(value[e - 1])) e--;
        let s = e;
        while (s > 0 && /[A-Za-z0-9_]/.test(value[s - 1])) s--;
        const name = value.slice(s, e);
        if (/^[A-Za-z_]/.test(name) && value[s - 1] !== '.') return name;
        break;
      }
      depth--;
    } else if (ch === ';' && depth === 0) {
      break;
    }
  }
  return null;
}

function updateFunctionDoc() {
  if (!els.functionDoc) return;
  if (OUTPUT_MODE || autocompleteState.items.length > 0) {
    hideFunctionDoc();
    return;
  }
  const name = getFunctionNameAtCursor();
  if (!name) {
    hideFunctionDoc();
    return;
  }
  const info = getFunctionDocInfo(name);
  if (!info) {
    hideFunctionDoc();
    return;
  }
  const coords = getCaretCoordinates();
  showFunctionDoc(info, coords.left, coords.top + 6);
}

function getEditorCharWidth() {
  if (charWidthCache) return charWidthCache;
  const style = window.getComputedStyle(els.editor);
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext && canvas.getContext('2d');
  if (!ctx) {
    charWidthCache = 8;
    return charWidthCache;
  }
  ctx.font = `${style.fontSize} ${style.fontFamily}`;
  charWidthCache = ctx.measureText('MMMMMMMMMM').width / 10 || 8;
  return charWidthCache;
}

function wordAtEditorPoint(event) {
  if (editorWrap) return null;
  const editor = els.editor;
  const rect = editor.getBoundingClientRect();
  const x = event.clientX - rect.left + editor.scrollLeft - 18;
  const y = event.clientY - rect.top + editor.scrollTop - 16;
  if (x < 0 || y < 0) return null;
  const lines = editor.value.split('\n');
  const lineIndex = Math.floor(y / 22);
  if (lineIndex < 0 || lineIndex >= lines.length) return null;
  const line = lines[lineIndex];
  const col = Math.floor(x / getEditorCharWidth());
  if (col < 0 || col > line.length) return null;
  let start = col;
  let end = col;
  while (start > 0 && /[A-Za-z0-9_]/.test(line[start - 1])) start--;
  while (end < line.length && /[A-Za-z0-9_]/.test(line[end])) end++;
  if (start === end) return null;
  const word = line.slice(start, end);
  return /^[A-Za-z_]/.test(word) ? word : null;
}

function onEditorMouseMove(event) {
  if (OUTPUT_MODE || editorWrap || autocompleteState.items.length > 0) {
    hoverDocWord = null;
    hideFunctionDoc();
    return;
  }
  const word = wordAtEditorPoint(event);
  if (!word) {
    if (hoverDocWord) {
      hoverDocWord = null;
      hideFunctionDoc();
    }
    return;
  }
  const info = getFunctionDocInfo(word);
  if (!info) {
    if (hoverDocWord) {
      hoverDocWord = null;
      hideFunctionDoc();
    }
    return;
  }
  hoverDocWord = word;
  const shellRect = els.editorShell.getBoundingClientRect();
  showFunctionDoc(info, event.clientX - shellRect.left + 14, event.clientY - shellRect.top + 18);
}

function updateAutocomplete() {
  if (OUTPUT_MODE || suppressAutocomplete) {
    closeAutocomplete();
    return;
  }
  const info = getWordAtCursor();
  if (!info) {
    closeAutocomplete();
    return;
  }
  const items = getAutocompleteItems(info.prefix);
  if (items.length === 0) {
    closeAutocomplete();
    return;
  }
  const previousLabel = autocompleteState.items[autocompleteState.index]?.label;
  let index = items.findIndex((item) => item.label === previousLabel);
  if (index < 0) index = 0;
  autocompleteState = { items, index, start: info.start, end: info.end };
  renderAutocomplete();
  positionAutocomplete();
}

function moveAutocomplete(delta) {
  if (autocompleteState.items.length === 0) return;
  const total = autocompleteState.items.length;
  autocompleteState.index = (autocompleteState.index + delta + total) % total;
  renderAutocomplete();
  positionAutocomplete();
}

function acceptAutocomplete(index = autocompleteState.index) {
  const item = autocompleteState.items[index];
  if (!item) return;
  const { start, end } = autocompleteState;
  suppressAutocomplete = true;
  els.editor.setSelectionRange(start, end);
  insertTextAtCursor(item.label);
  const pos = start + item.label.length;
  els.editor.setSelectionRange(pos, pos);
  suppressAutocomplete = false;
  closeAutocomplete();
  updateGutter();
  updateHighlight();
  updateCursor();
  scheduleCompile();
}

function onEditorKeyDown(e) {
  const editor = els.editor;

  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
    e.preventDefault();
    runCompile();
    showToast('Compiled');
    return;
  }

  if (autocompleteState.items.length > 0) {
    if (e.key === 'ArrowDown' && !e.shiftKey && !e.altKey) {
      e.preventDefault();
      moveAutocomplete(1);
      return;
    }
    if (e.key === 'ArrowUp' && !e.shiftKey && !e.altKey) {
      e.preventDefault();
      moveAutocomplete(-1);
      return;
    }
    if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      acceptAutocomplete();
      return;
    }
    if (e.key === 'Tab' && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      acceptAutocomplete();
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      closeAutocomplete();
      return;
    }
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
        insertTextAtCursor('\t');
      }
    }
    return;
  }

  if (e.key === '{' && !e.ctrlKey && !e.metaKey && !e.altKey) {
    const start = editor.selectionStart;
    const end = editor.selectionEnd;
    if (start === end && editor.value[start] !== '}') {
      e.preventDefault();
      insertTextAtCursor('{}');
      const pos = start + 1;
      editor.setSelectionRange(pos, pos);
      updateCursor();
      return;
    }
  }

  if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) {
    const pos = editor.selectionStart;
    if (pos === editor.selectionEnd && editor.value[pos] === '}') {
      const { lineStart } = lineColAt(pos);
      const before = editor.value.slice(lineStart, pos);
      const baseIndent = /^[ \t]*/.exec(before)?.[0] || '';
      const innerIndent = `${baseIndent}\t`;
      e.preventDefault();
      insertTextAtCursor(`\n${innerIndent}\n${baseIndent}`);
      const caret = pos + 1 + innerIndent.length;
      editor.setSelectionRange(caret, caret);
      updateCursor();
      return;
    }
    const { lineStart } = lineColAt(pos);
    const before = editor.value.slice(lineStart, pos);
    const indentMatch = /^[ \t]*/.exec(before);
    let indent = indentMatch ? indentMatch[0] : '';
    if (/\{\s*$/.test(before.trimEnd())) indent += '\t';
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
    hoverDocWord = null;
    updateGutter();
    updateHighlight();
    updateCursor();
    updateAutocomplete();
    updateFunctionDoc();
    scheduleCompile();
  });
  els.editor.addEventListener('keydown', (e) => {
    hoverDocWord = null;
    if (e.key !== 'Escape' && e.key !== 'ArrowUp' && e.key !== 'ArrowDown') hideFunctionDoc();
    onEditorKeyDown(e);
  });
  els.editor.addEventListener('scroll', () => {
    hideFunctionDoc();
    syncGutterScroll();
    syncHighlightScroll();
    if (autocompleteState.items.length > 0) positionAutocomplete();
  }, { passive: true });
  els.editor.addEventListener('click', () => {
    hoverDocWord = null;
    updateCursor();
    updateAutocomplete();
    updateFunctionDoc();
  });
  els.editor.addEventListener('keyup', (e) => {
    updateCursor();
    if (!['ArrowDown', 'ArrowUp', 'Enter', 'Tab', 'Escape'].includes(e.key)) {
      updateAutocomplete();
    }
    updateFunctionDoc();
  });
  els.editor.addEventListener('mousemove', onEditorMouseMove);
  els.editor.addEventListener('mouseleave', () => {
    if (hoverDocWord) {
      hoverDocWord = null;
      hideFunctionDoc();
    }
  });
  els.editor.addEventListener('select', () => {
    hoverDocWord = null;
    updateCursor();
    updateFunctionDoc();
  });
  els.editor.addEventListener('focus', updateCursor);
  els.editor.addEventListener('blur', () => {
    closeAutocomplete();
    hideFunctionDoc();
  });
  if (els.wrapToggle) {
    els.wrapToggle.addEventListener('click', () => setEditorWrap(!editorWrap));
  }
  if (els.autoCompileToggle) {
    els.autoCompileToggle.addEventListener('click', () => {
      const willCompile = !autoCompile && compileDirty;
      setAutoCompile(!autoCompile);
      if (!willCompile) saveState();
      showToast(autoCompile ? 'Auto compile on' : 'Auto compile off');
    });
  }

  if (els.loadExampleBtn) {
    els.loadExampleBtn.addEventListener('click', () => {
      setExamplePanelOpen(els.examplePanel.hidden);
    });
  }
  if (els.exampleList) els.exampleList.addEventListener('click', onExampleOptionClick);
  if (els.minEditorBtn) els.minEditorBtn.addEventListener('click', () => setPaneMinimized('editor', true));
  if (els.minOutputBtn) els.minOutputBtn.addEventListener('click', () => setPaneMinimized('output', true));
  if (els.minGraphBtn) els.minGraphBtn.addEventListener('click', () => setPaneMinimized('graph', true));
  if (els.restoreEditorBtn) els.restoreEditorBtn.addEventListener('click', () => setPaneMinimized('editor', false));
  if (els.restoreOutputBtn) els.restoreOutputBtn.addEventListener('click', () => setPaneMinimized('output', false));
  if (els.restoreGraphBtn) els.restoreGraphBtn.addEventListener('click', () => setPaneMinimized('graph', false));
  if (els.versionSelect) els.versionSelect.addEventListener('change', onVersionChange);
  if (els.importBtn && els.importFileInput) {
    els.importBtn.addEventListener('click', () => els.importFileInput.click());
    els.importFileInput.addEventListener('change', onImportFileChange);
  }
  if (els.exportBtn) els.exportBtn.addEventListener('click', exportSource);
  if (els.rerunBtn) els.rerunBtn.addEventListener('click', resetAndRun);
  if (els.openOutputBtn) els.openOutputBtn.addEventListener('click', openOutputTab);
  els.copyAllBtn.addEventListener('click', copyAll);
  els.graphResetBtn.addEventListener('click', resetGraphView);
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
          layoutGraphAspect();
          if (typeof graph.resize === 'function') graph.resize();
          if (hasActualAspectGrid()) scheduleApplyGrid();
        } catch (err) {
          console.warn('Desmoscript: could not resize graph', err);
        }
      });
    });
    observer.observe(els.desmosGraph.parentElement || els.desmosGraph);
  }

  if (typeof ResizeObserver !== 'undefined' && els.editorShell) {
    let editorResizeRaf = 0;
    const editorObserver = new ResizeObserver(() => {
      cancelAnimationFrame(editorResizeRaf);
      editorResizeRaf = requestAnimationFrame(() => {
        if (editorWrap) updateGutter();
        syncHighlightScroll();
        if (autocompleteState.items.length > 0) positionAutocomplete();
      });
    });
    editorObserver.observe(els.editorShell);
  }

  els.guideBtn.addEventListener('click', openGuide);
  els.guideCloseBtn.addEventListener('click', closeGuide);
  els.drawerBackdrop.addEventListener('click', closeGuide);

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (els.guideDrawer.classList.contains('open')) {
        e.preventDefault();
        closeGuide();
      } else if (els.examplePanel && !els.examplePanel.hidden) {
        e.preventDefault();
        setExamplePanelOpen(false);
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
  highlightCodeBlocks(document);
  setupOutputMode();
  setupSync();
  populateVersionSelect();
  wireEvents();
  // Start loading the Desmos API in parallel with examples and the first compile.
  initGraph();
  await loadExamples();

  const saved = loadState();
  let restored = false;
  if (saved && typeof saved.source === 'string') {
    if (typeof saved.autoCompile === 'boolean') setAutoCompile(saved.autoCompile);
    if (saved.manualVersion && typeof saved.version === 'string') {
      if (setSelectedVersion(saved.version)) manualVersion = true;
    }
    const ex = examples.find((e) => e.id === saved.exampleId) || null;
    currentExample = ex;
    currentFileName =
      typeof saved.fileName === 'string' && saved.fileName.trim()
        ? saved.fileName
        : ex
          ? ex.file || 'program.desmo'
          : 'program.desmo';
    setCurrentExample(ex ? ex.id : null);
    setEditorSource(saved.source);
    runCompile();
    restored = true;
  }

  if (!restored) {
    if (examples.length > 0) {
      await selectExample(examples[0]);
    } else {
      currentExample = null;
      currentFileName = 'program.desmo';
      setCurrentExample(null);
      setEditorSource(FALLBACK_SOURCE);
      runCompile();
    }
  }

  if (graphReady) resetGraphView();
  updateGutter();
  updateHighlight();
  updateCursor();
  if (!OUTPUT_MODE && Number.isInteger(INITIAL_LINE) && INITIAL_LINE > 0) {
    jumpToLine(INITIAL_LINE);
  }
}

init();
