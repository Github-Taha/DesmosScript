import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  compile,
  compileOrThrow,
  VERSION,
  CURRENT_VERSION,
  VERSIONS,
  detectVersionDirective,
  detectProgramNameDirective,
  normalizeVersion,
  getLegacyCompiler,
} from '../src/index.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CLI = join(ROOT, 'src', 'cli.js');

function runCli(args, options = {}) {
  return spawnSync(process.execPath, [CLI, ...args], {
    cwd: ROOT,
    encoding: 'utf8',
    input: options.input,
    env: { ...process.env, NO_COLOR: '1' },
  });
}

test('versions: current version and saved compiler table', () => {
  assert.equal(CURRENT_VERSION, '1.18');
  assert.equal(VERSION, CURRENT_VERSION);
  assert.deepEqual(VERSIONS.map((entry) => entry.version), ['1.0', '1.1', '1.2', '1.3', '1.4', '1.5', '1.6', '1.7', '1.8', '1.9', '1.10', '1.11', '1.12', '1.13', '1.14', '1.15', '1.16', '1.17', '1.18']);
  for (const version of ['1.0', '1.1', '1.2', '1.3', '1.4', '1.5', '1.6', '1.7', '1.8', '1.9', '1.10', '1.11', '1.12', '1.13', '1.14', '1.15', '1.16', '1.17']) {
    assert.equal(typeof getLegacyCompiler(version), 'function', version);
  }
  assert.equal(getLegacyCompiler('1.18'), null);
  assert.equal(getLegacyCompiler('9.9'), null);
});

test('versions: compile result includes version and sourceVersion', () => {
  const plain = compile('let a = 1\nplot y = a * x');
  assert.equal(plain.ok, true);
  assert.equal(plain.version, '1.18');
  assert.equal(plain.sourceVersion, null);

  const pinned = compile('# desmoscript v1.4\nplot y = x');
  assert.equal(pinned.ok, true);
  assert.equal(pinned.version, '1.4');
  assert.equal(pinned.sourceVersion, '1.4');
  assert.equal(compileOrThrow('# desmoscript v1.0\nlet a = 1').version, '1.0');
});

test('versions: version comment forms and detection rules', () => {
  for (const comment of [
    '# desmoscript v1.2',
    '// desmoscript v1.2',
    '# desmoscript version 1.2',
    '# version: 1.2',
    '# Desmoscript v1.2.0',
  ]) {
    const found = detectVersionDirective(`${comment}\nplot y = x`);
    assert.equal(found.explicit, true, comment);
    assert.equal(found.version, '1.2', comment);
    assert.equal(found.line, 1, comment);
  }

  const afterCode = detectVersionDirective('let a = 1\n# desmoscript v1.0');
  assert.equal(afterCode.explicit, false);

  const afterComment = detectVersionDirective('# ordinary comment\n# desmoscript v1.0\nplot y = x');
  assert.equal(afterComment.explicit, true);
  assert.equal(afterComment.version, '1.0');
  assert.equal(afterComment.line, 2);

  assert.equal(normalizeVersion('v1.2'), '1.2');
  assert.equal(normalizeVersion('1.2.9'), '1.2');
  assert.equal(normalizeVersion('latest'), '1.18');
  assert.equal(normalizeVersion('current'), '1.18');
  assert.equal(normalizeVersion('nope'), null);
});

