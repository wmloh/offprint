# Presentation pages

Add the deck to the site manifest like any other page. Set its mode in `script[type="application/json"][data-op-page]` before the entry. Choose `profile`, `features`, and `options` independently. [Page configuration](../setup/manifest.md)

```html
<!-- head -->
<script type="application/json" data-op-page>{"mode":"presentation"}</script>
<!-- body -->
<main class="op-page">
  <section data-op-slide id="summary">
    <h1>Response peaks after four minutes</h1>
    <p><a href="#measurement-notes">Read the measurement notes</a></p>
  </section>
  <section data-op-slide id="measurements">
    <h2>Measurements</h2>
    <div data-op-slide-detail aria-label="Measurement notes" role="region"
         style="--op-slide-detail-max: 320px">
      <h3 id="measurement-notes">Measurement notes</h3>
      <p>Measured from the start of each run.</p>
    </div>
  </section>
</main>
```

- Use direct `section[data-op-slide]` children of a single `main.op-page` in `body`. Give each slide a page-unique ID and a semantic heading. Put visible deck content inside the slides. Invalid decks use the ordinary reading layout and report diagnostics.
- Use `#slide-id` or `#descendant-id` in local links and `deck.html#descendant-id` from other pages. Use explicit IDs for durable links. An empty fragment opens the first slide. Generate the search index after editing slides. Add authored slide links when navigation is disabled.
- Compose in 1920×1080 layout units. The runtime centers the canvas, scales it uniformly up to 1×, and clips primary content at the canvas edge. Set `--op-slide-padding` to change the default `84px 112px` inset. Overflow reports the slide ID through `OffPrint.diagnostics.list()`.
- Place dense material inside a labeled `data-op-slide-detail` region with `--op-slide-detail-max` to set its maximum block size (default `420px`). The region scrolls independently and receives keyboard focus.
- Use the deck toolbar for fullscreen, export, and enabled navigation, search, and theme controls. Without JavaScript and in print, the slide sections read in source order.
