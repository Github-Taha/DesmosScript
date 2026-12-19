import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { compile, BUILTINS } from '../src/index.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const EXAMPLES = join(ROOT, 'examples');
const manifest = JSON.parse(readFileSync(join(EXAMPLES, 'manifest.json'), 'utf8'));
const R = String.raw;

function assertBalanced(latex, label) {
  assert.equal((latex.match(/\\left/g) || []).length, (latex.match(/\\right/g) || []).length, `${label}: \\left/\\right`);
  const braces = latex.replace(/\\\{|\\\}/g, '');
  assert.equal((braces.match(/\{/g) || []).length, (braces.match(/\}/g) || []).length, `${label}: braces`);
}

test('manifest lists every example file and each entry is complete', () => {
  assert.ok(Array.isArray(manifest.examples) && manifest.examples.length >= 7);
  const onDisk = readdirSync(EXAMPLES).filter((f) => f.endsWith('.desmo')).sort();
  const listed = manifest.examples.map((e) => e.file).sort();
  assert.deepEqual(listed, onDisk);
  const ids = new Set();
  for (const ex of manifest.examples) {
    for (const field of ['id', 'file', 'title', 'blurb']) {
      assert.equal(typeof ex[field], 'string', `${ex.id}.${field}`);
      assert.ok(ex[field].trim().length > 0, `${ex.id}.${field} is empty`);
    }
    assert.ok(!ids.has(ex.id), `duplicate example id ${ex.id}`);
    ids.add(ex.id);
    assert.ok(ex.file.endsWith('.desmo'), ex.file);
  }
});

test('every example compiles without errors', () => {
  for (const ex of manifest.examples) {
    const source = readFileSync(join(EXAMPLES, ex.file), 'utf8');
    const result = compile(source);
    assert.equal(result.ok, true, `${ex.file}: ${result.error}`);
    assert.ok(result.lines.length > 0, `${ex.file} produced no lines`);
    assert.equal(result.text, result.lines.map((l) => l.latex).join('\n'));
    for (const line of result.lines) {
      assert.ok(line.latex.length > 0);
      assert.ok(['let', 'fn', 'helper', 'plot', 'ticker'].includes(line.kind));
      assert.ok(Number.isInteger(line.sourceLine) && line.sourceLine >= 1, ex.file);
      assert.equal(typeof line.note, 'string');
    }
  }
});

