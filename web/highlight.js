// Syntax highlighting for Desmoscript source.
//
// This is intentionally a small scanner rather than the real lexer: it must
// never throw while the user is still typing, and it must preserve every
// character of the source. It is shared by the playground editor and the
// static code blocks in the guide and documentation.

import { KEYWORDS } from '../src/lexer.js';
import {
  BUILTINS,
  BUILTIN_CONSTANTS,
  BUILTIN_DOCS,
  SPECIAL_BUILTINS,
  COLOR_BUILTIN_NAMES,
} from '../src/builtins.js';

const KEYWORD_SET = new Set([...KEYWORDS.keys(), 'with', 'grid']);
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
const OPERATOR_RE = /^(?:\.\.|==|!=|<=|>=|&&|\|\||[+\-*/]=|[+\-*/%^=<>!])/;
const PUNCT_RE = /^[()[\]{},:;.]/;

export function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function tokenSpan(cls, text, title = '') {
  const attr = title ? ` title="${escapeHtml(title)}"` : '';
  return `<span class="${cls}"${attr}>${escapeHtml(text)}</span>`;
}

function nextCharIsCallOpen(src, index) {
  let j = index;
  while (j < src.length && (src[j] === ' ' || src[j] === '\t' || src[j] === '\r')) j++;
  return src[j] === '(';
}

function previousNonSpaceChar(src, index) {
  for (let j = index - 1; j >= 0; j--) {
    const ch = src[j];
    if (ch === ' ' || ch === '\t' || ch === '\r') continue;
    return ch;
  }
  return '';
}

function isStatementStart(src, index) {
  for (let j = index - 1; j >= 0; j--) {
    const ch = src[j];
    if (ch === ' ' || ch === '\t' || ch === '\r') continue;
    return ch === '\n' || ch === ';' || ch === '{' || ch === '}';
  }
  return true;
}

/** Remove comments while keeping line breaks and character positions stable. */
function stripComments(source) {
  const src = String(source);
  let out = '';
  for (let i = 0; i < src.length; ) {
    const ch = src[i];
    if (ch === '#' || (ch === '/' && src[i + 1] === '/')) {
      while (i < src.length && src[i] !== '\n') {
        out += ' ';
        i++;
      }
      continue;
    }
    if (ch === '/' && src[i + 1] === '*') {
      out += '  ';
      i += 2;
      while (i < src.length && !(src[i] === '*' && src[i + 1] === '/')) {
        out += src[i] === '\n' ? '\n' : ' ';
        i++;
      }
      if (i < src.length) {
        out += '  ';
        i += 2;
      }
      continue;
    }
    out += ch;
    i++;
  }
  return out;
}

function commentBlockBefore(lines, lineIndex) {
  const commentLines = [];
  for (let j = lineIndex - 1; j >= 0; j--) {
    const match = /^\s*(?:#|\/\/)\s?(.*)$/.exec(lines[j]);
    if (!match) break;
    commentLines.unshift(match[1].trim());
  }
  return commentLines.filter(Boolean).join(' ').trim();
}

/**
 * Read doc comments placed directly above `fn`, `shape`, `action`, and
 * `update` definitions. A comment uses `#` or `//`, like ordinary Desmoscript comments.
 */
export function extractDocstrings(source) {
  const docs = new Map();
  const lines = String(source ?? '').split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    let match = /^\s*fn\s+([A-Za-z][A-Za-z0-9_]*)\s*\(([^)]*)\)/.exec(line);
    if (match) {
      const params = match[2]
        .split(',')
        .map((part) => part.trim())
        .filter(Boolean);
      docs.set(match[1], {
        name: match[1],
        kind: 'function',
        params,
        signature: `${match[1]}(${params.join(', ')})`,
        summary: commentBlockBefore(lines, i),
        line: i + 1,
      });
      continue;
    }
    match = /^\s*shape\s+([A-Za-z][A-Za-z0-9_]*)\s*\(([^)]*)\)/.exec(line);
    if (match) {
      const params = match[2]
        .split(',')
        .map((part) => part.trim())
        .filter(Boolean);
      docs.set(match[1], {
        name: match[1],
        kind: 'shape',
        params,
        signature: `${match[1]}(${params.join(', ')})`,
        summary: commentBlockBefore(lines, i),
        line: i + 1,
      });
      continue;
    }
    match = /^\s*(action|update)\s+([A-Za-z][A-Za-z0-9_]*)/.exec(line);
    if (match) {
      const name = match[2];
      docs.set(name, {
        name,
        kind: match[1],
        params: [],
        signature: `${name}()`,
        summary: commentBlockBefore(lines, i),
        line: i + 1,
      });
    }
  }
  return docs;
}