test('versions: program name comments name programs without adding rows', () => {
  const forms = [
    ['# name: Heart Curve', 'Heart Curve'],
    ['// name: Heart Curve', 'Heart Curve'],
    ['# program: Heart Curve', 'Heart Curve'],
    ['# program name: Heart Curve', 'Heart Curve'],
    ['# desmoscript name: Heart Curve', 'Heart Curve'],
    ['# name = "Heart Curve"', 'Heart Curve'],
    ["# name: 'Heart Curve'", 'Heart Curve'],
  ];
  for (const [comment, expected] of forms) {
    const result = compile(`${comment}\nplot y = x`);
    assert.equal(result.ok, true, comment);
    assert.equal(result.name, expected, comment);
    assert.equal(result.lines.length, 1, comment);
  }

  assert.equal(compile('plot y = x').name, null);
  assert.equal(compile('let a = 1\n# name: Too Late\nplot y = x').name, null);
  assert.equal(compile('# name:\nplot y = x').name, null);
  assert.equal(detectProgramNameDirective('# name: Heart Curve').name, 'Heart Curve');
  assert.equal(detectProgramNameDirective('plot y = x').name, null);

  const versionFirst = compile('# desmoscript v1.15\n# name: Named\nplot y = x');
  assert.equal(versionFirst.ok, true, versionFirst.error);
  assert.equal(versionFirst.version, '1.15');
  assert.equal(versionFirst.name, 'Named');

  const nameFirst = compile('# name: Named\n# desmoscript v1.15\nplot y = x');
  assert.equal(nameFirst.ok, true, nameFirst.error);
  assert.equal(nameFirst.version, '1.15');
  assert.equal(nameFirst.name, 'Named');

  const oldVersion = compile('# desmoscript v1.12\n# name: Named\nplot y = x');
  assert.equal(oldVersion.ok, true, oldVersion.error);
  assert.equal(oldVersion.version, '1.12');
  assert.equal(oldVersion.name, 'Named');
  assert.equal(oldVersion.lines.length, 1);

  const snapshot = getLegacyCompiler('1.12')('# name: Named\nplot y = x');
  assert.equal(snapshot.ok, true, snapshot.error);
  assert.equal(snapshot.lines.length, 1);
});

