# Extension API

Load an ordered classic author script after [the offline entry](../setup/setup.md). Use the public names below. Underscore-prefixed names are internal.

| API | Use |
| --- | --- |
| `OffPrint.setup(fn)` | Register a synchronous callback. Runs with `OffPrint` after the selected feature scripts and configured data wrappers load, before automatic enhancement. Returns `true`, or `false` with a `setup-registration` diagnostic for a non-function or after setup has closed. |
| `OffPrint.register(id, init)` | Register one initializer under a unique author-chosen ID, distinct from bundled feature IDs, during setup. `init(site, OffPrint)` runs once during enhancement, in registration order after bundled modules registered earlier; registering after enhancement started runs it at once. A repeated ID warns in the console and is ignored. A throwing initializer reports `feature-init` with its ID. Manifest `features` controls the bundled features. |
| `OffPrint.ready(fn)` | Run with `OffPrint` after startup or after a recoverable failure. Late registrations run in a microtask. Setup and ready callbacks run in registration order. Returns `true`, or `false` with a `ready-registration` diagnostic for a non-function. |
| `OffPrint.util` | `slug(text)` makes a heading-style ID. `uniqueSlug(base, usedSet)` reserves a unique ID in the set. `copyText(text)` returns a promise. `hint(el, text)` sets a hover/focus hint in the shared tooltip card (empty clears); use it instead of `title`. [Tooltips](../reading/tooltips.md) |
| `OffPrint.diagnostics.list()` | Read accumulated `{code, feature, target, message, correction}` entries. A throwing setup or ready callback reports `setup-failed` or `ready-failed` here and via `op:diagnostic`; later callbacks still run. |
| `OffPrint.sequence.get(idOrElement)` | Get the controller of a mounted sequence host by ID or element, or `null`. Control it by key or read its committed state. [Step contract](../interact/step-contract.md) |
| `OffPrint.shortcuts.register(spec)`, `keys(id)` | Register a scoped, remappable binding and read its effective keys. Registration returns an unregister function. [Shortcuts](../interact/shortcuts.md) |
| `OffPrint.selection.group(name)`, `define(name, options?)`, `seed(name, key)` | Define or seed linked selections during setup. Read, select, clear, or subscribe through the group controller. Needs `selection`. [Linked selection](../interact/linked-highlighting.md) |
| `OffPrint.data.define(name, input)`, `source(name)`, `defineTransform(name, fn)`, `names()` | Register data and synchronous transforms in setup. Read or replace a named source through its controller. The registry also exposes `parse`, `table`, and `valueOf`. Needs `data`. [Named sources](../data/data-blocks.md) |
| `OffPrint.quiz.defineType(name, def)`, `mount(target, input, options?)`, `get(target)`, `types()` | Register custom question types in setup, mount a quiz from data, or read a quiz controller in `ready`. Needs `quiz`. [Quizzes](../interact/quiz.md) |
| `OffPrint.chart.addon(id, parts)`, `addons()`, `layers()`, `scale(name)`, `legend(name)` | Register chart types, scales, legends, and layers before charts mount, and list or look them up. Needs `chart`. [Chart add-ons](chart-addons.md) |
| `OffPrint.figure.toPNG(el, options?)` | Draw a figure, or any element, to a PNG `Blob` at a scale and theme. Needs `zoom`. [Figure PNG](#figure-png) |
| `OffPrint.pipeline.glyph(name, spec)`, `glyphs(use?)` | Register pipeline operator, shape, or mark glyphs in setup, and list registered names. Needs `pipeline`. [Pipeline glyphs](#pipeline-glyphs) |

Given `<span data-page-title>Field notes</span>`, this author script fills the span during enhancement.

```js
OffPrint.setup((op) => {
  op.register('field-notes-title', () => {
    const title = document.querySelector('[data-page-title]');
    if (title) title.textContent = document.title;
  });
});
```

Keep readable HTML fallbacks. Use authored IDs and keys for integrations. Read mounted controllers in `ready`.

## Pipeline glyphs

Call in setup, before pipelines mount; mounted pipelines keep their glyphs. Returns `true`, or `false` with a console warning; nothing registers unless the whole spec is valid. Names match `^[a-z][a-z0-9-]*$`; built-in and taken names are rejected. `glyphs(use?)` lists names, filtered by `op`, `shape`, or `mark`.

```js
OffPrint.setup((op) => {
  op.pipeline.glyph('gate', {
    label: 'Gate', ratio: 1.5, port: 'box',
    draw(svg, box, kit) {
      kit.svg('rect', { class: 'op-pipe-glyph-fill', width: box.width, height: box.height, rx: 4 }, svg);
    }
  });
});
```

- `use`: `op` (default; `li.op-pipe-op data-op-op=name`), `shape` (`data-op-shape` on blocks), or `mark` (`data-op-mark` on blocks).
- `draw(svg, box, kit)` (required) fills an emptied, `aria-hidden` SVG with viewBox `0 0 width height`. `box` = `{width, height, down, count, depth, el}`: laid-out pixel size (marks: a fixed 16 × 16 box), `down` for `data-op-direction="down"`, `data-op-count` or `null`, `--op-pipe-depth` in px (shapes; capped at a third of the size), and the item. `kit.svg(tag, attrs, parent)` creates SVG elements. Style through the [glyph classes](../diagram/pipelines.md#operators-shapes-and-marks) so tokens and both themes apply; no literal colours. Runs on mount (marks) or when the laid-out size changes. A throw reports `component-input` once per item.
- `port`: `circle` (op default; ellipse edge toward the line), `box` (rectangle edge), `center`, `side` (shape default; side midpoint), or `fn(box, toward, side)` returning a box-local `[x, y]` (`toward` = outward unit vector of the line, `side` = its block side). An invalid return warns and uses the centre.
- `ratio` (op): width as a multiple of `--op-pipe-op-size`, a number or `fn(count)`. `label`: accessible name for operators and marks (default: the name, capitalized, dashes as spaces).
- Shapes needing extra padding take it from an author stylesheet (`.op-pipeline-ready .op-pipe-block[data-op-shape="name"]`). No-script text for an operator is `aria-label`, else the raw name.

## Figure PNG

`OffPrint.figure.toPNG(el, {scale, theme, background, images})` returns a promise for an `image/png` `Blob`; the caller saves it. The zoom view's [Save PNG](../interact/figure-zoom.md#save-png) uses it.

```js
const blob = await OffPrint.figure.toPNG('fig-arch', { scale: 3, theme: 'light' });
```

- `el`: a connected element or its ID. A clone renders off screen beside it (inert, `aria-hidden`), so page and block styles still match; it is removed before drawing. Width: the element's layout width; height: the clone's full height (scroll limits lifted).
- `scale`: 0–8, default 2. `theme`: `current` (default), `light`, or `dark` (pins `data-op-theme` on the clone). `background`: a CSS colour, `transparent`, or omitted for the element's own background, else `--op-bg`.
- Styles: every computed property is written inline where it differs from the tag's default (read in a closed shadow root) or the parent; box, position, and font size and weight always. Custom properties, transitions, animations, cursors, and scroll settings are dropped, so tokens and `light-dark()` arrive resolved. `::before`/`::after` with content become rules. Scripts, frames, embeds, and `display: none` HTML subtrees are dropped. Form values and canvas pixels carry over. Fragment references (`url(#arrow)`) stay.
- Fonts: `@font-face` rules for used families from readable style sheets, with sources fetched to data URLs; unreadable sources are dropped. KaTeX faces missing after that come from the bundled `js/export-library.js` (loaded on demand). Other web fonts on `file://` pages fall back to local fonts.
- Images (`img`, SVG `image`, CSS `url()`): data URLs as is, then `images(url)` (a function returning a data URL string, `Blob`, `File`, or `null`), then a fetch (not `file:`), then the loaded image through a canvas.
- Drawn as SVG `foreignObject` onto a canvas at `scale` × CSS pixels (max 16384 px a side).
- Rejections carry `code`: `target`, `options`, `size` (empty or too large), `images` (with `urls`), `render`, `blocked`. `blocked` also reports the `figure-png` diagnostic.

## Events

Use `addEventListener` and read `event.detail`. Listen during setup to observe initial state where the feature emits it. Host events bubble. Page-wide events are dispatched on `document`.

| Event | Target and detail |
| --- | --- |
| `op:diagnostic` | Document. One diagnostics entry. |
| `op:step` | Sequence host. `{key, index, origin}`. |
| `op:selection:change` | Document. `{group, current, previous, origin}`. |
| `op:data:change` | Document. `{source, current, previous, origin}` with `{revision, type}` states. |

See the feature references for additional events, including [quizzes](../interact/quiz.md#api-and-events) (`op:quiz:answer`, `op:quiz:finish`), [charts](../data/charts.md), [parameters](../interact/parameters.md#events-and-javascript), and [figure zoom](../interact/figure-zoom.md).