/** Collect user-defined names so the highlighter can spot unknown variables. */
function collectDeclarations(source) {
  const clean = stripComments(source);
  const variables = new Set(['x', 'y', 't', 'dt']);
  const functions = new Set();
  const callables = new Set();

  for (const match of clean.matchAll(/\b(?:fn|shape)\s+([A-Za-z][A-Za-z0-9_]*)\s*\(([^)]*)\)/g)) {
    functions.add(match[1]);
    for (const part of match[2].split(',')) {
      const param = /^\s*([A-Za-z][A-Za-z0-9_]*)/.exec(part);
      if (param) variables.add(param[1]);
    }
  }
  for (const match of clean.matchAll(/\b(?:action|update)\s+([A-Za-z][A-Za-z0-9_]*)/g)) {
    callables.add(match[1]);
  }
  for (const match of clean.matchAll(/\blet\s+([A-Za-z][A-Za-z0-9_]*)/g)) {
    variables.add(match[1]);
  }
  for (const match of clean.matchAll(/(?:^|[\n;{])\s*([A-Za-z][A-Za-z0-9_]*)\s*(?:[+\-*/]=|=(?!=))/g)) {
    if (!KEYWORD_SET.has(match[1]) && !FUNCTION_SET.has(match[1])) variables.add(match[1]);
  }
  for (const match of clean.matchAll(/(?:,|\bfor)\s+([A-Za-z][A-Za-z0-9_]*)\s+in\b/g)) {
    variables.add(match[1]);
  }
  for (const match of clean.matchAll(/\b(?:sum|prod)\s*\([^,]*,\s*([A-Za-z][A-Za-z0-9_]*)\s*,/g)) {
    variables.add(match[1]);
  }
  return { variables, functions, callables };
}

function docTitle(name, docs) {
  const builtin = BUILTIN_DOCS.get(name);
  if (builtin) return `${builtin.signature} - ${builtin.summary}`;
  const custom = docs.get(name);
  if (custom) return `${custom.signature}${custom.summary ? ` - ${custom.summary}` : ''}`;
  return '';
}

function nextLineAfterNewline(src, index) {
  let j = index + 1;
  while (j < src.length && (src[j] === ' ' || src[j] === '\t' || src[j] === '\r')) j++;
  return src.slice(j);
}

/**
 * Return an HTML string with Desmoscript tokens wrapped in `tok-*` spans.
 * Every non-markup character of the input is preserved and escaped.
 */
export function highlightSource(source) {
  const src = String(source);
  const len = src.length;
  const docs = extractDocstrings(src);
  const { variables, functions, callables } = collectDeclarations(src);
  let out = '';
  let i = 0;
  let expectName = null; // 'let' | 'fn' | 'tick' | 'action' | 'update' after the keyword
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
      const rest = nextLineAfterNewline(src, i - 1);
      if (inPlot || inPlotStyle) {
        if (/^(?:with|where|for)\b/.test(rest)) {
          inPlot = true;
          inPlotStyle = false;
          tickHeader = false;
          expectName = null;
          continue;
        }
        if (inPlotStyle && /^(?:,|[A-Za-z_][A-Za-z0-9_]*\s*=)/.test(rest)) {
          inPlot = true;
          tickHeader = false;
          expectName = null;
          continue;
        }
      }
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

    // Identifiers, keywords, and built-ins -------------------------------------
    if ((ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || ch === '_') {
      const m = IDENT_RE.exec(src.slice(i));
      const word = m ? m[0] : ch;
      const start = i;
      i += word.length;
      const prevChar = previousNonSpaceChar(src, start);

      if (expectName) {
        const kind = expectName;
        expectName = null;
        const isTickOption = kind === 'tick' && TICK_OPTIONS.has(word);
        if (!isTickOption) {
          if (kind === 'fn' || kind === 'shape' || kind === 'action' || kind === 'update') {
            out += tokenSpan('tok-fn', word, docTitle(word, docs));
          } else {
            out += tokenSpan('tok-def', word);
          }
          continue;
        }
      }

      if (word === 'with') {
        out += tokenSpan('tok-k', word);
        inPlotStyle = true;
        continue;
      }
      if (inPlotStyle && (STYLE_KEYS.has(word) || LINE_STYLES.has(word))) {
        out += tokenSpan('tok-style', word);
        continue;
      }
      if (prevChar === '.') {
        out += tokenSpan('tok-member', word);
        continue;
      }
      if (KEYWORD_SET.has(word)) {
        const statementKeyword =
          word === 'let' || word === 'fn' || word === 'shape' || word === 'tick' || word === 'action' || word === 'update' || word === 'grid';
        out += tokenSpan('tok-k', word);
        if (word === 'let' || word === 'fn' || word === 'shape' || word === 'tick' || word === 'action' || word === 'update') {
          expectName = word;
        }
        if (word === 'tick') tickHeader = true;
        if (word === 'plot') {
          inPlot = true;
          inPlotStyle = false;
        } else if (statementKeyword) {
          inPlot = false;
          inPlotStyle = false;
        }
        continue;
      }
      if (word === 'log' && isStatementStart(src, start) && !nextCharIsCallOpen(src, i)) {
        out += tokenSpan('tok-k', word);
        inPlot = false;
        inPlotStyle = false;
        continue;
      }
      if (tickHeader && (TICK_OPTIONS.has(word) || TICK_UNITS.has(word))) {
        out += tokenSpan('tok-k', word);
        continue;
      }
      if (CONSTANT_SET.has(word)) {
        out += tokenSpan('tok-b', word, docTitle(word, docs));
        continue;
      }
      if (FUNCTION_SET.has(word)) {
        out += tokenSpan('tok-f', word, docTitle(word, docs));
        continue;
      }
      if (functions.has(word) || callables.has(word)) {
        out += tokenSpan('tok-fn', word, docTitle(word, docs));
        continue;
      }
      if (variables.has(word)) {
        out += tokenSpan('tok-v', word);
        continue;
      }
      if (word === 'dt') {
        out += tokenSpan('tok-v', word);
        continue;
      }
      out += tokenSpan('tok-unknown', word);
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
      if (ch === ';' || ch === '{' || ch === '}') {
        inPlot = false;
        inPlotStyle = false;
      }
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
