# Desmoscript Language Reference

This is the complete reference for Desmoscript 0.1.0. For a quick tour and setup instructions, see the [README](../README.md).

Desmoscript 0.1.0 includes ticker loops (`tick`) for variables that update live on every tick; see [section 10](#10-ticker-loops-and-live-variables).

## 1. Programs

A Desmoscript program is a sequence of top-level statements:

- **Variables**: `let name = expression`, or the shorthand `name = expression`.
- **Functions**: `fn name(parameters) = expression` or a block-bodied form with `let` and `return`.
- **Plots**: `plot ...` statements that become Desmos expressions.
- **Tickers**: `tick ... { ... }` event loops that reassign variables on each tick.

Each top-level `let`, function, and `plot` compiles to **one Desmos expression**, except that a block function may emit additional helper expressions immediately before itself. A `tick` loop adds update rules to the Desmos ticker and may add timer variable rows. The order of generated expressions matches the order of the source.

Statements are separated by newlines or semicolons (`;`). Expressions may span multiple lines inside parentheses, brackets, or after a binary operator; `if`, `then`, and `else` may also be placed on separate lines.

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

Comments are ignored by the compiler and never appear in the output.

### Identifiers and keywords

Identifiers start with an ASCII letter and may contain letters, digits, and underscores (`totalDistance`, `max_speed`, `x1`). Names are case-sensitive. Reserved keywords — `let`, `fn`, `plot`, `tick`, `where`, `for`, `in`, `if`, `then`, `else`, `and`, `or`, `not`, `true`, `false`, `return` — cannot be used as names. The ticker value `dt` is reserved too.

Top-level names must be defined **before** they are used; there is no forward referencing. `x` and `y` are reserved for graph axes (see [Plots](#9-plots)). Built-in function and constant names are reserved too.

## 2. Values and types

Desmoscript has a small set of value kinds, mapped onto what Desmos supports:

| Kind | Examples | Notes |
| --- | --- | --- |
| Number | `3`, `-2.5`, `.5`, `6.02e23`, `pi`, `e` | Double-precision numbers. Very large literals are rejected. |
| Boolean | `true`, `false`, comparisons, logic | As a value, compiled to `1` or `0`. |
| List | `[1, 2, 3]`, `0..1..0.25`, `[n^2 for n in 1..5]` | Flat lists of numbers or points. 1-based indexing. |
| Point | `(3, 4)` | 2D only. Access coordinates with `.x` and `.y`. |
| Function | `fn f(x) = ...` | Always named; functions are not first-class values. |

There are **no strings**, no nested lists, and no implicit multiplication (`2x` must be written `2 * x`).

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

A top-level name may only be defined once. Redefining it reports an error with the line of the first definition. To change a variable's value over time, define it once and update it in a `tick` loop (see [section 10](#10-ticker-loops-and-live-variables)).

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

- `[a, b, c]` is a list literal. Empty lists `[]` and nested lists are not supported.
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

### Indexing, slicing, filtering, and `.x`/`.y`

Desmos lists are **1-based**.

```desmos
let xs = [10, 20, 30, 40, 50]
let second = xs[2]                    # 20
let middle = xs[2..4]                 # [20, 30, 40]
let big = xs[xs > 25]                 # [30, 40, 50]
let bigAndSmall = xs[xs <= 10 or xs >= 40]

let p = (3, 4)
let px = p.x                          # 3
let py = p.y                          # 4
```

- `list[index]` selects a single element. The index is an ordinary expression.
- `list[start..end]` is a slice. Slices cannot include a step (`xs[1..5..2]` is an error); write the values out or use a comprehension.
- `list[condition]` filters. The condition is recognized when the index is a comparison/logical expression (or `not`).
- **Filter limitation:** list filters compile to native Desmos conditions, which do not support `!=` or `not` in this position. Filters using them report `E_FILTER`; rewrite the condition with an equivalent comparison (for example, prefer `xs < 3 or xs > 3` over `xs != 3`). Conditions directly inside `if` do not have this limitation.
- Points support `.x` and `.y` only; any other member name is an error.
- Indexing and slicing are intended for lists; points cannot be numerically indexed.

### Lists of points

```desmos
let path = [(n, n^2) for n in 1..5]
let start = path[1]
let sx = start.x
```

The body of a comprehension (or a literal) may contain points. Lists cannot contain lists.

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

### Equation and inequality operators

`=` binds an equation in a plot; `==` is a synonym there. Outside plots, `=` is assignment (with `let`), and `==` compares values. `plot` inequalities compile to native Desmos conditions such as `x^{2}+y^{2}\le 25`.

## 10. Ticker loops and live variables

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
  variable = expression          # update a top-level variable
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
- `let` inside a tick body creates a temporary used only by the rest of that loop body. Temporaries are inlined and are not exported to Desmos.
- `dt` is available inside tick loops. It is the time in milliseconds since the last tick (a Desmos ticker variable). It is not available outside a tick loop.

### Multiple loops and generated output

Desmos has one ticker per graph. Desmoscript combines all `tick` loops into that single ticker:

- The ticker interval (`minStepLatex`) is the shortest `every` interval in the program, or `0` (every frame) when no loop sets `every`.
- A loop whose `every` is longer than the ticker interval, or that has a `delay`, gets a generated timer variable such as `s_{slowDelayClock}=0`. Timer variables appear as output rows with a `ticker timer` note.
- Loops with no `every` run on every ticker tick.
- Ticker actions read `dt` and the current variables, and Desmos applies all updates together.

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

`compile()` returns `ticker: null` when there is no `tick` statement. The playground configures the live Desmos ticker from this object automatically; when a loop is not `auto`, the graph header shows a Run ticker button to start or pause it. In the CLI, `--json` includes `ticker`; plain output prints the expressions plus a one-line ticker hint on stderr. In the full Desmos calculator, add a ticker, paste `handlerLatex` into its Run field, set its interval to `minStepLatex` ms (or `0` for every frame), and start it automatically if `playing` is true.

## 11. Built-in functions and constants

Built-ins cannot be redefined as variables, functions, or parameters. Aliases are listed next to their canonical name.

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
| `length(list)` / `len(list)` | number of elements |
| `mean(list)`, `median(list)`, `total(list)` | averages and sum |
| `sort(list)`, `unique(list)`, `shuffle(list)` | ordering/list operations |
| `repeat(value, times)` | repeat a value a number of times |
| `join(list1, list2, ...)` | concatenate two or more lists |
| `stdev(list)`, `stdevp(list)`, `mad(list)` | spread measures |
| `var(list)` / `variance(list)` | variance |
| `cov(list1, list2)`, `corr(list1, list2)` | covariance / correlation |
| `quantile(list, p)`, `quartile(list, q)` | quantiles / quartiles |
| `random()` | a random number between 0 and 1 |

### Special forms

| Form | Notes |
| --- | --- |
| `sum(list)` | total of a list |
| `sum(expr, i, lo, hi)` | sigma notation, see [section 8](#8-sums-and-products) |
| `prod(expr, i, lo, hi)` | product notation (four arguments only) |

### Constants

| Name | LaTeX |
| --- | --- |
| `pi` | `\pi` |
| `tau` | `\tau` |
| `e` | `e` |
| `inf`, `infinity` | `\infty` |

## 12. How names become Desmos identifiers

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

## 13. Errors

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
| `E_ARITY` | Wrong number of arguments, zero-parameter function, bad `sum`/`prod` shape. |
| `E_CALL` | Calling a non-function, or using a function without calling it. |
| `E_RECURSION` | A function calls itself. |
| `E_ARG` | Invalid argument (for example, `sum`'s index is not a variable name). |
| `E_NUMBER` | Number too large for Desmos. |
| `E_RANGE` | Range with a zero step. |
| `E_POINT`, `E_LIST`, `E_INDEX`, `E_MEMBER`, `E_FILTER` | Point/list/index/member/filter restrictions. |
| `E_PLOT` | Invalid plot form (graphing `!=`, invalid `for` placement, too many continuous intervals). |
| `E_TICK` | Invalid tick loop (no assignments, or a variable updated by more than one tick loop). |

## 14. Limitations and Desmos notes

Desmoscript intentionally targets **2D Desmos** and stays within what Desmos expressions can express:

- **No recursion.** Desmos functions cannot reference themselves. Use `sum`, `prod`, list comprehensions, or explicit formulas.
- **No strings, objects, nested lists, or functions as values.** Functions are named and called directly. Only 2D points are supported.
- **No user-defined local functions.** Blocks contain only `let` and a single `return`; reusable pieces should be top-level `fn`s.
- **Ticker loops need an initial value.** A variable must be defined with `let` before a `tick` loop can update it, and only one tick loop may update a given variable. Desmos has one ticker per graph, so multiple loops share one ticker and longer intervals are timed with generated timer variables.
- **No implicit multiplication.** Write `2 * x`, `a * b`, etc. `2x` is a syntax error.
- **`x` and `y` are reserved** for graph axes at top level. Inside functions and blocks, use them as parameter/local names if you like; inside plots they always refer to the graph axes. `t` is not reserved.
- **No forward references.** Define variables and functions before using them.
- **Top-level names are unique.** You cannot redefine `a` on a later line. Update it inside a `tick` loop instead.
- **List filters** cannot use `!=` or `not`; rewrite them with equivalent comparisons.
- **At most one continuous `for` interval per plot** (a range written without a step). Use stepped ranges or lists for discrete loops and grids.
- **`where` and `for` are mutually exclusive** on one plot, and there is at most one `where` clause.
- **`for` cannot follow an equation or inequality**; use `where` for domain restrictions, or plot a parametric expression.
- **Sums/products** are limited to `sum(list)` and the four-argument `sum`/`prod` forms; `prod(list)` is unavailable in Desmos.
- **Desmos-side quirks handled for you:** canonical `\left(...\right)` delimiters, `\operatorname{...}` for non-standard functions and loop keywords, no `\ne` or `\operatorname{not}` in conditions, single-letter function names with alphanumeric subscripts, and piecewise syntax for `if`.
- **Desmos version:** output is validated against the current Desmos Graphing Calculator via its expression API and real multi-line paste. Desmos may change its accepted syntax in the future; regenerate and re-validate if a future Desmos release rejects an expression.
