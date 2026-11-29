# Presentation pages

Add the deck to the site manifest like any other page. Set its mode in `script[type="application/json"][data-op-page]` before the entry. Choose `profile`, `features`, and `options` independently. [Page configuration](../setup/manifest.md)

```html
<!-- head -->
<script type="application/json" data-op-page>{"mode":"presentation"}</script>
<!-- body -->
<main class="op-page">
  <section data-op-slide id="summary">
    <h1>Response peaks after four minutes</h1>
    <p data-op-slide-build="result"><a href="#measurement-notes">Read the measurement notes</a></p>
  </section>
  <section data-op-slide id="measurements" data-op-slide-transition="slide">
    <h2>Measurements</h2>
    <div data-op-slide-build="notes" data-op-slide-reveal="fade"
         data-op-slide-detail aria-label="Measurement notes" role="region"
         style="--op-slide-detail-max: 320px">
      <h3 id="measurement-notes">Measurement notes</h3>
      <p>Measured from the start of each run.</p>
    </div>
  </section>
</main>
```

- Use direct `section[data-op-slide]` children of a single `main.op-page` in `body`. Give each slide a page-unique ID and a semantic heading. Put visible deck content inside the slides. Invalid decks use the ordinary reading layout and report diagnostics.
- Decks open in page view, with a wider reading column, slide outline, and search. Each slide shows its resting state (after its last step, without focus or zoom). **Present** starts from the first slide. **Present from here** starts from the chosen slide. **Page view** or Escape returns to the current slide. Back returns to the page entry after presenting from page view.
- Use `#slide-id` or `#descendant-id` for scroll targets. Use `deck.html?present#slide-id` to open the stage directly, or `deck.html?present` to open its first slide. Use explicit IDs for durable links. Generate the search index after editing slides. Add authored slide links when navigation is disabled.
- Compose in 1920×1080 layout units. Page view scales each canvas to the reading column. The stage centers one canvas and fits it to the viewport up to 1×. Both views clip at the canvas edge. Set `--op-slide-padding` to change the default `84px 112px` inset. Overflow reports the slide ID through `OffPrint.diagnostics.list()`.
- Place dense material inside a labeled `data-op-slide-detail` region with `--op-slide-detail-max` to set its maximum block size (default `420px`). The region scrolls independently and receives keyboard focus.
- Scroll reveals and animated callouts use the active slide or their nearest slide detail region. Peek bubbles grow on scroll inside a slide detail region. Other slide disclosures, including details that carry build or reveal attributes, use native disclosure controls. Sidenotes open from their markers on the slide.
- Groups: `data-op-slide-group="key"` on elements a step targets. Reuse a key for several elements; nesting is allowed and hidden ancestors hide descendants. `data-op-cell="name"` grid cells share the slide-local namespace. Keys: no whitespace, `,`, or `;`; not `all` or a verb. `data-op-slide-build="key"` still acts as a group. Wrap a widget and its authored controls in one group. Hidden groups reserve space and stay outside the focus order.
- Steps: `data-op-slide-steps="intro; chart, dim intro; focus chart; zoom table; hide intro"` on the slide. `;` separates steps, `,` clauses. Clause `[verb] key…`; verbs `show` (default), `hide`, `dim`, `focus`, `zoom`; `all` = every key on the slide. No script → each group (not cell) shows in first-occurrence order.
- State is computed from step 0: keys first named by `show` start hidden, everything else starts visible. `show`/`hide`/`dim` persist (`show` clears dim). `focus`/`zoom` last one step, skip hidden groups, and do not combine (zoom wins). Diagnostics `slide-group`, `slide-steps`.
- Dim: fade to `--op-slide-dim-opacity` (0.35) + grayscale, still interactive. Focus: targets lift (`--op-slide-focus-scale` 1.04, shadow); their siblings up to the slide dim except the headline and `.op-eyebrow`. Zoom: the targets' union scales (1–3×) to ≈80% of the canvas at its centre over `--op-slide-scrim`, ancestors unclip, nodes stay in place so widgets stay live; zoom block-level elements. Timing: `--op-slide-step-duration`, `--op-slide-zoom-duration`, `--op-slide-step-ease` on `.op-presentation-stage`.
- Page view: the shared step pill beside **Present from here** offers Replay from the first step, Previous, and Next; a last step with focus or zoom adds a **Final state** position. A link into a group hidden at rest replays the nearest step that shows it. Presenting or returning resets every slide to rest.
- Set `data-op-slide-transition` on the destination slide to `fade` (default), `slide`, or `none`. Set `data-op-slide-reveal` on the first element of a group to `rise` (default), `fade`, `stagger`, or `none`. Stagger enters items in source order on one Next action.
- Previous and Next step through steps before crossing slides. Next starts the following slide at step 0. Previous returns to the preceding slide at its last step. Overview opens a different slide at step 0. Stage links move to the nearest step that shows the target. History and Interactive replay store `{slide, step}` step indexes.
- Open **Overview** in the deck toolbar to filter by slide title or number. Use Up and Down to move between results and Enter to select. The current slide shows its step progress and keeps that step when selected. A different slide opens at step 0. Escape or **Close** returns focus to **Overview**. Interactive exports use the same dialog with the packaged slide list.
- Use Left/Right or Page Up/Page Down on the deck. Focused widgets, detail regions, and open overlays retain their own keys. [Shortcut remapping](../interact/shortcuts.md)
- Choose Laser (`3`) to point at the slide. Press and drag to draw a trace that fades on release. Choose Cursor (`1`) to interact with slide controls. An enlarged figure uses its own tools and returns to the deck’s selected tool on close.
- The same widgets and detail regions stay mounted across page view, stage view, and slide and step changes. Hiding a slide or group closes its viewport overlays and pauses playback and the quiz stopwatch. The stopwatch resumes when an open, unanswered question is visible again.
- The faint pill at the top right shows the slide number. Hover over it, tab to it, or tap it to widen it into the toolbar; click or tap it again to keep the toolbar open or close it. The toolbar offers fullscreen, export, and enabled navigation, search, and theme controls. Without JavaScript and in print, all groups and slides read in source order.
- Open **Rehearsal** from the source deck toolbar. Follow a result link to its slide. The list checks the active step on the current slide and step 0 on other slides. Advance through steps to check later states. The dashed outline follows the slide padding. Red outlines mark content beyond the canvas and controls clipped by the canvas or a local container. Scrollable detail content counts as reachable within its scroll range. Press Escape or choose **Close rehearsal** to return to the deck. Fullscreen closes rehearsal.

