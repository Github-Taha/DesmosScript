/**
 * Error type shared by the lexer, parser and compiler.
 * `loc` is { line, col } (both 1-based).
 */
export class DesmoError extends Error {
  constructor(message, loc = {}, code = 'E_COMPILE') {
    super(message);
    this.name = 'DesmoError';
    this.code = code;
    this.line = loc.line ?? null;
    this.col = loc.col ?? null;
  }
}

/**
 * Render a compiler error with a source excerpt and a caret.
 * Works in Node and in the browser (no Node APIs used).
 */
export function formatError(err, source = '', filename = '<program>') {
  const where = err.line != null ? `${filename}:${err.line}:${err.col ?? 1}` : filename;
  let out = `${where}: ${err.message}`;
  if (source && err.line != null) {
    const lines = String(source).split(/\r?\n/);
    const text = lines[err.line - 1];
    if (text !== undefined) {
      out += `\n\n  ${String(err.line).padStart(3, ' ')} | ${text}\n`;
      out += `      | ${' '.repeat(Math.max(0, (err.col ?? 1) - 1))}^`;
    }
  }
  return out;
}

export function formatErrors(errors, source = '', filename = '<program>') {
  return errors.map((e) => formatError(e, source, filename)).join('\n\n');
}
