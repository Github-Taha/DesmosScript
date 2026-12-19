import { parse } from './parser.js';
import { Compiler, compileAst, formatNumber } from './compiler.js';
import { DesmoError, formatError, formatErrors } from './errors.js';
import { tokenize } from './lexer.js';
import {
  BUILTINS,
  BUILTIN_CONSTANTS,
  BUILTIN_DOCS,
  RESERVED_BUILTIN_NAMES,
  COLOR_BUILTIN_NAMES,
} from './builtins.js';
import {
  CURRENT_VERSION,
  VERSIONS,
  detectVersionDirective,
  detectProgramNameDirective,
  normalizeVersion,
  resolveVersion,
  getLegacyCompiler,
  getVersionInfo,
  versionLabel,
} from './versioning.js';

export const VERSION = CURRENT_VERSION;

function compileCurrent(src) {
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

function withVersion(result, version, sourceVersion, programName) {
  return {
    ...result,
    name: programName ?? null,
    ticker: result.ticker ?? null,
    grid: result.grid ?? null,
    logs: result.logs ?? [],
    actions: result.actions ?? [],
    version,
    sourceVersion,
  };
}

function versionErrorResult(src, error, sourceVersion, programName) {
  return {
    ok: false,
    text: '',
    lines: [],
    errors: [error],
    error: formatError(error, src, 'program'),
    symbols: {},
    desmosNames: new Map(),
    name: programName ?? null,
    ticker: null,
    grid: null,
    logs: [],
    actions: [],
    version: null,
    sourceVersion,
  };
}

/**
 * Compile Desmoscript source to Desmos-ready LaTeX expressions.
 *
 * The compiler version comes from `options.version` when given, otherwise
 * from a leading `# desmoscript vX.Y` comment, otherwise the current version.
 * Never throws for invalid user input: check `result.ok` and `result.errors`.
 *
 * @param {string} source
 * @param {{version?: string}|string} [options]
 * @returns {{
 *   ok: boolean,
 *   text: string,
 *   lines: Array<{latex: string, kind: string, sourceLine: number, note: string, style?: object}>,
 *   errors: DesmoError[],
 *   error: string | null,
 *   symbols: Record<string, {kind: string, desmos?: string, color?: string, dynamic?: boolean, arity?: number, internal?: boolean}>,
 *   desmosNames: Map<string, string>,
 *   name: string | null,
 *   ticker: {handlerLatex: string, minStepLatex: string, playing: boolean, loops: Array<object>} | null,
 *   grid: {options: Record<string, object>, helpers: Array<{desmos: string, latex: string}>} | null,
 *   logs: Array<{name: string, kind: string, latex: string, value: any, color?: string, sourceLine: number, loop?: string}>,
 *   actions: Array<{name: string, sourceLine: number, updates: string[], latex: string}>,
 *   version: string | null,
 *   sourceVersion: string | null
 * }}
 */
export function compile(source, options = {}) {
  const src = String(source ?? '');
  const requestedVersion =
    typeof options === 'string' ? options : options && typeof options === 'object' ? options.version : undefined;
  const resolved = resolveVersion(src, requestedVersion);
  const programName = detectProgramNameDirective(src).name;
  if (resolved.error) {
    return versionErrorResult(src, resolved.error, resolved.sourceVersion, programName);
  }

  const { version, sourceVersion } = resolved;
  if (version === CURRENT_VERSION) {
    return withVersion(compileCurrent(src), version, sourceVersion, programName);
  }

  const legacyCompile = getLegacyCompiler(version);
  if (!legacyCompile) {
    const error = new DesmoError(
      `Unknown Desmoscript version '${version}'. Available versions: ${VERSIONS.map((v) => v.version).join(', ')}.`,
      {},
      'E_VERSION',
    );
    return versionErrorResult(src, error, sourceVersion, programName);
  }
  return withVersion(legacyCompile(src), version, sourceVersion, programName);
}

/** Compile and throw DesmoError on failure (handy in scripts and tests). */
export function compileOrThrow(source, options = {}) {
  const result = compile(source, options);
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
  BUILTIN_DOCS,
  RESERVED_BUILTIN_NAMES,
  COLOR_BUILTIN_NAMES,
  CURRENT_VERSION,
  VERSIONS,
  detectVersionDirective,
  detectProgramNameDirective,
  normalizeVersion,
  resolveVersion,
  getLegacyCompiler,
  getVersionInfo,
  versionLabel,
};
