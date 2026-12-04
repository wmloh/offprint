# Offline data file wrappers

Open [tools/assets.html](../../tools/assets.html) from disk and choose the site root folder. Use a site manifest with named data descriptors. Both `source` and `output` resolve from the site root. The tool detects CSV, TSV, JSON, YAML/YML, XML, and Markdown (MD) by extension. Set `type` explicitly to override detection.

```json
{
  "root": "..",
  "assets": {
    "data": {
      "runs": {"source": "assets/data/runs.csv", "output": "assets/generated/runs.js"}
    }
  }
}
```

- Check the outputs to generate. Save selected scripts directly when folder save access is available, or download each script and move it to its listed destination. Expand an output to preview or copy it.
- Each wrapper registers an entry in `window.OffPrintData` under the configured name with `format`, `version`, `metadata`, `type`, and raw `text`. The entry loads every `assets.data[name].output` before setup when `data` is active (detected from named-source markup or declarations). A wrapper that fails to load reports `asset`; one that loads without registering its name reports `data-wrapper`.
- Missing or malformed sources block their own outputs. An invalid raw file can still be copied or downloaded as an explicit draft. Sources above the default 1 MiB or 5000 rows or lines are flagged and remain exportable. Each page controls its view caps.

- From a terminal: the project launcher or Node CLI refreshes the same wrappers. [Terminal refresh](refresh-assets.md)

[Data blocks and assets](../data/data-blocks.md) · [Search index](search-index.md) · [Terminal refresh](refresh-assets.md) · [Reader dropzones](../data/dropzones.md)
