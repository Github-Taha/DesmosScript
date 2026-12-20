import { DesmoError } from './errors.js';
import {
  BUILTINS,
  BUILTIN_CONSTANTS,
  RESERVED_BUILTIN_NAMES,
  COLOR_BUILTIN_NAMES,
  arityText,
} from './builtins.js';

// ------------------------------------------------------------------ helpers

function levenshtein(a, b) {
  const m = a.length;
  const n = b.length;
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
  }
  return dp[m][n];
}

function suggestName(name, candidates) {
  let best = null;
  let bestD = Infinity;
  const lower = name.toLowerCase();
  for (const c of new Set(candidates)) {
    if (!c || c === name) continue;
    const d = levenshtein(lower, c.toLowerCase());
    if (d < bestD) {
      bestD = d;
      best = c;
    }
  }
  const limit = Math.max(1, Math.floor(name.length / 3));
  // Very short names are too easy to confuse with unrelated ones; only suggest
  // an exact case-insensitive match for them.
  if (!best || bestD > limit) return '';
  if (name.length < 3 && bestD > 0) return '';
  return ` Did you mean '${best}'?`;
}

function lookupEnv(env, name) {
  for (let frame = env; frame; frame = frame.parent) {
    if (frame.vars.has(name)) return frame.vars.get(name);
  }
  return undefined;
}

function extendEnv(parent, name, binding) {
  return { parent, vars: new Map([[name, binding]]) };
}

function boundDesmosNames(env) {
  const out = new Set();
  for (let frame = env; frame; frame = frame.parent) {
    for (const binding of frame.vars.values()) {
      if (binding.desmos) out.add(binding.desmos);
    }
  }
  return out;
}

function isBooleanAst(node) {
  return (
    node.type === 'Compare' ||
    node.type === 'CompareChain' ||
    node.type === 'Logical' ||
    node.type === 'Bool' ||
    (node.type === 'Unary' && node.op === 'not')
  );
}

function isRelationAst(node) {
  return node.type === 'Compare' || node.type === 'CompareChain';
}

const LIST_SHAPE_BUILTINS = new Set(['sort', 'unique', 'shuffle', 'repeat', 'join']);
const MATRIX_RETURN_BUILTINS = new Set(['transpose', 'rref']);
const MATRIX_INPUT_BUILTINS = new Set(['transpose', 'rref', 'det', 'trace', 'rank', 'dot']);

function isMatrixLike(shape) {
  return shape === 'matrix' || shape === 'vector';
}

function dimsOf(node) {
  if (!node || !isMatrixLike(node.shape)) return null;
  return node.dims || null;
}

function sameDims(a, b) {
  return Boolean(a && b && a.rows === b.rows && a.cols === b.cols);
}

function dimsText(dims) {
  if (!dims) return '';
  return `${dims.rows}×${dims.cols}`;
}

function nodeTargetName(node) {
  return node && node.target && node.target.type === 'Identifier' ? node.target.name : 'this value';
}

function shapeLabel(shape, dims) {
  if (shape === 'number') return 'a number';
  if (shape === 'list') return 'a list';
  if (shape === 'point') return 'a point';
  if (shape === 'color') return 'a color';
  if (shape === 'matrix') return dims ? `a ${dimsText(dims)} matrix` : 'a matrix';
  if (shape === 'vector') return dims ? `a vector of length ${dims.rows}` : 'a vector';
  return 'an unknown value';
}

function binaryShape(op, left, right) {
  const leftShape = left.shape || 'unknown';
  const rightShape = right.shape || 'unknown';
  if (leftShape === 'point' || rightShape === 'point') {
    return op === '+' || op === '-' || op === '*' || op === '/' ? 'point' : 'unknown';
  }
  if (leftShape === 'number' && rightShape === 'number') return 'number';
  return 'unknown';
}

function mergeBranchShapes(a, b) {
  const as = a.shape || 'unknown';
  const bs = b.shape || 'unknown';
  if (as !== bs) return { shape: 'unknown' };
  if (as === 'list') {
    const elementShape =
      a.elementShape && a.elementShape === b.elementShape ? a.elementShape : 'unknown';
    return { shape: 'list', elementShape };
  }
  if (isMatrixLike(as)) {
    const dims = sameDims(a.dims, b.dims) ? a.dims : null;
    return { shape: as, ...(dims ? { dims } : {}) };
  }
  return { shape: as };
}

function precedence(node) {
  if (node.type === 'Binary') {
    if (node.op === '+' || node.op === '-') return 1;
    if (node.op === '*' || node.op === '/' || node.op === '%') return 2;
    if (node.op === '^') return 4;
    return 5;
  }
  if (node.type === 'Unary') return 3;
  return 5;
}

const CONSTANT_VALUES = new Map([
  ['pi', Math.PI],
  ['tau', Math.PI * 2],
  ['e', Math.E],
]);

function clampByte(value) {
  return Math.max(0, Math.min(255, Math.round(value)));
}

