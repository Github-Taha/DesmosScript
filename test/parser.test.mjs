import test from 'node:test';
import assert from 'node:assert/strict';
import { parse, tokenize, DesmoError } from '../src/index.js';

function parseError(source) {
  try {
    parse(source);
  } catch (err) {
    assert.ok(err instanceof DesmoError, `expected DesmoError, got ${err}`);
    return err;
  }
  assert.fail('expected a parse error');
}

function firstStmt(source) {
  return parse(source).statements[0];
}

test('tokenize: numbers, ranges, comments, and logical aliases', () => {
  const tokens = tokenize('let a = .5 + 6.02e23 # comment\nlet b = 0..2 && !false');
  assert.deepEqual(
    tokens.slice(0, 5).map((t) => t.type),
    ['LET', 'IDENT', 'ASSIGN', 'NUMBER', 'PLUS'],
  );
  assert.deepEqual(
    tokens.filter((t) => t.type === 'NUMBER').map((t) => t.value),
    ['.5', '6.02e23', '0', '2'],
  );
  const types = tokens.map((t) => t.type);
  assert.ok(types.includes('RANGE'));
  assert.ok(types.includes('AND'));
  assert.ok(types.includes('NOT'));
  assert.ok(types.includes('FALSE'));
  assert.ok(!tokens.some((t) => t.type === 'IDENT' && t.value === 'comment'));
  const b = tokens.find((t) => t.type === 'IDENT' && t.value === 'b');
  assert.deepEqual({ line: b.line, col: b.col }, { line: 2, col: 5 });
});

test('tokenize: // and /* */ comments are ignored', () => {
  const stmts = parse('// hello\nlet a = 1 /* inline */ + 2\n/* multi\nline */\nlet b = a').statements;
  assert.equal(stmts.length, 2);
  assert.equal(stmts[0].value.right.value, 2);
});

test('parse: let bindings, bare assignment, and separators', () => {
  const stmts = parse('let a = 1; let b = 2\n\nc = a + b').statements;
  assert.equal(stmts.length, 3);
  assert.deepEqual(stmts.map((s) => s.name), ['a', 'b', 'c']);
  assert.equal(stmts[0].type, 'LetStmt');
  assert.equal(stmts[2].value.type, 'Binary');
  assert.equal(stmts[2].value.op, '+');
});

test('parse: arithmetic precedence and associativity', () => {
  const mul = firstStmt('let a = 1 + 2 * 3').value;
  assert.equal(mul.op, '+');
  assert.equal(mul.right.op, '*');

  const grouped = firstStmt('let a = (1 + 2) * 3').value;
  assert.equal(grouped.op, '*');
  assert.equal(grouped.left.op, '+');

  const pow = firstStmt('fn f(x) = 2^3^2').body.expr;
  assert.equal(pow.op, '^');
  assert.equal(pow.left.value, 2);
  assert.equal(pow.right.op, '^');
  assert.equal(pow.right.right.value, 2);

  const negPow = firstStmt('fn f(x) = -x^2').body.expr;
  assert.equal(negPow.type, 'Unary');
  assert.equal(negPow.op, '-');
  assert.equal(negPow.operand.op, '^');

  const negBase = firstStmt('fn f(x) = (-x)^2').body.expr;
  assert.equal(negBase.op, '^');
  assert.equal(negBase.left.type, 'Unary');

  const sub = firstStmt('let a = 1 - 2 - 3').value;
  assert.equal(sub.op, '-');
  assert.equal(sub.left.op, '-');

  const mod = firstStmt('let a = 7 % 3').value;
  assert.equal(mod.op, '%');
});

test('parse: range binds looser than + and *', () => {
  const r = firstStmt('let a = 0..2*3').value;
  assert.equal(r.type, 'Range');
  assert.equal(r.start.value, 0);
  assert.equal(r.end.op, '*');
  assert.equal(r.step, null);

  const stepped = firstStmt('let a = 1..2+1..0.25').value;
  assert.equal(stepped.type, 'Range');
  assert.equal(stepped.end.op, '+');
  assert.equal(stepped.step.value, 0.25);
});

