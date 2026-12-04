# Card panels

`cards` is detected from `.op-card-panel` (loads `detail-pane`). In a compact `.op-card-panel`, use a heading for the selector title and a headed `section[data-op-card]` for each detail. Sections can be direct children or grouped in direct `[data-op-card-group]` wrappers. The first heading at each scope titles the panel, group, or card. A card heading supplies the selector label and any `.op-tag` descendants. The authored sections stay in order without JS and in print.

```html
<div class="op-card-panel" data-op-color="blue" data-op-numbered data-op-search>
  <h3>Setup options</h3>
  <div data-op-card-group>
    <h4>Where to open the report</h4>
    <section data-op-card>
      <h5>Local file</h5>
      <p>Open your local copy.</p>
    </section>
    <section data-op-card>
      <h5>Shared folder</h5>
      <p>Open the copy on the shared drive.</p>
    </section>
  </div>
</div>
```

- For a custom selector, put `.op-step-panel` and `.op-step-details` directly in the host. Within `.op-step-panel`, put a heading or `.op-step-heading` before `.op-step-list`. The list gets `aria-labelledby` and a heading ID as needed, or defaults to “Cards” when there is no heading. It can mix direct buttons and `.op-step-group` wrappers with direct buttons and an optional `.op-step-group-heading`. Each button pairs with one direct detail child by matching `data-op-key`, or by the detail ID in `data-op-detail` when supplied. Detail IDs are generated where needed.
- Keys default to the slug of the label text excluding tags, such as `local-file`. Keys must be unique across the panel. Give linked cards explicit `data-op-key` values on their sections or buttons to keep connections stable when labels change. Selection groups warn when a key is derived. Mark the local start with `data-op-initial` on the section or button, or start on the first card.
- Moving a mouse or pen over a card selects it. Click or tap also selects. Up, Down (both wrap), Home, and End move focus across all visible cards and groups. Enter or Space selects the focused card. The generated vertical tablist and tabpanels retain inactive details in the DOM as inert, preserving the state of nested widgets.
- At a container width of 33rem or more, selector and details scroll independently under `--op-step-pane-max` (default `min(22rem, 38svh)`). Below 33rem, the active detail flows below the selector. All details appear with JS disabled and in print. Invalid pairings leave the authored layout and report `component-input` (feature `cards`).
- Optional extras, each independent:
  - `data-op-numbered` on `.op-card-panel` adds an `aria-hidden` `.op-step-number` circle counting 1..N across groups, tinted by the panel accent. Set `data-op-number` on the card section or button to override its value. An integer restarts the count.
  - Heading tags in compact cards and direct `.op-tag` children of custom buttons appear in the selector's right-aligned tag slot. Use a manifest role (`data-op-role`) or a custom `data-op-color` with the required `data-op-tip`.
  - `data-op-search` on `.op-card-panel` inserts a filter `input` before `.op-step-list`; its value is the placeholder and label (default "Filter cards"). Every whitespace-separated term must appear in the card's text, including its tags. Non-matching cards and empty groups get `.op-step-filtered`; selection stays until a visible card is picked, and the highlight hides meanwhile. Down moves from the box to the first match, Up from the first match returns, and Esc clears. A `role="status"` line reports no matches. Filtered cards stay in page search.
- Details use the shared [detail pane](detail-panes.md) behaviour (`detail-pane` loads with `cards`). A separate `.op-detail-pane` elsewhere can follow the panel with `data-op-detail-for="<panel id>"` and keys matching the card keys.
- Reader export keeps the selected detail as a static view. Interactive export rebuilds the selector from the authored markup and restores committed selection and filtering.
- `op:cards:change` bubbles from the host with `{current, previous, origin}` and `{key, index, detailId}` states. The index is zero-based.

[Tabs](tabs.md) · [Figure steps](figure-steps.md) · [Detail panes](detail-panes.md) · [Pipelines](../diagram/pipelines.md) · [Code blocks](../reading/code.md) · [Source](../../js/steps.js)
