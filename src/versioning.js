import { DesmoError } from './errors.js';
import { compile as compileV10 } from '../versions/v1.0/index.js';
import { compile as compileV11 } from '../versions/v1.1/index.js';
import { compile as compileV12 } from '../versions/v1.2/index.js';
import { compile as compileV13 } from '../versions/v1.3/index.js';
import { compile as compileV14 } from '../versions/v1.4/index.js';
import { compile as compileV15 } from '../versions/v1.5/index.js';
import { compile as compileV16 } from '../versions/v1.6/index.js';
import { compile as compileV17 } from '../versions/v1.7/index.js';
import { compile as compileV18 } from '../versions/v1.8/index.js';
import { compile as compileV19 } from '../versions/v1.9/index.js';
import { compile as compileV110 } from '../versions/v1.10/index.js';
import { compile as compileV111 } from '../versions/v1.11/index.js';

/**
 * Every feature addition bumps the language version and saves a snapshot of
 * the previous compiler in `versions/vN.N/`. Keep this list in order.
 */
export const VERSIONS = [
  {
    version: '1.0',
    label: 'v1.0',
    title: 'Core language',
    summary: 'Variables, functions, lists, sums, plots, and built-ins.',
    changes: [
      'Initial language: let, fn, plot, if/else, lists, ranges, sums, and built-ins.',
    ],
  },
  {
    version: '1.1',
    label: 'v1.1',
    title: 'Ticker loops',
    summary: 'Live variables that update on every Desmos ticker tick.',
    changes: [
      'Added tick loops with auto, every, and delay options.',
      'Added the combined ticker handler and ticker metadata.',
    ],
  },
  {
    version: '1.2',
    label: 'v1.2',
    title: 'Colors and plot styles',
    summary: 'Color values, HSV colors, plot styling, and the visible ticker row.',
    changes: [
      'Added rgb/color/hsv values and mix/lighten/darken editing.',
      'Added plot style clauses (color, fill, outline, width, pointSize, pointOpacity, lineStyle).',
      'Added the visible Ticker row to the equation list.',
    ],
  },
  {
    version: '1.3',
    label: 'v1.3',
    title: 'Language versions',
    summary: 'Program version comments, version selection, and saved old compilers.',
    changes: [
      'Added the # desmoscript vX.Y comment directive.',
      'Added compile(source, { version }) and the CLI --lang-version option.',
      'Added saved compilers for v1.0, v1.1, and v1.2.',
      'Added a Version picker to the playground.',
    ],
  },
  {
    version: '1.4',
    label: 'v1.4',
    title: 'Stricter .x/.y checks',
    summary: 'Errors when .x or .y is used on a value that is not a point.',
    changes: [
      "Added E_MEMBER errors for '.x' and '.y' on numbers, lists, and other non-point values.",
      'Tracked point, list, and number shapes through variables, functions, locals, and comprehensions.',
      'Saved the v1.3 compiler snapshot.',
    ],
  },
  {
    version: '1.5',
    label: 'v1.5',
    title: 'List length members',
    summary: 'Read a list length with .length or .len.',
    changes: [
      'Added .length and .len on lists, compiling to Desmos length(...).',
      'Saved the v1.4 compiler snapshot.',
    ],
  },
  {
    version: '1.6',
    label: 'v1.6',
    title: 'Grid control and live colors',
    summary: 'Animate the grid, axes, and colors from code and the ticker.',
    changes: [
      'Added the grid { ... } block for bounds, zoom, aspect, grid lines, axes, and arrows.',
      'Added grid.left/right/top/bottom/zoom/aspect reads and ticker updates.',
      'Made colors change with variables, tick loops, and color reassignment in tick loops.',
      'Saved the v1.5 compiler snapshot.',
    ],
  },
  {
    version: '1.7',
    label: 'v1.7',
    title: 'Matrices and vectors',
    summary: 'Define, edit, and calculate with matrices and vectors.',
    changes: [
      'Added matrix literals [[...], [...]] and vector(...) values.',
      'Added matrix and vector arithmetic, indexing, transpose, det, trace, rank, rref, and dot.',
      'Added whole-value and element editing in top-level code and tick loops.',
      'Saved the v1.6 compiler snapshot.',
    ],
  },
  {
    version: '1.8',
    label: 'v1.8',
    title: 'Live canvas aspect',
    summary: 'Use the actual graph canvas aspect ratio to size the grid.',
    changes: [
      'Added aspect = actual (or auto) to size missing grid bounds from the live graph canvas.',
      'grid.aspect reports the live canvas aspect when aspect = actual and updates when the graph resizes.',
      'Saved the v1.7 compiler snapshot.',
    ],
  },
  {
    version: '1.9',
    label: 'v1.9',
    title: 'Desmos color variables',
    summary: 'Color definitions become real Desmos color variables.',
    changes: [
      'Made color definitions emit real Desmos color variable rows such as c = rgb(3, 2, 1).',
      'Made dynamic colors, mixes, blends, and color edits compile to Desmos color expressions.',
      'Saved the v1.8 compiler snapshot.',
    ],
  },
  {
    version: '1.10',
    label: 'v1.10',
    title: 'Debug logging',
    summary: 'Log variables and expressions to a debug console.',
    changes: [
      'Added log statements that show variable values in the playground debug console and the CLI.',
      'Added live log values that update while ticker variables change.',
      'Saved the v1.9 compiler snapshot.',
    ],
  },
  {
    version: '1.11',
    label: 'v1.11',
    title: 'Plot visibility and dragging',
    summary: 'Show or hide plots and points, lock point dragging, and change both live.',
    changes: [
      'Added plot style options visible and draggable for lines and points.',
      'Made visible and draggable accept expressions that update while ticker variables change.',
      'Saved the v1.10 compiler snapshot.',
    ],
  },
  {
    version: '1.12',
    label: 'v1.12',
    title: 'Click actions',
    summary: 'Run named actions and change variables when you click a plot.',
    changes: [
      'Added action name { ... } blocks that update variables on click, with in-order updates and local temporaries.',
      'Added clickable and action plot styles to enable Desmos click actions on plots.',
      'Saved the v1.11 compiler snapshot.',
    ],
  },
];

