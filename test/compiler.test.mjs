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
let path = [(n, n^2) for n in 1..5]
let pathX = path[1].x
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
      String.raw`p_{path}=\left(\left(n,n^{2}\right)\operatorname{for}n=\left[1...5\right]\right)`,
      String.raw`p_{pathX}=p_{path}\left[1\right].x`,
    ],
  );
});

test('lists: .length and .len read the list length', () => {
  assert.deepEqual(
    lines(String.raw`
let list = [2, 3, 5, 5]
let a = list.length
let b = list.len
let c = [1, 2, 3].length
let d = (1..5).len
let q = [n^2 for n in 1..4].length
let f = list[1..2].len
fn g(xs) = xs.length
`),
    [
      String.raw`l_{list}=\left[2,3,5,5\right]`,
      String.raw`a=\operatorname{length}\left(l_{list}\right)`,
      String.raw`b=\operatorname{length}\left(l_{list}\right)`,
      String.raw`c=\operatorname{length}\left(\left[1,2,3\right]\right)`,
      String.raw`d=\operatorname{length}\left(\left[1...5\right]\right)`,
      String.raw`q=\operatorname{length}\left(\left(n^{2}\operatorname{for}n=\left[1...4\right]\right)\right)`,
      String.raw`f=\operatorname{length}\left(l_{list}\left[1...2\right]\right)`,
      String.raw`g\left(x_{xs}\right)=\operatorname{length}\left(x_{xs}\right)`,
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

// ------------------------------------------------------------- matrices

test('matrices and vectors: literals and indexing', () => {
  assert.deepEqual(lines('let A = [[1, 2], [3, 4]]'), [
    String.raw`A=\begin{bmatrix}1&2\\3&4\end{bmatrix}`,
  ]);
  assert.deepEqual(lines('let v = vector(5, 6, 7)'), [
    String.raw`v=\begin{bmatrix}5\\6\\7\end{bmatrix}`,
  ]);
  assert.deepEqual(lines('let A = [[1, 2], [3, 4]]\nlet out = A[1, 2]'), [
    String.raw`A=\begin{bmatrix}1&2\\3&4\end{bmatrix}`,
    String.raw`o_{out}=A\left[1;2\right]`,
  ]);
  assert.deepEqual(lines('let v = vector(5, 6)\nlet out = v[2]'), [
    String.raw`v=\begin{bmatrix}5\\6\end{bmatrix}`,
    String.raw`o_{out}=v\left[2;1\right]`,
  ]);
});

test('matrices and vectors: arithmetic and matrix built-ins', () => {
  assert.deepEqual(
    lines('let A = [[1, 2], [3, 4]]\nlet B = [[2, 0], [0, 2]]\nlet C = A * B + A\nlet w = 2 * A - A / 2\nlet P = A ^ 2\nlet N = -A'),
    [
      String.raw`A=\begin{bmatrix}1&2\\3&4\end{bmatrix}`,
      String.raw`B=\begin{bmatrix}2&0\\0&2\end{bmatrix}`,
      String.raw`C=A\cdot B+A`,
      String.raw`w=2\cdot A-\frac{A}{2}`,
      String.raw`P=A^{2}`,
      String.raw`N=-\left(A\right)`,
    ],
  );
  assert.deepEqual(
    lines('let A = [[1, 2], [3, 4]]\nlet v = vector(5, 6)\nlet a1 = det(A)\nlet b1 = trace(A)\nlet c1 = rank(A)\nlet d1 = rref(A)\nlet e1 = transpose(A)\nlet f1 = dot(v, v)'),
    [
      String.raw`A=\begin{bmatrix}1&2\\3&4\end{bmatrix}`,
      String.raw`v=\begin{bmatrix}5\\6\end{bmatrix}`,
      String.raw`a_{a1}=\operatorname{det}\left(A\right)`,
      String.raw`b_{b1}=\operatorname{trace}\left(A\right)`,
      String.raw`c_{c1}=\operatorname{rank}\left(A\right)`,
      String.raw`d_{d1}=\operatorname{rref}\left(A\right)`,
      String.raw`e_{e1}=\operatorname{transpose}\left(A\right)`,
      String.raw`f_{f1}=\left(\operatorname{transpose}\left(v\right)\cdot \left(v\right)\right)\left[1;1\right]`,
    ],
  );
  const calc = compile('let A = [[1, 2], [3, 4]]\nlet v = vector(5, 6)\nlet w = A * v\nplot w[2]');
  assert.equal(calc.ok, true, calc.error);
  assert.match(calc.text, /w=A\\cdot v/);
  assert.match(calc.text, /w\\left\[2;1\\right\]/);
});

test('matrices and vectors: editing values and elements', () => {
  assert.deepEqual(
    lines('let A = [[1, 2], [3, 4]]\nA[1, 2] = 10\nplot A[1, 2]'),
    [
      String.raw`A=\begin{bmatrix}1&2\\3&4\end{bmatrix}`,
      String.raw`A_{2}=\begin{bmatrix}A\left[1;1\right]&10\\A\left[2;1\right]&A\left[2;2\right]\end{bmatrix}`,
      String.raw`A_{2}\left[1;2\right]`,
    ],
  );
  assert.deepEqual(
    lines('let A = [[1, 2], [3, 4]]\nA = [[5, 6], [7, 8]]\nplot A[1, 1]'),
    [
      String.raw`A=\begin{bmatrix}1&2\\3&4\end{bmatrix}`,
      String.raw`A_{2}=\begin{bmatrix}5&6\\7&8\end{bmatrix}`,
      String.raw`A_{2}\left[1;1\right]`,
    ],
  );
  assert.deepEqual(
    lines('let v = vector(5, 6)\nv[2] = 9\nplot v[2]'),
    [
      String.raw`v=\begin{bmatrix}5\\6\end{bmatrix}`,
      String.raw`v_{2}=\begin{bmatrix}v\left[1;1\right]\\9\end{bmatrix}`,
      String.raw`v_{2}\left[2;1\right]`,
    ],
  );
  const dynamic = lines('let A = [[1, 2], [3, 4]]\nlet k = 2\nA[k, 2] = 9');
  assert.ok(dynamic[2].includes(String.raw`A\left[2;1\right]&9`));
});

test('matrices and vectors: tick loops can edit whole values and elements', () => {
  const element = program('let A = [[1, 2], [3, 4]]\ntick auto {\n  A[1, 1] = A[1, 1] + 1\n}\nplot A[1, 1]');
  assert.equal(element.ok, true, element.error);
  assert.equal(
    element.ticker.handlerLatex,
    String.raw`A\to \begin{bmatrix}A\left[1;1\right]+1&A\left[1;2\right]\\A\left[2;1\right]&A\left[2;2\right]\end{bmatrix}`,
  );
  assert.equal(element.ticker.playing, true);
  assert.equal(element.ticker.loops[0].updates[0], 'A');

  const whole = program('let A = [[1, 2], [3, 4]]\ntick auto {\n  A = A + [[1, 0], [0, 1]]\n}\nplot A[1, 1]');
  assert.equal(whole.ok, true, whole.error);
  assert.equal(
    whole.ticker.handlerLatex,
    String.raw`A\to A+\begin{bmatrix}1&0\\0&1\end{bmatrix}`,
  );

  const local = compile('let A = [[1, 2], [3, 4]]\ntick auto {\n  let B = A\n  B[1, 1] = 9\n  A = B\n}');
  assert.equal(local.ok, true, local.error);
  assert.match(local.ticker.handlerLatex, /9/);

  const dynamic = compile('let A = [[1, 2], [3, 4]]\nlet i = 1\ntick auto {\n  i = 3 - i\n  A[i, 1] = A[i, 1] + 1\n}');
  assert.equal(dynamic.ok, true, dynamic.error);
  assert.ok(dynamic.ticker.handlerLatex.includes(String.raw`A\left[3-i;1\right]`));

  for (const [source, pattern] of [
    ['let v = vector(1, 2)\ntick auto {\n  v[1] = v[1] + 1\n}', /v\\to/],
    ['let A = [[1, 2], [3, 4]]\ntick auto {\n  A[1, 2] = 9\n  A[2, 1] = 8\n}', /9.*8/],
  ]) {
    const r = compile(source);
    assert.equal(r.ok, true, `${source}: ${r.error}`);
    assert.match(r.ticker.handlerLatex, pattern);
  }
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

test('colors: rgb/color create colors and helpers edit them', () => {
  const r = program(String.raw`
let red = rgb(255, 0, 0)
let dim = darken(red, 0.5)
let tint = lighten(red, 0.5)
let alt = color(red.r, red.g + 128, red.b)
let blended = mix(red, rgb(0, 0, 255), 0.5)
let copy = red
`);
  assert.equal(r.ok, true, r.error);
  assert.deepEqual(
    r.lines.map((line) => line.latex),
    [
      String.raw`r_{red}=\operatorname{rgb}\left(255,0,0\right)`,
      String.raw`d_{dim}=\operatorname{rgb}\left(128,0,0\right)`,
      String.raw`t_{tint}=\operatorname{rgb}\left(255,128,128\right)`,
      String.raw`a_{alt}=\operatorname{rgb}\left(255,128,0\right)`,
      String.raw`b_{blended}=\operatorname{rgb}\left(128,0,128\right)`,
      String.raw`c_{copy}=\operatorname{rgb}\left(255,0,0\right)`,
    ],
  );
  assert.deepEqual(r.symbols.red, { kind: 'color', desmos: 'r_{red}', color: '#ff0000' });
  assert.equal(r.symbols.dim.color, '#800000');
  assert.equal(r.symbols.dim.desmos, 'd_{dim}');
  assert.equal(r.symbols.tint.color, '#ff8080');
  assert.equal(r.symbols.alt.color, '#ff8000');
  assert.equal(r.symbols.blended.color, '#800080');
  assert.equal(r.symbols.copy.color, '#ff0000');
  assert.equal(r.desmosNames.size, 6);
  assert.equal(r.desmosNames.get('red'), 'r_{red}');
});

test('colors: hsv creates colors and exposes h/s/v channels', () => {
  const r = program(String.raw`
let sky = hsv(210, 50, 80)
let green = hsv(120, 100, 100)
let wrapped = hsv(-120, 100, 100)
let clamped = hsv(0, 150, 120)
let hue = sky.h
let sat = sky.s
let val = sky.v
`);
  assert.equal(r.ok, true, r.error);
  assert.equal(r.symbols.sky.color, '#6699cc');
  assert.equal(r.symbols.green.color, '#00ff00');
  assert.equal(r.symbols.wrapped.color, '#0000ff');
  assert.equal(r.symbols.clamped.color, '#ff0000');
  assert.deepEqual(r.lines.map((line) => line.latex), [
    String.raw`s_{sky}=\operatorname{hsv}\left(210,0.5,0.8\right)`,
    String.raw`g_{green}=\operatorname{hsv}\left(120,1,1\right)`,
    String.raw`w_{wrapped}=\operatorname{hsv}\left(240,1,1\right)`,
    String.raw`c_{clamped}=\operatorname{hsv}\left(0,1,1\right)`,
    'h_{hue}=210',
    's_{sat}=50',
    'v_{val}=80',
  ]);
});

test('colors: bare assignment edits a color for later plots', () => {
  const r = program(String.raw`
let accent = color(255, 0, 0)
plot y = x^2 with color = accent
accent = darken(accent, 0.5)
plot y = x with color = accent
`);
  assert.equal(r.ok, true, r.error);
  assert.equal(r.lines.length, 4);
  assert.equal(r.lines[0].latex, String.raw`a_{accent}=\operatorname{rgb}\left(255,0,0\right)`);
  assert.equal(r.lines[1].style.color, '#ff0000');
  assert.equal(r.lines[2].latex, String.raw`a_{accent2}=\operatorname{rgb}\left(128,0,0\right)`);
  assert.equal(r.lines[3].style.color, '#800000');
  assert.equal(r.symbols.accent.color, '#800000');
  assert.equal(r.symbols.accent.desmos, 'a_{accent2}');
});

test('plot styles: color, opacities, width, point size, line style, and constants', () => {
  const r = program(String.raw`
let accent = rgb(45, 112, 179)
let opacity = 0.75
plot y = sin(x) with color = accent, fill = 0.2, outline = opacity, width = 3, lineStyle = dashed
plot (x, x^2) with pointSize = 12, pointOpacity = 0.8
plot y = x
`);
  assert.equal(r.ok, true, r.error);
  const plots = r.lines.filter((line) => line.kind === 'plot');
  assert.deepEqual(plots[0].style, {
    color: '#2d70b3',
    fillOpacity: 0.2,
    lineOpacity: 0.75,
    lineWidth: 3,
    lineStyle: 'dashed',
  });
  assert.deepEqual(plots[1].style, { pointSize: 12, pointOpacity: 0.8 });
  assert.equal(plots[2].style, undefined);
});

test('plot styles: visibility and point dragging can be fixed or live', () => {
  const r = program(String.raw`
let show = 0
let movable = 1
tick toggle auto every 500 ms {
  show = 1 - show
  movable = 0
}
plot y = sin(x) with visible = false
plot y = cos(x) with visible = 1 > 0, draggable = not false
plot y = x with visible = show
plot (2, 3) with draggable = movable
`);
  assert.equal(r.ok, true, r.error);
  const plots = r.lines.filter((line) => line.kind === 'plot');
  assert.deepEqual(plots[0].style, { visible: false });
  assert.deepEqual(plots[1].style, { visible: true, draggable: true });
  assert.deepEqual(plots[2].style, {
    visible: false,
    visibleDynamic: { latex: 's_{show}', initial: false },
  });
  assert.deepEqual(plots[3].style, {
    draggable: true,
    draggableDynamic: { latex: 'm_{movable}', initial: true },
  });
});

test('click actions: named actions compile to native Desmos click updates and attach to plots', () => {
  const r = program(String.raw`
let count = 0
let doubled = 0
action bump {
  let step = 1
  count = count + step
  doubled = count * 2
}
action reset {
  count = 0
  doubled = 0
}
plot (2, 3) with clickable = true, action = bump
plot y = sin(x) with clickable = count > 0, action = reset
plot y = x with action = bump
plot y = cos(x) with visible = count > 0
`);
  assert.equal(r.ok, true, r.error);
  assert.equal(r.version, '1.18');
  assert.deepEqual(r.actions, [
    {
      name: 'bump',
      sourceLine: 4,
      updates: ['count', 'doubled'],
      latex: String.raw`c_{count}\to c_{count}+1,d_{doubled}\to \left(c_{count}+1\right)\cdot 2`,
    },
    {
      name: 'reset',
      sourceLine: 9,
      updates: ['count', 'doubled'],
      latex: String.raw`c_{count}\to 0,d_{doubled}\to 0`,
    },
  ]);
  const plots = r.lines.filter((line) => line.kind === 'plot');
  assert.deepEqual(plots[0].style, {
    clickable: true,
    action: 'bump',
    actionLatex: String.raw`c_{count}\to c_{count}+1,d_{doubled}\to \left(c_{count}+1\right)\cdot 2`,
  });
  assert.deepEqual(plots[1].style, {
    clickable: false,
    clickableDynamic: { latex: String.raw`\left\{c_{count}>0: 1, 0\right\}`, initial: false },
    action: 'reset',
    actionLatex: String.raw`c_{count}\to 0,d_{doubled}\to 0`,
  });
  assert.deepEqual(plots[2].style, {
    action: 'bump',
    actionLatex: String.raw`c_{count}\to c_{count}+1,d_{doubled}\to \left(c_{count}+1\right)\cdot 2`,
    clickable: true,
  });
  assert.deepEqual(plots[3].style, {
    visible: false,
    visibleDynamic: { latex: String.raw`\left\{c_{count}>0: 1, 0\right\}`, initial: false },
  });
});

test('click actions: multiple actions and tick loops can update the same variable', () => {
  const r = program(String.raw`
let a = 0
action inc { a = a + 1 }
action dec { a = a - 1 }
tick auto { a = a + 0.1 }
plot (2, 3) with action = inc
plot (3, 3) with clickable = true, action = dec
`);
  assert.equal(r.ok, true, r.error);
  assert.equal(r.actions.length, 2);
  assert.equal(r.actions[0].latex, String.raw`a\to a+1`);
  assert.equal(r.actions[1].latex, String.raw`a\to a-1`);
  assert.match(r.ticker.handlerLatex, /a\\to/);
  const plots = r.lines.filter((line) => line.kind === 'plot');
  assert.equal(plots[0].style.action, 'inc');
  assert.equal(plots[1].style.action, 'dec');
});

test('errors: click actions and action plot styles', () => {
  const cases = [
    ['let show = 1\nplot y = x with clickable = show', 'E_STYLE', /needs an action/],
    ['let a = 0\naction bump { a = a + 1 }\nplot (2, 3) with action = nope', 'E_STYLE', /I don't know an action called 'nope'/],
    ['let a = 0\naction bump { a = a + 1 }\nplot (2, 3) with action = 5', 'E_STYLE', /needs an action name/],
    ['let a = 0\naction bump { a = a + 1 }\nplot (2, 3) with action = bump, action = bump', 'E_STYLE', /set more than once/],
    ['let a = 0\naction bump { a = a + 1 }\nplot (2, 3) with clickable = true, clickable = false, action = bump', 'E_STYLE', /set more than once/],
    ['let a = 0\naction bump { a = a + dt }', 'E_NAME', /only available inside a tick loop/],
    ['let a = 0\naction bump { a = a + 1 }\naction bump { a = a + 2 }', 'E_NAME', /already defined on line/],
    ['let a = 0\naction bump { a = a + 1 }\nlet bump = 2', 'E_NAME', /already an action name/],
    ['let bump = 1\naction bump { a = 1 }', 'E_NAME', /already defined on line/],
    ['let c = rgb(1, 2, 3)\naction paint { c = rgb(2, 3, 4) }', 'E_COLOR', /Colors cannot be changed inside an action/],
    ['grid { x = -1..1 }\nlet a = 0\naction bump { grid.zoom = 2 }', 'E_GRID', /Grid settings cannot be updated inside an action/],
    ['action bump { a = a + 1 }', 'E_UNDEFINED', /Cannot update 'a' because it is not a top-level variable/],
  ];
  for (const [source, code, pattern] of cases) {
    const err = compileError(source);
    assert.equal(err.code, code, source);
    assert.match(err.message, pattern, source);
  }
});

test('shapes: calls emit every shape plot at the call with parameters', () => {
  const r = program(String.raw`
# A ring and its center point.
shape ring(cx, cy, r) {
  plot (cx + r * cos(t), cy + r * sin(t)) for t in 0..2*pi
  plot (cx, cy)
}
ring(0, 0, 1)
ring(3, 1, 2)
`);
  assert.equal(r.ok, true, r.error);
  assert.deepEqual(r.lines.map((line) => line.kind), ['plot', 'plot', 'plot', 'plot']);
  assert.deepEqual(r.lines.map((line) => line.latex), [
    String.raw`\left(0+1\cdot \cos\left(t\right),0+1\cdot \sin\left(t\right)\right)\operatorname{for}0\le t\le \left(2\cdot \pi\right)`,
    String.raw`\left(0,0\right)`,
    String.raw`\left(3+2\cdot \cos\left(t\right),1+2\cdot \sin\left(t\right)\right)\operatorname{for}0\le t\le \left(2\cdot \pi\right)`,
    String.raw`\left(3,1\right)`,
  ]);
  assert.deepEqual(r.lines.map((line) => line.sourceLine), [4, 5, 4, 5]);
  assert.deepEqual(r.symbols, {});
  assert.equal(r.desmosNames.size, 0);
  assert.equal(r.text, r.lines.map((line) => line.latex).join('\n'));
});

test('shapes: parameters work in styles, colors, where, and constant style values', () => {
  const r = program(String.raw`
let red = rgb(255, 0, 0)
let limit = 2
# A ring with a center point.
shape ring(cx, cy, r, tone, opacity) {
  plot (cx + r * cos(t), cy + r * sin(t)) for t in 0..2*pi with color = tone, fill = opacity, width = 3, visible = r > 0
  plot (cx, cy) with color = tone
}
ring(0, 0, limit, red, 0.4)
`);
  assert.equal(r.ok, true, r.error);
  const plots = r.lines.filter((line) => line.kind === 'plot');
  assert.equal(plots.length, 2);
  assert.deepEqual(plots[0].style, {
    color: '#ff0000',
    fillOpacity: 0.4,
    lineWidth: 3,
    visible: true,
  });
  assert.deepEqual(plots[1].style, { color: '#ff0000' });
});

test('shapes: color parameters stay linked to ticker colors', () => {
  const r = program(String.raw`
let hue = 0
let accent = rgb(255, 0, 0)
shape mark(x, tone) {
  plot (x, 0) with color = tone
}
mark(1, accent)
tick spin auto {
  hue = hue + 1
  accent = hsv(hue, 80, 90)
}
`);
  assert.equal(r.ok, true, r.error);
  const plot = r.lines.find((line) => line.kind === 'plot');
  assert.equal(plot.style.colorDynamic.op, 'hsv');
});

test('shapes: parameters can feed function calls and where clauses', () => {
  const r = program(String.raw`
let k = 2
fn wave(x) = sin(k * x)
shape waveAt(x0, y0, s) {
  plot y = y0 + s * wave(x - x0) where x0 <= x <= x0 + 2
  plot (x0, y0)
}
waveAt(0, 0, 1)
waveAt(2, 1, 0.5)
`);
  assert.equal(r.ok, true, r.error);
  assert.equal(r.lines.length, 6);
  assert.deepEqual(r.lines.map((line) => line.kind), ['let', 'fn', 'plot', 'plot', 'plot', 'plot']);
  assert.match(r.lines[2].latex, /0\+2/);
  assert.ok(r.lines[2].latex.includes('w_{wave}'));
  assert.ok(r.lines[2].latex.includes(String.raw`\left\{0\le x\le 0+2\right\}`));
  assert.ok(r.lines[4].latex.includes(String.raw`\left\{2\le x\le 2+2\right\}`));
});

test('shapes: shape bodies can call other shapes and pass outer parameters', () => {
  const r = program(String.raw`
shape mark(px, py) {
  plot (px, py)
}
shape pair(cx, cy, d) {
  mark(cx, cy)
  mark(cx + d, cy)
}
pair(1, 2, 3)
`);
  assert.equal(r.ok, true, r.error);
  assert.deepEqual(r.lines.map((line) => line.latex), [
    String.raw`\left(1,2\right)`,
    String.raw`\left(1+3,2\right)`,
  ]);
  assert.deepEqual(r.lines.map((line) => line.sourceLine), [3, 3]);
  assert.deepEqual(r.symbols, {});
});

test('shapes: nested shapes keep styles, colors, and their own parameter scope', () => {
  const r = program(String.raw`
let accent = rgb(255, 0, 0)
shape mark(px, py, tone) {
  plot (px, py) with color = tone
}
shape row(cx, cy, gap, tone) {
  mark(cx, cy, tone)
  mark(cx + gap, cy, tone)
}
shape grid2(cx, cy, gap, tone) {
  row(cx, cy, gap, tone)
  row(cx, cy + gap, gap + 1, tone)
}
grid2(0, 0, 2, accent)
`);
  assert.equal(r.ok, true, r.error);
  const plots = r.lines.filter((line) => line.kind === 'plot');
  assert.equal(plots.length, 4);
  assert.deepEqual(plots.map((line) => line.latex), [
    String.raw`\left(0,0\right)`,
    String.raw`\left(0+2,0\right)`,
    String.raw`\left(0,0+2\right)`,
    String.raw`\left(0+\left(2+1\right),0+2\right)`,
  ]);
  assert.ok(plots.every((line) => line.style.color === '#ff0000'));

  const shadow = program(String.raw`
shape inner(b) { plot (b, 0) }
shape outer(b) {
  inner(10)
  plot y = b * x
}
outer(3)
`);
  assert.equal(shadow.ok, true, shadow.error);
  assert.deepEqual(shadow.lines.map((line) => line.latex), [
    String.raw`\left(10,0\right)`,
    String.raw`y=3\cdot x`,
  ]);
});

test('shapes: nested color parameters stay linked to ticker colors', () => {
  const r = program(String.raw`
let hue = 0
let accent = rgb(255, 0, 0)
shape mark(px, tone) {
  plot (px, 0) with color = tone
}
shape pair(cx, tone) {
  mark(cx, tone)
  mark(cx + 1, tone)
}
pair(1, accent)
tick spin auto {
  hue = hue + 1
  accent = hsv(hue, 80, 90)
}
`);
  assert.equal(r.ok, true, r.error);
  const plots = r.lines.filter((line) => line.kind === 'plot');
  assert.equal(plots.length, 2);
  assert.ok(plots.every((line) => line.style.colorDynamic.op === 'hsv'));
});

test('errors: shapes', () => {
  const cases = [
    ['shape ring(x) { plot y = x }\nshape ring(x) { plot y = x }', 'E_NAME', /already defined on line/],
    ['let s = 1\nshape s(x) { plot y = x }', 'E_NAME', /already defined on line/],
    ['shape s(x) { plot y = x }\nlet s = 2', 'E_NAME', /already a shape name/],
    ['let a = 0\nshape s(x) { plot y = x }\naction s { a = 1 }', 'E_NAME', /already a shape name/],
    ['shape s(x) { plot y = x }\nupdate s { }', 'E_NAME', /already a shape name/],
    ['shape s(x) { plot y = x }\ns()', 'E_ARITY', /expects 1 parameter/],
    ['shape s(x) { plot y = x }\ns(1, 2)', 'E_ARITY', /expects 1 parameter/],
    ['s(1)', 'E_UPDATE', /don't know a shape called 's'/],
    ['shape s(x, x) { plot y = x }', 'E_NAME', /repeated/],
    ['shape sin(x) { plot y = x }', 'E_NAME', /built-in/],
    ['let a = sin(1)\nshape s(opacity) { plot y = x with fill = opacity }\ns(a)', 'E_STYLE', /fixed number/],
    ['let c = rgb(1, 2, 3)\nshape s(opacity) { plot y = x with fill = opacity }\ns(c)', 'E_STYLE', /not a number/],
    ['shape s() { s() }\ns()', 'E_RECURSION', /cannot call itself/],
    ['shape a() { b() }\nshape b() { a() }\na()', 'E_RECURSION', /a -> b -> a/],
    ['shape a() { nope(1) }\na()', 'E_UPDATE', /don't know a shape called 'nope'/],
    ['let value = 0\nupdate reset { value = 1 }\nshape a() { reset() }\na()', 'E_UPDATE', /Update block 'reset' cannot be called inside a shape/],
    ['shape mark(a) { plot (a, 0) }\nshape a(b) { mark(b, b) }\na(1)', 'E_ARITY', /expects 1 parameter/],
  ];
  for (const [source, code, pattern] of cases) {
    const err = compileError(source);
    assert.equal(err.code, code, source);
    assert.match(err.message, pattern, source);
  }
});

test('empty blocks compile to nothing without errors', () => {
  for (const source of [
    'tick auto { }',
    'action empty { }',
    'update empty { }',
    'grid { }',
    'update empty { }\nempty()',
  ]) {
    const r = compile(source);
    assert.equal(r.ok, true, `${source}: ${r.error}`);
    assert.deepEqual(r.lines, [], source);
    assert.equal(r.ticker, null, source);
  }
  const emptyAction = compile('action empty { }');
  assert.deepEqual(emptyAction.actions, []);
});

test('compound assignments compile in ticks, actions, update blocks, and matrix edits', () => {
  const tick = program('let a = 1\nlet b = 4\nlet c = 2\nlet d = 8\ntick auto { a += 2; b -= 1; c *= 3; d /= 2 }');
  assert.equal(tick.ok, true, tick.error);
  assert.equal(
    tick.ticker.handlerLatex,
    String.raw`a\to a+2,b\to b-1,c\to c\cdot 3,d\to \frac{d}{2}`,
  );

  const action = program('let a = 1\nlet b = 2\naction bump { a += 1; b *= a }');
  assert.equal(action.ok, true, action.error);
  assert.equal(action.actions[0].latex, String.raw`a\to a+1,b\to b\cdot \left(a+1\right)`);

  const block = program('let a = 1\nupdate u { a -= 1; a *= 4 }\nu()\nplot a');
  assert.equal(block.ok, true, block.error);
  assert.deepEqual(block.lines.map((line) => line.latex), [
    'a=1',
    String.raw`a_{2}=\left(a-1\right)\cdot 4`,
    'a_{2}',
  ]);

  const matrix = program('let A = [[1, 2], [3, 4]]\ntick auto { A[1, 2] += 5 }');
  assert.equal(matrix.ok, true, matrix.error);
  assert.equal(
    matrix.ticker.handlerLatex,
    String.raw`A\to \begin{bmatrix}A\left[1;1\right]&A\left[1;2\right]+5\\A\left[2;1\right]&A\left[2;2\right]\end{bmatrix}`,
  );

  const topIndex = program('let A = [[1, 2], [3, 4]]\nA[1, 2] *= 3\nplot A[1, 2]');
  assert.equal(topIndex.ok, true, topIndex.error);
  assert.match(topIndex.text, /A_\{2\}=\\begin\{bmatrix\}A\\left\[1;1\\right\]&A\\left\[1;2\\right\]\\cdot 3/);
});

test('plots: with, where, and for clauses can start on a new line', () => {
  const r = program('let c = rgb(1, 2, 3)\nplot y = x\n  with color = c,\n    fill = 0.2\nplot y = sin(x)\n  where x > 0\n  with outline = 0.5');
  assert.equal(r.ok, true, r.error);
  const plots = r.lines.filter((line) => line.kind === 'plot');
  assert.equal(plots.length, 2);
  assert.equal(plots[0].style.fillOpacity, 0.2);
  assert.equal(plots[1].style.lineOpacity, 0.5);
  assert.ok(r.text.includes(String.raw`\left\{x>0\right\}`));

  const ended = program('plot y = x;\nplot y = x^2');
  assert.equal(ended.ok, true, ended.error);
  assert.deepEqual(ended.lines.map((line) => line.latex), ['y=x', 'y=x^{2}']);
});

test('update blocks: calls expand updates in order inside actions and tick loops', () => {
  const r = program(String.raw`
let a = 0
let b = 0
update bump {
  a = a + 1
  b = a * 2
}
action press {
  bump()
}
tick auto {
  bump()
}
plot (2, 3) with action = press
`);
  assert.equal(r.ok, true, r.error);
  assert.deepEqual(r.lines.map((line) => line.kind), ['let', 'let', 'plot', 'ticker']);
  assert.deepEqual(r.actions, [
    {
      name: 'press',
      sourceLine: 8,
      updates: ['a', 'b'],
      latex: String.raw`a\to a+1,b\to \left(a+1\right)\cdot 2`,
    },
  ]);
  assert.equal(r.ticker.handlerLatex, String.raw`a\to a+1,b\to \left(a+1\right)\cdot 2`);
  assert.deepEqual(r.ticker.loops[0].updates, ['a', 'b']);
});

test('update blocks: guarded calls compile to conditional update rules', () => {
  const r = program(String.raw`
let pressed = 0
let elapsed = 0
let result = 0

action press {
  pressed = 1
  elapsed = 0
}

update release {
  result = 1
  pressed = 0
  elapsed = 0
}

tick waiter auto every 50 ms {
  elapsed = if pressed > 0 then elapsed + dt else 0
  if pressed > 0 and elapsed >= 1000 then release()
}

plot (2, 1) with clickable = true, action = press
`);
  assert.equal(r.ok, true, r.error);
  assert.equal(r.ticker.minStepLatex, '50');
  assert.deepEqual(r.ticker.loops[0].updates, ['elapsed', 'result', 'pressed']);
  assert.match(r.ticker.handlerLatex, /^e_\{elapsed\}\\to /);
  assert.match(r.ticker.handlerLatex, /r_\{result\}\\to \\left\\\{/);
  assert.match(r.ticker.handlerLatex, /p_\{pressed\}\\to \\left\\\{/);
  assert.match(r.ticker.handlerLatex, /: 0, /);
  assert.match(r.ticker.handlerLatex, /: 1, r_\{result\}/);
  assert.match(r.ticker.handlerLatex, /: 0, p_\{pressed\}/);
});

test('update blocks: guarded calls keep old values and work with lists and matrices', () => {
  const r = program(String.raw`
let a = 0
let b = 0
update both {
  a = 1
  b = 2
}
tick auto {
  if a == 0 then both()
}
`);
  assert.equal(r.ok, true, r.error);
  assert.equal(r.ticker.handlerLatex, String.raw`a\to \left\{a=0: 1, a\right\},b\to \left\{a=0: 2, b\right\}`);

  const m = program(String.raw`
let A = [[1, 2], [3, 4]]
update bump {
  A[1, 2] = A[1, 2] + 1
  A = A * 2
}
tick auto {
  bump()
}
plot A[1, 2]
`);
  assert.equal(m.ok, true, m.error);
  assert.equal(
    m.ticker.handlerLatex,
    String.raw`A\to \begin{bmatrix}A\left[1;1\right]&A\left[1;2\right]+1\\A\left[2;1\right]&A\left[2;2\right]\end{bmatrix}\cdot 2`,
  );
});

test('update blocks: direct top-level calls run updates once in order', () => {
  const r = program(String.raw`
let a = 0
let b = 0
update bump {
  a = a + 1
  b = a * 2
}
bump()
plot a
plot b
`);
  assert.equal(r.ok, true, r.error);
  assert.deepEqual(r.lines.map((line) => line.latex), [
    'a=0',
    'b=0',
    String.raw`a_{2}=a+1`,
    String.raw`b_{2}=\left(a+1\right)\cdot 2`,
    'a_{2}',
    'b_{2}',
  ]);
  assert.deepEqual(r.lines.slice(2, 4).map((line) => line.note), ['update bump', 'update bump']);
  assert.equal(r.ticker, null);

  const m = program(String.raw`
let A = [[1, 2], [3, 4]]
update edit {
  A[1, 2] = 9
  A = A * 2
}
edit()
plot A[1, 2]
`);
  assert.equal(m.ok, true, m.error);
  assert.deepEqual(m.lines.map((line) => line.latex), [
    String.raw`A=\begin{bmatrix}1&2\\3&4\end{bmatrix}`,
    String.raw`A_{2}=\begin{bmatrix}A\left[1;1\right]&9\\A\left[2;1\right]&A\left[2;2\right]\end{bmatrix}\cdot 2`,
    String.raw`A_{2}\left[1;2\right]`,
  ]);
});

test('errors: update blocks and calls', () => {
  const cases = [
    ['let a = 0\ntick auto { reset() }', 'E_UPDATE', /don't know an update block called 'reset'/],
    ['let a = 0\ntick auto { reset() }\nupdate reset { a = 1 }', 'E_UPDATE', /don't know an update block called 'reset'/],
    ['update reset { a = 1 }', 'E_UNDEFINED', /Cannot update 'a' because it is not a top-level variable/],
    ['let c = rgb(1, 2, 3)\nupdate paint { c = rgb(2, 3, 4) }', 'E_COLOR', /Colors cannot be changed inside an update block/],
    ['let a = 0\nupdate bump { a = 1 }\nlet bump = 2', 'E_NAME', /already an update block name/],
    ['let bump = 0\nupdate bump { bump = 1 }', 'E_NAME', /already defined on line/],
    ['let a = 0\nupdate bump { a = 1 }\nupdate bump { a = 2 }', 'E_NAME', /already defined on line/],
    ['let a = 0\nupdate bump { a = 1 }\naction bump { a = 2 }', 'E_NAME', /already an update block name/],
    ['let a = 0\naction bump { a = 1 }\nupdate bump { a = 2 }', 'E_NAME', /Action 'bump' is already defined/],
    ['let a = 0\nupdate bump { a = a + 1 }\ntick auto { bump() }\ntick auto { bump() }', 'E_TICK', /already updated by tick loop/],
    ['let a = 0\nupdate ticker { a = a + dt }\naction press { ticker() }', 'E_NAME', /Click actions do not have a time step/],
    ['nope()', 'E_UPDATE', /don't know an update block called 'nope'/],
    ['let a = 0\nupdate reset { a = 1 }\nreset(1)', 'E_ARITY', /Update blocks do not take arguments/],
    ['let a = 0\nupdate bump { a = a + dt }\nbump()', 'E_NAME', /not available in a top-level update call/],
    ['let a = 0\nupdate reset { a = 1 }\ntick auto { reset(1) }', 'E_PARSE', /Update blocks do not take arguments/],
    ['let a = 0\ntick auto { if a > 0 reset() }', 'E_PARSE', /Expected 'then' after the condition of 'if'/],
    ['let a = 0\ntick auto { if a > 0 then a = 1 }', 'E_PARSE', /After 'then' in a conditional update, call an update block/],
    ['let a = 0\nupdate reset { let b = 1; a = b }', 'E_PARSE', /local 'let' values are not supported/],
    ['let a = 0\nupdate one { a = 1 }\nupdate two { one() }', 'E_PARSE', /Update blocks cannot call other update blocks/],
  ];
  for (const [source, code, pattern] of cases) {
    const err = compileError(source);
    assert.equal(err.code, code, source);
    assert.match(err.message, pattern, source);
  }
});

test('errors: color values and plot styles', () => {
  const cases = [
    ['plot y = x with color = 5', 'E_STYLE', /needs a color/],
    ['plot y = x with fill = 1.2', 'E_STYLE', /between 0 and 1/],
    ['plot y = x with outline = -0.1', 'E_STYLE', /between 0 and 1/],
    ['plot y = x with width = 0', 'E_STYLE', /greater than 0/],
    ['plot y = x with fill = 0.2, fillOpacity = 0.3', 'E_STYLE', /set more than once/],
    ['plot y = x with lineStyle = wavy', 'E_STYLE', /solid, dashed, or dotted/],
    ['plot y = x with visible = rgb(1, 2, 3)', 'E_STYLE', /needs true or false/],
    ['plot y = x with draggable = (1, 2)', 'E_STYLE', /needs true or false/],
    ['plot y = x with visible = false, visible = true', 'E_STYLE', /set more than once/],
    ['plot y = x with draggable = false, draggable = true', 'E_STYLE', /set more than once/],
    ['let c = rgb(255, 0, 0)\nplot y = c * x', 'E_COLOR', /cannot be used in a math expression/],
    ['let c = rgb(255, 0, 0)\nlet a = c.x', 'E_MEMBER', /only '.r', '.g', '.b', '.h', '.s', and '.v'/],
    ['let c = rgb(255, 0, 0)\ntick t { c = c }', 'E_COLOR', /cannot be changed by a tick loop/],
    ['fn f(x) = rgb(1, 2, 3)', 'E_COLOR', /only be created at the top level/],
    ['let c = rgb(255, 0, 0)\nc = 4', 'E_COLOR', /can only be assigned another color/],
    ['let o = sin(1)\nplot y = x with fill = o', 'E_STYLE', /must be a fixed number/],
    ['let rgb = 2', 'E_NAME', /built-in/],
    ['let hsv = 2', 'E_NAME', /built-in/],
    ['let c = rgb(1, 2)', 'E_ARITY', /expects 3 arguments/],
    ['let c = hsv(1, 2)', 'E_ARITY', /expects 3 arguments/],
    ['let c = rgb(1, 2, 3)\nplot y = x with color = c, fill = 0.2, fillOpacity = 0.4', 'E_STYLE', /set more than once/],
  ];
  for (const [source, code, pattern] of cases) {
    const err = compileError(source);
    assert.equal(err.code, code, source);
    assert.match(err.message, pattern, source);
  }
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

test('logs: log statements report values without adding Desmos rows', () => {
  const r = compile('let a = 2\nlet b = 3\nlog a, b, a + b');
  assert.equal(r.ok, true, r.error);
  assert.equal(r.lines.length, 2);
  assert.deepEqual(r.logs, [
    { name: 'a', kind: 'number', latex: 'a', value: 2, sourceLine: 3 },
    { name: 'b', kind: 'number', latex: 'b', value: 3, sourceLine: 3 },
    { name: 'a + b', kind: 'number', latex: 'a+b', value: 5, sourceLine: 3 },
  ]);
});

test('logs: lists, points, matrices, vectors, colors, and unknown expressions', () => {
  const r = compile(
    'let xs = [1, 2, 3]\nlet p = (3, 4)\nlet A = [[1, 2], [3, 4]]\nlet v = vector(1, 2)\nlet c = rgb(3, 2, 1)\nlog xs, xs.length, p, p.x, A, A[2, 1], v, c\nlog sin(0)',
  );
  assert.equal(r.ok, true, r.error);
  assert.equal(r.logs.length, 9);
  assert.deepEqual(r.logs[0], {
    name: 'xs',
    kind: 'list',
    latex: 'x_{xs}',
    value: [1, 2, 3],
    sourceLine: 6,
  });
  assert.deepEqual(r.logs[1], {
    name: 'xs.length',
    kind: 'number',
    latex: String.raw`\operatorname{length}\left(x_{xs}\right)`,
    value: 3,
    sourceLine: 6,
  });
  assert.deepEqual(r.logs[2], {
    name: 'p',
    kind: 'point',
    latex: 'p',
    value: [3, 4],
    sourceLine: 6,
  });
  assert.deepEqual(r.logs[3], {
    name: 'p.x',
    kind: 'number',
    latex: 'p.x',
    value: 3,
    sourceLine: 6,
  });
  assert.deepEqual(r.logs[4], {
    name: 'A',
    kind: 'matrix',
    latex: 'A',
    value: [[1, 2], [3, 4]],
    sourceLine: 6,
  });
  assert.deepEqual(r.logs[5], {
    name: 'A[2, 1]',
    kind: 'number',
    latex: String.raw`A\left[2;1\right]`,
    value: 3,
    sourceLine: 6,
  });
  assert.deepEqual(r.logs[6], {
    name: 'v',
    kind: 'vector',
    latex: 'v',
    value: [[1], [2]],
    sourceLine: 6,
  });
  assert.deepEqual(r.logs[7], {
    name: 'c',
    kind: 'color',
    latex: String.raw`\operatorname{rgb}\left(3,2,1\right)`,
    value: '#030201',
    color: '#030201',
    sourceLine: 6,
  });
  assert.deepEqual(r.logs[8], {
    name: 'sin(0)',
    kind: 'number',
    latex: String.raw`\sin\left(0\right)`,
    value: null,
    sourceLine: 7,
  });
});

test('logs: tick logs record the loop and live variable expressions', () => {
  const r = compile('let angle = 0\ntick orbit auto {\n  angle = angle + 1\n  log angle, angle + 1\n}');
  assert.equal(r.ok, true, r.error);
  assert.deepEqual(r.logs, [
    {
      name: 'angle',
      kind: 'number',
      latex: 'a_{angle}',
      value: 0,
      sourceLine: 4,
      loop: 'orbit',
    },
    {
      name: 'angle + 1',
      kind: 'number',
      latex: 'a_{angle}+1',
      value: 1,
      sourceLine: 4,
      loop: 'orbit',
    },
  ]);
});

test('logs: log(x) inside expressions stays the base-10 logarithm', () => {
  const r = compile('let a = log(100)\nlog a');
  assert.equal(r.ok, true, r.error);
  assert.equal(r.lines[0].latex, String.raw`a=\log\left(100\right)`);
  assert.equal(r.logs.length, 1);
  assert.equal(r.logs[0].name, 'a');
  assert.equal(r.logs[0].latex, 'a');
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
  assert.deepEqual(r.lines.map((l) => l.latex), ['a=0', r.ticker.handlerLatex]);
  assert.deepEqual(r.lines[1], {
    latex: r.ticker.handlerLatex,
    kind: 'ticker',
    sourceLine: 4,
    note: 'ticker handler',
  });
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
    [
      'a=0',
      'b=0',
      String.raw`s_{slowDelayClock}=0`,
      String.raw`s_{slowEveryClock}=0`,
      r.ticker.handlerLatex,
    ],
  );
  assert.equal(r.lines[2].note, "ticker timer for loop 'slow'");
  assert.equal(r.lines[4].kind, 'ticker');
  assert.equal(r.lines[4].sourceLine, 5);
  assert.equal(r.lines[4].note, 'ticker handler');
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
    ['let a = [[1, 2], 3]', 'E_MATRIX', /matrix must be a list of rows/],
    ['let a = [[n] for n in 1..3]', 'E_LIST', /comprehension body must be a number or a point/],
    ['let a = [1..3, 4]', 'E_LIST', /lists cannot contain other lists/],
    ['let p = (1, 2, 3)', 'E_POINT', /a point needs exactly two coordinates/],
    ['let p = (1, 2)\nlet z = p.z', 'E_MEMBER', /only '\.x' and '\.y'/],
    ['let a = 2\nlet b = a.x', 'E_MEMBER', /'\.x' only works on a point, but 'a' is a number/],
    ['let p = (1, 2)\nlet q = p.x\nlet r = q.y', 'E_MEMBER', /'\.y' only works on a point, but 'q' is a number/],
    ['let L = [1, 2, 3]\nlet a = L.y', 'E_MEMBER', /'\.y' only works on a point, but 'L' is a list/],
    ['let a = 2\nlet b = a.length', 'E_MEMBER', /'\.length' only works on a list, but 'a' is a number/],
    ['let p = (1, 2)\nlet b = p.len', 'E_MEMBER', /'\.len' only works on a list, but 'p' is a point/],
    ['plot y = x\nplot x.y', 'E_MEMBER', /'\.y' only works on a point, but 'x' is a number/],
    ['let a = 2\nlet b = a.x.y', 'E_MEMBER', /'\.x' only works on a point, but 'a' is a number/],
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

test('errors: matrix and vector restrictions', () => {
  const cases = [
    ['let A = [[1, 2], [3]]', 'E_MATRIX', /same number of columns/],
    ['let A = [[[1]]]', 'E_MATRIX', /Nested matrices/],
    ['let A = [[(1, 2)]]', 'E_MATRIX', /Matrix entries need numbers/],
    ['let A = [[1, 2], [3, 4]]\nlet out = A[1]', 'E_MATRIX', /needs a row and column/],
    ['let A = [[1, 2], [3, 4]]\nlet out = A[1..2, 1]', 'E_INDEX', /Matrix slices are not supported/],
    ['let v = vector(1, 2)\nlet out = v[1, 2]', 'E_MATRIX', /has one index/],
    ['let xs = [1, 2]\nlet out = xs[1, 2]', 'E_INDEX', /list has one index/],
    ['let A = [[1, 2], [3, 4]]\nlet B = [[1, 2, 3]]\nlet C = A * B', 'E_MATRIX', /inner dimensions do not match/],
    ['let A = [[1, 2], [3, 4]]\nlet B = [[1, 2]]\nlet C = A + B', 'E_MATRIX', /sizes must match/],
    ['let A = [[1, 2], [3, 4]]\nlet d = det(A + 1)', 'E_MATRIX', /Cannot add/],
    ['let A = [[1, 2]]\nlet d = det(A)', 'E_MATRIX', /needs a square matrix/],
    ['let A = [[1, 2], [3, 4]]\nlet B = A / A', 'E_MATRIX', /Cannot divide by a matrix/],
    ['let A = [[1, 2], [3, 4]]\nlet B = A ^ 0.5', 'E_MATRIX', /integer power/],
    ['let v = vector(1, 2)\nlet B = v ^ 2', 'E_MATRIX', /vector cannot be raised/],
    ['let A = [[1, 2], [3, 4]]\nA[3, 1] = 5', 'E_MATRIX', /outside 1\.\.2/],
    ['let A = [[1, 2], [3, 4]]\nA[1, 2] = (1, 2)', 'E_MATRIX', /needs a number/],
    ['let A = [[1, 2], [3, 4]]\nA = [[1, 2]]', 'E_MATRIX', /size 2×2|needs a 2×2 matrix/],
    ['let A = [[1, 2], [3, 4]]\nA = vector(1, 2)', 'E_MATRIX', /only be assigned a 2×2 matrix/],
    ['let a = 1\na[1] = 2', 'E_MATRIX', /elements cannot be edited/],
    ['let v = vector()', 'E_ARITY', /expects at least 1 number/],
    ['let vector = 1', 'E_NAME', /built-in/],
    [
      'let A = [[1, 2], [3, 4]]\ntick auto {\n  A[1, 1] = 5\n}\ntick auto {\n  A[1, 2] = 6\n}',
      'E_TICK',
      /already updated/,
    ],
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

// --------------------------------------------------------------------- grid

test('grid: static settings compile into result.grid without adding equation rows', () => {
  const r = program(`grid {
  xMin = -6
  xMax = 6
  yMin = -4
  yMax = 4
  zoom = 2
  aspect = 16 / 9
  showGrid = false
  xAxis = true
  yAxis = false
  arrows = both
}
plot y = x`);
  assert.equal(r.ok, true, r.error);
  assert.deepEqual(r.lines.map((line) => line.latex), ['y=x']);
  assert.deepEqual(r.grid.helpers, []);
  assert.deepEqual(r.grid.options, {
    left: { value: -6 },
    right: { value: 6 },
    bottom: { value: -4 },
    top: { value: 4 },
    zoom: { value: 2 },
    aspect: { value: 16 / 9 },
    showGrid: { value: false },
    xAxis: { value: true },
    yAxis: { value: false },
    arrows: { mode: 'BOTH' },
  });

  const aliased = program('grid { left = 0; right = 10; bottom = -5; top = 5 }\nplot y = x');
  assert.equal(aliased.ok, true, aliased.error);
  assert.deepEqual(aliased.grid.options.left, { value: 0 });
  assert.deepEqual(aliased.grid.options.right, { value: 10 });
  assert.deepEqual(aliased.grid.options.bottom, { value: -5 });
  assert.deepEqual(aliased.grid.options.top, { value: 5 });
  assert.equal(program('let a = 1').grid, null);
});

test('grid: settings can be read as expressions', () => {
  const r = program(`grid {
  x = 0..10
  y = 0..5
}
let ratio = grid.aspect
let left = grid.left
let right = grid.right
let bottom = grid.bottom
let top = grid.top
let zoom = grid.zoom
let xAxis = grid.xAxis
let yAxis = grid.yAxis
let showGrid = grid.showGrid
let arrows = grid.arrows`);
  assert.equal(r.ok, true, r.error);
  assert.deepEqual(
    r.lines.map((line) => line.latex),
    [
      'r_{ratio}=2',
      'l_{left}=0',
      'r_{right}=10',
      'b_{bottom}=0',
      't_{top}=5',
      'z_{zoom}=1',
      'x_{xAxis}=1',
      'y_{yAxis}=1',
      's_{showGrid}=1',
      'a_{arrows}=0',
    ],
  );

  const configured = program(
    'grid { x = -5..5; y = -2..2; aspect = 4; showGrid = false; arrows = both }\nlet ratio = grid.aspect\nlet gridOn = grid.showGrid\nlet arrows = grid.arrows',
  );
  assert.equal(configured.ok, true, configured.error);
  assert.deepEqual(
    configured.lines.map((line) => line.latex),
    ['r_{ratio}=4', 'g_{gridOn}=0', 'a_{arrows}=1'],
  );
});

test('grid: dynamic settings follow variables and ticker updates', () => {
  const r = program(`let a = 0
grid {
  x = a - 5..a + 5
  y = -3..3
  zoom = a + 2
  showGrid = a > 0
  arrows = a > 0
}
tick auto {
  a = a + 1
}
plot y = x`);
  assert.equal(r.ok, true, r.error);
  assert.deepEqual(r.grid.options.left, { dynamic: true, latex: 'a-5', initial: -5 });
  assert.deepEqual(r.grid.options.right, { dynamic: true, latex: 'a+5', initial: 5 });
  assert.deepEqual(r.grid.options.bottom, { value: -3 });
  assert.deepEqual(r.grid.options.top, { value: 3 });
  assert.equal(r.grid.options.zoom.dynamic, true);
  assert.equal(r.grid.options.zoom.latex, 'a+2');
  assert.equal(r.grid.options.zoom.initial, 2);
  assert.equal(r.grid.options.showGrid.dynamic, true);
  assert.match(r.grid.options.showGrid.latex, /a>0/);
  assert.equal(r.grid.options.arrows.dynamic, true);
  assert.equal(r.ticker.loops[0].updates[0], 'a');
});

test('grid: direct tick updates create hidden helpers and ticker actions', () => {
  const r = program(`grid {
  x = -5..5
  y = -3..3
  zoom = 1
}
tick zoomIn auto every 100 ms {
  grid.zoom = grid.zoom + 0.05
}`);
  assert.equal(r.ok, true, r.error);
  assert.deepEqual(r.grid.helpers, [
    { desmos: 'g_{gridZoom}', latex: 'g_{gridZoom}=1' },
  ]);
  assert.deepEqual(r.grid.options.zoom, {
    dynamic: true,
    latex: 'g_{gridZoom}',
    initial: 1,
  });
  assert.equal(r.ticker.loops[0].updates[0], 'grid.zoom');
  assert.equal(r.ticker.handlerLatex, String.raw`g_{gridZoom}\to g_{gridZoom}+0.05`);
  assert.equal(r.lines.some((line) => line.kind === 'grid' || line.latex.includes('g_{gridZoom}=1')), false);
});

test('grid: aspect = actual tracks the live canvas aspect', () => {
  const r = program(`grid {
  x = -5..5
  aspect = actual
}
let ratio = grid.aspect
plot y = x`);
  assert.equal(r.ok, true, r.error);
  assert.deepEqual(r.grid.options.aspect, {
    actual: true,
    latex: 'g_{gridAspect}',
    initial: 1,
  });
  assert.deepEqual(r.grid.options.left, { value: -5 });
  assert.deepEqual(r.grid.options.right, { value: 5 });
  assert.equal(r.grid.options.bottom, undefined);
  assert.equal(r.grid.options.top, undefined);
  assert.deepEqual(r.grid.helpers, [
    { desmos: 'g_{gridAspect}', latex: 'g_{gridAspect}=1', role: 'aspect' },
  ]);
  assert.deepEqual(r.lines.map((line) => line.latex), ['r_{ratio}=g_{gridAspect}', 'y=x']);

  const auto = program('grid { y = -3..3; aspect = auto }\nplot y = x');
  assert.equal(auto.ok, true, auto.error);
  assert.equal(auto.grid.options.aspect.actual, true);
  assert.deepEqual(auto.grid.options.bottom, { value: -3 });
  assert.deepEqual(auto.grid.options.top, { value: 3 });
  assert.equal(auto.grid.options.left, undefined);
  assert.equal(auto.grid.options.right, undefined);
});

test('grid: errors use E_GRID and E_TICK with helpful messages', () => {
  const cases = [
    ['grid { xMin = -5 }', 'E_GRID', /Grid x bounds need both sides/],
    ['grid { yMax = 5 }', 'E_GRID', /Grid y bounds need both sides/],
    ['grid { xMin = 5; xMax = 1 }', 'E_GRID', /Grid xMin must be less than xMax/],
    ['grid { yMin = 5; yMax = 1 }', 'E_GRID', /Grid yMin must be less than yMax/],
    ['grid { zoom = 0 }', 'E_GRID', /Grid zoom must be greater than 0/],
    ['grid { aspect = -1 }', 'E_GRID', /Grid aspect must be greater than 0/],
    ['grid { aspect = actual; x = -1..1 }\ntick auto { grid.aspect = 2 }', 'E_GRID', /grid\.aspect is read-only when aspect = actual/],
    ['grid { left = 1; xMin = 2; right = 3 }', 'E_GRID', /Grid option 'xMin' is set more than once/],
    ['grid { foo = 1 }', 'E_GRID', /Unknown grid option 'foo'/],
    ['grid { arrows = sideways }', 'E_GRID', /Grid arrows must be true, false, none, positive, or both/],
    ['let w = grid.left\nlet a = 1\ngrid { x = -1..1 }', 'E_GRID', /No grid is defined yet/],
    ['grid { x = -1..1 }\ngrid { x = -2..2 }', 'E_GRID', /Only one grid block is allowed/],
    ['grid { x = -1..1 }\ntick auto { grid.foo = 2 }', 'E_GRID', /grid has no setting 'foo'/],
    ['grid { x = -1..1 }\ntick auto { grid = 2 }', 'E_NAME', /'grid' is built-in/],
    ['let g = grid', 'E_GRID', /'grid' is a settings block/],
    ['grid { x = -1..1 }\ntick a auto { grid.zoom = 2 }\ntick b auto { grid.zoom = 3 }', 'E_TICK', /already updated by tick loop/],
  ];
  for (const [source, code, pattern] of cases) {
    const err = compileError(source);
    assert.equal(err.code, code, source);
    assert.match(err.message, pattern, source);
  }
});

// ------------------------------------------------------------------- colors

test('colors: dynamic channels follow variables and ticker updates', () => {
  const r = program(`let hue = 0
let c = hsv(hue, 80, 90)
tick spin auto every 50 ms {
  hue = hue + dt / 20
}
plot y = sin(x) with color = c`);
  assert.equal(r.ok, true, r.error);
  assert.ok(
    r.lines.some((line) => line.latex === String.raw`c=\operatorname{hsv}\left(h_{hue},0.8,0.9\right)`),
    'color definition becomes a Desmos color variable',
  );
  const plot = r.lines.find((line) => line.kind === 'plot');
  assert.equal(plot.style.colorDynamic.op, 'hsv');
  assert.deepEqual(plot.style.colorDynamic.channels[0], {
    kind: 'expr',
    latex: 'h_{hue}',
    initial: 0,
  });
  assert.deepEqual(plot.style.colorDynamic.channels[1], { kind: 'const', value: 80 });
  assert.equal(typeof plot.style.color, 'string');
  assert.deepEqual(r.symbols.c, {
    kind: 'color',
    desmos: 'c',
    dynamic: true,
    color: plot.style.color,
  });
});

test('colors: mix, lighten, and darken accept changing amounts', () => {
  const r = program(`let amount = 0.25
let base = rgb(255, 0, 0)
let blend = mix(base, rgb(0, 0, 255), amount)
let bright = lighten(base, amount)
let dark = darken(base, amount)
tick auto {
  amount = amount + 0.1
}
plot y = x with color = blend
plot y = x^2 with color = bright
plot y = x^3 with color = dark`);
  assert.equal(r.ok, true, r.error);
  const colorLines = r.lines.filter((line) => line.kind === 'let' && /^[bdl]_\{/.test(line.latex));
  assert.ok(colorLines.length >= 4);
  assert.ok(
    r.lines.some((line) => line.latex.startsWith(String.raw`b_{blend}=\operatorname{rgb}\left(`)),
    'dynamic mix compiles to a real Desmos rgb color variable',
  );
  const plots = r.lines.filter((line) => line.kind === 'plot');
  assert.deepEqual(plots.map((line) => line.style.colorDynamic.op), ['mix', 'lighten', 'darken']);
  assert.deepEqual(plots[0].style.colorDynamic.amount, {
    kind: 'expr',
    latex: 'a_{amount}',
    initial: 0.25,
  });
  assert.equal(plots[1].style.colorDynamic.amount.kind, 'expr');
  assert.equal(plots[2].style.colorDynamic.amount.kind, 'expr');
});

test('colors: a tick loop can reassign a color variable', () => {
  const r = program(`let hue = 0
let accent = rgb(255, 0, 0)
tick spin auto every 50 ms {
  hue = hue + 1
  accent = hsv(hue, 80, 90)
}
plot y = x with color = accent`);
  assert.equal(r.ok, true, r.error);
  assert.deepEqual(r.ticker.loops[0].colorUpdates, ['accent']);
  assert.equal(r.ticker.loops[0].updates[0], 'hue');
  assert.equal(r.ticker.handlerLatex, String.raw`h_{hue}\to h_{hue}+1`);
  assert.ok(
    r.lines.some((line) => line.latex === String.raw`a_{accent2}=\operatorname{hsv}\left(h_{hue},0.8,0.9\right)`),
    'tick color reassignment becomes a new Desmos color variable',
  );
  const plot = r.lines.find((line) => line.kind === 'plot');
  assert.equal(plot.style.colorDynamic.op, 'hsv');
  assert.equal(plot.style.colorDynamic.channels[0].latex, 'h_{hue}');
  assert.equal(r.symbols.accent.dynamic, true);
  assert.equal(r.symbols.accent.desmos, 'a_{accent2}');
});

test('colors: dynamic color restrictions report E_COLOR', () => {
  const cases = [
    [
      'let hue = 0\nlet c = hsv(hue, 50, 50)\ntick auto { hue = hue + 1 }\nlet r = c.r',
      /Color channels like '\.r' need a fixed color/,
    ],
    [
      'let c = rgb(255, 0, 0)\ntick auto { c = darken(c, 0.2) }',
      /cannot be changed by a tick loop using its own previous value/,
    ],
    ['fn f(x) = rgb(x, 0, 0)', /Colors can only be created at the top level and in tick loops/],
  ];
  for (const [source, pattern] of cases) {
    const err = compileError(source);
    assert.equal(err.code, 'E_COLOR', source);
    assert.match(err.message, pattern, source);
  }
});
