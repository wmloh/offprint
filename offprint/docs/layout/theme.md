# Theme

The offline entry applies the `theme` feature before paint. Saved mode takes precedence over `options.theme.mode` in the site or head page configuration. Use `light`, `dark`, or `null` for the system preference. CSS tokens are theme-aware without the script.

```html
<span data-op-theme-toggle></span>
```

- Use an empty host or button. The script creates or enhances a button with the current mode and an accessible label for the action. The [control pill](controls.md) adds its own when present.
- The root `data-op-theme` reflects the mode. On `document`, `op:theme:change` reports `{current, previous, origin}` with `{mode}` states.

## Pinned blocks

```html
<section class="op-content-card" data-op-theme="dark">…</section>
```

- `data-op-theme="light"` or `"dark"` on any non-root element pins it and its subtree to that theme, independent of the page mode. CSS only: sets `color-scheme`, so every `light-dark()` token resolves to the pinned side; works without script, in print (`print-color-adjust: exact`), and in Reader and Interactive exports.
- The block gets `background-color: var(--op-bg)` and `color: var(--op-text)` at zero specificity; module backgrounds win. A pinned `.op-content-card` layers its translucent fill (`--op-card-fill`) over the pinned `--op-bg`.
- Nearest pin wins; nest a pin inside another to flip back. The page toggle, saved mode, and `op:theme:change` ignore pinned blocks.
- Layers shown outside the block follow the nearest pin: the figure zoom view, tooltip cards (live and in Reader exports), and Presenter slide snapshots. Dropdown popovers and peek bubbles stay in the block and inherit it.
- Values other than `light` or `dark` on a non-root element report `theme-value`.

[Tokens](tokens.md) · [Theme source](../../js/theme.js)