export const CURRENT_VERSION = '1.12';
export const SUPPORTED_VERSION_NUMBERS = VERSIONS.map((entry) => entry.version);
const SUPPORTED_VERSION_SET = new Set(SUPPORTED_VERSION_NUMBERS);

export function versionLabel(version) {
  return version ? `v${version}` : '';
}

export function getVersionInfo(version) {
  return VERSIONS.find((entry) => entry.version === version) || null;
}

/** Accept "1.2", "v1.2", "1.2.0", "latest", or "current". */
export function normalizeVersion(value) {
  if (typeof value !== 'string') return null;
  const text = value.trim();
  if (!text) return null;
  const lower = text.toLowerCase();
  if (lower === 'latest' || lower === 'current') return CURRENT_VERSION;
  const match = /^v?(\d+)\.(\d+)(?:\.\d+)?$/i.exec(text);
  if (!match) return null;
  return `${Number(match[1])}.${Number(match[2])}`;
}

// A version comment must be at the top of the program, before the first
// statement. Comments keep programs loadable by every older compiler too,
// because all versions treat # and // as comments.
const VERSION_DIRECTIVE_RE =
  /^\s*(?:#|\/\/)\s*(?:@?desmoscript(?:\s+(?:language\s+)?version)?|version)\s*[:=]?\s*v?(\d+(?:\.\d+)*)\b/i;

/**
 * Find a leading version comment such as:
 *   # desmoscript v1.2
 *   // desmoscript version 1.2
 *   # version: 1.2
 */
export function detectVersionDirective(source) {
  const lines = String(source ?? '').split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^\s*$/.test(line)) continue;
    if (!/^\s*(?:#|\/\/)/.test(line)) break;
    const match = VERSION_DIRECTIVE_RE.exec(line);
    if (!match) continue;
    return {
      explicit: true,
      version: normalizeVersion(match[1]),
      raw: match[1],
      line: i + 1,
      col: match.index + 1,
    };
  }
  return { explicit: false, version: null, raw: null, line: null, col: null };
}

/** Resolve the compiler version from an explicit option or the source comment. */
export function resolveVersion(source, requestedVersion) {
  const detected = detectVersionDirective(source);
  const supported = SUPPORTED_VERSION_NUMBERS.join(', ');
  const sourceVersion = detected.explicit ? detected.version || detected.raw : null;

  if (requestedVersion != null && String(requestedVersion).trim() !== '') {
    const raw = String(requestedVersion).trim();
    const normalized = normalizeVersion(raw);
    if (!normalized || !SUPPORTED_VERSION_SET.has(normalized)) {
      const error = new DesmoError(
        `Unknown Desmoscript version '${raw}'. Available versions: ${supported}.`,
        {},
        'E_VERSION',
      );
      return { version: null, sourceVersion, error };
    }
    return { version: normalized, sourceVersion, error: null };
  }

  if (detected.explicit) {
    if (!detected.version || !SUPPORTED_VERSION_SET.has(detected.version)) {
      const error = new DesmoError(
        `Unknown Desmoscript version '${detected.raw}'. Available versions: ${supported}.`,
        { line: detected.line, col: detected.col },
        'E_VERSION',
      );
      return { version: null, sourceVersion, error };
    }
    return { version: detected.version, sourceVersion, error: null };
  }

  return { version: CURRENT_VERSION, sourceVersion: null, error: null };
}

/** Compiled functions for archived versions. The current version lives in src/. */
export const LEGACY_COMPILERS = new Map([
  ['1.0', compileV10],
  ['1.1', compileV11],
  ['1.2', compileV12],
  ['1.3', compileV13],
  ['1.4', compileV14],
  ['1.5', compileV15],
  ['1.6', compileV16],
  ['1.7', compileV17],
  ['1.8', compileV18],
  ['1.9', compileV19],
  ['1.10', compileV110],
  ['1.11', compileV111],
]);

export function getLegacyCompiler(version) {
  return LEGACY_COMPILERS.get(version) || null;
}