test('generated LaTeX is canonical and structurally sound', () => {
  const allowedOperators = new Set(['for', 'and', 'or', 'dt', 'rgb', 'hsv']);
  const allowedBuiltinOps = new Set();
  for (const [name, def] of Object.entries(BUILTINS)) {
    for (const m of def.emit(new Array(Math.max(def.minArgs, 1)).fill('x')).matchAll(/\\operatorname\{([A-Za-z]+)\}/g)) {
      allowedBuiltinOps.add(m[1]);
    }
  }

  for (const ex of manifest.examples) {
    const source = readFileSync(join(EXAMPLES, ex.file), 'utf8');
    const result = compile(source);
    assert.equal(result.ok, true, ex.file);

    const assigned = new Map();
    for (const [i, line] of result.lines.entries()) {
      const label = `${ex.file} line ${i + 1} (${line.kind})`;
      const latex = line.latex;
      assertBalanced(latex, label);

      // Operators and functions must be emitted as \operatorname{...}, never bare words.
      const stripped = latex
        .replace(/\\operatorname\{[A-Za-z]+\}/g, '')
        .replace(/\\[A-Za-z]+/g, '');
      assert.doesNotMatch(stripped, /\b(for|and|or|min|max|total|prod|clamp|mod)\b/, label);
      assert.doesNotMatch(latex, /\\ne\b/, `${label}: \\ne is not a valid Desmos condition`);
      assert.doesNotMatch(latex, /\\operatorname\{not\}/, `${label}: \\operatorname{not} is not valid in Desmos`);

      for (const m of latex.matchAll(/\\operatorname\{([A-Za-z]+)\}/g)) {
        const op = m[1];
        assert.ok(
          allowedOperators.has(op) || allowedBuiltinOps.has(op),
          `${label}: unexpected \\operatorname{${op}}`,
        );
      }

      if (line.kind === 'ticker') {
        assert.equal(line.latex, result.ticker?.handlerLatex, `${label}: ticker handler`);
        continue;
      }

      if (line.kind !== 'plot') {
        const lhs = /^([A-Za-z](?:_\{[A-Za-z0-9]+\})?)(?:=|\\left\()/.exec(latex);
        assert.ok(lhs, `${label}: unexpected assignment target in ${latex}`);
        const name = lhs[1];
        assert.ok(!assigned.has(name), `${label}: Desmos name ${name} assigned twice (first on ${assigned.get(name)})`);
        assigned.set(name, `${ex.file}:${i + 1}`);
      }
    }
  }
});

test('examples cover the main language features', () => {
  const expectedSnippets = {
    'hello-parabola.desmo': [R`a=1`, R`p_{parabola}\left(x\right)=a\cdot \left(x-h\right)^{2}+k`, R`\left(h,k\right)`],
    'unit-circle.desmo': [R`c_{circlePoint}\left(t\right)=\left(r_{radius}\cdot \cos\left(s_{speed}\cdot t\right),r_{radius}\cdot \sin\left(s_{speed}\cdot t\right)\right)`, R`\operatorname{for}0\le t\le \left(2\cdot \pi\right)`],
    'lists.desmo': [R`\operatorname{total}\left(s_{squares}\right)`, R`\sum_{n=1}^{10}\left(n^{2}\right)`, R`s_{squares}\left[s_{squares}>50\right]`],
    'wave.desmo': [R`y=w_{wave}\left(x\right)\left\{0\le x\le 4\cdot \pi\right\}`, R`e^{\left(-d_{damping}\right)\cdot x}`],
    'piecewise.desmo': [R`h_{smoothstepT}\left(x\right)=c_{clampTo}\left(x,0,1\right)`, R`\left\{x<0: 0, \left\{x<1: x, 1\right\}\right\}`],
    'bouncing.desmo': [R`h_{bounceU}\left(x\right)=\frac{\operatorname{mod}\left(x,w_{width}\right)}{w_{width}}`, R`0\le x\le w_{width}\cdot b_{bounces}`],
    'heart.desmo': [R`x^{2}+\left(y-\left|x\right|^{\frac{2}{3}}\right)^{2}\le 1`, R`\frac{13\cdot \cos\left(t\right)-5\cdot \cos\left(2\cdot t\right)-2\cdot \cos\left(3\cdot t\right)-\cos\left(4\cdot t\right)}{16}`],
    'ticker.desmo': [R`a_{angle}=0`, R`p_{pulse}=0`, R`s_{slowDelayClock}=0`, R`\left(2\cdot \cos\left(a_{angle}\right),2\cdot \sin\left(a_{angle}\right)\right)`],
    'styled.desmo': [R`x^{2}+y^{2}\le 4`, R`y=1.2\cdot \sin\left(3\cdot x\right)`, R`\operatorname{for}n=\left[0...6\right]`],
    'matrices.desmo': [
      R`A=\begin{bmatrix}2&1\\1&3\end{bmatrix}`,
      R`v=\begin{bmatrix}2\\3\end{bmatrix}`,
      R`A_{2}=\begin{bmatrix}A\left[1;1\right]&0.5\\A\left[2;1\right]&A\left[2;2\right]\end{bmatrix}`,
      R`w=A_{2}\cdot v`,
    ],
  };
  assert.deepEqual(Object.keys(expectedSnippets).sort(), manifest.examples.map((e) => e.file).sort());
  for (const [file, snippets] of Object.entries(expectedSnippets)) {
    const result = compile(readFileSync(join(EXAMPLES, file), 'utf8'));
    assert.equal(result.ok, true, file);
    for (const snippet of snippets) {
      assert.ok(result.text.includes(snippet), `${file} should contain ${snippet}`);
    }
  }
});

test('every example line is a complete Desmos expression (no source comments leak through)', () => {
  for (const ex of manifest.examples) {
    const source = readFileSync(join(EXAMPLES, ex.file), 'utf8');
    const result = compile(source);
    assert.equal(result.ok, true, ex.file);
    for (const line of result.lines) {
      assert.ok(!line.latex.includes('#'), `${ex.file}: comment leaked into output`);
      assert.ok(!line.latex.includes('//'), `${ex.file}: comment leaked into output`);
      assert.ok(!line.latex.includes('\n'), `${ex.file}: expression spans multiple lines`);
      assert.ok(!/[\u0000-\u0008\u000b-\u001f]/.test(line.latex), `${ex.file}: control character in output`);
    }
  }
});
