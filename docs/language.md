# Desmoscript Language Reference

This is the complete reference for Desmoscript v1.18. For a quick tour and setup instructions, see the [README](../README.md).

Desmoscript v1.18 adds nested shape calls: a `shape` body can call other shapes, so complex drawings can be built from smaller shapes and drawn many times in different places. It keeps `shape` blocks with parameters, shorthand updates, multiline plot clauses, empty blocks, richer editor highlighting, function and shape docstrings, direct top-level update calls, update blocks (`update name { ... }`), guarded calls with `if condition then name()`, program names, click actions, plot visibility and dragging, debug logging, real Desmos color variables, live canvas aspect control, matrices, and vectors. It includes saved compilers for v1.0 through v1.17; see [Versions](#versions) and [CHANGELOG.md](../CHANGELOG.md). Each version also has its own reference in [docs/versions/](versions/README.md).

## 1. Programs

A Desmoscript program is a sequence of top-level statements:

- **Variables**: `let name = expression`, or the shorthand `name = expression`.
- **Functions**: `fn name(parameters) = expression` or a block-bodied form with `let` and `return`.
- **Shapes**: `shape name(parameters) { plot ...; otherShape(...) }` blocks that group reusable plots; call the shape as `name(arguments)` to draw them. A shape body can also call other shapes.
- **Plots**: `plot ...` statements that become Desmos expressions.
- **Grid**: a `grid { ... }` block that sets viewport bounds, zoom, aspect ratio, grid lines, axes, and arrows.
- **Tickers**: `tick ... { ... }` event loops that reassign variables on each tick.
- **Click actions**: `action name { ... }` blocks that update variables when a clickable plot is clicked.
- **Update blocks**: `update name { ... }` blocks that group variable updates and run when called with `name()` at the top level (once), inside a tick loop, or inside an action.
- **Debug logs**: `log value` statements that show values in the playground debug console and the CLI.
- **Program name**: a leading comment such as `# name: My Program` names the program and sets the exported file name.

Each top-level `let`, color definition, function, and `plot` compiles to **one Desmos expression**, except that a block function may emit additional helper expressions immediately before itself. A `shape` definition adds no Desmos rows; each call adds one expression for every plot inside the shape. `log` statements and program name comments do not add Desmos expression rows. Color definitions become real Desmos color variables such as `c=\operatorname{rgb}\left(3,2,1\right)`. A `tick` loop adds update rules to the Desmos ticker, may add timer variable rows, and adds one `ticker` output row with the combined handler LaTeX. A `grid` block does not add a Desmos equation row; it compiles to `result.grid` and hidden helper expressions (when needed) that the playground applies to the live graph. The order of generated expressions matches the order of the source. A direct top-level `name()` update call emits one `let`-style expression for each variable it updates, and later statements use the new value.

Statements are separated by newlines or semicolons (`;`). Put a semicolon at the end of a line when you want to declare the end of a statement explicitly. Expressions may span multiple lines inside parentheses, brackets, or after a binary operator; `if`, `then`, and `else` may also be placed on separate lines. Plot `with`, `where`, and `for` clauses can also start on a new line:

```desmos
let a = 1;
plot y = a * x
  with fill = 0.2, outline = 0.8
```

```desmos
let a = 1; let b = 2
let c = clamp(
  a + b,
  0,
  10
)

fn choose(n) = if n > 0
  then 1
  else if n < 0
    then -1
    else 0
```

### Comments

```desmos
# Hash comments run to the end of the line.
// Double-slash comments work too.
/* Block comments
   span lines. */
```

Comments are ignored by the compiler and never appear in the output. A comment at the very top of a program can select a language version or name the program (see [Versions](#versions) and [Naming a program](#naming-a-program)).

### Naming a program

Put a name comment at the top of the program, before the first statement:

```desmos
# name: Heart Curve
let a = 1
plot y = a * x^2
```

The supported forms are `# name: My Program`, `// name: My Program`, `# program: My Program`, and `# desmoscript name: My Program`. `=` also works in place of `:`, and matching quotes around the name are removed. The name does not add a Desmos expression row. `result.name` is the name string, or `null` when the program has no name comment.

In the playground, **Export** saves a named program as `<name>.desmo`. Characters that are not allowed in file names become `-`, and spaces are kept. The browser tab title also shows the program name. The CLI `--json` output includes `name`. Old compilers treat the name comment as an ordinary comment, so the program still parses.

### Versions

The current language version is **v1.18**. Every new language addition bumps the version, and the previous compiler is saved in `versions/` so old programs keep working. Put a version comment before the first statement:

```desmos
# desmoscript v1.2
let ocean = rgb(45, 112, 179)
plot y = sin(x) with color = ocean
```

Supported comment forms are `# desmoscript v1.2`, `// desmoscript v1.2`, `# desmoscript version 1.2`, and `# version: 1.2`. The comment is ignored by every old compiler, so old programs still parse. Without a version comment, the current version is used.

You can also choose a version by hand:

- CLI: `--lang-version <v>` (for example, `--lang-version 1.0`).
- Library API: `compile(source, { version: '1.0' })`.
- Playground: the **Version** menu in the editor header. A version comment switches the menu automatically.

`result.version` is the compiler version that ran. `result.sourceVersion` is the version from the comment, or `null` when the program has no version comment. An unknown version reports `E_VERSION`.

| Version | Reference | Additions |
| --- | --- | --- |
| v1.0 | [v1.0.md](versions/v1.0.md) | Core language: variables, functions, lists, sums, plots, and built-ins. |
| v1.1 | [v1.1.md](versions/v1.1.md) | Ticker loops (`tick`) with `auto`, `every`, and `delay`. |
| v1.2 | [v1.2.md](versions/v1.2.md) | Colors, HSV, plot styles, color editing, and the visible Ticker row. |
| v1.3 | [v1.3.md](versions/v1.3.md) | Version comments, version selection, and saved old compilers. |
| v1.4 | [v1.4.md](versions/v1.4.md) | Stricter `.x`/`.y` errors when the value is not a point, plus saved v1.3 compiler. |
| v1.5 | [v1.5.md](versions/v1.5.md) | List length with `.length` and `.len`, plus saved v1.4 compiler. |
| v1.6 | [v1.6.md](versions/v1.6.md) | Grid control (`grid { ... }`), live grid updates, and dynamic colors, plus saved v1.5 compiler. |
| v1.7 | [v1.7.md](versions/v1.7.md) | Matrix and vector literals, indexing, arithmetic, editing, and matrix built-ins, plus saved v1.6 compiler. |
| v1.8 | [v1.8.md](versions/v1.8.md) | Live canvas aspect (`aspect = actual`) and live `grid.aspect` reads, plus saved v1.7 compiler. |
| v1.9 | [v1.9.md](versions/v1.9.md) | Desmos color variables for color definitions, plus editable dynamic colors, blends, and saved v1.8 compiler. |
| v1.10 | [v1.10.md](versions/v1.10.md) | Debug logging with `log` statements, the playground debug console, live logged values, and saved v1.9 compiler. |
| v1.11 | [v1.11.md](versions/v1.11.md) | Plot styles `visible` and `draggable` for lines and points, live visibility and dragging from variables, and saved v1.10 compiler. |
| v1.12 | [v1.12.md](versions/v1.12.md) | Named `action` blocks and `clickable`/`action` plot styles for click updates, plus saved v1.11 compiler. |
| v1.13 | [v1.13.md](versions/v1.13.md) | Program name comments (`# name: My Program`), `result.name`, and named `.desmo` exports, plus saved v1.12 compiler. |
| v1.14 | [v1.14.md](versions/v1.14.md) | Multi-variable `update` blocks, `name()` calls in tick loops and actions, guarded calls with `if condition then name()`, and `E_UPDATE` errors, plus saved v1.13 compiler. |
| v1.15 | [v1.15.md](versions/v1.15.md) | Direct top-level `name()` update calls that run an update block once, plus saved v1.14 compiler. |
| v1.16 | [v1.16.md](versions/v1.16.md) | `+=`/`-=`/`*=`/`/=` shorthand updates, multiline plot clauses, empty blocks, richer editor highlighting, and function docstrings, plus saved v1.15 compiler. |
| v1.17 | [v1.17.md](versions/v1.17.md) | `shape` blocks for reusable groups of plots with parameters, shape docstrings, and saved v1.16 compiler. |
| v1.18 | [v1.18.md](versions/v1.18.md) | Nested `shape` calls inside shape bodies, `E_RECURSION` errors for shape cycles, and saved v1.17 compiler. |

### Identifiers and keywords

Identifiers start with an ASCII letter and may contain letters, digits, and underscores (`totalDistance`, `max_speed`, `x1`). Names are case-sensitive. Reserved keywords — `let`, `fn`, `shape`, `plot`, `tick`, `action`, `update`, `where`, `for`, `in`, `if`, `then`, `else`, `and`, `or`, `not`, `true`, `false`, `return` — cannot be used as names. The ticker value `dt` is reserved too. At the start of a statement, `log` begins a debug log; inside an expression, `log(x)` is still the base-10 logarithm.

Top-level names must be defined **before** they are used; there is no forward referencing. `x` and `y` are reserved for graph axes (see [Plots](#9-plots)). Built-in function and constant names are reserved too.

## 2. Values and types

Desmoscript has a small set of value kinds, mapped onto what Desmos supports:

| Kind | Examples | Notes |
| --- | --- | --- |
| Number | `3`, `-2.5`, `.5`, `6.02e23`, `pi`, `e` | Double-precision numbers. Very large literals are rejected. |
| Boolean | `true`, `false`, comparisons, logic | As a value, compiled to `1` or `0`. |
| List | `[1, 2, 3]`, `0..1..0.25`, `[n^2 for n in 1..5]` | Flat lists of numbers or points. 1-based indexing. |
| Matrix | `[[1, 2], [3, 4]]` | Rows are lists of numbers with equal length. 1-based `M[row, col]` indexing. |
| Vector | `vector(1, 2, 3)` | Column vector for matrix calculations. 1-based `v[i]` indexing. |
| Point | `(3, 4)` | 2D only. Access coordinates with `.x` and `.y`. |
| Color | `rgb(255, 128, 0)`, `color(...)`, `hsv(210, 50, 80)`, `mix(...)` | Fixed or dynamic color value for plot styles and real Desmos color variables. RGB channels are `0`–`255`; HSV uses degrees and `0`–`100`. |
| Function | `fn f(x) = ...` | Always named; functions are not first-class values. |

There are **no strings** and no implicit multiplication (`2x` must be written `2 * x`). Nested list literals describe matrices, not arbitrary nested lists. Colors are a separate value kind: they cannot be used in math expressions.

### Numbers

Numbers can be written with decimals (including a leading dot, `.5`), and scientific notation (`1.5e21`, `1e-7`, `6.02E23`). Output scientific notation becomes clean LaTeX powers of ten:

| Source | Output |
| --- | --- |
| `1.5e21` | `1.5\cdot 10^{21}` |
| `1e-7` | `10^{-7}` |
| `0.50` | `0.5` |
| `1e400` | compile error (`E_NUMBER`) — too large for Desmos |

## 3. Variables

```desmos
let radius = 2
let area = pi * radius^2

speed = 5          # same as: let speed = 5
```

Top-level variables can be re-used anywhere later in the program, including inside function bodies and plots. In Desmos they appear as sliders/values, so you can drag them.

A top-level name may only be defined once. Redefining it reports an error with the line of the first definition. To change a numeric variable's value over time, define it once and update it in a `tick` loop or a click `action` (see [section 12](#12-ticker-loops-and-live-variables)). Color variables can be edited with a bare assignment at the top level or inside a tick loop, for example `accent = darken(accent, 0.2)` (see [Plot styles and colors](#plot-styles-and-colors)). Matrices and vectors can be edited with a bare assignment or an element assignment such as `A[1, 2] = 5` (see [Matrices and vectors](#10-matrices-and-vectors)). An update block can also be called directly at the top level with `name()` to run its updates once, like a top-level edit (see [Update blocks](#update-blocks)).

## 4. Functions

### Expression functions

```desmos
let a = 1
let h = 0
let k = 0

fn square(x) = x^2
fn distance(x1, y1, x2, y2) = sqrt((x2 - x1)^2 + (y2 - y1)^2)
fn parabola(x) = a * (x - h)^2 + k
```

A function must have at least one parameter (Desmos has no zero-argument functions). Functions are called with parentheses: `square(3)`. Arguments are positional and the arity is checked.

The body can call built-in functions, user functions defined earlier, and top-level variables. Calling the function currently being compiled is **recursion** and is rejected with an explanation:

```desmos
fn fact(n) = if n <= 1 then 1 else n * fact(n - 1)
# E_RECURSION: Recursive functions are not supported by Desmos. ...
```

Desmos functions cannot call themselves, so use `prod` for products, `sum` for totals, or a list comprehension instead:

```desmos
fn factorial(n) = prod(k, k, 1, n)
fn triangle(n) = sum(k, k, 1, n)
```

### Function docstrings

Put a comment directly above a `fn` definition to give it a docstring. The playground shows the signature and docstring in autocomplete and when the cursor is inside a call:

```desmos
# Area of a circle with radius r.
fn circleArea(r) = pi * r^2

plot y = circleArea(2)
```

Both `#` and `//` comments work. A blank line ends the docstring. Doc comments are ordinary comments for the compiler, so old compilers ignore them. The same comment convention works for `shape`, `action`, and `update` blocks. Built-in functions also have signatures and summaries; see the [built-in reference](builtins.md).

### Block functions

For multi-step calculations, use a block body with local `let` bindings and a single `return`:

```desmos
fn smoothstep(x) {
  let t = clamp(x, 0, 1)
  return t * t * (3 - 2 * t)
}
```

Rules for a block function:

- The body contains zero or more `let name = expression` statements followed by exactly one `return expression`. Nothing may follow `return`.
- Local names may shadow a parameter or a global; the right-hand side of `let x = ...` sees the *outer* `x` (so `let x = x + 1` works).
- Parameters and locals do not have to be re-declared; all parameters are in scope throughout the block.
- Locals cannot be used as functions, and nested `fn` declarations are not supported.
- Only parameters and locals are visible; graph variables `x` and `y` are not implicitly available inside function bodies.

**How locals are compiled.** Desmos functions can only be a single expression, so Desmoscript inlines the block:

- A local that is never used disappears.
- A local used once is substituted at its use site.
- A local used several times is also substituted if it is *atomic* (a literal number, a parameter, or a global variable).
- A local used several times that is not atomic would duplicate work if copied, so it is **lifted** into a generated helper function emitted immediately before the function. Helpers are named `h_{<Function><Local>}` and take the same parameters as their owner.

```desmos
fn f(x) {
  let a = x + 1
  let b = a * a
  let c = b + b
  return c * c
}
```

compiles to:

```latex
h_{fA}\left(x\right)=x+1
h_{fB}\left(x\right)=h_{fA}\left(x\right)\cdot h_{fA}\left(x\right)
h_{fC}\left(x\right)=h_{fB}\left(x\right)+h_{fB}\left(x\right)
f\left(x\right)=h_{fC}\left(x\right)\cdot h_{fC}\left(x\right)
```

Helper functions are internal: they do not appear in the public `symbols` table, but they *do* appear in the output and in numbered rows of the playground.

Parameters may shadow top-level names; when that would collide in Desmos, the local scope gets a suffixed Desmos name (`s_{speed2}`) so the global stays untouched.

### Shape functions

Use a `shape` block to draw the same group of plots many times in different places. A shape takes zero or more parameters and contains one or more `plot` statements or calls to other shapes. Calling the shape emits every plot in the block at that point, with the arguments filled in.

```desmos
# A ring with a center point.
shape ring(cx, cy, r, tone) {
  plot (cx + r * cos(t), cy + r * sin(t)) for t in 0..2*pi
  plot (cx, cy) with color = tone
}

let red = rgb(255, 0, 0)
ring(0, 0, 2, red)
ring(4, 1, 1, red)
```

The shape definition adds no Desmos rows. Each call adds the shape's plots in order, keeping their styles, `where` restrictions, and `for` clauses. This example draws two rings and two center points.

A shape body can call another shape. The nested call's arguments can use the calling shape's parameters, and every plot from the called shape is emitted in place:

```desmos
shape mark(px, py, tone) {
  plot (px, py) with color = tone
  plot (px + 0.2, py) with color = tone
}

shape pair(cx, cy, tone) {
  mark(cx, cy, tone)
  mark(cx + 2, cy, tone)
}

let blue = rgb(40, 90, 220)
pair(0, 0, blue)
```

Calling `pair` emits the two plots from the first `mark` call, then the two plots from the second `mark` call. The inner shape's body sees only its own parameters and top-level names, not the outer shape's parameters.

Rules for a shape:

- The syntax is `shape name(parameters) { ... }`. Its body contains zero or more `plot` statements and calls to other shapes; other statements are not allowed inside a shape.
- Shapes can take zero or more parameters. Parameters can be numbers, lists, points, or colors, and they can be used in plot expressions, `where` conditions, `for` loops, and plot styles.
- Arguments are positional and the count is checked. Call a shape at the top level as `name(arguments)`, or inside another shape body as `name(arguments)`.
- Define the shape before the first call that uses it, including calls inside another shape body. Shape names are unique and cannot reuse a variable, function, action, update block, or built-in name.
- A zero-parameter shape is called as `name()`. A shape and an update block cannot share a name, so the call is never ambiguous.
- Shape parameters may shadow top-level variables and the graph axes inside the body, like function parameters. Use names such as `cx` and `cy` to keep `x` and `y` as graph axes in plots. A nested shape body uses only its own parameters; pass outer values as arguments.
- Plot colors may come from a parameter, including a color that changes in a tick loop. Plot opacity, width, and point size must be fixed numbers, so a parameter used there must be a constant at the call.
- A shape cannot be called from a tick loop or action. A shape body can call other shapes, but shapes cannot call themselves in a loop, directly or through other shapes; a cycle reports `E_RECURSION`.
- A comment directly above `shape` is a docstring, like a `fn` docstring. Autocomplete and the function doc popup show the shape signature and summary.

## 5. Operators

### Arithmetic

| Syntax | Meaning | Example |
| --- | --- | --- |
| `a + b`, `a - b` | addition, subtraction | `x + 1` |
| `a * b`, `a / b` | multiplication, division | `2 * x`, `x / 2` |
| `a % b` | remainder, compiles to `mod(a, b)` | `x % 2` |
| `a ^ b` | exponentiation (right-associative) | `2^3^2` = `2^{3^{2}}` |
| `-a`, `+a` | unary negation / identity | `-x^2` = `-(x^2)` |

`^` binds tighter than unary minus, so `-x^2` means `-(x^2)`, while `(-x)^2` squares the negation. The exponent may itself be unary: `2^-x` compiles to `2^{-x}`. Powers are right-associative: `2^3^2` means `2^(3^2)`. Multiplication must always be written explicitly with `*`.

For matrices and vectors, `+` and `-` use matching sizes, `*` follows matrix multiplication (or scalar scaling when one side is a number), `/` divides by a number, and `^` raises a square matrix to an integer power (`A^-1` is the inverse). See [Matrices and vectors](#10-matrices-and-vectors).

### Shorthand updates

Use `+=`, `-=`, `*=`, and `/=` to update a variable without repeating its name. `a += b` means `a = a + b`, and the other shorthands work the same way with `-`, `*`, and `/`.

```desmos
let angle = 0

tick spin auto every 50 ms {
  angle += dt / 1000
}

let A = [[1, 2], [3, 4]]
A[1, 2] *= 3
```

The shorthands work in tick loops, actions, update blocks, and matrix or vector element edits. They also work for whole-value matrix/vector edits at the top level. The right-hand expression uses the variable's current value at that point, so earlier updates in the same block are visible.

### Comparisons and logic

| Syntax | Meaning |
| --- | --- |
| `a == b` | equal |
| `a != b` | not equal |
| `a < b`, `a <= b`, `a > b`, `a >= b` | ordering |
| `not a`, `!a` | logical negation (prefix) |
| `a and b`, `a && b` | logical and |
| `a or b`, `a \|\| b` | logical or |
| `lo <= x <= hi` | chained comparison |

- Chained comparisons must point in the same direction: `0 <= x < 1` and `2 > x > 0` are fine; `0 <= x >= 1` is an error.
- Equality cannot be chained (`a == b == c` is an error; write `a == b and b == c`).
- Comparisons are non-associative otherwise; use parentheses or `and`/`or` to combine them.

As a value, a comparison or logical expression produces `1` when true and `0` when false. For example, `let g = 3 > 2` compiles to `g=\left\{3>2: 1, 0\right\}` and `let k = true` compiles to `k=1`.

### Precedence

From highest to lowest:

1. Primary expressions: literals, names, calls, parentheses, points, lists, `if` expressions
2. Postfix: indexing/slicing/filtering `a[i]`, member access `p.x`
3. Exponentiation `^` (right-associative)
4. Unary `-`, `+`
5. Multiplicative `*`, `/`, `%` (left-associative)
6. Additive `+`, `-` (left-associative)
7. Ranges `a..b`, `a..b..step`
8. Comparisons `== != < <= > >=`, chained comparisons
9. `not`
10. `and`
11. `or`

## 6. Conditionals

`if` is an expression, so it can be used anywhere a value is expected:

```desmos
fn step(x) = if x < 0 then 0 else if x < 1 then x else 1

fn label(v) = if v > 10 then 1 else 0
plot y = if x > 0 then x else -x
```

Every `if` requires a `then` branch and an `else` branch. An `if` expression compiles to a Desmos piecewise expression. Conditions in the condition slot can use comparisons, `and`, `or`, and `not`; Desmoscript rewrites them into forms Desmos accepts:

- `x != 0` becomes the branch flip `x=0 ? else : then`.
- `not` is pushed inward with De Morgan's laws and branch flipping.
- A bare non-boolean value `v` is truthy when `v != 0`, emitted as `{v = 0: else, then}`.
- Conditions that mix `!=`/`not` with `and`/`or` are split into nested piecewise expressions so the logic stays correct.

```desmos
fn fa(x) = if x == 0 then 1 else 2
# f_{fa}\left(x\right)=\left\{x=0: 1, 2\right\}

fn fb(x) = if x != 0 then 1 else 2
# \left\{x=0: 2, 1\right\}

fn fc(x) = if x > 0 and x < 1 then 1 else 0
# \left\{\left(x>0\right)\operatorname{and}\left(x<1\right): 1, 0\right\}

fn fd(x) = if not (x > 0 and x < 1) then 1 else 0
# \left\{\left(x\le 0\right)\operatorname{or}\left(x\ge 1\right): 1, 0\right\}
```

In short-circuit or boolean-valued expressions outside a condition slot, the same rules produce `{condition: 1, 0}`.

## 7. Lists and ranges

### List literals and ranges

```desmos
let xs = [1, 2, 3]
let ys = [10, 20, 30, 40]
let evens = 0..10..2        # 0, 2, 4, 6, 8, 10
let base = 1..5             # 1, 2, 3, 4, 5
let countdown = 5..1..-1    # 5, 4, 3, 2, 1
```

- `[a, b, c]` is a list literal. Empty lists `[]` are not supported; a list made entirely of equal-length lists is a matrix literal (see [Matrices & vectors](#10-matrices-and-vectors)).
- `start..end` is a range with an implicit step of `1`.
- `start..end..step` is a stepped range. A literal step of `0` is an error (`E_RANGE`). Negative steps count down; the direction is controlled by the step, not inferred from `start` and `end`.
- `[1..5]` (a single range inside brackets) is also parsed as a range.
- Ranges are compiled to Desmos list/range syntax. A literal step of `1` uses the compact form `\left[a...b\right]`; other steps use `\left[a,(a+step)...b\right]`.

### List comprehensions

```desmos
let squares = [n^2 for n in 1..10]
let grid = [x * y for x in 1..3, y in 10..20..10]
let points = [(n, n^2) for n in 1..5]
```

- Syntax: `[expression for name in iterable, name in iterable, ...]`.
- An iterable may be a list, a range, or any expression producing a list.
- Multiple clauses form a Cartesian product.
- Each `in` iterable is evaluated in the scope *outside* the comprehension; the body sees all loop variables. (So you cannot refer to an earlier loop variable inside a later clause's iterable.)
- Loop-variable names must be unique within a comprehension. They are lexically scoped to the body and may shadow outer variables safely; the compiler allocates a distinct Desmos subscript if needed.
- The comprehension body must produce a number or a point, not another list.

### Indexing, slicing, filtering, and members

Desmos lists are **1-based**.

```desmos
let xs = [10, 20, 30, 40, 50]
let second = xs[2]                    # 20
let middle = xs[2..4]                 # [20, 30, 40]
let big = xs[xs > 25]                 # [30, 40, 50]
let bigAndSmall = xs[xs <= 10 or xs >= 40]
let count = xs.length                 # 5
let sameCount = xs.len                # 5

let p = (3, 4)
let px = p.x                          # 3
let py = p.y                          # 4
```

- `list[index]` selects a single element. The index is an ordinary expression.
- `list[start..end]` is a slice. Slices cannot include a step (`xs[1..5..2]` is an error); write the values out or use a comprehension.
- `list.length` and `list.len` return the number of elements and compile to `\operatorname{length}(...)`. They also work on list ranges, list comprehensions, and list expressions such as `[1, 2, 3].length`.
- `.length` and `.len` only work on lists. Using them on a number or point reports `E_MEMBER`.
- `list[condition]` filters. The condition is recognized when the index is a comparison/logical expression (or `not`).
- **Filter limitation:** list filters compile to native Desmos conditions, which do not support `!=` or `not` in this position. Filters using them report `E_FILTER`; rewrite the condition with an equivalent comparison (for example, prefer `xs < 3 or xs > 3` over `xs != 3`). Conditions directly inside `if` do not have this limitation.
- Points support `.x` and `.y` only; any other member name is an error. Using `.x` or `.y` on a value that is not a point (for example a number variable or a list of numbers) reports `E_MEMBER`.
- Indexing and slicing are intended for lists; points cannot be numerically indexed.

### Lists of points

```desmos
let path = [(n, n^2) for n in 1..5]
let start = path[1]
let sx = start.x
```

The body of a comprehension (or a literal) may contain points. Lists cannot contain lists, except that a list made entirely of equal-length lists is a matrix literal (see [Matrices and vectors](#10-matrices-and-vectors)).

## 8. Sums and products

`sum` and `prod` have a special loop form in addition to the ordinary `total` built-in.

```desmos
let s = sum([1, 2, 3])          # \operatorname{total}\left(\left[1,2,3\right]\right)
let s2 = sum(k^2, k, 1, 5)      # \sum_{k=1}^{5}\left(k^{2}\right)
let s3 = sum(k, k, 1, 2*3)      # \sum_{k=1}^{\left(2\cdot 3\right)}\left(k\right)
let p = prod(k, k, 1, 5)        # \prod_{k=1}^{5}\left(k\right)
```

- `sum(list)` takes exactly one list argument and compiles to `\operatorname{total}(...)`.
- `sum(expression, variable, start, end)` and `prod(expression, variable, start, end)` take exactly four arguments and compile to `\sum` and `\prod` notation.
- The second argument must be a bare variable name; it is the loop index, scoped to `expression`.
- The loop index may reuse the name of an outer variable; the compiler renames it internally so the outer binding is untouched:

```desmos
let k = 10
fn sigma(n) = sum(k, k, 1, n)
# k=10
# s_{sigma}\left(n\right)=\sum_{k_{2}=1}^{n}\left(k_{2}\right)
```

- `prod(list)` does not exist in Desmos and is reported as an arity error.

Sums and products can be nested inside functions, comprehensions, and plots, and can be combined:

```desmos
plot (n, sum(k, k, 1, n)) for n in 1..8..1
```

## 9. Plots

The `plot` statement produces expressions on the Desmos graph. Inside plots (and only inside plots), `x` and `y` refer to the graph axes. The name `t` may also be used without declaration inside a plot, as a free graph variable.

### Forms

```desmos
plot y = x^2                       # equation
plot y == x^2                      # same equation (== is accepted too)
plot x^2 + y^2 <= 25               # inequality (also <, >=, >)
plot (3, 4)                        # a point
plot y = sin(x)                    # explicit function
plot x^2 + y^2 = 25                # any implicit equation
plot y = if x > 0 then x else -x   # piecewise
```

Supported primary forms:

- `plot left = right` — an equation.
- `plot left == right` — a friendly synonym for an equation.
- `plot left <= right` (and `<`, `>=`, `>`) — an inequality.
- `plot expression` — a function of `x`, a point, a list of points, a parametric expression followed by `for`, etc.
- `plot` of a chained comparison such as `plot 0 <= x <= 1` is allowed as a condition.
- `plot` of `!=` is an error: Desmos cannot graph `!=`.
- `plot (x, y) for ...` with a point expression creates parametric/grid plots.

### `where` domain restrictions

`where` restricts the plot to the region where a condition holds:

```desmos
plot y = sin(x) where 0 <= x <= 2*pi
plot y = x^3 where x > 0 and x < 2
plot y = x^2 where x != 0
plot (x, x^2) where true
```

- Only one `where` clause is allowed, and `where` cannot be combined with `for`.
- Simple conditions that Desmos supports natively become `\left\{condition\right\}` directly, e.g. `y=\sin\left(x\right)\left\{0\le x\le 2\cdot \pi\right\}`.
- Conditions involving `!=`, `not`, bare values, or complex logic use a fallback that Desmos reliably evaluates: `\left\{\left\{\left\{x=0: 0, 1\right\}=1\right\}\right\}` style indicator conditions. For example, `plot y = x^3 where x != 0` compiles to `y=x^{3}\left\{\left\{x=0: 0, 1\right\}=1\right\}`.
- `where true` compiles to `\left\{1=1\right\}`.

### `for` clauses

`for` turns a plot expression into a parametric curve or a discrete set of points:

```desmos
fn circlePoint(t) = (cos(t), sin(t))

plot (cos(t), sin(t)) for t in 0..2*pi            # continuous parametric curve
plot (n, n^2) for n in 1..10..1                   # discrete points
plot (n, n^2) for n in [1, 3, 5]                  # iterate an explicit list
plot (x, y) for x in 1..3..1, y in 1..3..1        # grid of points
plot circlePoint(t) for t in 0..2*pi              # call a user function of t
```

Rules:

- A `for` clause can follow any plot expression that is not an equation or inequality. (`plot y = x for t in 0..1` is an error.)
- Ranges **without** a step (`a..b`) are treated as **continuous intervals** and produce a parametric curve on the graph.
- Ranges **with** a step (`a..b..step`) and lists are **discrete** iterables.
- **At most one continuous interval is allowed per plot.** Desmos can only parameterize a 2D plot by one continuous parameter. For a grid or multiple discrete loops, give each range a step:

  ```desmos
  plot (x, y) for x in 0..1, y in 0..1      # error: two continuous intervals
  plot (x, y) for x in 0..1..0.1, y in 0..1..0.1   # works: grid
  ```

- A continuous interval cannot be combined with an equation or inequality; for restricted equations, use `where`.
- Multiple `for` clauses must use distinct loop variable names.
- Loop variables are scoped to the plot body and may reuse a name that also exists as a global; the plot's variable gets a distinct Desmos name. In `let t = 5` followed by `plot (t, t^2) for t in 0..1`, the global is `t` and the loop variable becomes `t_{2}`.
- The plot body may call user functions (for example `circlePoint(t)`), use lists, `if` expressions, and sums.
- A free `t` in a plot is allowed even if no loop variable or global `t` exists; `x` and `y` are always graph variables in plot context.

Generated forms:

| Source | Output |
| --- | --- |
| `plot (cos(t), sin(t)) for t in 0..2*pi` | `\left(\cos\left(t\right),\sin\left(t\right)\right)\operatorname{for}0\le t\le \left(2\cdot \pi\right)` |
| `plot (n, n^2) for n in 1..10..1` | `\left(n,n^{2}\right)\operatorname{for}n=\left[1...10\right]` |
| `plot (x, y) for x in 1..3..1, y in 1..3..1` | `\left(x,y\right)\operatorname{for}x=\left[1...3\right],y=\left[1...3\right]` |

### Plot styles and colors

Add a `with` clause after a plot (and after any `for` or `where` clause) to set Desmos expression properties:

```desmos
let ocean = rgb(45, 112, 179)
let coral = mix(ocean, rgb(255, 120, 80), 0.75)
let opacity = 0.75

plot y = sin(x) with color = coral, fill = 0.2, outline = opacity, width = 3
plot (n, n^2) for n in 1..5..1 with color = ocean, pointSize = 10, draggable = false
plot y = cos(x) with visible = false
plot (2, 1) with clickable = true, action = addLike
```

| Option | Aliases | Values | Desmos property |
| --- | --- | --- | --- |
| `color` | — | A color value | `color` |
| `fill` | `fillOpacity` | `0`–`1` | `fillOpacity` |
| `outline` | `lineOpacity` | `0`–`1` | `lineOpacity` |
| `width` | `lineWidth` | Number greater than `0` | `lineWidth` |
| `pointSize` | — | Number greater than `0` | `pointSize` |
| `pointOpacity` | — | `0`–`1` | `pointOpacity` |
| `lineStyle` | — | `solid`, `dashed`, `dotted` | `lineStyle` |
| `visible` | — | `true`, `false`, or a boolean expression | `hidden` (inverted) |
| `draggable` | — | `true`, `false`, or a boolean expression | `dragMode` (`AUTO` or `NONE`) |
| `clickable` | — | `true`, `false`, or a boolean expression | `clickableInfo.enabled` |
| `action` | — | Name of an `action` defined earlier | `clickableInfo.latex` |

- The `with` clause can start on the next line after the plot expression, and options can continue on the next line after a comma. The same applies to `where` and `for` clauses. Use a semicolon when you want to end the statement explicitly.
- Options are separated by commas. The `=` is optional: `with fill 0.2, outline 0.8` works.
- Opacity, width, and point size values must be fixed numbers or constant expressions, such as literals, `pi`, or a top-level `let` with a constant value. They are captured when the program compiles.
- A color cannot be used in a math expression or inside a function.
- The `color` option can use a fixed color or a dynamic color that depends on changing variables (see [Colors](#colors)). The playground updates the live plot color when those variables change.
- `visible = false` hides a line or a point, like Desmos's visibility button. `visible = true` shows it. Plots are visible by default.
- `draggable = false` makes points stay in place. `draggable = true` is the default. It has no effect on lines.
- `action = name` attaches a named click action to the plot (see [Click actions](#click-actions)). The action must be defined before the plot. When `action` is present, `clickable` defaults to `true`; `clickable = false` attaches the action but disables clicking. `clickable` without an `action` reports `E_STYLE`.
- `visible` and `draggable` accept boolean expressions, including variables that a `tick` loop changes. The playground hides, shows, locks, or unlocks the plot live:

  ```desmos
  let show = 1
  let movable = 1

  plot y = sin(x) with visible = show > 0
  plot (2, 1) with visible = show > 0, draggable = movable > 0

  tick toggle auto every 1 s {
    show = 1 - show
    movable = 1 - movable
  }
  ```

- Styles are sent to the embedded Desmos graph by the playground and included in each plot line as `line.style` (also in CLI `--json`). Dynamic colors include a `colorDynamic` specification; live visibility, dragging, and clicking include `visibleDynamic`, `draggableDynamic`, and `clickableDynamic` specifications with the live expression and initial value. Click actions also include `action` (the name) and `actionLatex` (the native click rule). Copying the LaTeX equations includes the real Desmos color variable rows, but does not carry plot styles such as which color a plot uses, visibility, dragging, click actions, opacities, widths, or sizes. In Desmos, use the row's visibility button and drag settings, or open a plot's color menu to choose the color variable by name.

### Colors

Colors can be fixed values or dynamic values. Create them with `rgb(red, green, blue)` (or the alias `color`), where each channel is `0`–`255`, or with `hsv(hue, saturation, value)`, where hue is in degrees and saturation and value are `0`–`100`:

```desmos
let ocean = rgb(45, 112, 179)
let sky = hsv(210, 50, 80)
let coral = mix(ocean, rgb(255, 120, 80), 0.75)
let softCoral = lighten(coral, 0.35)
let deepOcean = darken(ocean, 0.25)
```

| Function | Notes |
| --- | --- |
| `rgb(r, g, b)` or `color(r, g, b)` | Create a color. Channels are rounded and clamped to `0`–`255`. |
| `hsv(h, s, v)` | Create a color from hue, saturation, and value. Hue wraps around `360`; saturation and value are clamped to `0`–`100`. |
| `mix(a, b, t)` | Blend colors `a` and `b`; `t` is between `0` and `1`. |
| `lighten(c, t)` | Mix color `c` toward white by `t` (`0`–`1`). |
| `darken(c, t)` | Mix color `c` toward black by `t` (`0`–`1`). |

Every color definition becomes a real Desmos color variable row. For example:

```desmos
let c = rgb(3, 2, 1)
```

compiles to `c=\operatorname{rgb}\left(3,2,1\right)`, so Desmos defines a color variable named `c`. Edit `c` in Desmos to change the color, or open a plot's color menu and choose `c`. Names follow the normal Desmos naming rules: `let ocean = rgb(45, 112, 179)` becomes `o_{ocean}=\operatorname{rgb}\left(45,112,179\right)`.

`hsv` definitions compile to Desmos's `hsv` color function. Desmos uses saturation and value from `0` to `1`, while Desmoscript uses `0`–`100`, so the compiler scales them: `let sky = hsv(210, 50, 80)` becomes `s_{sky}=\operatorname{hsv}\left(210,0.5,0.8\right)`. Fixed `mix`, `lighten`, and `darken` colors emit `rgb` with the resulting channels; dynamic colors and blends emit `rgb` or `hsv` expressions that use the changing variables. Those Desmos color variables update with the variables too.

Channels and blend amounts may be variables or expressions, including variables that a tick loop changes. A color that uses a changing variable is **dynamic**:

```desmos
let hue = 0
let rainbow = hsv(hue, 80, 90)

tick spin auto every 50 ms {
  hue = hue + dt / 20
}

plot y = sin(x) with color = rainbow
```

The playground watches the variables that build a dynamic color and updates the live plot color as they change. The Desmos color variable row also contains the dynamic `rgb` or `hsv` expression, so it updates inside Desmos. A fixed color still has a single hex value. Color channels need a fixed color, so `.r`, `.g`, `.b`, `.h`, `.s`, and `.v` cannot be read from a dynamic color.

A color value has `.r`, `.g`, and `.b` channels (`0`–`255`) and `.h`, `.s`, and `.v` channels (`0`–`360`, `0`–`100`, `0`–`100`). You can use them to build edited colors from fixed colors:

```desmos
let accent = rgb(255, 128, 0)
let muted = rgb(accent.r, accent.g / 2, accent.b)
let redLevel = accent.r              # 255, a normal number
let hue = accent.h                   # 30, a normal number
```

Color variables can be edited with a bare assignment. At the top level, earlier plots keep the color they had at that point and later plots use the new color:

```desmos
let accent = rgb(255, 0, 0)
plot y = x^2 with color = accent     # red
accent = darken(accent, 0.5)
plot y = x with color = accent       # dark red
```

Each edit emits a new Desmos color variable with a numeric suffix, such as `a_{accent2}=\operatorname{rgb}\left(128,0,0\right)`, because Desmos does not allow the same variable name to be defined twice. In the playground, earlier plots keep the color they had at that point.

A color variable can also be assigned inside a `tick` loop. The value uses the variables' current tick values. A color assignment in a tick loop cannot use its own previous value; use a numeric variable for the changing part:

```desmos
let hue = 0
let accent = rgb(255, 0, 0)

tick spin auto every 50 ms {
  hue = hue + dt / 20
  accent = hsv(hue, 80, 90)
}

plot y = sin(x) with color = accent
```

A color assignment inside a tick loop also emits a Desmos color variable row whose expression uses the tick loop's variables, such as `a_{accent2}=\operatorname{hsv}\left(h_{hue},0.8,0.9\right)`. Desmos updates that color variable automatically as the ticker changes the variables.

Colors can be created at the top level and inside tick loops. They cannot be created inside functions.

Every color definition and edit creates a real Desmos row. In `compile()` results a color appears in `symbols` as `{ kind: 'color', desmos: 'c', color: '#rrggbb' }`, where `desmos` is the Desmos variable name and `color` is the current hex value. A dynamic color also includes `dynamic: true` and its initial hex value when that value is known. `desmosNames` includes color variables too.

### Equation and inequality operators

`=` binds an equation in a plot; `==` is a synonym there. Outside plots, `=` is assignment (with `let`), and `==` compares values. `plot` inequalities compile to native Desmos conditions such as `x^{2}+y^{2}\le 25`.

## 10. Matrices and vectors

Matrices are written as a list of rows. Vectors are column matrices made with `vector(...)`:

```desmos
let A = [[2, 1], [1, 3]]
let v = vector(4, 5)
let B = A * A + [[1, 0], [0, 1]]
let entry = A[1, 2]        # row 1, column 2
let y = v[2]               # element 2 of the vector
plot (B * v)[1]
```

- **Matrix literals** use `[[a, b], [c, d]]`. Every row needs at least one number and all rows need the same number of columns. Desmos supports at most 32 rows and 32 columns. Nested matrices are not supported.
- **Vectors** use `vector(a, b, c)`, which creates a column matrix `\begin{bmatrix}a\\b\\c\end{bmatrix}` with 1–32 elements.
- **Indexing is 1-based.** `A[row, col]` reads one matrix entry and `v[i]` reads one vector element. Missing or extra indices, slices, and filters on matrices/vectors report an error.
- **Arithmetic** uses Desmos matrix rules: `A + B`, `A - B`, scalar multiplication `2 * A` or `A * 2`, matrix/vector multiplication `A * B` and `A * v`, division by a number `A / 2`, unary negation, and integer powers `A^2` or `A^-1` (square matrices only). Dimensions are checked when they are known.
- **Matrix built-ins** are `transpose(M)`, `det(M)`, `trace(M)`, `rank(M)`, `rref(M)`, and `dot(u, v)` for two vectors. Matrix values can be used anywhere a number is expected after indexing, such as `plot A[1, 2] * x`.
- **Editing a whole value:** assign a matrix/vector variable again at the top level or inside a tick loop:

```desmos
let A = [[1, 2], [3, 4]]
A = [[5, 6], [7, 8]]
```

- **Editing one element:** use `A[row, col] = value` or `v[i] = value`, at the top level or inside a tick loop:

```desmos
let A = [[1, 2], [3, 4]]
A[1, 2] = 10

tick auto {
  A[2, 1] = A[2, 1] + 1
}

plot A[2, 1]
```

  Element edits rebuild the matrix from its other entries; tick-loop edits update the live Desmos matrix on every tick. The row/column index can be an expression, including a ticker variable.
- **Sizes stay fixed when editing.** Reassigning or editing an existing matrix/vector must keep the same shape and dimensions. Use a new variable name for a different size.
- Top-level edits affect statements that come after them (and emit a new Desmos definition); tick edits update the live variable in place. Matrix/vector shape and size are tracked through literals, variables, arithmetic, and built-ins, and misuse reports `E_MATRIX`.

## 11. Grid control

A top-level `grid { ... }` block sets the graph viewport and graphpaper display options. Use it after the variables that its values use:

```desmos
grid {
  xMin = -6
  xMax = 6
  yMin = -4
  yMax = 4
  zoom = 1
  aspect = 16 / 9
  showGrid = true
  xAxis = true
  yAxis = true
  arrows = both
}
```

| Option | Aliases | Value | Meaning |
| --- | --- | --- | --- |
| `xMin` | `left`, `startX` | Number | Left edge of the viewport. Needs `xMax`. |
| `xMax` | `right`, `endX` | Number | Right edge of the viewport. Needs `xMin`. |
| `yMin` | `bottom`, `startY` | Number | Bottom edge of the viewport. Needs `yMax`. |
| `yMax` | `top`, `endY` | Number | Top edge of the viewport. Needs `yMin`. |
| `zoom` | — | Number greater than `0` | Zoom around the center of the bounds. `2` zooms in twice; `0.5` zooms out. Default `1`. |
| `aspect` | — | Number greater than `0`, or `actual` (alias `auto`) | Output width divided by height. A number fits the live graph to that ratio. `actual` uses the real graph canvas aspect and fills the graph pane. |
| `showGrid` | `graphpaper` | `true` or `false` | Show grid lines. Default `true`. |
| `xAxis` | `showXAxis` | `true` or `false` | Show the x axis line. Default `true`. |
| `yAxis` | `showYAxis` | `true` or `false` | Show the y axis line. Default `true`. |
| `arrows` | — | `true`, `false`, `none`, `positive`, or `both` | Axis arrows. `true` means `both`; default `none`. |

- `x = a..b` is shorthand for `xMin = a` and `xMax = b`. `y = a..b` sets `yMin` and `yMax`.
- If a range is not set, the default is `-10` to `10`. If `aspect` is set and only one range is set, the other range is centered at `0` and sized to match the aspect ratio.
- `aspect = actual` uses the actual graph canvas width divided by height, not a fixed ratio. It does not resize the canvas. When only x or only y is set, the other range is recalculated whenever the graph resizes, so the scale stays equal for both axes. For example, `grid { x = -5..5; aspect = actual }` keeps x fixed and changes y to fit the real canvas. If neither range is set, x stays `-10..10` and y follows the canvas aspect.
- Values can be fixed numbers or expressions that use top-level variables. Booleans can be literals or boolean expressions.
- `grid` does not add an equation row to the output. The playground applies the settings to the live graph. In the CLI, `--json` includes `result.grid`, and plain output prints a line describing the grid.

### Reading grid settings

Use `grid.left`, `grid.right`, `grid.bottom`, `grid.top` (or the `xMin`/`xMax`/`yMin`/`yMax` names), `grid.zoom`, `grid.aspect`, `grid.showGrid`, `grid.xAxis`, `grid.yAxis`, and `grid.arrows` in expressions after the grid block:

```desmos
grid {
  x = 0..10
  y = 0..5
}

let width = grid.right - grid.left    # 10
let ratio = grid.aspect               # 2
```

`grid.aspect` returns the configured numeric `aspect` when set. With `aspect = actual` it returns the live graph canvas aspect ratio. Otherwise it returns the ratio of the x range to the y range. Booleans read as `1` (true) or `0` (false). Reading a grid setting before the grid block reports `E_GRID`. `grid.aspect` is read-only when `aspect = actual` and cannot be updated in a tick loop.

### Live grid changes with the ticker

Grid values can use variables that a `tick` loop changes. The playground updates the viewport as the variable changes:

```desmos
let shift = 0

grid {
  x = shift - 5..shift + 5
  y = -3..3
  showGrid = false
}

tick pan auto every 50 ms {
  shift = shift + dt / 500
}
```

You can also update a grid setting directly inside a `tick` loop:

```desmos
grid {
  x = -5..5
  y = -3..3
  zoom = 1
}

tick zoomIn auto every 100 ms {
  grid.zoom = grid.zoom + 0.05
}
```

- An empty `grid { }` block is allowed and does nothing. Only one non-empty `grid` block is allowed.
- A grid setting can be updated by only one tick loop.
- Direct grid updates compile to hidden Desmos variables stored in `result.grid.helpers`. The playground adds those rows as hidden expressions and watches them so the viewport moves on every tick.
- Grid settings use the direct-update value. Use `grid.zoom`, `grid.left`, and so on inside the tick loop to read the current setting.
- A grid setting can use any numeric expression, including variables updated by a tick loop.

In the full Desmos calculator, set the viewport and graph options with the wrench menu. Expressions cannot set the graph viewport or graphpaper options.

## 12. Ticker loops and live variables

Desmos has a **ticker** that runs actions repeatedly. Desmoscript uses it to reassign variables on every tick, like an event loop. Each `tick` statement defines one loop:

```desmos
let angle = 0
let pulse = 0

tick orbit auto every 50 ms {
  angle = angle + dt / 1000 * 2
}

tick follow delay 1000 ms {
  pulse = pulse + 0.05
}

plot (2 * cos(angle), 2 * sin(angle))
plot (1.2 * cos(pulse), 1.2 * sin(pulse))
```

### Syntax

```desmos
tick [name] [options] {
  let temporary = expression     # optional local helper
  variable = expression          # update a top-level numeric variable
  colorVariable = expression     # update a top-level color variable
  grid.setting = expression      # update a grid setting
  name()                         # call an update block
  if condition then name()       # guarded call, only runs when condition is true
  log value                      # optional debug output, see section 13
}
```

Options can be written in any order before the `{`:

| Option | Meaning |
| --- | --- |
| `auto` | Start the Desmos ticker automatically when the graph loads. If any loop uses `auto`, the whole ticker starts automatically; otherwise start it with the ticker's Run button. |
| `every <time>` | Run this loop at most once every `<time>`. `<time>` is a number with an optional unit `ms` (default) or `s`, for example `every 100 ms` or `every 2 s`. |
| `delay <time>` | Wait `<time>` after the ticker starts before this loop runs. |

The loop name is optional. Named loops give clearer errors and timer names; unnamed loops are called `tick1`, `tick2`, and so on. Inside the tick header, `auto`, `every`, and `delay` are option words, so they cannot be used as the loop name.

### Update rules

- Every updated variable must be a top-level `let` variable defined **earlier** in the program. Its `let` line is the initial value (for example `angle = 0`, which becomes `a_{angle}=0`).
- Assignments in one loop body run **in order**. `a = a + 1` followed by `b = a * 2` updates `b` with the new value of `a`. Desmos applies all ticker actions from the pre-tick values at the same time, so the compiler folds the sequence into final update actions, for example `a\to a+1` and `b\to \left(a+1\right)\cdot 2`.
- A variable can be updated by only **one** tick loop. Two loops that update the same variable report `E_TICK`.
- A color variable can be reassigned in a tick loop; its right-hand side runs with the other updates in order. A color assignment cannot use its own previous value (for example `accent = darken(accent, 0.2)` in a tick loop reports `E_COLOR`). Use a numeric variable for the changing value and build the color from it.
- A grid setting can be updated with `grid.left = ...`, `grid.zoom = ...`, and so on after a `grid` block. Each grid setting can be updated by only one tick loop. The ticker updates a hidden Desmos variable for that setting, and the playground moves the grid live.
- A variable can control a plot's `visible` or `draggable` style. When a tick loop changes that variable, the playground shows, hides, locks, or unlocks the plot live.
- An empty `tick` block is allowed and does nothing; it adds no ticker row. Use `a += 1` as a shorthand for `a = a + 1`.
- `let` inside a tick body creates a temporary used only by the rest of that loop body. Temporaries are inlined and are not exported to Desmos.
- `dt` is available inside tick loops. It is the time in milliseconds since the last tick (a Desmos ticker variable). It is not available outside a tick loop.
- `log` statements are allowed inside a tick loop body. They do not change the ticker update rules; they show the current live value in the playground debug console and the CLI.

### Multiple loops and generated output

Desmos has one ticker per graph. Desmoscript combines all `tick` loops into that single ticker:

- The ticker interval (`minStepLatex`) is the shortest `every` interval in the program, or `0` (every frame) when no loop sets `every`.
- A loop whose `every` is longer than the ticker interval, or that has a `delay`, gets a generated timer variable such as `s_{slowDelayClock}=0`. Timer variables appear as output rows with a `ticker timer` note.
- Loops with no `every` run on every ticker tick.
- Ticker actions read `dt` and the current variables, and Desmos applies all updates together. Color assignments emit separate Desmos color variable rows that use the updated variables, and direct grid updates write hidden grid variables; the combined handler updates numeric variables and hidden grid variables too.
- The combined ticker handler appears as one output row with `kind: 'ticker'` and note `ticker handler`. Copy it with the row's copy button or copy all equations. The live graph uses it to configure the Desmos ticker and does not send this row as a normal expression.

The compiled result also includes a `ticker` object:

```js
result.ticker = {
  handlerLatex: 'a_{angle}\\to a_{angle}+\\frac{\\operatorname{dt}}{1000}\\cdot 2,...',
  minStepLatex: '50',
  playing: true,
  loops: [
    { name: 'orbit', sourceLine: 5, auto: true, every: 50, delay: null, updates: ['angle'] },
  ],
};
```

A loop's `updates` includes direct grid updates such as `grid.zoom`; when a tick loop reassigns a color variable, that loop also has `colorUpdates`, and the compiler emits a new Desmos color variable row with a numeric suffix. `compile()` returns `ticker: null` when there is no `tick` statement. The playground configures the live Desmos ticker from this object automatically; when a loop is not `auto`, the graph header shows a Run ticker button to start or pause it. In the CLI, `--json` includes `ticker`; plain output prints the expressions including the ticker handler row plus a one-line ticker hint on stderr. In the full Desmos calculator, add a ticker, paste the ticker handler row (or `handlerLatex` from `--json`) into its Run field, set its interval to `minStepLatex` ms (or `0` for every frame), and start it automatically if `playing` is true.

### Click actions

Use an `action` block to name a set of variable updates, then attach it to a plot with `clickable = true, action = name`. Clicking the plot runs the action once:

```desmos
let likes = 0
let score = 0

action addLike {
  let step = 1
  likes = likes + step
  score = likes * 10
}

action reset {
  likes = 0
  score = 0
}

plot (2, 3) with clickable = true, action = addLike
plot (3, 3) with clickable = true, action = reset
```

The action name follows `action`, and the body is a `{ ... }` block like a tick loop body:

```desmos
action name {
  let temporary = expression     # optional local helper
  variable = expression          # update a top-level numeric variable
  name()                         # call an update block
  if condition then name()       # guarded call, only runs when condition is true
  log value                      # optional debug output, see section 13
}
```

Rules:

- An action must be defined **before** the plot that uses it. Action names are unique and cannot reuse a variable or function name. Variables updated by an action must be top-level `let` variables defined earlier.
- Assignments in one action run **in order**. `a = a + 1` followed by `b = a * 2` updates `b` with the new value of `a`. Desmos runs all click updates from the pre-click values at the same time, so the compiler folds the sequence into final update rules, for example `a\to a+1` and `b\to \left(a+1\right)\cdot 2`.
- Several actions may update the same variable, and a `tick` loop may also update a variable that an action updates. Each click runs only the attached action.
- `let` inside an action creates a temporary used only by the rest of that action body. Temporaries are inlined and are not exported to Desmos.
- `log` statements are allowed inside an action. They show the current live value in the playground debug console and the CLI.
- Actions can update numbers, lists, matrices, and vectors, including element edits such as `A[1, 2] = value`. They cannot update colors or grid settings directly. Update a numeric variable and build the color or grid setting from it instead.
- `dt` is not available inside an action; click actions have no time step.
- An empty `action` block is allowed and does nothing when called. Actions support `+=`, `-=`, `*=`, and `/=` shorthand updates.
- A plot's `clickable` style accepts a boolean expression, including variables changed by a tick loop or another action. The playground enables or disables clicking live.
- Actions do not add Desmos equation rows. The compiled result includes an `actions` array with `{ name, sourceLine, updates, latex }`. Attached plots include `style.action` and `style.actionLatex`; the playground sends the rule to Desmos as the expression's native click action. Copying the LaTeX equations copies only the equations, not the click rules. In CLI output, `--json` includes `actions`, and plain output prints a one-line action hint on stderr.

### Update blocks

An `update` block groups several variable updates under one name. Define it at the top level, then call it with `name()` at the top level (runs once), inside a `tick` loop, or inside an `action`:

```desmos
let pressed = 0
let elapsed = 0
let result = 0

action press {
  pressed = 1
  elapsed = 0
}

update release {
  result = 1
  pressed = 0
  elapsed = 0
}

tick waiter auto every 50 ms {
  elapsed = if pressed > 0 then elapsed + dt else 0
  if pressed > 0 and elapsed >= 1000 then release()
}

plot (2, 1) with clickable = true, action = press
```

The update block name follows `update`, and the body is a `{ ... }` block of variable updates:

```desmos
update name {
  variable = expression
  matrix[row, col] = expression   # optional element edit
}
```

Call a block directly at the top level to run its updates once:

```desmos
let a = 0
let b = 0

update setValues {
  a = 1
  b = 2
}

setValues()
plot (a, b)
```

A direct top-level call updates the variables for later statements, like a top-level matrix or color edit. It emits one `let` row per updated variable with a fresh Desmos name, so `a` and `b` above become `a_{2}=1` and `b_{2}=2`, and the plot uses the new names. Statements before the call keep the old values. Put a top-level call before plots, tick loops, and actions that should use the updated values.

Rules:

- An empty `update` block is allowed; calling it does nothing. Update blocks support `+=`, `-=`, `*=`, and `/=` shorthand updates, including element edits such as `A[1, 2] += 1`.
- Define an update block **before** any call to it. Update block names are unique and cannot reuse a variable, function, or action name.
- A call is written `name()` with empty parentheses. Update blocks take no arguments. Calls are allowed at the top level, inside a `tick` loop, or inside an `action`, but not inside another update block. A top-level call cannot use `dt` or an `if condition then name()` guard.
- Calling a block runs its assignments **in order**, as if they were written at the call site. Earlier assignments are visible to later assignments in the block, and the caller's earlier folded updates are visible to the block.
- A guarded call uses `if condition then name()` inside a `tick` loop or an action. It runs the block's updates only when `condition` is true at that point; otherwise every variable in the block keeps its current value. The condition is evaluated once, before the block's updates. This compiles to conditional Desmos update rules, such as `a\to \left\{condition: value, a\right\}`.
- Blocks can update top-level numbers, lists, matrices, and vectors that were defined earlier. Colors, grid settings, local `let` values, and `log` are not allowed inside an update block.
- An update block can be called from several tick loops and actions and more than once in the same body. The usual rule still applies: each variable can be updated by only one tick loop. Called from an action, an update block cannot use `dt`; called from a tick loop, it can.
- Update blocks do not add ticker or click rules of their own. A direct top-level call adds one `let` row per updated variable. Inside tick loops and actions their assignments become ordinary Desmos update rules; the compiled `ticker` and `actions` metadata list the variables they update.

## 13. Debug logging

Use a `log` statement to inspect a variable or expression while your program runs:

```desmos
let radius = 2
let area = pi * radius^2
log radius
log area, radius + 1
```

- `log value` logs one value. Separate several values with commas: `log a, b, c`.
- Values can be numbers, lists, points, matrices, vectors, or colors. Expressions work too, for example `log area / 2`.
- A `log` statement must be at the top level or inside a `tick` loop. It cannot be used inside a function block.
- `log` statements do not add Desmos expression rows and do not change the generated LaTeX. Inside math expressions, `log(x)` still means the base-10 logarithm.
- In the playground, logged values appear in the **Debug console** under the compiled equations. The values come from the live graph, so they update when a ticker changes a variable. Click a log line number to jump to the source line.
- The CLI prints each log on stderr as `Log line N: name = value` and includes `logs` in `--json` output.
- The playground **Reset** button and **Reset & run** / recompile action reset all Desmos variables, ticker variables, and grid helpers to their original source values.

`compile()` returns all logs in `result.logs`:

```js
result.logs = [
  { name: 'radius', kind: 'number', latex: 'r_{radius}', value: 2, sourceLine: 2 },
];
```

Each log entry has `name` (the source label), `kind` (`number`, `list`, `point`, `matrix`, `vector`, `color`, or `unknown`), `latex` (the Desmos expression used for live values), `value` (the compile-time value when it is known, otherwise `null`), and `sourceLine`. A logged color also has `color` (a hex string). A log inside a tick loop includes `loop` with the tick loop name.

## 14. Built-in functions and constants

Built-ins cannot be redefined as variables, functions, or parameters. Aliases are listed next to their canonical name.

Every built-in has a signature and a short docstring. The playground shows them in autocomplete and when the cursor is inside a call. See the [built-in reference](builtins.md) for the full list with summaries.

### Trigonometry

| Function | Notes |
| --- | --- |
| `sin`, `cos`, `tan` | 1 argument |
| `csc`, `sec`, `cot` | 1 argument |
| `arcsin` / `asin`, `arccos` / `acos`, `arctan` / `atan` | 1 argument |
| `arccsc` / `acsc`, `arcsec` / `asec`, `arccot` / `acot` | 1 argument |
| `sinh`, `cosh`, `tanh` | 1 argument |
| `csch`, `sech`, `coth` | 1 argument |
| `arcsinh` / `asinh`, `arccosh` / `acosh`, `arctanh` / `atanh` | 1 argument |
| `nthroot(x, n)` | `n`-th root of `x` |

### Powers, logs, and rounding

| Function | Notes |
| --- | --- |
| `sqrt(x)` | square root, emitted as `\sqrt{x}` |
| `exp(x)` | `e^x` |
| `ln(x)` | natural log |
| `log(x)` | base-10 log |
| `log(x, base)` | emitted as `\frac{\ln(x)}{\ln(base)}` |
| `log2(x)`, `log10(x)` | base-2 and base-10 logs |
| `abs(x)` | absolute value, emitted as `\left|x\right|` |
| `floor(x)`, `ceil(x)` | round down / up |
| `round(x)` or `round(x, digits)` | 1 or 2 arguments |
| `sign(x)` | sign of `x` |
| `mod(a, b)` | remainder (same as `a % b`) |
| `gcd(a, b)`, `lcm(a, b)` | greatest common divisor / least common multiple |
| `hypot(a, b)` | `sqrt(a^2 + b^2)` |
| `min(a, b, ...)`, `max(a, b, ...)` | at least 1 argument, variadic |
| `clamp(x, lo, hi)` | `min(max(lo, x), hi)` |

### Lists, statistics, and probability

Most of these accept a list as their argument.

| Function | Notes |
| --- | --- |
| `length(list)` / `len(list)` | number of elements; `list.length` and `list.len` do the same |
| `mean(list)`, `median(list)`, `total(list)` | averages and sum |
| `sort(list)`, `unique(list)`, `shuffle(list)` | ordering/list operations |
| `repeat(value, times)` | repeat a value a number of times |
| `join(list1, list2, ...)` | concatenate two or more lists |
| `stdev(list)`, `stdevp(list)`, `mad(list)` | spread measures |
| `var(list)` / `variance(list)` | variance |
| `cov(list1, list2)`, `corr(list1, list2)` | covariance / correlation |
| `quantile(list, p)`, `quartile(list, q)` | quantiles / quartiles |
| `random()` | a random number between 0 and 1 |

### Matrices and vectors

| Function | Notes |
| --- | --- |
| `vector(a, b, ...)` | create a column vector |
| `transpose(M)` | transpose a matrix or vector |
| `det(M)` | determinant of a square matrix |
| `trace(M)` | trace of a square matrix |
| `rank(M)` | rank of a matrix |
| `rref(M)` | reduced row echelon form of a matrix |
| `dot(u, v)` | dot product of two vectors |

### Special forms

| Form | Notes |
| --- | --- |
| `sum(list)` | total of a list |
| `sum(expr, i, lo, hi)` | sigma notation, see [section 8](#8-sums-and-products) |
| `prod(expr, i, lo, hi)` | product notation (four arguments only) |

### Colors

| Function | Notes |
| --- | --- |
| `rgb(r, g, b)` / `color(r, g, b)` | create a color, channels `0`–`255` |
| `hsv(h, s, v)` | create a color from hue (`0`–`360`), saturation (`0`–`100`), and value (`0`–`100`) |
| `mix(a, b, t)` | blend two colors, `t` from `0` to `1` |
| `lighten(c, t)` | mix a color toward white |
| `darken(c, t)` | mix a color toward black |

Color definitions compile to real Desmos color variables that use Desmos `rgb` and `hsv`. Channels and blend amounts can use changing variables. See [Colors](#colors) and [Plot styles and colors](#plot-styles-and-colors).

### Constants

| Name | LaTeX |
| --- | --- |
| `pi` | `\pi` |
| `tau` | `\tau` |
| `e` | `e` |
| `inf`, `infinity` | `\infty` |

## 15. How names become Desmos identifiers

Desmos only accepts function names that are a single letter optionally followed by an alphanumeric subscript. Desmoscript maps readable names automatically:

- A **single-letter** name is kept as-is: `a` → `a`, `f(x)` → `f\left(x\right)`.
- A **multi-letter** name becomes its first letter plus a subscript built from the name with underscores converted to camelCase:
  - `radius` → `r_{radius}`
  - `totalDistance` → `t_{totalDistance}`
  - `max_speed` → `m_{maxSpeed}`
  - `my_fn(x)` → `m_{myFn}\left(x\right)`
- Subscripts contain only letters and digits.
- If two names would map to the same Desmos identifier, later ones get a numeric suffix inside the subscript: `a_{a1}` then `a_{a12}`; `m_{maxSpeed}` then `m_{maxSpeed2}`.
- Parameters, locals, comprehension/loop variables, and sum indices are allocated in the same global namespace so they never collide with top-level names. A parameter that shadows a global gets a fresh name such as `s_{speed2}`.
- Generated helper functions use the pattern `h_{<Function><Local>}`, e.g. `h_{smoothstepT}\left(x\right)`.

## 16. Errors

Errors are friendly and point to source locations. The API exposes `errors` as objects with `message`, `code`, `line`, `col`; the CLI and playground show the source line with a caret:

```
demo.desmo:2:12: I don't know what 'radiuss' means here. Did you mean 'radius'?

    2 | let area = radiuss * 2
      |            ^
```

Error codes include:

| Code | Meaning |
| --- | --- |
| `E_LEX` | Invalid character, unterminated comment, string literal, malformed number. |
| `E_PARSE` | Syntax error (missing `then`/`else`, unclosed block, trailing comma, etc.). |
| `E_NAME` | Invalid or reserved name, duplicate definition, repeated parameter, `x`/`y` misuse. |
| `E_UNDEFINED` | Unknown variable or function; includes "Did you mean …?" suggestions. |
| `E_ARITY` | Wrong number of arguments, zero-parameter function, bad `sum`/`prod` shape, or wrong shape call argument count. |
| `E_CALL` | Calling a non-function, or using a function without calling it. |
| `E_RECURSION` | A function calls itself, or shapes call themselves directly or through other shapes. |
| `E_ARG` | Invalid argument (for example, `sum`'s index is not a variable name). |
| `E_NUMBER` | Number too large for Desmos. |
| `E_RANGE` | Range with a zero step. |
| `E_POINT`, `E_LIST`, `E_INDEX`, `E_MEMBER`, `E_FILTER` | Point/list/index/member/filter restrictions (including `.x`/`.y` on non-points and `.length`/`.len` on non-lists). |
| `E_MATRIX` | Matrix/vector misuse (ragged rows, wrong dimensions, invalid indexing or editing, or unsupported matrix operations). |
| `E_PLOT` | Invalid plot form (graphing `!=`, invalid `for` placement, too many continuous intervals). |
| `E_TICK` | Invalid tick loop (no assignments, or a variable/grid setting updated by more than one tick loop). |
| `E_ACTION` | Invalid click action (no variable assignments). |
| `E_UPDATE` | Invalid update block (no variable assignments, wrong body) or unknown update block or shape call. |
| `E_COLOR` | Color misuse (used in math, created inside a function, reading channels of a dynamic color, or a tick loop using its own previous color value). |
| `E_GRID` | Grid misuse (duplicate grid block, missing/invalid bounds or zoom/aspect, invalid option value, reading before the grid block, or an invalid grid update). |
| `E_STYLE` | Invalid plot style value or duplicate style option. |
| `E_VERSION` | Unknown language version in a version comment or option. |

## 17. Limitations and Desmos notes

Desmoscript intentionally targets **2D Desmos** and stays within what Desmos expressions can express:

- **No recursion.** Desmos functions cannot reference themselves. Use `sum`, `prod`, list comprehensions, or explicit formulas.
- **No strings, objects, arbitrary nested lists, or functions as values.** Functions are named and called directly. Only 2D points are supported. Nested list literals are matrices of numbers; vector/matrix dimensions are limited to 32 rows and 32 columns, and matrices cannot be iterated in list comprehensions.
- **No user-defined local functions.** Blocks contain only `let` and a single `return`; reusable pieces should be top-level `fn`s.
- **Ticker loops need an initial value.** A variable must be defined with `let` before a `tick` loop can update it, and only one tick loop may update a given variable. Desmos has one ticker per graph, so multiple loops share one ticker and longer intervals are timed with generated timer variables.
- **Click actions need an initial value and a plot to click.** A variable must be defined with `let` before an `action` updates it. Attach an action with `clickable = true, action = name`. Actions cannot update colors or grid settings directly or use `dt`; change a numeric variable and use it for the color or grid.
- **Click actions run in the playground.** The playground uses the Desmos expression clickable property for the live graph. Copied LaTeX expressions do not include click rules, so the full Desmos calculator needs its own click action configured, or use the playground.
- **Update blocks are shared update lists, not functions.** An update block has no parameters and no return value. Define it before calling it. Call it at the top level to run it once, or from a tick loop or an action to run it on each tick or click. It updates the same top-level variables every time it runs; use `if condition then name()` inside a tick loop or action to run it only under a condition.
- **No implicit multiplication.** Write `2 * x`, `a * b`, etc. `2x` is a syntax error.
- **`x` and `y` are reserved** for graph axes at top level. Inside functions and blocks, use them as parameter/local names if you like; inside plots they refer to the graph axes unless a shape parameter with that name shadows them. `t` is not reserved.
- **No forward references.** Define variables, functions, and shapes before using them.
- **Top-level names are unique.** You cannot redefine `a` on a later line, and a shape, function, action, or update block cannot reuse another top-level name. Update numeric variables inside a `tick` loop, click `action`, or `update` block, or edit a color variable with a bare assignment (`accent = darken(accent, 0.2)`). Matrix and vector variables are the exception: edit them with `A = ...` or `A[row, col] = value` (same size), at the top level, in a tick loop, or in an action.
- **Shapes are compile-time templates.** Each call expands to the shape's plots and any shape calls with its arguments substituted. Shapes add no Desmos functions or rows of their own, cannot be called from a tick loop or action, cannot contain statements other than `plot` and calls to other shapes, and cannot call themselves in a cycle.
- **Opacity, width, and point size are compile-time values.** Changing a tick-loop or action variable does not change a plot's opacity or size. Plot colors can be dynamic: a color built from changing variables updates its plot color through the playground. Color definitions are real Desmos color variables and are included when you copy LaTeX, but plot styles (which color a plot uses, opacity, width, and point size) are not. Choose the color variable in Desmos's color menu for each plot.
- **One `grid` block.** A grid block must appear before the code that reads or updates it. Bounds need both sides, `zoom` and numeric `aspect` must be positive, and each grid setting can be updated by only one tick loop. `aspect = actual` uses the live graph canvas aspect and makes `grid.aspect` read-only. The CLI uses `1` as the initial actual aspect because it has no canvas. Expressions cannot set the viewport in the full Desmos calculator; the playground applies `grid` to the live graph.
- **List filters** cannot use `!=` or `not`; rewrite them with equivalent comparisons.
- **At most one continuous `for` interval per plot** (a range written without a step). Use stepped ranges or lists for discrete loops and grids.
- **`where` and `for` are mutually exclusive** on one plot, and there is at most one `where` clause.
- **`for` cannot follow an equation or inequality**; use `where` for domain restrictions, or plot a parametric expression.
- **Sums/products** are limited to `sum(list)` and the four-argument `sum`/`prod` forms; `prod(list)` is unavailable in Desmos.
- **Desmos-side quirks handled for you:** canonical `\left(...\right)` delimiters, `\operatorname{...}` for non-standard functions and loop keywords, no `\ne` or `\operatorname{not}` in conditions, single-letter function names with alphanumeric subscripts, and piecewise syntax for `if`.
- **Desmos version:** output is validated against the current Desmos Graphing Calculator via its expression API and real multi-line paste. Desmos may change its accepted syntax in the future; regenerate and re-validate if a future Desmos release rejects an expression.
