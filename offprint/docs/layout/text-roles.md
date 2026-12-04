# Text roles

Loads with `base` (reading profile and `offprint.css`); CSS only, no script. Four roles for visual hierarchy: eyebrows, labelled fields, lead paragraphs, and claims. Tokens in [tokens](tokens.md).

```html
<p class="op-eyebrow">Incident review</p>
<h1>Investigate a telemetry incident</h1>
<dl class="op-fields">
  <dt>Input</dt><dd>Standardized window</dd>
  <dt data-op-role="alert">Alert when</dt><dd>Residual above 0.80</dd>
</dl>
<p class="op-lead">The residual alert fired twice in one hour.</p>
<p class="op-claim" data-op-color="blue"><strong>Raise the threshold to 0.85.</strong></p>
```

## Eyebrow `.op-eyebrow`

- Block of a few words of context placed directly before the heading or block it introduces: section kicker, "Step 2 of 4", "What happens". Not a heading; not in the outline or search titles (indexed as body text).
- Muted `--op-text-label`, `--op-eyebrow-size` (max(12px, 0.75em)), weight 650, tracking 0.07em, `text-transform: var(--op-eyebrow-case)` (uppercase). Write sentence case; CSS capitalizes, so screen readers read words. `--op-eyebrow-case: none` turns caps off site-wide (dyslexia, early readers).
- Accent text from `data-op-color`/`data-op-role` on the eyebrow or its parent.
- Spacing inside `.op-page`: 1.25em above, 0.2em below, 0 as first child; the next sibling's top margin is zeroed. Direct page child before `h2`/`h3` takes `--op-space-h2`/`--op-space-h3` instead and the heading loses its own top margin, so the pair keeps section spacing. First child of a page `header` before `h1` takes the h1's usual top margin (3.75 × `--op-font-size`), so titles line up across pages.
- Built-in labels on the same tokens: step pill count (`.op-pill-count`), `.op-step-heading`, peek panel page label, scenario "Changed conditions". Chart playback status stays sentence case.

## Labelled fields `.op-fields`

- On `<dl>`: muted aligned labels (`dt`, `--op-field-label-scale` 0.9em, 600, `--op-text-label`) in a `fit-content(--op-field-label-width)` (11em) column beside values (`dd`), `--op-fields-gap` (16 px) between them. Both scale tokens are declared on the list and `dt`, so override them there, not on an ancestor. Optional `<div>` around each `dt`/`dd` pair (subgrid). Several `dd` under one `dt` share a row group.
- Hairline `--op-border` between rows; first row tight. `dd` first/last child margins zeroed, so paragraphs, lists, math, and tags fit.
- Accent labels: `data-op-color`/`data-op-role` on one `dt`, a pair `<div>`, or the whole list (values stay body colour).
- `container-type: inline-size`; below 30em of list width rows stack (label above value), e.g. split panes, step details, phones. Container sizing means the list collapses inside shrink-to-fit parents (inline-block, floats, `fit-content` grid tracks); give it a definite width there.
- Use for short facts with recurring labels (Inputs, Outputs, Why it happens). Use a table for comparisons across items, a concept table for definitions side by side.

## Lead `.op-lead`

- One opening paragraph a step above body text, right after a heading, title, or eyebrow: the summary a scanning reader takes away. `--op-lead-size` (1.25em), line height 1.4, `text-wrap: pretty`. One per section or slide; not for every paragraph.
- On slides: `--op-slide-lead-size` (34px; 36px bold) and at most 62ch wide. A lead right after a slide grid's heading stays a full-width header row. Title-layout slides already set every non-heading child at lead size (48ch).

## Claim `.op-claim`

- One bold sentence to remember: a recommendation, question, or finding, usually inside a card. `--op-claim-size` (1.5em), `--op-claim-weight` (700), line height 1.15, `text-wrap: balance`. In `.op-page`: 0.6em above and below, none as first or last child or after an eyebrow.
- `data-op-color`/`data-op-role` on the claim colours its `strong` words with the accent (sets `--op-strong`); the rest stays body colour.
- On slides: `--op-slide-claim-size` (44px; 54px bold). Title layouts keep its claim size. Use the slide headline for the slide's own claim; `.op-claim` is for a card or cell within it. Use `.op-billboard` for a poster-scale finding. [Grids](grid.md)

[Tags](../reading/tags.md) · [Buttons](buttons.md) · [Stylesheet](../../css/text.css)
