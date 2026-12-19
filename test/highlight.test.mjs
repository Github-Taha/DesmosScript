import test from 'node:test';
import assert from 'node:assert/strict';
import { highlightSource, extractDocstrings, escapeHtml } from '../web/highlight.js';

function spanTexts(html, cls) {
  const re = new RegExp(`<span class="${cls}"[^>]*>([^<]*)</span>`, 'g');
  return [...html.matchAll(re)].map((match) => match[1]);
}

test('highlight: keywords, variables, builtins, custom functions, and styles use different classes', () => {
  const source = [
    '# Area of a circle',
    'fn area(r) = pi * r^2',
    'let radius = 2',
    'let size = area(radius) + sin(0)',
    'plot y = size * x',
    '  with fill = 0.2, outline = 0.8',
  ].join('\n');
  const html = highlightSource(source);
  assert.deepEqual(spanTexts(html, 'tok-k'), ['fn', 'let', 'let', 'plot', 'with']);
  assert.ok(spanTexts(html, 'tok-v').includes('r'));
  assert.ok(spanTexts(html, 'tok-v').includes('radius'));
  assert.ok(spanTexts(html, 'tok-v').includes('size'));
  assert.ok(spanTexts(html, 'tok-fn').includes('area'));
  assert.ok(spanTexts(html, 'tok-f').includes('sin'));
  assert.ok(!spanTexts(html, 'tok-f').includes('area'));
  assert.deepEqual(spanTexts(html, 'tok-style'), ['fill', 'outline']);
  assert.deepEqual(spanTexts(html, 'tok-b'), ['pi']);
  assert.deepEqual(spanTexts(html, 'tok-c'), ['# Area of a circle']);
});

test('highlight: unknown variables get the unknown class and known names do not', () => {
  const html = highlightSource('let a = 1\nlet b = a + missing');
  assert.deepEqual(spanTexts(html, 'tok-unknown'), ['missing']);
  assert.ok(!spanTexts(html, 'tok-unknown').includes('a'));
  assert.ok(!spanTexts(html, 'tok-unknown').includes('b'));

  const loops = highlightSource('let xs = [n^2 for n in 1..5]\nplot (k, sum(j, j, 1, k)) for k in 1..3');
  assert.deepEqual(spanTexts(loops, 'tok-unknown'), []);
});

test('highlight: docstrings from comments and builtins appear as title attributes', () => {
  const source = '# Area of a circle.\nfn circleArea(r) = pi * r^2\nlet a = circleArea(2) + sin(1)';
  const html = highlightSource(source);
  assert.match(html, /class="tok-fn" title="circleArea\(r\) - Area of a circle\.">circleArea</);
  assert.match(html, /class="tok-f" title="sin\(x\) - Sine of an angle in radians\.">sin</);
  const docs = extractDocstrings(source);
  assert.equal(docs.get('circleArea').summary, 'Area of a circle.');
  assert.deepEqual(docs.get('circleArea').params, ['r']);
  assert.equal(docs.get('circleArea').signature, 'circleArea(r)');

  const multi = extractDocstrings('// First line.\n// Second line.\nfn f(x, y) = x + y');
  assert.equal(multi.get('f').summary, 'First line. Second line.');
  assert.equal(multi.get('f').signature, 'f(x, y)');
  assert.equal(extractDocstrings('fn g(x) = x\n# Not attached\n\nfn h(x) = x').get('h').summary, '');
  assert.equal(extractDocstrings('fn g(x) = x\n# Not attached\n\nfn h(x) = x').get('g').summary, '');
});

test('highlight: shape declarations, calls, parameters, and docstrings', () => {
  const source = [
    '# A ring with a center point.',
    'shape ring(cx, cy, r) {',
    '  plot (cx + r * cos(t), cy + r * sin(t)) for t in 0..2*pi',
    '  plot (cx, cy)',
    '}',
    'ring(0, 0, 1)',
  ].join('\n');
  const html = highlightSource(source);
  assert.ok(spanTexts(html, 'tok-k').includes('shape'));
  assert.ok(spanTexts(html, 'tok-fn').includes('ring'));
  assert.ok(spanTexts(html, 'tok-v').includes('cx'));
  assert.ok(spanTexts(html, 'tok-v').includes('r'));
  assert.match(html, /class="tok-fn" title="ring\(cx, cy, r\) - A ring with a center point\.">ring</);
  const docs = extractDocstrings(source);
  const ring = docs.get('ring');
  assert.equal(ring.kind, 'shape');
  assert.deepEqual(ring.params, ['cx', 'cy', 'r']);
  assert.equal(ring.signature, 'ring(cx, cy, r)');
  assert.equal(ring.summary, 'A ring with a center point.');
});

test('highlight: escapes markup and never throws on incomplete code', () => {
  assert.equal(escapeHtml('<&">'), '&lt;&amp;&quot;&gt;');
  for (const source of ['', 'let', 'fn f(', 'plot y = x with', '{', '"unclosed', '* comment']) {
    assert.doesNotThrow(() => highlightSource(source), source);
  }
});