test('parse: single bracket range is a Range, comma list is a ListLiteral', () => {
  assert.equal(firstStmt('let a = [1..5]').value.type, 'Range');
  const list = firstStmt('let a = [1, 2, 3]').value;
  assert.equal(list.type, 'ListLiteral');
  assert.equal(list.elements.length, 3);
  const mixed = firstStmt('let a = [1..2, 3]').value;
  assert.equal(mixed.type, 'ListLiteral');
  assert.equal(mixed.elements[0].type, 'Range');
});

test('parse: list comprehension with multiple clauses', () => {
  const comp = firstStmt('let a = [x * y for x in 1..5, y in [1, 2]]').value;
  assert.equal(comp.type, 'ListComp');
  assert.equal(comp.body.op, '*');
  assert.deepEqual(comp.clauses.map((c) => c.name), ['x', 'y']);
  assert.equal(comp.clauses[0].iterable.type, 'Range');
  assert.equal(comp.clauses[1].iterable.type, 'ListLiteral');
});

test('parse: points, calls, indexing, and members', () => {
  const point = firstStmt('let p = (1, 2)').value;
  assert.equal(point.type, 'Point');
  assert.equal(point.coords.length, 2);

  const grouped = firstStmt('let a = (1 + 2)').value;
  assert.equal(grouped.op, '+');

  const call = firstStmt('let a = clamp(x + 1, 0, 1)').value;
  assert.equal(call.type, 'Call');
  assert.equal(call.callee.name, 'clamp');
  assert.equal(call.args.length, 3);

  const indexed = firstStmt('let a = xs[2].x').value;
  assert.equal(indexed.type, 'Member');
  assert.equal(indexed.property, 'x');
  assert.equal(indexed.object.type, 'Index');

  const slice = firstStmt('let a = xs[1..3]').value;
  assert.equal(slice.type, 'Index');
  assert.equal(slice.index.type, 'Range');
});

test('parse: matrix indexing, vector calls, and element assignments', () => {
  const nested = firstStmt('let A = [[1, 2], [3, 4]]').value;
  assert.equal(nested.type, 'ListLiteral');
  assert.equal(nested.elements.length, 2);
  assert.equal(nested.elements[0].type, 'ListLiteral');

  const indexed = firstStmt('let v = A[1, 2]').value;
  assert.equal(indexed.type, 'Index');
  assert.equal(indexed.index2.type, 'Number');

  const assignment = firstStmt('A[1, 2] = 5');
  assert.equal(assignment.type, 'IndexAssignStmt');
  assert.equal(assignment.name, 'A');
  assert.equal(assignment.index.value, 1);
  assert.equal(assignment.index2.value, 2);
  assert.equal(assignment.value.value, 5);

  const tick = firstStmt('tick auto {\n  v[2] = 7\n}');
  assert.equal(tick.body[0].type, 'IndexAssignStmt');
  assert.equal(tick.body[0].index2, null);
});

test('parse: chained comparisons', () => {
  const chain = firstStmt('let a = 0 <= x < 1').value;
  assert.equal(chain.type, 'CompareChain');
  assert.deepEqual(chain.ops, ['<=', '<']);
  assert.equal(chain.operands.length, 3);

  const eq = firstStmt('let a = x == y').value;
  assert.equal(eq.type, 'Compare');
  assert.equal(eq.op, '==');

  const neq = firstStmt('let a = x != y').value;
  assert.equal(neq.op, '!=');
});

test('parse: chained equality and mixed directions are rejected', () => {
  assert.match(parseError('let a = 1 == 1 == 1').message, /Equality cannot be chained/);
  assert.match(parseError('let a = 0 <= 1 >= 2').message, /same direction/);
  const descending = firstStmt('let a = 2 > 1 > 0').value;
  assert.equal(descending.type, 'CompareChain');
  assert.deepEqual(descending.ops, ['>', '>']);
});

