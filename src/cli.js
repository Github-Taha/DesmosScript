#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import {
  compile,
  VERSION,
  CURRENT_VERSION,
  VERSIONS,
  detectVersionDirective,
  versionLabel,
} from './index.js';
import { formatError } from './errors.js';

const VERSION_LIST = VERSIONS.map((entry) =>
  entry.version === CURRENT_VERSION ? `${entry.version} (current)` : entry.version,
).join(', ');

const HELP = `Desmoscript ${versionLabel(VERSION)} — write math, get Desmos equations.

Usage:
  desmoscript <file.desmo> [options]
  desmoscript - [options]            read source from stdin

Options:
  --lang-version <v>  compile with a specific language version (${VERSION_LIST})
  --json              print a JSON object with lines and metadata
  --check             compile only; print errors and exit with a status code
  --no-color          disable colored error output
  -h, --help          show this help
  -v, --version       show the version

A leading comment like "# desmoscript v1.2" selects that version automatically.
Saved compilers for older versions live in versions/.

Examples:
  desmoscript examples/hello-parabola.desmo
  desmoscript examples/heart.desmo --json
  desmoscript old-program.desmo --lang-version 1.0
  cat myprog.desmo | desmoscript -
`;

function main(argv) {
  const args = [...argv];
  let json = false;
  let check = false;
  let color = !process.env.NO_COLOR && Boolean(process.stderr.isTTY);
  let langVersion = null;
  let file = null;

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--json') json = true;
    else if (arg === '--check') check = true;
    else if (arg === '--no-color') color = false;
    else if (arg === '-h' || arg === '--help') {
      process.stdout.write(HELP);
      return 0;
    } else if (arg === '-v' || arg === '--version') {
      process.stdout.write(`${VERSION}\n`);
      return 0;
    } else if (arg === '--lang-version' || arg === '--language-version') {
      const value = args[i + 1];
      if (value == null || value.startsWith('-')) {
        process.stderr.write(`Missing value for ${arg}. Example: --lang-version ${CURRENT_VERSION}\n\n${HELP}`);
        return 2;
      }
      langVersion = value;
      i++;
    } else if (arg.startsWith('--lang-version=') || arg.startsWith('--language-version=')) {
      const value = arg.slice(arg.indexOf('=') + 1);
      if (!value) {
        process.stderr.write(`Missing value for ${arg.split('=')[0]}. Example: --lang-version ${CURRENT_VERSION}\n\n${HELP}`);
        return 2;
      }
      langVersion = value;
    } else if (arg === '-') file = '-';
    else if (arg.startsWith('-')) {
      process.stderr.write(`Unknown option: ${arg}\n\n${HELP}`);
      return 2;
    } else if (file === null) file = arg;
    else {
      process.stderr.write(`Unexpected extra argument: ${arg}\n\n${HELP}`);
      return 2;
    }
  }

  if (file === null) {
    process.stderr.write(HELP);
    return 2;
  }

  let source;
  try {
    source = file === '-' ? readFileSync(0, 'utf8') : readFileSync(file, 'utf8');
  } catch (err) {
    process.stderr.write(`Could not read ${file}: ${err.message}\n`);
    return 1;
  }

  const filename = file === '-' ? '<stdin>' : basename(file);
  const result = compile(source, langVersion ? { version: langVersion } : undefined);

  if (json) {
    const payload = result.ok
      ? {
          ok: true,
          version: result.version,
          sourceVersion: result.sourceVersion,
          name: result.name ?? null,
          lines: result.lines,
          symbols: result.symbols,
          text: result.text,
          ticker: result.ticker,
          grid: result.grid,
          logs: result.logs,
        }
      : {
          ok: false,
          version: result.version,
          sourceVersion: result.sourceVersion,
          error: { message: result.errors[0].message, code: result.errors[0].code, line: result.errors[0].line, col: result.errors[0].col },
        };
    process.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
    return result.ok ? 0 : 1;
  }

  if (!result.ok) {
    let message = formatError(result.errors[0], source, filename);
    if (color) message = `\x1b[31m${message}\x1b[0m`;
    process.stderr.write(`${message}\n`);
    return 1;
  }

  if (!check) {
    process.stdout.write(`${result.text}\n`);
    if (result.ticker) {
      const ticker = result.ticker;
      const every = ticker.minStepLatex === '0' ? 'every frame' : `every ${ticker.minStepLatex} ms`;
      const start = ticker.playing ? 'starts automatically' : 'start it with the ticker Run button';
      process.stderr.write(`Ticker: ${start}, ${every}.\n`);
    }
    if (result.grid) {
      const entries = Object.entries(result.grid.options || {}).map(([key, descriptor]) => {
        if (descriptor.actual) return `${key}=actual`;
        if (typeof descriptor.mode === 'string') return `${key}=${descriptor.mode.toLowerCase()}`;
        if (Object.prototype.hasOwnProperty.call(descriptor, 'value')) return `${key}=${descriptor.value}`;
        return `${key}=(dynamic)`;
      });
      if (entries.length > 0) process.stderr.write(`Grid: ${entries.join(', ')}.\n`);
    }
    for (const action of result.actions || []) {
      process.stderr.write(`Action '${action.name}' on click line ${action.sourceLine}: ${action.latex}\n`);
    }
    for (const log of result.logs || []) {
      const text = formatLogValue(log);
      process.stderr.write(`Log line ${log.sourceLine}: ${log.name} = ${text}\n`);
    }
    if (result.version && result.version !== CURRENT_VERSION) {
      process.stderr.write(`Compiled with Desmoscript ${versionLabel(result.version)}.\n`);
    }
  }
  return 0;
}

function formatCliNumber(value) {
  if (!Number.isFinite(value)) return String(value);
  return String(Number(value.toPrecision(10)));
}

function formatLogValue(log) {
  if (log.kind === 'color' && log.color) return log.color;
  if (Array.isArray(log.value)) {
    if (log.kind === 'matrix' || log.kind === 'vector') {
      return `[${log.value.map((row) => `[${row.map(formatCliNumber).join(', ')}]`).join(', ')}]`;
    }
    if (log.kind === 'point') return `(${log.value.map(formatCliNumber).join(', ')})`;
    return `[${log.value.map((item) => (Array.isArray(item) ? `(${item.map(formatCliNumber).join(', ')})` : formatCliNumber(item))).join(', ')}]`;
  }
  if (typeof log.value === 'number') return formatCliNumber(log.value);
  if (log.value != null) return String(log.value);
  if (log.latex) return `(evaluated in the graph: ${log.latex})`;
  return '(unknown)';
}

process.exitCode = main(process.argv.slice(2));
