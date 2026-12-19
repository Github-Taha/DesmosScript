import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { compile, BUILTINS, BUILTIN_CONSTANTS, BUILTIN_DOCS, RESERVED_BUILTIN_NAMES } from '../src/index.js';

function valueOf(expr) {
  const r = compile(`let v = ${expr}`);
  assert.equal(r.ok, true, `${expr}: ${r.error}`);
  return r.lines[0].latex;
}

const R = String.raw;

test('trigonometry and inverse trigonometry', () => {
  const cases = [
    ['sin(0.5)', R`v=\sin\left(0.5\right)`],
    ['cos(0.5)', R`v=\cos\left(0.5\right)`],
    ['tan(0.5)', R`v=\tan\left(0.5\right)`],
    ['csc(1)', R`v=\csc\left(1\right)`],
    ['sec(1)', R`v=\sec\left(1\right)`],
    ['cot(1)', R`v=\cot\left(1\right)`],
    ['arcsin(0.5)', R`v=\arcsin\left(0.5\right)`],
    ['arccos(0.5)', R`v=\arccos\left(0.5\right)`],
    ['arctan(1)', R`v=\arctan\left(1\right)`],
    ['arccsc(2)', R`v=\operatorname{arccsc}\left(2\right)`],
    ['arcsec(2)', R`v=\operatorname{arcsec}\left(2\right)`],
    ['arccot(1)', R`v=\operatorname{arccot}\left(1\right)`],
  ];
  for (const [expr, expected] of cases) assert.equal(valueOf(expr), expected, expr);
});

test('hyperbolic functions', () => {
  const cases = [
    ['sinh(1)', R`v=\sinh\left(1\right)`],
    ['cosh(1)', R`v=\cosh\left(1\right)`],
    ['tanh(1)', R`v=\tanh\left(1\right)`],
    ['csch(1)', R`v=\operatorname{csch}\left(1\right)`],
    ['sech(1)', R`v=\operatorname{sech}\left(1\right)`],
    ['coth(1)', R`v=\operatorname{coth}\left(1\right)`],
    ['arcsinh(1)', R`v=\operatorname{arcsinh}\left(1\right)`],
    ['arccosh(2)', R`v=\operatorname{arccosh}\left(2\right)`],
    ['arctanh(0.5)', R`v=\operatorname{arctanh}\left(0.5\right)`],
  ];
  for (const [expr, expected] of cases) assert.equal(valueOf(expr), expected, expr);
});

test('roots, logarithms, and exponentials', () => {
  const cases = [
    ['sqrt(2)', R`v=\sqrt{2}`],
    ['nthroot(27, 3)', R`v=\operatorname{nthroot}\left(27,3\right)`],
    ['exp(1)', R`v=\exp\left(1\right)`],
    ['ln(e)', R`v=\ln\left(e\right)`],
    ['log(100)', R`v=\log\left(100\right)`],
    ['log(8, 2)', R`v=\frac{\ln\left(8\right)}{\ln\left(2\right)}`],
    ['log2(8)', R`v=\log_{2}\left(8\right)`],
    ['log10(1000)', R`v=\log_{10}\left(1000\right)`],
  ];
  for (const [expr, expected] of cases) assert.equal(valueOf(expr), expected, expr);
});

test('rounding, number theory, and variadic math helpers', () => {
  const cases = [
    ['abs(-3)', R`v=\left|-3\right|`],
    ['abs(2 - 7)', R`v=\left|2-7\right|`],
    ['floor(2.7)', R`v=\operatorname{floor}\left(2.7\right)`],
    ['ceil(2.1)', R`v=\operatorname{ceil}\left(2.1\right)`],
    ['round(2.567)', R`v=\operatorname{round}\left(2.567\right)`],
    ['round(2.567, 2)', R`v=\operatorname{round}\left(2.567,2\right)`],
    ['sign(-4)', R`v=\operatorname{sign}\left(-4\right)`],
    ['mod(17, 5)', R`v=\operatorname{mod}\left(17,5\right)`],
    ['gcd(12, 18)', R`v=\operatorname{gcd}\left(12,18\right)`],
    ['lcm(4, 6)', R`v=\operatorname{lcm}\left(4,6\right)`],
    ['hypot(3, 4)', R`v=\operatorname{hypot}\left(3,4\right)`],
    ['min(3, 1, 2)', R`v=\min\left(3,1,2\right)`],
    ['max(3, 1, 2)', R`v=\max\left(3,1,2\right)`],
    ['min([3, 1, 2])', R`v=\min\left(\left[3,1,2\right]\right)`],
    ['clamp(5, 0, 3)', R`v=\min\left(\max\left(0,5\right),3\right)`],
  ];
  for (const [expr, expected] of cases) assert.equal(valueOf(expr), expected, expr);
});

