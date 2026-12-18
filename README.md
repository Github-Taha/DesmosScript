# Desmoscript

**Write math, get Desmos equations.**

Desmoscript is a small, friendly programming language that compiles directly to plain LaTeX expressions for the [Desmos Graphing Calculator](https://www.desmos.com/calculator). Write readable programs with named variables, functions, pieces, lists, loops, and ticker-driven live variables — watch them graph live in the web playground, or copy the generated expressions into Desmos and they run as-is.

No runtime, no libraries, no dependencies. The compiler is plain JavaScript (ES modules) and runs in Node.js and in the browser.

![Desmoscript playground](docs/playground.png)

## Quick start

You need **Node.js 18 or newer**. There is nothing to install.

```bash
cd desmos-lang
npm start
# → Desmoscript playground running at http://localhost:5173/web/
```

Open [http://localhost:5173/web/](http://localhost:5173/web/), pick an example, and edit. The program compiles as you type (or press **Ctrl/⌘ + Enter**): generated LaTeX appears in the middle pane and the **Live graph** on the right draws your `plot` statements in an embedded Desmos calculator. To use the full calculator, click **Copy all equations** and paste into [desmos.com/calculator](https://www.desmos.com/calculator). (The playground is served by a tiny local static server because browsers won't load ES modules from `file://`.)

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
| `--json` | Print a JSON object with `lines`, `symbols`, and errors, useful for tools. |
| `--check` | Compile only; print errors and exit with a status code. |
| `--no-color` | Disable ANSI colors in error output. |
| `-h`, `--help` | Show help. |
| `-v`, `--version` | Show the version. |

Exit codes: `0` success, `1` compile/read error, `2` bad command-line usage.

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
- **`if`/`else`** becomes Desmos piecewise expressions, including `!=`, `not`, and combined conditions.
- **Block functions** with local `let`s are inlined or automatically lifted into helper functions, because Desmos functions can't have statements.
- **`where` domain windows** become native Desmos restrictions when possible, and a reliable fallback otherwise.
- **Lists and loops** use Desmos list comprehensions, slices, filters, `\sum`, and `\prod`.
- **Friendly errors** point at the exact column, show the source line, and suggest fixes for typos and unsupported features.

## Examples

All examples live in `examples/` and are also available in the playground's example picker.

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

Every example is compiled and checked in the test suite, and the generated output has been validated against the live Desmos calculator (each expression is accepted and parses without errors, multi-line output pastes into separate Desmos expressions, and each example draws cleanly in the playground's embedded graph). Each manifest entry also carries a `view` rectangle that the playground uses as the graph's initial zoom and pan.

## Language overview

The full reference is in [docs/language.md](docs/language.md). Here is the short version:

- **Top-level statements**: `let name = expr` (or just `name = expr`), `fn name(params) = expr`, block functions, `plot ...`, and `tick` loops.
- **Expressions**: numbers (including `1.5e21`), arithmetic (`+ - * / % ^`), comparisons (`== != < <= > >=`, chains like `0 <= x <= 1`), logic (`and or not`, plus `&& || !`), `if cond then a else b`, lists `[a, b, c]`, ranges `a..b` and `a..b..step`, list comprehensions, indexing/slices/filters, points `(x, y)` with `.x`/`.y`, and `sum`/`prod`.
- **Plots**:
  - `plot y = x^2`, `plot y == x^2`, `plot x^2 + y^2 <= 5`
  - `plot y = sin(x) where 0 <= x <= 2*pi`
  - `plot (cos(t), sin(t)) for t in 0..2*pi` (continuous interval)
  - `plot (n, n^2) for n in 1..10..1` (discrete values)
  - `plot (x, y) for x in 1..3..1, y in 1..3..1` (grids)
- **Ticker loops**: `tick [name] [auto] [every 100 ms] [delay 500 ms] { a = a + 1 }` reassign existing top-level variables on every Desmos ticker tick. Use `dt` for milliseconds since the last tick. Multiple loops share one ticker, and `auto` starts it automatically. See [section 10 of the reference](docs/language.md#10-ticker-loops-and-live-variables).
- **Built-ins**: trig/hyperbolic/inverse functions, `sqrt`, `nthroot`, `exp`, `ln`, `log`, `log2`, `log10`, `abs`, `floor`, `ceil`, `round`, `sign`, `mod`, `gcd`, `lcm`, `hypot`, `min`, `max`, `clamp`, list/statistics helpers (`length`, `mean`, `median`, `total`, `sort`, `unique`, `shuffle`, `stdev`, `stdevp`, `mad`, `var`, `repeat`, `join`, `cov`, `corr`, `quantile`, `quartile`, `random`), and constants `pi`, `tau`, `e`, `inf`, `infinity`.

### Limitations worth knowing

- **No recursion.** Desmos functions can't call themselves. Desmoscript reports a helpful error; use a list comprehension, `sum`, or `prod` instead.
- **Ticker loops need an initial value.** Define a variable with `let` before a `tick` loop updates it. Each variable can be updated by one tick loop, and multiple loops share Desmos' single ticker.
- **No strings, nested lists, or user-defined closures.** Values are numbers, booleans, lists of numbers/points, and 2D points.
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
│   ├── index.js        compile() / compileOrThrow() library API
│   └── cli.js          command-line interface
├── web/                browser playground (no build step)
│   ├── config.js       Desmos API key + API version
│   ├── index.html      page structure
│   ├── app.js          editing, compiling, copy buttons, live graph sync
│   └── style.css       responsive three-pane layout
├── examples/           sample programs + manifest.json
├── docs/language.md    complete language reference
├── scripts/
│   ├── serve.mjs       tiny static server for the playground
│   └── check-examples.mjs
└── test/               node:test suites
```

## Library API

```js
import { compile, compileOrThrow } from './src/index.js';

const result = compile('let radius = 2\nplot y = radius * x');

if (result.ok) {
  console.log(result.text);        // LaTeX, one expression per line
  console.log(result.lines);       // [{ latex, kind, sourceLine, note }, ...]
  console.log(result.symbols);     // { radius: { kind: 'let', desmos: 'r_{radius}' } }
  console.log(result.ticker);      // ticker settings for `tick` loops, or null
} else {
  console.error(result.error);     // formatted, with source line and caret
  console.error(result.errors);    // DesmoError[]
}
```

`compile()` never throws for invalid input; `compileOrThrow()` returns the result or throws the first `DesmoError`.

## Testing

```bash
npm test               # 87 unit/integration tests (lexer, parser, compiler, builtins, CLI, examples)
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
- `tick` loops become Desmos ticker update rules (`a\to a+1`), with generated timer variables for longer intervals or delayed starts. The compiled `ticker` object carries `handlerLatex`, `minStepLatex`, and `playing`.
- In the browser playground, each compiled row is synchronised into an embedded Desmos calculator through the Desmos API, and the Desmos ticker is configured from the `ticker` object. The same rows are what the copy buttons put on your clipboard.

## License

MIT
