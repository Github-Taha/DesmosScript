import test from 'node:test';
import assert from 'node:assert/strict';
import { compile, compileOrThrow, formatError, formatNumber } from '../src/index.js';

function lines(source) {
  const result = compile(source);
  assert.equal(result.ok, true, result.error || 'expected compile to succeed');
  return result.lines.map((line) => line.latex);
}

function program(source) {
  return compile(source);
}

function compileError(source) {
  const result = compile(source);
  assert.equal(result.ok, false, `expected a compile error, got:\n${result.text}`);
  return result.errors[0];
}

// ------------------------------------------------------------------- naming

test('naming: single letters stay, multi-letter names get a subscript', () => {
  const r = program(String.raw`
let a = 1
let radius = 2
let totalDistance = 3
fn square(x) = x^2
fn max_speed(x) = x + 1
`);
  assert.equal(r.ok, true, r.error);
  assert.deepEqual(r.lines.map((l) => l.latex), [
    String.raw`a=1`,
    String.raw`r_{radius}=2`,
    String.raw`t_{totalDistance}=3`,
    String.raw`s_{square}\left(x\right)=x^{2}`,
    String.raw`m_{maxSpeed}\left(x\right)=x+1`,
  ]);
  assert.deepEqual(r.symbols.radius, { kind: 'let', desmos: 'r_{radius}' });
  assert.deepEqual(r.symbols.square, { kind: 'fn', desmos: 's_{square}', arity: 1 });
  assert.equal(r.desmosNames.get('max_speed'), 'm_{maxSpeed}');
  assert.equal(r.desmosNames.size, 5);
});

