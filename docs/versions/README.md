# Desmoscript version documentation

Every Desmoscript language version has its own saved compiler and its own
reference. Use the matching reference when you choose an older version in the
playground, with `--lang-version`, or with a `# desmoscript vX.Y` comment.

| Version | Reference | What it supports | Saved compiler |
| --- | --- | --- | --- |
| v1.0 | [v1.0](v1.0.md) | Core language: variables, functions, lists, sums, plots, built-ins | `versions/v1.0/` |
| v1.1 | [v1.1](v1.1.md) | v1.0 plus `tick` loops and ticker metadata | `versions/v1.1/` |
| v1.2 | [v1.2](v1.2.md) | v1.1 plus colors, HSV, plot styles, and the visible Ticker row | `versions/v1.2/` |
| v1.3 | [v1.3](v1.3.md) | v1.2 plus version comments, version selection, and saved old compilers | `versions/v1.3/` |
| v1.4 | [v1.4](v1.4.md) | v1.3 plus strict `.x`/`.y` errors on non-points | `versions/v1.4/` |
| v1.5 | [v1.5](v1.5.md) | v1.4 plus list length members `.length` and `.len` | `versions/v1.5/` |
| v1.6 | [v1.6](v1.6.md) | v1.5 plus grid control, live grid updates, and dynamic colors | `versions/v1.6/` |
| v1.7 | [v1.7](v1.7.md) | v1.6 plus matrices and vectors: literals, indexing, editing, arithmetic, and matrix built-ins | `versions/v1.7/` |
| v1.8 | [v1.8](v1.8.md) | v1.7 plus live canvas aspect (`aspect = actual`) and live `grid.aspect` reads; colors still do not create Desmos rows | `versions/v1.8/` |
| v1.9 | [v1.9](v1.9.md) | v1.8 plus real Desmos color variables for color definitions, dynamic colors, blends, and edits | `versions/v1.9/` |
| v1.10 | [v1.10](v1.10.md) | v1.9 plus `log` statements, the playground debug console, live logged values, and full variable reset on recompile or reset | `versions/v1.10/` |
| v1.11 | [v1.11](v1.11.md) | v1.10 plus `visible` and `draggable` plot styles, including live visibility and dragging controlled by variables | `versions/v1.11/` |
| v1.12 | [v1.12](v1.12.md) | v1.11 plus named `action` blocks and `clickable`/`action` plot styles for click updates | `versions/v1.12/` |
| v1.13 | [v1.13](v1.13.md) | v1.12 plus program name comments (`# name: My Program`), `result.name`, and named `.desmo` exports | `versions/v1.13/` |
| v1.14 | [v1.14](v1.14.md) | v1.13 plus multi-variable `update` blocks, `name()` calls in tick loops and actions, and guarded calls with `if condition then name()` | `versions/v1.14/` |
| v1.15 | [v1.15](v1.15.md) | v1.14 plus direct top-level `name()` update calls that run a block once | `versions/v1.15/` |
| v1.16 | [v1.16](v1.16.md) | v1.15 plus shorthand updates, multiline plot clauses, empty blocks, richer editor highlighting, and function docstrings | `versions/v1.16/` |
| v1.17 | [v1.17](v1.17.md) | v1.16 plus `shape` blocks for reusable groups of plots with parameters and shape docstrings | `versions/v1.17/` |
| v1.18 | [v1.18](v1.18.md) | v1.17 plus nested `shape` calls inside shape bodies, shape cycle errors, and saved v1.17 compiler | `src/` (current) |

The current full reference is [the language reference](../language.md), which matches
[v1.18](v1.18.md). The shared compiler history is in
[the changelog](../../CHANGELOG.md), the built-in summaries are in [the built-in reference](../builtins.md), and the saved compiler folders are
described in [the saved compiler guide](../../versions/README.md).

## Using an old version

Put a version comment at the top of the program:

```desmos
# desmoscript v1.2
let ocean = rgb(45, 112, 179)
plot y = sin(x) with color = ocean
```

Or choose the version by hand:

- **Playground:** use the **Version** menu in the editor header.
- **CLI:** `node src/cli.js program.desmo --lang-version 1.2`
- **Library:** `compile(source, { version: '1.2' })`

An explicit version option overrides a version comment. Without either, the
current version (v1.18) is used. An unknown version reports `E_VERSION`.

## Feature matrix

| Feature | v1.0 | v1.1 | v1.2 | v1.3 | v1.4 | v1.5 | v1.6 | v1.7 | v1.8 | v1.9 | v1.10 | v1.11 | v1.12 | v1.13 | v1.14 | v1.15 | v1.16 | v1.17 | v1.18 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `shape` blocks for reusable plot groups | — | — | — | — | — | — | — | — | — | — | — | — | — | — | — | — | — | yes | yes |
| Nested `shape` calls inside shapes | — | — | — | — | — | — | — | — | — | — | — | — | — | — | — | — | — | — | yes |
| Shorthand `+=`, `-=`, `*=`, `/=` updates | — | — | — | — | — | — | — | — | — | — | — | — | — | — | — | — | yes | yes | yes |
| Multiline plot clauses and empty blocks | — | — | — | — | — | — | — | — | — | — | — | — | — | — | — | — | yes | yes | yes |
| Direct top-level `name()` update calls | — | — | — | — | — | — | — | — | — | — | — | — | — | — | — | yes | yes | yes | yes |
| Multi-variable `update` blocks and `name()` calls | — | — | — | — | — | — | — | — | — | — | — | — | — | — | yes | yes | yes | yes | yes |
| `let`, `fn`, blocks, `if`, lists, ranges, comprehensions | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes |
| `sum` and `prod` | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes |
| `plot`, `where`, `for` | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes |
| Built-ins and constants | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes |
| `tick` loops, `dt`, `auto`, `every`, `delay` | — | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes |
| `rgb`, `color`, `hsv`, color channels | — | — | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes |
| Plot `with` styles | — | — | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes |
| Visible Ticker output row | — | — | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes |
| Version comments and version selection | — | — | — | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes |
| `.x`/`.y` rejected on numbers and other non-points | — | — | — | — | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes |
| `.length`/`.len` on lists | — | — | — | — | — | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes |
| `grid { ... }`, grid settings, and `grid.aspect` | — | — | — | — | — | — | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes |
| Dynamic colors and tick loop color/grid updates | — | — | — | — | — | — | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes |
| Matrices, vectors, indexing, editing, and matrix built-ins | — | — | — | — | — | — | — | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes |
| Live canvas aspect (`aspect = actual`) and live `grid.aspect` | — | — | — | — | — | — | — | — | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes |
| Real Desmos color variables and expressions | — | — | — | — | — | — | — | — | — | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes |
| `log` statements, debug console, and live log values | — | — | — | — | — | — | — | — | — | — | yes | yes | yes | yes | yes | yes | yes | yes | yes |
| Plot `visible` and point `draggable` styles, with live updates | — | — | — | — | — | — | — | — | — | — | — | yes | yes | yes | yes | yes | yes | yes | yes |
| Click `action` blocks and `clickable`/`action` plot styles | — | — | — | — | — | — | — | — | — | — | — | — | yes | yes | yes | yes | yes | yes | yes |
| Program name comments (`# name: ...`) and named exports | — | — | — | — | — | — | — | — | — | — | — | — | — | yes | yes | yes | yes | yes | yes |

## Adding a new version

When you add a language feature, bump the version, save the previous compiler,
and add a new reference file in this folder. Keep old references unchanged so
they always match the saved compilers. Run `npm run docs:build` to rebuild the
HTML version of every reference, including this index.
