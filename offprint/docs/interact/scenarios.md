# Scenario comparisons

`scenarios` is detected from `table[data-op-scenarios]` (loads `chart`). Use a table with one `thead` row of unspanned headers, a `tbody`, and columns ordered measure, unit, baseline, then one or more uniquely named variants.

```html
<table data-op-scenarios>
  <caption>Effect of changing the alert limit</caption>
  <thead><tr><th>Measure</th><th>Unit</th><th data-op-key="base">Baseline</th><th data-op-key="lower"><span data-op-step-label>Lower limit</span></th></tr></thead>
  <tbody>
    <tr data-op-condition><th scope="row">Limit</th><td>kPa</td><td>10</td><td>8</td></tr>
    <tr><th scope="row">Alerts</th><td></td><td>2</td><td>3</td></tr>
  </tbody>
</table>
```

- Each row needs a measure name and complete baseline and variant values. No spans or `tfoot`. Mark conditions with `data-op-condition`. Other rows are numeric outcomes, with unique names within each unit. Put units, including `%`, in the unit column, and leave it blank for unitless values.
- Bare `data-op-scenarios` requires exactly one changed condition per variant. `data-op-scenarios="configurations"` allows one or more and lists the changes in authored order. Bundled outcomes describe the combined changes.
- The generated chooser displays the baseline and one variant, plus marked differences and a text summary. Each unit gets a bar chart with a scale shared across every variant. The Variant [choice group](choices.md) (`.op-scenarios-chooser`; chips, or a combobox past seven variants or 80 label characters) is followed by a [step pill](../layout/buttons.md#step-pill): Reset (marked initial variant or first in table order), Previous variant, a visual `n of m` count (hidden from assistive tech; the status paragraph announces changes), and Next variant, disabled at the ends. Without JS, or if validation or the chart dependency fails, the full source table remains visible; failures report `data-input` (feature `scenarios`).
- With `data-op-source="name"`, set `options.scenarios.instances[id].mapping` with `baselineKey`, ordered `variantKeys`, optional `initial`, and `conditions` and `outcomes` arrays of field names or `{field, ...}` objects. The [source declaration](../data/data-blocks.md#source-declarations) supplies `recordKey` and field defaults for label, unit, digits, and interval. Explicit values override them. `labels` by record key override categories declared on the identity field. On authored tables, set `data-op-key` on baseline and variant headers. A variant header can use `[data-op-step-label]`, `data-op-initial`, and `data-op-detail`.
- A mapped outcome can declare `interval: {lower, upper, label?, count?}` for absolute estimates and `pairedDifference: {field, baselineKeyField, interval?}` for a supplied variant-minus-baseline estimate. The paired field can declare its own interval. Bounds and counts map exact fields as in [charts](../data/charts.md#supplied-uncertainty). Each supplied paired estimate must be finite and name the configured `baselineKey` in its variant's `baselineKeyField`. A null paired estimate with no bounds keeps the ordinary comparison. Invalid paired input rejects the replacement.
- Use `OffPrint.sequence.get(idOrElement)` for the [shared step controller and event](step-contract.md). Bubbling `op:scenarios:change` reports `{current, previous, origin}` with `{key, index, label, total}` states (`index` zero-based among variants). `OffPrint._scenarios.get(idOrTable)` (internal) returns the view controller. Shared replacements retain the selected variant when its key still exists.

[Charts](../data/charts.md) · [Source](../../js/scenarios.js)
