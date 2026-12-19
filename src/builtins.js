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

const BUILTIN_DOC_ENTRIES = [
  // Trigonometry.
  ['sin', 'Trigonometry', 'sin(x)', 'Sine of an angle in radians.'],
  ['cos', 'Trigonometry', 'cos(x)', 'Cosine of an angle in radians.'],
  ['tan', 'Trigonometry', 'tan(x)', 'Tangent of an angle in radians.'],
  ['csc', 'Trigonometry', 'csc(x)', 'Cosecant: 1 / sin(x).'],
  ['sec', 'Trigonometry', 'sec(x)', 'Secant: 1 / cos(x).'],
  ['cot', 'Trigonometry', 'cot(x)', 'Cotangent: cos(x) / sin(x).'],
  ['arcsin', 'Trigonometry', 'arcsin(x)', 'Inverse sine: the angle whose sine is x.'],
  ['arccos', 'Trigonometry', 'arccos(x)', 'Inverse cosine: the angle whose cosine is x.'],
  ['arctan', 'Trigonometry', 'arctan(x)', 'Inverse tangent: the angle whose tangent is x.'],
  ['asin', 'Trigonometry', 'asin(x)', 'Alias for arcsin(x).'],
  ['acos', 'Trigonometry', 'acos(x)', 'Alias for arccos(x).'],
  ['atan', 'Trigonometry', 'atan(x)', 'Alias for arctan(x).'],
  ['arccsc', 'Trigonometry', 'arccsc(x)', 'Inverse cosecant.'],
  ['arcsec', 'Trigonometry', 'arcsec(x)', 'Inverse secant.'],
  ['arccot', 'Trigonometry', 'arccot(x)', 'Inverse cotangent.'],
  ['acsc', 'Trigonometry', 'acsc(x)', 'Alias for arccsc(x).'],
  ['asec', 'Trigonometry', 'asec(x)', 'Alias for arcsec(x).'],
  ['acot', 'Trigonometry', 'acot(x)', 'Alias for arccot(x).'],
  // Hyperbolic functions.
  ['sinh', 'Hyperbolic', 'sinh(x)', 'Hyperbolic sine.'],
  ['cosh', 'Hyperbolic', 'cosh(x)', 'Hyperbolic cosine.'],
  ['tanh', 'Hyperbolic', 'tanh(x)', 'Hyperbolic tangent.'],
  ['csch', 'Hyperbolic', 'csch(x)', 'Hyperbolic cosecant: 1 / sinh(x).'],
  ['sech', 'Hyperbolic', 'sech(x)', 'Hyperbolic secant: 1 / cosh(x).'],
  ['coth', 'Hyperbolic', 'coth(x)', 'Hyperbolic cotangent: cosh(x) / sinh(x).'],
  ['arcsinh', 'Hyperbolic', 'arcsinh(x)', 'Inverse hyperbolic sine.'],
  ['arccosh', 'Hyperbolic', 'arccosh(x)', 'Inverse hyperbolic cosine.'],
  ['arctanh', 'Hyperbolic', 'arctanh(x)', 'Inverse hyperbolic tangent.'],
  ['asinh', 'Hyperbolic', 'asinh(x)', 'Alias for arcsinh(x).'],
  ['acosh', 'Hyperbolic', 'acosh(x)', 'Alias for arccosh(x).'],
  ['atanh', 'Hyperbolic', 'atanh(x)', 'Alias for arctanh(x).'],
  // Powers, logs, and rounding.
  ['sqrt', 'Powers and rounding', 'sqrt(x)', 'Square root of x.'],
  ['nthroot', 'Powers and rounding', 'nthroot(x, n)', 'The n-th root of x.'],
  ['exp', 'Powers and rounding', 'exp(x)', 'e raised to the power x.'],
  ['ln', 'Powers and rounding', 'ln(x)', 'Natural logarithm of x.'],
  ['log', 'Powers and rounding', 'log(x)', 'Base-10 logarithm of x.'],
  ['log', 'Powers and rounding', 'log(x, base)', 'Logarithm of x with the given base.'],
  ['log2', 'Powers and rounding', 'log2(x)', 'Base-2 logarithm of x.'],
  ['log10', 'Powers and rounding', 'log10(x)', 'Base-10 logarithm of x.'],
  ['abs', 'Powers and rounding', 'abs(x)', 'Absolute value of x.'],
  ['floor', 'Powers and rounding', 'floor(x)', 'Round x down to the nearest whole number.'],
  ['ceil', 'Powers and rounding', 'ceil(x)', 'Round x up to the nearest whole number.'],
  ['round', 'Powers and rounding', 'round(x)', 'Round x to the nearest whole number.'],
  ['round', 'Powers and rounding', 'round(x, digits)', 'Round x to the given number of decimal places.'],
  ['sign', 'Powers and rounding', 'sign(x)', 'Returns -1, 0, or 1 for the sign of x.'],
  ['mod', 'Powers and rounding', 'mod(a, b)', 'Remainder of a divided by b.'],
  ['gcd', 'Powers and rounding', 'gcd(a, b)', 'Greatest common divisor of a and b.'],
  ['lcm', 'Powers and rounding', 'lcm(a, b)', 'Least common multiple of a and b.'],
  ['hypot', 'Powers and rounding', 'hypot(a, b)', 'Length of the hypotenuse: sqrt(a^2 + b^2).'],
  ['min', 'Powers and rounding', 'min(a, b, ...)', 'Smallest of one or more values.'],
  ['max', 'Powers and rounding', 'max(a, b, ...)', 'Largest of one or more values.'],
  ['clamp', 'Powers and rounding', 'clamp(x, lo, hi)', 'Limit x to the range lo to hi.'],
  // Lists, statistics, and probability.
  ['length', 'Lists and statistics', 'length(list)', 'Number of items in a list.'],
  ['len', 'Lists and statistics', 'len(list)', 'Alias for length(list).'],
  ['mean', 'Lists and statistics', 'mean(list)', 'Average of the values in a list.'],
  ['median', 'Lists and statistics', 'median(list)', 'Median of the values in a list.'],
  ['total', 'Lists and statistics', 'total(list)', 'Sum of the values in a list.'],
  ['sort', 'Lists and statistics', 'sort(list)', 'Sort a list from smallest to largest.'],
  ['unique', 'Lists and statistics', 'unique(list)', 'Remove duplicate values from a list.'],
  ['shuffle', 'Lists and statistics', 'shuffle(list)', 'Return a list in random order.'],
  ['stdev', 'Lists and statistics', 'stdev(list)', 'Sample standard deviation of a list.'],
  ['stdevp', 'Lists and statistics', 'stdevp(list)', 'Population standard deviation of a list.'],
  ['mad', 'Lists and statistics', 'mad(list)', 'Mean absolute deviation of a list.'],
  ['var', 'Lists and statistics', 'var(list)', 'Sample variance of a list.'],
  ['variance', 'Lists and statistics', 'variance(list)', 'Alias for var(list).'],
  ['repeat', 'Lists and statistics', 'repeat(value, times)', 'List with the value repeated the given number of times.'],
  ['join', 'Lists and statistics', 'join(list1, list2, ...)', 'Join two or more lists into one list.'],
  ['cov', 'Lists and statistics', 'cov(list1, list2)', 'Covariance of two lists.'],
  ['corr', 'Lists and statistics', 'corr(list1, list2)', 'Correlation of two lists.'],
  ['quantile', 'Lists and statistics', 'quantile(list, p)', 'Quantile of a list for probability p.'],
  ['quartile', 'Lists and statistics', 'quartile(list, q)', 'Quartile of a list: 1, 2, 3, or 4.'],
  ['random', 'Lists and statistics', 'random()', 'Random number between 0 and 1.'],
  // Matrices and vectors.
  ['transpose', 'Matrices and vectors', 'transpose(M)', 'Transpose a matrix or vector.'],
  ['det', 'Matrices and vectors', 'det(M)', 'Determinant of a square matrix.'],
  ['trace', 'Matrices and vectors', 'trace(M)', 'Sum of the values on the main diagonal.'],
  ['rank', 'Matrices and vectors', 'rank(M)', 'Rank of a matrix.'],
  ['rref', 'Matrices and vectors', 'rref(M)', 'Reduced row echelon form of a matrix.'],
  ['dot', 'Matrices and vectors', 'dot(u, v)', 'Dot product of two vectors.'],
  // Special forms.
  ['sum', 'Special forms', 'sum(list)', 'Sum of the values in a list.'],
  ['sum', 'Special forms', 'sum(expr, i, lo, hi)', 'Sigma notation: sum expr for i from lo to hi.'],
  ['prod', 'Special forms', 'prod(expr, i, lo, hi)', 'Product notation: multiply expr for i from lo to hi.'],
  ['vector', 'Matrices and vectors', 'vector(a, b, ...)', 'Create a column vector from one or more numbers.'],
  // Colors.
  ['rgb', 'Colors', 'rgb(r, g, b)', 'Create a color from red, green, and blue channels (0-255).'],
  ['color', 'Colors', 'color(r, g, b)', 'Alias for rgb(r, g, b).'],
  ['hsv', 'Colors', 'hsv(h, s, v)', 'Create a color from hue (0-360), saturation (0-100), and value (0-100).'],
  ['mix', 'Colors', 'mix(a, b, t)', 'Blend two colors; t from 0 to 1.'],
  ['lighten', 'Colors', 'lighten(c, t)', 'Mix a color toward white by t (0-1).'],
  ['darken', 'Colors', 'darken(c, t)', 'Mix a color toward black by t (0-1).'],
  // Constants.
  ['pi', 'Constants', 'pi', 'Pi, about 3.14159.'],
  ['tau', 'Constants', 'tau', 'Tau: 2 times pi.'],
  ['e', 'Constants', 'e', 'Euler number, about 2.71828.'],
  ['inf', 'Constants', 'inf', 'Infinity.'],
  ['infinity', 'Constants', 'infinity', 'Alias for inf.'],
];

/** Documentation for every built-in name: category, signature, and summary. */
export const BUILTIN_DOCS = new Map();
for (const [name, category, signature, summary] of BUILTIN_DOC_ENTRIES) {
  const previous = BUILTIN_DOCS.get(name);
  if (previous) {
    if (!previous.signatures.includes(signature)) previous.signatures.push(signature);
  } else {
    BUILTIN_DOCS.set(name, { name, category, signature, signatures: [signature], summary });
  }
}
for (const [name, entry] of BUILTIN_DOCS) {
  const def = B[name];
  if (def) {
    def.doc = entry.summary;
    def.category = entry.category;
  }
}

/** Human-readable argument count, e.g. "2 arguments" or "1 or 2 arguments". */
export function arityText(min, max) {
  if (max === Infinity) return min === 1 ? 'at least 1 argument' : `at least ${min} arguments`;
  if (min === max) return `${min} argument${min === 1 ? '' : 's'}`;
  return `${min} or ${max} arguments`;
}
