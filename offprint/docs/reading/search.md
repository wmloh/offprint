# Search palette

`search` loads with the reading profile, or under `none` when an index is configured (`assets.search.output` or page `options.search.index`). Press S or use the optional control pill button to open it. Up/Down selects a result, Enter opens it, and Escape or the Close button dismisses the palette. A blank query lists manifest pages in reading order or current-page entries when there is no page tree. [Remap search shortcuts](../interact/shortcuts.md).

- Every query word must match across the section title, page title, or body. Matching is case-insensitive and ranks title hits ahead of prose. Up to 30 results show snippets with matching text emphasized.
- Search reads the current page live plus other pages from `window.OffPrintSearch`. Set `assets.search.output` to the generated index path from the site root for lazy classic-script loading. A page can set page-relative `options.search.index`. Without usable index data, query results come from the current page; an index that fails to load or register reports `search-index`.
- The extractor reads the first `.op-page`, `main`, or `body` and creates an intro plus `h2`/`h3` search sections. It records headings, slides, or canvases for navigation. Each search section has up to 4,000 characters of indexed text. Use `data-op-no-search` to skip a subtree or `data-op-no-outline` to exclude a destination from the outline. Hidden areas, navigation, math markup, and most controls are skipped.
- The index also supplies other-page outlines, remote link previews, numbered-item labels for cross-page references, and glossary usage. Use explicit heading IDs for stable external links.

[Search index builder](../tools/search-index.md) · [Navigation](../layout/navigation.md) · [Search source](../../js/search.js)