test('parse: if/then/else nests in the else branch', () => {
  const ifExpr = firstStmt('fn f(n) = if n < 0 then -1 else if n == 0 then 0 else 1').body.expr;
  assert.equal(ifExpr.type, 'If');
  assert.equal(ifExpr.cond.op, '<');
  assert.equal(ifExpr.then.type, 'Unary');
  assert.equal(ifExpr.then.operand.value, 1);
  assert.equal(ifExpr.else.type, 'If');
  assert.equal(ifExpr.else.cond.op, '==');
});

test('parse: logical operators and not', () => {
  const expr = firstStmt('let a = not (x > 0) or y < 1 and z == 2').value;
  assert.equal(expr.type, 'Logical');
  assert.equal(expr.op, 'or');
  assert.equal(expr.left.type, 'Unary');
  assert.equal(expr.left.op, 'not');
  assert.equal(expr.right.op, 'and');
});

test('parse: single-expression and block functions', () => {
  const simple = firstStmt('fn square(x) = x^2');
  assert.equal(simple.type, 'FnStmt');
  assert.deepEqual(simple.params.map((p) => p.name), ['x']);
  assert.equal(simple.body.kind, 'expr');

  const block = firstStmt('fn f(x, y) { let a = x + y; let b = a * 2; return b }');
  assert.equal(block.body.kind, 'block');
  assert.deepEqual(block.params.map((p) => p.name), ['x', 'y']);
  assert.deepEqual(block.body.bindings.map((b) => b.name), ['a', 'b']);
  assert.equal(block.body.result.name, 'b');
});

test('parse: plot forms', () => {
  const eq = firstStmt('plot y = x^2');
  assert.equal(eq.type, 'PlotStmt');
  assert.equal(eq.primary.type, 'Equation');
  assert.equal(eq.primary.right.op, '^');
  assert.equal(eq.where, null);
  assert.equal(eq.fors.length, 0);

  const equality = firstStmt('plot y == x^2');
  assert.equal(equality.primary.type, 'Compare');
  assert.equal(equality.primary.op, '==');

  const inequality = firstStmt('plot x^2 + y^2 <= 25');
  assert.equal(inequality.primary.type, 'Compare');
  assert.equal(inequality.primary.op, '<=');

  const restricted = firstStmt('plot y = sin(x) where 0 <= x <= 2*pi');
  assert.equal(restricted.primary.type, 'Equation');
  assert.equal(restricted.where.type, 'CompareChain');

  const param = firstStmt('plot (cos(t), sin(t)) for t in 0..2*pi');
  assert.equal(param.primary.type, 'Point');
  assert.equal(param.fors.length, 1);
  assert.equal(param.fors[0].name, 't');
  assert.equal(param.fors[0].iterable.type, 'Range');

  const grid = firstStmt('plot (x, y) for x in 1..3..1, y in 1..3..1');
  assert.deepEqual(grid.fors.map((f) => f.name), ['x', 'y']);
  assert.equal(grid.fors[0].iterable.step.value, 1);

  assert.deepEqual(eq.style, []);
  const styled = firstStmt('plot y = sin(x) with color = accent, fill = 0.2, lineStyle = dashed');
  assert.deepEqual(styled.style.map((s) => s.key), ['color', 'fill', 'lineStyle']);
  assert.equal(styled.style[0].value.name, 'accent');
  assert.equal(styled.style[1].value.value, 0.2);
  assert.equal(styled.style[2].value.name, 'dashed');

  const compact = firstStmt('plot y = x with outline 0.8, width = 3');
  assert.equal(compact.style[0].key, 'outline');
  assert.equal(compact.style[0].value.value, 0.8);
  assert.equal(compact.style[1].value.value, 3);

  const visible = firstStmt('plot (3, 4) with visible = false, draggable = show');
  assert.deepEqual(visible.style.map((s) => s.key), ['visible', 'draggable']);
  assert.equal(visible.style[0].value.value, false);
  assert.equal(visible.style[1].value.name, 'show');

  const clickable = firstStmt('plot (3, 4) with clickable = true, action = bump');
  assert.deepEqual(clickable.style.map((s) => s.key), ['clickable', 'action']);
  assert.equal(clickable.style[0].value.value, true);
  assert.equal(clickable.style[1].value.name, 'bump');
});

