# Named sources and data views

`data` is detected from `[data-op-source]`, `[data-op-target-source]`, non-empty `sources`, a parameter choice `source`, or a named `[data-op-quiz]`. `data-view` (loads `data`) is detected from `[data-op-data-view]` outside dropzones. Its view mode detects `code`, `tree`, or `markdown` (auto views of a Markdown source detect `markdown`); add `data-op-results` to a nested table for `results`. [Include order](../setup/include-order.md)

```html
<script type="text/csv" data-op-source="runs">
  run,latency_ms
  r01,12
</script>
<div id="runs-preview" data-op-source="runs" data-op-data-view="table">
  <table data-op-results>
    <thead><tr><th>run</th><th data-op-field="latency_ms" data-op-best="min">Latency (ms)</th></tr></thead>
    <tbody><tr><td>r01</td><td>12</td></tr></tbody>
  </table>
</div>
```

## Source registry

- `OffPrint.data.define(name, input)` registers a source and returns its controller or `null`. Input is `{type: 'csv'|'tsv'|'json'|'yaml'|'xml'|'markdown', text}` or `{type: 'value', value}`. Typed values must be acyclic JSON-compatible data with finite numbers. Register them in `OffPrint.setup`. Names are trimmed and case-sensitive. The first accepted definition wins.
- Other inputs include inert scripts with `data-op-source` and a data MIME type, `pre[data-op-source]` with optional `data-op-source-type` (untyped: the source name's file extension, else sniffed as JSON, XML, TSV, CSV, or YAML; never Markdown), and offline `window.OffPrintData` wrappers. The entry loads manifest `assets.data[name].output` wrappers before setup. Authored raw text and static markup provide fallbacks. An invalid raw definition retains its text for the error display and leaves the name available.
- `OffPrint.data.source(name)` looks up a controller. `names()` lists sources in registration order. A controller exposes `snapshot()`, `update(input)`, `reset()`, and `subscribe(fn, {immediate: true}?)`. The immutable snapshot is `{name, type, value, text, revision}`. CSV values are typed records and keep the original text. A typed value has `text: null`. Subscriptions receive `(current, {previous, origin})` and return an unsubscribe function.
- An update prepares every bound view before committing. A parse, transform, mapping, or cap rejection leaves the prior revision and rendered views intact. An identical payload succeeds without incrementing the revision. Reset restores the first accepted input. Local view overrides stay visible across shared updates, and their Reset reveals the latest source. `op:data:change` fires on `document` after bound views commit with `{source, current: {revision, type}, previous, origin}`.
- `OffPrint.data.defineTransform(name, fn)` registers a synchronous transform in setup. Set an instance's `transform` to its name. It receives `(sourceSnapshot, {host, mapping})` and returns a JSON-compatible value for the adapter. Use `transformOutput: "spec"` for a complete chart spec, results, matrix, or diagram `{records, mapping}`, scenario `{records, mapping, mode?}`, or raw-view `{type, text|value}` input. Keep transforms free of DOM and controller writes.
- `parse(text, type?)` throws on invalid text and returns `{type, columns, rows, cells}` for CSV and TSV, else `{type, value}`. `table(parsed)` returns `{columns, cells}` for flat data or `null`. `valueOf(parsed)` returns the typed value. Quoted CSV fields preserve text, including embedded newlines, and unquoted leading-zero identifiers stay text. YAML accepts one core-schema document.
- TSV follows the CSV rules with tab separators. Type names and MIME types: `csv` (`text/csv`), `tsv` (`text/tab-separated-values`), `json`, `yaml`/`yml`, `xml` (`application/xml`, `text/xml`), and `markdown`/`md` (`text/markdown`).
- XML reads one well-formed document as `{rootTag: value}`. An element without attributes or child elements becomes its text, typed like an unquoted CSV cell, or `null` when empty. Otherwise it becomes an object with `"@name"` attributes, child elements by tag (repeated tags become arrays), and any `"#text"`. Only the predefined entities and character references are read; DOCTYPE declarations are rejected.
- Markdown keeps its text as the value. Auto views render it with the `markdown` feature: headings (as heading-role lines outside the page outline), paragraphs, lists and task lists, quotes, rules, fenced code, GFM tables, emphasis, code spans, links, and images. Raw HTML stays text. Links keep relative, `http(s)`, or `mailto` targets and resolve against the page; titles become [control hints](../reading/tooltips.md). Use `code` to show the source text.

## Source declarations

Use top-level `sources` in the site manifest or page JSON. Names match `data-op-source`. Site and page entries merge recursively by source and field, with page values taking precedence and arrays replacing earlier arrays. The declaration describes a registered source. Its records still come from an inline block, a wrapper, or `OffPrint.data.define`.

```json
{
  "sources": {
    "runs": {
      "recordKey": "run",
      "fields": {
        "split": {"label": "Data split", "categories": ["Train", {"value": "test", "label": "Test"}]},
        "latency_ms": {"label": "Latency", "unit": "ms", "digits": 1,
          "interval": {"lower": "lo_ms", "upper": "hi_ms", "count": "n", "label": "95% interval"}}
      }
    }
  }
}
```

- `recordKey` names the identity field. Each entry under `fields` can supply `label`, `unit`, `digits` (0–20 decimal places), `interval` (exact bound and optional count fields), and ordered `categories` (strings or `{value, label}` entries). Use the raw record value as `value`. Category keys are compared as strings. Nulls and blank strings do not form categories.
- Named chart series, results columns, matrix measures, and scenario fields accept a field name or `{field, ...}`. Explicit view values override defaults. Use `interval: null` to omit inherited bounds. Raw views show the source values directly.
- OffPrint reports missing declared fields, including key and interval fields, and category lists with undeclared values or unused entries. The diagnostic leaves the source available. View mappings still validate their own inputs.
- A parameter can use `choices: {source, field}`. See [Parameters](../interact/parameters.md).

## Record filters

- Named chart and results instances accept `filter: {scope: "evaluation", fields: {runs: "run"}, where: {split: "test"}}`. Keys under `fields` name `select` or `multiselect` parameters and their values name exact record fields. `where` matches fixed typed scalars and can stand alone. `filter.fields` detects `parameters`.
- Comparisons are type-exact for fixed predicates and explicit choice lists. A source-derived choice compares to the string form of the record field. Choices within one multiselect combine with OR. Different fields and fixed predicates combine with AND. Empty choices match zero rows. Filters apply to record transforms before view mapping. Full-spec transforms handle any filtering themselves.
- Source and local record replacements are validated against the current scope. Scope updates prepare all bound views before committing the controls and views together. An incompatible update preserves the old state. Reset of the scope restores defaults, while Reset of a local override restores the latest shared data under the current filters.

## Raw rendering

- `data-op-data-view="auto|table|code|tree|markdown"` (or instance `view`) selects the view; an unknown value reports `component-input` and uses the option or `auto`. Auto renders Markdown formatted, tabular data as a table, and other values as code. `markdown` applies only to Markdown sources. A nested table request or a missing tree feature falls back to code. Typed values display as JSON in code mode.
- Raw table instances may use `mapping: {columns: [{field, label?}]}`. Authored `data-op-field` headers select exact fields. Legacy templates can match header text case-insensitively and display blanks for missing optional columns. Without a template or mapping, columns follow source order.
- Use `maxSize` or `data-op-max-size` (default 1 MiB; bytes or `KB`/`MB` with 1024-based units, such as `"2 MB"`), and `maxRows` or `data-op-max-rows` (default 5000, positive integer); the attribute wins, and invalid values report and keep the default. Tree views take `treeDepth` or `data-op-tree-depth` (default 1 open level). Initial oversized raw views offer Show anyway. Tables and code load in batches with Show more. Tree limits apply per branch.
- `op:data-view:render` bubbles after the view and any nested enhancements are ready. Detail is `{current, previous, origin}` with `{name, view, total, shown}` states.

## Diagnostics

- Source, declaration, transform, parse, limit, and view-binding failures report `data-input` (feature `data`, `data-view`, or the consuming view). A duplicate name keeps the first source. A missing `tree` or `markdown` feature falls back to code with an issue.

[File wrappers](../tools/file-wrapper.md) · [Charts](charts.md) · [Results](results-tables.md) · [Scenarios](../interact/scenarios.md) · [Quizzes](../interact/quiz.md) · [Dropzones](dropzones.md)
