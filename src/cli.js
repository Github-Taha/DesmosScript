#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { compile, VERSION } from './index.js';
import { formatError } from './errors.js';

const HELP = `Desmoscript ${VERSION} — write math, get Desmos equations.

Usage:
  desmoscript <file.desmo> [options]
  desmoscript - [options]            read source from stdin

Options:
  --json        print a JSON object with lines and metadata
  --check       compile only; print errors and exit with a status code
  --no-color    disable colored error output
  -h, --help    show this help
  -v, --version show the version

Examples:
  desmoscript examples/hello-parabola.desmo
  desmoscript examples/heart.desmo --json
  cat myprog.desmo | desmoscript -
`;

function main(argv) {
  const args = [...argv];
  let json = false;
  let check = false;
  let color = !process.env.NO_COLOR && Boolean(process.stderr.isTTY);
  let file = null;

  for (const arg of args) {
    if (arg === '--json') json = true;
    else if (arg === '--check') check = true;
    else if (arg === '--no-color') color = false;
    else if (arg === '-h' || arg === '--help') {
      process.stdout.write(HELP);
      return 0;
    } else if (arg === '-v' || arg === '--version') {
      process.stdout.write(`${VERSION}\n`);
      return 0;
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
  const result = compile(source);

  if (json) {
    const payload = result.ok
      ? {
          ok: true,
          lines: result.lines,
          symbols: result.symbols,
          text: result.text,
          ticker: result.ticker,
        }
      : {
          ok: false,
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
      process.stderr.write(`Ticker: ${start}, ${every}. Use --json for the handler LaTeX.\n`);
    }
  }
  return 0;
}

process.exitCode = main(process.argv.slice(2));
