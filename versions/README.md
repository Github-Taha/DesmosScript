# Saved compiler versions

Each folder here is a complete, self-contained snapshot of an old compiler:

| Folder | Version | Reference | What it supports |
| --- | --- | --- | --- |
| `v1.0/` | v1.0 | [v1.0 reference](../docs/versions/v1.0.md) | Core language only |
| `v1.1/` | v1.1 | [v1.1 reference](../docs/versions/v1.1.md) | Adds ticker loops |
| `v1.2/` | v1.2 | [v1.2 reference](../docs/versions/v1.2.md) | Adds colors, HSV, plot styles, and the visible ticker row |
| `v1.3/` | v1.3 | [v1.3 reference](../docs/versions/v1.3.md) | Adds version comments and version selection; still allows `.x`/`.y` on non-points |
| `v1.4/` | v1.4 | [v1.4 reference](../docs/versions/v1.4.md) | Adds strict `.x`/`.y` errors; rejects `.length`/`.len` on lists |
| `v1.5/` | v1.5 | [v1.5 reference](../docs/versions/v1.5.md) | Adds list length members; rejects `grid` blocks and dynamic tick loop colors/grid updates |
| `v1.6/` | v1.6 | [v1.6 reference](../docs/versions/v1.6.md) | Adds grid control, live grid updates, and dynamic colors; rejects matrix/vector syntax |
| `v1.7/` | v1.7 | [v1.7 reference](../docs/versions/v1.7.md) | Adds matrices and vectors: literals, indexing, editing, arithmetic, and matrix built-ins; rejects `aspect = actual` |
| `v1.8/` | v1.8 | [v1.8 reference](../docs/versions/v1.8.md) | Adds live canvas aspect (`aspect = actual`); color definitions still do not create Desmos rows |
| `v1.9/` | v1.9 | [v1.9 reference](../docs/versions/v1.9.md) | Adds real Desmos color variables for color definitions, dynamic colors, blends, and edits; rejects `log` statements |
| `v1.10/` | v1.10 | [v1.10 reference](../docs/versions/v1.10.md) | Adds `log` statements, debug console values, and full variable reset; rejects `visible` and `draggable` plot styles |
| `v1.11/` | v1.11 | [v1.11 reference](../docs/versions/v1.11.md) | Adds `visible` and `draggable` styles and live visibility/dragging; rejects `action` blocks and `clickable`/`action` plot styles |

The current version (v1.12) reference is [v1.12 reference](../docs/versions/v1.12.md).

The current compiler (v1.12) lives in `../src/`. Do not edit the saved snapshots;
they must keep compiling old programs the same way forever.

## Loading an old program

Put a version comment at the top of the program:

```desmos
# desmoscript v1.2
let ocean = rgb(45, 112, 179)
plot y = sin(x) with color = ocean
```

The compiler reads the comment and uses the matching saved compiler. v1.12
adds named `action` blocks and `clickable`/`action` plot styles for click
updates; v1.11 and older reject those features. v1.11
adds plot `visible` and point `draggable` styles, including live visibility and
dragging from variables; v1.10 and older reject those styles. v1.10 adds `log`
statements, the playground debug console, live logged values, and full variable
reset on recompile or reset; v1.9 and older reject `log` statements. v1.9 makes
color definitions real Desmos color variables; v1.8 and older keep colors
compile-time only and do not emit color rows. v1.8 adds `aspect = actual` so grid
bounds can follow the live graph canvas aspect; v1.7 and older reject
`aspect = actual`. v1.7 adds matrices and vectors with
indexing, editing, arithmetic, and matrix built-ins; v1.6 and older reject
matrix/vector syntax. v1.6 adds `grid { ... }`
and dynamic colors that can change from tick loops; v1.5 and older reject grid
blocks and dynamic tick loop color/grid updates. v1.5
adds `.length` and `.len` on lists; v1.4 and older reject those members. v1.4
reports `E_MEMBER` when `.x` or `.y` is used on a value that is not a point;
v1.3 and older still compile such programs. You can also pick a version with:

- CLI: `node src/cli.js old.desmo --lang-version 1.2`
- API: `compile(source, { version: '1.2' })`
- Playground: the **Version** menu in the editor header.

Without a comment or option, the current version is used. Comments are ignored
by every old compiler, so an old program with a version comment still parses.

## Adding a new version

1. Change the feature code in `src/`.
2. Bump `CURRENT_VERSION` and add an entry to `VERSIONS` in `src/versioning.js`.
3. Copy the previous `src/` files into `versions/v<previous>/` and add them to
   `LEGACY_COMPILERS` in `src/versioning.js`.
4. Update `package.json`, `CHANGELOG.md`, the README, and the language docs.
5. Add a standalone reference in `docs/versions/v<new>.md` and link it from
   `docs/versions/README.md`, the README, and the web docs.
6. Add a test in `test/versions.test.mjs` that loads a program with the old
   version comment and checks the new version reference.
