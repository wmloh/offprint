# Grids and stat tiles

Enable `"grid": true` in site or page `features` for reading pages; presentation and infographic pages enable it automatically unless `features` names `grid`. Works on reading pages, slides, and infographic canvases (which follow the slide rules below). Without script, in print, and in Reader handouts, children stack in map reading order.

```html
<div data-op-grid="m1 m2 m3 / chart chart note" data-op-grid-rows="auto 1fr" data-op-grid-cols="1fr 1fr 1fr"
     data-op-grid-narrow="m1 m2 / m3 m3 / chart chart / note note">
  <div class="op-stat" data-op-cell="m1">…</div>
  …
  <figure data-op-cell="chart">…</figure>
  <p data-op-cell="note">…</p>
</div>
```

## Area map

- `data-op-grid`: rows split by `/`, cell names split by spaces, `.` = empty area. Equal-length rows; each name forms one filled rectangle. Names `^[A-Za-z_][\w-]*$`, not starting `op-`. Each direct child names its area with `data-op-cell`. Invalid map → `grid-map`, children stay stacked; an area without a cell → `grid-map`.
- `data-op-grid-rows` / `data-op-grid-cols`: one CSS track per map row or column (`auto`, `1fr`, `240px`, `minmax(…)`…). `Nfr` becomes `minmax(0, Nfr)` so content cannot widen or grow its track. Wrong count or invalid track → `grid-tracks`, default tracks apply.
- Defaults: columns `minmax(0, 1fr)` each; rows `auto` on pages, `minmax(0, 1fr)` on slides.
- Child errors → `grid-cell`: unnamed child (map grids), name not in the map, name used twice. Such children span a full row after the placed cells (`data-op-grid-loose`).
- Gap: `--op-grid-gap` (24px on pages, 48px on slides). Script, style, template, link, and meta children are ignored.
- Static: the map is read once at startup.

## Presets

- `data-op-grid-preset="name"` places direct children in source order, without `data-op-cell`. A host with both attributes uses the map (`grid-preset`). Unknown name → `grid-preset`; more children than areas → `grid-cell`.
- `columns` `a b` · `thirds` `a b c` · `split` `a a b` (wide then narrow) · `metrics` `a b c / d d d / e e f` (three tiles, a wide row, a wide cell beside a narrow one; slide rows `auto auto 1fr`) · `figure` `a` (one figure filling the slide).
- `data-op-grid-rows` and `data-op-grid-cols` override preset tracks.
- Preset letters are not slide step keys; name step targets with `data-op-slide-group`. [Presentation pages](presentation.md)

## Reading pages

- Below `--op-grid-collapse` host width (default 576px; px, rem, or em) the grid switches to `data-op-grid-narrow` (same map syntax). Without it, one area per row in wide map reading order. Narrow names without a cell become `.`; cells missing from the narrow map follow in wide order (`grid-narrow`). Host gains `data-op-grid-layout="wide|narrow"`.
- Reader exports, which run no grid script, use the narrow map below a 36rem viewport.

## Slides

- On `section[data-op-slide]` itself: leading `.op-eyebrow`, `h1`–`h6`, `hgroup`, or `header` children without `data-op-cell`, plus one `p` right after a heading, become full-width header rows above the map. Put the map on a nested element instead to keep content outside it (the slide becomes a flex column and the grid takes the remaining height).
- Slide grids fill the canvas below the header. Cells are flex columns; a direct `figure` or chart (or a chart inside a direct figure) takes the remaining cell height. A chart without a spec `height` fills it. Images and video in a cell figure scale to fit.
- `data-op-grid-narrow` on a slide grid → `grid-narrow` and is ignored: slides keep their fixed canvas.
- Slides with a grid: a direct `.op-eyebrow` of the slide uses the accent label, chart text is 18px, figure captions shrink, and the first heading of a direct `article` shrinks to a column label.
- `data-op-cell` names on slides double as step keys. Rehearsal reports content outside its cell.

## Stat tile

```html
<div class="op-stat">
  <p class="op-stat-label">Median</p>
  <p class="op-stat-value">36<span class="op-stat-unit">s</span></p>
  <p class="op-stat-delta" data-op-trend="down" data-op-tone="good">12 s quicker</p>
  <p class="op-stat-context">12 runs</p>
</div>
```

- `.op-stat-value` required; `.op-stat-label`, `.op-stat-unit` (inside the value), `.op-stat-delta`, `.op-stat-context` optional. Value scales with the tile width (`--op-stat-value-size`), tabular figures. Padding `--op-stat-padding`.
- Delta: `data-op-trend` `up|down|flat` adds an arrow; `data-op-tone` `good|bad|neutral` adds colour. Always state the change in words. Unknown values, missing value, or empty delta → `stat-markup`.
- Works anywhere; pairs with the `metrics` preset. Tiles avoid page breaks in print.

[Tokens](tokens.md) · [Source](../../js/grid.js)
