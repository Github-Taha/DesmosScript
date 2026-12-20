# Desmoscript

**Desmoscript v1.18 · Write math, get Desmos equations.**

Desmoscript is a small, friendly programming language that compiles directly to plain LaTeX expressions for the [Desmos Graphing Calculator](https://www.desmos.com/calculator). Write readable programs with named variables, functions, reusable shape blocks that can contain other shapes, pieces, lists, matrices, vectors, loops, ticker-driven live variables, update blocks, and click actions — watch them graph live in the web playground, or copy the generated expressions into Desmos and they run as-is.

No runtime, no libraries, no dependencies. The compiler is plain JavaScript (ES modules) and runs in Node.js and in the browser.

![Desmoscript playground](docs/playground.png)

## Quick start

You need **Node.js 18 or newer**. There is nothing to install.

```bash
cd desmos-lang
npm start
# → Desmoscript playground running at http://localhost:5173/web/
```

Open [http://localhost:5173/web/](http://localhost:5173/web/), open the **Load example** bar at the top of the editor to pick an example, and edit. Use **Import** and **Export** in the editor header to load a `.desmo` file or save the current program. Give a program a name at the top with `# name: Heart Curve` and **Export** saves it as `Heart Curve.desmo`. The program compiles as you type (or press **Ctrl/⌘ + Enter**). For long programs, switch **Auto compile** off in the editor footer and compile with **Reset & run** or **Ctrl/⌘ + Enter** when ready: generated LaTeX appears in the middle pane, the **Debug console** shows any `log` values, and the **Live graph** on the right draws your `plot` statements in an embedded Desmos calculator. Recompiling or pressing **Reset** resets Desmos variables and ticker values to their original source values. Use the **−** button in any pane header to minimize that pane. To use the full calculator, click **Copy all equations** and paste into [desmos.com/calculator](https://www.desmos.com/calculator). Use **Output tab** in the header to open the equations and live graph in a separate tab; edits in the editor tab appear there live. (The playground is served by a tiny local static server because browsers won't load ES modules from `file://`.)

### The live graph and your Desmos API key

The playground loads the [Desmos API](https://www.desmos.com/api) in the browser to draw the graph. Configuration lives in `web/config.js`:

- `DESMOS_API_KEY` — the Desmos API key (a working key is already filled in). You can also override it per page load with `?apiKey=YOUR_KEY`.
- `DESMOS_API_VERSION` — the API script version (currently `v1.13`).

Desmos API keys are client-side by design, so there is no server to configure. Definition rows (`let`, `fn`, and generated helpers) are loaded into the calculator so plots can use them, but only `plot` rows are drawn; that keeps helper and function graphs from cluttering the picture. Every expression stays copyable for pasting into the full calculator, where you can also click a `let` row to make it a slider.

If the Desmos script can't load (offline, blocked, or an invalid key), the graph pane shows a **Try again** button and the rest of the playground — compiling, copying, and error messages — keeps working. The bundled key is a Desmos trial key, so Desmos may show a small "Desmos Trial Key" notice inside the graph; dismiss it with its ×. For production use, supply your own key in `web/config.js` or via `?apiKey=`.

### From the command line

```bash
# Compile a file to Desmos-ready LaTeX
node src/cli.js examples/wave.desmo

# Or use the npm script
npm run compile -- examples/wave.desmo --check

# Read from stdin
echo 'plot y = x^2' | node src/cli.js -
```

Output:

```latex
a_{amplitude}=2
f_{frequency}=1.5
d_{damping}=0.15
w_{wave}\left(x\right)=a_{amplitude}\cdot e^{\left(-d_{damping}\right)\cdot x}\cdot \sin\left(f_{frequency}\cdot x\right)
y=w_{wave}\left(x\right)\left\{0\le x\le 4\cdot \pi\right\}
y=a_{amplitude}\cdot \cos\left(f_{frequency}\cdot x\right)\left\{0\le x\le 4\cdot \pi\right\}
```

Select all of the output, copy it, and paste into any empty expression row in Desmos. Each source-level definition or plot becomes one Desmos expression.

CLI options:

| Option | Meaning |
| --- | --- |
| `--lang-version <v>` | Compile with a specific language version (`1.0`, `1.1`, `1.2`, `1.3`, `1.4`, `1.5`, `1.6`, `1.7`, `1.8`, `1.9`, `1.10`, `1.11`, `1.12`, `1.13`, `1.14`, `1.15`, `1.16`, `1.17`, or `1.18`). |
| `--json` | Print a JSON object with `lines`, `symbols`, `logs`, version metadata, and errors, useful for tools. |
| `--check` | Compile only; print errors and exit with a status code. |
| `--no-color` | Disable ANSI colors in error output. |
| `-h`, `--help` | Show help. |
| `-v`, `--version` | Show the current language version. |

Exit codes: `0` success, `1` compile/read error, `2` bad command-line usage.

## Versions and older programs

The current language version is **Desmoscript v1.18**. Every new language addition gets a new version, and the previous compiler is saved in `versions/` so old programs keep working.

| Version | Reference | Additions |
| --- | --- | --- |
| v1.0 | [v1.0 reference](docs/versions/v1.0.md) | Core language: variables, functions, lists, sums, plots, and built-ins. |
| v1.1 | [v1.1 reference](docs/versions/v1.1.md) | Ticker loops (`tick`), live variables, and ticker metadata. |
| v1.2 | [v1.2 reference](docs/versions/v1.2.md) | Colors, HSV, plot styles, color editing, and the visible Ticker row. |
| v1.3 | [v1.3 reference](docs/versions/v1.3.md) | Version comments, version selection, and saved old compilers. |
| v1.4 | [v1.4 reference](docs/versions/v1.4.md) | Stricter `.x`/`.y` errors when the value is not a point, plus saved v1.3 compiler. |
| v1.5 | [v1.5 reference](docs/versions/v1.5.md) | List length with `.length` and `.len`, plus saved v1.4 compiler. |
| v1.6 | [v1.6 reference](docs/versions/v1.6.md) | Grid control (`grid { ... }`), live grid updates, and dynamic colors, plus saved v1.5 compiler. |
| v1.7 | [v1.7 reference](docs/versions/v1.7.md) | Matrices and vectors: literals, indexing, editing, arithmetic, and matrix built-ins, plus saved v1.6 compiler. |
| v1.8 | [v1.8 reference](docs/versions/v1.8.md) | Live canvas aspect (`aspect = actual`) and live `grid.aspect` reads, plus saved v1.7 compiler. |
| v1.9 | [v1.9 reference](docs/versions/v1.9.md) | Desmos color variables for color definitions, plus editable dynamic colors, blends, and saved v1.8 compiler. |
| v1.10 | [v1.10 reference](docs/versions/v1.10.md) | `log` debug statements, the playground debug console, live logged values, full variable reset on recompile or reset, and saved v1.9 compiler. |
| v1.11 | [v1.11 reference](docs/versions/v1.11.md) | Plot `visible` and point `draggable` styles, live visibility and dragging from variables, and saved v1.10 compiler. |
| v1.12 | [v1.12 reference](docs/versions/v1.12.md) | Named `action` blocks and `clickable`/`action` plot styles for click updates, and saved v1.11 compiler. |
| v1.13 | [v1.13 reference](docs/versions/v1.13.md) | Program name comments (`# name: My Program`), `result.name`, named `.desmo` exports, and saved v1.12 compiler. |
| v1.14 | [v1.14 reference](docs/versions/v1.14.md) | Multi-variable `update` blocks, `name()` calls in tick loops and actions, guarded calls with `if condition then name()`, and saved v1.13 compiler. |
| v1.15 | [v1.15 reference](docs/versions/v1.15.md) | Direct top-level `name()` update calls that run an update block once, and saved v1.14 compiler. |
| v1.16 | [v1.16 reference](docs/versions/v1.16.md) | Shorthand `+=`/`-=`/`*=`/`/=` updates, multiline plot clauses, empty blocks, richer editor highlighting, function docstrings, and saved v1.15 compiler. |
| v1.17 | [v1.17 reference](docs/versions/v1.17.md) | Shape blocks (`shape name(params) { plot ... }`) for reusable groups of plots, shape docstrings, and saved v1.16 compiler. |
| v1.18 | [v1.18 reference](docs/versions/v1.18.md) | Nested `shape` calls inside shape bodies, `E_RECURSION` errors for shape cycles, and saved v1.17 compiler. |

Each version has its own standalone reference in [the version docs](docs/versions/README.md), and every built-in has a summary in [the built-in reference](docs/builtins.md). Use it when you work with an older compiler. Each reference is also a webpage: with the server running, open `http://localhost:5173/web/docs/` (or click the version links in the playground or docs page). Run `npm run docs:build` after editing the Markdown references.

Put a version comment at the top of a program to load it with that version's saved compiler:

```desmos
# desmoscript v1.2
let ocean = rgb(45, 112, 179)
plot y = sin(x) with color = ocean
```

The comment is ignored by the old compilers, so the same file also works in older tools. You can also choose a version by hand:

```bash
node src/cli.js old-program.desmo --lang-version 1.2
```

```js
const result = compile(source, { version: '1.2' });
```

In the playground, the **Version** menu selects a compiler, and a version comment switches the menu automatically. Without a comment or option, the current version (v1.18) is used. Unknown versions report an `E_VERSION` error. See [the changelog](CHANGELOG.md) and [the saved compiler guide](versions/README.md).

## A taste of the language

```desmos
# A bouncing ball: periodic parabolic arcs made with mod().
let width = 2
let bounces = 4

fn bounce(x) {
  let u = mod(x, width) / width
  return 4 * u * (1 - u)
}

plot y = bounce(x) where 0 <= x <= width * bounces
plot y = 0 where 0 <= x <= width * bounces
```

```desmos
# Lists, comprehensions, filters, and two ways to write a sum.
let squares = [n^2 for n in 1..10]
let totalSquares = sum(squares)
let formulaSum = sum(n^2, n, 1, 10)
let bigSquares = squares[squares > 50]

plot (n, n^2) for n in 1..10..1
plot (n, sum(k, k, 1, n)) for n in 1..8..1
```

```desmos
# Piecewise functions and reusable helpers.
fn smoothstep(x) {
  let t = clamp(x, 0, 1)
  return t * t * (3 - 2 * t)
}

fn step(x) = if x < 0 then 0 else if x < 1 then x else 1

plot y = smoothstep(x) where -1 <= x <= 2
plot y = step(x)
```

```desmos
# Ticker loops reassign variables on every tick.
let angle = 0
let pulse = 0

tick orbit auto every 50 ms {
  angle = angle + dt / 1000 * 2
}

tick slow delay 1000 ms {
  pulse = pulse + 0.05
}

plot (2 * cos(angle), 2 * sin(angle))
plot (1.2 * cos(pulse), 1.2 * sin(pulse))
```

Desmoscript takes care of Desmos' quirks for you:

- **Readable names** become valid Desmos identifiers: `radius` → `r_{radius}`, `max_speed` → `m_{maxSpeed}`. Collisions get a numeric suffix.
- **Ticker loops** (`tick`) reassign variables through the Desmos ticker, with optional `every` intervals, `delay` starts, and automatic start.
- **Grid control** (`grid { ... }`) sets viewport bounds, zoom, aspect ratio, grid lines, axes, and arrows. `aspect = actual` uses the real graph canvas aspect to size the missing range and updates when the graph resizes; tick loops can update the grid live.
- **Desmos color variables** make every color definition a real Desmos variable such as `c = rgb(3, 2, 1)`, so you can edit the color in Desmos and choose it in a plot's color menu. Dynamic colors and blends emit `rgb`/`hsv` expressions that update with their variables, and plot colors animate live.
- **`if`/`else`** becomes Desmos piecewise expressions, including `!=`, `not`, and combined conditions.
- **Block functions** with local `let`s are inlined or automatically lifted into helper functions, because Desmos functions can't have statements.
- **`where` domain windows** become native Desmos restrictions when possible, and a reliable fallback otherwise.
- **Lists and loops** use Desmos list comprehensions, slices, filters, `\sum`, and `\prod`.
- **Friendly errors** point at the exact column, show the source line, and suggest fixes for typos and unsupported features.

## Examples

All examples live in `examples/` and are also available in the playground's **Load example** bar.

| File | What it shows |
| --- | --- |
| `hello-parabola.desmo` | Sliders, a vertex-form parabola, and plotting a point. |
| `unit-circle.desmo` | A continuous parametric curve with `for t in 0..2*pi`. |
| `lists.desmo` | Comprehensions, list filters, sigma notation, and plotted points. |
| `wave.desmo` | Functions, `e` and `pi`, and `where` domain windows. |
| `piecewise.desmo` | `if`/`else`, block functions, and automatically lifted helpers. |
| `bouncing.desmo` | Periodic arcs built from `mod()`. |
| `heart.desmo` | A filled implicit inequality and a parametric outline. |
| `ticker.desmo` | Two ticker loops updating live variables, with an interval and a delayed start. |
| `styled.desmo` | Custom colors, fill and outline opacity, line width, and point styling. |
| `matrices.desmo` | Defining and editing a matrix and vector, then using them in live calculations. |

Every example is compiled and checked in the test suite, and the generated output has been validated against the live Desmos calculator (each expression is accepted and parses without errors, multi-line output pastes into separate Desmos expressions, and each example draws cleanly in the playground's embedded graph). Each manifest entry also carries a `view` rectangle that the playground uses as the graph's initial zoom and pan.

## Language overview

The full reference is in [the language reference](docs/language.md). Here is the short version:

- **Top-level statements**: `let name = expr` (or just `name = expr`), `fn name(params) = expr`, block functions, `plot ...`, `tick` loops, `action name { ... }` click actions, `update name { ... }` update blocks, `log` debug statements, and a leading `# name: My Program` comment that names the program.
- **Expressions**: numbers (including `1.5e21`), arithmetic (`+ - * / % ^`), comparisons (`== != < <= > >=`, chains like `0 <= x <= 1`), logic (`and or not`, plus `&& || !`), `if cond then a else b`, lists `[a, b, c]`, ranges `a..b` and `a..b..step`, list comprehensions, indexing/slices/filters, list length with `.length`/`.len`, points `(x, y)` with `.x`/`.y`, matrices/vectors `[[1, 2], [3, 4]]` and `vector(1, 2, 3)`, and `sum`/`prod`.
- **Matrices and vectors**: write matrices as `[[1, 2], [3, 4]]` and column vectors as `vector(1, 2, 3)`, read entries with `A[row, col]` or `v[i]`, use them in arithmetic and matrix built-ins (`transpose`, `det`, `trace`, `rank`, `rref`, `dot`), and edit whole values (`A = ...`) or elements (`A[1, 2] = 5`, `v[2] = 7`) at the top level or inside tick loops. See [section 10 of the reference](docs/language.md#10-matrices-and-vectors).
- **Plots**:
  - `plot y = x^2`, `plot y == x^2`, `plot x^2 + y^2 <= 5`
  - `plot y = sin(x) where 0 <= x <= 2*pi`
  - `plot (cos(t), sin(t)) for t in 0..2*pi` (continuous interval)
  - `plot (n, n^2) for n in 1..10..1` (discrete values)
  - `plot (x, y) for x in 1..3..1, y in 1..3..1` (grids)
  - `plot y = sin(x) with color = ocean, fill = 0.2, outline = 0.75, width = 3` (styles)
- **Colors**: `rgb(255, 128, 0)` / `color(...)` and `hsv(210, 50, 80)` create real Desmos color variables (for example `c = rgb(3, 2, 1)`); channels and `mix`/`lighten`/`darken` amounts can use variables, including variables changed by tick loops, so color variables and plot colors can change live. `.r`/`.g`/`.b` and `.h`/`.s`/`.v` read fixed-color channels, and a bare assignment edits an existing color variable at the top level or inside a tick loop. In Desmos, pick a color variable by name in a plot's color menu. See [Plots and colors](docs/language.md#plot-styles-and-colors).
- **Grid control**: `grid { x = -10..10; y = -5..5; zoom = 1; showGrid = true; xAxis = true; yAxis = true; arrows = both }` sets the viewport, aspect ratio, grid lines, axes, and arrows. Use `aspect = actual` with only one range to size the other range from the actual canvas aspect and keep it updated when the graph resizes. Read settings with `grid.left`, `grid.right`, `grid.aspect`, and so on, and update them live with `grid.zoom = grid.zoom + 0.05` inside a tick loop. See [section 11 of the reference](docs/language.md#11-grid-control).
- **Ticker loops**: `tick [name] [auto] [every 100 ms] [delay 500 ms] { a = a + 1 }` reassign existing top-level variables on every Desmos ticker tick. Use `dt` for milliseconds since the last tick. Multiple loops share one ticker, and `auto` starts it automatically. The combined handler appears as a `Ticker` output row that you can copy. See [section 12 of the reference](docs/language.md#12-ticker-loops-and-live-variables).
- **Click actions**: `action bump { a = a + 1 }` defines a named action, and `plot (2, 3) with clickable = true, action = bump` runs it when you click the plot. Actions update existing top-level variables in order, support local `let` temporaries and `log`, and run through Desmos's native clickable expression property. See [Click actions](docs/language.md#click-actions).
- **Update blocks**: `update release { a = 0; b = 0 }` groups several variable updates, and `release()` runs them at the top level (once) or inside a tick loop or an action. Use `if pressed > 0 and elapsed >= 1000 then release()` inside a tick loop or action to run the block only when a condition is true, without repeating an `if` for every variable. See [Update blocks](docs/language.md#update-blocks).
- **Shorthand updates**: use `angle += dt / 1000`, `a -= 1`, `b *= 2`, and `c /= 4` instead of repeating the variable name. Shorthands work in tick loops, actions, update blocks, and matrix/vector value and element edits.
- **Multiline plots and empty blocks**: plot `with`, `where`, and `for` clauses can start on a new line, style options can continue after a comma, and semicolons end statements explicitly. Empty `tick`, `action`, `update`, and `grid` blocks compile to nothing without an error.
- **Editor highlighting and docs**: keywords, variables, style parameters, built-in functions, user functions, and constants each use a different highlight color; unknown variables get a red wavy underline. Built-in functions and your own functions (comment directly above `fn`) show signatures and summaries in autocomplete and the editor's function doc popup. See the [built-in reference](docs/builtins.md).
- **Program names**: put `# name: Heart Curve` (or `// name: ...`, `# program: ...`, or `# desmoscript name: ...`) at the top of the program. The name adds no Desmos row, `result.name` holds it, and the playground **Export** button saves the file as `Heart Curve.desmo`. CLI `--json` includes `name`. See [Naming a program](docs/language.md#naming-a-program).
- **Debug logs**: `log x` or `log x, y` shows values in the playground debug console and CLI without adding Desmos rows. Number logs update live while a ticker runs. Inside math expressions, `log(x)` is still the base-10 logarithm. See [section 13 of the reference](docs/language.md#13-debug-logging).
- **Built-ins**: trig/hyperbolic/inverse functions, `sqrt`, `nthroot`, `exp`, `ln`, `log`, `log2`, `log10`, `abs`, `floor`, `ceil`, `round`, `sign`, `mod`, `gcd`, `lcm`, `hypot`, `min`, `max`, `clamp`, list/statistics helpers (`length`, `mean`, `median`, `total`, `sort`, `unique`, `shuffle`, `stdev`, `stdevp`, `mad`, `var`, `repeat`, `join`, `cov`, `corr`, `quantile`, `quartile`, `random`), matrix/vector helpers (`vector`, `transpose`, `det`, `trace`, `rank`, `rref`, `dot`), color helpers (`rgb`/`color`, `hsv`, `mix`, `lighten`, `darken`), and constants `pi`, `tau`, `e`, `inf`, `infinity`.

### Limitations worth knowing

- **No recursion.** Desmos functions can't call themselves. Desmoscript reports a helpful error; use a list comprehension, `sum`, or `prod` instead.
- **Ticker loops need an initial value.** Define a variable with `let` before a `tick` loop updates it. Each variable can be updated by one tick loop, and multiple loops share Desmos' single ticker.
- **Click actions need a plot.** Define variables with `let` before an `action` updates them, define the action before the plot that uses it, and attach it with `clickable = true, action = name`. Actions cannot update colors or grid settings directly or use `dt`, and copied LaTeX does not carry click rules; click actions run in the playground's live graph.
- **Update blocks hold no locals or colors.** An update block groups top-level variable updates and is called with empty parentheses at the top level (runs once), inside a tick loop, or inside an action. It has no parameters, cannot call another update block, and cannot update colors or grid settings directly. Use `if condition then name()` inside a tick loop or action to run it only when a condition holds. A top-level call cannot use `dt` or a guard.
- **Opacity and sizes are compile-time values.** Plot opacities, widths, and point sizes are set when the program compiles. Plot colors can be dynamic when they use changing variables, including variables changed by tick loops. Color definitions are real Desmos color variables and are included in copied LaTeX, but plot styles (which color a plot uses, opacity, width, and point size) are not; choose the color variable in Desmos's color menu.
- **No strings, arbitrary nested lists, or user-defined closures.** Values are numbers, booleans, lists of numbers/points, matrices/vectors, and 2D points. Nested list literals are matrices of numbers (up to 32 rows and 32 columns); matrices cannot be iterated in comprehensions.
- **`.x` and `.y` need a point.** Applying them to a number, a list of numbers, or another non-point value reports `E_MEMBER`.
- **`.length` and `.len` need a list.** Applying them to a number, point, or other non-list value reports `E_MEMBER`.
- **`x` and `y` are reserved** for the graph axes. Use them only in plots, or as function/parameter/local names. `t` is free to use, including as a plot variable.
- **Conditions in list filters** (`xs[xs > 0]`) cannot use `!=` or `not`; rewrite them with an equivalent comparison.
- **At most one continuous `for` interval** (like `0..2*pi`) per plot. Use stepped ranges for grids or repeated discrete loops.
- **No implicit multiplication**: write `2 * x`, not `2x`.

## Project layout

```
desmos-lang/
├── src/
│   ├── lexer.js        tokenizer
│   ├── parser.js       recursive-descent parser → AST
│   ├── builtins.js     built-in functions, constants, arities, emitters
│   ├── compiler.js     name allocation, scopes, LaTeX code generation
│   ├── errors.js       DesmoError and source-excerpt formatting
│   ├── versioning.js   version list, version comments, old compiler lookup
│   ├── index.js        compile() / compileOrThrow() library API
│   └── cli.js          command-line interface
├── versions/           saved old compilers (v1.0 through v1.17)
│   ├── README.md       how to load old programs and add a version
│   ├── v1.0/           complete v1.0 compiler snapshot
│   ├── v1.1/           complete v1.1 compiler snapshot
│   ├── v1.2/           complete v1.2 compiler snapshot
│   ├── v1.3/           complete v1.3 compiler snapshot
│   ├── v1.4/           complete v1.4 compiler snapshot
│   ├── v1.5/           complete v1.5 compiler snapshot
│   ├── v1.6/           complete v1.6 compiler snapshot
│   ├── v1.7/           complete v1.7 compiler snapshot
│   ├── v1.8/           complete v1.8 compiler snapshot
│   ├── v1.9/           complete v1.9 compiler snapshot
│   ├── v1.10/          complete v1.10 compiler snapshot
│   ├── v1.11/          complete v1.11 compiler snapshot
│   ├── v1.12/          complete v1.12 compiler snapshot
│   ├── v1.13/          complete v1.13 compiler snapshot
│   ├── v1.14/          complete v1.14 compiler snapshot
│   ├── v1.15/          complete v1.15 compiler snapshot
│   ├── v1.16/          complete v1.16 compiler snapshot
│   └── v1.17/          complete v1.17 compiler snapshot
├── CHANGELOG.md        language version history
├── web/                browser playground and docs
│   ├── config.js       Desmos API key + API version
│   ├── index.html      page structure
│   ├── output.html     opens the output-only tab view
│   ├── highlight.js    syntax highlighting for the editor and code blocks
│   ├── app.js          editing, compiling, copy buttons, live graph sync
│   ├── docs.html       current (v1.18) language reference page
│   ├── docs.css        documentation page styles
│   ├── docs.js         docs table of contents and highlighting
│   ├── docs/           built HTML reference pages and built-in reference
│   └── style.css       responsive three-pane layout
├── examples/           sample programs + manifest.json
├── docs/
│   ├── language.md     complete language reference (v1.18)
│   ├── builtins.md     summaries and signatures for every built-in
│   └── versions/       separate reference for each version (v1.0–v1.18)
├── scripts/
│   ├── serve.mjs       tiny static server for the playground
│   ├── build-docs.mjs  builds the per-version HTML reference pages
│   └── check-examples.mjs
└── test/               node:test suites
```

## Library API

```js
import { compile, compileOrThrow } from './src/index.js';

const result = compile('let radius = 2\nplot y = radius * x');

if (result.ok) {
  console.log(result.text);          // LaTeX, one expression per line
  console.log(result.lines);         // [{ latex, kind, sourceLine, note }, ...]
  console.log(result.symbols);       // { radius: { kind: 'let', desmos: 'r_{radius}' } }
  console.log(result.ticker);        // ticker settings for `tick` loops, or null
  console.log(result.logs);          // [{ name, kind, latex, value, sourceLine, ... }, ...]
  console.log(result.actions);       // [{ name, sourceLine, updates, latex }, ...]
  console.log(result.name);          // 'Heart Curve' from a # name: comment, or null
  console.log(result.version);       // '1.18'
  console.log(result.sourceVersion); // null, or '1.2' from a version comment
} else {
  console.error(result.error);       // formatted, with source line and caret
  console.error(result.errors);      // DesmoError[]
}

// Force an older saved compiler instead of using the current version.
const old = compile(oldProgramSource, { version: '1.2' });
```

`compile()` never throws for invalid input; `compileOrThrow()` returns the result or throws the first `DesmoError`.

## Testing

```bash
npm test               # 167 unit/integration tests (lexer, parser, compiler, builtins, CLI, examples, versions, highlighting)
npm run check:examples # compile every example and summarize generated expressions
```

The test suite runs on Node's built-in test runner, so there are still no dependencies to install.

## How it works

Desmoscript parses your program into an AST, resolves every name and scope, and emits canonical Desmos LaTeX:

- Math uses `\left(...\right)`, `\cdot`, `\frac{...}{...}`, `\sqrt{...}`, and `\left|...\right|` in the forms Desmos understands.
- Multi-letter names are encoded as single-letter bases with alphanumeric subscripts (the only function names Desmos accepts).
- `if`/`else` compiles to `\left\{condition: then, else\right\}`; `!=` and `not` are normalized by flipping branches and applying De Morgan's laws, since Desmos conditions don't support `\ne` or `\operatorname{not}`.
- List filters and `where` restrictions use native Desmos conditions when possible and a safe indicator fallback otherwise.
- Block-function locals that are reused and expensive to inline become helper functions `h_{...}` emitted immediately before the function that uses them.
- `tick` loops become Desmos ticker update rules (`a\to a+1`), with generated timer variables for longer intervals or delayed starts. The combined handler is also an output row with `kind: 'ticker'` so it can be copied. The compiled `ticker` object carries `handlerLatex`, `minStepLatex`, and `playing`.
- `action` blocks compile to native Desmos click update rules (`a\to a+1`). Plots with `action` and `clickable` carry the rule in `line.style`; the playground attaches it to the live Desmos expression as its click action. The compiled `actions` array lists each action's `name`, `sourceLine`, updated variables, and `latex`.
- `update` blocks are inlined at each `name()` call inside tick loops and actions, so they add no Desmos rows of their own. A guarded call with `if condition then name()` wraps each assignment in a conditional update rule such as `a\to \left\{condition: value, a\right\}`, so every variable in the block keeps its value when the condition is false.
- `shape` blocks are compile-time templates. A shape definition adds no Desmos rows; each call emits all of its plots and any shape calls in order with the arguments substituted into plot expressions, `where`/`for` clauses, styles, and colors. Shapes can call other shapes, but a cycle reports `E_RECURSION`.
- Saved compilers in `versions/` keep old programs working. A leading `# desmoscript vX.Y` comment or `{ version: 'X.Y' }` option chooses the matching compiler.
- A leading `# name:` comment names the program without adding a Desmos row. `compile()` returns it as `result.name`, and the playground uses it for the exported `.desmo` file name.
- In the browser playground, each compiled row is synchronised into an embedded Desmos calculator through the Desmos API, the Desmos ticker is configured from the `ticker` object, and clickable plots receive their click rules from the `actions` metadata. The same rows are what the copy buttons put on your clipboard. `log` statements become `result.logs` instead of Desmos rows, and the playground reads live numeric values from the graph for the debug console.
- Recompiling or pressing **Reset** clears all program expressions and ticker state before reloading them, so variables return to their source values.

## License

MIT
