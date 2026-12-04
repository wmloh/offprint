# Evaluation matrices

`matrix` is detected from `table[data-op-matrix]` (loads `base`, `data`, `choices`). Bind a table to a named source. Keep a caption and authored table sections for scripts-off reading and initial source failures.

```html
<table id="confusion" data-op-matrix data-op-source="counts">
  <caption>Next-token classes</caption>
  <thead><tr><th scope="col">Actual class</th><th scope="col">Predicted common</th></tr></thead>
  <tbody><tr><th scope="row">Common</th><td>10 (100%)</td></tr></tbody>
</table>
```

Set `options.matrix.instances.confusion.mapping`.

```json
{
  "row": "actual", "column": "predicted",
  "rows": [{"key": "common", "label": "Common"}],
  "columns": [{"key": "common", "label": "Predicted common"}],
  "measures": [
    "count",
    {"field": "share", "label": "Row share", "unit": "%",
     "range": [0, 100], "normalization": "Share of actual class"}
  ]
}
```

- For risk matrices or confusion matrices drawn as an SVG grid with zones, packed items, and derived totals, shares, precision, and recall, use [categorical grids](chart-grid.md).
- Records use exact field names, e.g. `{"actual":"common","predicted":"common","count":10,"share":100}`. Axis and measure descriptors are ordered and need unique keys and nonempty labels. Each coordinate is unique and declared on both axes. All mapped measure values must be finite numbers or null. Absent coordinates and null values display as Missing. Zero displays as a value.
- Omit `rows` or `columns` to use the corresponding [field's declared categories](data-blocks.md#source-declarations) in order. Measures take field names or objects. Keys default to field names. Measures inherit labels, units, digits, and intervals, and explicit options take precedence. Supplied intervals appear in cells while the colour scale follows the estimates.
- All cells of the active measure share a color scale from finite extents or an authored increasing `range`. Authored ranges clamp color while cell text retains the supplied number. A constant extent uses a neutral tone. A single-choice [chip group](../interact/choices.md) (`.op-matrix-picker`, legend Measure) appears for multiple measures and is rebuilt when measures change. `unit` is a suffix and `normalization` describes the supplied basis. Supply percentages as numbers in percent units. The component displays supplied normalization.
- Standard input size and row limits apply. Set `maxCells` or `data-op-max-cells` to a positive integer dense-grid cap (default 5000). Record transforms can supply rows or use `transformOutput: "spec"` for `{records, mapping}`.
- A non-table host, a missing `data-op-source`, or an invalid `maxCells` reports `component-input`; mapping and data failures report `data-input` (feature `matrix`) and keep the authored table.
- Shared replacements retain a compatible measure. Bubbling `op:matrix:change` reports `{current, previous, origin}` with `{key, index, label, total}` states.

[Named data](data-blocks.md) · [Source](../../js/matrix.js)
