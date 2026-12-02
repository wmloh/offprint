# Infographic pages

One fixed 1920×1080 poster per page: headline metrics, very short text, and live charts visible at a glance, for a product pitch or a research poster. Set the mode in `script[type="application/json"][data-op-page]` before the entry; `grid` is enabled automatically unless `features` names it. Register the page in the site manifest like any other. [Page configuration](../setup/manifest.md)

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

## Canvas

- Opens straight into the canvas (no page view): centred and scaled to fit the viewport up to 1×, over the slate stage background. Reading controls, the sidebar, and section lines are hidden; the outline is empty.
- Inset `--op-infographic-padding` (default `56px 72px`), base text `--op-infographic-font-size` (default `22px`). First `h1`/`h2` of the canvas 2.4em; direct `.op-eyebrow` accent label; chart text 16px; small figure captions.
- Background: theme surface with a top accent edge and a faint lower-right glow. Set on `.op-infographic-stage` or the canvas: `--op-infographic-accent` (default `--op-blue`) or `--op-infographic-background` (replaces it). Screen only.
- Layout: a `data-op-grid` map or `data-op-grid-preset` on the canvas or a nested element. Canvas grids behave as slide grids: leading eyebrow, headings, and lead become header rows, rows default to `minmax(0, 1fr)`, cells fill their area, charts without `height` fill their cell, `data-op-grid-narrow` → `grid-narrow`. Gap 32px. [Grids and stat tiles](grid.md)
- Widgets stay live. Tooltips, popovers, figure zoom, reveals, and charts map pointers through the canvas scale.
- Without script, in print, and in Reader the canvas reads as an ordinary section with its grid stacked in map order.

## Toolbar

- The faint top-right pill widens into the toolbar on hover, focus, or tap (click to pin or close): **Navigation** (site drawer, when the manifest has pages), **Search**, theme, **Fullscreen** (omitted in exports), **Cursor** (`1`), **Laser** (`3`). No Overview, page view, presenter, rehearsal, or export.
- Laser: press and drag to draw a fading trace; enlarged figures use their own tools. Remap `infographic.cursor` and `infographic.laser`. [Shortcuts](../interact/shortcuts.md)

## Compose

- One main claim in the headline; three to five stat tiles; one or two charts with units and a fallback table; a one-line method or source note.
- Custom fixed styles: scope to `.op-infographic-stage` inside `@media screen`; keep the reading layout for no-script, print, and Reader.

[Presentation pages](presentation.md) · [Source](../../js/infographic.js) · [Shared stage](../../js/stage.js)