test('list, statistics, and probability builtins', () => {
  const cases = [
    ['length([1, 2, 3])', R`v=\operatorname{length}\left(\left[1,2,3\right]\right)`],
    ['mean([1, 2, 3, 4])', R`v=\operatorname{mean}\left(\left[1,2,3,4\right]\right)`],
    ['median([1, 2, 3, 4])', R`v=\operatorname{median}\left(\left[1,2,3,4\right]\right)`],
    ['total([1, 2, 3])', R`v=\operatorname{total}\left(\left[1,2,3\right]\right)`],
    ['sort([3, 1, 2])', R`v=\operatorname{sort}\left(\left[3,1,2\right]\right)`],
    ['unique([1, 1, 2, 2, 3])', R`v=\operatorname{unique}\left(\left[1,1,2,2,3\right]\right)`],
    ['shuffle([1, 2, 3])', R`v=\operatorname{shuffle}\left(\left[1,2,3\right]\right)`],
    ['repeat(5, 3)', R`v=\operatorname{repeat}\left(5,3\right)`],
    ['join([1, 2], [3, 4])', R`v=\operatorname{join}\left(\left[1,2\right],\left[3,4\right]\right)`],
    ['join([1], [2], [3])', R`v=\operatorname{join}\left(\left[1\right],\left[2\right],\left[3\right]\right)`],
    ['stdev([1, 2, 3, 4])', R`v=\operatorname{stdev}\left(\left[1,2,3,4\right]\right)`],
    ['stdevp([1, 2, 3, 4])', R`v=\operatorname{stdevp}\left(\left[1,2,3,4\right]\right)`],
    ['mad([1, 2, 3, 4])', R`v=\operatorname{mad}\left(\left[1,2,3,4\right]\right)`],
    ['var([1, 2, 3, 4])', R`v=\operatorname{var}\left(\left[1,2,3,4\right]\right)`],
    ['cov([1, 2, 3], [2, 4, 6])', R`v=\operatorname{cov}\left(\left[1,2,3\right],\left[2,4,6\right]\right)`],
    ['corr([1, 2, 3], [2, 4, 7])', R`v=\operatorname{corr}\left(\left[1,2,3\right],\left[2,4,7\right]\right)`],
    ['quantile([1, 2, 3, 4, 5], 0.25)', R`v=\operatorname{quantile}\left(\left[1,2,3,4,5\right],0.25\right)`],
    ['quartile([1, 2, 3, 4, 5], 1)', R`v=\operatorname{quartile}\left(\left[1,2,3,4,5\right],1\right)`],
    ['random()', R`v=\operatorname{random}\left(\right)`],
  ];
  for (const [expr, expected] of cases) assert.equal(valueOf(expr), expected, expr);
});

test('constants map to Desmos constants', () => {
  assert.deepEqual(
    compile('let a = pi\nlet b = tau\nlet c = e\nlet d = inf\nlet f = infinity').lines.map((l) => l.latex),
    ['a=\\pi', 'b=\\tau', 'c=e', 'd=\\infty', 'f=\\infty'],
  );
});

test('aliases emit the same LaTeX as their canonical names', () => {
  const aliases = {
    asin: 'arcsin',
    acos: 'arccos',
    atan: 'arctan',
    acsc: 'arccsc',
    asec: 'arcsec',
    acot: 'arccot',
    asinh: 'arcsinh',
    acosh: 'arccosh',
    atanh: 'arctanh',
    len: 'length',
    variance: 'var',
  };
  for (const [alias, canonical] of Object.entries(aliases)) {
    const args = canonical === 'length' || canonical === 'var' ? '[1, 2]' : '0.25';
    assert.equal(valueOf(`${alias}(${args})`), valueOf(`${canonical}(${args})`), alias);
  }
});

