# Results tables

`results` is detected from `table[data-op-results]` (loads `choices`). Use it with a header and body. Enhancement reads the final `thead` row and first `tbody`. Use unspanned column headers and regular rows for interactive columns.

```html
<table data-op-results data-op-filters data-op-chips="Within budget: latency &lt;= 25">
  <thead><tr><th>Model</th><th data-op-field="latency" data-op-best="min"
    data-op-heat-range="0, 40" data-op-threshold="&lt;= 25" data-op-threshold-label="Budget">Latency (ms)</th></tr></thead>
  <tbody><tr><th scope="row">Baseline</th><td>12 ms</td></tr></tbody>
</table>
```

- Header sort cycles best/largest first for numbers, earliest first for dates, alphabetic first for text, then reverse and authored order. Ties preserve authored order and missing values sort last. `data-op-no-sort` or a spanning header disables its button. Numbers can include units, currency, thousands separators, percent, or a spread such as `92.1 ± 0.3`. `data-op-value` supplies a cell's comparison text without changing its display.
- `data-op-best="min|max"` marks the best values, including ties. Table `data-op-heat` shades numeric columns after the first. Header `data-op-heat` selects a column and optionally direction, or `"false"` opts out. Direction uses header heat, header best, table heat, then max. `data-op-heat-color` on table or header overrides the blue tint. An increasing `data-op-heat-range="0, 40"` enables fixed shading and clamps values to the endpoints.
- Header `data-op-threshold="<= 25"` adds Pass or Fail for numeric values, with `<`, `<=`, `>`, `>=`, `≤`, or `≥`. Uses the comparison value, including `data-op-value`. Missing values stay unclassified. `data-op-threshold-label` names the displayed rule (default `Pass`). Invalid ranges and rules warn once in the console and are ignored.
- `data-op-filters` enables all eligible columns. `data-op-filter` opts in one header and `data-op-no-filter` or `data-op-filter="false"` opts it out. Text uses a value list of multiple-choice [chips](../interact/choices.md) with row counts (`.op-filter-values`, always chips, All/None above), numeric columns use inclusive Min/Max, and ISO dates use From/To. Zoneless times are UTC. `data-op-filter="values"` forces the value list. Blank bounds are open. Setting a bound excludes missing values.
- `data-op-chips="Label: Column op value & Other = a | b; Next: Column > 2"` defines named predicates with `=`, `!=`, `<`, `<=`, `>`, `>=` (also `≠`, `≤`, `≥`). Separate chips with semicolons. `|` alternatives apply to `=` and `!=`. Match column by `data-op-field` or header text, case-insensitive. Text equality is case-insensitive and whole-cell. Invalid chips warn and are skipped. Valid chips render as one multiple-choice chip group (`.op-filter-chips`, hidden legend Quick filters) in the filter bar; quick filters and value lists default to blue.
- Column filters and enabled chips combine with AND. Clear clears both. Sorting and verdicts persist while filtering. Relative heat and best marks recompute over visible rows. [Data-block](data-blocks.md) filters operate on loaded rows and restore by column name and chip label after Show more or replacement within that block. Without JS the source table stays readable.
- `op:results:filter` bubbles with `{current, previous, origin}` and `{shown, total, filters, chips}` states.

## Named source

- Set `data-op-source="name"` on the table. Use authored `data-op-field` headers or `options.results.instances[id].mapping: {columns: ["run", {field: "latency", label: "Elapsed time"}]}`. Columns inherit [declared field metadata](data-blocks.md#source-declarations). Units appear in headers, digits format numeric readings, and declared category labels display in cells. Keep styling, sort, threshold, and filter attributes on authored headers. Field keys identify columns independently of labels. Existing sort, compatible filters, and enabled chips survive replacement.
- An estimate column inherits or explicitly sets `interval: {lower, upper, label?, count?}`. Use `interval: null` to omit it. Bounds and optional count name exact record fields, with two null bounds for an absent interval and null count for an omitted count. See [interval validation](charts.md#supplied-uncertainty). Sorting, thresholds, heat, and best marks use the original estimate.
- Use instance `filter: {scope, fields, where?}` or `filter: {where}` to apply [shared record filters](data-blocks.md#record-filters) before table-local filters. Empty matches produce an empty result. Sort, filters, and chips retain compatible state through scope changes.
- Named-source failures report `data-input` (feature `results`) and keep the authored table.
- A local file override uses the configured mapping. Reset restores the latest shared rows or the original authored table with its reader state. With `transformOutput: "spec"`, a source transform returns `{records, mapping}`.

## Row animation

- The source's `recordKey` supplies row identities. Override it with `mapping.recordKey` or `data-op-row-key="seriesId"`, which takes precedence. Use a unique stable string or finite number per row. The identity field can be left out of the displayed columns. For authored rows, add `data-op-results-key="actual-id"` to each `tr` and `data-op-row-key` to the table.
- After data replacement, sorting, or filtering, matched visible rows slide and entering or leaving rows fade. Blank or duplicate identities update instantly. Set `mapping.recordKey: null` to omit inherited identities. Tables also update instantly when Web Animations is unavailable.

[Concept tables](concept-tables.md) · [Dropzone targets](dropzones.md) · [Source](../../js/results.js)
