import { parse } from './parser.js';
import { Compiler, compileAst, formatNumber } from './compiler.js';
import { DesmoError, formatError, formatErrors } from './errors.js';
import { tokenize } from './lexer.js';
import {
  BUILTINS,
  BUILTIN_CONSTANTS,
  RESERVED_BUILTIN_NAMES,
  COLOR_BUILTIN_NAMES,
} from './builtins.js';

export const VERSION = '1.16.0';

/**
 * Compile Desmoscript v1.16 source to Desmos-ready LaTeX expressions.
 *
 * Never throws for invalid user input: check `result.ok` and `result.errors`.
 */
export function compile(source) {
  const src = String(source ?? '');
  try {
    const ast = parse(src);
    const compiler = new Compiler(src);
    const lines = compiler.compileProgram(ast);
    const symbols = {};
    const desmosNames = new Map();
    for (const [name, sym] of compiler.globals) {
      if (sym.kind === 'color') {
        symbols[name] = {
          kind: 'color',
          desmos: sym.desmos,
          ...(sym.color.dynamic ? { dynamic: true } : {}),
          ...(sym.color.hex ? { color: sym.color.hex } : {}),
        };
        if (!sym.internal) desmosNames.set(name, sym.desmos);
        continue;
      }
      symbols[name] = {
        kind: sym.kind,
        desmos: sym.desmos,
        ...(sym.kind === 'fn' ? { arity: sym.arity } : {}),
        ...(sym.internal ? { internal: true } : {}),
      };
      if (!sym.internal) desmosNames.set(name, sym.desmos);
    }
    return {
      ok: true,
      text: lines.map((line) => line.latex).join('\n'),
      lines,
      errors: [],
      error: null,
      symbols,
      desmosNames,
      ticker: compiler.ticker,
      grid: compiler.grid,
      logs: compiler.logs,
      actions: compiler.actionList,
    };
  } catch (err) {
    if (err instanceof DesmoError) {
      return {
        ok: false,
        text: '',
        lines: [],
        errors: [err],
        error: formatError(err, src, 'program'),
        symbols: {},
        desmosNames: new Map(),
        ticker: null,
        grid: null,
        logs: [],
        actions: [],
      };
    }
    throw err;
  }
}

/** Compile and throw DesmoError on failure. */
export function compileOrThrow(source) {
  const result = compile(source);
  if (!result.ok) throw result.errors[0];
  return result;
}

export {
  DesmoError,
  formatError,
  formatErrors,
  parse,
  tokenize,
  Compiler,
  compileAst,
  formatNumber,
  BUILTINS,
  BUILTIN_CONSTANTS,
  RESERVED_BUILTIN_NAMES,
  COLOR_BUILTIN_NAMES,
};
