/**
 * Friendly Desmoscript built-ins and how they become Desmos LaTeX.
 *
 * Each entry has:
 *   minArgs / maxArgs — allowed argument count (Infinity for variadic)
 *   emit(args)        — args are already-compiled LaTeX strings
 */

const call = (name, args) => `\\operatorname{${name}}\\left(${args.join(',')}\\right)`;
const unaryOp = (name) => ({
  minArgs: 1,
  maxArgs: 1,
  emit: (a) => call(name, a),
});
const trig = (macro) => ({
  minArgs: 1,
  maxArgs: 1,
  emit: (a) => `\\${macro}\\left(${a[0]}\\right)`,
});

const B = {};

// Trigonometry and inverse trigonometry.
B.sin = trig('sin');
B.cos = trig('cos');
B.tan = trig('tan');
B.csc = trig('csc');
B.sec = trig('sec');
B.cot = trig('cot');
B.arcsin = trig('arcsin');
B.arccos = trig('arccos');
B.arctan = trig('arctan');
B.asin = B.arcsin;
B.acos = B.arccos;
B.atan = B.arctan;
B.arccsc = unaryOp('arccsc');
B.arcsec = unaryOp('arcsec');
B.arccot = unaryOp('arccot');
B.acsc = B.arccsc;
B.asec = B.arcsec;
B.acot = B.arccot;

// Hyperbolic functions.
B.sinh = trig('sinh');
B.cosh = trig('cosh');
B.tanh = trig('tanh');
B.csch = unaryOp('csch');
B.sech = unaryOp('sech');
B.coth = unaryOp('coth');
B.arcsinh = unaryOp('arcsinh');
B.arccosh = unaryOp('arccosh');
B.arctanh = unaryOp('arctanh');
B.asinh = B.arcsinh;
B.acosh = B.arccosh;
B.atanh = B.arctanh;

// Powers, roots, logs.
B.sqrt = { minArgs: 1, maxArgs: 1, emit: (a) => `\\sqrt{${a[0]}}` };
B.nthroot = { minArgs: 2, maxArgs: 2, emit: (a) => call('nthroot', a) };
B.exp = { minArgs: 1, maxArgs: 1, emit: (a) => `\\exp\\left(${a[0]}\\right)` };
B.ln = { minArgs: 1, maxArgs: 1, emit: (a) => `\\ln\\left(${a[0]}\\right)` };
B.log = {
  minArgs: 1,
  maxArgs: 2,
  emit: (a) =>
    a.length === 1 ? `\\log\\left(${a[0]}\\right)` : `\\frac{\\ln\\left(${a[0]}\\right)}{\\ln\\left(${a[1]}\\right)}`,
};
B.log2 = { minArgs: 1, maxArgs: 1, emit: (a) => `\\log_{2}\\left(${a[0]}\\right)` };
B.log10 = { minArgs: 1, maxArgs: 1, emit: (a) => `\\log_{10}\\left(${a[0]}\\right)` };

// Rounding and number theory.
B.abs = { minArgs: 1, maxArgs: 1, emit: (a) => `\\left|${a[0]}\\right|` };
B.floor = unaryOp('floor');
B.ceil = unaryOp('ceil');
B.round = { minArgs: 1, maxArgs: 2, emit: (a) => call('round', a) };
B.sign = unaryOp('sign');
B.mod = { minArgs: 2, maxArgs: 2, emit: (a) => call('mod', a) };
B.gcd = { minArgs: 2, maxArgs: 2, emit: (a) => call('gcd', a) };
B.lcm = { minArgs: 2, maxArgs: 2, emit: (a) => call('lcm', a) };
B.hypot = { minArgs: 2, maxArgs: 2, emit: (a) => call('hypot', a) };

B.min = { minArgs: 1, maxArgs: Infinity, emit: (a) => `\\min\\left(${a.join(',')}\\right)` };
B.max = { minArgs: 1, maxArgs: Infinity, emit: (a) => `\\max\\left(${a.join(',')}\\right)` };

// A classic helper made from Desmos' own min/max.
B.clamp = {
  minArgs: 3,
  maxArgs: 3,
  emit: (a) => `\\min\\left(\\max\\left(${a[1]},${a[0]}\\right),${a[2]}\\right)`,
};

// Lists and statistics.
B.length = unaryOp('length');
B.len = B.length;
B.mean = unaryOp('mean');
B.median = unaryOp('median');
B.total = unaryOp('total');
B.sort = unaryOp('sort');
B.unique = unaryOp('unique');
B.shuffle = unaryOp('shuffle');
B.stdev = unaryOp('stdev');
B.stdevp = unaryOp('stdevp');
B.mad = unaryOp('mad');
B.var = unaryOp('var');
B.variance = B.var;
B.repeat = { minArgs: 2, maxArgs: 2, emit: (a) => call('repeat', a) };
B.join = {
  minArgs: 2,
  maxArgs: Infinity,
  emit: (a) => call('join', a),
};
B.cov = { minArgs: 2, maxArgs: 2, emit: (a) => call('cov', a) };

// Matrices and vectors.
B.transpose = unaryOp('transpose');
B.det = unaryOp('det');
B.trace = unaryOp('trace');
B.rank = unaryOp('rank');
B.rref = unaryOp('rref');
B.dot = {
  minArgs: 2,
  maxArgs: 2,
  emit: (a) =>
    `\\left(\\operatorname{transpose}\\left(${a[0]}\\right)\\cdot \\left(${a[1]}\\right)\\right)\\left[1;1\\right]`,
};
B.corr = { minArgs: 2, maxArgs: 2, emit: (a) => call('corr', a) };
B.quantile = { minArgs: 2, maxArgs: 2, emit: (a) => call('quantile', a) };
B.quartile = { minArgs: 2, maxArgs: 2, emit: (a) => call('quartile', a) };
B.random = { minArgs: 0, maxArgs: 0, emit: () => `\\operatorname{random}\\left(\\right)` };

/** Constants built into Desmos, mapped to their LaTeX. */
export const BUILTIN_CONSTANTS = new Map([
  ['pi', '\\pi'],
  ['tau', '\\tau'],
  ['e', 'e'],
  ['inf', '\\infty'],
  ['infinity', '\\infty'],
]);

/** Built-in names that are handled specially by the compiler rather than emitted directly. */
export const SPECIAL_BUILTINS = new Set(['sum', 'prod', 'vector']);

/** Built-in color constructors and helpers (compile-time values, not Desmos expressions). */
export const COLOR_BUILTIN_NAMES = new Set(['color', 'rgb', 'hsv', 'mix', 'lighten', 'darken']);

/** Every name that user declarations may not reuse. */
export const RESERVED_BUILTIN_NAMES = new Set([
  ...Object.keys(B),
  ...BUILTIN_CONSTANTS.keys(),
  ...SPECIAL_BUILTINS,
  ...COLOR_BUILTIN_NAMES,
  'grid',
]);

export { B as BUILTINS };

/** Human-readable argument count, e.g. "2 arguments" or "1 or 2 arguments". */
export function arityText(min, max) {
  if (max === Infinity) return min === 1 ? 'at least 1 argument' : `at least ${min} arguments`;
  if (min === max) return `${min} argument${min === 1 ? '' : 's'}`;
  return `${min} or ${max} arguments`;
}