function makeColorNode(r, g, b, loc) {
  const red = clampByte(r);
  const green = clampByte(g);
  const blue = clampByte(b);
  const hex = `#${[red, green, blue].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
  return { type: 'Color', r: red, g: green, b: blue, hex, loc };
}

function blendColorNodes(a, b, t, loc) {
  const mix = (x, y) => x * (1 - t) + y * t;
  return makeColorNode(mix(a.r, b.r), mix(a.g, b.g), mix(a.b, b.b), loc);
}

function makeHsvColorNode(h, s, v, loc) {
  const hue = ((h % 360) + 360) % 360;
  const saturation = Math.max(0, Math.min(100, s)) / 100;
  const value = Math.max(0, Math.min(100, v)) / 100;
  const c = value * saturation;
  const hp = hue / 60;
  const x = c * (1 - Math.abs((hp % 2) - 1));
  let r = 0;
  let g = 0;
  let b = 0;
  switch (Math.floor(hp)) {
    case 0:
      r = c;
      g = x;
      break;
    case 1:
      r = x;
      g = c;
      break;
    case 2:
      g = c;
      b = x;
      break;
    case 3:
      g = x;
      b = c;
      break;
    case 4:
      r = x;
      b = c;
      break;
    default:
      r = c;
      b = x;
  }
  const m = value - c;
  return makeColorNode((r + m) * 255, (g + m) * 255, (b + m) * 255, loc);
}

function rgbToHsv(color) {
  const r = color.r / 255;
  const g = color.g / 255;
  const b = color.b / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  if (d !== 0) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return {
    h,
    s: max === 0 ? 0 : (d / max) * 100,
    v: max * 100,
  };
}

function colorHex(r, g, b) {
  return `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

/** Read a numeric leaf from a runtime color spec. */
function colorLeafNumber(leaf) {
  if (!leaf) return null;
  if (leaf.kind === 'const') return Number.isFinite(leaf.value) ? leaf.value : null;
  return Number.isFinite(leaf.initial) ? leaf.initial : null;
}

/** Evaluate a color spec tree to {r,g,b}. Returns null when a value is unknown. */
function evaluateColorSpec(spec, getNumber = colorLeafNumber) {
  if (!spec) return null;
  const num = (leaf) => {
    const value = getNumber(leaf);
    return Number.isFinite(value) ? value : null;
  };
  if (spec.op === 'rgb') {
    const values = spec.channels.map(num);
    if (values.some((v) => v === null)) return null;
    const color = makeColorNode(values[0], values[1], values[2]);
    return { r: color.r, g: color.g, b: color.b };
  }
  if (spec.op === 'hsv') {
    const values = spec.channels.map(num);
    if (values.some((v) => v === null)) return null;
    const color = makeHsvColorNode(values[0], values[1], values[2]);
    return { r: color.r, g: color.g, b: color.b };
  }
  if (spec.op === 'mix') {
    const a = evaluateColorSpec(spec.a, getNumber);
    const b = evaluateColorSpec(spec.b, getNumber);
    const t = num(spec.amount);
    if (!a || !b || t === null) return null;
    const color = blendColorNodes(a, b, t);
    return { r: color.r, g: color.g, b: color.b };
  }
  if (spec.op === 'lighten' || spec.op === 'darken') {
    const color = evaluateColorSpec(spec.color, getNumber);
    const amount = num(spec.amount);
    if (!color || amount === null) return null;
    const target = spec.op === 'lighten' ? makeColorNode(255, 255, 255) : makeColorNode(0, 0, 0);
    const blended = blendColorNodes(color, target, amount);
    return { r: blended.r, g: blended.g, b: blended.b };
  }
  return null;
}

/** Build a color value object from a runtime color spec. */
function dynamicColorNode(spec, loc) {
  const initial = evaluateColorSpec(spec);
  return {
    type: 'Color',
    dynamic: true,
    r: initial ? initial.r : null,
    g: initial ? initial.g : null,
    b: initial ? initial.b : null,
    hex: initial ? colorHex(initial.r, initial.g, initial.b) : null,
    spec,
    loc,
    shape: 'color',
  };
}

function colorToSpec(color) {
  if (color.spec) return color.spec;
  return {
    op: 'rgb',
    channels: [
      { kind: 'const', value: color.r },
      { kind: 'const', value: color.g },
      { kind: 'const', value: color.b },
    ],
  };
}

function formatColorNumber(value) {
  const clean = Object.is(value, -0) ? 0 : value;
  return formatNumber(String(clean), clean);
}

function rgbChannelLatex(leaf) {
  if (leaf.kind === 'const') return formatColorNumber(clampByte(leaf.value));
  return leaf.latex;
}

function hsvHueLatex(leaf) {
  if (leaf.kind === 'const') {
    const hue = ((leaf.value % 360) + 360) % 360;
    return formatColorNumber(hue);
  }
  return leaf.latex;
}

function hsvRatioLatex(leaf) {
  if (leaf.kind === 'const') {
    const clamped = Math.max(0, Math.min(100, leaf.value));
    return formatColorNumber(clamped / 100);
  }
  return `\\frac{${leaf.latex}}{100}`;
}

function wrapColorFactor(latex) {
  if (/^-?\d+(?:\.\d+)?$/.test(latex)) return latex;
  if (/^[A-Za-z](?:_\{[A-Za-z0-9]+\})?$/.test(latex)) return latex;
  return `\\left(${latex}\\right)`;
}

function blendColorChannelLatex(a, b, amount) {
  if (amount.kind === 'const') {
    if (amount.value === 0) return a;
    if (amount.value === 1) return b;
  }
  if (a === b) return a;
  const t = amount.kind === 'const' ? formatColorNumber(amount.value) : wrapColorFactor(amount.latex);
  if (b === '0') return `\\left(1-${t}\\right)\\cdot ${wrapColorFactor(a)}`;
  if (a === '0') return `${t}\\cdot ${wrapColorFactor(b)}`;
  return `\\left(1-${t}\\right)\\cdot ${wrapColorFactor(a)}+${t}\\cdot ${wrapColorFactor(b)}`;
}

/** Numeric red, green, and blue channel expressions for a color spec. */
function colorSpecChannels(spec) {
  if (spec.op === 'rgb') {
    return spec.channels.map(rgbChannelLatex);
  }
  if (spec.op === 'hsv') {
    const color = colorSpecLatex(spec);
    return ['r', 'g', 'b'].map((channel) => `${color}.${channel}`);
  }
  if (spec.op === 'mix') {
    const a = colorSpecChannels(spec.a);
    const b = colorSpecChannels(spec.b);
    return a.map((channel, index) => blendColorChannelLatex(channel, b[index], spec.amount));
  }
  if (spec.op === 'lighten' || spec.op === 'darken') {
    const channels = colorSpecChannels(spec.color);
    const target = spec.op === 'lighten' ? '255' : '0';
    return channels.map((channel) => blendColorChannelLatex(channel, target, spec.amount));
  }
  return ['0', '0', '0'];
}

/** Desmos LaTeX expression for a runtime color spec, using real color functions. */
function colorSpecLatex(spec) {
  if (!spec) return '\\operatorname{rgb}\\left(0,0,0\\right)';
  if (spec.op === 'rgb') {
    return `\\operatorname{rgb}\\left(${spec.channels.map(rgbChannelLatex).join(',')}\\right)`;
  }
  if (spec.op === 'hsv') {
    const [hue, saturation, value] = spec.channels;
    return `\\operatorname{hsv}\\left(${hsvHueLatex(hue)},${hsvRatioLatex(saturation)},${hsvRatioLatex(value)}\\right)`;
  }
  if (spec.op === 'mix' || spec.op === 'lighten' || spec.op === 'darken') {
    return `\\operatorname{rgb}\\left(${colorSpecChannels(spec).join(',')}\\right)`;
  }
  return '\\operatorname{rgb}\\left(0,0,0\\right)';
}

/** Desmos LaTeX expression for a compiled color value. */
function colorValueLatex(color) {
  if (color.spec) return colorSpecLatex(color.spec);
  return `\\operatorname{rgb}\\left(${color.r},${color.g},${color.b}\\right)`;
}

function compareStaticValues(op, left, right) {
  switch (op) {
    case '==': return left === right;
    case '!=': return left !== right;
    case '<': return left < right;
    case '<=': return left <= right;
    case '>': return left > right;
    case '>=': return left >= right;
    default: return false;
  }
}

function staticNumberOf(node) {
  switch (node.type) {
    case 'Num':
      return Number.isFinite(node.value) ? node.value : null;
    case 'Bool':
      return node.value ? 1 : 0;
    case 'Const': {
      if (node.name === 'inf' || node.name === 'infinity') return null;
      const value = CONSTANT_VALUES.get(node.name);
      return Number.isFinite(value) ? value : null;
    }
    case 'Unary': {
      const value = staticNumberOf(node.operand);
      if (value === null) return null;
      return node.op === '-' ? -value : value;
    }
    case 'Not': {
      const value = staticNumberOf(node.expr);
      return value === null ? null : value === 0 ? 1 : 0;
    }
    case 'Binary': {
      const left = staticNumberOf(node.left);
      const right = staticNumberOf(node.right);
      if (left === null || right === null) return null;
      switch (node.op) {
        case '+': return left + right;
        case '-': return left - right;
        case '*': return left * right;
        case '/': return right === 0 ? null : left / right;
        case '%': return right === 0 ? null : left % right;
        case '^': return left ** right;
        default: return null;
      }
    }
    case 'Compare': {
      const left = staticNumberOf(node.left);
      const right = staticNumberOf(node.right);
      if (left === null || right === null) return null;
      return compareStaticValues(node.op, left, right) ? 1 : 0;
    }
    case 'CompareChain': {
      const values = node.operands.map(staticNumberOf);
      if (values.some((value) => value === null)) return null;
      for (let i = 0; i < node.ops.length; i++) {
        if (!compareStaticValues(node.ops[i], values[i], values[i + 1])) return 0;
      }
      return 1;
    }
    case 'Logical': {
      const left = staticNumberOf(node.left);
      const right = staticNumberOf(node.right);
      if (left === null || right === null) return null;
      if (node.op === 'and') return left !== 0 && right !== 0 ? 1 : 0;
      return left !== 0 || right !== 0 ? 1 : 0;
    }
    case 'Var':
      if (node.dynamic) return null;
      return Number.isFinite(node.constant) ? node.constant : null;
    default:
      return null;
  }
}

function initialNumberOf(node) {
  switch (node.type) {
    case 'Num':
      return Number.isFinite(node.value) ? node.value : null;
    case 'Bool':
      return node.value ? 1 : 0;
    case 'Const': {
      if (node.name === 'inf' || node.name === 'infinity') return null;
      const value = CONSTANT_VALUES.get(node.name);
      return Number.isFinite(value) ? value : null;
    }
    case 'Unary': {
      const value = initialNumberOf(node.operand);
      if (value === null) return null;
      return node.op === '-' ? -value : value;
    }
    case 'Binary': {
      const left = initialNumberOf(node.left);
      const right = initialNumberOf(node.right);
      if (left === null || right === null) return null;
      switch (node.op) {
        case '+': return left + right;
        case '-': return left - right;
        case '*': return left * right;
        case '/': return right === 0 ? null : left / right;
        case '%': return right === 0 ? null : left % right;
        case '^': return left ** right;
        default: return null;
      }
    }
    case 'Var':
      if (Number.isFinite(node.initialConstant)) return node.initialConstant;
      return Number.isFinite(node.constant) ? node.constant : null;
    default:
      return null;
  }
}

// Canonical grid settings and the names accepted for them.
const GRID_ALIASES = new Map([
  ['left', 'left'],
  ['xmin', 'left'],
  ['startx', 'left'],
  ['right', 'right'],
  ['xmax', 'right'],
  ['endx', 'right'],
  ['bottom', 'bottom'],
  ['ymin', 'bottom'],
  ['starty', 'bottom'],
  ['top', 'top'],
  ['ymax', 'top'],
  ['endy', 'top'],
  ['zoom', 'zoom'],
  ['aspect', 'aspect'],
  ['showgrid', 'showGrid'],
  ['graphpaper', 'showGrid'],
  ['xaxis', 'xAxis'],
  ['showxaxis', 'xAxis'],
  ['yaxis', 'yAxis'],
  ['showyaxis', 'yAxis'],
  ['arrows', 'arrows'],
]);

const GRID_BOUND_DEFAULTS = { left: -10, right: 10, bottom: -10, top: 10, zoom: 1 };
const GRID_NUMERIC_KEYS = new Set(['left', 'right', 'bottom', 'top', 'zoom', 'aspect']);
const GRID_BOOLEAN_KEYS = new Set(['showGrid', 'xAxis', 'yAxis']);

function normalizeGridKey(key) {
  return GRID_ALIASES.get(String(key).toLowerCase()) || null;
}

/** Numbers become plain decimals or a clean a·10^b expression. */
export function formatNumber(raw, value = Number(raw)) {
  const s = String(value);
  if (!/[eE]/.test(s)) return s;
  const [mantissa, expPart] = s.toLowerCase().split('e');
  const exp = Number(expPart);
  if (mantissa === '1') return `10^{${exp}}`;
  if (mantissa === '-1') return `-10^{${exp}}`;
  return `${mantissa}\\cdot 10^{${exp}}`;
}

// ----------------------------------------------------------------- compiler

export class Compiler {
  constructor(source = '') {
    this.source = String(source);
    /** Top-level source names: let values and functions. */
    this.globals = new Map();
    /** Every Desmos identifier (global variable, function, helper) handed out. */
    this.usedDesmos = new Set();
    this.lines = [];
    this.currentFunction = null;
    this.localId = 0;
    /** Tick loops collected from `tick` statements, finalized after all statements. */
    this.tickLoops = [];
    this.tickLoopNames = new Map();
    this.tickLoopCounter = 0;
    this.updatedByTick = new Map();
    /** Public ticker description for the compiled result, or null when there is none. */
    this.ticker = null;
    /** Named click actions collected from `action` statements. */
    this.actions = new Map();
    this.actionNames = new Map();
    this.actionList = [];
    /** Named update blocks collected from `update` statements. */
    this.updateBlocks = new Map();
    /** Named shape blocks collected from `shape` statements. */
    this.shapes = new Map();
    /** Names updated by any tick loop or click action (pre-scanned so dynamic values are known early). */
    this.tickUpdatedNames = new Set();
    this.tickUpdatedGridProps = new Set();
    /** Grid settings compiled from a `grid { ... }` statement. */
    this.grid = null;
    this.gridNodes = new Map();
    this.gridHiddenVars = new Map();
    this.gridSourceLine = null;
    /** Plot styles that came directly from a color variable (patched by tick color updates). */
    this.colorLinkLines = [];
    /** Final color expression of color variables updated by a tick loop. */
    this.tickColorUpdates = new Map();
    this.tickColorGuard = null;
    /** Hidden tick state for grid/color values resolved inside tick loops. */
    this.tickGridState = new Map();
    /** Debug log entries collected from `log` statements. */
    this.logs = [];
  }

  // -------------------------------------------------------------- names/IDs

  error(message, loc, code = 'E_SEMANTIC') {
    throw new DesmoError(message, loc, code);
  }

  sanitizeSubscript(name) {
    const parts = String(name).split('_').filter(Boolean);
    let s = parts.map((p, i) => (i === 0 ? p : p[0].toUpperCase() + p.slice(1))).join('');
    if (!s) s = 'x';
    return s;
  }

  /** Preferred Desmos identifier for a source name. */
  preferredName(name) {
    if (name.length === 1) return name;
    return `${name[0]}_{${this.sanitizeSubscript(name)}}`;
  }

  withSuffix(preferred, n) {
    if (/^[A-Za-z]_\{[A-Za-z0-9]+\}$/.test(preferred)) return preferred.replace(/\}$/, `${n}}`);
    if (/^[A-Za-z]$/.test(preferred)) return `${preferred}_{${n}}`;
    return `${preferred}${n}`;
  }

  /** Return an unused name, and reserve it in `used`. */
  freshName(preferred, used) {
    if (!used.has(preferred)) {
      used.add(preferred);
      return preferred;
    }
    for (let n = 2; ; n++) {
      const candidate = this.withSuffix(preferred, n);
      if (!used.has(candidate)) {
        used.add(candidate);
        return candidate;
      }
    }
  }

  allocateGlobal(preferred) {
    return this.freshName(preferred, this.usedDesmos);
  }

  checkNameFormat(name, loc, what = 'name') {
    if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(name)) {
      this.error(
        `The ${what} '${name}' must start with a letter and contain only letters, digits, and underscores.`,
        loc,
        'E_NAME',
      );
    }
  }

  checkNotReserved(name, loc, what = 'name') {
    if (name === 'dt') {
      this.error("'dt' is a ticker value, so it cannot be used as a name.", loc, 'E_NAME');
    }
    const article = /^[aeiou]/i.test(what) ? 'an' : 'a';
    if (BUILTIN_CONSTANTS.has(name)) {
      this.error(`'${name}' is built-in, so it cannot be used as ${article} ${what}.`, loc, 'E_NAME');
    }
    if (RESERVED_BUILTIN_NAMES.has(name)) {
      this.error(`'${name}' is built-in, so it cannot be used as ${article} ${what}.`, loc, 'E_NAME');
    }
  }

  validateGlobalName(name, loc, what) {
    this.checkNameFormat(name, loc, what);
    if (name === 'x' || name === 'y') {
      this.error(
        `'${name}' is reserved for the graph axes. Choose another ${what}.`,
        loc,
        'E_NAME',
      );
    }
    this.checkNotReserved(name, loc, what);
    if (this.globals.has(name)) {
      const prev = this.globals.get(name);
      this.error(`'${name}' is already defined on line ${prev.sourceLine}. Choose a different name.`, loc, 'E_NAME');
    }
    if (this.actionNames.has(name)) {
      this.error(`'${name}' is already an action name on line ${this.actionNames.get(name)}. Choose a different name.`, loc, 'E_NAME');
    }
    if (this.updateBlocks.has(name)) {
      const prev = this.updateBlocks.get(name);
      this.error(`'${name}' is already an update block name on line ${prev.sourceLine}. Choose a different name.`, loc, 'E_NAME');
    }
    if (this.shapes.has(name)) {
      const prev = this.shapes.get(name);
      this.error(`'${name}' is already a shape name on line ${prev.sourceLine}. Choose a different name.`, loc, 'E_NAME');
    }
  }

  // ------------------------------------------------------------- statements

  scanTickUpdates(ast) {
    const blocks = new Map();
    const addUpdated = (name) => {
      if (name) this.tickUpdatedNames.add(name);
    };
    for (const stmt of ast.statements) {
      if (stmt.type === 'UpdateBlockStmt') {
        blocks.set(stmt.name, stmt);
        continue;
      }
      if (stmt.type !== 'TickStmt' && stmt.type !== 'ActionStmt') continue;
      for (const inner of stmt.body) {
        if (inner.type === 'UpdateStmt' || inner.type === 'IndexAssignStmt') {
          addUpdated(inner.name);
        } else if (inner.type === 'CallStmt') {
          const block = blocks.get(inner.name);
          if (block) {
            for (const step of block.body) {
              if (step.type === 'UpdateStmt' || step.type === 'IndexAssignStmt') addUpdated(step.name);
            }
          }
        } else if (stmt.type === 'TickStmt' && inner.type === 'GridUpdateStmt') {
          const canonical = normalizeGridKey(inner.property);
          if (canonical) this.tickUpdatedGridProps.add(canonical);
        }
      }
    }
  }

  compileProgram(ast) {
    this.scanTickUpdates(ast);
    for (const stmt of ast.statements) {
      if (stmt.type === 'LetStmt') this.compileTopLet(stmt);
      else if (stmt.type === 'FnStmt') this.compileFn(stmt);
      else if (stmt.type === 'ShapeStmt') this.compileShape(stmt);
      else if (stmt.type === 'PlotStmt') this.compilePlot(stmt);
      else if (stmt.type === 'TickStmt') this.compileTick(stmt);
      else if (stmt.type === 'ActionStmt') this.compileAction(stmt);
      else if (stmt.type === 'UpdateBlockStmt') this.compileUpdateBlock(stmt);
      else if (stmt.type === 'GridStmt') this.compileGrid(stmt);
      else if (stmt.type === 'IndexAssignStmt') this.compileTopIndexAssign(stmt);
      else if (stmt.type === 'CallStmt') this.compileTopCall(stmt);
      else if (stmt.type === 'LogStmt') {
        this.compileLog(stmt, { env: null, allowGraphVars: false, inFunction: false });
      } else this.error(`Unknown statement '${stmt.type}'.`, stmt.loc);
    }
    this.finalizeTicker();
    this.finalizeColorLinks();
    return this.lines;
  }

  compileTopLet(stmt) {
    // A bare assignment can edit an existing color, matrix, or vector variable,
    // just like a regular assignment updates a value in a tick loop.
    if (stmt.bare && this.globals.has(stmt.name)) {
      const previous = this.globals.get(stmt.name);
      if (previous.kind === 'color') {
        const value = this.resolveExpr(stmt.value, { env: null, allowGraphVars: false });
        if (value.type !== 'Color') {
          this.error(
            `'${stmt.name}' is a color, so it can only be assigned another color.`,
            stmt.value.loc ?? stmt.loc,
            'E_COLOR',
          );
        }
        previous.color = this.colorData(value);
        const desmos = this.allocateGlobal(this.preferredName(stmt.name));
        previous.desmos = desmos;
        this.lines.push({
          latex: `${desmos}=${colorValueLatex(value)}`,
          kind: 'let',
          sourceLine: stmt.loc.line,
          note: `edit ${stmt.name}`,
        });
        return;
      }
      if (previous.kind === 'let' && isMatrixLike(previous.shape)) {
        const value = this.resolveExpr(stmt.value, { env: null, allowGraphVars: false });
        this.checkMatrixValueForVar(previous, value, stmt.value.loc ?? stmt.loc, 'assign');
        const desmos = this.allocateGlobal(this.preferredName(stmt.name));
        const latex = this.emit(value);
        previous.desmos = desmos;
        previous.shape = value.shape;
        previous.dims = value.dims || previous.dims || null;
        this.lines.push({
          latex: `${desmos}=${latex}`,
          kind: 'let',
          sourceLine: stmt.loc.line,
          note: `edit ${stmt.name}`,
        });
        return;
      }
    }

    this.validateGlobalName(stmt.name, stmt.nameLoc, 'variable name');
    const value = this.resolveExpr(stmt.value, { env: null, allowGraphVars: false });

    if (value.type === 'Color') {
      const desmos = this.allocateGlobal(this.preferredName(stmt.name));
      this.globals.set(stmt.name, {
        kind: 'color',
        name: stmt.name,
        desmos,
        color: this.colorData(value),
        sourceLine: stmt.loc.line,
      });
      this.lines.push({
        latex: `${desmos}=${colorValueLatex(value)}`,
        kind: 'let',
        sourceLine: stmt.loc.line,
        note: `let ${stmt.name}`,
      });
      return;
    }

    const latex = this.emit(value);
    const desmos = this.allocateGlobal(this.preferredName(stmt.name));
    const constant = this.resolvedConstantNumber(value);
    const initial = this.staticLogValue(value);
    const symbol = {
      kind: 'let',
      name: stmt.name,
      desmos,
      shape: value.shape || 'unknown',
      ...(isMatrixLike(value.shape) && value.dims ? { dims: value.dims } : {}),
      ...(initial !== undefined ? { initial } : {}),
      constant: Number.isFinite(constant) ? constant : null,
      sourceLine: stmt.loc.line,
    };
    this.globals.set(stmt.name, symbol);
    this.lines.push({
      latex: `${desmos}=${latex}`,
      kind: 'let',
      sourceLine: stmt.loc.line,
      note: `let ${stmt.name}`,
    });
  }

  colorData(value) {
    return {
      r: value.r,
      g: value.g,
      b: value.b,
      hex: value.hex,
      dynamic: Boolean(value.dynamic),
      ...(value.spec ? { spec: value.spec } : {}),
    };
  }

  resolvedConstantNumber(node) {
    switch (node.type) {
      case 'Num':
        return node.value;
      case 'Bool':
        return node.value ? 1 : 0;
      case 'Unary': {
        const operand = this.resolvedConstantNumber(node.operand);
        if (operand === null) return null;
        return node.op === '-' ? -operand : operand;
      }
      case 'Binary': {
        const left = this.resolvedConstantNumber(node.left);
        const right = this.resolvedConstantNumber(node.right);
        if (left === null || right === null) return null;
        let result;
        switch (node.op) {
          case '+': result = left + right; break;
          case '-': result = left - right; break;
          case '*': result = left * right; break;
          case '/': result = left / right; break;
          case '%': result = left % right; break;
          case '^': result = left ** right; break;
          default: return null;
        }
        return Number.isFinite(result) ? result : null;
      }
      default:
        return null;
    }
  }

  checkMatrixValueForVar(symbol, value, loc, action = 'assign') {
    const wants = symbol.shape;
    const gotColor = value.type === 'Color';
    if (gotColor || value.shape !== wants) {
      const expected = shapeLabel(wants, symbol.dims);
      const got = gotColor ? 'a color' : shapeLabel(value.shape, value.dims);
      this.error(
        `'${symbol.name}' is ${expected}, so it can only be ${action === 'assign' ? 'assigned' : 'updated with'} ${expected}; got ${got}.`,
        loc,
        'E_MATRIX',
      );
    }
    if (symbol.dims && value.dims && !sameDims(symbol.dims, value.dims)) {
      const want =
        wants === 'vector'
          ? `a vector of length ${symbol.dims.rows}`
          : `a ${dimsText(symbol.dims)} matrix`;
      this.error(
        `'${symbol.name}' is a ${wants === 'vector' ? 'vector' : 'matrix'} with size ${dimsText(symbol.dims)}; assign ${want}.`,
        loc,
        'E_MATRIX',
      );
    }
  }

  matrixVarNode(symbol, loc) {
    return {
      type: 'Var',
      desmos: symbol.desmos,
      name: symbol.name,
      shape: symbol.shape,
      ...(symbol.dims ? { dims: symbol.dims } : {}),
      loc,
    };
  }

  numNode(value, loc) {
    return { type: 'Num', raw: String(value), value, loc, shape: 'number' };
  }

  checkCellValue(value, loc, label = 'Matrix entry') {
    if (value.type === 'Color' || (value.shape !== 'number' && value.shape !== 'unknown')) {
      this.error(
        `${label} needs a number, but got ${value.type === 'Color' ? 'a color' : shapeLabel(value.shape, value.dims)}.`,
        loc,
        'E_MATRIX',
      );
    }
  }

  checkIndexValue(node, idx, limit, label, loc) {
    const staticValue = staticNumberOf(node);
    if (staticValue === null) return null;
    if (!Number.isInteger(staticValue)) {
      this.error(`${label} must be a whole number, but got ${staticValue}.`, loc, 'E_MATRIX');
    }
    if (staticValue < 1 || staticValue > limit) {
      this.error(
        `${label} ${staticValue} is outside 1..${limit} for this ${limit === 1 ? 'vector' : 'matrix'} dimension.`,
        loc,
        'E_MATRIX',
      );
    }
    return staticValue;
  }

  matrixCellRef(base, shape, r, c, loc) {
    if (base.type === 'Matrix') return base.rows[r - 1][c - 1];
    if (shape === 'vector') {
      return {
        type: 'Index',
        target: base,
        index: this.numNode(r, loc),
        vector: true,
        loc,
        shape: 'number',
      };
    }
    return {
      type: 'Index',
      target: base,
      index: this.numNode(r, loc),
      index2: this.numNode(c, loc),
      loc,
      shape: 'number',
    };
  }

  buildEditedMatrix(base, shape, dims, rowIndex, colIndex, value, loc) {
    const staticRow = this.checkIndexValue(
      rowIndex,
      0,
      dims.rows,
      shape === 'vector' ? 'Vector index' : 'Row index',
      rowIndex.loc ?? loc,
    );
    const staticCol =
      shape === 'vector'
        ? 1
        : this.checkIndexValue(colIndex, 0, dims.cols, 'Column index', colIndex.loc ?? loc);
    const rows = [];
    for (let r = 1; r <= dims.rows; r++) {
      const row = [];
      for (let c = 1; c <= dims.cols; c++) {
        const oldCell = this.matrixCellRef(base, shape, r, c, loc);
        let possible = true;
        const conditions = [];
        if (staticRow !== null) {
          if (staticRow !== r) possible = false;
        } else {
          conditions.push({
            type: 'Compare',
            op: '==',
            left: rowIndex,
            right: this.numNode(r, rowIndex.loc ?? loc),
            loc: rowIndex.loc ?? loc,
            shape: 'number',
          });
        }
        if (shape !== 'vector') {
          if (staticCol !== null) {
            if (staticCol !== c) possible = false;
          } else {
            conditions.push({
              type: 'Compare',
              op: '==',
              left: colIndex,
              right: this.numNode(c, colIndex.loc ?? loc),
              loc: colIndex.loc ?? loc,
              shape: 'number',
            });
          }
        }
        if (!possible) {
          row.push(oldCell);
        } else if (conditions.length === 0) {
          row.push(value);
        } else {
          let cond = conditions[0];
          for (let i = 1; i < conditions.length; i++) {
            cond = { type: 'Logical', op: 'and', left: cond, right: conditions[i], loc, shape: 'number' };
          }
          row.push({ type: 'If', cond, then: value, else: oldCell, loc, shape: 'number' });
        }
      }
      rows.push(row);
    }
    return {
      type: 'Matrix',
      rows,
      vector: shape === 'vector',
      loc,
      shape,
      dims: { rows: dims.rows, cols: dims.cols },
    };
  }

  compileShape(stmt) {
    const name = stmt.name;
    this.checkNameFormat(name, stmt.nameLoc, 'shape name');
    if (name === 'x' || name === 'y') {
      this.error(`'${name}' is reserved for the graph axes. Choose another shape name.`, stmt.nameLoc, 'E_NAME');
    }
    this.checkNotReserved(name, stmt.nameLoc, 'shape name');
    if (this.globals.has(name)) {
      const prev = this.globals.get(name);
      this.error(`'${name}' is already defined on line ${prev.sourceLine}. Choose a different shape name.`, stmt.nameLoc, 'E_NAME');
    }
    if (this.actionNames.has(name)) {
      this.error(`Action '${name}' is already defined on line ${this.actionNames.get(name)}. Choose a different shape name.`, stmt.nameLoc, 'E_NAME');
    }
    if (this.updateBlocks.has(name)) {
      const prev = this.updateBlocks.get(name);
      this.error(`Update block '${name}' is already defined on line ${prev.sourceLine}. Choose a different shape name.`, stmt.nameLoc, 'E_NAME');
    }
    if (this.shapes.has(name)) {
      const prev = this.shapes.get(name);
      this.error(`Shape '${name}' is already defined on line ${prev.sourceLine}. Choose a different name.`, stmt.nameLoc, 'E_NAME');
    }

    const seen = new Map();
    for (const p of stmt.params) {
      this.checkNameFormat(p.name, p.loc, 'shape parameter name');
      this.checkNotReserved(p.name, p.loc, 'shape parameter name');
      if (seen.has(p.name)) {
        this.error(
          `Shape parameter '${p.name}' is repeated. Each parameter needs a different name. (First used on column ${seen.get(p.name)}.)`,
          p.loc,
          'E_NAME',
        );
      }
      seen.set(p.name, p.loc.col);
    }

    this.shapes.set(name, {
      name,
      params: stmt.params,
      body: stmt.body,
      sourceLine: stmt.loc.line,
      loc: stmt.loc,
    });
  }

  compileShapeCall(stmt, shape, options = {}) {
    const callerEnv = options.env || null;
    const stack = options.stack || [];
    if (stack.includes(shape.name)) {
      const chain = [...stack, shape.name].join(' -> ');
      this.error(
        `Shape '${shape.name}' cannot call itself, directly or through other shapes (${chain}).`,
        stmt.loc,
        'E_RECURSION',
      );
    }
    const args = stmt.args || [];
    if (args.length !== shape.params.length) {
      const paramText = shape.params.map((p) => p.name).join(', ');
      const wanted = shape.params.length === 1 ? '1 parameter' : `${shape.params.length} parameters`;
      this.error(
        `Shape '${shape.name}' expects ${wanted} (${shape.name}(${paramText})), but got ${args.length} argument${args.length === 1 ? '' : 's'}.`,
        stmt.loc,
        'E_ARITY',
      );
    }

    const callerCtx = { env: callerEnv, allowGraphVars: false, inFunction: false };
    const values = args.map((arg) => this.resolveExpr(arg, callerCtx));
    let env = null;
    for (let i = 0; i < shape.params.length; i++) {
      const param = shape.params[i];
      const value = values[i];
      env = extendEnv(env, param.name, {
        kind: 'shapeParam',
        name: param.name,
        node: value,
        shape: value.shape || 'unknown',
        ...(value.dims ? { dims: value.dims } : {}),
      });
    }

    const nextStack = [...stack, shape.name];
    for (const bodyStmt of shape.body) {
      if (bodyStmt.type === 'PlotStmt') {
        this.compilePlot(bodyStmt, { env });
      } else if (bodyStmt.type === 'CallStmt') {
        this.compileShapeBodyCall(bodyStmt, env, nextStack);
      } else {
        this.error(
          `Internal compiler error: unknown shape statement '${bodyStmt.type}'.`,
          bodyStmt.loc,
          'E_INTERNAL',
        );
      }
    }
  }

  compileShapeBodyCall(stmt, env, stack) {
    if (this.shapes.has(stmt.name)) {
      this.compileShapeCall(stmt, this.shapes.get(stmt.name), { env, stack });
      return;
    }
    if (this.updateBlocks.has(stmt.name)) {
      this.error(
        `Update block '${stmt.name}' cannot be called inside a shape. Only shapes can be called inside a shape block.`,
        stmt.nameLoc ?? stmt.loc,
        'E_UPDATE',
      );
    }
    const hint = suggestName(stmt.name, this.shapes.keys());
    this.error(
      `I don't know a shape called '${stmt.name}'.${hint}${hint ? '' : ` Define it with 'shape ${stmt.name}(...) { ... }' before calling it.`}`,
      stmt.nameLoc ?? stmt.loc,
      'E_UPDATE',
    );
  }

  compileTopCall(stmt) {
    if (this.shapes.has(stmt.name)) {
      this.compileShapeCall(stmt, this.shapes.get(stmt.name));
      return;
    }
    const callArgs = stmt.args || [];
    if (callArgs.length > 0) {
      if (this.updateBlocks.has(stmt.name)) {
        this.error(
          `Update blocks do not take arguments. Call '${stmt.name}' with empty parentheses, like ${stmt.name}().`,
          stmt.nameLoc ?? stmt.loc,
          'E_ARITY',
        );
      }
      const shapeHint = suggestName(stmt.name, this.shapes.keys());
      const updateHint = suggestName(stmt.name, this.updateBlocks.keys());
      const hint = shapeHint || updateHint;
      this.error(
        `I don't know a shape called '${stmt.name}'.${hint}${hint ? '' : ` Define it with 'shape ${stmt.name}(...) { ... }' before calling it.`}`,
        stmt.nameLoc ?? stmt.loc,
        'E_UPDATE',
      );
    }
    const ctx = {
      env: null,
      allowGraphVars: false,
      inFunction: false,
      inTick: true,
      topCall: true,
      skipTickConflict: true,
      tickLocals: new Map(),
      tickState: new Map(),
      tickColorState: new Map(),
      gridState: new Map(),
    };
    const state = { touched: [], seenTouched: new Set() };
    this.applyUpdateCall(stmt, ctx, state);
    for (const name of state.touched) {
      const symbol = this.globals.get(name);
      const expr = ctx.tickState.get(name);
      const desmos = this.allocateGlobal(this.preferredName(name));
      const latex = this.emit(expr);
      const initial = this.staticLogValue(expr);
      symbol.desmos = desmos;
      if (expr.shape) symbol.shape = expr.shape;
      if (isMatrixLike(expr.shape)) symbol.dims = expr.dims || symbol.dims || null;
      else delete symbol.dims;
      if (typeof initial === 'number' && Number.isFinite(initial)) symbol.constant = initial;
      else symbol.constant = null;
      if (initial !== undefined) symbol.initial = initial;
      else delete symbol.initial;
      this.lines.push({
        latex: `${desmos}=${latex}`,
        kind: 'let',
        sourceLine: stmt.loc.line,
        note: `update ${stmt.name}`,
      });
    }
  }

  compileTopIndexAssign(stmt) {
    const symbol = this.globals.get(stmt.name);
    if (!symbol) {
      this.error(
        `Cannot edit an element of '${stmt.name}' because it is not a top-level variable. Define it first with 'let ${stmt.name} = ...'.`,
        stmt.nameLoc ?? stmt.loc,
        'E_UNDEFINED',
      );
    }
    if (symbol.kind === 'fn') {
      this.error(`'${stmt.name}' is a function, so its elements cannot be edited.`, stmt.nameLoc ?? stmt.loc, 'E_MATRIX');
    }
    if (symbol.kind === 'color') {
      this.error(`'${stmt.name}' is a color, so its elements cannot be edited by index.`, stmt.nameLoc ?? stmt.loc, 'E_MATRIX');
    }
    if (!isMatrixLike(symbol.shape)) {
      this.error(
        `'${stmt.name}' is ${shapeLabel(symbol.shape, symbol.dims)}, so its elements cannot be edited. Only matrices and vectors can be edited by index.`,
        stmt.nameLoc ?? stmt.loc,
        'E_MATRIX',
      );
    }
    if (!symbol.dims) {
      this.error(
        `'${stmt.name}' has no known size, so its elements cannot be edited. Define it from a matrix literal or vector(...).`,
        stmt.nameLoc ?? stmt.loc,
        'E_MATRIX',
      );
    }
    if (symbol.shape === 'matrix' && !stmt.index2) {
      this.error(
        `'${stmt.name}' is a matrix, so editing an element needs a row and column: ${stmt.name}[row, col] = value.`,
        stmt.loc,
        'E_MATRIX',
      );
    }
    if (symbol.shape === 'vector' && stmt.index2) {
      this.error(
        `'${stmt.name}' is a vector, so it has one index: ${stmt.name}[i] = value.`,
        stmt.loc,
        'E_MATRIX',
      );
    }
    const ctx = { env: null, allowGraphVars: false, inFunction: false };
    const rowIndex = this.resolveMatrixIndex(stmt.index, ctx, symbol.shape === 'vector' ? 'Vector index' : 'Row index');
    const colIndex = stmt.index2
      ? this.resolveMatrixIndex(stmt.index2, ctx, 'Column index')
      : null;
    const value = this.resolveExpr(stmt.value, ctx);
    this.checkCellValue(value, stmt.value.loc ?? stmt.loc);
    const base = this.matrixVarNode(symbol, stmt.loc);
    const updated = this.buildEditedMatrix(
      base,
      symbol.shape,
      symbol.dims,
      rowIndex,
      colIndex,
      value,
      stmt.loc,
    );
    const desmos = this.allocateGlobal(this.preferredName(stmt.name));
    symbol.desmos = desmos;
    symbol.shape = updated.shape;
    symbol.dims = updated.dims;
    this.lines.push({
      latex: `${desmos}=${this.emit(updated)}`,
      kind: 'let',
      sourceLine: stmt.loc.line,
      note: `edit ${stmt.name}[...]`,
    });
  }

  resolveMatrixIndex(node, ctx, label) {
    const resolved = this.resolveExpr(node, ctx);
    if (resolved.type === 'Color' || (resolved.shape !== 'number' && resolved.shape !== 'unknown')) {
      this.error(
        `${label} needs a number, but got ${resolved.type === 'Color' ? 'a color' : shapeLabel(resolved.shape, resolved.dims)}.`,
        node.loc ?? {},
        'E_MATRIX',
      );
    }
    return resolved;
  }

  compileGrid(stmt) {
    if (this.grid) {
      this.error(`A grid is already defined on line ${this.gridSourceLine}. Only one grid block is allowed.`, stmt.loc, 'E_GRID');
    }
    if (stmt.options.length === 0) return;
    const gridCtx = { env: null, allowGraphVars: false, inFunction: false };
    const raw = new Map();

    const addOption = (key, keyLoc, valueAst, loc) => {
      const canonical = normalizeGridKey(key);
      if (!canonical) {
        this.error(
          `Unknown grid option '${key}'. Use xMin/xMax, yMin/yMax, zoom, aspect, showGrid, xAxis, yAxis, or arrows.`,
          keyLoc,
          'E_GRID',
        );
      }
      if (raw.has(canonical)) {
        this.error(`Grid option '${key}' is set more than once.`, keyLoc, 'E_GRID');
      }
      raw.set(canonical, { key, keyLoc, valueAst, loc });
    };

    for (const option of stmt.options) {
      const key = option.key;
      const lower = key.toLowerCase();
      if (lower === 'x' || lower === 'y') {
        const value = option.value;
        if (value.type !== 'Range') {
          this.error(`Grid option '${key}' needs a range like -10..10.`, value.loc ?? option.loc, 'E_GRID');
        }
        if (value.step) {
          this.error(`Grid option '${key}' cannot have a step.`, value.step.loc ?? option.loc, 'E_GRID');
        }
        const first = lower === 'x' ? 'left' : 'bottom';
        const second = lower === 'x' ? 'right' : 'top';
        addOption(first, option.keyLoc, value.start, option.loc);
        addOption(second, option.keyLoc, value.end, option.loc);
        continue;
      }
      addOption(key, option.keyLoc, option.value, option.loc);
    }

    for (const [first, second, label] of [
      ['left', 'right', 'x'],
      ['bottom', 'top', 'y'],
    ]) {
      const hasFirst = raw.has(first);
      const hasSecond = raw.has(second);
      if (hasFirst !== hasSecond) {
        const entry = hasFirst ? raw.get(first) : raw.get(second);
        const missing = hasFirst ? second : first;
        this.error(
          `Grid ${label} bounds need both sides. Set '${missing}' too.`,
          entry.keyLoc,
          'E_GRID',
        );
      }
    }

    const options = {};
    const helpers = [];
    const ensureHidden = (prop, initialNode, role = null) => {
      let desmos = this.gridHiddenVars.get(prop);
      if (!desmos) {
        const suffix = `${prop[0].toUpperCase()}${prop.slice(1)}`;
        desmos = this.allocateGlobal(this.preferredName(`grid${suffix}`));
        this.gridHiddenVars.set(prop, desmos);
        const helper = { desmos, latex: `${desmos}=${this.emit(initialNode)}` };
        if (role) helper.role = role;
        helpers.push(helper);
      }
      return desmos;
    };

    const properties = new Set([...raw.keys(), ...this.tickUpdatedGridProps]);
    for (const prop of properties) {
      const entry = raw.get(prop);
      const tickUpdated = this.tickUpdatedGridProps.has(prop);
      if (!entry && !tickUpdated) continue;
      const loc = entry?.loc ?? stmt.loc;
      if (
        prop === 'aspect' &&
        entry &&
        entry.valueAst.type === 'Identifier' &&
        ['actual', 'auto'].includes(entry.valueAst.name.toLowerCase())
      ) {
        if (tickUpdated) {
          this.error(
            'grid.aspect is read-only when aspect = actual.',
            entry.valueAst.loc ?? loc,
            'E_GRID',
          );
        }
        const initial = 1;
        const desmos = ensureHidden(
          'aspect',
          this.makeNumNode(initial, entry.valueAst.loc ?? loc),
          'aspect',
        );
        const variable = {
          type: 'Var',
          desmos,
          name: 'grid.aspect',
          loc: entry.valueAst.loc ?? loc,
          shape: 'number',
          dynamic: true,
          constant: initial,
          initialConstant: initial,
        };
        this.gridNodes.set('aspect', variable);
        options.aspect = { actual: true, latex: desmos, initial };
        continue;
      }
      if (GRID_NUMERIC_KEYS.has(prop)) {
        let node;
        if (entry) {
          node = this.resolveExpr(entry.valueAst, gridCtx);
          if (node.type === 'Color' || (node.shape && node.shape !== 'number' && node.shape !== 'unknown')) {
            this.error(`Grid option '${entry.key}' needs a number.`, entry.valueAst.loc ?? loc, 'E_GRID');
          }
        } else {
          const fallback = GRID_BOUND_DEFAULTS[prop] ?? 1;
          node = this.makeNumNode(fallback, loc);
        }
        const staticValue = staticNumberOf(node);
        const initialValue = initialNumberOf(node);
        const initial = Number.isFinite(initialValue) ? initialValue : null;
        if (tickUpdated) {
          const desmos = ensureHidden(prop, node);
          const variable = {
            type: 'Var',
            desmos,
            name: `grid.${prop}`,
            loc: node.loc ?? loc,
            shape: 'number',
            dynamic: true,
            constant: initial,
            initialConstant: initial,
          };
          this.gridNodes.set(prop, variable);
          options[prop] = { dynamic: true, latex: desmos, initial };
        } else if (staticValue !== null) {
          const constantNode = this.makeNumNode(staticValue, node.loc ?? loc);
          this.gridNodes.set(prop, constantNode);
          options[prop] = { value: staticValue };
        } else {
          this.gridNodes.set(prop, node);
          options[prop] = { dynamic: true, latex: this.emit(node), initial };
        }
        continue;
      }

      if (GRID_BOOLEAN_KEYS.has(prop) || prop === 'arrows') {
        if (prop === 'arrows' && entry && entry.valueAst.type === 'Identifier') {
          const modeName = entry.valueAst.name.toLowerCase();
          if (modeName === 'none' || modeName === 'positive' || modeName === 'both') {
            options.arrows = { mode: modeName.toUpperCase() };
            this.gridNodes.set('arrows', this.makeNumNode(modeName === 'none' ? 0 : 1, entry.valueAst.loc ?? loc));
            continue;
          }
          this.error(
            "Grid arrows must be true, false, none, positive, or both.",
            entry.valueAst.loc ?? loc,
            'E_GRID',
          );
        }
        let node;
        if (entry && entry.valueAst.type === 'Bool') {
          node = { type: 'Bool', value: entry.valueAst.value, loc: entry.valueAst.loc ?? loc, shape: 'number' };
        } else if (entry) {
          node = this.resolveExpr(entry.valueAst, gridCtx);
          if (node.type === 'Color' || (node.shape && node.shape !== 'number' && node.shape !== 'unknown')) {
            this.error(`Grid option '${entry.key}' needs true or false.`, entry.valueAst.loc ?? loc, 'E_GRID');
          }
        } else {
          node = { type: 'Bool', value: prop === 'arrows' ? false : true, loc, shape: 'number' };
        }
        const staticNumberValue = staticNumberOf(node);
        const initialNumberValue = initialNumberOf(node);
        const initialBool =
          initialNumberValue === null ? null : initialNumberValue !== 0;
        if (tickUpdated) {
          const initialNode =
            initialBool === null ? node : this.makeNumNode(initialBool ? 1 : 0, node.loc ?? loc);
          const desmos = ensureHidden(prop, initialNode);
          const variable = {
            type: 'Var',
            desmos,
            name: `grid.${prop}`,
            loc: node.loc ?? loc,
            shape: 'number',
            dynamic: true,
            constant: initialBool === null ? null : initialBool ? 1 : 0,
            initialConstant: initialBool === null ? null : initialBool ? 1 : 0,
          };
          this.gridNodes.set(prop, variable);
          options[prop] = { dynamic: true, latex: desmos, initial: initialBool };
        } else if (staticNumberValue !== null) {
          const boolValue = staticNumberValue !== 0;
          this.gridNodes.set(prop, this.makeNumNode(boolValue ? 1 : 0, node.loc ?? loc));
          if (prop === 'arrows') options.arrows = { mode: boolValue ? 'BOTH' : 'NONE' };
          else options[prop] = { value: boolValue };
        } else {
          this.gridNodes.set(prop, node);
          if (prop === 'arrows') options.arrows = { dynamic: true, latex: this.emit(node), initial: initialBool };
          else options[prop] = { dynamic: true, latex: this.emit(node), initial: initialBool };
        }
      }
    }

    const staticOption = (prop) => {
      const descriptor = options[prop];
      if (!descriptor) return null;
      if (Object.prototype.hasOwnProperty.call(descriptor, 'value')) return descriptor.value;
      if (Object.prototype.hasOwnProperty.call(descriptor, 'mode')) return null;
      return null;
    };
    if (raw.has('left') && raw.has('right')) {
      const left = staticOption('left');
      const right = staticOption('right');
      if (left !== null && right !== null && !(left < right)) {
        this.error(`Grid xMin must be less than xMax, but got ${left} and ${right}.`, raw.get('right').keyLoc, 'E_GRID');
      }
    }
    if (raw.has('bottom') && raw.has('top')) {
      const bottom = staticOption('bottom');
      const top = staticOption('top');
      if (bottom !== null && top !== null && !(bottom < top)) {
        this.error(`Grid yMin must be less than yMax, but got ${bottom} and ${top}.`, raw.get('top').keyLoc, 'E_GRID');
      }
    }
    const zoom = staticOption('zoom');
    if (zoom !== null && !(zoom > 0)) {
      this.error(`Grid zoom must be greater than 0, but got ${zoom}.`, raw.get('zoom').valueAst.loc ?? stmt.loc, 'E_GRID');
    }
    const aspect = staticOption('aspect');
    if (aspect !== null && !(aspect > 0)) {
      this.error(`Grid aspect must be greater than 0, but got ${aspect}.`, raw.get('aspect').valueAst.loc ?? stmt.loc, 'E_GRID');
    }

    this.grid = { options, helpers };
    this.gridSourceLine = stmt.loc.line;
  }

  makeNumNode(value, loc) {
    return { type: 'Num', raw: String(value), value, loc: loc ?? {}, shape: 'number' };
  }

  gridNumberNode(prop, loc = {}) {
    if (this.gridNodes.has(prop)) {
      const node = this.gridNodes.get(prop);
      return { ...node, loc: loc ?? node.loc ?? {} };
    }
    switch (prop) {
      case 'left':
        return this.makeNumNode(GRID_BOUND_DEFAULTS.left, loc);
      case 'right':
        return this.makeNumNode(GRID_BOUND_DEFAULTS.right, loc);
      case 'bottom':
        return this.makeNumNode(GRID_BOUND_DEFAULTS.bottom, loc);
      case 'top':
        return this.makeNumNode(GRID_BOUND_DEFAULTS.top, loc);
      case 'zoom':
        return this.makeNumNode(GRID_BOUND_DEFAULTS.zoom, loc);
      case 'showGrid':
      case 'xAxis':
      case 'yAxis':
        return this.makeNumNode(1, loc);
      case 'arrows':
        return this.makeNumNode(0, loc);
      case 'aspect': {
        const left = this.gridNumberNode('left', loc);
        const right = this.gridNumberNode('right', loc);
        const bottom = this.gridNumberNode('bottom', loc);
        const top = this.gridNumberNode('top', loc);
        const width = { type: 'Binary', op: '-', left: right, right: left, loc, shape: 'number' };
        const height = { type: 'Binary', op: '-', left: top, right: bottom, loc, shape: 'number' };
        const ratio = { type: 'Binary', op: '/', left: width, right: height, loc, shape: 'number' };
        const staticValue = staticNumberOf(ratio);
        return staticValue !== null ? this.makeNumNode(staticValue, loc) : ratio;
      }
      default:
        return null;
    }
  }

  resolveGridMember(node, ctx) {
    const property = node.property;
    if (!this.grid) {
      this.error(
        `No grid is defined yet. Add a grid { ... } statement before using grid.${property}.`,
        node.loc,
        'E_GRID',
      );
    }
    const canonical = normalizeGridKey(property);
    const known = GRID_NUMERIC_KEYS.has(canonical) || GRID_BOOLEAN_KEYS.has(canonical) || canonical === 'arrows';
    if (!canonical || !known) {
      this.error(
        `grid has no setting '${property}'. Use grid.left, grid.right, grid.bottom, grid.top, grid.zoom, grid.aspect, grid.showGrid, grid.xAxis, grid.yAxis, or grid.arrows.`,
        node.propLoc ?? node.loc,
        'E_MEMBER',
      );
    }
    if (ctx.inTick && ctx.gridState && ctx.gridState.has(canonical)) {
      const state = ctx.gridState.get(canonical);
      return { ...state, loc: node.loc };
    }
    const valueNode = this.gridNumberNode(canonical, node.loc);
    if (!valueNode) {
      this.error(
        `grid has no setting '${property}'. Use grid.left, grid.right, grid.bottom, grid.top, grid.zoom, grid.aspect, grid.showGrid, grid.xAxis, grid.yAxis, or grid.arrows.`,
        node.propLoc ?? node.loc,
        'E_MEMBER',
      );
    }
    return valueNode;
  }

  applyColorToStyle(style, color) {
    if (color.dynamic) {
      if (color.hex) style.color = color.hex;
      else delete style.color;
      style.colorDynamic = color.spec;
    } else {
      style.color = color.hex;
      delete style.colorDynamic;
    }
  }

  finalizeColorLinks() {
    for (const { style } of this.colorLinkLines) {
      if (!style || !Object.prototype.hasOwnProperty.call(style, '__colorVar')) continue;
      const name = style.__colorVar;
      delete style.__colorVar;
      const ticked = this.tickColorUpdates.get(name);
      if (ticked) this.applyColorToStyle(style, ticked);
    }
  }

  compileFn(stmt) {
    this.validateGlobalName(stmt.name, stmt.nameLoc, 'function name');
    if (stmt.params.length === 0) {
      this.error(
        `Desmos functions need at least one parameter. Try 'fn ${stmt.name}(x) = ...'.`,
        stmt.nameLoc,
        'E_ARITY',
      );
    }

    const fnDesmos = this.allocateGlobal(this.preferredName(stmt.name));
    const symbol = {
      kind: 'fn',
      name: stmt.name,
      desmos: fnDesmos,
      arity: stmt.params.length,
      sourceLine: stmt.loc.line,
      params: [],
    };
    this.globals.set(stmt.name, symbol);

    // Parameters live in a local scope. Avoid collisions with globals and each other.
    const paramUsed = new Set(this.usedDesmos);
    const seenParams = new Map();
    let env = null;
    const paramBindings = [];
    paramBindings.length = 0;
    for (const p of stmt.params) {
      this.checkNameFormat(p.name, p.loc, 'parameter name');
      this.checkNotReserved(p.name, p.loc, 'parameter name');
      if (seenParams.has(p.name)) {
        this.error(
          `Parameter '${p.name}' is repeated. Each parameter needs a different name. (First used on column ${seenParams.get(p.name)}.)`,
          p.loc,
          'E_NAME',
        );
      }
      seenParams.set(p.name, p.loc.col);
      const desmos = this.freshName(this.preferredName(p.name), paramUsed);
      paramBindings.push({ name: p.name, desmos, loc: p.loc });
      env = extendEnv(env, p.name, { kind: 'param', name: p.name, desmos, shape: 'unknown' });
    }
    symbol.params = paramBindings.map((p) => p.desmos);

    const previousFunction = this.currentFunction;
    this.currentFunction = symbol;
    const baseCtx = { env, allowGraphVars: false, inFunction: true };
    const helpers = [];
    let bodyResolved;

    try {
      if (stmt.body.kind === 'expr') {
        bodyResolved = this.resolveExpr(stmt.body.expr, baseCtx);
      } else {
        const records = [];
        let blockEnv = env;
        for (const binding of stmt.body.bindings) {
          this.checkNameFormat(binding.name, binding.nameLoc, 'local variable name');
          this.checkNotReserved(binding.name, binding.nameLoc, 'local variable name');
          const rhs = this.resolveExpr(binding.value, { ...baseCtx, env: blockEnv });
          const record = {
            id: ++this.localId,
            name: binding.name,
            loc: binding.nameLoc,
            sourceLine: binding.loc.line,
            rhs,
            refCount: 0,
          };
          records.push(record);
          blockEnv = extendEnv(blockEnv, binding.name, {
            kind: 'local',
            name: binding.name,
            id: record.id,
            record,
            shape: rhs.shape || 'unknown',
            ...(rhs.dims ? { dims: rhs.dims } : {}),
          });
        }
        const result = this.resolveExpr(stmt.body.result, { ...baseCtx, env: blockEnv });

        const replacements = new Map();
        const paramRefs = paramBindings.map((p) => ({ type: 'Var', desmos: p.desmos, name: p.name }));
        const paramList = paramBindings.map((p) => p.desmos).join(',');

        for (const record of records) {
          const rhs = this.replaceLocals(record.rhs, replacements);
          if (record.refCount === 0) continue;

          if (record.refCount === 1 || this.isInlineSafe(rhs)) {
            replacements.set(record.id, rhs);
            continue;
          }

          // Reused, non-trivial value: lift it into a helper function so the
          // exported Desmos stays compact and readable.
          const helperBase =
            `h_{${this.sanitizeSubscript(stmt.name)}` +
            `${this.sanitizeSubscript(record.name)[0].toUpperCase()}${this.sanitizeSubscript(record.name).slice(1)}}`;
          const helperDesmos = this.allocateGlobal(helperBase);
          const helperSymbol = {
            kind: 'fn',
            name: `${stmt.name}.${record.name}`,
            desmos: helperDesmos,
            arity: paramBindings.length,
            sourceLine: record.sourceLine,
            returnShape: rhs.shape || 'unknown',
            internal: true,
            params: paramBindings.map((p) => p.desmos),
          };
          helpers.push({
            latex: `${helperDesmos}\\left(${paramList}\\right)=${this.emit(rhs)}`,
            kind: 'helper',
            sourceLine: record.sourceLine,
            note: `local '${record.name}' from fn ${stmt.name}`,
          });
          replacements.set(record.id, {
            type: 'UserCall',
            symbol: helperSymbol,
            args: paramRefs.map((r) => ({ ...r })),
            loc: record.loc,
            shape: rhs.shape || 'unknown',
          });
        }

        bodyResolved = this.replaceLocals(result, replacements);
      }
    } finally {
      this.currentFunction = previousFunction;
    }

    symbol.returnShape = bodyResolved.shape || 'unknown';
    symbol.returnDims = bodyResolved.dims || null;
    for (const helper of helpers) this.lines.push(helper);
    this.lines.push({
      latex: `${fnDesmos}\\left(${paramBindings.map((p) => p.desmos).join(',')}\\right)=${this.emit(bodyResolved)}`,
      kind: 'fn',
      sourceLine: stmt.loc.line,
      note: `fn ${stmt.name}`,
    });
  }

  isInlineSafe(node) {
    if (node.type === 'Num' || node.type === 'Const' || node.type === 'Var') return true;
    if (node.type === 'Unary' && node.op === '-') {
      return node.operand.type === 'Num' || node.operand.type === 'Const' || node.operand.type === 'Var';
    }
    return false;
  }

  replaceLocals(node, replacements) {
    if (Array.isArray(node)) return node.map((item) => this.replaceLocals(item, replacements));
    if (!node || typeof node !== 'object') return node;
    if (node.type === 'LocalRef') {
      const replacement = replacements.get(node.id);
      if (!replacement) {
        this.error(`Internal compiler error: unresolved local '${node.name}'.`, node.loc, 'E_INTERNAL');
      }
      return replacement;
    }
    const out = {};
    for (const [key, value] of Object.entries(node)) {
      out[key] = this.replaceLocals(value, replacements);
    }
    return out;
  }

  compileTick(stmt) {
    if (stmt.body.length === 0) return;
    let name = stmt.name;
    if (name) {
      this.checkNameFormat(name, stmt.nameLoc, 'tick loop name');
      this.checkNotReserved(name, stmt.nameLoc, 'tick loop name');
      if (this.tickLoopNames.has(name)) {
        const prev = this.tickLoopNames.get(name);
        this.error(`Tick loop '${name}' is already defined on line ${prev}. Choose a different name.`, stmt.nameLoc, 'E_NAME');
      }
    } else {
      do {
        this.tickLoopCounter++;
        name = `tick${this.tickLoopCounter}`;
      } while (this.tickLoopNames.has(name));
    }
    this.tickLoopNames.set(name, stmt.loc.line);

    const tickCtx = {
      env: null,
      allowGraphVars: false,
      inFunction: false,
      inTick: true,
      tickLocals: new Map(),
      tickState: new Map(),
      tickColorState: new Map(),
      gridState: new Map(),
    };
    const touched = [];
    const seenTouched = new Set();
    const gridTouched = [];
    const seenGridTouched = new Set();
    const colorTouched = [];
    const seenColorTouched = new Set();

    for (const inner of stmt.body) {
      if (inner.type === 'LetStmt') {
        this.checkNameFormat(inner.name, inner.nameLoc, 'local variable name');
        this.checkNotReserved(inner.name, inner.nameLoc, 'local variable name');
        if (this.globals.has(inner.name)) {
          this.error(
            `'${inner.name}' is already a top-level name. Use '${inner.name} = ...' to update it, or choose a different local name.`,
            inner.nameLoc,
            'E_NAME',
          );
        }
        if (tickCtx.tickLocals.has(inner.name)) {
          this.error(`Local '${inner.name}' is already defined in this tick loop.`, inner.nameLoc, 'E_NAME');
        }
        const value = this.resolveExpr(inner.value, tickCtx);
        tickCtx.tickLocals.set(inner.name, value);
        continue;
      }

      if (inner.type === 'LogStmt') {
        this.compileLog(inner, tickCtx, name);
        continue;
      }

      if (inner.type === 'CallStmt') {
        this.applyUpdateCall(inner, tickCtx, { touched, seenTouched });
        continue;
      }

      if (inner.type === 'GridUpdateStmt') {
        if (!this.grid) {
          this.error(
            `No grid is defined yet. Add a grid { ... } statement before updating grid.${inner.property} in a tick loop.`,
            inner.loc,
            'E_GRID',
          );
        }
        const canonical = normalizeGridKey(inner.property);
        const known =
          GRID_NUMERIC_KEYS.has(canonical) || GRID_BOOLEAN_KEYS.has(canonical) || canonical === 'arrows';
        if (!canonical || !known) {
          this.error(
            `grid has no setting '${inner.property}'. Use grid.left, grid.right, grid.bottom, grid.top, grid.zoom, grid.aspect, grid.showGrid, grid.xAxis, grid.yAxis, or grid.arrows.`,
            inner.propertyLoc,
            'E_GRID',
          );
        }
        if (
          canonical === 'aspect' &&
          this.grid.options &&
          this.grid.options.aspect &&
          this.grid.options.aspect.actual
        ) {
          this.error(
            'grid.aspect is read-only when aspect = actual.',
            inner.propertyLoc,
            'E_GRID',
          );
        }
        if (!this.gridHiddenVars.has(canonical)) {
          this.error(
            `grid.${canonical} cannot be updated in a tick loop because it is not part of the grid.`,
            inner.propertyLoc,
            'E_GRID',
          );
        }
        const gridKey = `grid.${canonical}`;
        if (this.updatedByTick.has(gridKey)) {
          const other = this.updatedByTick.get(gridKey);
          this.error(
            `Grid setting '${gridKey}' is already updated by tick loop '${other}'. Each setting can be updated by only one tick loop.`,
            inner.propertyLoc,
            'E_TICK',
          );
        }
        const value = this.resolveExpr(inner.value, tickCtx);
        if (value.type === 'Color' || (value.shape && value.shape !== 'number' && value.shape !== 'unknown')) {
          this.error(`grid.${canonical} needs a number.`, inner.value.loc ?? inner.loc, 'E_GRID');
        }
        tickCtx.gridState.set(canonical, value);
        if (!seenGridTouched.has(canonical)) {
          seenGridTouched.add(canonical);
          gridTouched.push(canonical);
        }
        continue;
      }

      if (inner.type === 'IndexAssignStmt') {
        this.checkNameFormat(inner.name, inner.nameLoc, 'variable name');
        if (inner.name === 'dt') {
          this.error("'dt' is a ticker value, so it cannot be used as a name.", inner.nameLoc, 'E_NAME');
        }
        if (BUILTIN_CONSTANTS.has(inner.name) || RESERVED_BUILTIN_NAMES.has(inner.name)) {
          this.error(`'${inner.name}' is built-in, so it cannot be updated.`, inner.nameLoc, 'E_NAME');
        }
        let targetShape;
        let targetDims;
        let base;
        let local = false;
        if (tickCtx.tickLocals.has(inner.name)) {
          const current = tickCtx.tickLocals.get(inner.name);
          if (!isMatrixLike(current.shape) || !current.dims) {
            this.error(
              `'${inner.name}' is ${shapeLabel(current.shape, current.dims)}, so its elements cannot be edited. Only matrices and vectors can be edited by index.`,
              inner.nameLoc,
              'E_MATRIX',
            );
          }
          targetShape = current.shape;
          targetDims = current.dims;
          base = current;
          local = true;
        } else {
          const symbol = this.globals.get(inner.name);
          if (!symbol) {
            this.error(
              `Cannot edit an element of '${inner.name}' because it is not a top-level variable. Define it first with 'let ${inner.name} = ...'.`,
              inner.nameLoc,
              'E_UNDEFINED',
            );
          }
          if (symbol.kind === 'fn') {
            this.error(`'${inner.name}' is a function, so its elements cannot be edited.`, inner.nameLoc, 'E_MATRIX');
          }
          if (symbol.kind === 'color') {
            this.error(`'${inner.name}' is a color, so its elements cannot be edited by index.`, inner.nameLoc, 'E_MATRIX');
          }
          if (!isMatrixLike(symbol.shape)) {
            this.error(
              `'${inner.name}' is ${shapeLabel(symbol.shape, symbol.dims)}, so its elements cannot be edited. Only matrices and vectors can be edited by index.`,
              inner.nameLoc,
              'E_MATRIX',
            );
          }
          if (!symbol.dims) {
            this.error(
              `'${inner.name}' has no known size, so its elements cannot be edited. Define it from a matrix literal or vector(...).`,
              inner.nameLoc,
              'E_MATRIX',
            );
          }
          targetShape = symbol.shape;
          targetDims = symbol.dims;
          base =
            tickCtx.tickState.get(inner.name) || this.matrixVarNode(symbol, inner.loc);
        }
        if (targetShape === 'matrix' && !inner.index2) {
          this.error(
            `'${inner.name}' is a matrix, so editing an element needs a row and column: ${inner.name}[row, col] = value.`,
            inner.loc,
            'E_MATRIX',
          );
        }
        if (targetShape === 'vector' && inner.index2) {
          this.error(
            `'${inner.name}' is a vector, so it has one index: ${inner.name}[i] = value.`,
            inner.loc,
            'E_MATRIX',
          );
        }
        const rowIndex = this.resolveMatrixIndex(
          inner.index,
          tickCtx,
          targetShape === 'vector' ? 'Vector index' : 'Row index',
        );
        const colIndex = inner.index2
          ? this.resolveMatrixIndex(inner.index2, tickCtx, 'Column index')
          : null;
        const value = this.resolveExpr(inner.value, tickCtx);
        this.checkCellValue(value, inner.value.loc ?? inner.loc);
        const updated = this.buildEditedMatrix(
          base,
          targetShape,
          targetDims,
          rowIndex,
          colIndex,
          value,
          inner.loc,
        );
        if (local) {
          tickCtx.tickLocals.set(inner.name, updated);
          continue;
        }
        if (this.updatedByTick.has(inner.name)) {
          const other = this.updatedByTick.get(inner.name);
          this.error(
            `Variable '${inner.name}' is already updated by tick loop '${other}'. Each variable can be updated by only one tick loop.`,
            inner.nameLoc,
            'E_TICK',
          );
        }
        tickCtx.tickState.set(inner.name, updated);
        if (!seenTouched.has(inner.name)) {
          seenTouched.add(inner.name);
          touched.push(inner.name);
        }
        continue;
      }

      if (inner.type !== 'UpdateStmt') {
        this.error(`Unknown statement '${inner.type}' inside a tick loop.`, inner.loc);
      }

      this.checkNameFormat(inner.name, inner.nameLoc, 'variable name');
      if (inner.name === 'dt') {
        this.error("'dt' is a ticker value, so it cannot be used as a name.", inner.nameLoc, 'E_NAME');
      }
      if (BUILTIN_CONSTANTS.has(inner.name) || RESERVED_BUILTIN_NAMES.has(inner.name)) {
        this.error(`'${inner.name}' is built-in, so it cannot be updated.`, inner.nameLoc, 'E_NAME');
      }

      // Updating a local temporary only changes the rest of this tick body.
      if (tickCtx.tickLocals.has(inner.name)) {
        const current = tickCtx.tickLocals.get(inner.name);
        const value = this.resolveExpr(inner.value, { ...tickCtx, tickState: new Map(tickCtx.tickState) });
        if (isMatrixLike(current.shape)) {
          this.checkMatrixValueForVar(
            { name: inner.name, shape: current.shape, dims: current.dims },
            value,
            inner.value.loc ?? inner.loc,
            'assign',
          );
        }
        tickCtx.tickLocals.set(inner.name, value);
        continue;
      }

      const symbol = this.globals.get(inner.name);
      if (!symbol) {
        this.error(
          `Cannot update '${inner.name}' because it is not a top-level variable. Define it first with 'let ${inner.name} = ...'.`,
          inner.nameLoc,
          'E_UNDEFINED',
        );
      }
      if (symbol.kind === 'fn') {
        this.error(`'${inner.name}' is a function, not a variable, so it cannot be updated.`, inner.nameLoc, 'E_NAME');
      }
      if (this.updatedByTick.has(inner.name)) {
        const other = this.updatedByTick.get(inner.name);
        this.error(
          `Variable '${inner.name}' is already updated by tick loop '${other}'. Each variable can be updated by only one tick loop.`,
          inner.nameLoc,
          'E_TICK',
        );
      }

      if (symbol.kind === 'color') {
        const previousGuard = this.tickColorGuard;
        this.tickColorGuard = inner.name;
        let value;
        try {
          value = this.resolveExpr(inner.value, { ...tickCtx, inColorTick: true });
        } finally {
          this.tickColorGuard = previousGuard;
        }
        if (value.type !== 'Color') {
          this.error(
            `'${inner.name}' is a color, so it can only be assigned another color.`,
            inner.value.loc ?? inner.loc,
            'E_COLOR',
          );
        }
        const data = this.colorData(value);
        symbol.color = data;
        const desmos = this.allocateGlobal(this.preferredName(inner.name));
        symbol.desmos = desmos;
        this.lines.push({
          latex: `${desmos}=${colorValueLatex(value)}`,
          kind: 'let',
          sourceLine: inner.loc.line,
          note: `edit ${inner.name}`,
        });
        tickCtx.tickColorState.set(inner.name, value);
        this.tickColorUpdates.set(inner.name, data);
        if (!seenColorTouched.has(inner.name)) {
          seenColorTouched.add(inner.name);
          colorTouched.push(inner.name);
        }
        continue;
      }
      if (symbol.kind !== 'let') {
        this.error(`'${inner.name}' is a function, not a variable, so it cannot be updated.`, inner.nameLoc, 'E_NAME');
      }

      const value = this.resolveExpr(inner.value, tickCtx);
      if (isMatrixLike(symbol.shape)) {
        this.checkMatrixValueForVar(symbol, value, inner.value.loc ?? inner.loc, 'assign');
      } else if (isMatrixLike(value.shape)) {
        this.error(
          `'${inner.name}' is ${shapeLabel(symbol.shape, symbol.dims)}, so it cannot be assigned ${shapeLabel(value.shape, value.dims)}.`,
          inner.value.loc ?? inner.loc,
          'E_MATRIX',
        );
      }
      tickCtx.tickState.set(inner.name, value);
      if (!seenTouched.has(inner.name)) {
        seenTouched.add(inner.name);
        touched.push(inner.name);
      }
    }

    if (touched.length + gridTouched.length === 0) {
      this.error(
        `Tick loop '${name}' needs at least one variable assignment, like 'a = a + 1'.`,
        stmt.loc,
        'E_TICK',
      );
    }

    const updates = [];
    for (const varName of touched) {
      this.updatedByTick.set(varName, name);
      updates.push({
        name: varName,
        desmos: this.globals.get(varName).desmos,
        expr: tickCtx.tickState.get(varName),
      });
    }
    for (const prop of gridTouched) {
      const gridKey = `grid.${prop}`;
      this.updatedByTick.set(gridKey, name);
      updates.push({
        name: gridKey,
        desmos: this.gridHiddenVars.get(prop),
        expr: tickCtx.gridState.get(prop),
      });
    }
    for (const colorName of colorTouched) this.updatedByTick.set(colorName, name);
    this.tickLoops.push({
      name,
      sourceLine: stmt.loc.line,
      loc: stmt.loc,
      auto: stmt.auto,
      every: stmt.every ? stmt.every.ms : null,
      delay: stmt.delay ? stmt.delay.ms : null,
      updates,
      colorUpdates: colorTouched,
    });
  }

  compileAction(stmt) {
    if (stmt.body.length === 0) return;
    const name = stmt.name;
    this.checkNameFormat(name, stmt.nameLoc, 'action name');
    if (name === 'x' || name === 'y') {
      this.error(`'${name}' is reserved for the graph axes. Choose another action name.`, stmt.nameLoc, 'E_NAME');
    }
    this.checkNotReserved(name, stmt.nameLoc, 'action name');
    if (this.globals.has(name)) {
      const prev = this.globals.get(name);
      this.error(`'${name}' is already defined on line ${prev.sourceLine}. Choose a different action name.`, stmt.nameLoc, 'E_NAME');
    }
    if (this.actionNames.has(name)) {
      this.error(`Action '${name}' is already defined on line ${this.actionNames.get(name)}. Choose a different name.`, stmt.nameLoc, 'E_NAME');
    }
    if (this.updateBlocks.has(name)) {
      const prev = this.updateBlocks.get(name);
      this.error(`'${name}' is already an update block name on line ${prev.sourceLine}. Choose a different action name.`, stmt.nameLoc, 'E_NAME');
    }
    if (this.shapes.has(name)) {
      const prev = this.shapes.get(name);
      this.error(`'${name}' is already a shape name on line ${prev.sourceLine}. Choose a different action name.`, stmt.nameLoc, 'E_NAME');
    }
    this.actionNames.set(name, stmt.loc.line);

    const actionCtx = {
      env: null,
      allowGraphVars: false,
      inFunction: false,
      inTick: true,
      inAction: true,
      tickLocals: new Map(),
      tickState: new Map(),
      tickColorState: new Map(),
      gridState: new Map(),
    };
    const touched = [];
    const seenTouched = new Set();

    for (const inner of stmt.body) {
      if (inner.type === 'LetStmt') {
        this.checkNameFormat(inner.name, inner.nameLoc, 'local variable name');
        this.checkNotReserved(inner.name, inner.nameLoc, 'local variable name');
        if (this.globals.has(inner.name)) {
          this.error(
            `'${inner.name}' is already a top-level name. Use '${inner.name} = ...' to update it, or choose a different local name.`,
            inner.nameLoc,
            'E_NAME',
          );
        }
        if (actionCtx.tickLocals.has(inner.name)) {
          this.error(`Local '${inner.name}' is already defined in this action.`, inner.nameLoc, 'E_NAME');
        }
        const value = this.resolveExpr(inner.value, actionCtx);
        actionCtx.tickLocals.set(inner.name, value);
        continue;
      }

      if (inner.type === 'LogStmt') {
        this.compileLog(inner, actionCtx);
        continue;
      }

      if (inner.type === 'CallStmt') {
        this.applyUpdateCall(inner, actionCtx, { touched, seenTouched });
        continue;
      }

      if (inner.type === 'GridUpdateStmt') {
        this.error(
          'Grid settings cannot be updated inside an action. Update a numeric variable in the action, then use that variable in the grid.',
          inner.loc,
          'E_GRID',
        );
      }

      if (inner.type === 'IndexAssignStmt') {
        this.checkNameFormat(inner.name, inner.nameLoc, 'variable name');
        if (inner.name === 'dt') {
          this.error("'dt' is a ticker value, so it cannot be used as a name.", inner.nameLoc, 'E_NAME');
        }
        if (BUILTIN_CONSTANTS.has(inner.name) || RESERVED_BUILTIN_NAMES.has(inner.name)) {
          this.error(`'${inner.name}' is built-in, so it cannot be updated.`, inner.nameLoc, 'E_NAME');
        }
        let targetShape;
        let targetDims;
        let base;
        let local = false;
        if (actionCtx.tickLocals.has(inner.name)) {
          const current = actionCtx.tickLocals.get(inner.name);
          if (!isMatrixLike(current.shape) || !current.dims) {
            this.error(
              `'${inner.name}' is ${shapeLabel(current.shape, current.dims)}, so its elements cannot be edited. Only matrices and vectors can be edited by index.`,
              inner.nameLoc,
              'E_MATRIX',
            );
          }
          targetShape = current.shape;
          targetDims = current.dims;
          base = current;
          local = true;
        } else {
          const symbol = this.globals.get(inner.name);
          if (!symbol) {
            this.error(
              `Cannot edit an element of '${inner.name}' because it is not a top-level variable. Define it first with 'let ${inner.name} = ...'.`,
              inner.nameLoc,
              'E_UNDEFINED',
            );
          }
          if (symbol.kind === 'fn') {
            this.error(`'${inner.name}' is a function, so its elements cannot be edited.`, inner.nameLoc, 'E_MATRIX');
          }
          if (symbol.kind === 'color') {
            this.error(`'${inner.name}' is a color, so its elements cannot be edited by index.`, inner.nameLoc, 'E_MATRIX');
          }
          if (!isMatrixLike(symbol.shape)) {
            this.error(
              `'${inner.name}' is ${shapeLabel(symbol.shape, symbol.dims)}, so its elements cannot be edited. Only matrices and vectors can be edited by index.`,
              inner.nameLoc,
              'E_MATRIX',
            );
          }
          if (!symbol.dims) {
            this.error(
              `'${inner.name}' has no known size, so its elements cannot be edited. Define it from a matrix literal or vector(...).`,
              inner.nameLoc,
              'E_MATRIX',
            );
          }
          targetShape = symbol.shape;
          targetDims = symbol.dims;
          base = actionCtx.tickState.get(inner.name) || this.matrixVarNode(symbol, inner.loc);
        }
        if (targetShape === 'matrix' && !inner.index2) {
          this.error(
            `'${inner.name}' is a matrix, so editing an element needs a row and column: ${inner.name}[row, col] = value.`,
            inner.loc,
            'E_MATRIX',
          );
        }
        if (targetShape === 'vector' && inner.index2) {
          this.error(
            `'${inner.name}' is a vector, so it has one index: ${inner.name}[i] = value.`,
            inner.loc,
            'E_MATRIX',
          );
        }
        const rowIndex = this.resolveMatrixIndex(
          inner.index,
          actionCtx,
          targetShape === 'vector' ? 'Vector index' : 'Row index',
        );
        const colIndex = inner.index2
          ? this.resolveMatrixIndex(inner.index2, actionCtx, 'Column index')
          : null;
        const value = this.resolveExpr(inner.value, actionCtx);
        this.checkCellValue(value, inner.value.loc ?? inner.loc);
        const updated = this.buildEditedMatrix(
          base,
          targetShape,
          targetDims,
          rowIndex,
          colIndex,
          value,
          inner.loc,
        );
        if (local) {
          actionCtx.tickLocals.set(inner.name, updated);
          continue;
        }
        actionCtx.tickState.set(inner.name, updated);
        if (!seenTouched.has(inner.name)) {
          seenTouched.add(inner.name);
          touched.push(inner.name);
        }
        continue;
      }

      if (inner.type !== 'UpdateStmt') {
        this.error(`Unknown statement '${inner.type}' inside an action.`, inner.loc);
      }

      this.checkNameFormat(inner.name, inner.nameLoc, 'variable name');
      if (inner.name === 'dt') {
        this.error("'dt' is a ticker value, so it cannot be used as a name.", inner.nameLoc, 'E_NAME');
      }
      if (BUILTIN_CONSTANTS.has(inner.name) || RESERVED_BUILTIN_NAMES.has(inner.name)) {
        this.error(`'${inner.name}' is built-in, so it cannot be updated.`, inner.nameLoc, 'E_NAME');
      }

      if (actionCtx.tickLocals.has(inner.name)) {
        const current = actionCtx.tickLocals.get(inner.name);
        const value = this.resolveExpr(inner.value, { ...actionCtx, tickState: new Map(actionCtx.tickState) });
        if (isMatrixLike(current.shape)) {
          this.checkMatrixValueForVar(
            { name: inner.name, shape: current.shape, dims: current.dims },
            value,
            inner.value.loc ?? inner.loc,
            'assign',
          );
        }
        actionCtx.tickLocals.set(inner.name, value);
        continue;
      }

      const symbol = this.globals.get(inner.name);
      if (!symbol) {
        this.error(
          `Cannot update '${inner.name}' because it is not a top-level variable. Define it first with 'let ${inner.name} = ...'.`,
          inner.nameLoc,
          'E_UNDEFINED',
        );
      }
      if (symbol.kind === 'fn') {
        this.error(`'${inner.name}' is a function, not a variable, so it cannot be updated.`, inner.nameLoc, 'E_NAME');
      }
      if (symbol.kind === 'color') {
        this.error(
          `Colors cannot be changed inside an action. Change a numeric variable and build the color from it instead.`,
          inner.nameLoc,
          'E_COLOR',
        );
      }

      const value = this.resolveExpr(inner.value, actionCtx);
      if (isMatrixLike(symbol.shape)) {
        this.checkMatrixValueForVar(symbol, value, inner.value.loc ?? inner.loc, 'assign');
      } else if (isMatrixLike(value.shape)) {
        this.error(
          `'${inner.name}' is ${shapeLabel(symbol.shape, symbol.dims)}, so it cannot be assigned ${shapeLabel(value.shape, value.dims)}.`,
          inner.value.loc ?? inner.loc,
          'E_MATRIX',
        );
      }
      actionCtx.tickState.set(inner.name, value);
      if (!seenTouched.has(inner.name)) {
        seenTouched.add(inner.name);
        touched.push(inner.name);
      }
    }

    if (touched.length === 0) {
      this.error(
        `Action '${name}' needs at least one variable assignment, like 'a = a + 1'.`,
        stmt.loc,
        'E_ACTION',
      );
    }

    const updates = [];
    for (const varName of touched) {
      updates.push({
        name: varName,
        desmos: this.globals.get(varName).desmos,
        expr: actionCtx.tickState.get(varName),
      });
    }
    const latex = updates
      .map((update) => `${update.desmos}\\to ${this.emit(update.expr)}`)
      .join(',');
    const action = {
      name,
      sourceLine: stmt.loc.line,
      updates: touched.slice(),
      latex,
    };
    this.actions.set(name, action);
    this.actionList.push(action);
  }

  compileUpdateBlock(stmt) {
    const name = stmt.name;
    this.checkNameFormat(name, stmt.nameLoc, 'update block name');
    if (name === 'x' || name === 'y') {
      this.error(`'${name}' is reserved for the graph axes. Choose another update block name.`, stmt.nameLoc, 'E_NAME');
    }
    this.checkNotReserved(name, stmt.nameLoc, 'update block name');
    if (this.globals.has(name)) {
      const prev = this.globals.get(name);
      this.error(`'${name}' is already defined on line ${prev.sourceLine}. Choose a different update block name.`, stmt.nameLoc, 'E_NAME');
    }
    if (this.actionNames.has(name)) {
      this.error(`Action '${name}' is already defined on line ${this.actionNames.get(name)}. Choose a different update block name.`, stmt.nameLoc, 'E_NAME');
    }
    if (this.updateBlocks.has(name)) {
      const prev = this.updateBlocks.get(name);
      this.error(`Update block '${name}' is already defined on line ${prev.sourceLine}. Choose a different name.`, stmt.nameLoc, 'E_NAME');
    }
    if (this.shapes.has(name)) {
      const prev = this.shapes.get(name);
      this.error(`'${name}' is already a shape name on line ${prev.sourceLine}. Choose a different update block name.`, stmt.nameLoc, 'E_NAME');
    }
    const block = {
      name,
      sourceLine: stmt.loc.line,
      body: stmt.body,
      loc: stmt.loc,
      nameLoc: stmt.nameLoc,
    };
    if (stmt.body.length > 0) {
      // Check the block now so mistakes show at the block definition. Use a
      // neutral tick context so expressions are checked without a caller yet.
      const checkCtx = {
        env: null,
        allowGraphVars: false,
        inFunction: false,
        inTick: true,
        skipTickConflict: true,
        tickLocals: new Map(),
        tickState: new Map(),
        tickColorState: new Map(),
        gridState: new Map(),
      };
      this.applyUpdateBlockBody(block, checkCtx, { touched: [], seenTouched: new Set() });
    }
    this.updateBlocks.set(name, block);
  }

  applyUpdateCall(call, ctx, state) {
    const block = this.updateBlocks.get(call.name);
    if (!block) {
      const hint = suggestName(call.name, this.updateBlocks.keys());
      this.error(
        `I don't know an update block called '${call.name}'.${hint}${hint ? '' : " Define it with 'update name { ... }' before calling it."}`,
        call.nameLoc ?? call.loc,
        'E_UPDATE',
      );
    }
    const guard = call.guard ? this.resolveExpr(call.guard, ctx) : null;
    // Update blocks only see top-level variables, not locals of the caller.
    const blockCtx = { ...ctx, tickLocals: new Map() };
    this.applyUpdateBlockBody(block, blockCtx, state, guard);
  }

  applyUpdateBlockBody(block, ctx, state, guard = null) {
    for (const inner of block.body) {
      if (inner.type === 'UpdateStmt') {
        this.applyUpdateBlockAssign(inner, ctx, state, guard);
      } else if (inner.type === 'IndexAssignStmt') {
        this.applyUpdateBlockIndexAssign(inner, ctx, state, guard);
      } else {
        this.error(
          `Unknown statement '${inner.type}' inside an update block. Update blocks only contain variable updates.`,
          inner.loc,
          'E_UPDATE',
        );
      }
    }
  }

  applyUpdateBlockAssign(inner, ctx, state, guard) {
    this.checkNameFormat(inner.name, inner.nameLoc, 'variable name');
    if (inner.name === 'dt') {
      this.error("'dt' is a ticker value, so it cannot be used as a name.", inner.nameLoc, 'E_NAME');
    }
    if (BUILTIN_CONSTANTS.has(inner.name) || RESERVED_BUILTIN_NAMES.has(inner.name)) {
      this.error(`'${inner.name}' is built-in, so it cannot be updated.`, inner.nameLoc, 'E_NAME');
    }
    const symbol = this.globals.get(inner.name);
    if (!symbol) {
      this.error(
        `Cannot update '${inner.name}' because it is not a top-level variable. Define it first with 'let ${inner.name} = ...'.`,
        inner.nameLoc,
        'E_UNDEFINED',
      );
    }
    if (symbol.kind === 'fn') {
      this.error(`'${inner.name}' is a function, not a variable, so it cannot be updated.`, inner.nameLoc, 'E_NAME');
    }
    if (symbol.kind === 'color') {
      this.error(
        'Colors cannot be changed inside an update block. Change a numeric variable and build the color from it instead.',
        inner.nameLoc,
        'E_COLOR',
      );
    }
    if (!ctx.skipTickConflict && !ctx.inAction && this.updatedByTick.has(inner.name)) {
      const other = this.updatedByTick.get(inner.name);
      this.error(
        `Variable '${inner.name}' is already updated by tick loop '${other}'. Each variable can be updated by only one tick loop.`,
        inner.nameLoc,
        'E_TICK',
      );
    }
    const value = this.resolveExpr(inner.value, ctx);
    if (isMatrixLike(symbol.shape)) {
      this.checkMatrixValueForVar(symbol, value, inner.value.loc ?? inner.loc, 'assign');
    } else if (isMatrixLike(value.shape)) {
      this.error(
        `'${inner.name}' is ${shapeLabel(symbol.shape, symbol.dims)}, so it cannot be assigned ${shapeLabel(value.shape, value.dims)}.`,
        inner.value.loc ?? inner.loc,
        'E_MATRIX',
      );
    }
    let stored = value;
    if (guard) {
      const previous = this.currentUpdateValue(inner.name, ctx, inner.loc);
      stored = this.makeGuardedUpdate(guard, value, previous, inner.loc);
    }
    ctx.tickState.set(inner.name, stored);
    if (!state.seenTouched.has(inner.name)) {
      state.seenTouched.add(inner.name);
      state.touched.push(inner.name);
    }
  }

  applyUpdateBlockIndexAssign(inner, ctx, state, guard) {
    this.checkNameFormat(inner.name, inner.nameLoc, 'variable name');
    if (inner.name === 'dt') {
      this.error("'dt' is a ticker value, so it cannot be used as a name.", inner.nameLoc, 'E_NAME');
    }
    if (BUILTIN_CONSTANTS.has(inner.name) || RESERVED_BUILTIN_NAMES.has(inner.name)) {
      this.error(`'${inner.name}' is built-in, so it cannot be updated.`, inner.nameLoc, 'E_NAME');
    }
    const symbol = this.globals.get(inner.name);
    if (!symbol) {
      this.error(
        `Cannot edit an element of '${inner.name}' because it is not a top-level variable. Define it first with 'let ${inner.name} = ...'.`,
        inner.nameLoc,
        'E_UNDEFINED',
      );
    }
    if (symbol.kind === 'fn') {
      this.error(`'${inner.name}' is a function, so its elements cannot be edited.`, inner.nameLoc, 'E_MATRIX');
    }
    if (symbol.kind === 'color') {
      this.error(
        'Colors cannot be changed inside an update block. Change a numeric variable and build the color from it instead.',
        inner.nameLoc,
        'E_COLOR',
      );
    }
    if (!isMatrixLike(symbol.shape)) {
      this.error(
        `'${inner.name}' is ${shapeLabel(symbol.shape, symbol.dims)}, so its elements cannot be edited. Only matrices and vectors can be edited by index.`,
        inner.nameLoc,
        'E_MATRIX',
      );
    }
    if (!symbol.dims) {
      this.error(
        `'${inner.name}' has no known size, so its elements cannot be edited. Define it from a matrix literal or vector(...).`,
        inner.nameLoc,
        'E_MATRIX',
      );
    }
    if (!ctx.skipTickConflict && !ctx.inAction && this.updatedByTick.has(inner.name)) {
      const other = this.updatedByTick.get(inner.name);
      this.error(
        `Variable '${inner.name}' is already updated by tick loop '${other}'. Each variable can be updated by only one tick loop.`,
        inner.nameLoc,
        'E_TICK',
      );
    }
    const targetShape = symbol.shape;
    const targetDims = symbol.dims;
    if (targetShape === 'matrix' && !inner.index2) {
      this.error(
        `'${inner.name}' is a matrix, so editing an element needs a row and column: ${inner.name}[row, col] = value.`,
        inner.loc,
        'E_MATRIX',
      );
    }
    if (targetShape === 'vector' && inner.index2) {
      this.error(
        `'${inner.name}' is a vector, so it has one index: ${inner.name}[i] = value.`,
        inner.loc,
        'E_MATRIX',
      );
    }
    const base = ctx.tickState.get(inner.name) || this.matrixVarNode(symbol, inner.loc);
    const rowIndex = this.resolveMatrixIndex(
      inner.index,
      ctx,
      targetShape === 'vector' ? 'Vector index' : 'Row index',
    );
    const colIndex = inner.index2 ? this.resolveMatrixIndex(inner.index2, ctx, 'Column index') : null;
    const value = this.resolveExpr(inner.value, ctx);
    this.checkCellValue(value, inner.value.loc ?? inner.loc);
    const updated = this.buildEditedMatrix(
      base,
      targetShape,
      targetDims,
      rowIndex,
      colIndex,
      value,
      inner.loc,
    );
    let stored = updated;
    if (guard) stored = this.makeGuardedUpdate(guard, updated, base, inner.loc);
    ctx.tickState.set(inner.name, stored);
    if (!state.seenTouched.has(inner.name)) {
      state.seenTouched.add(inner.name);
      state.touched.push(inner.name);
    }
  }

  currentUpdateValue(name, ctx, loc) {
    if (ctx.tickState.has(name)) return ctx.tickState.get(name);
    const symbol = this.globals.get(name);
    return {
      type: 'Var',
      desmos: symbol.desmos,
      name,
      loc,
      shape: symbol.shape || 'unknown',
      ...(symbol.dims ? { dims: symbol.dims } : {}),
    };
  }

  makeGuardedUpdate(guard, next, previous, loc) {
    return {
      type: 'If',
      cond: guard,
      then: next,
      else: previous,
      loc,
      ...mergeBranchShapes(next, previous),
    };
  }

  finalizeTicker() {
    if (this.tickLoops.length === 0) return;
    const intervals = this.tickLoops.map((loop) => loop.every).filter((value) => value !== null);
    const minStep = intervals.length > 0 ? Math.min(...intervals) : 0;
    const handlerActions = [];

    for (const loop of this.tickLoops) {
      const gates = [];
      if (loop.delay !== null && loop.delay > 0) {
        const clock = this.makeTickTimer(loop, 'DelayClock', loop.delay);
        const clockUpdate = this.emitTickClockUpdate(clock, loop, 'min', loop.delay);
        handlerActions.push(clockUpdate);
        gates.push(this.tickTimerCondition(clock, loop.delay));
      }
      if (loop.every !== null && loop.every > minStep) {
        const clock = this.makeTickTimer(loop, 'EveryClock', loop.every);
        const clockUpdate = this.emitTickClockUpdate(clock, loop, 'mod', loop.every);
        handlerActions.push(clockUpdate);
        gates.push(this.tickTimerCondition(clock, loop.every));
      }

      let gate = null;
      if (gates.length === 1) gate = gates[0];
      else if (gates.length > 1) {
        gate = gates
          .map((g) => `\\left(${g}\\right)`)
          .join('\\operatorname{and}');
      }

      for (const update of loop.updates) {
        const action = `${update.desmos}\\to ${this.emit(update.expr)}`;
        if (gate) {
          handlerActions.push(
            `\\left\\{${gate}: ${action}, ${update.desmos}\\to ${update.desmos}\\right\\}`,
          );
        } else {
          handlerActions.push(action);
        }
      }
    }

    this.ticker = {
      handlerLatex: handlerActions.join(','),
      minStepLatex: formatNumber(String(minStep), minStep),
      playing: this.tickLoops.some((loop) => loop.auto),
      loops: this.tickLoops.map((loop) => ({
        name: loop.name,
        sourceLine: loop.sourceLine,
        auto: loop.auto,
        every: loop.every,
        delay: loop.delay,
        updates: loop.updates.map((update) => update.name),
        ...(loop.colorUpdates && loop.colorUpdates.length > 0
          ? { colorUpdates: loop.colorUpdates }
          : {}),
      })),
    };
    this.lines.push({
      latex: this.ticker.handlerLatex,
      kind: 'ticker',
      sourceLine: this.tickLoops[0].sourceLine,
      note: 'ticker handler',
    });
  }

  makeTickTimer(loop, suffix, amount) {
    const preferred = this.preferredName(`${loop.name}${suffix}`);
    const clock = this.allocateGlobal(preferred);
    this.lines.push({
      latex: `${clock}=0`,
      kind: 'let',
      sourceLine: loop.sourceLine,
      note: `ticker timer for loop '${loop.name}'`,
    });
    void amount;
    return clock;
  }

  emitTickClockUpdate(clock, loop, mode, threshold) {
    const loc = loop.loc;
    const dt = { type: 'Const', desmos: '\\operatorname{dt}', name: 'dt', loc };
    const clockVar = { type: 'Var', desmos: clock, name: clock, loc };
    const sum = { type: 'Binary', op: '+', left: clockVar, right: dt, loc };
    const limit = { type: 'Num', raw: String(threshold), value: threshold, loc };
    const rhs =
      mode === 'min'
        ? { type: 'BuiltinCall', name: 'min', args: [sum, limit], loc }
        : { type: 'BuiltinCall', name: 'mod', args: [sum, limit], loc };
    return `${clock}\\to ${this.emit(rhs)}`;
  }

  tickTimerCondition(clock, threshold) {
    const limit = formatNumber(String(threshold), threshold);
    return `\\left(${clock}+\\operatorname{dt}\\right)\\ge ${limit}`;
  }

  // ---------------------------------------------------------- debug logging

  /** A short source-like label for a logged expression. */
  logLabel(node) {
    switch (node.type) {
      case 'Identifier':
        return node.name;
      case 'Number':
        return node.raw;
      case 'Bool':
        return node.value ? 'true' : 'false';
      case 'Unary':
        return node.op === 'not'
          ? `not ${this.logLabel(node.operand)}`
          : `${node.op}${this.logLabel(node.operand)}`;
      case 'Binary':
      case 'Logical':
      case 'Compare':
        return `${this.logLabel(node.left)} ${node.op} ${this.logLabel(node.right)}`;
      case 'CompareChain':
        return node.operands
          .map((operand, index) =>
            index === 0 ? this.logLabel(operand) : `${node.ops[index - 1]} ${this.logLabel(operand)}`,
          )
          .join(' ');
      case 'Call':
        return `${this.logLabel(node.callee)}(${node.args.map((arg) => this.logLabel(arg)).join(', ')})`;
      case 'Index': {
        const indices = [node.index, node.index2]
          .filter(Boolean)
          .map((index) => this.logLabel(index))
          .join(', ');
        return `${this.logLabel(node.target)}[${indices}]`;
      }
      case 'Member':
        return `${this.logLabel(node.object)}.${node.property}`;
      case 'Point':
        return `(${node.coords.map((coord) => this.logLabel(coord)).join(', ')})`;
      case 'ListLiteral':
        return `[${node.elements.map((element) => this.logLabel(element)).join(', ')}]`;
      case 'ListComp':
        return `[${this.logLabel(node.body)} for ...]`;
      case 'Range':
        return `${this.logLabel(node.start)}..${this.logLabel(node.end)}${node.step ? `..${this.logLabel(node.step)}` : ''}`;
      case 'If':
        return `if ${this.logLabel(node.cond)} then ${this.logLabel(node.then)} else ${this.logLabel(node.else)}`;
      default:
        return 'value';
    }
  }

  /** Compile-time value of a resolved expression, or undefined when unknown. */
  staticLogValue(node, depth = 0) {
    if (!node || depth > 25) return undefined;
    const valueOf = (child) => this.staticLogValue(child, depth + 1);
    switch (node.type) {
      case 'Num':
        return Number.isFinite(node.value) ? node.value : undefined;
      case 'Bool':
        return node.value ? 1 : 0;
      case 'Color':
        return node.hex || undefined;
      case 'Const': {
        if (node.name === 'inf' || node.name === 'infinity') return undefined;
        const value = CONSTANT_VALUES.get(node.name);
        return Number.isFinite(value) ? value : undefined;
      }
      case 'Unary': {
        const value = valueOf(node.operand);
        if (typeof value !== 'number') return undefined;
        return node.op === '-' ? -value : value;
      }
      case 'Not': {
        const value = valueOf(node.expr);
        return typeof value === 'number' ? (value === 0 ? 1 : 0) : undefined;
      }
      case 'Compare': {
        const left = valueOf(node.left);
        const right = valueOf(node.right);
        if (typeof left !== 'number' || typeof right !== 'number') return undefined;
        return compareStaticValues(node.op, left, right) ? 1 : 0;
      }
      case 'CompareChain': {
        const values = node.operands.map(valueOf);
        if (values.some((value) => typeof value !== 'number')) return undefined;
        for (let i = 0; i < node.ops.length; i++) {
          if (!compareStaticValues(node.ops[i], values[i], values[i + 1])) return 0;
        }
        return 1;
      }
      case 'Logical': {
        const left = valueOf(node.left);
        const right = valueOf(node.right);
        if (typeof left !== 'number' || typeof right !== 'number') return undefined;
        if (node.op === 'and') return left !== 0 && right !== 0 ? 1 : 0;
        return left !== 0 || right !== 0 ? 1 : 0;
      }
      case 'Binary': {
        const left = valueOf(node.left);
        const right = valueOf(node.right);
        if (typeof left !== 'number' || typeof right !== 'number') return undefined;
        let result;
        switch (node.op) {
          case '+': result = left + right; break;
          case '-': result = left - right; break;
          case '*': result = left * right; break;
          case '/': result = right === 0 ? NaN : left / right; break;
          case '%': result = right === 0 ? NaN : left % right; break;
          case '^': result = left ** right; break;
          default: return undefined;
        }
        return Number.isFinite(result) ? result : undefined;
      }
      case 'Var': {
        if (node.name && this.globals.has(node.name)) {
          const symbol = this.globals.get(node.name);
          if (symbol.initial !== undefined) return symbol.initial;
        }
        if (Number.isFinite(node.initialConstant)) return node.initialConstant;
        if (Number.isFinite(node.constant)) return node.constant;
        return undefined;
      }
      case 'Point': {
        const coords = node.coords.map(valueOf);
        return coords.every((v) => typeof v === 'number') ? coords : undefined;
      }
      case 'List': {
        const items = node.items.map(valueOf);
        return items.every((v) => v !== undefined) ? items : undefined;
      }
      case 'Matrix': {
        const rows = node.rows.map((row) => row.map(valueOf));
        return rows.every((row) => row.every((v) => typeof v === 'number')) ? rows : undefined;
      }
      case 'Range': {
        const start = valueOf(node.start);
        const end = valueOf(node.end);
        const step = node.step ? valueOf(node.step) : 1;
        if (typeof start !== 'number' || typeof end !== 'number' || typeof step !== 'number' || step === 0) {
          return undefined;
        }
        const values = [];
        const limit = 200;
        if (step > 0) {
          for (let value = start; value <= end && values.length < limit; value += step) values.push(value);
        } else {
          for (let value = start; value >= end && values.length < limit; value += step) values.push(value);
        }
        return values;
      }
      case 'Index': {
        const target = valueOf(node.target);
        const index = valueOf(node.index);
        if (!Array.isArray(target) || !Number.isInteger(index) || node.filter) return undefined;
        if (node.index2) {
          const col = valueOf(node.index2);
          if (!Number.isInteger(col)) return undefined;
          const row = target[index - 1];
          return Array.isArray(row) ? row[col - 1] : undefined;
        }
        const item = target[index - 1];
        if (node.vector && Array.isArray(item)) return item[0];
        return item;
      }
      case 'Slice': {
        const target = valueOf(node.target);
        const start = valueOf(node.start);
        const end = valueOf(node.end);
        if (!Array.isArray(target) || !Number.isInteger(start) || !Number.isInteger(end)) return undefined;
        return target.slice(start - 1, end);
      }
      case 'Member': {
        if (node.property === 'x' || node.property === 'y') {
          const object = valueOf(node.object);
          if (Array.isArray(object) && typeof object[0] === 'number') {
            return node.property === 'x' ? object[0] : object[1];
          }
        }
        return undefined;
      }
      case 'BuiltinCall': {
        if (node.name === 'length') {
          const value = valueOf(node.args[0]);
          if (Array.isArray(value)) return value.length;
        }
        return undefined;
      }
      default:
        return undefined;
    }
  }

  compileLog(stmt, ctx, loopName = null) {
    // Inside a tick loop, log the live graph variable, not this tick's update expression.
    const logCtx = ctx.inTick ? { ...ctx, tickState: new Map() } : ctx;
    for (const valueAst of stmt.values) {
      const resolved = this.resolveExpr(valueAst, logCtx);
      const label = this.logLabel(valueAst);
      let entry;
      if (resolved.type === 'Color') {
        const hex = resolved.hex || null;
        entry = {
          name: label,
          kind: 'color',
          latex: colorValueLatex(resolved),
          value: hex,
          ...(hex ? { color: hex } : {}),
          sourceLine: stmt.loc.line,
        };
      } else {
        const latex = this.emit(resolved);
        const initial = this.staticLogValue(resolved);
        entry = {
          name: label,
          kind: resolved.shape || 'unknown',
          latex,
          value: initial === undefined ? null : initial,
          sourceLine: stmt.loc.line,
        };
      }
      if (loopName) entry.loop = loopName;
      this.logs.push(entry);
    }
  }

  compilePlot(stmt, options = {}) {
    const baseCtx = { env: options.env || null, allowGraphVars: true, inFunction: false };
    const primary = stmt.primary;
    let latex;

    if (stmt.fors.length > 0) {
      if (primary.type === 'Equation' || isRelationAst(primary)) {
        this.error(
          "A 'for' clause can only follow a plot expression, not an equation or inequality.",
          stmt.loc,
          'E_PLOT',
        );
      }
      const reservedLoopNames = new Set(this.usedDesmos);
      const clauseParts = [];
      const clauseEnv = baseCtx.env;
      const seen = new Set();
      let continuousIntervals = 0;
      for (const clause of stmt.fors) {
        this.checkNameFormat(clause.name, clause.nameLoc, 'loop variable');
        this.checkNotReserved(clause.name, clause.nameLoc, 'loop variable');
        if (seen.has(clause.name)) {
          this.error(`Loop variable '${clause.name}' is used more than once in this plot's 'for' clauses.`, clause.nameLoc, 'E_NAME');
        }
        seen.add(clause.name);

        const loopDesmos = this.freshName(this.preferredName(clause.name), reservedLoopNames);

        if (clause.iterable.type === 'Range' && clause.iterable.step === null) {
          continuousIntervals++;
          if (continuousIntervals > 1) {
            this.error(
              "Desmos can only parameterize a 2D plot with one continuous interval (a..b). For a grid or multiple discrete loops, give each range a step, like 1..3..1.",
              clause.loc,
              'E_PLOT',
            );
          }
          const lo = this.resolveExpr(clause.iterable.start, { ...baseCtx, env: clauseEnv });
          const hi = this.resolveExpr(clause.iterable.end, { ...baseCtx, env: clauseEnv });
          clauseParts.push({
            kind: 'interval',
            name: clause.name,
            desmos: loopDesmos,
            lo,
            hi,
            shape: 'number',
          });
        } else {
          const iterable = this.resolveExpr(clause.iterable, { ...baseCtx, env: clauseEnv });
          const elementShape =
            iterable.shape === 'list' ? iterable.elementShape || 'unknown' : 'unknown';
          clauseParts.push({
            kind: 'list',
            name: clause.name,
            desmos: loopDesmos,
            iterable,
            shape: elementShape,
          });
        }
        // The body sees all loop variables; later iterables still resolve in the outer scope.
      }

      let bodyEnv = baseCtx.env;
      for (const part of clauseParts) {
        bodyEnv = extendEnv(bodyEnv, part.name, {
          kind: 'loop',
          name: part.name,
          desmos: part.desmos,
          shape: part.shape,
        });
      }
      const resolvedBody = this.resolveExpr(primary, { ...baseCtx, env: bodyEnv });
      const clausesText = clauseParts
        .map((part) => {
          if (part.kind === 'interval') {
            return `${this.atomicWrap(part.lo, this.emit(part.lo))}\\le ${part.desmos}\\le ${this.atomicWrap(part.hi, this.emit(part.hi))}`;
          }
          return `${part.desmos}=${this.emit(part.iterable)}`;
        })
        .join(',');
      latex = `${this.emit(resolvedBody)}\\operatorname{for}${clausesText}`;
    } else {
      if (primary.type === 'Equation') {
        const left = this.resolveExpr(primary.left, baseCtx);
        const right = this.resolveExpr(primary.right, baseCtx);
        latex = `${this.emit(left)}=${this.emit(right)}`;
      } else if (primary.type === 'Compare') {
        if (primary.op === '==') {
          // 'plot y == x^2' is accepted as a friendly synonym for an equation.
          const left = this.resolveExpr(primary.left, baseCtx);
          const right = this.resolveExpr(primary.right, baseCtx);
          latex = `${this.emit(left)}=${this.emit(right)}`;
        } else if (primary.op === '!=') {
          this.error(
            "Desmos cannot graph '!='. Plot an equation or an inequality instead.",
            primary.loc,
            'E_PLOT',
          );
        } else {
          const resolved = this.resolveExpr(primary, baseCtx);
          const condition = this.condFor(resolved, true);
          if (condition === null) this.error('This comparison cannot be graphed.', primary.loc, 'E_PLOT');
          latex = condition;
        }
      } else if (primary.type === 'CompareChain') {
        const resolved = this.resolveExpr(primary, baseCtx);
        const condition = this.condFor(resolved, true);
        if (condition === null) this.error('This comparison cannot be graphed.', primary.loc, 'E_PLOT');
        latex = condition;
      } else {
        const resolved = this.resolveExpr(primary, baseCtx);
        latex = this.emit(resolved);
      }

      if (stmt.where) {
        const condition = this.resolveExpr(stmt.where, baseCtx);
        latex += this.restrictionFor(condition);
      }
    }

    const style = this.resolvePlotStyle(stmt.style || [], baseCtx);
    if (style && style.__colorVar) this.colorLinkLines.push({ style });
    this.lines.push({
      latex,
      kind: 'plot',
      sourceLine: stmt.loc.line,
      note: 'plot',
      ...(style ? { style } : {}),
    });
  }

  resolvePlotStyle(options, ctx) {
    if (options.length === 0) return null;
    const style = {};
    let clickableOption = null;
    let actionOption = null;
    const duplicate = (canonical, option) => {
      this.error(`Plot style '${option.key}' is set more than once.`, option.keyLoc ?? option.value.loc, 'E_STYLE');
    };

    for (const option of options) {
      const loc = option.keyLoc ?? option.value.loc ?? {};
      switch (option.key) {
        case 'color': {
          if ('color' in style) duplicate('color', option);
          const value = this.resolveExpr(option.value, ctx);
          if (value.type !== 'Color') {
            this.error(
              "Plot style 'color' needs a color, like rgb(255, 0, 0) or a color variable.",
              option.value.loc ?? loc,
              'E_STYLE',
            );
          }
          this.applyColorToStyle(style, value);
          const colorVar =
            value.colorVar ||
            (option.value.type === 'Identifier' && this.globals.get(option.value.name)?.kind === 'color'
              ? option.value.name
              : null);
          if (colorVar) style.__colorVar = colorVar;
          break;
        }
        case 'fill':
        case 'fillOpacity': {
          if ('fillOpacity' in style) duplicate('fillOpacity', option);
          const value = this.constantNumber(option.value, ctx, 'fill opacity');
          this.checkOpacity(value, 'Fill opacity', option.value.loc ?? loc);
          style.fillOpacity = value;
          break;
        }
        case 'outline':
        case 'lineOpacity': {
          if ('lineOpacity' in style) duplicate('lineOpacity', option);
          const value = this.constantNumber(option.value, ctx, 'outline opacity');
          this.checkOpacity(value, 'Outline opacity', option.value.loc ?? loc);
          style.lineOpacity = value;
          break;
        }
        case 'width':
        case 'lineWidth': {
          if ('lineWidth' in style) duplicate('lineWidth', option);
          const value = this.constantNumber(option.value, ctx, 'line width');
          if (!(value > 0)) {
            this.error(`Line width must be greater than 0, but got ${value}.`, option.value.loc ?? loc, 'E_STYLE');
          }
          style.lineWidth = value;
          break;
        }
        case 'pointSize': {
          if ('pointSize' in style) duplicate('pointSize', option);
          const value = this.constantNumber(option.value, ctx, 'point size');
          if (!(value > 0)) {
            this.error(`Point size must be greater than 0, but got ${value}.`, option.value.loc ?? loc, 'E_STYLE');
          }
          style.pointSize = value;
          break;
        }
        case 'pointOpacity': {
          if ('pointOpacity' in style) duplicate('pointOpacity', option);
          const value = this.constantNumber(option.value, ctx, 'point opacity');
          this.checkOpacity(value, 'Point opacity', option.value.loc ?? loc);
          style.pointOpacity = value;
          break;
        }
        case 'lineStyle': {
          if ('lineStyle' in style) duplicate('lineStyle', option);
          const value = option.value;
          const name = value.type === 'Identifier' ? value.name : null;
          if (name !== 'solid' && name !== 'dashed' && name !== 'dotted') {
            this.error(
              "Plot style 'lineStyle' must be solid, dashed, or dotted.",
              value.loc ?? loc,
              'E_STYLE',
            );
          }
          style.lineStyle = name;
          break;
        }
        case 'visible':
        case 'draggable':
        case 'clickable': {
          const key = option.key;
          if (key in style || `${key}Dynamic` in style) duplicate(key, option);
          if (key === 'clickable') clickableOption = option;
          this.applyBooleanStyle(style, key, option, ctx);
          break;
        }
        case 'action': {
          if ('action' in style) duplicate('action', option);
          actionOption = option;
          const value = option.value;
          if (value.type !== 'Identifier') {
            this.error(
              "Plot style 'action' needs an action name, like action = bump.",
              value.loc ?? loc,
              'E_STYLE',
            );
          }
          const action = this.actions.get(value.name);
          if (!action) {
            const hint = suggestName(value.name, [...this.actionNames.keys()]);
            this.error(
              `I don't know an action called '${value.name}'.${hint} Define actions with action ${value.name} { ... } before this plot.`,
              value.loc ?? loc,
              'E_STYLE',
            );
          }
          style.action = action.name;
          style.actionLatex = action.latex;
          break;
        }
        default:
          this.error(`Unknown plot style '${option.key}'.`, loc, 'E_STYLE');
      }
    }
    if (clickableOption && !actionOption) {
      this.error(
        "Plot style 'clickable' needs an action. Add action = <action name>.",
        clickableOption.keyLoc ?? clickableOption.value.loc,
        'E_STYLE',
      );
    }
    if (actionOption && !clickableOption) {
      style.clickable = true;
    }
    return style;
  }

  applyBooleanStyle(style, key, option, ctx) {
    const loc = option.value.loc ?? option.keyLoc ?? {};
    const boolCtx = { ...ctx, allowGraphVars: false };
    const value = this.resolveExpr(option.value, boolCtx);
    if (value.type === 'Color' || (value.shape && value.shape !== 'number' && value.shape !== 'unknown')) {
      this.error(
        `Plot style '${key}' needs true or false, like true, false, or show > 0.`,
        loc,
        'E_STYLE',
      );
    }
    const staticValue = staticNumberOf(value);
    if (staticValue !== null) {
      style[key] = staticValue !== 0;
      return;
    }
    const initialRaw = this.staticLogValue(value);
    const initial =
      typeof initialRaw === 'number' && Number.isFinite(initialRaw) ? initialRaw !== 0 : null;
    if (initial !== null) style[key] = initial;
    style[`${key}Dynamic`] = { latex: this.emit(value), initial };
  }

  checkOpacity(value, label, loc) {
    if (!(value >= 0 && value <= 1)) {
      this.error(`${label} must be between 0 and 1, but got ${value}.`, loc, 'E_STYLE');
    }
  }

  constantNumber(node, ctx, what) {
    if (node.type === 'Identifier') {
      const binding = lookupEnv(ctx.env, node.name);
      if (binding && binding.kind === 'shapeParam') {
        const resolved = binding.node;
        if (resolved.type === 'Color') {
          this.error(`'${node.name}' is a color, not a number.`, node.loc, 'E_STYLE');
        }
        const value = staticNumberOf(resolved);
        if (value !== null) return value;
        this.error(`The ${what} must be a fixed number, but '${node.name}' is not constant.`, node.loc, 'E_STYLE');
      }
    }
    switch (node.type) {
      case 'Number': {
        if (!Number.isFinite(node.value)) {
          this.error(`The number '${node.raw}' is too large for Desmos to store.`, node.loc, 'E_NUMBER');
        }
        return node.value;
      }
      case 'Unary': {
        if (node.op !== '-' && node.op !== '+') {
          this.error(`The ${what} must be a fixed number.`, node.loc, 'E_STYLE');
        }
        const value = this.constantNumber(node.operand, ctx, what);
        return node.op === '-' ? -value : value;
      }
      case 'Binary': {
        const left = this.constantNumber(node.left, ctx, what);
        const right = this.constantNumber(node.right, ctx, what);
        let result;
        switch (node.op) {
          case '+': result = left + right; break;
          case '-': result = left - right; break;
          case '*': result = left * right; break;
          case '/': result = left / right; break;
          case '%': result = left % right; break;
          case '^': result = left ** right; break;
          default:
            this.error(`The ${what} must be a fixed number.`, node.loc, 'E_STYLE');
        }
        if (!Number.isFinite(result)) {
          this.error(`The ${what} must be a finite number.`, node.loc, 'E_STYLE');
        }
        return result;
      }
      case 'Member': {
        const value = this.resolveExpr(node, ctx);
        if (value.type === 'Num') return value.value;
        this.error(`The ${what} must be a fixed number.`, node.loc, 'E_STYLE');
        break;
      }
      case 'Identifier': {
        const name = node.name;
        if (BUILTIN_CONSTANTS.has(name)) {
          const value = CONSTANT_VALUES.get(name);
          if (Number.isFinite(value)) return value;
          this.error(`'${name}' is not a finite number.`, node.loc, 'E_STYLE');
        }
        const symbol = this.globals.get(name);
        if (symbol) {
          if (symbol.kind === 'color') {
            this.error(`'${name}' is a color, not a number.`, node.loc, 'E_STYLE');
          }
          if (symbol.kind === 'fn') {
            this.error(`'${name}' is a function, not a number.`, node.loc, 'E_STYLE');
          }
          if (Number.isFinite(symbol.constant)) return symbol.constant;
          this.error(`The ${what} must be a fixed number, but '${name}' is not constant.`, node.loc, 'E_STYLE');
        }
        this.error(`I don't know what '${name}' means here. Top-level names must be defined before they are used.`, node.loc, 'E_UNDEFINED');
        break;
      }
      default:
        this.error(`The ${what} must be a fixed number, such as 0.5 or a constant.`, node.loc ?? {}, 'E_STYLE');
    }
  }

  resolveColorCall(node, ctx, name) {
    if (ctx.inFunction) {
      this.error('Colors can only be created at the top level and in tick loops.', node.loc, 'E_COLOR');
    }
    if (ctx.inTick) ctx = { ...ctx, inColorTick: true };
    if (name === 'rgb' || name === 'color') {
      if (node.args.length !== 3) {
        this.error(`'${name}' expects 3 arguments: ${name}(red, green, blue).`, node.loc, 'E_ARITY');
      }
      const specs = [
        this.resolveColorNumber(node.args[0], ctx, 'red channel'),
        this.resolveColorNumber(node.args[1], ctx, 'green channel'),
        this.resolveColorNumber(node.args[2], ctx, 'blue channel'),
      ];
      if (specs.every((spec) => spec.kind === 'const')) {
        return makeColorNode(specs[0].value, specs[1].value, specs[2].value, node.loc);
      }
      return dynamicColorNode({ op: 'rgb', channels: specs }, node.loc);
    }
    if (name === 'hsv') {
      if (node.args.length !== 3) {
        this.error("'hsv' expects 3 arguments: hsv(hue, saturation, value).", node.loc, 'E_ARITY');
      }
      const specs = [
        this.resolveColorNumber(node.args[0], ctx, 'hue'),
        this.resolveColorNumber(node.args[1], ctx, 'saturation'),
        this.resolveColorNumber(node.args[2], ctx, 'value'),
      ];
      if (specs.every((spec) => spec.kind === 'const')) {
        const color = makeHsvColorNode(specs[0].value, specs[1].value, specs[2].value, node.loc);
        color.spec = { op: 'hsv', channels: specs };
        return color;
      }
      return dynamicColorNode({ op: 'hsv', channels: specs }, node.loc);
    }
    if (name === 'mix') {
      if (node.args.length !== 3) {
        this.error("'mix' expects 3 arguments: mix(color1, color2, amount).", node.loc, 'E_ARITY');
      }
      const a = this.resolveColorArg(node.args[0], ctx, 'mix');
      const b = this.resolveColorArg(node.args[1], ctx, 'mix');
      const t = this.resolveColorNumber(node.args[2], ctx, 'mix amount');
      if (t.kind === 'const') this.checkOpacity(t.value, 'Mix amount', node.args[2].loc ?? node.loc);
      if (!a.dynamic && !b.dynamic && t.kind === 'const') {
        return blendColorNodes(a, b, t.value, node.loc);
      }
      return dynamicColorNode(
        { op: 'mix', a: colorToSpec(a), b: colorToSpec(b), amount: t },
        node.loc,
      );
    }
    if (name === 'lighten' || name === 'darken') {
      if (node.args.length !== 2) {
        this.error(`'${name}' expects 2 arguments: ${name}(color, amount).`, node.loc, 'E_ARITY');
      }
      const color = this.resolveColorArg(node.args[0], ctx, name);
      const amount = this.resolveColorNumber(node.args[1], ctx, `${name} amount`);
      if (amount.kind === 'const') {
        this.checkOpacity(amount.value, `${name} amount`, node.args[1].loc ?? node.loc);
      }
      if (!color.dynamic && amount.kind === 'const') {
        const target =
          name === 'lighten' ? makeColorNode(255, 255, 255, node.loc) : makeColorNode(0, 0, 0, node.loc);
        return blendColorNodes(color, target, amount.value, node.loc);
      }
      return dynamicColorNode(
        { op: name, color: colorToSpec(color), amount },
        node.loc,
      );
    }
    this.error(`Unknown color helper '${name}'.`, node.loc, 'E_COLOR');
  }

  resolveColorNumber(node, ctx, what) {
    const resolved = this.resolveExpr(node, ctx);
    if (resolved.type === 'Color') {
      this.error(`The ${what} needs a number, not a color.`, node.loc ?? {}, 'E_COLOR');
    }
    if (resolved.shape && resolved.shape !== 'number' && resolved.shape !== 'unknown') {
      this.error(`The ${what} needs a number.`, node.loc ?? {}, 'E_COLOR');
    }
    const staticValue = staticNumberOf(resolved);
    if (staticValue !== null) return { kind: 'const', value: staticValue };
    const initial = initialNumberOf(resolved);
    return {
      kind: 'expr',
      latex: this.emit(resolved),
      initial: Number.isFinite(initial) ? initial : null,
    };
  }

  resolveColorArg(node, ctx, name) {
    const value = this.resolveExpr(node, ctx);
    if (value.type !== 'Color') {
      this.error(
        `'${name}' expects a color value, like rgb(255, 0, 0) or a color variable.`,
        node.loc ?? value.loc,
        'E_COLOR',
      );
    }
    return value;
  }

  combineBinary(op, left, right, loc) {
    const ls = left.shape || 'unknown';
    const rs = right.shape || 'unknown';
    const lm = isMatrixLike(ls);
    const rm = isMatrixLike(rs);
    if (!lm && !rm) return { shape: binaryShape(op, left, right) };
    const leftLabel = shapeLabel(ls, left.dims);
    const rightLabel = shapeLabel(rs, right.dims);
    const ld = dimsOf(left);
    const rd = dimsOf(right);

    if (op === '+' || op === '-') {
      const verb = op === '+' ? 'add' : 'subtract';
      if (lm && rm) {
        if (ls !== rs) {
          this.error(`Cannot ${verb} ${leftLabel} and ${rightLabel}.`, loc, 'E_MATRIX');
        }
        if (ld && rd && !sameDims(ld, rd)) {
          this.error(
            `Cannot ${verb} a ${dimsText(ld)} ${ls} and a ${dimsText(rd)} ${rs}; their sizes must match.`,
            loc,
            'E_MATRIX',
          );
        }
        const dims = ld || rd;
        return { shape: ls, ...(dims ? { dims: { rows: dims.rows, cols: dims.cols } } : {}) };
      }
      const otherShape = lm ? rs : ls;
      if (otherShape !== 'unknown') {
        this.error(`Cannot ${verb} ${leftLabel} and ${rightLabel}.`, loc, 'E_MATRIX');
      }
      const dims = lm ? ld : rd;
      return { shape: lm ? ls : rs, ...(dims ? { dims } : {}) };
    }

    if (op === '*') {
      if (lm && rm) {
        if (ld && rd) {
          if (ld.cols !== rd.rows) {
            this.error(
              `Cannot multiply a ${dimsText(ld)} ${ls} and a ${dimsText(rd)} ${rs}: their inner dimensions do not match.`,
              loc,
              'E_MATRIX',
            );
          }
          const dims = { rows: ld.rows, cols: rd.cols };
          const shape = rs === 'vector' && dims.cols === 1 ? 'vector' : 'matrix';
          return { shape, dims };
        }
        if (ls === 'vector' && rs === 'vector') return { shape: 'unknown' };
        if (rs === 'vector') return { shape: 'vector' };
        return { shape: 'matrix' };
      }
      const matrixNode = lm ? left : right;
      const otherShape = lm ? rs : ls;
      if (otherShape !== 'unknown' && otherShape !== 'number') {
        this.error(
          `Cannot multiply ${leftLabel} and ${rightLabel}. A matrix or vector can only be multiplied by a number or compatible matrix/vector.`,
          loc,
          'E_MATRIX',
        );
      }
      const dims = dimsOf(matrixNode);
      return { shape: matrixNode.shape, ...(dims ? { dims } : {}) };
    }

    if (op === '/') {
      if (rm) {
        this.error('Cannot divide by a matrix or vector. Multiply by its inverse with ^-1 instead.', loc, 'E_MATRIX');
      }
      if (lm) {
        if (rs !== 'unknown' && rs !== 'number') {
          this.error(`Cannot divide ${leftLabel} by ${rightLabel}. A matrix or vector can only be divided by a number.`, loc, 'E_MATRIX');
        }
        const dims = dimsOf(left);
        return { shape: ls, ...(dims ? { dims } : {}) };
      }
      return { shape: 'unknown' };
    }

    if (op === '^') {
      if (rm) this.error('The exponent cannot be a matrix or vector.', loc, 'E_MATRIX');
      if (lm) {
        if (ls === 'vector') {
          this.error('A vector cannot be raised to a power. Use matrix multiplication or dot(u, v).', loc, 'E_MATRIX');
        }
        if (ld && ld.rows !== ld.cols) {
          this.error(`Only a square matrix can be raised to a power, but this matrix is ${dimsText(ld)}.`, loc, 'E_MATRIX');
        }
        const exponent = staticNumberOf(right);
        if (exponent !== null && !Number.isInteger(exponent)) {
          this.error(`A matrix can only be raised to an integer power, but got ${exponent}.`, loc, 'E_MATRIX');
        }
        return { shape: 'matrix', ...(ld ? { dims: { rows: ld.rows, cols: ld.cols } } : {}) };
      }
      return { shape: 'unknown' };
    }

    return { shape: 'unknown' };
  }

  // -------------------------------------------------------------- resolving

  resolveExpr(node, ctx) {
    switch (node.type) {
      case 'Number': {
        if (!Number.isFinite(node.value)) {
          this.error(`The number '${node.raw}' is too large for Desmos to store.`, node.loc, 'E_NUMBER');
        }
        return { type: 'Num', raw: node.raw, value: node.value, loc: node.loc, shape: 'number' };
      }
      case 'Bool':
        return { type: 'Bool', value: node.value, loc: node.loc, shape: 'number' };
      case 'Identifier':
        return this.resolveIdentifier(node, ctx);
      case 'Unary': {
        if (node.op === 'not') {
          const operand = this.resolveExpr(node.operand, ctx);
          if (isMatrixLike(operand.shape)) {
            this.error(
              `'not' needs a number or condition, not ${shapeLabel(operand.shape, operand.dims)}.`,
              node.loc,
              'E_MATRIX',
            );
          }
          return { type: 'Not', expr: operand, loc: node.loc, shape: 'number' };
        }
        if (node.op === '+') return this.resolveExpr(node.operand, ctx);
        const operand = this.resolveExpr(node.operand, ctx);
        return {
          type: 'Unary',
          op: '-',
          operand,
          loc: node.loc,
          ...(isMatrixLike(operand.shape)
            ? { shape: operand.shape, ...(operand.dims ? { dims: operand.dims } : {}) }
            : { shape: 'number' }),
        };
      }
      case 'Binary': {
        const left = this.resolveExpr(node.left, ctx);
        const right = this.resolveExpr(node.right, ctx);
        if (node.op === '%') {
          if (isMatrixLike(left.shape) || isMatrixLike(right.shape)) {
            this.error('The remainder operator % cannot be used with matrices or vectors.', node.loc, 'E_MATRIX');
          }
          return { type: 'BuiltinCall', name: 'mod', args: [left, right], loc: node.loc, shape: 'number' };
        }
        const result = this.combineBinary(node.op, left, right, node.loc);
        return {
          type: 'Binary',
          op: node.op,
          left,
          right,
          loc: node.loc,
          ...result,
        };
      }
      case 'Compare':
        return {
          type: 'Compare',
          op: node.op,
          left: this.resolveExpr(node.left, ctx),
          right: this.resolveExpr(node.right, ctx),
          loc: node.loc,
          shape: 'number',
        };
      case 'CompareChain':
        return {
          type: 'CompareChain',
          operands: node.operands.map((o) => this.resolveExpr(o, ctx)),
          ops: node.ops,
          loc: node.loc,
          shape: 'number',
        };
      case 'Logical':
        return {
          type: 'Logical',
          op: node.op,
          left: this.resolveExpr(node.left, ctx),
          right: this.resolveExpr(node.right, ctx),
          loc: node.loc,
          shape: 'number',
        };
      case 'If': {
        const cond = this.resolveExpr(node.cond, ctx);
        const thenBranch = this.resolveExpr(node.then, ctx);
        const elseBranch = this.resolveExpr(node.else, ctx);
        return {
          type: 'If',
          cond,
          then: thenBranch,
          else: elseBranch,
          loc: node.loc,
          ...mergeBranchShapes(thenBranch, elseBranch),
        };
      }
      case 'Range': {
        const step = node.step ? this.resolveExpr(node.step, ctx) : null;
        if (
          step &&
          ((step.type === 'Num' && step.value === 0) ||
            (step.type === 'Unary' && step.operand.type === 'Num' && step.operand.value === 0))
        ) {
          this.error('A range step cannot be zero.', node.step.loc, 'E_RANGE');
        }
        return {
          type: 'Range',
          start: this.resolveExpr(node.start, ctx),
          end: this.resolveExpr(node.end, ctx),
          step,
          loc: node.loc,
          shape: 'list',
          elementShape: 'number',
        };
      }
      case 'Point': {
        if (node.coords.length !== 2) {
          this.error(
            'Desmoscript targets the 2D graphing calculator, so a point needs exactly two coordinates: (x, y).',
            node.loc,
            'E_POINT',
          );
        }
        return {
          type: 'Point',
          coords: node.coords.map((c) => this.resolveExpr(c, ctx)),
          loc: node.loc,
          shape: 'point',
        };
      }
      case 'ListLiteral': {
        const hasNonRowNested = node.elements.some(
          (el) => el.type === 'Range' || el.type === 'ListComp',
        );
        if (hasNonRowNested) {
          const el = node.elements.find((e) => e.type === 'Range' || e.type === 'ListComp');
          this.error(
            'Desmos lists cannot contain other lists. Use a list of points like [(1, 2), (3, 4)] instead.',
            el.loc ?? node.loc,
            'E_LIST',
          );
        }
        const nestedCount = node.elements.filter((el) => el.type === 'ListLiteral').length;
        if (nestedCount > 0) {
          if (nestedCount !== node.elements.length) {
            const bad = node.elements.find((el) => el.type !== 'ListLiteral');
            this.error(
              'A matrix must be a list of rows with the same number of columns, like [[1, 2], [3, 4]]. Lists cannot mix rows and single values.',
              bad?.loc ?? node.loc,
              'E_MATRIX',
            );
          }
          if (node.elements.length > 32) {
            this.error('Desmos supports matrices with at most 32 rows.', node.loc, 'E_MATRIX');
          }
          const rows = [];
          let colCount = null;
          for (let r = 0; r < node.elements.length; r++) {
            const rowAst = node.elements[r];
            const badCell = rowAst.elements.find(
              (el) => el.type === 'ListLiteral' || el.type === 'Range' || el.type === 'ListComp',
            );
            if (badCell) {
              this.error(
                'Matrix rows cannot contain lists. Nested matrices are not supported.',
                badCell.loc ?? rowAst.loc,
                'E_MATRIX',
              );
            }
            if (rowAst.elements.length > 32) {
              this.error('Desmos supports matrices with at most 32 columns.', rowAst.loc ?? node.loc, 'E_MATRIX');
            }
            if (colCount === null) colCount = rowAst.elements.length;
            else if (rowAst.elements.length !== colCount) {
              this.error(
                `Every row of a matrix needs the same number of columns. Row 1 has ${colCount} columns, but row ${r + 1} has ${rowAst.elements.length}.`,
                rowAst.loc ?? node.loc,
                'E_MATRIX',
              );
            }
            const cells = rowAst.elements.map((e) => {
              const cell = this.resolveExpr(e, ctx);
              if (cell.type === 'Color' || (cell.shape !== 'number' && cell.shape !== 'unknown')) {
                this.error(
                  `Matrix entries need numbers, but got ${cell.type === 'Color' ? 'a color' : shapeLabel(cell.shape, cell.dims)}.`,
                  e.loc ?? rowAst.loc ?? node.loc,
                  'E_MATRIX',
                );
              }
              return cell;
            });
            rows.push(cells);
          }
          return {
            type: 'Matrix',
            rows,
            vector: false,
            loc: node.loc,
            shape: 'matrix',
            dims: { rows: rows.length, cols: colCount },
          };
        }
        const items = node.elements.map((e) => this.resolveExpr(e, ctx));
        const firstShape = items[0]?.shape || 'unknown';
        const uniform = firstShape !== 'unknown' && items.every((item) => item.shape === firstShape);
        return {
          type: 'List',
          items,
          loc: node.loc,
          shape: 'list',
          elementShape: uniform ? firstShape : 'unknown',
        };
      }
      case 'ListComp': {
        if (
          node.body.type === 'ListLiteral' ||
          node.body.type === 'Range' ||
          node.body.type === 'ListComp'
        ) {
          this.error(
            'Desmos lists cannot contain other lists. A comprehension body must be a number or a point.',
            node.body.loc ?? node.loc,
            'E_LIST',
          );
        }
        const reserved = new Set([...this.usedDesmos, ...boundDesmosNames(ctx.env)]);
        const seen = new Set();
        const clauses = [];
        // Iterables are resolved in the surrounding scope; the body sees all loop variables.
        for (const clause of node.clauses) {
          this.checkNameFormat(clause.name, clause.nameLoc, 'loop variable');
          this.checkNotReserved(clause.name, clause.nameLoc, 'loop variable');
          if (seen.has(clause.name)) {
            this.error(`Loop variable '${clause.name}' is repeated in this comprehension.`, clause.nameLoc, 'E_NAME');
          }
          seen.add(clause.name);
          const iterable = this.resolveExpr(clause.iterable, ctx);
          const desmos = this.freshName(this.preferredName(clause.name), reserved);
          clauses.push({ name: clause.name, desmos, iterable });
        }
        let bodyEnv = ctx.env;
        for (const clause of clauses) {
          const elementShape =
            clause.iterable.shape === 'list'
              ? clause.iterable.elementShape || 'unknown'
              : 'unknown';
          bodyEnv = extendEnv(bodyEnv, clause.name, {
            kind: 'loop',
            name: clause.name,
            desmos: clause.desmos,
            shape: elementShape,
          });
        }
        const body = this.resolveExpr(node.body, { ...ctx, env: bodyEnv });
        return {
          type: 'ListComp',
          body,
          clauses,
          loc: node.loc,
          shape: 'list',
          elementShape: body.shape || 'unknown',
        };
      }
      case 'Index': {
        const target = this.resolveExpr(node.target, ctx);
        const targetShape = target.shape || 'unknown';
        if (targetShape === 'matrix' || targetShape === 'vector') {
          const isVector = targetShape === 'vector';
          if (node.index.type === 'Range' || (node.index2 && node.index2.type === 'Range')) {
            this.error(
              isVector
                ? 'Vector slices are not supported. Read one element with v[i].'
                : 'Matrix slices are not supported. Read one element with A[row, col].',
              node.index.loc ?? node.loc,
              'E_INDEX',
            );
          }
          if (isBooleanAst(node.index) || (node.index2 && isBooleanAst(node.index2))) {
            this.error(
              isVector
                ? 'Vectors cannot be filtered by index. Read one element with v[i].'
                : 'Matrices cannot be filtered by index. Read one element with A[row, col].',
              node.index.loc ?? node.loc,
              'E_INDEX',
            );
          }
          if (isVector) {
            if (node.index2) {
              this.error(
                `'${nodeTargetName(node)}' is a vector, so it has one index: v[i]. Use a matrix for two indices.`,
                node.loc,
                'E_MATRIX',
              );
            }
            const index = this.resolveMatrixIndex(node.index, ctx, 'Vector index');
            return {
              type: 'Index',
              target,
              index,
              vector: true,
              loc: node.loc,
              shape: 'number',
            };
          }
          if (!node.index2) {
            this.error(
              `'${nodeTargetName(node)}' is a matrix, so it needs a row and column: M[row, col].`,
              node.loc,
              'E_MATRIX',
            );
          }
          const row = this.resolveMatrixIndex(node.index, ctx, 'Row index');
          const col = this.resolveMatrixIndex(node.index2, ctx, 'Column index');
          return {
            type: 'Index',
            target,
            index: row,
            index2: col,
            loc: node.loc,
            shape: 'number',
          };
        }
        if (node.index2) {
          if (targetShape === 'list') {
            this.error(
              'A list has one index, like xs[i]. Use a matrix for A[row, col].',
              node.loc,
              'E_INDEX',
            );
          }
          const row = this.resolveMatrixIndex(node.index, ctx, 'Row index');
          const col = this.resolveMatrixIndex(node.index2, ctx, 'Column index');
          return {
            type: 'Index',
            target,
            index: row,
            index2: col,
            loc: node.loc,
            shape: 'number',
          };
        }
        if (node.index.type === 'Range') {
          if (node.index.step) {
            this.error(
              'List slices do not take a step. Write L[start..end].',
              node.index.loc,
              'E_INDEX',
            );
          }
          return {
            type: 'Slice',
            target,
            start: this.resolveExpr(node.index.start, ctx),
            end: this.resolveExpr(node.index.end, ctx),
            loc: node.loc,
            shape: 'list',
            elementShape:
              target.shape === 'list' ? target.elementShape || 'unknown' : 'unknown',
          };
        }
        const filter = isBooleanAst(node.index);
        const index = this.resolveExpr(node.index, ctx);
        if (filter) {
          return {
            type: 'Index',
            target,
            index,
            filter,
            loc: node.loc,
            shape: 'list',
            elementShape:
              target.shape === 'list' ? target.elementShape || 'unknown' : 'unknown',
          };
        }
        const elementShape =
          target.shape === 'list' ? target.elementShape || 'unknown' : 'unknown';
        return {
          type: 'Index',
          target,
          index,
          filter,
          loc: node.loc,
          shape: elementShape,
        };
      }
      case 'Member': {
        if (node.object.type === 'Identifier' && node.object.name === 'grid') {
          return this.resolveGridMember(node, ctx);
        }
        const object = this.resolveExpr(node.object, ctx);
        if (object.type === 'Color') {
          const channels = ['r', 'g', 'b', 'h', 's', 'v'];
          if (!channels.includes(node.property)) {
            this.error(
              "A color has only '.r', '.g', '.b', '.h', '.s', and '.v' channels, not '.${node.property}'.",
              node.propLoc ?? node.loc,
              'E_MEMBER',
            );
          }
          if (object.dynamic) {
            this.error(
              `Color channels like '.${node.property}' need a fixed color. Use the variables that build the color instead.`,
              node.propLoc ?? node.loc,
              'E_COLOR',
            );
          }
          const channel =
            node.property === 'h' || node.property === 's' || node.property === 'v'
              ? rgbToHsv(object)[node.property]
              : object[node.property];
          return { type: 'Num', raw: String(channel), value: channel, loc: node.loc, shape: 'number' };
        }
        if (node.property === 'length' || node.property === 'len') {
          const listShape = object.shape || 'unknown';
          if (listShape !== 'unknown' && listShape !== 'list') {
            const subject =
              node.object.type === 'Identifier' ? `'${node.object.name}'` : 'this value';
            this.error(
              `'.${node.property}' only works on a list, but ${subject} is ${shapeLabel(listShape)}.`,
              node.propLoc ?? node.loc,
              'E_MEMBER',
            );
          }
          return {
            type: 'BuiltinCall',
            name: 'length',
            args: [object],
            loc: node.loc,
            shape: 'number',
          };
        }
        if (node.property !== 'x' && node.property !== 'y') {
          this.error(
            `A 2D point has only '.x' and '.y', not '.${node.property}'.`,
            node.propLoc ?? node.loc,
            'E_MEMBER',
          );
        }
        const shape = object.shape || 'unknown';
        const pointList = shape === 'list' && object.elementShape === 'point';
        if (shape !== 'unknown' && shape !== 'point' && !pointList) {
          const subject =
            node.object.type === 'Identifier' ? `'${node.object.name}'` : 'this value';
          this.error(
            `'.${node.property}' only works on a point, but ${subject} is ${shapeLabel(shape)}. A point looks like (x, y).`,
            node.propLoc ?? node.loc,
            'E_MEMBER',
          );
        }
        return {
          type: 'Member',
          object,
          property: node.property,
          loc: node.loc,
          shape: 'number',
        };
      }
      case 'Call':
        return this.resolveCall(node, ctx);
      default:
        this.error(`Internal compiler error: unknown expression '${node.type}'.`, node.loc, 'E_INTERNAL');
    }
  }

  resolveIdentifier(node, ctx) {
    const name = node.name;
    const binding = lookupEnv(ctx.env, name);
    if (binding) {
      if (binding.kind === 'fn') {
        this.error(`Function '${name}' must be called with arguments, like ${name}(x).`, node.loc, 'E_CALL');
      }
      if (binding.kind === 'shapeParam') {
        return { ...binding.node, loc: node.loc };
      }
      if (binding.kind === 'local') {
        binding.record.refCount++;
        return {
          type: 'LocalRef',
          id: binding.id,
          name,
          loc: node.loc,
          shape: binding.shape || 'unknown',
          ...(binding.dims ? { dims: binding.dims } : {}),
        };
      }
      return {
        type: 'Var',
        desmos: binding.desmos,
        name,
        loc: node.loc,
        shape: binding.shape || 'unknown',
        ...(binding.dims ? { dims: binding.dims } : {}),
      };
    }

    if (ctx.inTick) {
      if (ctx.tickLocals.has(name)) return ctx.tickLocals.get(name);
      if (!ctx.inColorTick && ctx.tickState.has(name)) return ctx.tickState.get(name);
      if (ctx.tickColorState && ctx.tickColorState.has(name)) {
        const color = ctx.tickColorState.get(name);
        return {
          type: 'Color',
          dynamic: Boolean(color.dynamic),
          r: color.r,
          g: color.g,
          b: color.b,
          hex: color.hex,
          ...(color.spec ? { spec: color.spec } : {}),
          loc: node.loc,
          shape: 'color',
        };
      }
      if (name === 'dt') {
        if (ctx.inAction) {
          this.error("Click actions do not have a time step, so 'dt' is only available inside a tick loop.", node.loc, 'E_NAME');
        }
        if (ctx.topCall) {
          this.error("'dt' is only available inside a tick loop. It is not available in a top-level update call.", node.loc, 'E_NAME');
        }
        return {
          type: 'Const',
          desmos: '\\operatorname{dt}',
          name: 'dt',
          loc: node.loc,
          shape: 'number',
        };
      }
    }
    if (name === 'dt') {
      this.error(
        "'dt' is only available inside a tick loop. It is the time in milliseconds since the last tick.",
        node.loc,
        'E_NAME',
      );
    }
    if (name === 'grid') {
      this.error(
        "'grid' is a settings block. Use a setting like grid.left, grid.right, grid.bottom, grid.top, or grid.aspect.",
        node.loc,
        'E_GRID',
      );
    }

    if (BUILTIN_CONSTANTS.has(name)) {
      return {
        type: 'Const',
        desmos: BUILTIN_CONSTANTS.get(name),
        name,
        loc: node.loc,
        shape: 'number',
      };
    }
    if (this.globals.has(name)) {
      const symbol = this.globals.get(name);
      if (symbol.kind === 'fn') {
        this.error(`Function '${name}' must be called with arguments, like ${name}(x).`, node.loc, 'E_CALL');
      }
      if (symbol.kind === 'color') {
        if (ctx.inFunction) {
          this.error('Colors can only be used at the top level and in plot styles.', node.loc, 'E_COLOR');
        }
        if (this.tickColorGuard === name) {
          this.error(
            `Color '${name}' cannot be changed by a tick loop using its own previous value. Use a numeric variable for the changing amount.`,
            node.loc,
            'E_COLOR',
          );
        }
        return {
          type: 'Color',
          dynamic: Boolean(symbol.color.dynamic),
          r: symbol.color.r,
          g: symbol.color.g,
          b: symbol.color.b,
          hex: symbol.color.hex,
          ...(symbol.color.spec ? { spec: symbol.color.spec } : {}),
          loc: node.loc,
          shape: 'color',
          colorVar: name,
        };
      }
      return {
        type: 'Var',
        desmos: symbol.desmos,
        name,
        loc: node.loc,
        shape: symbol.shape || 'unknown',
        ...(symbol.dims ? { dims: symbol.dims } : {}),
        constant: Number.isFinite(symbol.constant) ? symbol.constant : null,
        initialConstant: Number.isFinite(symbol.constant) ? symbol.constant : null,
        dynamic: this.tickUpdatedNames.has(name),
      };
    }
    if (name === 'x' || name === 'y') {
      if (ctx.allowGraphVars) {
        return { type: 'Var', desmos: name, name, loc: node.loc, shape: 'number' };
      }
      this.error(
        `'${name}' is a graph variable; it can only be used inside plot statements (or as a function parameter).`,
        node.loc,
        'E_NAME',
      );
    }
    if (name === 't' && ctx.allowGraphVars) {
      return { type: 'Var', desmos: 't', name, loc: node.loc, shape: 'number' };
    }

    const candidates = [
      ...this.globals.keys(),
      ...BUILTIN_CONSTANTS.keys(),
      ...Object.keys(BUILTINS),
      ...(ctx.allowGraphVars ? ['x', 'y', 't'] : []),
      ...(ctx.inFunction ? ['x', 'y'] : []),
    ];
    const hint = suggestName(name, candidates);
    this.error(
      `I don't know what '${name}' means here.${hint}${hint ? '' : ' Top-level names must be defined before they are used.'}`,
      node.loc,
      'E_UNDEFINED',
    );
  }

  resolveCall(node, ctx) {
    const name = node.callee.name;

    if (COLOR_BUILTIN_NAMES.has(name)) {
      return this.resolveColorCall(node, ctx, name);
    }

    if (name === 'vector') {
      if (node.args.length === 0) {
        this.error("'vector' expects at least 1 number, like vector(1, 2, 3).", node.loc, 'E_ARITY');
      }
      if (node.args.length > 32) {
        this.error('Desmos supports vectors with at most 32 elements.', node.loc, 'E_MATRIX');
      }
      const items = node.args.map((a) => {
        const item = this.resolveExpr(a, ctx);
        this.checkCellValue(item, a.loc ?? node.loc, 'Vector entry');
        return item;
      });
      return {
        type: 'Matrix',
        rows: items.map((item) => [item]),
        vector: true,
        loc: node.loc,
        shape: 'vector',
        dims: { rows: items.length, cols: 1 },
      };
    }

    if (name === 'sum' || name === 'prod') {
      return this.resolveReduction(node, ctx, name === 'prod');
    }

    if (Object.prototype.hasOwnProperty.call(BUILTINS, name)) {
      const def = BUILTINS[name];
      if (node.args.length < def.minArgs || node.args.length > def.maxArgs) {
        this.error(
          `'${name}' expects ${arityText(def.minArgs, def.maxArgs)}, but got ${node.args.length}.`,
          node.loc,
          'E_ARITY',
        );
      }
      const args = node.args.map((a) => this.resolveExpr(a, ctx));
      if (MATRIX_INPUT_BUILTINS.has(name)) {
        if (name === 'dot') {
          for (const [arg, label] of [
            [args[0], 'first argument'],
            [args[1], 'second argument'],
          ]) {
            if (arg.type === 'Color' || (arg.shape !== 'unknown' && arg.shape !== 'vector')) {
              this.error(
                `'dot' needs two vectors, but the ${label} is ${shapeLabel(arg.shape, arg.dims)}.`,
                node.loc,
                'E_MATRIX',
              );
            }
          }
          if (args[0].dims && args[1].dims && args[0].dims.rows !== args[1].dims.rows) {
            this.error(
              `'dot' needs vectors with the same length, but got lengths ${args[0].dims.rows} and ${args[1].dims.rows}.`,
              node.loc,
              'E_MATRIX',
            );
          }
          return { type: 'BuiltinCall', name, args, loc: node.loc, shape: 'number' };
        }
        const arg = args[0];
        if (arg.type === 'Color' || (arg.shape !== 'unknown' && !isMatrixLike(arg.shape))) {
          this.error(
            `'${name}' needs a matrix or vector, but got ${shapeLabel(arg.shape, arg.dims)}.`,
            node.args[0].loc ?? node.loc,
            'E_MATRIX',
          );
        }
        if ((name === 'det' || name === 'trace') && arg.dims && arg.dims.rows !== arg.dims.cols) {
          this.error(
            `'${name}' needs a square matrix, but this matrix is ${dimsText(arg.dims)}.`,
            node.args[0].loc ?? node.loc,
            'E_MATRIX',
          );
        }
        let shape = 'number';
        let dims;
        if (name === 'transpose') {
          shape = 'matrix';
          if (arg.dims) dims = { rows: arg.dims.cols, cols: arg.dims.rows };
        } else if (name === 'rref') {
          shape = 'matrix';
          if (arg.dims) dims = { rows: arg.dims.rows, cols: arg.dims.cols };
        }
        return { type: 'BuiltinCall', name, args, loc: node.loc, shape, ...(dims ? { dims } : {}) };
      }
      let shape = 'number';
      if (LIST_SHAPE_BUILTINS.has(name)) {
        if ((name === 'sort' || name === 'unique' || name === 'shuffle') && args[0]?.shape === 'list') {
          shape = 'list';
        } else if (name === 'repeat' || name === 'join') {
          shape = 'list';
        } else {
          shape = 'unknown';
        }
      }
      return {
        type: 'BuiltinCall',
        name,
        args,
        loc: node.loc,
        shape,
        ...(shape === 'list' && (name === 'sort' || name === 'unique' || name === 'shuffle')
          ? { elementShape: args[0].elementShape || 'unknown' }
          : shape === 'list'
            ? { elementShape: 'unknown' }
            : {}),
      };
    }

    // A local/parameter with this name shadows any global function.
    const binding = lookupEnv(ctx.env, name);
    if (binding) {
      this.error(`'${name}' is a value, not a function, so it cannot be called with ( ).`, node.loc, 'E_CALL');
    }

    const symbol = this.globals.get(name);
    if (!symbol) {
      const candidates = [
        ...[...this.globals.values()].filter((s) => s.kind === 'fn').map((s) => s.name),
        ...Object.keys(BUILTINS),
        'sum',
        'prod',
      ];
      const hint = suggestName(name, candidates);
      this.error(
        `I don't know a function called '${name}'.${hint}${hint ? '' : ' Top-level names must be defined before they are used.'}`,
        node.loc,
        'E_UNDEFINED',
      );
    }
    if (symbol.kind !== 'fn') {
      this.error(`'${name}' is a value, not a function, so it cannot be called with ( ).`, node.loc, 'E_CALL');
    }
    if (symbol === this.currentFunction) {
      this.error(
        `Recursive functions are not supported by Desmos. Rewrite '${name}' with a list comprehension, or use sum(expression, i, start, end) for a running total.`,
        node.loc,
        'E_RECURSION',
      );
    }
    if (symbol.arity !== node.args.length) {
      this.error(
        `Function '${name}' expects ${symbol.arity} argument${symbol.arity === 1 ? '' : 's'}, but got ${node.args.length}.`,
        node.loc,
        'E_ARITY',
      );
    }
    return {
      type: 'UserCall',
      symbol,
      args: node.args.map((a) => this.resolveExpr(a, ctx)),
      loc: node.loc,
      shape: symbol.returnShape || 'unknown',
      ...(symbol.returnDims ? { dims: symbol.returnDims } : {}),
    };
  }

  resolveReduction(node, ctx, isProd) {
    const args = node.args;
    const name = isProd ? 'prod' : 'sum';
    if (!isProd && args.length === 1) {
      // sum(list) is Desmos' total(list)
      return {
        type: 'BuiltinCall',
        name: 'total',
        args: [this.resolveExpr(args[0], ctx)],
        loc: node.loc,
        shape: 'number',
      };
    }
    if (args.length !== 4) {
      this.error(
        isProd
          ? "prod() takes four arguments: prod(expression, variable, start, end), like prod(k, k, 1, 5)."
          : "sum() takes a list, or four arguments: sum(expression, variable, start, end), like sum(k^2, k, 1, 10).",
        node.loc,
        'E_ARITY',
      );
    }
    const varArg = args[1];
    if (varArg.type !== 'Identifier') {
      this.error(
        `The second argument to ${name}() must be a variable name, like i in ${name}(i^2, i, 1, 5).`,
        varArg.loc ?? node.loc,
        'E_ARG',
      );
    }
    this.checkNameFormat(varArg.name, varArg.loc, 'sum variable');
    this.checkNotReserved(varArg.name, varArg.loc, 'sum variable');

    const start = this.resolveExpr(args[2], ctx);
    const end = this.resolveExpr(args[3], ctx);
    const reserved = new Set([...this.usedDesmos, ...boundDesmosNames(ctx.env)]);
    const desmos = this.freshName(this.preferredName(varArg.name), reserved);
    const bodyEnv = extendEnv(ctx.env, varArg.name, {
      kind: 'loop',
      name: varArg.name,
      desmos,
      shape: 'number',
    });
    const body = this.resolveExpr(args[0], { ...ctx, env: bodyEnv });
    return {
      type: isProd ? 'Prod' : 'Sum',
      index: { name: varArg.name, desmos },
      start,
      end,
      body,
      loc: node.loc,
      shape: 'number',
    };
  }

  // -------------------------------------------------------------- emitting

  emit(node) {
    switch (node.type) {
      case 'Num':
        return formatNumber(node.raw, node.value);
      case 'Const':
        return node.desmos;
      case 'Var':
        return node.desmos;
      case 'Bool':
        return node.value ? '1' : '0';
      case 'Color':
        this.error(
          'A color cannot be used in a math expression. Use it with a plot style such as with color = accent.',
          node.loc ?? {},
          'E_COLOR',
        );
        break;
      case 'Unary': {
        const inner = this.emit(node.operand);
        if (node.operand.type === 'Matrix' || isMatrixLike(node.operand.shape) || precedence(node.operand) < 4) {
          return `-\\left(${inner}\\right)`;
        }
        return `-${inner}`;
      }
      case 'Binary':
        return this.emitBinary(node);
      case 'BuiltinCall': {
        const def = BUILTINS[node.name];
        return def.emit(node.args.map((a) => this.emit(a)));
      }
      case 'UserCall':
        return `${node.symbol.desmos}\\left(${node.args.map((a) => this.emit(a)).join(',')}\\right)`;
      case 'Sum':
      case 'Prod': {
        const start = this.atomicWrap(node.start, this.emit(node.start));
        const end = this.atomicWrap(node.end, this.emit(node.end));
        const macro = node.type === 'Sum' ? '\\sum' : '\\prod';
        return `${macro}_{${node.index.desmos}=${start}}^{${end}}\\left(${this.emit(node.body)}\\right)`;
      }
      case 'Point':
        return `\\left(${node.coords.map((c) => this.emit(c)).join(',')}\\right)`;
      case 'List':
        return `\\left[${node.items.map((i) => this.emit(i)).join(',')}\\right]`;
      case 'Matrix': {
        const body = node.rows
          .map((row) => row.map((cell) => this.emit(cell)).join('&'))
          .join('\\\\');
        return `\\begin{bmatrix}${body}\\end{bmatrix}`;
      }
      case 'Range':
        return this.emitRange(node);
      case 'Slice': {
        const base = this.atomicWrap(node.target, this.emit(node.target));
        const start = this.atomicWrap(node.start, this.emit(node.start));
        const end = this.atomicWrap(node.end, this.emit(node.end));
        return `${base}\\left[${start}...${end}\\right]`;
      }
      case 'Index': {
        const base = this.atomicWrap(node.target, this.emit(node.target));
        if (node.index2) {
          return `${base}\\left[${this.emit(node.index)};${this.emit(node.index2)}\\right]`;
        }
        if (node.vector) {
          return `${base}\\left[${this.emit(node.index)};1\\right]`;
        }
        if (node.filter) {
          const condition = this.condFor(node.index, true);
          if (condition === null) {
            this.error(
              "Desmos cannot filter a list with this condition. Use a comparison without '!=', such as xs > 0.",
              node.index.loc ?? node.loc,
              'E_FILTER',
            );
          }
          return `${base}\\left[${condition}\\right]`;
        }
        return `${base}\\left[${this.emit(node.index)}\\right]`;
      }
      case 'Member': {
        const base = this.atomicWrap(node.object, this.emit(node.object));
        return `${base}.${node.property}`;
      }
      case 'ListComp': {
        const clauses = node.clauses.map((c) => `${c.desmos}=${this.emit(c.iterable)}`).join(',');
        return `\\left(${this.emit(node.body)}\\operatorname{for}${clauses}\\right)`;
      }
      case 'If':
        return this.emitIf(node.cond, this.emit(node.then), this.emit(node.else), node.loc);
      case 'Compare':
      case 'CompareChain':
      case 'Logical':
      case 'Not':
        return this.emitIf(node, '1', '0', node.loc ?? { line: null, col: null });
      default:
        this.error(`Internal compiler error: cannot emit '${node.type}'.`, node.loc ?? {}, 'E_INTERNAL');
    }
  }

  emitBinary(node) {
    const { op, left, right } = node;
    const leftStr = this.emit(left);
    const rightStr = this.emit(right);

    if (op === '+' || op === '-') {
      // Adding or subtracting a negated value flips the sign. This keeps
      // generated LaTeX tidy ("a + -b" becomes "a-b").
      if (right.type === 'Unary' && right.op === '-') {
        const inner = right.operand;
        const innerStr = this.emit(inner);
        const needsParens = precedence(inner) <= 1 || inner.type === 'Unary';
        const wrapped = needsParens ? `\\left(${innerStr}\\right)` : innerStr;
        const flipped = op === '+' ? '-' : '+';
        return `${leftStr}${flipped}${wrapped}`;
      }
      const wrapped = precedence(right) <= 1 ? `\\left(${rightStr}\\right)` : rightStr;
      return `${leftStr}${op}${wrapped}`;
    }

    if (op === '*') {
      const l = left.type === 'Unary' || precedence(left) < 2 ? `\\left(${leftStr}\\right)` : leftStr;
      const r =
        right.type === 'Unary' || precedence(right) < 3 ? `\\left(${rightStr}\\right)` : rightStr;
      return `${l}\\cdot ${r}`;
    }

    if (op === '/') {
      return `\\frac{${leftStr}}{${rightStr}}`;
    }

    if (op === '%') {
      return `\\operatorname{mod}\\left(${leftStr},${rightStr}\\right)`;
    }

    if (op === '^') {
      const base = precedence(left) < 5 ? `\\left(${leftStr}\\right)` : leftStr;
      return `${base}^{${rightStr}}`;
    }

    this.error(`Internal compiler error: unknown binary operator '${op}'.`, node.loc ?? {}, 'E_INTERNAL');
  }

  emitRange(node) {
    const startStr = this.emit(node.start);
    const endStr = this.emit(node.end);
    const startWrapped = this.atomicWrap(node.start, startStr);
    const endWrapped = this.atomicWrap(node.end, endStr);

    if (!node.step || (node.step.type === 'Num' && node.step.value === 1)) {
      return `\\left[${startWrapped}...${endWrapped}\\right]`;
    }
    // [a, a + step ... b]
    const second = { type: 'Binary', op: '+', left: node.start, right: node.step };
    const secondStr = this.emit(second);
    return `\\left[${startWrapped},${this.atomicWrap(second, secondStr)}...${endWrapped}\\right]`;
  }

  /** Wrap a node in parentheses unless it is already atomic. */
  atomicWrap(node, text) {
    return precedence(node) < 5 ? `\\left(${text}\\right)` : text;
  }

  // ------------------------------------------------------------- conditions
  // Desmos conditions are inequalities/equalities with and/or (no general not,
  // and no != in piecewise conditions). condFor returns a native Desmos
  // condition that is true exactly when `node` has truthiness `truth`, or null
  // when no single native condition exists.

  condFor(node, truth) {
    switch (node.type) {
      case 'Bool':
        if (node.value === truth) return '1=1';
        return '1=0';

      case 'Compare': {
        const l = this.emit(node.left);
        const r = this.emit(node.right);
        switch (node.op) {
          case '<':
            return truth ? `${l}<${r}` : `${l}\\ge ${r}`;
          case '<=':
            return truth ? `${l}\\le ${r}` : `${l}>${r}`;
          case '>':
            return truth ? `${l}>${r}` : `${l}\\le ${r}`;
          case '>=':
            return truth ? `${l}\\ge ${r}` : `${l}<${r}`;
          case '==':
            return truth ? `${l}=${r}` : null;
          case '!=':
            return truth ? null : `${l}=${r}`;
          default:
            this.error(`Unknown comparison '${node.op}'.`, node.loc ?? {}, 'E_INTERNAL');
        }
        break;
      }

      case 'CompareChain': {
        const operands = node.operands.map((o) => this.emit(o));
        const opLatex = (op) =>
          op === '<=' ? '\\le ' : op === '>=' ? '\\ge ' : op;
        const flip = (op) =>
          op === '<' ? '\\ge ' : op === '<=' ? '>' : op === '>' ? '\\le ' : '<';
        if (truth) {
          let out = operands[0];
          for (let i = 0; i < node.ops.length; i++) {
            out += `${opLatex(node.ops[i])}${operands[i + 1]}`;
          }
          return out;
        }
        const parts = [];
        for (let i = 0; i < node.ops.length; i++) {
          parts.push(this.wrapCondition(`${operands[i]}${flip(node.ops[i])}${operands[i + 1]}`));
        }
        return parts.join('\\operatorname{or}');
      }

      case 'Logical': {
        if (node.op === 'and') {
          const a = this.condFor(node.left, truth);
          const b = this.condFor(node.right, truth);
          if (a === null || b === null) return null;
          const joiner = truth ? '\\operatorname{and}' : '\\operatorname{or}';
          return `${this.wrapCondition(a)}${joiner}${this.wrapCondition(b)}`;
        }
        const a = this.condFor(node.left, truth);
        const b = this.condFor(node.right, truth);
        if (a === null || b === null) return null;
        const joiner = truth ? '\\operatorname{or}' : '\\operatorname{and}';
        return `${this.wrapCondition(a)}${joiner}${this.wrapCondition(b)}`;
      }

      case 'Not':
        return this.condFor(node.expr, !truth);

      default: {
        if (truth) return null;
        const value = this.emit(node);
        return `${this.atomicWrap(node, value)}=0`;
      }
    }
  }

  wrapCondition(text) {
    return `\\left(${text}\\right)`;
  }

  emitIf(cond, thenStr, elseStr, loc) {
    const whenTrue = this.condFor(cond, true);
    if (whenTrue !== null) {
      return `\\left\\{${whenTrue}: ${thenStr}, ${elseStr}\\right\\}`;
    }
    const whenFalse = this.condFor(cond, false);
    if (whenFalse !== null) {
      return `\\left\\{${whenFalse}: ${elseStr}, ${thenStr}\\right\\}`;
    }
    // Neither polarity has one native condition. Split and/or/not structurally.
    if (cond.type === 'Logical') {
      if (cond.op === 'and') {
        const nested = this.emitIf(cond.right, thenStr, elseStr, loc);
        return this.emitIf(cond.left, nested, elseStr, loc);
      }
      const nested = this.emitIf(cond.right, thenStr, elseStr, loc);
      return this.emitIf(cond.left, thenStr, nested, loc);
    }
    if (cond.type === 'Not') {
      return this.emitIf(cond.expr, elseStr, thenStr, loc);
    }
    this.error('Internal compiler error: could not build an if expression.', loc ?? {}, 'E_INTERNAL');
  }

  restrictionFor(cond) {
    const native = this.condFor(cond, true);
    if (native !== null) return `\\left\\{${native}\\right\\}`;
    const booleanValue = this.emitIf(cond, '1', '0', cond.loc);
    return `\\left\\{${booleanValue}=1\\right\\}`;
  }
}

/** Compile a parsed AST (or source string) to an array of Desmos lines. */
export function compileAst(ast, source = '') {
  return new Compiler(source).compileProgram(ast);
}
