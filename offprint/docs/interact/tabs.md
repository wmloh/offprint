# Tabs

`tabs` is detected from `.op-tabs` or `[data-op-tabs]`. Use `.op-tabs` or `[data-op-tabs]` and put each labelled panel directly inside it.

```html
<div class="op-tabs">
  <div data-op-tab="Python"><p>Python example.</p></div>
  <div data-op-tab="JavaScript"><p>JavaScript example.</p></div>
</div>
```

- `data-op-tab` is the visible label. Empty labels become `Tab 1`, `Tab 2`, etc. Each panel's key must be unique and defaults to a slug of that label. Set `data-op-key` to override it. The first `data-op-initial` panel or first panel supplies the local start.
- Grouped sets share [selection](linked-highlighting.md) by key across labels and panel orders. Give grouped panels explicit keys to avoid a diagnostic and keep links stable. Set `persist: true` in the group definition for pages that share storage. Standalone sets keep independent state.
- Click or use Left, Right (both wrap), Home, and End to select. Generated tab and tabpanel IDs link the controls and panels. The active tab is the roving tab stop. Panels get `tabindex="0"` when unset. Without JS, all panels are visible. A tab change keeps the activated tab at the same screen position when other content shifts.
- `op:tabs:change` bubbles from the host with `{current, previous, origin}` and `{key, index}` states. The index is zero-based. `OffPrint._tabs.get(idOrHost)` (internal) returns the keyed controller.

[Card panels](card-panels.md) · [Source](../../js/tabs.js)
