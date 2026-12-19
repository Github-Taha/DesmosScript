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

export const VERSION = '0.1.0';

/**
 * Compile Desmoscript source to Desmos-ready LaTeX expressions.
 *
 * Never throws for invalid user input: check `result.ok` and `result.errors`.
 *
 * @param {string} source
 * @returns {{
 *   ok: boolean,
 *   text: string,
 *   lines: Array<{latex: string, kind: string, sourceLine: number, note: string, style?: object}>,
 *   errors: DesmoError[],
 *   error: string | null,
 *   symbols: Record<string, {kind: string, desmos?: string, color?: string, arity?: number, internal?: boolean}>,
 *   desmosNames: Map<string, string>,
 *   ticker: {handlerLatex: string, minStepLatex: string, playing: boolean, loops: Array<object>} | null
 * }}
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
        symbols[name] = { kind: 'color', color: sym.color.hex };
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
      };
    }
    throw err;
  }
}

/** Compile and throw DesmoError on failure (handy in scripts and tests). */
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
