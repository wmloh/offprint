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
- Overflow → `infographic-overflow` console diagnostic, once per element, measured after `load`, web fonts, and two frames (every canvas, hidden ones included; skipped in exports): a top-level tile, or a direct canvas child outside the tiles, whose laid-out content reaches past the padded content area or past its own tile. Contents of clipping or scrolling boxes (SVG included) are not counted. The message gives the tile's size and the overrun in canvas pixels; content past the canvas is still clipped. No diagnostics panel, rehearsal, word, or minimum-size checks. [Size budget](#size-budget-1080p)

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
- Enter: the tile's outline (its border and corner radius, under a lift shadow) expands to the full view and uncovers the full-size, strongly blurred child. The tile's summary (a static copy with computed styles inlined, without background or border) glides to the centre and scales at its own aspect ratio while fading, and the parent pushes in on the tile, blurring and fading. Once the outline lands the child sharpens (800 ms in all; spring easing via `linear()` with a cubic-bezier fallback). The copy and outline are transient `.op-infographic-ghost` and `.op-infographic-frame` layers in the stage. Leave: the same timeline played in reverse. Multi-level jumps zoom through the portal on the path. A jump between branches zooms out to the nearest shared ancestor, then in (two timelines; the destination waits hidden as `data-op-canvas-waiting`).
- A vertical breadcrumb rail on the left follows the subsection rail style with downward chevrons. Hover or focus anywhere in the rail to reveal every canvas name on the path. Ancestors link to their canvases and the current level is highlighted. **Escape** goes up one level while the canvas has no active overlay or editing control. Focus returns to the portal cue.
- URL fragment per canvas; entering or leaving pushes history, so Back and Forward move between canvases. A fragment naming an element inside a child canvas (heading links, search results, the nav outline) opens that canvas; on load it opens without motion.
- Canvas titles (trail, cue labels, `aria-label`): `aria-label`/`aria-labelledby`, else the canvas's first heading, else its ID.
- Hidden canvases stay mounted and laid out but invisible and `inert`; leaving one pauses its animations, chart playback, and media and closes its enlarged figure and open popovers. Tooltips, popovers, reveals, and charts follow the shown canvas; deferred chart entrances play when their canvas opens.
- Diagnostics (`infographic-markup`, page still opens): portal without a child canvas; portal with several (first used); child canvas missing, duplicating, or with whitespace in its ID, not a `section`, or `hidden`/`inert`; a portal on a canvas; a portal inside another portal's summary; a nested canvas without its own portal. A broken portal stays an ordinary tile with its canvas inline.
- API: `OffPrint._infographic.current`, `.canvases` (depth-first), `.parentOf(canvas)`, `.tiles(canvas)`, `.go(href)`, `.up()`.

## Glow and tour

```html
<section data-op-canvas id="study" data-op-grid="claim methods results"
         data-op-tour="claim; methods, results; setup; protocol; results:setup; claim">
```

- Tiles: the top-level grid cells of each canvas (`data-op-grid-cell` or `data-op-cell` whose nearest canvas is that one and that sit in no other cell of it) get `data-op-tile`. A tile glows only on hover and when a tour step names it (`data-op-tile-glow`), never from focus, so a portal refocused after leaving its canvas is not left lit: an accent-to-purple gradient travelling around a ring just outside the tile over a faint outer halo; a glowing portal also fills its **Open** cue, which carries `data-op-no-preview` so focus or hover never opens a preview card of the child. Ignores reduced motion. Variables: `--op-tile-glow-offset` (12px), `-radius` (18px), `-width` (2px), `-duration` (3.2s), `-second` (`--op-purple`); accent from `--op-infographic-accent`. Uses `::before`/`::after` on tiles and sets them `position: relative`.
- Tour: `data-op-tour` on the root canvas only, one per page. `;` separates steps, `,` clauses. Clauses: `[glow] tile…` (default verb; cell names), `enter child-id` (a direct child canvas of the current one), `leave` (up one level). Steps run in order from the root; within a step, `enter`/`leave` move first, in order, then keys resolve in order: `canvas-id:key` in the named canvas; a bare key in the canvas reached so far if it has the key, else in the one canvas defining it. A key on another canvas moves the step there (any depth or branch), so most tours need no `enter`/`leave`. One step glows one canvas's tiles. A step without glow clauses shows its canvas with nothing glowing. No show, hide, dim, focus, or zoom: the poster stays fully visible.
- Diagnostics (`infographic-tour`; the clause is dropped, the step kept): `data-op-tour` off the root; empty step (except a trailing `;`); empty clause; a slide verb; `enter` without exactly one ID or naming a canvas that is not a direct child; `leave` with an argument or at the root; a glow clause without names; a bare key no canvas defines; a bare key missing from the current canvas and defined by several (lists them; qualify as `canvas-id:key`); `canvas-id:key` with an unknown canvas or a tile that canvas lacks; a key on a different canvas from the step's earlier tiles; a tour with no steps (no Tour button).
- The **Tour** button (`aria-pressed`) starts at step 1 from the root or ends a running tour. A frosted pill centred at the bottom shows Previous, `Step n of N`, Next, and Exit. Focus moves to Next. **Right** and **Left** step (`infographic.next` and `.previous`) when a widget or overlay has no focus. **Escape** or Exit ends the tour at the current level and clears its glow. The next Escape goes up a level. Entering a portal, the trail, Back to an entry without the step, links, and search end the tour.
- History state `{offprintInfographic: {canvas, tour}}` (`tour` is the step or `null`): a step that changes canvas pushes its fragment; other steps and Exit update the current entry; Back/Forward and reload resume a saved step whose canvas matches. Interactive replay stores the same `{canvas, tour}`.
- API: `OffPrint._infographic.tour.step` (0 when off), `.length`, `.go(n)`, `.exit()`.

