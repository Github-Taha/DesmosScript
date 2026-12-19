import { DesmoError } from './errors.js';

/** Words that cannot be used as ordinary identifiers. */
export const KEYWORDS = new Map([
  ['let', 'LET'],
  ['fn', 'FN'],
  ['shape', 'SHAPE'],
  ['plot', 'PLOT'],
  ['where', 'WHERE'],
  ['for', 'FOR'],
  ['in', 'IN'],
  ['if', 'IF'],
  ['then', 'THEN'],
  ['else', 'ELSE'],
  ['and', 'AND'],
  ['or', 'OR'],
  ['not', 'NOT'],
  ['true', 'TRUE'],
  ['false', 'FALSE'],
  ['return', 'RETURN'],
  ['tick', 'TICK'],
  ['action', 'ACTION'],
  ['update', 'UPDATE'],
]);

export const KEYWORD_LIST = [...KEYWORDS.keys()];

const TWO_CHAR = new Map([
  ['..', 'RANGE'],
  ['==', 'EQ'],
  ['!=', 'NEQ'],
  ['<=', 'LTE'],
  ['>=', 'GTE'],
  ['&&', 'AND'],
  ['||', 'OR'],
  ['+=', 'ADD_ASSIGN'],
  ['-=', 'SUB_ASSIGN'],
  ['*=', 'MUL_ASSIGN'],
  ['/=', 'DIV_ASSIGN'],
]);

const ONE_CHAR = new Map([
  ['+', 'PLUS'],
  ['-', 'MINUS'],
  ['*', 'STAR'],
  ['/', 'SLASH'],
  ['%', 'PERCENT'],
  ['^', 'CARET'],
  ['(', 'LPAREN'],
  [')', 'RPAREN'],
  ['[', 'LBRACKET'],
  [']', 'RBRACKET'],
  ['{', 'LBRACE'],
  ['}', 'RBRACE'],
  [',', 'COMMA'],
  [':', 'COLON'],
  [';', 'SEMI'],
  ['.', 'DOT'],
  ['=', 'ASSIGN'],
  ['<', 'LT'],
  ['>', 'GT'],
  ['!', 'NOT'],
]);

function isDigit(ch) {
  return ch >= '0' && ch <= '9';
}

function isIdentStart(ch) {
  return (ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || ch === '_';
}

function isIdentPart(ch) {
  return isIdentStart(ch) || isDigit(ch);
}

/**
 * Turn Desmoscript source into a flat token stream.
 * Newlines are preserved as NEWLINE tokens; the parser decides what they mean.
 */
export function tokenize(source) {
  const src = String(source);
  const tokens = [];
  let i = 0;
  let line = 1;
  let col = 1;
  const len = src.length;
  const here = () => ({ line, col });

  function advance(n = 1) {
    for (let k = 0; k < n; k++) {
      if (src[i] === '\n') {
        line++;
        col = 1;
      } else {
        col++;
      }
      i++;
    }
  }

  function add(type, value, startLine, startCol, startIndex) {
    tokens.push({ type, value, line: startLine, col: startCol, start: startIndex, end: i });
  }

  while (i < len) {
    const ch = src[i];
    const next = src[i + 1];

    // Whitespace (newlines are tokens).
    if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\f' || ch === '\v') {
      advance();
      continue;
    }
    if (ch === '\n') {
      const l = here();
      const s = i;
      add('NEWLINE', '\n', l.line, l.col, s);
      advance();
      continue;
    }

    // Comments.
    if (ch === '#' || (ch === '/' && next === '/')) {
      while (i < len && src[i] !== '\n') advance();
      continue;
    }
    if (ch === '/' && next === '*') {
      const l = here();
      advance(2);
      let closed = false;
      while (i < len) {
        if (src[i] === '*' && src[i + 1] === '/') {
          advance(2);
          closed = true;
          break;
        }
        advance();
      }
      if (!closed) throw new DesmoError('Unterminated block comment.', l, 'E_LEX');
      continue;
    }

    const l = here();
    const start = i;

    // Numbers: 12, 3.5, .5, 6.02e23. A dot followed by another dot is the range operator.
    if (isDigit(ch) || (ch === '.' && isDigit(next))) {
      if (ch === '.') advance();
      while (i < len && isDigit(src[i])) advance();
      if (src[i] === '.' && isDigit(src[i + 1])) {
        advance();
        while (i < len && isDigit(src[i])) advance();
      }
      if (src[i] === 'e' || src[i] === 'E') {
        let j = i + 1;
        if (src[j] === '+' || src[j] === '-') j++;
        if (isDigit(src[j])) {
          advance(j - i);
          while (i < len && isDigit(src[i])) advance();
        }
      }
      add('NUMBER', src.slice(start, i), l.line, l.col, start);
      continue;
    }

    // Identifiers and keywords.
    if (isIdentStart(ch)) {
      advance();
      while (i < len && isIdentPart(src[i])) advance();
      const word = src.slice(start, i);
      const type = KEYWORDS.get(word) || 'IDENT';
      add(type, word, l.line, l.col, start);
      continue;
    }

    // Two-character operators (must be checked before single characters).
    const pair = ch + next;
    if (TWO_CHAR.has(pair)) {
      advance(2);
      add(TWO_CHAR.get(pair), pair, l.line, l.col, start);
      continue;
    }

    // Single-character operators and punctuation.
    if (ch === '&' || ch === '|') {
      throw new DesmoError(`Unexpected '${ch}'. Use '${ch}${ch}' or '${ch === '&' ? 'and' : 'or'}'.`, l, 'E_LEX');
    }
    if (ONE_CHAR.has(ch)) {
      advance();
      add(ONE_CHAR.get(ch), ch, l.line, l.col, start);
      continue;
    }
    if (ch === '"' || ch === "'") {
      throw new DesmoError('Strings are not part of Desmoscript. Desmos works with numbers, lists and points.', l, 'E_LEX');
    }
    throw new DesmoError(`Unexpected character '${ch}'.`, l, 'E_LEX');
  }

  tokens.push({ type: 'EOF', value: '', line, col, start: len, end: len });
  return tokens;
}