test('parse: bare assignment is marked separately from let', () => {
  const stmts = parse('let a = 1; a = 2').statements;
  assert.equal(stmts[0].bare, false);
  assert.equal(stmts[1].bare, true);
  assert.equal(stmts[1].name, 'a');
});

test('parse: compound assignment shorthands', () => {
  const ops = { '+=': '+', '-=': '-', '*=': '*', '/=': '/' };
  for (const [token, op] of Object.entries(ops)) {
    const top = parse(`let a = 1\na ${token} 2`).statements[1];
    assert.equal(top.type, 'LetStmt');
    assert.equal(top.bare, true);
    assert.equal(top.value.type, 'Binary');
    assert.equal(top.value.op, op);
    assert.equal(top.value.left.type, 'Identifier');
    assert.equal(top.value.left.name, 'a');
  }
  const tick = firstStmt('tick auto { a += 1; b -= 2; c *= 3; d /= 4 }');
  assert.deepEqual(tick.body.map((item) => item.value.op), ['+', '-', '*', '/']);
  const action = firstStmt('action press { a += 1 }');
  assert.equal(action.body[0].value.op, '+');
  const block = firstStmt('update reset { a -= 1; A[1, 2] *= 2 }');
  assert.equal(block.body[0].value.op, '-');
  assert.equal(block.body[1].value.type, 'Binary');
  assert.equal(block.body[1].value.left.type, 'Index');
  assert.equal(block.body[1].value.left.target.name, 'A');
});

test('parse: multiline plot clauses and explicit semicolon endings', () => {
  const stmts = parse(
    'let c = rgb(1, 2, 3)\nplot y = x\n  with color = c,\n    fill = 0.2\nplot y = sin(x)\n  where x > 0\n  with outline = 0.5',
  ).statements;
  assert.equal(stmts.length, 3);
  assert.equal(stmts[1].type, 'PlotStmt');
  assert.deepEqual(stmts[1].style.map((item) => item.key), ['color', 'fill']);
  assert.equal(stmts[2].where.type, 'Compare');
  assert.equal(stmts[2].style[0].key, 'outline');

  const ended = parse('plot y = x;\nplot y = x^2').statements;
  assert.equal(ended.length, 2);
  assert.equal(ended[0].type, 'PlotStmt');
  assert.equal(ended[1].type, 'PlotStmt');
});

test('parse: bad plot style clauses are rejected', () => {
  assert.match(parseError('plot y = x with nope = 1').message, /Unknown plot style/);
  assert.match(parseError('plot y = x with fill = 0.2,').message, /Expected another style option/);
  assert.match(parseError('plot y = x with color').message, /end of file|Expected/);
});

test('parse: multiline expressions and calls', () => {
  const src = `let a = 1 +
  2 * 3
let b = clamp(
  1,
  2,
  3
)
let c = if a > 0
  then 1
  else 2`;
  const stmts = parse(src).statements;
  assert.equal(stmts.length, 3);
  assert.equal(stmts[0].value.op, '+');
  assert.equal(stmts[1].value.args.length, 3);
  assert.equal(stmts[2].value.type, 'If');
});

test('parse: tick loops with names, options, updates, and local lets', () => {
  const stmt = firstStmt(
    'tick orbit auto every 50 ms delay 2 s { angle = angle + dt; let step = 1; pulse = pulse + step }',
  );
  assert.equal(stmt.type, 'TickStmt');
  assert.equal(stmt.name, 'orbit');
  assert.equal(stmt.auto, true);
  assert.equal(stmt.every.ms, 50);
  assert.equal(stmt.delay.ms, 2000);
  assert.deepEqual(stmt.body.map((b) => b.type), ['UpdateStmt', 'LetStmt', 'UpdateStmt']);
  assert.equal(stmt.body[0].name, 'angle');
  assert.equal(stmt.body[1].name, 'step');
  assert.equal(stmt.body[2].name, 'pulse');

  const simple = firstStmt('tick { a = 1 }');
  assert.equal(simple.name, null);
  assert.equal(simple.auto, false);
  assert.equal(simple.every, null);
  assert.equal(simple.delay, null);

  const unnamedOptions = firstStmt('tick every 100 auto { a = 1 }');
  assert.equal(unnamedOptions.name, null);
  assert.equal(unnamedOptions.every.ms, 100);
  assert.equal(unnamedOptions.auto, true);

  const bareMs = firstStmt('tick delay 250 { a = 1 }');
  assert.equal(bareMs.delay.ms, 250);
});

