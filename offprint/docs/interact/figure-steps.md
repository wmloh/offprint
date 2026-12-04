# Figure steps

`figure-steps` is detected from `.op-figure-steps` (loads `detail-pane`). Direct children of `.op-figure-steps` are a `figure`, a `.op-step-panel`, and optional `.op-step-details`. A direct heading or `.op-step-heading` labels the selector. OffPrint sets its ID and the list's `aria-labelledby` as needed. A selector without a heading defaults to “Figure steps”.

```html
<div class="op-figure-steps">
  <figure id="trace"><img src="trace.png" alt="Signal trace"></figure>
  <div class="op-step-panel">
    <h3>Trace steps</h3>
    <div class="op-step-list">
      <button type="button">Start</button>
      <button type="button">Peak</button>
    </div>
  </div>
  <div class="op-step-details"><div data-op-key="peak">The signal peaks here.</div></div>
</div>
```

- Use direct buttons or an `ol`/`ul` with `.op-step-list` and one button per `li`. Without `.op-step-list`, the panel itself can hold the buttons. Each unique key defaults to a slug of the button label or its direct `[data-op-step-label]`, excluding tags. Use explicit `data-op-key` values in selection groups to avoid a diagnostic. The local start is the first `data-op-initial` item or the first button.
- A button can match a direct child of `.op-step-details` by key or point to its ID with `data-op-detail`. OffPrint generates detail IDs for key matches as needed. Steps can omit details.
- Mouse or pen movement over an entry, button focus, or activation selects it. The active button gets `aria-current="step"`. At 33rem container width, selector and details sit side by side under the [shared pane cap](card-panels.md). Details remain readable without JS and in print. Without details, `data-op-step-layout="side"` lets a small figure sit beside title-only cards.
- `data-op-numbered`, button `.op-tag` children, and `data-op-search` work as in [card panels](card-panels.md), set on `.op-figure-steps`; the default filter label is "Filter steps". Search filters rows only (the `li` for list items) and needs `.op-step-list`. With an `ol` list, numbering duplicates the list markers.
- Figure steps can drive an existing [SVG animation](animations.md). Match each button’s effective key to the corresponding animation step, including `start` for the opening state. Set explicit keys when button labels may change.
- A separate [detail pane](detail-panes.md) can follow the steps with `data-op-detail-for="<wrapper id>"` and keys matching the step keys.
- Use `OffPrint.sequence.get(idOrWrapper)` for the [shared controller and event](step-contract.md). The step pill under the figure lets readers navigate in order.
- Standalone Reader exports keep Previous, Next, and a named step selector, including linked detail panes. Use a declarative definition for any SVG animation driven by the panel.

[Animations](animations.md) · [Card panels](card-panels.md) · [Worked-example steppers](worked-examples.md) · [Source](../../js/steps.js)
