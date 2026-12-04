# Figure zoom

`zoom` is detected from `[data-op-zoom]` other than `data-op-zoom="false"` or `[data-op-no-zoom]`; add it to a figure or other block. Figures and images inside `.op-page` then become triggers. Use `data-op-no-zoom` to opt an element and its descendants out. A trigger within a figure opens that figure. Timeline, Gantt, sequence, and tree figures require `data-op-zoom` on the figure for click and keyboard zoom.

- Click or focus the zoomable element and press Enter or Space. Escape, backdrop click, and the close button dismiss the dialog. Tab is contained in the open dialog and closing restores focus to the opener. The real element moves into the stage, leaving a sized placeholder, then returns to its prior position. Live controls and figure state move with it.
- Links, form controls, terms and tips, and animation controls are excluded from figure click activation. Chart plot clicks can open the figure unless handled by keyed selection or range brushing. Without JS the figure stays in the page.
- On `document`, `op:zoom:closing` fires before restoration and `op:zoom:change` fires after each commit. Detail is `{current, previous, origin}`. An open state is `{target, overlay, stage}` with live elements. A closed state is `null`.

[Presentation tools](zoom-tools.md) · [Charts](../data/charts.md) · [Source](../../js/zoom.js)
