#!/usr/bin/env node
/**
 * Compile every example in examples/ and check that manifest.json and the
 * directory agree. This does not talk to Desmos, so it is fast and safe to run
 * anywhere; use `npm test` for the full test suite.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { compile } from '../src/index.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIR = join(ROOT, 'examples');

let failures = 0;
let manifest;
try {
  manifest = JSON.parse(readFileSync(join(DIR, 'manifest.json'), 'utf8'));
} catch (err) {
  console.error(`Could not read examples/manifest.json: ${err.message}`);
  process.exit(1);
}

const listed = new Set(manifest.examples.map((e) => e.file));
for (const file of readdirSync(DIR).filter((f) => f.endsWith('.desmo')).sort()) {
  if (!listed.has(file)) {
    console.error(`✗ ${file}: not listed in manifest.json`);
    failures++;
  }
}

for (const ex of manifest.examples) {
  let source;
  try {
    source = readFileSync(join(DIR, ex.file), 'utf8');
  } catch {
    console.error(`✗ ${ex.file}: listed in manifest.json but missing on disk`);
    failures++;
    continue;
  }
  const result = compile(source);
  if (!result.ok) {
    const err = result.errors[0];
    console.error(`✗ ${ex.file}: ${err.message} (line ${err.line}, column ${err.col})`);
    failures++;
    continue;
  }
  const counts = result.lines.reduce((acc, line) => {
    acc[line.kind] = (acc[line.kind] || 0) + 1;
    return acc;
  }, {});
  const summary = Object.entries(counts)
    .map(([kind, n]) => `${n} ${kind}`)
    .join(', ');
  console.log(`✓ ${ex.file.padEnd(20)} ${String(result.lines.length).padStart(2)} expressions  (${summary})`);
}

if (failures > 0) {
  console.error(`\n${failures} example${failures === 1 ? '' : 's'} failed.`);
  process.exit(1);
}
console.log(`\nAll ${manifest.examples.length} examples compile cleanly.`);