test('versions: saved compilers keep old language behavior', () => {
  const base = compile('# desmoscript v1.0\nlet radius = 2\nplot y = radius * x');
  assert.equal(base.ok, true);
  assert.equal(base.version, '1.0');
  assert.equal(base.sourceVersion, '1.0');
  assert.equal(base.ticker, null);
  assert.ok(base.text.includes('r_{radius}=2'));

  const tickInV10 = compile('# desmoscript v1.0\nlet a = 0\ntick auto { a = a + 1 }');
  assert.equal(tickInV10.ok, false);
  assert.equal(tickInV10.version, '1.0');
  assert.match(tickInV10.error, /Expected/);

  const tickInV11 = compile('# desmoscript v1.1\nlet a = 0\ntick auto { a = a + 1 }');
  assert.equal(tickInV11.ok, true);
  assert.equal(tickInV11.version, '1.1');
  assert.equal(tickInV11.ticker.handlerLatex, String.raw`a\to a+1`);
  assert.equal(tickInV11.lines.some((line) => line.kind === 'ticker'), false);

  const colorInV10 = compile('# desmoscript v1.0\nlet c = rgb(1, 2, 3)');
  assert.equal(colorInV10.ok, false);

  const styleInV11 = compile('# desmoscript v1.1\nlet c = rgb(1, 2, 3)\nplot y = x with color = c');
  assert.equal(styleInV11.ok, false);

  const styleInV12 = compile('# desmoscript v1.2\nlet c = rgb(1, 2, 3)\nplot y = x with color = c');
  assert.equal(styleInV12.ok, true);
  assert.equal(styleInV12.version, '1.2');
  assert.deepEqual(styleInV12.lines[0].style, { color: '#010203' });

  const tickInV12 = compile('# desmoscript v1.2\nlet a = 0\ntick auto { a = a + 1 }');
  assert.equal(tickInV12.ok, true);
  assert.equal(tickInV12.lines.some((line) => line.kind === 'ticker'), true);

  const memberInV13 = compile('# desmoscript v1.3\nlet a = 2\nlet b = a.x');
  assert.equal(memberInV13.ok, true);
  assert.equal(memberInV13.version, '1.3');
  assert.match(memberInV13.text, /b=a\.x/);

  const memberInV14 = compile('# desmoscript v1.4\nlet a = 2\nlet b = a.x');
  assert.equal(memberInV14.ok, false);
  assert.equal(memberInV14.version, '1.4');
  assert.equal(memberInV14.errors[0].code, 'E_MEMBER');

  const lengthInV14 = compile('# desmoscript v1.4\nlet xs = [1, 2, 3]\nlet n = xs.length');
  assert.equal(lengthInV14.ok, false);
  assert.equal(lengthInV14.version, '1.4');
  assert.equal(lengthInV14.errors[0].code, 'E_MEMBER');

  const lengthInV15 = compile('# desmoscript v1.5\nlet xs = [1, 2, 3]\nlet n = xs.length');
  assert.equal(lengthInV15.ok, true);
  assert.equal(lengthInV15.version, '1.5');
  assert.match(lengthInV15.text, /n=\\operatorname\{length\}\\left\(x_\{xs\}\\right\)/);

  const lengthInV16 = compile('# desmoscript v1.6\nlet xs = [1, 2, 3]\nlet n = xs.len');
  assert.equal(lengthInV16.ok, true);
  assert.equal(lengthInV16.version, '1.6');

  const gridInV15 = compile('# desmoscript v1.5\ngrid { xMin = -5 }');
  assert.equal(gridInV15.ok, false);
  assert.equal(gridInV15.version, '1.5');

  const dynamicColorInV15 = compile(
    '# desmoscript v1.5\nlet hue = 0\nlet c = hsv(hue, 80, 90)\ntick auto { hue = hue + 1 }\nplot y = x with color = c',
  );
  assert.equal(dynamicColorInV15.ok, true);
  assert.equal(dynamicColorInV15.version, '1.5');
  const v15Plot = dynamicColorInV15.lines.find((line) => line.kind === 'plot');
  assert.deepEqual(v15Plot.style, { color: '#e62e2e' });
  assert.deepEqual(dynamicColorInV15.symbols.c, { kind: 'color', color: '#e62e2e' });

  const dynamicColorInV16 = compile(
    '# desmoscript v1.6\nlet hue = 0\nlet c = hsv(hue, 80, 90)\ntick auto { hue = hue + 1 }\nplot y = x with color = c',
  );
  assert.equal(dynamicColorInV16.ok, true);
  assert.equal(dynamicColorInV16.version, '1.6');
  assert.equal(
    dynamicColorInV16.lines.find((line) => line.kind === 'plot').style.colorDynamic.op,
    'hsv',
  );

  const matrixInV16 = compile('# desmoscript v1.6\nlet A = [[1, 2], [3, 4]]');
  assert.equal(matrixInV16.ok, false);
  assert.equal(matrixInV16.version, '1.6');
  assert.equal(matrixInV16.errors[0].code, 'E_LIST');

  const matrixInV17 = compile('# desmoscript v1.7\nlet A = [[1, 2], [3, 4]]\nlet v = vector(1, 2)\nA[1, 2] = 9');
  assert.equal(matrixInV17.ok, true, matrixInV17.error);
  assert.equal(matrixInV17.version, '1.7');
  assert.match(matrixInV17.text, /\\begin\{bmatrix\}1&2\\\\3&4\\end\{bmatrix\}/);

  const aspectInV17 = compile('# desmoscript v1.7\ngrid { aspect = actual; x = -5..5 }\nplot y = x');
  assert.equal(aspectInV17.ok, false);
  assert.equal(aspectInV17.version, '1.7');

  const aspectInV18 = compile('# desmoscript v1.8\ngrid { aspect = actual; x = -5..5 }\nlet ratio = grid.aspect\nplot y = x');
  assert.equal(aspectInV18.ok, true, aspectInV18.error);
  assert.equal(aspectInV18.version, '1.8');
  assert.equal(aspectInV18.grid.options.aspect.actual, true);
  assert.deepEqual(aspectInV18.grid.helpers, [
    { desmos: 'g_{gridAspect}', latex: 'g_{gridAspect}=1', role: 'aspect' },
  ]);
  assert.match(aspectInV18.text, /r_{ratio}=g_\{gridAspect\}/);

  const colorInV18 = compile('# desmoscript v1.8\nlet c = rgb(3, 2, 1)\nplot y = x with color = c');
  assert.equal(colorInV18.ok, true, colorInV18.error);
  assert.equal(colorInV18.version, '1.8');
  assert.equal(colorInV18.lines.length, 1, 'v1.8 colors do not create Desmos rows');
  assert.equal(colorInV18.lines[0].latex, 'y=x');
  assert.deepEqual(colorInV18.symbols.c, { kind: 'color', color: '#030201' });

  const colorInV19 = compile('# desmoscript v1.9\nlet c = rgb(3, 2, 1)\nplot y = x with color = c');
  assert.equal(colorInV19.ok, true, colorInV19.error);
  assert.equal(colorInV19.version, '1.9');
  assert.equal(colorInV19.lines[0].latex, String.raw`c=\operatorname{rgb}\left(3,2,1\right)`);
  assert.deepEqual(colorInV19.symbols.c, { kind: 'color', desmos: 'c', color: '#030201' });

  const colorInV110 = compile('# desmoscript v1.10\nlet c = rgb(3, 2, 1)\nplot y = x with color = c');
  assert.equal(colorInV110.ok, true, colorInV110.error);
  assert.equal(colorInV110.version, '1.10');
  assert.equal(colorInV110.lines[0].latex, String.raw`c=\operatorname{rgb}\left(3,2,1\right)`);
  assert.deepEqual(colorInV110.symbols.c, { kind: 'color', desmos: 'c', color: '#030201' });

  const logInV19 = compile('# desmoscript v1.9\nlet a = 2\nlog a');
  assert.equal(logInV19.ok, false);
  assert.equal(logInV19.version, '1.9');

  const logInV110 = compile('# desmoscript v1.10\nlet a = 2\nlog a');
  assert.equal(logInV110.ok, true, logInV110.error);
  assert.equal(logInV110.version, '1.10');
  assert.deepEqual(logInV110.logs.map((entry) => entry.value), [2]);

  const visibleInV110 = compile('# desmoscript v1.10\nplot y = x with visible = false');
  assert.equal(visibleInV110.ok, false);
  assert.equal(visibleInV110.version, '1.10');
  assert.match(visibleInV110.error, /Unknown plot style 'visible'/);

  const draggableInV110 = compile('# desmoscript v1.10\nplot (2, 3) with draggable = false');
  assert.equal(draggableInV110.ok, false);
  assert.equal(draggableInV110.version, '1.10');
  assert.match(draggableInV110.error, /Unknown plot style 'draggable'/);

  const visibleInV111 = compile(
    '# desmoscript v1.11\nlet show = 0\ntick blink auto { show = 1 - show }\nplot y = x with visible = show\nplot (2, 3) with draggable = false',
  );
  assert.equal(visibleInV111.ok, true, visibleInV111.error);
  assert.equal(visibleInV111.version, '1.11');
  const v111Plots = visibleInV111.lines.filter((line) => line.kind === 'plot');
  assert.deepEqual(v111Plots[0].style, {
    visible: false,
    visibleDynamic: { latex: 's_{show}', initial: false },
  });
  assert.deepEqual(v111Plots[1].style, { draggable: false });

  const clickInV111 = compile(
    '# desmoscript v1.11\nlet a = 0\naction bump { a = a + 1 }\nplot (2, 3) with clickable = true, action = bump',
  );
  assert.equal(clickInV111.ok, false);
  assert.equal(clickInV111.version, '1.11');
  assert.match(clickInV111.error, /Expected/);

  const clickInV112 = compile(
    '# desmoscript v1.12\nlet a = 0\naction bump { a = a + 1 }\nplot (2, 3) with clickable = true, action = bump',
  );
  assert.equal(clickInV112.ok, true, clickInV112.error);
  assert.equal(clickInV112.version, '1.12');
  assert.equal(clickInV112.actions[0].latex, String.raw`a\to a+1`);
  const v112Plot = clickInV112.lines.find((line) => line.kind === 'plot');
  assert.deepEqual(v112Plot.style, {
    clickable: true,
    action: 'bump',
    actionLatex: String.raw`a\to a+1`,
  });

  const gridColorTickInV15 = compile(
    '# desmoscript v1.5\nlet hue = 0\ntick auto { grid.zoom = 2; hue = hue + 1 }',
  );
  assert.equal(gridColorTickInV15.ok, false);
  assert.equal(gridColorTickInV15.version, '1.5');

  const updateBlocksInV113 = compile(
    '# desmoscript v1.13\nlet a = 0\nupdate reset { a = 1 }\ntick auto { reset() }',
  );
  assert.equal(updateBlocksInV113.ok, false);
  assert.equal(updateBlocksInV113.version, '1.13');

  const updateBlocksInV114 = compile(
    '# desmoscript v1.14\nlet a = 0\nupdate reset { a = 1 }\ntick auto { reset() }',
  );
  assert.equal(updateBlocksInV114.ok, true, updateBlocksInV114.error);
  assert.equal(updateBlocksInV114.version, '1.14');
  assert.equal(updateBlocksInV114.ticker.handlerLatex, String.raw`a\to 1`);

  const directCallInV114 = compile(
    '# desmoscript v1.14\nlet a = 0\nupdate reset { a = 1 }\nreset()',
  );
  assert.equal(directCallInV114.ok, false);
  assert.equal(directCallInV114.version, '1.14');

  const directCallInV115 = compile(
    '# desmoscript v1.15\nlet a = 0\nupdate reset { a = 1 }\nreset()',
  );
  assert.equal(directCallInV115.ok, true, directCallInV115.error);
  assert.equal(directCallInV115.version, '1.15');
  assert.match(directCallInV115.text, /a_\{2\}=1/);

  const compoundInV115 = compile('# desmoscript v1.15\nlet a = 0\ntick auto { a += 1 }');
  assert.equal(compoundInV115.ok, false);
  assert.equal(compoundInV115.version, '1.15');

  const compoundInV116 = compile('let a = 0\ntick auto { a += 1 }');
  assert.equal(compoundInV116.ok, true, compoundInV116.error);
  assert.equal(compoundInV116.version, '1.18');
  assert.equal(compoundInV116.ticker.handlerLatex, String.raw`a\to a+1`);

  const emptyTickInV115 = compile('# desmoscript v1.15\ntick auto { }');
  assert.equal(emptyTickInV115.ok, false);
  assert.equal(emptyTickInV115.version, '1.15');

  const emptyTickInV116 = compile('tick auto { }');
  assert.equal(emptyTickInV116.ok, true, emptyTickInV116.error);
  assert.deepEqual(emptyTickInV116.lines, []);

  const multilineStyleInV115 = compile('# desmoscript v1.15\nplot y = x\n  with fill = 0.2');
  assert.equal(multilineStyleInV115.ok, false);
  assert.equal(multilineStyleInV115.version, '1.15');

  const multilineStyleInV116 = compile('plot y = x\n  with fill = 0.2');
  assert.equal(multilineStyleInV116.ok, true, multilineStyleInV116.error);
  assert.equal(multilineStyleInV116.lines[0].style.fillOpacity, 0.2);

  const shapeInV116 = compile('# desmoscript v1.16\nshape s(x) { plot y = x }\ns(1)');
  assert.equal(shapeInV116.ok, false);
  assert.equal(shapeInV116.version, '1.16');

  const shapeInV117 = compile('# desmoscript v1.17\nshape s(a) { plot y = a * x }\ns(2)');
  assert.equal(shapeInV117.ok, true, shapeInV117.error);
  assert.equal(shapeInV117.version, '1.17');
  assert.deepEqual(shapeInV117.lines.map((line) => line.latex), ['y=2\\cdot x']);

  const nestedShapeInV117 = compile(
    '# desmoscript v1.17\nshape inner(a) { plot y = a * x }\nshape outer(b) { inner(b) }\nouter(2)',
  );
  assert.equal(nestedShapeInV117.ok, false);
  assert.equal(nestedShapeInV117.version, '1.17');
  assert.match(nestedShapeInV117.error, /Inside a shape block, use plot statements/);

  const nestedShapeInV118 = compile(
    'shape inner(a) { plot y = a * x }\nshape outer(b) { inner(b) }\nouter(2)',
  );
  assert.equal(nestedShapeInV118.ok, true, nestedShapeInV118.error);
  assert.equal(nestedShapeInV118.version, '1.18');
  assert.deepEqual(nestedShapeInV118.lines.map((line) => line.latex), ['y=2\\cdot x']);
});

