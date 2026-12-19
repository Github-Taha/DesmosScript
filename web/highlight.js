// Syntax highlighting for Desmoscript source.
//
// This is intentionally a small scanner rather than the real lexer: it must
// never throw while the user is still typing, and it must preserve every
// character of the source. It is shared by the playground editor and the
// static code blocks in the guide and documentation.

import { KEYWORDS } from '../src/lexer.js';
import { BUILTINS, BUILTIN_CONSTANTS, SPECIAL_BUILTINS, COLOR_BUILTIN_NAMES } from '../src/builtins.js';

const KEYWORD_SET = new Set(KEYWORDS.keys());
const CONSTANT_SET = new Set(BUILTIN_CONSTANTS.keys());
const FUNCTION_SET = new Set([...Object.keys(BUILTINS), ...SPECIAL_BUILTINS, ...COLOR_BUILTIN_NAMES]);
const TICK_OPTIONS = new Set(['auto', 'every', 'delay']);
const TICK_UNITS = new Set(['ms', 's']);
const STYLE_KEYS = new Set([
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
  'visible',
  'draggable',
  'clickable',
  'action',
]);
const LINE_STYLES = new Set(['solid', 'dashed', 'dotted']);

const NUMBER_RE = /^(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?/;
const IDENT_RE = /^[A-Za-z_][A-Za-z0-9_]*/;
const OPERATOR_RE = /^(?:\.\.|==|!=|<=|>=|&&|\|\||[+\-*/%^=<>!])/;
const PUNCT_RE = /^[()[\]{},:;.]/;

export function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function tokenSpan(cls, text) {
  return `<span class="${cls}">${escapeHtml(text)}</span>`;
}

function nextCharIsCallOpen(src, index) {
  let j = index;
  while (j < src.length && (src[j] === ' ' || src[j] === '\t' || src[j] === '\r')) j++;
  return src[j] === '(';
}

function isStatementStart(src, index) {
  for (let j = index - 1; j >= 0; j--) {
    const ch = src[j];
    if (ch === ' ' || ch === '\t' || ch === '\r') continue;
    return ch === '\n' || ch === ';' || ch === '{' || ch === '}';
  }
  return true;
}

/**
 * Return an HTML string with Desmoscript tokens wrapped in `tok-*` spans.
 * Every non-markup character of the input is preserved and escaped.
 */
export function highlightSource(source) {
  const src = String(source);
  const len = src.length;
  let out = '';
  let i = 0;
  let expectName = null; // 'let' | 'fn' | 'tick' | 'action' after the keyword
  let tickHeader = false;
  let inPlot = false;
  let inPlotStyle = false;

  while (i < len) {
    const ch = src[i];

    // Comments -----------------------------------------------------------------
    if (ch === '#' || (ch === '/' && src[i + 1] === '/')) {
      let end = src.indexOf('\n', i);
      if (end === -1) end = len;
      out += tokenSpan('tok-c', src.slice(i, end));
      i = end;
      continue;
    }
    if (ch === '/' && src[i + 1] === '*') {
      const close = src.indexOf('*/', i + 2);
      const end = close === -1 ? len : close + 2;
      const text = src.slice(i, end);
      out += tokenSpan('tok-c', text);
      if (text.includes('\n')) {
        tickHeader = false;
        inPlot = false;
        inPlotStyle = false;
        expectName = null;
      }
      i = end;
      continue;
    }

    // Newlines and plain whitespace --------------------------------------------
    if (ch === '\n') {
      out += '\n';
      i++;
      tickHeader = false;
      inPlot = false;
      inPlotStyle = false;
      expectName = null;
      continue;
    }
    if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\f' || ch === '\v') {
      out += ch;
      i++;
      continue;
    }

    // Numbers ------------------------------------------------------------------
    if ((ch >= '0' && ch <= '9') || (ch === '.' && src[i + 1] >= '0' && src[i + 1] <= '9')) {
      const m = NUMBER_RE.exec(src.slice(i));
      const text = m ? m[0] : ch;
      out += tokenSpan('tok-n', text);
      i += text.length;
      expectName = null;
      continue;
    }

    // Identifiers, keywords and built-ins --------------------------------------
    if ((ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || ch === '_') {
      const m = IDENT_RE.exec(src.slice(i));
      const word = m ? m[0] : ch;
      i += word.length;

      if (expectName) {
        const kind = expectName;
        expectName = null;
        const isTickOption = kind === 'tick' && TICK_OPTIONS.has(word);
        if (!isTickOption) {
          out += tokenSpan('tok-def', word);
          continue;
        }
      }

      if (inPlot && word === 'with') {
        out += tokenSpan('tok-k', word);
        inPlotStyle = true;
        continue;
      }
      if (inPlotStyle && (STYLE_KEYS.has(word) || LINE_STYLES.has(word))) {
        out += tokenSpan('tok-k', word);
        continue;
      }
      if (
        KEYWORD_SET.has(word) ||
        word === 'grid' ||
        (word === 'log' && isStatementStart(src, i - word.length) && !nextCharIsCallOpen(src, i))
      ) {
        out += tokenSpan('tok-k', word);
        if (word === 'let' || word === 'fn' || word === 'tick' || word === 'action') expectName = word;
        if (word === 'tick') tickHeader = true;
        if (word === 'plot') inPlot = true;
        continue;
      }
      if (tickHeader && (TICK_OPTIONS.has(word) || TICK_UNITS.has(word))) {
        out += tokenSpan('tok-k', word);
        continue;
      }
      if (CONSTANT_SET.has(word)) {
        out += tokenSpan('tok-b', word);
        continue;
      }
      if (FUNCTION_SET.has(word)) {
        out += tokenSpan('tok-f', word);
        continue;
      }
      if (nextCharIsCallOpen(src, i)) {
        out += tokenSpan('tok-fn', word);
        continue;
      }
      out += escapeHtml(word);
      continue;
    }

    // Operators and punctuation ------------------------------------------------
    const op = OPERATOR_RE.exec(src.slice(i));
    if (op) {
      out += tokenSpan('tok-o', op[0]);
      i += op[0].length;
      expectName = null;
      continue;
    }
    if (PUNCT_RE.test(ch)) {
      if (ch === '{') tickHeader = false;
      out += tokenSpan('tok-p', ch);
      i++;
      expectName = null;
      continue;
    }

    // Anything else (for example a stray quote while typing) -------------------
    out += escapeHtml(ch);
    i++;
    expectName = null;
  }

  return out;
}

/** Re-highlight static Desmoscript code blocks in a document. */
export function highlightCodeBlocks(root = document) {
  if (!root || typeof root.querySelectorAll !== 'function') return;
  root
    .querySelectorAll('pre.docs-code:not(.is-output) > code, pre.code-card > code')
    .forEach((code) => {
      code.innerHTML = highlightSource(code.textContent);
    });
}
