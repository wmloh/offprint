# Presentation pages

Add the deck to the site manifest like any other page. Set its mode in `script[type="application/json"][data-op-page]` before the entry. Choose `profile`, `features`, and `options` independently; `grid` is enabled automatically. [Page configuration](../setup/manifest.md)

```html
<!-- head -->
<script type="application/json" data-op-page>{"mode":"presentation","features":{"chart":true}}</script>
<!-- body -->
<main class="op-page">
  <section data-op-slide id="summary" data-op-slide-layout="title">
    <p class="op-eyebrow">Trial</p>
    <h1>Response peaks after four minutes</h1>
    <p data-op-slide-group="result"><a href="#measurement-notes">Read the measurement notes</a></p>
  </section>
  <section data-op-slide id="evidence" data-op-grid-preset="split"
           data-op-slide-steps="chart; notes, dim chart; zoom chart">
    <h2>The peak repeats in every run</h2>
    <figure data-op-slide-group="chart">…chart…</figure>
    <div data-op-slide-group="notes" data-op-slide-detail role="region" aria-label="Measurement notes">
      <h3 id="measurement-notes">Measurement notes</h3>
      <p>Measured from the start of each run.</p>
    </div>
  </section>
</main>
```

## Markup

- Direct `section[data-op-slide]` children of one `main.op-page` in `body`. Page-unique slide IDs and a semantic heading per slide. Visible deck content inside slides. Invalid decks use the reading layout and report `slide-markup`.
- Authored attributes: `data-op-slide`, `-layout`, `-steps`, `-transition` (slide section only); `-group`, `-reveal` (group elements); `-detail` (scroll regions). Any other `data-op-slide-*`, a slide-only attribute elsewhere, `-reveal` off a group, or an unknown `-layout` value → `slide-attribute`. `data-op-slide-build` was replaced by `-group`; `data-op-slide-layout="figure|columns"` by grid presets. Unknown `-transition`/`-reveal` values → `slide-motion`.

## Page view and stage

- Decks open in page view: reading chrome, outline, search, and each slide as a scaled 1920×1080 canvas in a wide column (up to 1440px) at its resting state (after its last step, without focus or zoom). **Present** starts at the first slide, **Present from here** at the chosen slide. **Page view** or Escape returns to the current slide. Back returns to the page entry after presenting from page view.
- `#slide-id` or `#descendant-id` scrolls page view. `deck.html?present#slide-id` opens the stage directly; `deck.html?present` opens slide 1. Use explicit IDs for durable links. Regenerate the search index after editing slides.
- Stage: one canvas centred and fitted up to 1×. Both views clip at the canvas edge. `--op-slide-padding` sets the inset (default `84px 112px`). Overflow → `slide-overflow` with the slide ID.
- Dense material: a labelled `data-op-slide-detail` region with `--op-slide-detail-max` (default `420px`) scrolls independently and takes keyboard focus.
- Scroll reveals and animated callouts follow the active slide or nearest detail region. Peek bubbles grow on scroll inside a detail region. Disclosures that carry group, cell, or reveal attributes keep native controls. Sidenotes open from their markers.

## Layouts

- Default: slide content flows from the top inside the inset; the first heading is 2em.
- `data-op-slide-layout="title"`: vertically centred opening or closing slide. Large `h1`/`h2` (16ch max), other direct children as a 48ch lead, `.op-eyebrow` as an accent label.
- Grids: `data-op-grid-preset="columns|thirds|split|metrics|figure"` or a `data-op-grid` area map on the section (eyebrow, heading, and lead become header rows) or on a nested element. Cells fill the canvas; charts without `height` fill their cell. Stat tiles (`.op-stat`) for headline numbers. [Grids and stat tiles](grid.md)
- Layout and grid slides: direct `.op-eyebrow` accent, chart text 18px, smaller figure captions. Print and Reader follow source (map) order.
- Custom fixed layouts: scope styles to `.op-presentation-stage` inside `@media screen`; keep the reading layout for no-script, print, and Reader.

## Groups and steps

- Groups: `data-op-slide-group="key"` on elements a step targets. Reuse a key on several elements; nesting allowed, hidden ancestors hide descendants. `data-op-cell` names share the slide-local namespace (cells are step targets, not groups). Keys: no whitespace, `,`, or `;`; not `all` or a verb (`slide-group`). Wrap a widget and its controls in one group. Hidden groups reserve space and leave the focus order.
- Steps: `data-op-slide-steps="intro; chart, dim intro; focus chart; zoom table; hide intro"`. `;` separates steps, `,` clauses. Clause `[verb] key…`; verbs `show` (default), `hide`, `dim`, `focus`, `zoom`; `all` = every key on the slide. No script → each group (not cell) shows in first-occurrence order. Errors → `slide-steps`; a step whose clauses all fail stays as a no-op.
- State from step 0: keys first named by `show` start hidden, all else visible. `show`/`hide`/`dim` persist (`show` clears dim). `focus`/`zoom` last one step, skip hidden groups, and do not combine (zoom wins).
- Dim: `--op-slide-dim-opacity` (0.35) + grayscale, still interactive. Focus: targets lift (`--op-slide-focus-scale` 1.04, shadow); siblings up to the slide dim except the headline and `.op-eyebrow`. Zoom: the targets' union scales (1–3×) to ≈80% of the canvas at its centre over `--op-slide-scrim` (92%) while the rest recedes to `--op-slide-zoom-backdrop-opacity` (0.12); nodes stay in place so widgets stay live; zoom block-level elements. Timing: `--op-slide-step-duration`, `--op-slide-zoom-duration`, `--op-slide-step-ease` on `.op-presentation-stage`.
- Patterns: replace a prompt with its answer in one area (`hide prompt, answer`, both items in one CSS grid area); walk through items (`a; b, dim a; c, dim b; show all`); compare in turn (`focus left; focus right`); spotlight evidence (`zoom chart`).
- Reveal motion: `data-op-slide-reveal` on a group's first element: `fade` (default), `rise`, `stagger` (items in source order on one Next), `none`. Slide transition: `data-op-slide-transition` on the destination slide: `fade` (default), `slide`, `none`.
- Page view: the step pill beside **Present from here** replays from step 0, Previous, Next; a last step with focus or zoom adds **Final state**. A link into a group hidden at rest replays the nearest step that shows it. Presenting or returning resets every slide to rest.

