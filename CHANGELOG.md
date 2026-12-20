# Changelog

Desmoscript uses a language version (`vX.Y`). Every new language addition gets
a new version, and the previous compiler is saved in `versions/`.

## v1.18 — Nested shapes

- Added shape calls inside `shape` bodies, so one shape can draw other shapes
  with its own parameters. A shape body can mix `plot` statements and calls to
  shapes defined before the call, and a nested call's arguments can use the
  calling shape's parameters.
- Nested shape calls keep plot order, styles, `where`/`for` clauses, and live
  color links. The inner shape's body sees only its own parameters and top-level
  names, not the outer shape's parameters.
- Added `E_RECURSION` errors when shapes call themselves directly or through
  other shapes. A nested call with the wrong argument count reports `E_ARITY`,
  and an unknown shape or update block inside a shape reports `E_UPDATE`.
- Playground: added an **Auto compile** toggle in the editor footer. Turn it off
  to stop compiling while typing; **Reset & run** or **Ctrl/⌘ + Enter** compiles
  when you are ready, and the choice is saved in the browser.
- Saved the v1.17 compiler snapshot in `versions/v1.17/`.

## v1.17 — Shape blocks

- Added top-level `shape name(parameters) { ... }` blocks that group several
  `plot` statements into one reusable shape. Calling the shape as
  `name(arguments)` emits every plot in order at that point, so a complex shape
  can be drawn many times in different places without copying its plots.
- Shape parameters can be numbers, lists, points, or colors. They work in plot
  expressions, `where` and `for` clauses, plot styles, and colors; color
  parameters stay linked to ticker color updates. Plot opacity, width, and point
  size still require constant values at each call.
- Shapes take zero or more parameters. Shape names share the top-level
  namespace with variables, functions, actions, and update blocks. A wrong
  argument count reports `E_ARITY`, and an unknown shape call reports `E_UPDATE`.
- Added docstrings for `shape` blocks, with the signature and summary shown in
  playground autocomplete and the function doc popup.
- Saved the v1.16 compiler snapshot in `versions/v1.16/`.

## v1.16 — Shorthand updates and better editor

- Added `+=`, `-=`, `*=`, and `/=` shorthand updates. They work in tick loops,
  actions, update blocks, whole-value matrix/vector edits, and element edits
  such as `A[1, 2] += 1`. Each shorthand rewrites to `name = name op value` and
  uses the value at that point in the update order.
- Allowed plot `with`, `where`, and `for` clauses to start on a new line, and
  allowed style options to continue on a new line after a comma. Semicolons
  still end a statement explicitly.
- Allowed empty `tick`, `action`, `update`, and `grid` blocks. An empty block
  compiles to nothing and does not add a compile error or a Desmos row.
- Improved playground syntax highlighting: keywords, variables, style
  parameters (`fill`, `outline`, and so on), built-in functions, user functions,
  and constants each have their own color. Unknown variables get a red wavy
  underline.
- Added docstrings for every built-in function, special form, color helper, and
  constant. Built-in signatures and summaries appear in autocomplete and in the
  editor's function doc popup, and the full reference is in `docs/builtins.md`.
- Added custom function docstrings: put `#` or `//` comments directly above a
  `fn` definition. The signature and summary appear in autocomplete and the
  function doc popup. The same works for `action` and `update` blocks.
- Saved the v1.15 compiler snapshot in `versions/v1.15/`.

## v1.15 — Direct update calls

- Added top-level `name()` calls for update blocks. Calling a block directly runs
  its updates once, in order, and later statements use the updated values.
- A direct call emits one `let`-style row for each updated variable with a fresh
  Desmos name, like a top-level matrix or color edit. Statements before the call
  keep the old values.
- A top-level call cannot use `dt` or an `if condition then name()` guard. Guarded
  calls remain available inside tick loops and actions.
- Saved the v1.14 compiler snapshot in `versions/v1.14/`.

## v1.14 — Update blocks

- Added top-level `update name { ... }` blocks that group several variable
  updates. Each block updates existing top-level numbers, lists, matrices, and
  vectors in order, including element edits such as `A[1, 2] = value`.
- Added `name()` calls inside `tick` loops and `action` blocks. A call expands
  the block's assignments at that point, in order, and adds no Desmos rows of
  its own.
- Added guarded calls with `if condition then name()`. Each update applies only
  when the condition is true at that point; otherwise variables keep their
  current values. This compiles to native Desmos conditional update rules.
- Added `E_UPDATE` errors for empty or invalid update blocks and unknown block
  calls. Update blocks cannot call other update blocks and cannot update
  colors or grid settings directly.
- Added `update` to editor autocomplete and update block names as call
  suggestions.
- Saved the v1.13 compiler snapshot in `versions/v1.13/`.

## v1.13 — Program names

- Added a leading program name comment such as `# name: Heart Curve`.
  Supported forms include `// name: ...`, `# program: ...`, and
  `# desmoscript name: ...`; `=` can replace `:`, and matching quotes are
  removed. The comment does not add a Desmos expression row.
- Added `result.name` for the program name, or `null` when there is no name
  comment, and added `name` to CLI `--json` output.
- The playground **Export** button now saves named programs as `<name>.desmo`,
  replacing characters that are not allowed in file names with `-`. The browser
  tab title also shows the program name.
- Old compilers ignore the name comment, so named programs still parse with
  older saved compilers.
- Saved the v1.12 compiler snapshot in `versions/v1.12/`.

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
