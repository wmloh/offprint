# Grids, content cards, stat tiles, banners, and billboards

`grid` is detected from `[data-op-grid]`, `[data-op-grid-preset]`, `.op-tiles`, `.op-stat`, `.op-content-card`, `.op-banner`, or `.op-billboard`; presentation and infographic pages enable it unless `features` names `grid`. Works on reading pages, slides, and infographic canvases (which follow the slide rules below). Without script, in print, and in Reader handouts, children stack in map reading order.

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
- Poster presets, tuned for 16:9 slides and canvases, also fine on reading pages. Children fill areas in the listed fill order, which is also print, no-script, and narrow order:

| Preset | Map | Fill order (children 1…n) | Default tracks |
| --- | --- | --- | --- |
| `billboard` | `b a c` | main finding `a` (centre), left `b`, right `c` | cols `1fr 2fr 1fr` |
| `imrad` | `a b c d` | intro, methods, results (wide), discussion | cols `1fr 1fr 1.5fr 1fr` |
| `pitch` | `a a b / c c c / d e e` | hero claim `a`, metric strip `c`, how it works `d`, proof `e`, call to action `b` | slide rows `auto auto 1fr` |
| `bento` | `a a b c / a a d d / e f d d` | big `a`, `b`, `c`, big `d`, `e`, `f` | equal |

- `data-op-grid-rows` and `data-op-grid-cols` override preset tracks. Put several tiles in one area (the `pitch` metric strip) with a nested `thirds` or map grid.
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

## Content card

```html
<article class="op-content-card" data-op-cell="methods">
  <h3>Methods</h3>
  <p>Three timed runs per setting.</p>
</article>
```

- `.op-content-card` groups ordinary content with a neutral surface and border. Base CSS only; works outside grids and with scripts off. Interactive [card selectors](../interact/card-panels.md) use `.op-card-panel`.
- Use `data-op-cell` in an area map; omit it outside a grid or in a preset. On 1080p slides and canvases, keep the contents within the cell's space. Use `data-op-portal` with a nested canvas to make a portal card; its generated Open link takes space below the summary. [Infographic pages](infographic.md)
- Accent: `data-op-color` or `data-op-role` on the card adds a leading edge in the accent (`--op-card-accent-width`, 4px) over the accent tint mixed into the surface (`--op-card-accent-tint`, 70%), printed as shown. Text stays body colour; a direct `.op-eyebrow` takes the accent. Loud: at most one per slide or section, for the recommendation, decision, or answer.
- Tokens: `--op-card-surface` and `--op-card-border` follow the theme; `--op-card-radius` and `--op-card-padding` control shape and spacing. Cards avoid breaks when they fit on a printed page, including Reader handouts.

## Stack

```html
<div class="op-stack" data-op-cell="notes">
  <div class="op-content-card" data-op-slide-group="prompt"><p class="op-claim">Noise, or a change?</p></div>
  <div class="op-content-card" data-op-color="blue" data-op-slide-group="answer"><p>A change.</p></div>
</div>
```

- `.op-stack` puts its children in one grid area so slide groups that replace each other (`hide prompt, answer`) keep the layout still. The area fits the tallest child; hidden groups keep their space. Works as a grid cell or anywhere in a slide. Styles in `presentation.css`.
- Stacks only on the live stage (page view and presenting). Without the script, in print, and in Reader handouts, children follow in source order, so write each to read well before the next.
- Give every child its own group and hide one as the next shows. Two children visible at one step → `slide-stack`.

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

### Tile sizing

```html
<div class="op-tiles" data-op-tile-size="small">
  <div class="op-stat"><p class="op-stat-label">Runs</p><p class="op-stat-value">12</p></div>
  <div class="op-stat"><p class="op-stat-label">Median</p><p class="op-stat-value">36<span class="op-stat-unit">s</span></p></div>
</div>
```

- `.op-tiles`: CSS-only tile row for `.op-stat` or `.op-content-card` children; no script, works in print and Reader. Tiles are `--op-tile-min` wide; each row holds as many as fit, wrapping when the row runs out; one full-width column below the minimum. Unused tracks collapse and the tiles are centred by default, so 2 short tiles sit as 2 small slots in the middle, not across the whole row; wrapped rows share columns, so a short last row starts under the first column. Tiles in a row share its height.
- `data-op-tile-size`: `small` (8rem; value + 1–3-word label), default (12rem, with 24px top and bottom stat padding (`--op-tile-pad-block`) for a slightly taller tile; + delta or one context line), `large` (15rem; sparkline, pair, or progress bar). Override with `--op-tile-min`; gap `--op-tile-gap`.
- `data-op-tiles="start"`: left-align the row instead of centring (tiles under a left-aligned heading in a designed cell). Any `justify-content` value also works through `--op-tiles-justify`.
- `data-op-tiles="fill"`: tracks stretch so the tiles share the full row (KPI strip under a banner, slide footer). Use only when equal full-width spacing is the point.
- Size the tile by its content, never by the column. Short text → small tiles in one row. Do not put short tiles in `columns`/`thirds` presets or `data-op-grid` maps on reading pages; those stretch each tile to a full track. Use a preset or map only when tiles sit beside a chart or note in a designed layout.
- Keep related tiles in one `.op-tiles` row (one row of 3–6 beats two rows of 2). Do not split tiles across rows to fill width; do not pad with filler tiles.
- One tile alone: inline `.op-stat` in a `.op-tiles` row, or state the number in the lead sentence instead.
- Text budget: label ≤ 4 words, value ≤ 6 characters plus unit, delta ≤ 6 words, context ≤ 1 short line. More text → `.op-content-card` (in `.op-tiles` with `large`, or a grid cell) or prose.
- Slides and canvases: `.op-tiles` inside a grid cell for a metric strip; the `metrics` preset when three tiles share a designed layout.