## Canvas

- Opens directly into a canvas centred and scaled to fit the viewport up to 1×. The canvas and surrounding viewport use the regular page background.
- Inset `--op-infographic-padding` (default `56px 72px`), base text `--op-infographic-font-size` (default `22px`). First `h1`/`h2` of the canvas 2.4em; direct `.op-eyebrow` accent label; chart text 16px; small figure captions.
- Set `--op-infographic-background` on the stage or canvas for a custom canvas background on screen. `--op-infographic-accent` defaults to `--op-blue` and colours tile glows, portal cues, and poster blocks that use the accent.
- Layout: a `data-op-grid` map or `data-op-grid-preset` on the canvas or a nested element. Canvas grids behave as slide grids: leading eyebrow, headings, and lead become header rows, rows default to `minmax(0, 1fr)`, cells fill their area, charts without `height` fill their cell, `data-op-grid-narrow` → `grid-narrow`. Gap 32px. Poster presets `billboard`, `imrad`, `pitch`, `bento`; a leading `header.op-banner` takes the header row (heading 2.4em). [Grids and stat tiles](grid.md)
- Count-ups and sparkline draws in stat tiles replay on page open and each time their canvas is shown; other canvases keep final values.
- Widgets stay live. Tooltips, popovers, figure zoom, reveals, and charts map pointers through the canvas scale.
- Without script the canvas reads as an ordinary section with its grid stacked in map order and child canvases inline in their portal tiles. In print and Reader exports, child canvases follow their parent depth-first, separated by a rule, with final stat values; cues, glow, the trail, and the tour pill are screen only. Interactive exports keep the stage; canvas and tour step route through the export shell. [Export](../setup/export.md)
- Shared order: `OffPrint._infographicCanvases(doc, main)` → `[{canvas, parent, portal, depth}]` depth-first; `OffPrint._canvasTitle(canvas)` → `aria-labelledby`, `aria-label`, first heading, or ID.

## Size budget (1080p)

Canvases are designed for a 1920×1080 screen and scale down to fit. Plan content in canvas pixels against these defaults (22px text, line height 1.6, inset 56px 72px, gap 32px):

| Region | Size |
| --- | --- |
| Content area | 1776×968 |
| Header rows (eyebrow, one-line 2.4em heading, one-line lead) | ≈ 180 tall with the gap, leaving ≈ 790 for the grid |
| Equal columns: 2 · 3 · 4 | 872 · 571 · 420 wide |
| `billboard` (1fr 2fr 1fr) | 428 · 856 · 428 |
| `imrad` (1fr 1fr 1.5fr 1fr) | 373 · 373 · 560 · 373 |
| `pitch` | `a`, `e` 1174; `b`, `d` 571; `c` 1776; rows `auto auto 1fr`, so the last row gets what the first two leave |
| `bento` (4 × 3, no header) | 420 per column, 301 per row |

- Text: one body line ≈ 35px tall; a 571px column holds ≈ 50 characters a line; the content height holds ≈ 27 body lines in total. Headline 2.4em ≈ 58px a line.
- Blocks: stat tile ≈ 150 (value `--op-stat-value-size: 2.4em`) to 200 (default value up to 3.5em, with a 2.4em sparkline); billboard ≈ 260 with a two-line claim, ≈ 390 with three (`--op-billboard-size`); a card with a heading and two lines ≈ 150, plus ≈ 40 for a portal's **Open** cue at the bottom. Readable charts need ≈ 280 or more.
- Sum each column's blocks and gaps against the 968 content height (or ≈ 790 under header rows); when it does not fit, shorten the claim, shrink stat values, or move detail into a child canvas.

## Toolbar

- The reading controls sit top-left with navigation, search, theme, and export according to the page features. The sidebar defaults to auto-hide, opens at the left edge, and shows the canvas outline. Arrow Down on the Navigation button peeks at the sidebar with a keyboard. Compact and touch layouts open a drawer from the same button.
- The matching pill at top-right keeps **Tour** (when authored), **Fullscreen**, **Cursor** (`1`), and **Laser** (`3`) visible. The Interactive export shell supplies fullscreen with its page controls.
- Press and drag with the laser to draw a fading trace. Enlarged figures use their own tools. Remap `infographic.cursor`, `infographic.laser`, `infographic.next`, and `infographic.previous`. [Shortcuts](../interact/shortcuts.md)

## Compose

- One main claim in the headline or a `.op-billboard`; three to five stat tiles; one or two charts with units and a fallback table; a one-line method or source note.
- Archetypes: research poster → `header.op-banner` + `billboard` (finding centre, methods and results columns) or `imrad`; product one-pager → `pitch`; dashboard → `bento`. Tile cell names (preset letters included) are tour keys.
- Templates: [`infographic.html`](../../templates/infographic.html) (annotated billboard-centred poster with method and evidence portals and a tour) and [`infographic-patterns.html`](../../templates/infographic-patterns.html) (IMRaD, pitch, bento, KPI strip, process, compare canvases). [Page templates](../setup/templates.md)
- Tour: one glow per idea, in reading order; name a child canvas's tile only when its detail is the next point. Write tile keys, not `enter`/`leave`; qualify only keys that several canvases share (preset letters repeat across preset canvases).
- Custom fixed styles: scope to `.op-infographic-stage` inside `@media screen`; keep the reading layout for no-script, print, and Reader.

[Presentation pages](presentation.md) · [Source](../../js/infographic.js) · [Shared stage](../../js/stage.js)
