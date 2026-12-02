# Infographic pages

One fixed 1920×1080 poster per page: headline metrics, very short text, and live charts visible at a glance, for a product pitch or a research poster; depth lives in child canvases entered through portal tiles. Set the mode in `script[type="application/json"][data-op-page]` before the entry; `grid` is enabled automatically unless `features` names it. Register the page in the site manifest like any other. [Page configuration](../setup/manifest.md)

```html
<!-- head -->
<script type="application/json" data-op-page>{"mode":"infographic","features":{"chart":true}}</script>
<!-- body -->
<main class="op-page">
  <section data-op-canvas id="poster" data-op-grid="peak runs drop / chart chart note"
           data-op-grid-rows="auto 1fr">
    <p class="op-eyebrow">Trial</p>
    <h1>Response peaks after four minutes</h1>
    <p>Three runs share one peak.</p>
    <div class="op-stat" data-op-cell="peak">…</div>
    <div class="op-stat" data-op-cell="runs">…</div>
    <div class="op-stat" data-op-cell="drop">…</div>
    <figure data-op-cell="chart">…chart and fallback table…</figure>
    <p data-op-cell="note">Measured once a minute.</p>
  </section>
</main>
```

## Markup

- One `main.op-page` directly in `body` whose only content is one `section[data-op-canvas]` (the root canvas) with a page-unique ID without whitespace. Script, style, template, and noscript children are allowed beside it.
- Broken markup → `infographic-markup` console diagnostic (also in `OffPrint.diagnostics.list()` and `op:diagnostic`) and the page keeps its reading layout: missing, duplicate, or non-section root canvas; missing or duplicate ID; `hidden` or `inert` root; other content in `main`. `data-op-slide` inside an infographic is reported but does not stop the canvas.
- No diagnostics panel, rehearsal, overflow, word, or size checks: content past the canvas is clipped silently. Keep text short and check the canvas at 1920×1080 and in a smaller window.

## Portals and nesting

```html
<article data-op-cell="methods" data-op-portal>
  <h2>Methods</h2><p>Three timed runs.</p>          <!-- summary shown on the parent -->
  <section data-op-canvas id="methods" data-op-grid="setup protocol">
    <h2>How we measured</h2>…                       <!-- child canvas; may hold its own portals -->
  </section>
</article>
```

- Portal tile: any element with `data-op-portal` in a canvas (usually a grid cell) holding an authored summary (stat, mini chart, one-line claim) plus exactly one child `section[data-op-canvas]` with a page-unique ID. Any depth. Child canvases take the same markup, layout, and variables as the root.
- On screen, child canvases move beside the root in depth-first order and fill the stage when shown; the tile gets an **Open** cue (link to `#child-id`, label `Open <child title>`) at its lower right and enters on any click outside its own widgets.
- Enter: the child grows from the tile's rectangle while the parent zooms in on the tile and fades (480 ms). Leave: the reverse. Multi-level jumps zoom through the portal on the path; jumps between unrelated canvases switch without motion.
- Breadcrumb trail, always visible top-left: an up button (below the root), then ancestor links, then the current canvas. Up one level: **Escape** (not while typing, in an open menu, or with an overlay open) or the up button; focus returns to the portal's cue.
- URL fragment per canvas; entering or leaving pushes history, so Back and Forward move between canvases. A fragment naming an element inside a child canvas (heading links, search results, the nav outline) opens that canvas; on load it opens without motion.
- Canvas titles (trail, cue labels, `aria-label`): `aria-label`/`aria-labelledby`, else the canvas's first heading, else its ID.
- Hidden canvases stay mounted and laid out but invisible and `inert`; leaving one pauses its animations, chart playback, and media and closes its enlarged figure and open popovers. Tooltips, popovers, reveals, and charts follow the shown canvas; deferred chart entrances play when their canvas opens.
- Diagnostics (`infographic-markup`, page still opens): portal without a child canvas; portal with several (first used); child canvas missing, duplicating, or with whitespace in its ID, not a `section`, or `hidden`/`inert`; a portal on a canvas; a portal inside another portal's summary; a nested canvas without its own portal. A broken portal stays an ordinary tile with its canvas inline.
- API: `OffPrint._infographic.current`, `.canvases` (depth-first), `.parentOf(canvas)`, `.tiles(canvas)`, `.go(href)`, `.up()`.

## Glow and tour

```html
<section data-op-canvas id="study" data-op-grid="claim methods results"
         data-op-tour="claim; methods, results; enter methods, setup; leave, results">
```