test('parse: tick loop syntax errors', () => {
  const cases = [
    ['tick auto { a = 1', /Unclosed tick loop/],
    ['tick every { a = 1 }', /Expected a time after 'every'/],
    ['tick delay { a = 1 }', /Expected a time after 'delay'/],
    ['tick every 100 ms every 200 ms { a = 1 }', /'every' is already set/],
    ['tick delay 100 delay 200 { a = 1 }', /'delay' is already set/],
    ['tick auto auto { a = 1 }', /'auto' is already set/],
    ['tick { a == 1 }', /'==' compares values/],
    ['tick { return 1 }', /'return' can only be used inside a function block/],
    ['tick { fn f(x) = x }', /Inside a tick loop/],
  ];
  for (const [source, pattern] of cases) {
    const err = parseError(source);
    assert.match(err.message, pattern, source);
    assert.ok(err.line >= 1 && err.col >= 1, source);
  }
});

test('parse: action blocks with updates, locals, and logs', () => {
  const stmt = firstStmt('action bump {\n  let step = 1\n  a = a + step\n  log a\n}');
  assert.equal(stmt.type, 'ActionStmt');
  assert.equal(stmt.name, 'bump');
  assert.deepEqual(stmt.body.map((b) => b.type), ['LetStmt', 'UpdateStmt', 'LogStmt']);
  assert.equal(stmt.body[0].name, 'step');
  assert.equal(stmt.body[1].name, 'a');
  assert.equal(stmt.body[1].value.op, '+');
});

test('parse: action syntax errors', () => {
  const cases = [
    ['action { a = 1 }', /Expected an action name after 'action'/],
    ['action bump', /Expected '\{' after action name 'bump'/],
    ['action bump { a = 1', /Unclosed action/],
    ['action bump { a == 1 }', /'==' compares values/],
    ['action bump { return 1 }', /'return' can only be used inside a function block/],
    ['action bump { fn f(x) = x }', /Inside an action/],
  ];
  for (const [source, pattern] of cases) {
    const err = parseError(source);
    assert.match(err.message, pattern, source);
    assert.ok(err.line >= 1 && err.col >= 1, source);
  }
});

test('parse: update blocks and update block calls', () => {
  const block = firstStmt('update reset {\n  a = 0\n  A[1, 2] = 5\n}');
  assert.equal(block.type, 'UpdateBlockStmt');
  assert.equal(block.name, 'reset');
  assert.deepEqual(block.body.map((b) => b.type), ['UpdateStmt', 'IndexAssignStmt']);
  assert.equal(block.body[0].name, 'a');

  const tick = firstStmt(
    'tick auto {\n  reset()\n  if pressed > 0 and elapsed >= 1000 then release()\n}',
  );
  assert.equal(tick.type, 'TickStmt');
  assert.deepEqual(tick.body.map((b) => b.type), ['CallStmt', 'CallStmt']);
  assert.equal(tick.body[0].name, 'reset');
  assert.equal(tick.body[0].guard, null);
  assert.equal(tick.body[1].name, 'release');
  assert.equal(tick.body[1].guard.type, 'Logical');

  const action = firstStmt('action press {\n  reset()\n  if ready then release()\n}');
  assert.equal(action.type, 'ActionStmt');
  assert.deepEqual(action.body.map((b) => b.type), ['CallStmt', 'CallStmt']);
  assert.equal(action.body[1].guard.name, 'ready');

  const direct = firstStmt('reset()');
  assert.equal(direct.type, 'CallStmt');
  assert.equal(direct.name, 'reset');
  assert.equal(direct.guard, null);
});

