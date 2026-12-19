import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { compile, VERSION } from '../src/index.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CLI = join(ROOT, 'src', 'cli.js');

function runCli(args, options = {}) {
  const result = spawnSync(process.execPath, [CLI, ...args], {
    cwd: ROOT,
    encoding: 'utf8',
    input: options.input,
    env: { ...process.env, NO_COLOR: '1' },
  });
  return result;
}

test('cli: --help and --version', () => {
  const help = runCli(['--help']);
  assert.equal(help.status, 0);
  assert.match(help.stdout, /Desmoscript/);
  assert.match(help.stdout, /Usage:/);
  assert.match(help.stdout, /--json/);

  const version = runCli(['--version']);
  assert.equal(version.status, 0);
  assert.equal(version.stdout.trim(), VERSION);

  const shortVersion = runCli(['-v']);
  assert.equal(shortVersion.status, 0);
  assert.equal(shortVersion.stdout.trim(), VERSION);
});

test('cli: usage errors exit with status 2', () => {
  const noArgs = runCli([]);
  assert.equal(noArgs.status, 2);
  assert.match(noArgs.stderr, /Usage:/);

  const unknown = runCli(['--definitely-not-an-option']);
  assert.equal(unknown.status, 2);
  assert.match(unknown.stderr, /Unknown option: --definitely-not-an-option/);

  const extra = runCli(['examples/heart.desmo', 'examples/wave.desmo']);
  assert.equal(extra.status, 2);
  assert.match(extra.stderr, /Unexpected extra argument/);
});

test('cli: compiles a file to stdout', () => {
  const source = readFileSync(join(ROOT, 'examples', 'hello-parabola.desmo'), 'utf8');
  const expected = compile(source).text;
  const result = runCli(['examples/hello-parabola.desmo']);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stderr, '');
  assert.equal(result.stdout, `${expected}\n`);
  assert.match(result.stdout, /p_\{parabola\}\\left\(x\\right\)/);
});

test('cli: reads source from stdin with -', () => {
  const result = runCli(['-'], { input: 'let radius = 2\nplot y = radius * x\n' });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, 'r_{radius}=2\ny=r_{radius}\\cdot x\n');
});

test('cli: --json prints structured output', () => {
  const result = runCli(['examples/lists.desmo', '--json']);
  assert.equal(result.status, 0, result.stderr);
  const payload = JSON.parse(result.stdout);
  assert.equal(payload.ok, true);
  assert.equal(payload.text, payload.lines.map((l) => l.latex).join('\n'));
  assert.equal(payload.lines.length, 6);
  for (const line of payload.lines) {
    assert.deepEqual(Object.keys(line).sort(), ['kind', 'latex', 'note', 'sourceLine']);
  }
  assert.equal(payload.lines[0].kind, 'let');
  assert.equal(payload.symbols.squares.desmos, 's_{squares}');
  assert.equal(payload.symbols.squares.kind, 'let');
});

test('cli: program names are included in --json output', () => {
  const result = runCli(['-', '--json'], { input: '# name: Heart Curve\nplot y = x\n' });
  assert.equal(result.status, 0, result.stderr);
  const payload = JSON.parse(result.stdout);
  assert.equal(payload.ok, true);
  assert.equal(payload.name, 'Heart Curve');
  assert.equal(payload.lines.length, 1);

  const unnamed = runCli(['-', '--json'], { input: 'plot y = x\n' });
  assert.equal(unnamed.status, 0, unnamed.stderr);
  assert.equal(JSON.parse(unnamed.stdout).name, null);
});

test('cli: ticker programs print LaTeX and expose ticker metadata in --json', () => {
  const source = 'let a = 0\ntick auto every 100 ms { a = a + 1 }\n';
  const expectedLines = ['a=0', String.raw`a\to a+1`];
  const plain = runCli(['-'], { input: source });
  assert.equal(plain.status, 0, plain.stderr);
  assert.equal(plain.stdout, `${expectedLines.join('\n')}\n`);
  assert.match(plain.stderr, /Ticker: starts automatically, every 100 ms\./);
  assert.doesNotMatch(plain.stderr, /--json for the handler/);

  const json = runCli(['-', '--json'], { input: source });
  assert.equal(json.status, 0, json.stderr);
  const payload = JSON.parse(json.stdout);
  assert.equal(payload.ok, true);
  assert.equal(payload.text, expectedLines.join('\n'));
  assert.equal(payload.ticker.handlerLatex, expectedLines[1]);
  assert.equal(payload.ticker.minStepLatex, '100');
  assert.equal(payload.ticker.playing, true);
  assert.equal(payload.ticker.loops[0].name, 'tick1');
  const tickerLine = payload.lines.find((line) => line.kind === 'ticker');
  assert.equal(tickerLine.latex, payload.ticker.handlerLatex);
  assert.equal(tickerLine.sourceLine, 2);
  assert.equal(tickerLine.note, 'ticker handler');
});

