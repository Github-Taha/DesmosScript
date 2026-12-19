# Changelog

Desmoscript uses a language version (`vX.Y`). Every new language addition gets
a new version, and the previous compiler is saved in `versions/`.

## v1.12 — Click actions

- Added top-level `action name { ... }` blocks. An action updates top-level
  variables, supports local `let` temporaries and `log`, and compiles to native
  Desmos click update rules. Assignments in one action run in order.
- Added the `clickable` plot style and the `action` plot style. Use
  `plot ... with clickable = true, action = bump` to run an action when the plot
  is clicked. `action` alone defaults `clickable` to true, and `clickable`
  accepts a boolean expression that updates live.
- Added `result.actions` metadata and `style.action` / `style.actionLatex` on
  plots. The playground sends the rule to Desmos as the expression's native
  click action.
- Actions cannot update colors or grid settings directly or use `dt`; update a
  numeric variable and build the color or grid setting from it instead.
- Saved the v1.11 compiler snapshot in `versions/v1.11/`.

## v1.11 — Plot visibility and point dragging

- Added the `visible` plot style for lines and points. `visible = false` hides
  the plot, like Desmos's visibility button; `visible = true` is the default.
- Added the `draggable` plot style for points. `draggable = false` locks points
  in place with Desmos `dragMode = NONE`; `draggable = true` is the default.
- Made both styles accept boolean expressions, including variables changed by
  tick loops. The playground updates visibility and dragging live.
- Added `visibleDynamic` and `draggableDynamic` style details to compiled lines
  and CLI `--json` output when a style depends on changing variables.
- Saved the v1.10 compiler snapshot in `versions/v1.10/`.
- Playground editor: added a line-wrap toggle, made Tab insert real tab
  characters (Shift+Tab outdents), and added autocomplete for language words,
  built-ins, style names, and program variables/functions.

## v1.10 — Debug logging and reset fixes

- Added contextual `log value` and `log a, b, c` debug statements. They work
  at the top level and inside tick loops, and do not add Desmos expression rows.
- Added compile-time values for logged numbers, lists, points, matrices,
  vectors, colors, ranges, indexes, slices, `.x`/`.y`, and `length`.
- Added `result.logs` entries with `name`, `kind`, `latex`, `value`,
  `sourceLine`, optional `color`, and optional `loop`.
- Added a playground **Debug console** that shows logged values, live values
  from number variables and ticker loops, color swatches, and source-line links.
- Added CLI log output on stderr (`Log line N: name = value`) and `logs` in
  `--json` output.
- Fixed recompiling and pressing **Reset** so Desmos variables, slider values,
  ticker values, and grid helpers return to their original source values.
- Saved the v1.9 compiler snapshot in `versions/v1.9/`.

## v1.9 — Desmos color variables

- Made color definitions emit real Desmos color variable rows such as
  `c=\operatorname{rgb}\left(3,2,1\right)` instead of existing only while compiling.
- Emitted Desmos `hsv` and `rgb` color expressions for HSV colors, fixed blends,
  and dynamic colors, using the variables that change them.
- Top-level and tick-loop color edits now create new numbered Desmos color
  variables because Desmos variable names must be unique.
- Added each color's Desmos variable name (`desmos`) to `symbols` and `desmosNames`.
- Saved the v1.8 compiler snapshot in `versions/v1.8/`.

## v1.8 — Live canvas aspect

- Added `aspect = actual` (alias `aspect = auto`) to size the missing grid range
  from the actual live graph canvas aspect ratio instead of a fixed ratio.
- Made the missing range and `grid.aspect` update live when the graph pane resizes.
- Made `grid.aspect` read-only when `aspect = actual`; updating it in a tick loop
  reports `E_GRID`.
- Saved the v1.7 compiler snapshot in `versions/v1.7/`.
- Website: every compile and reload now resets graph variables to their original
  values from the source.

## v1.7 — Matrices and vectors

- Added matrix literals `[[1, 2], [3, 4]]` and column vectors `vector(1, 2, 3)`.
- Added 1-based indexing `A[row, col]` and `v[i]` and matrix/vector arithmetic
  (`+`, `-`, scalar and matrix multiplication, scalar division, integer powers).
- Added matrix built-ins `transpose`, `det`, `trace`, `rank`, `rref`, and `dot`.
- Allowed whole-value and element edits (`A[1, 2] = value`, `v[i] = value`) at
  the top level and inside tick loops, including expression indices.
- Added `E_MATRIX` errors for invalid shapes, dimensions, indexing, and edits.
- Saved the v1.6 compiler snapshot in `versions/v1.6/`.

## v1.6 — Grid control and live colors

- Added the `grid { ... }` top-level block for viewport bounds (`xMin`/`xMax`/`yMin`/`yMax`,
  aliases `left`/`right`/`bottom`/`top`, `startX`/`endX`/`startY`/`endY`, and `x = a..b`),
  `zoom`, `aspect`, `showGrid`, `xAxis`, `yAxis`, and `arrows`.
- Added grid setting reads such as `grid.left`, `grid.right`, `grid.aspect`, and
  `grid.zoom`, plus direct tick updates like `grid.zoom = grid.zoom + 0.05`.
- Added `E_GRID` errors for invalid grid blocks, bounds, values, and updates.
- Made colors dynamic: channels of `rgb`/`hsv` and blend amounts of `mix`/`lighten`/`darken`
  can use variables, including variables changed by tick loops; plots update their live color.
- Allowed color variables to be reassigned in tick loops and grid settings to be updated live.
- Saved the v1.5 compiler snapshot in `versions/v1.5/`.

## v1.5 — List length members

- Added `.length` and `.len` on lists, ranges, comprehensions, and list
  expressions, compiling to Desmos `\operatorname{length}(...)`.
- Added `E_MEMBER` errors when `.length` or `.len` is used on a number,
  point, or other value that is not a list.
- Saved the v1.4 compiler snapshot in `versions/v1.4/`.

## v1.4 — Stricter `.x`/`.y` checks

- Added `E_MEMBER` errors when `.x` or `.y` is used on a value that is not a
  point, such as a number variable or a list of numbers.
- Tracked point, list, and number shapes through variables, functions, locals,
  comprehensions, and lists of points.
- Saved the v1.3 compiler snapshot in `versions/v1.3/`.
- Added a **Load example** bar and pane minimize controls to the playground.

## v1.3 — Language versions

- Added leading version comments such as `# desmoscript v1.2`.
- Added `compile(source, { version })` and the CLI `--lang-version <v>` option.
- Saved complete compiler snapshots for v1.0, v1.1, and v1.2.
- Added a Version picker to the playground.
- Added `result.version` and `result.sourceVersion`.

## v1.2 — Colors and plot styles

- Added `rgb`/`color` and `hsv` color values plus `mix`, `lighten`, and `darken`.
- Added color channels `.r`, `.g`, `.b`, `.h`, `.s`, and `.v`.
- Added bare assignments to edit color variables.
- Added plot `with` styles: color, fill/outline opacity, width, point size,
  point opacity, and line style.
- Added the visible Ticker row with the combined ticker handler to the output.

## v1.1 — Ticker loops

- Added `tick` loops with `auto`, `every`, and `delay` options.
- Added ticker update rules, timer variables, and the combined handler.
- Added ticker controls to the live graph.

## v1.0 — Core language

- Initial language: variables, functions, block functions, `if`/`else`,
  lists, ranges, comprehensions, sums/products, plots, built-ins, and errors.