test('versions: explicit option overrides a directive and unknown versions fail', () => {
  const forced = compile('# desmoscript v1.0\nlet a = 0\ntick auto { a = a + 1 }', { version: '1.1' });
  assert.equal(forced.ok, true);
  assert.equal(forced.version, '1.1');
  assert.equal(forced.sourceVersion, '1.0');

  const stringOption = compile('let a = 1', '1.0');
  assert.equal(stringOption.ok, true);
  assert.equal(stringOption.version, '1.0');

  const badDirective = compile('# desmoscript v9.9\nlet a = 1');
  assert.equal(badDirective.ok, false);
  assert.equal(badDirective.version, null);
  assert.equal(badDirective.errors[0].code, 'E_VERSION');
  assert.equal(badDirective.errors[0].line, 1);
  assert.equal(badDirective.errors[0].col, 1);
  assert.match(badDirective.error, /Available versions: 1\.0, 1\.1, 1\.2, 1\.3, 1\.4, 1\.5, 1\.6, 1\.7, 1\.8, 1\.9, 1\.10, 1\.11, 1\.12, 1\.13, 1\.14, 1\.15, 1\.16, 1\.17, 1\.18/);

  const badOption = compile('let a = 1', { version: '9.9' });
  assert.equal(badOption.ok, false);
  assert.equal(badOption.errors[0].code, 'E_VERSION');

  const malformed = compile('# desmoscript v1\nlet a = 1');
  assert.equal(malformed.ok, false);
  assert.equal(malformed.errors[0].code, 'E_VERSION');
});