## Stage controls

- Previous and Next walk steps before crossing slides. Next enters a slide at step 0; Previous returns to the previous slide's last step. Links move to the nearest step that shows the target. History and Interactive replay store `{slide, step}`.
- Keys: Left/Right, Page Up/Page Down; focused widgets, detail regions, and open overlays keep their keys. [Shortcut remapping](../interact/shortcuts.md)
- The faint top-right pill shows the slide number; hover, tab, or tap widens it into the toolbar (click again to pin or close): Overview, Fullscreen, Cursor (`1`)/Laser (`3`), Rehearsal, Presenter, export, and enabled navigation, search, and theme.
- **Overview**: filter by title or number, Up/Down and Enter, current slide keeps its step, others open at step 0; Escape or **Close** returns focus. Interactive exports use the packaged slide list.
- Laser: press and drag to draw a fading trace. Enlarged figures use their own tools and restore the deck tool.
- Widgets and detail regions stay mounted across views, slides, and steps. Hiding a slide or group closes its viewport overlays and pauses playback and the quiz stopwatch.
- **Rehearsal** (source decks): lists slides with content beyond the canvas, controls clipped by the canvas or a container, and grid content outside its cell. The current slide uses its live step, others step 0. Follow a row to its slide; Escape or **Close rehearsal**; fullscreen closes it.

## Presenter

- **Presenter** (source decks opened from disk; omitted in exports) opens the `offprint-presenter` popup in the click, then lazy-loads `js/presenter.js`. Same-origin under `file://`; copies deck stylesheets, `<base>`, and html `lang`/`dir`/`data-op-theme`/`style`. Shows the current slide, the next step or next slide (inert scaled clones), position, an elapsed clock (Pause/Resume, Reset), and notes; follows every deck change. Popup Previous/Next and `presentation.prev`/`presentation.next` keys step the deck unless a deck overlay is open. Blocked popup → `presenter-window`. Reopening focuses the live window and keeps notes, file name, and clock after a deck reload.
- Notes: a local Markdown file chosen in the popup; never read by the deck, search, or exports. `## slide-id` starts a slide, `### n` (1-based step) or `### group-key` (step that first shows it) a step (labelled Shown/Now/Next/Later); `#` lines ignored. Paragraphs, lists, `**strong**`, `*em*`, `` `code` ``; text only. Unknown slide IDs and steps are listed. Re-choose the file after editing.
- Setup: extended displays; deck fullscreen on the audience display, presenter on the laptop. Keys go to the focused window; both step the deck.

## Compose and check

- One claim, question, or comparison per slide, in the headline. Keep controls and qualifiers inside the inset. Use labels with colour.
- Charts: label units, match scales for the same measure, keep the zero baseline for bars, state what was measured, supply an authored fallback table. [SVG charts](../data/charts.md)
- Replay each slide in page view and run Rehearsal at 1920×1080 and in a smaller window.
- Print (source and Reader): slides in source order with dividers, no forced page per slide; headings avoid a following break; a heading's first paragraph, blockquote, or list item, figures without a visible table, and captions stay whole; tables and detail regions break between rows (orphans/widows 3). All groups print, without dim, focus, or zoom.
- Reader exports flatten every slide with all groups shown and keep captured widget views. Interactive exports open in page view with **Present**, keep live widgets and steps, offer shell fullscreen, and fall back to the Reader handout. [Standalone export](../setup/export.md)
- Background: viewport slate gradient with a faint dot grid; slides use the theme surface with a top-left accent edge, lower-right accent glow, faint upper-right purple glow, and a dot-and-contour texture masked to the lower right, under content. Set on `.op-presentation-stage` or one slide: `--op-slide-accent` (colour, default `--op-blue`), `--op-slide-glow` (glow strength %, default 16%), `--op-slide-texture` (`background` layers, `none` to remove), `--op-slide-background` (replaces edge, glows, and surface; use `var(--op-bg)` or `light-dark()`). Screen presentation only.

```css
.op-presentation-stage { --op-slide-background: var(--op-bg); --op-slide-texture: none; }
section[data-op-slide]#summary { --op-slide-accent: var(--op-green); --op-slide-glow: 30%; }
```

Copyable templates: [`deck.html`](../../templates/deck.html) (annotated assertion–evidence deck: title, metrics, split, interval, walk-through, options, ask, and backup slides with builds) and [`deck-patterns.html`](../../templates/deck-patterns.html) (more slide types); copy and fix the head paths. [Page templates](../setup/templates.md) [Slide:ology docs demo](../../../docs/pages/hierarchy/slideology.html) (every grid preset, a custom map, five live charts, stat tiles, and each step verb) · [Offline search index](../tools/search-index.md)