- Tiles: the top-level grid cells of each canvas (`data-op-grid-cell` or `data-op-cell` whose nearest canvas is that one and that sit in no other cell of it) get `data-op-tile`. A tile glows on hover, on keyboard focus inside it (`:focus-visible`), and when a tour step names it (`data-op-tile-glow`): an accent-to-purple gradient travelling around a ring just outside the tile over a faint outer halo; a glowing portal also fills its **Open** cue. Ignores reduced motion. Variables: `--op-tile-glow-offset` (12px), `-radius` (18px), `-width` (2px), `-duration` (3.2s), `-second` (`--op-purple`); accent from `--op-infographic-accent`. Uses `::before`/`::after` on tiles and sets them `position: relative`.
- Tour: `data-op-tour` on the root canvas only, one per page. `;` separates steps, `,` clauses. Clauses: `[glow] tile…` (default verb; cell names), `enter child-id` (a direct child canvas of the current one), `leave` (up one level). Steps run in order from the root; within a step, `enter`/`leave` move in order and tile names resolve in the canvas the step ends on. A step without glow clauses shows its canvas with nothing glowing. No show, hide, dim, focus, or zoom: the poster stays fully visible.
- Diagnostics (`infographic-tour`; the clause is dropped, the step kept): `data-op-tour` off the root; empty step (except a trailing `;`); empty clause; a slide verb; `enter` without exactly one ID or naming a canvas that is not a direct child; `leave` with an argument or at the root; a glow clause without names; an unknown tile in the step's canvas; a tour with no steps (no Tour button).
- **Tour** toolbar button (first after Navigation; `aria-pressed`) starts at step 1 from the root, or ends a running tour. A frosted pill centred at the bottom shows Previous, `Step n of N`, Next, and Exit; focus moves to Next. **Right**/**Left** step (`infographic.next`/`.previous`; not while a widget or overlay has focus); **Escape** or Exit ends the tour at the current level with nothing glowing, and the next Escape goes up a level. Entering a portal, the trail, Back to an entry without the step, links, and search end the tour.
- History state `{offprintInfographic: {canvas, tour}}` (`tour` is the step or `null`): a step that changes canvas pushes its fragment; other steps and Exit update the current entry; Back/Forward and reload resume a saved step whose canvas matches. Interactive replay stores the same `{canvas, tour}`.
- API: `OffPrint._infographic.tour.step` (0 when off), `.length`, `.go(n)`, `.exit()`.

## Canvas

- Opens straight into the canvas (no page view): centred and scaled to fit the viewport up to 1×, over the slate stage background. Reading controls, the sidebar, and section lines are hidden; the outline is empty.
- Inset `--op-infographic-padding` (default `56px 72px`), base text `--op-infographic-font-size` (default `22px`). First `h1`/`h2` of the canvas 2.4em; direct `.op-eyebrow` accent label; chart text 16px; small figure captions.
- Background: theme surface with a top accent edge and a faint lower-right glow. Set on `.op-infographic-stage` or the canvas: `--op-infographic-accent` (default `--op-blue`) or `--op-infographic-background` (replaces it). Screen only.
- Layout: a `data-op-grid` map or `data-op-grid-preset` on the canvas or a nested element. Canvas grids behave as slide grids: leading eyebrow, headings, and lead become header rows, rows default to `minmax(0, 1fr)`, cells fill their area, charts without `height` fill their cell, `data-op-grid-narrow` → `grid-narrow`. Gap 32px. Poster presets `billboard`, `imrad`, `pitch`, `bento`; a leading `header.op-banner` takes the header row (heading 2.4em). [Grids and stat tiles](grid.md)
- Count-ups and sparkline draws in stat tiles replay on page open and each time their canvas is shown; other canvases keep final values.
- Widgets stay live. Tooltips, popovers, figure zoom, reveals, and charts map pointers through the canvas scale.
- Without script the canvas reads as an ordinary section with its grid stacked in map order and child canvases inline in their portal tiles. In print and Reader exports, child canvases follow their parent depth-first, separated by a rule, with final stat values; cues, glow, the trail, and the tour pill are screen only. Interactive exports keep the stage; canvas and tour step route through the export shell. [Export](../setup/export.md)
- Shared order: `OffPrint._infographicCanvases(doc, main)` → `[{canvas, parent, portal, depth}]` depth-first; `OffPrint._canvasTitle(canvas)` → `aria-labelledby`, `aria-label`, first heading, or ID.

## Toolbar

- The faint top-right pill widens into the toolbar on hover, focus, or tap (click to pin or close): **Navigation** (site drawer, when the manifest has pages), **Tour** (when the page has one), **Search**, theme, **Fullscreen** (the export shell owns it in exports), **Export**, **Cursor** (`1`), **Laser** (`3`). No Overview, page view, presenter, or rehearsal.
- Laser: press and drag to draw a fading trace; enlarged figures use their own tools. Remap `infographic.cursor`, `infographic.laser`, `infographic.next`, and `infographic.previous`. [Shortcuts](../interact/shortcuts.md)

## Compose

- One main claim in the headline or a `.op-billboard`; three to five stat tiles; one or two charts with units and a fallback table; a one-line method or source note.
- Archetypes: research poster → `header.op-banner` + `billboard` (finding centre, methods and results columns) or `imrad`; product one-pager → `pitch`; dashboard → `bento`. Tile cell names (preset letters included) are tour keys.
- Tour: one glow per idea, in reading order; enter a child only when its detail is the next point, and `leave` before returning to root tiles.
- Custom fixed styles: scope to `.op-infographic-stage` inside `@media screen`; keep the reading layout for no-script, print, and Reader.

[Presentation pages](presentation.md) · [Source](../../js/infographic.js) · [Shared stage](../../js/stage.js)