test('versions: each version has its own reference document', async () => {
  const index = await readFile(join(ROOT, 'docs', 'versions', 'README.md'), 'utf8');
  for (const entry of VERSIONS) {
    const docPath = join(ROOT, 'docs', 'versions', `v${entry.version}.md`);
    const text = await readFile(docPath, 'utf8');
    const escaped = entry.version.replace(/\./g, '\\.');
    assert.match(text, new RegExp(`^# Desmoscript v${escaped} Reference`, 'm'), docPath);
    assert.ok(index.includes(`v${entry.version}.md`), `index links v${entry.version}`);
  }
});

test('versions: quick examples in version references compile with their version', async () => {
  for (const entry of VERSIONS) {
    const docPath = join(ROOT, 'docs', 'versions', `v${entry.version}.md`);
    const text = await readFile(docPath, 'utf8');
    const match = /## Quick example\s+```desmos\n([\s\S]*?)```/.exec(text);
    assert.ok(match, `v${entry.version} has a Quick example block`);
    const result = compile(match[1], { version: entry.version });
    assert.equal(result.ok, true, `v${entry.version}: ${result.error}`);
    assert.equal(result.version, entry.version);
  }
});

test('versions: CLI selects versions from comments, flags, and JSON output', () => {
  const legacy = runCli(['-', '--json'], {
    input: '# desmoscript v1.0\nlet radius = 2\nplot y = radius * x\n',
  });
  assert.equal(legacy.status, 0, legacy.stderr);
  const payload = JSON.parse(legacy.stdout);
  assert.equal(payload.ok, true);
  assert.equal(payload.version, '1.0');
  assert.equal(payload.sourceVersion, '1.0');
  assert.match(payload.text, /r_\{radius\}=2/);

  const ticker = 'let a = 0\ntick auto { a = a + 1 }\n';
  const v11 = runCli(['-', '--lang-version', '1.1'], { input: ticker });
  assert.equal(v11.status, 0, v11.stderr);
  assert.equal(v11.stdout, 'a=0\n');
  assert.match(v11.stderr, /Ticker:/);
  assert.match(v11.stderr, /Compiled with Desmoscript v1\.1\./);

  const v12 = runCli(['-', '--lang-version=1.2'], { input: ticker });
  assert.equal(v12.status, 0, v12.stderr);
  assert.match(v12.stdout, /a\\to a\+1/);
  assert.match(v12.stderr, /Compiled with Desmoscript v1\.2\./);

  const v13 = runCli(['-', '--lang-version=1.3'], { input: 'let a = 2\nlet b = a.x\n' });
  assert.equal(v13.status, 0, v13.stderr);
  assert.match(v13.stdout, /b=a\.x/);
  assert.match(v13.stderr, /Compiled with Desmoscript v1\.3\./);

  const v10 = runCli(['-', '--lang-version=1.0'], { input: ticker });
  assert.equal(v10.status, 1);
  assert.match(v10.stderr, /Expected/);

  const missing = runCli(['-', '--lang-version']);
  assert.equal(missing.status, 2);
  assert.match(missing.stderr, /Missing value for --lang-version/);

  const unknown = runCli(['-'], { input: '# desmoscript v9.9\nlet a = 1\n' });
  assert.equal(unknown.status, 1);
  assert.match(unknown.stderr, /Unknown Desmoscript version '9\.9'/);
  assert.match(unknown.stderr, /Available versions: 1\.0, 1\.1, 1\.2, 1\.3, 1\.4, 1\.5, 1\.6, 1\.7, 1\.8, 1\.9, 1\.10, 1\.11, 1\.12, 1\.13, 1\.14, 1\.15, 1\.16, 1\.17, 1\.18/);

  const help = runCli(['--help']);
  assert.match(help.stdout, /--lang-version/);
  assert.match(help.stdout, /# desmoscript v1\.2/);
});

test('versions: each version has an HTML reference page', async () => {
  const index = await readFile(join(ROOT, 'web', 'docs', 'index.html'), 'utf8');
  for (const entry of VERSIONS) {
    const escaped = entry.version.replace(/\./g, '\\.');
    const pagePath = join(ROOT, 'web', 'docs', `v${entry.version}.html`);
    const html = await readFile(pagePath, 'utf8');
    assert.match(html, new RegExp(`<title>Desmoscript v${escaped} Reference`), pagePath);
    assert.match(html, new RegExp(`<h1>Desmoscript v${escaped} Reference</h1>`), pagePath);
    assert.match(html, /id="docsToc"/, pagePath);
    assert.match(html, /<pre class="docs-code"/, pagePath);
    assert.ok(html.includes(`href="v${entry.version}.html"`), `${pagePath} links its version`);
    assert.ok(html.includes('href="index.html"'), `${pagePath} links the version index`);
    assert.ok(html.includes('href="../docs.html"'), `${pagePath} links the current reference`);
    assert.ok(index.includes(`href="v${entry.version}.html"`), `index links v${entry.version}`);
    assert.doesNotMatch(html, /href="[^"]*\.md"/, `${pagePath} must not link Markdown files`);
    assert.doesNotMatch(html, /<h1>[^<]*\.md/, pagePath);
  }

  const docsHtml = await readFile(join(ROOT, 'web', 'docs.html'), 'utf8');
  for (const entry of VERSIONS) {
    assert.ok(docsHtml.includes(`href="./docs/v${entry.version}.html"`), `docs links v${entry.version}`);
  }
  assert.doesNotMatch(docsHtml, /href="[^"]*\.md"/);
  assert.ok(docsHtml.includes('href="./docs/index.html"'));

  const playground = await readFile(join(ROOT, 'web', 'index.html'), 'utf8');
  for (const entry of VERSIONS) {
    assert.ok(playground.includes(`href="./docs/v${entry.version}.html"`), `playground links v${entry.version}`);
  }
});