test('parse: update block syntax errors', () => {
  const cases = [
    ['update { a = 1 }', /Expected an update block name after 'update'/],
    ['update reset', /Expected '\{' after update block name 'reset'/],
    ['update reset { a = 1', /Unclosed update block/],
    ['update reset { a == 1 }', /'==' compares values/],
    ['update reset { return 1 }', /'return' can only be used inside a function block/],
    ['update reset { let b = 1; a = b }', /local 'let' values are not supported/],
    ['update reset { a = 1; reset() }', /cannot call other update blocks/],
    ['tick auto { reset(1) }', /do not take arguments/],
    ['tick auto { if a > 0 reset() }', /Expected 'then'/],
    ['tick auto { if a > 0 then a = 1 }', /After 'then' in a conditional update/],
    ['action press { reset(1) }', /do not take arguments/],
  ];
  for (const [source, pattern] of cases) {
    const err = parseError(source);
    assert.match(err.message, pattern, source);
    assert.ok(err.line >= 1 && err.col >= 1, source);
  }
});

test('parse: shape blocks take parameters and multiple plots', () => {
  const shape = firstStmt(
    'shape ring(cx, cy, r) {\n  plot (cx + r * cos(t), cy + r * sin(t)) for t in 0..2*pi\n  plot (cx, cy) with color = red\n}',
  );
  assert.equal(shape.type, 'ShapeStmt');
  assert.equal(shape.name, 'ring');
  assert.deepEqual(shape.params.map((p) => p.name), ['cx', 'cy', 'r']);
  assert.equal(shape.body.length, 2);
  assert.equal(shape.body[0].type, 'PlotStmt');
  assert.equal(shape.body[1].type, 'PlotStmt');
  assert.equal(shape.body[1].style[0].key, 'color');

  const calls = parse('shape mark(x, y) { plot (x, y) }\nmark(1, 2)').statements;
  assert.equal(calls[1].type, 'CallStmt');
  assert.equal(calls[1].name, 'mark');
  assert.equal(calls[1].args.length, 2);
  assert.equal(calls[1].args[0].value, 1);
  assert.equal(calls[1].guard, null);

  const empty = firstStmt('shape empty() { }');
  assert.equal(empty.type, 'ShapeStmt');
  assert.equal(empty.params.length, 0);
  assert.equal(empty.body.length, 0);
});

test('parse: shape blocks can call other shapes and mix calls with plots', () => {
  const shape = firstStmt(
    'shape pair(cx, cy) {\n  mark(cx, cy)\n  plot (cx, cy)\n  mark(cx + 1, cy); mark()\n}',
  );
  assert.equal(shape.type, 'ShapeStmt');
  assert.equal(shape.body.length, 4);
  assert.deepEqual(shape.body.map((stmt) => stmt.type), ['CallStmt', 'PlotStmt', 'CallStmt', 'CallStmt']);
  assert.equal(shape.body[0].name, 'mark');
  assert.equal(shape.body[0].args.length, 2);
  assert.equal(shape.body[0].guard, null);
  assert.equal(shape.body[2].args.length, 2);
  assert.equal(shape.body[3].name, 'mark');
  assert.equal(shape.body[3].args.length, 0);
});

test('parse: shape syntax errors', () => {
  const cases = [
    ['shape { plot y = x }', /Expected a shape name after 'shape'/],
    ['shape ring(x', /Expected '\)' after the shape parameter list/],
    ['shape ring(x,) { plot y = x }', /Trailing comma in shape parameter list/],
    ['shape ring(x) { let a = 1 }', /Inside a shape block, use plot statements/],
    ['shape ring(x) { plot y = x', /Unclosed block for shape 'ring'/],
    ['shape ring(x) { plot y = x 2 }', /Expected a newline, ';', or '}' after the plot/],
  ];
  for (const [source, pattern] of cases) {
    const err = parseError(source);
    assert.match(err.message, pattern, source);
    assert.ok(err.line >= 1 && err.col >= 1, source);
  }
});