test('naming: colliding preferred names get a numeric suffix', () => {
  const r = program(String.raw`
let ab = 1
let a_b = 2
let max_speed = 3
let maxSpeed = 4
fn a1(x) = x
fn a_1(x) = x + 1
`);
  assert.equal(r.ok, true, r.error);
  assert.deepEqual(r.lines.map((l) => l.latex), [
    String.raw`a_{ab}=1`,
    String.raw`a_{aB}=2`,
    String.raw`m_{maxSpeed}=3`,
    String.raw`m_{maxSpeed2}=4`,
    String.raw`a_{a1}\left(x\right)=x`,
    String.raw`a_{a12}\left(x\right)=x+1`,
  ]);
  const names = r.lines.map((l) => l.latex.split(/[=(\\]/)[0]);
  assert.equal(new Set(names).size, names.length);
});

test('naming: parameters may shadow globals and still get a fresh Desmos name', () => {
  assert.deepEqual(
    lines(String.raw`
let speed = 5
fn f(speed) = speed * 2
`),
    [String.raw`s_{speed}=5`, String.raw`f\left(s_{speed2}\right)=s_{speed2}\cdot 2`],
  );
  // Parameters that do not collide keep their friendly name.
  assert.deepEqual(lines('fn g(distance) = distance + 1'), [
    String.raw`g\left(d_{distance}\right)=d_{distance}+1`,
  ]);
});

test('naming: parameters can use x and y even though globals cannot', () => {
  assert.deepEqual(lines('fn f(x, y) = x + y'), [String.raw`f\left(x,y\right)=x+y`]);
});

// --------------------------------------------------------------- arithmetic

test('operators: precedence, wrapping, and sign folding', () => {
  assert.deepEqual(
    lines(String.raw`
fn f1(x) = 1 + 2 * 3
fn f2(x) = (1 + 2) * 3
fn f3(x) = 2^3^2
fn f4(x) = -x^2
fn f5(x) = (-x)^2
fn f6(x) = 2 - (3 - 4)
fn f7(x) = 2 - 3 - 4
fn f8(x) = 2 * (3 + 4)
fn f9(x) = (2^3)^2
fn f10(x) = 2 * -x
fn f11(x) = 2^-x
fn f12(x) = x % 2
fn f13(x) = x / (x + 1)
fn f14(x) = -(x + 1)
fn f15(x) = x * x^2
fn f16(x) = (x / 2)^2
`),
    [
      String.raw`f_{f1}\left(x\right)=1+2\cdot 3`,
      String.raw`f_{f2}\left(x\right)=\left(1+2\right)\cdot 3`,
      String.raw`f_{f3}\left(x\right)=2^{3^{2}}`,
      String.raw`f_{f4}\left(x\right)=-x^{2}`,
      String.raw`f_{f5}\left(x\right)=\left(-x\right)^{2}`,
      String.raw`f_{f6}\left(x\right)=2-\left(3-4\right)`,
      String.raw`f_{f7}\left(x\right)=2-3-4`,
      String.raw`f_{f8}\left(x\right)=2\cdot \left(3+4\right)`,
      String.raw`f_{f9}\left(x\right)=\left(2^{3}\right)^{2}`,
      String.raw`f_{f10}\left(x\right)=2\cdot \left(-x\right)`,
      String.raw`f_{f11}\left(x\right)=2^{-x}`,
      String.raw`f_{f12}\left(x\right)=\operatorname{mod}\left(x,2\right)`,
      String.raw`f_{f13}\left(x\right)=\frac{x}{x+1}`,
      String.raw`f_{f14}\left(x\right)=-\left(x+1\right)`,
      String.raw`f_{f15}\left(x\right)=x\cdot x^{2}`,
      String.raw`f_{f16}\left(x\right)=\left(\frac{x}{2}\right)^{2}`,
    ],
  );
});

test('operators: unary plus is ignored and double negatives stay clear', () => {
  assert.deepEqual(
    lines(String.raw`
fn f(x) = x + (-(-x))
fn g(x) = x - (-(-x))
fn h(x) = +x
`),
    [
      String.raw`f\left(x\right)=x-\left(-x\right)`,
      String.raw`g\left(x\right)=x+\left(-x\right)`,
      String.raw`h\left(x\right)=x`,
    ],
  );
  assert.deepEqual(lines('let a = 2 + -3\nlet b = 2 - -3'), ['a=2-3', 'b=2+3']);
});

test('numbers: scientific notation becomes clean powers of ten', () => {
  assert.deepEqual(
    lines(String.raw`
let a = 1.5e21
let b = 1e-7
let c = -1e-7
let d = 1500000000000
let e2 = 0.50
`),
    [
      String.raw`a=1.5\cdot 10^{21}`,
      String.raw`b=10^{-7}`,
      String.raw`c=-10^{-7}`,
      String.raw`d=1500000000000`,
      String.raw`e_{e2}=0.5`,
    ],
  );
  assert.equal(formatNumber('1e-7'), String.raw`10^{-7}`);
  assert.equal(formatNumber('-1e21'), String.raw`-10^{21}`);
  assert.equal(formatNumber('2.5e21'), String.raw`2.5\cdot 10^{21}`);
  assert.equal(formatNumber('0.25'), '0.25');
});

// -------------------------------------------------------------- conditions

test('if expressions compile to piecewise expressions', () => {
  assert.deepEqual(
    lines(String.raw`
fn fa(x) = if x == 0 then 1 else 2
fn fb(x) = if x != 0 then 1 else 2
fn fc(x) = if x > 0 and x < 1 then 1 else 0
fn fd(x) = if not (x > 0 and x < 1) then 1 else 0
fn fe(x) = if x == 1 or x != 2 then 5 else 6
fn ff(n) = if n then 10 else 20
fn fg(x) = if 0 <= x <= 1 then 8 else 9
`),
    [
      String.raw`f_{fa}\left(x\right)=\left\{x=0: 1, 2\right\}`,
      String.raw`f_{fb}\left(x\right)=\left\{x=0: 2, 1\right\}`,
      String.raw`f_{fc}\left(x\right)=\left\{\left(x>0\right)\operatorname{and}\left(x<1\right): 1, 0\right\}`,
      String.raw`f_{fd}\left(x\right)=\left\{\left(x\le 0\right)\operatorname{or}\left(x\ge 1\right): 1, 0\right\}`,
      String.raw`f_{fe}\left(x\right)=\left\{x=1: 5, \left\{x=2: 6, 5\right\}\right\}`,
      String.raw`f_{ff}\left(n\right)=\left\{n=0: 20, 10\right\}`,
      String.raw`f_{fg}\left(x\right)=\left\{0\le x\le 1: 8, 9\right\}`,
    ],
  );
});

test('booleans as values are 1 or 0', () => {
  assert.deepEqual(
    lines(String.raw`
let g = 3 > 2
let h = 5 != 5
let i = not (3 < 2)
let j = (3 > 2) and (1 == 1)
let k = true
let l = false
`),
    [
      String.raw`g=\left\{3>2: 1, 0\right\}`,
      String.raw`h=\left\{5=5: 0, 1\right\}`,
      String.raw`i=\left\{3\ge 2: 1, 0\right\}`,
      String.raw`j=\left\{\left(3>2\right)\operatorname{and}\left(1=1\right): 1, 0\right\}`,
      'k=1',
      'l=0',
    ],
  );
});

test('conditions combining != and and/or split into nested piecewise branches', () => {
  assert.deepEqual(
    lines(String.raw`
fn f(n) = if not n then 10 else 20
fn g(x) = if (x == 1 and x != 2) then 4 else 5
`),
    [
      String.raw`f\left(n\right)=\left\{n=0: 10, 20\right\}`,
      String.raw`g\left(x\right)=\left\{x=1: \left\{x=2: 5, 4\right\}, 5\right\}`,
    ],
  );
});

// ----------------------------------------------------------- block functions

test('block functions: single-use locals are inlined', () => {
  assert.deepEqual(lines('fn f(x) { let y = x + 1; return y * 2 }'), [
    String.raw`f\left(x\right)=\left(x+1\right)\cdot 2`,
  ]);
  assert.deepEqual(lines('fn f(x) { let a = x + 1; let b = a * 2; return b }'), [
    String.raw`f\left(x\right)=\left(x+1\right)\cdot 2`,
  ]);
});

test('block functions: unused locals disappear', () => {
  assert.deepEqual(lines('fn g2(x) { let unused = x * 2; return x }'), [
    String.raw`g_{g2}\left(x\right)=x`,
  ]);
});

test('block functions: reused atomic locals are inlined', () => {
  assert.deepEqual(lines('fn f(x) { let c = x; return c * c + c }'), [
    String.raw`f\left(x\right)=x\cdot x+x`,
  ]);
  assert.deepEqual(lines('fn f(x) { let n = 5; return n * x + n }'), [
    String.raw`f\left(x\right)=5\cdot x+5`,
  ]);
});

test('block functions: reused non-atomic locals are lifted to helpers in order', () => {
  const r = program(String.raw`
fn f(x) {
  let a = x + 1
  let b = a * a
  let c = b + b
  return c * c
}
`);
  assert.equal(r.ok, true, r.error);
  assert.deepEqual(
    r.lines.map((l) => l.latex),
    [
      String.raw`h_{fA}\left(x\right)=x+1`,
      String.raw`h_{fB}\left(x\right)=h_{fA}\left(x\right)\cdot h_{fA}\left(x\right)`,
      String.raw`h_{fC}\left(x\right)=h_{fB}\left(x\right)+h_{fB}\left(x\right)`,
      String.raw`f\left(x\right)=h_{fC}\left(x\right)\cdot h_{fC}\left(x\right)`,
    ],
  );
  assert.deepEqual(r.lines.map((l) => l.kind), ['helper', 'helper', 'helper', 'fn']);
  assert.equal(r.lines[1].note, "local 'b' from fn f");
  assert.ok(r.lines.every((l) => l.sourceLine >= 2 && l.sourceLine <= 6));
  // Helpers are internal and do not leak into the public symbol table.
  assert.equal(r.symbols.f.desmos, 'f');
  assert.equal(r.desmosNames.size, 1);
});

test('block functions: a local may shadow a parameter or a global', () => {
  assert.deepEqual(
    lines(String.raw`
let g = 10
fn f(x) {
  let x = x + g
  return x * x
}
fn h(x) {
  let x = x + 1
  return x
}
`),
    [
      'g=10',
      String.raw`h_{fX}\left(x\right)=x+g`,
      String.raw`f\left(x\right)=h_{fX}\left(x\right)\cdot h_{fX}\left(x\right)`,
      String.raw`h\left(x\right)=x+1`,
    ],
  );
});

test('block functions: helpers use sanitized function and local names', () => {
  assert.deepEqual(
    lines(String.raw`
fn my_fn(x) {
  let my_local = x * x
  return my_local + my_local
}
`),
    [
      String.raw`h_{myFnMyLocal}\left(x\right)=x\cdot x`,
      String.raw`m_{myFn}\left(x\right)=h_{myFnMyLocal}\left(x\right)+h_{myFnMyLocal}\left(x\right)`,
    ],
  );
});

test('block functions: semicolons and multiline ifs work inside bodies', () => {
  const r = program(String.raw`
let a = 1; let b = 2
fn f(x) { let y = x + a; let z = y + b; return z }
fn g(x) = if x > 0
  then 1
  else if x < 0
    then -1
    else 0
`);
  assert.equal(r.ok, true, r.error);
  assert.deepEqual(r.lines.map((l) => l.latex), [
    'a=1',
    'b=2',
    String.raw`f\left(x\right)=x+a+b`,
    String.raw`g\left(x\right)=\left\{x>0: 1, \left\{x<0: -1, 0\right\}\right\}`,
  ]);
});

// -------------------------------------------------------------------- lists

test('lists, ranges, comprehensions, indexing and members', () => {
  assert.deepEqual(
    lines(String.raw`
let xs = [1, 2, 3]
let r = 0..1..0.25
let r2 = 1..5
let r3 = 0..10..1
let r4 = 5..1..-1
let a = [n^2 for n in 1..5]
let b = [x * y for x in 1..3, y in 10..20..10]
let L = [10, 20, 30, 40, 50]
let s1 = L[2..4]
let s2 = L[2]
let s3 = L[L > 25 and L < 50]
let p = (3, 4)
let px = p.x
let py = p.y
`),
    [
      String.raw`x_{xs}=\left[1,2,3\right]`,
      String.raw`r=\left[0,\left(0+0.25\right)...1\right]`,
      String.raw`r_{r2}=\left[1...5\right]`,
      String.raw`r_{r3}=\left[0...10\right]`,
      String.raw`r_{r4}=\left[5,\left(5-1\right)...1\right]`,
      String.raw`a=\left(n^{2}\operatorname{for}n=\left[1...5\right]\right)`,
      String.raw`b=\left(x\cdot y\operatorname{for}x=\left[1...3\right],y=\left[10,\left(10+10\right)...20\right]\right)`,
      String.raw`L=\left[10,20,30,40,50\right]`,
      String.raw`s_{s1}=L\left[2...4\right]`,
      String.raw`s_{s2}=L\left[2\right]`,
      String.raw`s_{s3}=L\left[\left(L>25\right)\operatorname{and}\left(L<50\right)\right]`,
      String.raw`p=\left(3,4\right)`,
      String.raw`p_{px}=p.x`,
      String.raw`p_{py}=p.y`,
    ],
  );
});

test('lists: comprehension loop variables avoid clashing with outer names', () => {
  assert.deepEqual(
    lines(String.raw`
let n = 100
let xs = [n^2 for n in 1..3]
`),
    [
      'n=100',
      String.raw`x_{xs}=\left(n_{2}^{2}\operatorname{for}n_{2}=\left[1...3\right]\right)`,
    ],
  );
});

test('lists: filtering accepts ==, <, <=, >, >=, and, or but not !=', () => {
  const ok = lines(String.raw`
let L = [1, 2, 3, 4]
let a = L[L == 2]
let b = L[L <= 2 or L >= 4]
let c = L[not (L < 3)]
`);
  assert.deepEqual(ok, [
    String.raw`L=\left[1,2,3,4\right]`,
    String.raw`a=L\left[L=2\right]`,
    String.raw`b=L\left[\left(L\le 2\right)\operatorname{or}\left(L\ge 4\right)\right]`,
    String.raw`c=L\left[L\ge 3\right]`,
  ]);
});

// ---------------------------------------------------------- sum / prod loops

test('sum: list totals and sigma notation', () => {
  assert.deepEqual(
    lines(String.raw`
let s = sum([1, 2, 3])
let s2 = sum(k^2, k, 1, 5)
let s3 = sum(k, k, 1, 2*3)
let k = 10
fn f(n) = sum(k, k, 1, n)
`),
    [
      String.raw`s=\operatorname{total}\left(\left[1,2,3\right]\right)`,
      String.raw`s_{s2}=\sum_{k=1}^{5}\left(k^{2}\right)`,
      String.raw`s_{s3}=\sum_{k=1}^{\left(2\cdot 3\right)}\left(k\right)`,
      'k=10',
      String.raw`f\left(n\right)=\sum_{k_{2}=1}^{n}\left(k_{2}\right)`,
    ],
  );
});

test('prod: four-argument product notation', () => {
  assert.deepEqual(
    lines(String.raw`
let p = prod(k, k, 1, 5)
fn fact(n) = prod(j, j, 1, n)
`),
    [
      String.raw`p=\prod_{k=1}^{5}\left(k\right)`,
      String.raw`f_{fact}\left(n\right)=\prod_{j=1}^{n}\left(j\right)`,
    ],
  );
});

// -------------------------------------------------------------------- plots

test('plots: equations, inequalities, where, and for clauses', () => {
  assert.deepEqual(
    lines(String.raw`
plot y = x^2
plot y == x^2
plot x^2 + y^2 <= 5
plot y = sin(x) where 0 <= x <= 2*pi
plot y = x^3 where x != 0
plot (cos(t), sin(t)) for t in 0..2*pi
plot (n, n^2) for n in 1..10..1
plot (x, y) for x in 1..3..1, y in 1..3..1
plot (t, t^2)
`),
    [
      String.raw`y=x^{2}`,
      String.raw`y=x^{2}`,
      String.raw`x^{2}+y^{2}\le 5`,
      String.raw`y=\sin\left(x\right)\left\{0\le x\le 2\cdot \pi\right\}`,
      String.raw`y=x^{3}\left\{\left\{x=0: 0, 1\right\}=1\right\}`,
      String.raw`\left(\cos\left(t\right),\sin\left(t\right)\right)\operatorname{for}0\le t\le \left(2\cdot \pi\right)`,
      String.raw`\left(n,n^{2}\right)\operatorname{for}n=\left[1...10\right]`,
      String.raw`\left(x,y\right)\operatorname{for}x=\left[1...3\right],y=\left[1...3\right]`,
      String.raw`\left(t,t^{2}\right)`,
    ],
  );
});

test('plots: a global named t is respected and loop variables stay distinct', () => {
  assert.deepEqual(
    lines(String.raw`
let t = 5
plot (t, t^2)
plot (t, t^2) for t in 0..1
plot (t, t^2) for t in 0..1..0.25
`),
    [
      't=5',
      String.raw`\left(t,t^{2}\right)`,
      String.raw`\left(t_{2},t_{2}^{2}\right)\operatorname{for}0\le t_{2}\le 1`,
      String.raw`\left(t_{2},t_{2}^{2}\right)\operatorname{for}t_{2}=\left[0,\left(0+0.25\right)...1\right]`,
    ],
  );
});

test('plots: for can iterate a list and where can use complex logic', () => {
  assert.deepEqual(
    lines(String.raw`
plot (n, n^2) for n in [1, 3, 5]
plot y = x^2 where x > 0 and x < 2 or x == 5
plot (x, x^2) where true
`),
    [
      String.raw`\left(n,n^{2}\right)\operatorname{for}n=\left[1,3,5\right]`,
      String.raw`y=x^{2}\left\{\left(\left(x>0\right)\operatorname{and}\left(x<2\right)\right)\operatorname{or}\left(x=5\right)\right\}`,
      String.raw`\left(x,x^{2}\right)\left\{1=1\right\}`,
    ],
  );
});

// ------------------------------------------------------------------ metadata

test('tick: local temporaries can be updated inside one tick body', () => {
  const r = program(String.raw`
let a = 0

tick {
  let acc = 0
  acc = acc + 2
  a = a + acc
}
`);
  assert.equal(r.ok, true, r.error);
  assert.equal(r.ticker.handlerLatex, String.raw`a\to a+\left(0+2\right)`);
});

test('metadata: line kinds, notes, and source lines point back to the source', () => {
  const r = compile(String.raw`fn clampTo(x, lo, hi) {
  let lower = max(x, lo)
  return min(lower, hi)
}

fn smoothstep(x) {
  let t = clampTo(x, 0, 1)
  return t * t * (3 - 2 * t)
}

plot y = smoothstep(x) where -1 <= x <= 2
`);
  assert.equal(r.ok, true, r.error);
  assert.deepEqual(
    r.lines.map((l) => ({ kind: l.kind, sourceLine: l.sourceLine, note: l.note })),
    [
      { kind: 'fn', sourceLine: 1, note: 'fn clampTo' },
      { kind: 'helper', sourceLine: 7, note: "local 't' from fn smoothstep" },
      { kind: 'fn', sourceLine: 6, note: 'fn smoothstep' },
      { kind: 'plot', sourceLine: 11, note: 'plot' },
    ],
  );
  assert.equal(r.lines[0].latex, String.raw`c_{clampTo}\left(x,l_{lo},h_{hi}\right)=\min\left(\max\left(x,l_{lo}\right),h_{hi}\right)`);
  assert.equal(r.lines[1].latex, String.raw`h_{smoothstepT}\left(x\right)=c_{clampTo}\left(x,0,1\right)`);
  assert.equal(r.text, r.lines.map((l) => l.latex).join('\n'));
  assert.deepEqual(r.symbols.smoothstep, { kind: 'fn', desmos: 's_{smoothstep}', arity: 1 });
  assert.deepEqual(r.symbols.clampTo, { kind: 'fn', desmos: 'c_{clampTo}', arity: 3 });
  assert.equal(r.errors.length, 0);
  assert.equal(r.error, null);
});

test('compile results include text, lines, symbols, and desmosNames', () => {
  const r = compile('let a = 1\nfn f(x) = a * x');
  assert.equal(r.ok, true);
  assert.equal(r.text, 'a=1\nf\\left(x\\right)=a\\cdot x');
  assert.equal(r.lines.length, 2);
  assert.deepEqual([...r.desmosNames.entries()], [['a', 'a'], ['f', 'f']]);
  assert.equal(r.symbols.a.kind, 'let');
  assert.equal(r.symbols.f.arity, 1);
});

test('empty and comment-only programs compile to zero lines', () => {
  for (const source of ['', '   \n\n', '# just a comment', '// another\n/* block */']) {
    const r = compile(source);
    assert.equal(r.ok, true, source);
    assert.deepEqual(r.lines, []);
    assert.equal(r.text, '');
  }
  for (const weird of [null, undefined]) {
    const r = compile(weird);
    assert.equal(r.ok, true);
    assert.equal(r.lines.length, 0);
  }
});

test('compileOrThrow returns the result or throws the first DesmoError', () => {
  const ok = compileOrThrow('let a = 1');
  assert.equal(ok.lines[0].latex, 'a=1');
  assert.throws(() => compileOrThrow('let a = nope'), (err) => err.name === 'DesmoError' && err.code === 'E_UNDEFINED');
});

// ------------------------------------------------------------------- tickers

test('tick: updates variables and records ticker metadata', () => {
  const r = program(String.raw`
let a = 0

tick auto {
  a = a + 1
}
`);
  assert.equal(r.ok, true, r.error);
  assert.deepEqual(r.lines.map((l) => l.latex), ['a=0']);
  assert.deepEqual(r.ticker, {
    handlerLatex: String.raw`a\to a+1`,
    minStepLatex: '0',
    playing: true,
    loops: [
      {
        name: 'tick1',
        sourceLine: 4,
        auto: true,
        every: null,
        delay: null,
        updates: ['a'],
      },
    ],
  });
  assert.equal(compile('let a = 0').ticker, null);
});

test('tick: updates in one body run in order and can use locals and dt', () => {
  const r = program(String.raw`
let a = 0
let b = 0

tick {
  let inc = dt / 1000
  a = a + inc
  b = a * 2
  a = a + 1
}
`);
  assert.equal(r.ok, true, r.error);
  assert.equal(
    r.ticker.handlerLatex,
    String.raw`a\to a+\frac{\operatorname{dt}}{1000}+1,b\to \left(a+\frac{\operatorname{dt}}{1000}\right)\cdot 2`,
  );
  assert.equal(r.ticker.playing, false);
  assert.deepEqual(r.ticker.loops[0].updates, ['a', 'b']);
});

test('tick: multiple loops merge into one ticker with intervals and delays', () => {
  const r = program(String.raw`
let a = 0
let b = 0

tick fast auto every 100 ms {
  a = a + 1
}

tick slow every 250 ms delay 1 s {
  b = b + 1
}
`);
  assert.equal(r.ok, true, r.error);
  assert.deepEqual(
    r.lines.map((l) => l.latex),
    ['a=0', 'b=0', String.raw`s_{slowDelayClock}=0`, String.raw`s_{slowEveryClock}=0`],
  );
  assert.equal(r.lines[2].note, "ticker timer for loop 'slow'");
  assert.equal(r.ticker.minStepLatex, '100');
  assert.equal(r.ticker.playing, true);
  assert.deepEqual(
    r.ticker.loops.map((loop) => ({
      name: loop.name,
      auto: loop.auto,
      every: loop.every,
      delay: loop.delay,
      updates: loop.updates,
    })),
    [
      { name: 'fast', auto: true, every: 100, delay: null, updates: ['a'] },
      { name: 'slow', auto: false, every: 250, delay: 1000, updates: ['b'] },
    ],
  );
  const handler = r.ticker.handlerLatex;
  assert.ok(handler.startsWith(String.raw`a\to a+1,`), handler);
  assert.ok(
    handler.includes(String.raw`s_{slowDelayClock}\to \min\left(s_{slowDelayClock}+\operatorname{dt},1000\right)`),
    handler,
  );
  assert.ok(
    handler.includes(String.raw`\operatorname{mod}\left(s_{slowEveryClock}+\operatorname{dt},250\right)`),
    handler,
  );
  assert.ok(handler.includes(String.raw`\operatorname{and}`), handler);
  assert.ok(handler.includes(String.raw`b\to b+1, b\to b`), handler);
});

test('tick: errors for bad update targets and conflicting loops', () => {
  const cases = [
    ['tick { a = a + 1 }', 'E_UNDEFINED', /Cannot update 'a' because it is not a top-level variable/],
    ['let a = 0\ntick { }', 'E_TICK', /needs at least one variable assignment/],
    ['let a = 0\ntick { let x = 1 }', 'E_TICK', /needs at least one variable assignment/],
    ['let a = 0\ntick { a = a + 1 }\ntick { a = a + 2 }', 'E_TICK', /already updated by tick loop 'tick1'/],
    ['fn f(x) = x\nlet a = 0\ntick { f = 1 }', 'E_NAME', /'f' is a function, not a variable/],
    ['let a = 0\ntick { pi = 1 }', 'E_NAME', /'pi' is built-in, so it cannot be updated/],
    ['let a = 0\nlet b = 0\ntick spin { a = a + 1 }\ntick spin { b = b + 1 }', 'E_NAME', /Tick loop 'spin' is already defined/],
    ['let a = 0\ntick { let a = 1; a = a + 1 }', 'E_NAME', /'a' is already a top-level name/],
    ['let dt = 1', 'E_NAME', /'dt' is a ticker value/],
    ['let a = 0\ntick { a = a + 1 }\nlet b = dt', 'E_NAME', /'dt' is only available inside a tick loop/],
  ];
  for (const [source, code, pattern] of cases) {
    const err = compileError(source);
    assert.equal(err.code, code, source);
    assert.match(err.message, pattern, source);
    assert.ok(err.line >= 1 && err.col >= 1, source);
  }
});

// -------------------------------------------------------------------- errors

test('errors: undefined names get suggestions when close, plus a definition-order hint', () => {
  const typo = compileError('let radius = 2\nlet area = radiuss * 2');
  assert.equal(typo.code, 'E_UNDEFINED');
  assert.equal(typo.line, 2);
  assert.equal(typo.col, 12);
  assert.match(typo.message, /I don't know what 'radiuss' means here\. Did you mean 'radius'\?/);

  const late = compileError('fn f(x) = g(x)\nfn g(x) = x');
  assert.equal(late.code, 'E_UNDEFINED');
  assert.match(late.message, /I don't know a function called 'g'\./);
  assert.match(late.message, /must be defined before they are used/);
  assert.doesNotMatch(late.message, /Did you mean/);

  const noHint = compileError('let a = zzz');
  assert.match(noHint.message, /Top-level names must be defined before they are used\./);
});

test('errors: formatError renders file, location, source line, and caret', () => {
  const result = compile('let radius = 2\nlet area = radiuss * 2');
  const text = formatError(result.errors[0], 'let radius = 2\nlet area = radiuss * 2', 'demo.desmo');
  assert.match(text, /^demo\.desmo:2:12: I don't know what 'radiuss' means here\./);
  const rows = text.split('\n');
  assert.equal(rows[2], '    2 | let area = radiuss * 2');
  assert.equal(rows[3], '      |            ^');
});

test('errors: names, duplicates, and reserved words', () => {
  const cases = [
    ['let a = 1\nfn a(x) = x', 'E_NAME', /'a' is already defined on line 1/],
    ['let a = 1\nlet a = 2', 'E_NAME', /already defined on line 1/],
    ['let pi = 3', 'E_NAME', /'pi' is built-in, so it cannot be used as a variable name/],
    ['fn sin(x) = x', 'E_NAME', /'sin' is built-in, so it cannot be used as a function name/],
    ['fn f(sin) = sin', 'E_NAME', /'sin' is built-in, so it cannot be used as a parameter name/],
    ['fn f(x, x) = x', 'E_NAME', /Parameter 'x' is repeated/],
    ['let _a = 1', 'E_NAME', /must start with a letter/],
    ['let x = 3', 'E_NAME', /'x' is reserved for the graph axes/],
    ['fn x(a) = a', 'E_NAME', /'x' is reserved for the graph axes/],
    ['let a = y + 1', 'E_NAME', /'y' is a graph variable; it can only be used inside plot statements/],
    ['fn f(a) = a + x', 'E_NAME', /'x' is a graph variable/],
    ['fn f() = 1', 'E_ARITY', /Desmos functions need at least one parameter/],
  ];
  for (const [source, code, pattern] of cases) {
    const err = compileError(source);
    assert.equal(err.code, code, source);
    assert.match(err.message, pattern, source);
    assert.ok(err.line >= 1 && err.col >= 1, source);
  }
});

test('errors: recursion, calls, and arity', () => {
  const recursion = compileError('fn fact(n) = if n <= 1 then 1 else n * fact(n - 1)');
  assert.equal(recursion.code, 'E_RECURSION');
  assert.match(recursion.message, /Recursive functions are not supported by Desmos/);
  assert.match(recursion.message, /'fact'/);

  const cases = [
    ['fn f(x) = x^2\nlet a = f(1, 2)', 'E_ARITY', /Function 'f' expects 1 argument, but got 2/],
    ['let a = sin(1, 2)', 'E_ARITY', /'sin' expects 1 argument, but got 2/],
    ['let a = sum(1, 2)', 'E_ARITY', /sum\(\) takes a list, or four arguments/],
    ['let a = prod(1, 2)', 'E_ARITY', /prod\(\) takes four arguments/],
    ['let a = sum(1, 2 + 3, 1, 5)', 'E_ARG', /second argument to sum\(\) must be a variable name/],
    ['let a = 1\nlet b = a(2)', 'E_CALL', /'a' is a value, not a function/],
    ['fn f(x) = x\nlet a = f + 1', 'E_CALL', /Function 'f' must be called with arguments/],
    ['fn f(x) { let g = x; return g(2) }', 'E_CALL', /'g' is a value, not a function/],
  ];
  for (const [source, code, pattern] of cases) {
    const err = compileError(source);
    assert.equal(err.code, code, source);
    assert.match(err.message, pattern, source);
  }
});

test('errors: list, point, range, and plot restrictions', () => {
  const cases = [
    ['let a = [[1, 2]]', 'E_LIST', /lists cannot contain other lists/],
    ['let a = [[n] for n in 1..3]', 'E_LIST', /comprehension body must be a number or a point/],
    ['let a = [1..3, 4]', 'E_LIST', /lists cannot contain other lists/],
    ['let p = (1, 2, 3)', 'E_POINT', /a point needs exactly two coordinates/],
    ['let p = (1, 2)\nlet z = p.z', 'E_MEMBER', /only '\.x' and '\.y'/],
    ['let L = [1, 2, 3]\nlet a = L[L != 2]', 'E_FILTER', /cannot filter a list with this condition/],
    ['let L = [1, 2, 3]\nlet a = L[1..3..1]', 'E_INDEX', /List slices do not take a step/],
    ['let a = 1..5..0', 'E_RANGE', /range step cannot be zero/],
    ['let a = 1e400', 'E_NUMBER', /too large for Desmos/],
    ['plot x != 1', 'E_PLOT', /cannot graph '!='/],
    ['plot y = x for t in 0..1', 'E_PLOT', /can only follow a plot expression/],
    ['plot (x, y) for x in 0..1, y in 0..1', 'E_PLOT', /only parameterize a 2D plot with one continuous interval/],
    ['plot (x, y) for x in 0..1, y in 0..1 for t in 0..2', 'E_PLOT', /one continuous interval/],
    ['plot y = x where x > 0 for t in 0..1', 'E_PARSE', /cannot use both 'where' and 'for'/],
  ];
  for (const [source, code, pattern] of cases) {
    const err = compileError(source);
    assert.equal(err.code, code, source);
    assert.match(err.message, pattern, source);
  }
});

test('errors: compile() reports syntax and lexer errors without throwing', () => {
  for (const source of ['let a = ', 'let a = "hi"', '@', 'fn f(x) {', 'plot']) {
    const r = compile(source);
    assert.equal(r.ok, false, source);
    assert.equal(r.text, '');
    assert.deepEqual(r.lines, []);
    assert.equal(r.errors.length, 1);
    assert.ok(r.error.includes('1'));
    assert.equal(r.errors[0].name, 'DesmoError');
  }
});

test('errors: suggestName works for longer names and stays quiet for short unrelated ones', () => {
  assert.match(compileError('let amplitude = 1\nlet b = amplitud').message, /Did you mean 'amplitude'\?/);
  assert.doesNotMatch(compileError('let a = 1\nlet b = c').message, /Did you mean/);
  assert.doesNotMatch(compileError('let a = 1\nlet b = q').message, /Did you mean/);
});
