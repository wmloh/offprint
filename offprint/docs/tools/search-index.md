# Offline search index

Open [tools/assets.html](../../tools/assets.html) from disk. Choose the site root folder. Use an external `script[src][data-op-site]` on the pages. Choose the intended manifest if several are found. A file named `site.js` is also discoverable without a marked page. The manifest must be a single `window.OffPrintSite = <JSON object>;` assignment.

- Configure `"assets": {"search": {"output": "assets/generated/search.js"}}` in the manifest. The optional `include` array replaces the default manifest reading order, including `glossaryPage`. Both `output` and `include` entries resolve from the site root. Directory page paths resolve to `index.html`.
- The tool extracts authored page text, heading IDs, term uses, inline tips, and figure, table, and equation labels. It applies glossary auto-linking and reads embedded page options. Page scripts stay inert during extraction.
- The tool marks each output missing, stale, current, or blocked. The output records a generator and format version, normalized configuration, and ordered SHA-256 input hashes. Identical inputs and configuration produce identical scripts.
- Check the outputs to regenerate. Save selected outputs directly if the folder offers save access, or use the listed destinations to place downloaded files. Expand an output to preview or copy its script.
- From a terminal: the project launcher or Node CLI builds the same index byte for byte. [Terminal refresh](refresh-assets.md)
- The index assigns `window.OffPrintSearch = {format, version, metadata, pages}`. Each page has `{path, title, sections, terms, outline}`, plus `refs` when it has numbered items with IDs. Generated `path` values for a manifest index are relative to the manifest file. Sections have `{id, title, level, text}`, with an empty ID for the intro. Term uses have `{text, section, tip, tags}` (running-text tips only; `tags` are glossary tag keys) or `{text, section, term}`. Refs have `{id, label, text}`: the numbered label (`Figure 2(a)`, `Equation (1)`) and caption text without the label. Equation numbering follows the page's then the manifest's `options.references.equations`.

[Search palette](../reading/search.md) · [Glossary page](../reading/glossary.md) · [Data wrappers](file-wrapper.md) · [Terminal refresh](refresh-assets.md)
