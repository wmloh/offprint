# Figure zoom

`zoom` (with `figure-png`) is detected from `[data-op-zoom]` other than `data-op-zoom="false"` or `[data-op-no-zoom]`; add it to a figure or other block. Figures and images inside `.op-page` then become triggers. Use `data-op-no-zoom` to opt an element and its descendants out. A trigger within a figure opens that figure. Timeline, Gantt, sequence, and tree figures require `data-op-zoom` on the figure for click and keyboard zoom.

- Click or focus the zoomable element and press Enter or Space. Escape, backdrop click, and the close button dismiss the dialog. Tab is contained in the open dialog and closing restores focus to the opener. The real element moves into the stage, leaving a sized placeholder, then returns to its prior position. Live controls and figure state move with it.
- Links, form controls, terms and tips, and animation controls are excluded from figure click activation. Chart plot clicks can open the figure unless handled by keyed selection or range brushing. Without JS the figure stays in the page.
- On `document`, `op:zoom:closing` fires before restoration and `op:zoom:change` fires after each commit. Detail is `{current, previous, origin}`. An open state is `{target, overlay, stage}` with live elements. A closed state is `null`.

## Save PNG

- The view shows a download button (`.op-zoom-save`, hint "Save PNG") left of Close. It opens `.op-zoom-save-menu`: Scale `2×` (default), `3×`, `4×`; Theme `As shown` (default), `Light`, `Dark`; Save PNG. Choices last for the page. Escape or a click outside closes the menu before the view. Status line reports progress, the saved name, or the error.
- Draws the open target through [`OffPrint.figure.toPNG`](../extend/api.md#figure-png) and downloads `<id>-<scale>x.png`, else a caption slug (max 60 chars), else `figure`. Captures the figure at full height with square corners and the theme background. Pipelines export their full canvas width. Paper pipelines keep their visible step and caption and omit controls, details, and selection and trace highlights.
- Local images the browser cannot read (Chrome from `file://`) reject with `images`; the menu then shows Choose site folder. It reuses the [export dialog](../setup/export.md) folder access, maps page image URLs to its files, and keeps the folder for the page. The folder must contain the open page.
- Interactive exports keep the action: their frames cannot download, so the export shell saves the PNG while the zoom view is open (`image/png`, plain `.png` name only). Images are already embedded. Reader handouts drop the zoom view; print hides the button and menu.
- Diagnostic `figure-png` (feature `zoom`): the browser blocked reading the drawn canvas (Safari taints SVG `foreignObject`). Use Chrome, Edge, or Firefox, or a screenshot.

[Presentation tools](zoom-tools.md) · [Charts](../data/charts.md) · [Source](../../js/zoom.js)