- **Presenter** (source decks opened from disk only; omitted in Interactive and Reader exports): opens `about:blank` popup `offprint-presenter` synchronously in the click, then lazy-loads `js/presenter.js`, which builds the popup DOM from the deck window (same origin under `file://`). Copies deck stylesheets, `<base>`, and html `lang`/`dir`/`data-op-theme`/`style`. Shows current slide, next step or next slide's step 0 (inert scaled clones, chart entrances shown), position, an elapsed clock (Pause/Resume, Reset), and notes. Updates on every slide/step change (keys, clicker, links, Overview, history). Popup Previous/Next buttons and keys bound to `presentation.prev`/`presentation.next` (remapping applies) step the deck unless a deck overlay is open. Blocked popup → `presenter-window` diagnostic. Reopening focuses the live window; after a deck reload it rebuilds and keeps notes, file name, and clock from the popup.
- Notes: a local Markdown file chosen in the popup; never read by the deck source, search index, or exports. `## slide-id` starts slide notes, `### n` (1-based step) or `### group-key` (the step that first shows it) the notes for that step (labelled Shown/Now/Next/Later), `#` lines are ignored. Paragraphs, `-`/`1.` lists, `**strong**`, `*em*`, `` `code` ``; text only, no HTML. Unknown slide IDs and steps are listed. Re-choose the file after editing.
- Setup: extended (not mirrored) displays; deck window fullscreen on the audience display, presenter window on the laptop. Fullscreen belongs to the deck window only. Keys go to the focused window; both step the deck.

## Compose and check a deck

- Give each slide a claim or question. Keep controls and qualifiers inside the safe inset. Scope custom fixed layout styles to `.op-presentation-stage` inside `@media screen`. Use reading layout for no-script, print, and Reader.
- Set `data-op-slide-layout` on `section[data-op-slide]` for fixed canvases in page and stage view. Print and Reader follow source order. Builds, details, and widgets work inside each layout. Direct `.op-eyebrow` children take a compact accent label. Figure captions shrink and chart text scales to 18px.
  - `title`: vertically centered opening or closing slide. Large `h1`/`h2` (16ch max), other direct children as a 48ch lead.
  - `figure`: full-width direct `figure` fills the height left after the headline and lead; later children (takeaway, build) stay below. Set the chart `height` to fit.
  - `columns`: direct `figure` and `article` children pair into two equal columns in source order; every other direct child spans both. Article first headings shrink to a column label.
- Copyable example: [Starter deck](../../../docs/pages/recipes/starter-deck.html) (all three layouts, builds, live line chart, fallback table). Copy it and fix the head paths.

```html
<section id="options" data-op-slide data-op-slide-layout="columns">
  <h2>Compare two options</h2>
  <article><h3>Option A</h3><p>…</p></article>
  <article data-op-slide-build="b"><h3>Option B</h3><p>…</p></article>
</section>
```
- For chart comparisons, label units, match scales for the same measure, and keep the baseline visible. State what was measured and what the evidence supports. Provide an authored table for exact values without scripting. Check titles, chart controls, and each build at 1920×1080 and in a smaller window. [SVG charts](../data/charts.md)
- Print (source deck and Reader handout): slides flow in source order with dividers, no forced page per slide. Headings and `.op-eyebrow` avoid a following break; a heading's first paragraph, blockquote, or list item stays whole; figures stay whole unless they contain a visible table, and their captions stay with the content. Visible tables, detail regions, and long text break between rows and lines (orphans/widows 3). All groups print without dim, focus, or zoom.
- Reader exports flatten every slide in source order with all groups shown and no step dimming, focus, or zoom, keeping captured widget views and supported Reader stepping. Interactive exports open in page view with **Present**, retain live widgets and steps, and offer shell fullscreen on the stage. Interactive uses the Reader handout as its startup fallback. [Standalone export](../setup/export.md)
- The viewport uses a theme-aware slate gradient. Slides use the theme surface with a soft lower-right tint. Set `--op-slide-background` to a CSS `background` value on `main.op-page` for the whole deck or on `section[data-op-slide]` to override an individual slide. Use `var(--op-bg)` for a plain theme surface or `light-dark()` for custom theme colours. Each slide carries its own background during transitions. The overrides apply in screen presentation mode.

```css
.op-page { --op-slide-background: var(--op-bg); }
section[data-op-slide]#summary {
  --op-slide-background: radial-gradient(ellipse at bottom right,
    light-dark(#ccdef0, #2a4059), transparent 60%) var(--op-bg);
}
```

[Slide:ology docs demo](../../../docs/pages/hierarchy/slideology.html) · [Offline search index](../tools/search-index.md)
