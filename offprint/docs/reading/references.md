# Numbering and cross-references

`references` loads with the reading profile, from `[data-op-number]` or a detection-only `[data-op-references]` marker, or with `options.references.equations: "all"`; under profile `none`, plain `href="#id"` links alone do not load it. Numbering runs on page content at initialization. Figure, table, and equation counters are independent and start at 1 per document.

```html
<figure id="trace">
  <img src="trace.png" alt="Residual trace">
  <figcaption>Residual by hour.</figcaption>
</figure>
<div class="op-math" data-op-display id="residual">r = y - \hat y</div>
<p>See <a href="#trace"></a> and <a href="#residual"></a>.</p>
```

- A non-nested figure or a table outside a figure qualifies with its own caption, ID, or `data-op-number`. A figure containing a table counts as a table unless it also contains a chart host, SVG, image, canvas, video, or math outside the table. Qualifying items receive a caption if needed.
- Sub-figures: a figure whose nearest figure ancestor is a numbered figure (not a table-kind one) qualifies by the same caption, ID, or `data-op-number` rule. It is lettered (a), (b), … in document order, past z as aa. Its caption starts `(a)`; its `data-op-label` and empty-link text read `Figure 2(a)`. `data-op-no-number` on a sub-figure skips it without using a letter; on the parent, it leaves all its sub-figures unlettered. Figures nested in a sub-figure are not numbered. Lay panels out with a [grid](../layout/grid.md) or author CSS.

```html
<figure id="arch">
  <figure id="arch-enc"><img src="enc.png" alt="Encoder"><figcaption>Encoder.</figcaption></figure>
  <figure id="arch-dec"><img src="dec.png" alt="Decoder"><figcaption>Decoder.</figcaption></figure>
  <figcaption>Model overview.</figcaption>
</figure>
<p>The decoder (<a href="#arch-dec"></a>) mirrors <a href="#arch-enc"></a>.</p>
```
- Display equations outside figures qualify with an ID, `data-op-number`, or `options.references.equations: 'all'`. `data-op-no-number` on an item opts it out. Math rerenders preserve equation numbers. Enable [math](math.md) to render TeX.
- Use an explicit target ID and an `href="#id"` for same-page links. Empty links get the target's numbered label, heading text, `title`, or ID. Missing targets warn and empty links show `??`. On activation the target flashes. Local refs use `--op-xref`.
- The `tooltips` feature provides same-page preview cards for linked items, with up to three following blocks for headings. Links to pages in the manifest get cross-page previews from `search` and its index, or a URL display when unavailable. An empty link to a numbered item with an ID on another page takes its label (`Figure 2(a)`) from the index once it loads; the card shows the label and caption. Without the index the link stays empty. Arriving at `page.html#id` flashes the target. `data-op-no-preview` on a link or ancestor skips cross-reference enhancement, including automatic label text and flashing.
- Labels are caption text, so print, Reader handouts, and search keep them. Interactive exports renumber the page source the same way. With scripts off, no item is numbered.
- The offline entry builds the [citations](citations.md) heading before navigation and resolves links once headings have IDs.

[Math](math.md) · [Search](search.md) · [References source](../../js/refs.js)