test('builtins compose inside functions and with each other', () => {
  assert.deepEqual(
    compile(R`
fn wave(x) = sin(2*pi*x)
fn f(x) = sqrt(abs(sin(x)))
fn g(x) = clamp(round(x, 1), -1, 1)
`).lines.map((l) => l.latex),
    [
      R`w_{wave}\left(x\right)=\sin\left(2\cdot \pi\cdot x\right)`,
      R`f\left(x\right)=\sqrt{\left|\sin\left(x\right)\right|}`,
      R`g\left(x\right)=\min\left(\max\left(-1,\operatorname{round}\left(x,1\right)\right),1\right)`,
    ],
  );
});

test('every builtin has arity metadata and a working emitter', () => {
  for (const [name, def] of Object.entries(BUILTINS)) {
    assert.equal(typeof def.emit, 'function', name);
    assert.ok(Number.isInteger(def.minArgs) && def.minArgs >= 0, `${name} minArgs`);
    assert.ok(
      def.maxArgs === Infinity || (Number.isInteger(def.maxArgs) && def.maxArgs >= def.minArgs),
      `${name} maxArgs`,
    );
  }
});

test('arity mistakes for builtins are reported clearly', () => {
  const cases = [
    ['let v = sin()', /'sin' expects 1 argument, but got 0/],
    ['let v = sin(1, 2)', /'sin' expects 1 argument, but got 2/],
    ['let v = clamp(1, 2)', /'clamp' expects 3 arguments, but got 2/],
    ['let v = mod(1)', /'mod' expects 2 arguments, but got 1/],
    ['let v = round(1, 2, 3)', /'round' expects 1 or 2 arguments, but got 3/],
    ['let v = log(1, 2, 3)', /'log' expects 1 or 2 arguments, but got 3/],
    ['let v = max()', /'max' expects at least 1 argument, but got 0/],
    ['let v = join([1])', /'join' expects at least 2 arguments, but got 1/],
    ['let v = random(1)', /'random' expects 0 arguments, but got 1/],
  ];
  for (const [source, pattern] of cases) {
    const r = compile(source);
    assert.equal(r.ok, false, source);
    assert.equal(r.errors[0].code, 'E_ARITY', source);
    assert.match(r.errors[0].message, pattern, source);
  }
});

test('every builtin, special form, color helper, and constant has documentation', async () => {
  const special = ['sum', 'prod', 'vector'];
  const colors = ['color', 'rgb', 'hsv', 'mix', 'lighten', 'darken'];
  const names = [
    ...Object.keys(BUILTINS),
    ...special,
    ...colors,
    ...BUILTIN_CONSTANTS.keys(),
  ];
  const docPage = await readFile(new URL('../docs/builtins.md', import.meta.url), 'utf8');
  for (const name of names) {
    const entry = BUILTIN_DOCS.get(name);
    assert.ok(entry, `${name} has a doc entry`);
    assert.ok(entry.summary && entry.summary.length > 5, `${name} has a summary`);
    assert.ok(entry.signature, `${name} has a signature`);
    assert.ok(docPage.includes('`' + name + '`'), `${name} appears in docs/builtins.md`);
  }
});

test('all built-in names are reserved for user declarations', () => {
  assert.ok(RESERVED_BUILTIN_NAMES.size > 60);
  for (const name of RESERVED_BUILTIN_NAMES) {
    const asValue = compile(`let ${name} = 1`);
    assert.equal(asValue.ok, false, `let ${name} = 1 should be rejected`);
    assert.equal(asValue.errors[0].code, 'E_NAME', name);
    const asParam = compile(`fn f(${name}) = ${name}`);
    assert.equal(asParam.ok, false, `parameter named ${name} should be rejected`);
    assert.equal(asParam.errors[0].code, 'E_NAME', name);
  }
});