test('cli: --json reports compile errors as JSON and exits 1', () => {
  const result = runCli(['-', '--json'], { input: 'let radius = 2\nlet area = radiuss * 2\n' });
  assert.equal(result.status, 1);
  const payload = JSON.parse(result.stdout);
  assert.equal(payload.ok, false);
  assert.equal(payload.error.code, 'E_UNDEFINED');
  assert.equal(payload.error.line, 2);
  assert.equal(payload.error.col, 12);
  assert.match(payload.error.message, /Did you mean 'radius'\?/);
});

test('cli: errors on stderr include file, line, caret, and exit 1', () => {
  const dir = mkdtempSync(join(tmpdir(), 'desmoscript-cli-'));
  try {
    const file = join(dir, 'broken.desmo');
    writeFileSync(file, 'let radius = 2\nlet area = radiuss * 2\n');
    const result = runCli([file]);
    assert.equal(result.status, 1);
    assert.equal(result.stdout, '');
    assert.match(result.stderr, /^broken\.desmo:2:12: I don't know what 'radiuss' means here\. Did you mean 'radius'\?/);
    assert.match(result.stderr, /2 \| let area = radiuss \* 2/);
    assert.match(result.stderr, /\^\n?$/);
    assert.ok(!result.stderr.includes('\x1b['), 'piped output should not contain ANSI colors');

    const json = runCli([file, '--json']);
    assert.equal(json.status, 1);
    assert.equal(JSON.parse(json.stdout).error.line, 2);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('cli: --check compiles quietly and reports errors', () => {
  const ok = runCli(['examples/heart.desmo', '--check']);
  assert.equal(ok.status, 0, ok.stderr);
  assert.equal(ok.stdout, '');

  const bad = runCli(['-', '--check'], { input: 'fn f(x) = f(x)\n' });
  assert.equal(bad.status, 1);
  assert.equal(bad.stdout, '');
  assert.match(bad.stderr, /Recursive functions are not supported/);
});

test('cli: missing files and unreadable input fail cleanly', () => {
  const missing = runCli(['examples/does-not-exist.desmo']);
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /Could not read examples\/does-not-exist\.desmo/);
  assert.ok(!missing.stderr.includes('at '), 'should not dump a stack trace');
});

test('cli: a piped compile works with any working directory', () => {
  const result = spawnSync(process.execPath, [CLI, '-'], {
    cwd: tmpdir(),
    encoding: 'utf8',
    input: 'plot y = x^2\n',
  });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, 'y=x^{2}\n');
});

test('cli: log statements print to stderr and are included in --json', () => {
  const source = 'let a = 2\nlet b = 3\nlog a, b, a + b\n';
  const plain = runCli(['-'], { input: source });
  assert.equal(plain.status, 0, plain.stderr);
  assert.equal(plain.stdout, 'a=2\nb=3\n');
  assert.match(plain.stderr, /Log line 3: a = 2\nLog line 3: b = 3\nLog line 3: a \+ b = 5\n/);

  const json = runCli(['-', '--json'], { input: source });
  assert.equal(json.status, 0, json.stderr);
  const payload = JSON.parse(json.stdout);
  assert.equal(payload.logs.length, 3);
  assert.deepEqual(payload.logs.map((log) => log.value), [2, 3, 5]);
});

test('cli: grid settings are reported on stderr and in JSON', () => {
  const source = 'grid { x = -5..5; y = -3..3; zoom = 2 }\nplot y = x\n';
  const plain = runCli(['-'], { input: source });
  assert.equal(plain.status, 0, plain.stderr);
  assert.equal(plain.stdout, 'y=x\n');
  assert.match(plain.stderr, /Grid: left=-5, right=5, bottom=-3, top=3, zoom=2\./);

  const json = runCli(['-', '--json'], { input: source });
  assert.equal(json.status, 0, json.stderr);
  const payload = JSON.parse(json.stdout);
  assert.deepEqual(payload.grid.options.left, { value: -5 });
  assert.deepEqual(payload.grid.options.right, { value: 5 });
  assert.deepEqual(payload.grid.options.bottom, { value: -3 });
  assert.deepEqual(payload.grid.options.top, { value: 3 });
  assert.deepEqual(payload.grid.options.zoom, { value: 2 });
  assert.deepEqual(payload.grid.helpers, []);

  const direct = runCli(['-', '--json'], {
    input: 'grid { x = -5..5; y = -3..3 }\ntick auto { grid.zoom = grid.zoom + 0.1 }\n',
  });
  assert.equal(direct.status, 0, direct.stderr);
  const directPayload = JSON.parse(direct.stdout);
  assert.deepEqual(directPayload.grid.helpers, [
    { desmos: 'g_{gridZoom}', latex: 'g_{gridZoom}=1' },
  ]);
  assert.equal(directPayload.grid.options.zoom.dynamic, true);
});