### Stat visuals (no chart feature needed)

```html
<p class="op-stat-value" data-op-count>1,240<span class="op-stat-unit">k</span></p>
<div class="op-stat-spark" data-op-values="12 15 14 19 23">Weekly sign-ups, 12 to 23</div>
<div class="op-stat-pair" data-op-max="60">
  <p data-op-value="48"><span>Before</span> <span>48 s</span></p>
  <p data-op-value="36"><span>After</span> <span>36 s</span></p>
</div>
<p class="op-stat-progress" data-op-value="72" data-op-target="100"><span>Enrolled</span> <span>72 / 100</span></p>
```

- `.op-stat-spark[data-op-values]`: ≥2 numbers split by spaces or commas → stretched inline SVG line, faint area, end dot; min–max scaled (flat values centre). Authored text becomes the `role="img"` label (default "Trend of N values from a to b") and is the no-script fallback. Height `--op-stat-spark-height` (2.4em), colour `--op-stat-spark-color` (infographic accent, else blue).
- `.op-stat-pair`: exactly two children with `data-op-value` ≥ 0 (before, after) → bars on one zero-based scale, the larger value or `data-op-max` (share a scale across tiles; must be ≥ both). Before bar muted, after bar accent. Children are flex rows (two spans sit at either end), bar on its own line.
- `.op-stat-progress[data-op-value][data-op-target]`: value ≥ 0, target > 0 → bar filled to `min(1, value/target)` on a faint track, `role="meter"` with `aria-valuetext` from its text; met targets get `data-op-stat-met` (green).
- Bars: `--op-stat-share` written by script, `--op-stat-bar-size` (0.55em), `--op-stat-bar-color`, `--op-stat-track`; print colours kept. Without script only the text shows.
- `data-op-count` on `.op-stat-value`: the first number in its text (unit excluded) counts up from 0 over 1s, keeping decimals, comma grouping, and sign; the authored text is the end state.
- Motion: count-ups and sparkline draws (left-to-right clip, 0.9s) replay each time their slide (stage view) or infographic canvas is shown, including page open; elsewhere they play once on first scroll into view. Hidden canvases keep final values. Reader capture, print (`beforeprint` finishes), and no-script show final values. Ignores reduced motion.
- `stat-markup`: sparkline with <2 numbers or non-numbers; pair without two valid values; `data-op-max` below a value (falls back to the larger value); progress without valid value and target; `data-op-count` without a number.

## Title banner and billboard

```html
<header class="op-banner">
  <h1>Response peaks after four minutes</h1>
  <p class="op-banner-authors">A. Author<sup>1</sup>, B. Author<sup>2</sup></p>
  <p class="op-banner-affiliations"><sup>1</sup>Lab one · <sup>2</sup>Lab two</p>
  <p class="op-banner-venue">Conference 2026 · Poster 12</p>
  <div class="op-banner-logos"><img src="logo.svg" alt="Lab one"></div>
</header>
<div class="op-billboard">
  <p class="op-billboard-claim">Readers finish <strong>twice as fast</strong> with stat tiles.</p>
  <p class="op-billboard-note">12 timed runs · median shown</p>
</div>
```

- `.op-banner`: title, authors, and affiliations in the left column; `.op-banner-venue` (eyebrow style) and `.op-banner-logos` (logo height `--op-banner-logo-size` 2.6em, spanning two rows) right-aligned. All parts optional; keep that source order. As the leading child of a slide or canvas grid, a `header` banner becomes a full-width header row; its heading is 2.4em on canvases. Stacks to one column below 36rem.
- `.op-billboard`: one plain-language finding in `.op-billboard-claim` (scales with width, `--op-billboard-size`), `strong`/`mark` in `--op-billboard-accent` (infographic accent), optional `.op-billboard-note`. Tinted panel (`--op-billboard-background`, `--op-billboard-padding`), content centred vertically. Pairs with the `billboard` preset's centre area. Avoids page breaks in print.
- Pure CSS; no diagnostics.

[Tokens](tokens.md) · [Source](../../js/grid.js)