test('parse: syntax errors carry helpful messages and locations', () => {
  const cases = [
    ['return 5', /'return' can only be used inside a function block/],
    ['let a = "hi"', /Strings are not part of Desmoscript/],
    ['let a = []', /Empty lists are not supported/],
    ['let a = ()', /Empty parentheses/],
    ['let a = 1 @ 2', /Unexpected character '@'/],
    ['let a = 1 & 2', /Unexpected '&'/],
    ['/* never closed', /Unterminated block comment/],
    ['let a = sin(1,)', /Expected an argument after ','/],
    ['let a = [1, 2,]', /Expected a list element after ','/],
    ['fn f(x) = if x > 0 then 1', /Every 'if' needs an 'else' value/],
    ['fn f(x) { let a = x }', /needs a 'return' statement/],
    ['fn f(x) { return x; return x }', /Only one return statement/],
    ['fn f(x) { return x; let a = 1 }', /Nothing can follow 'return'/],
    ['fn f(x) {\n let a = x\n return a', /Unclosed block for function 'f'/],
    ['plot y = x where x > 0 for t in 0..1', /cannot use both 'where' and 'for'/],
    ['a == 1', /use 'let name = value'/],
    ['let a = 1 2', /Expected a newline or ';'/],
  ];
  for (const [source, pattern] of cases) {
    const err = parseError(source);
    assert.ok(err.code === 'E_PARSE' || err.code === 'E_LEX', `${source}: ${err.code}`);
    assert.match(err.message, pattern, source);
    assert.ok(err.line >= 1 && err.col >= 1, source);
  }
});

test('parse: lexical errors use E_LEX', () => {
  assert.equal(parseError('let a = "hi"').code, 'E_LEX');
  assert.equal(parseError('let a = 1 @ 2').code, 'E_LEX');
  assert.equal(parseError('/* never closed').code, 'E_LEX');
});

test('parse: grid blocks and grid updates in tick loops', () => {
  const grid = firstStmt('grid { xMin = -5; xMax = 5; x = -1..1; zoom = 2; arrows = both; showGrid = false }');
  assert.equal(grid.type, 'GridStmt');
  assert.deepEqual(grid.options.map((option) => option.key), ['xMin', 'xMax', 'x', 'zoom', 'arrows', 'showGrid']);
  const range = grid.options.find((option) => option.key === 'x');
  assert.equal(range.value.type, 'Range');

  const tick = parse('grid { x = -1..1 }\ntick auto { grid.zoom = grid.zoom + 1 }').statements[1];
  assert.equal(tick.type, 'TickStmt');
  assert.equal(tick.body[0].type, 'GridUpdateStmt');
  assert.equal(tick.body[0].property, 'zoom');
  assert.equal(tick.body[0].value.type, 'Binary');
});

test('parse: log debug statements at the top level and inside tick loops', () => {
  const stmts = parse('let a = 2\nlog a, a + 1\nlet b = log(100)').statements;
  assert.equal(stmts[1].type, 'LogStmt');
  assert.equal(stmts[1].values.length, 2);
  assert.equal(stmts[1].values[0].name, 'a');
  assert.equal(stmts[1].values[1].op, '+');
  assert.equal(stmts[2].value.type, 'Call');
  assert.equal(stmts[2].value.callee.name, 'log');

  const tick = firstStmt('tick auto { a = a + 1; log a, a + 1 }');
  assert.equal(tick.body[1].type, 'LogStmt');
  assert.equal(tick.body[1].values.length, 2);
});

test('parse: log statements reject missing values and function blocks', () => {
  assert.match(parseError('log').message, /needs at least one value/);
  assert.match(parseError('log a,').message, /Expected a value after ','/);
  assert.match(
    parseError('fn f(x) {\n  let a = x\n  log a\n  return a\n}').message,
    /can only be used at the top level or inside a tick loop/,
  );
});

test('parse: grid syntax errors', () => {
  const cases = [
    ['grid { xMin -5 }', /Expected '=' after grid option/],
    ['grid xMin = -5', /Expected '\{' after 'grid'/],
    ['grid { xMin = -5', /Unclosed grid block/],
  ];
  for (const [source, pattern] of cases) {
    const err = parseError(source);
    assert.match(err.message, pattern, source);
    assert.ok(err.line >= 1 && err.col >= 1, source);
  }
});
