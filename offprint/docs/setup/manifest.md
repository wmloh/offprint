# Site manifest

Copy [site.template.js](../../site.template.js) to `<site>/assets/site.js`. Set `window.OffPrintSite` in a classic script before `offprint.js` in the head. On each page, mark its script with `data-op-site`. Point `src` at the same manifest file using the path from that page.

```js
window.OffPrintSite = {
  "root": "..",
  "title": "Field notes",
  "pages": [
    { "title": "Introduction", "path": "index.html" },
    { "title": "Methods", "collapsed": true,
      "sectionColors": { "default": "purple", "roles": { "data": "blue" } },
      "pages": [{ "path": "methods/checks.html", "sectionRole": "data" }] }
  ],
  "glossaryPage": { "path": "glossary.html", "title": "Terms" },
  "assets": { "search": { "output": "assets/generated/search.js" } }
};
```

Use one `window.OffPrintSite = <JSON object>;` assignment. The asset tool requires strict JSON with double-quoted keys and strings and no comments, trailing commas, or expressions. Inline `script[data-op-site]` uses the page URL as its base. A single `<script type="application/json" data-op-page>` can set page options and features. Profile precedence is page JSON → entry `data-op-profile` → site → `reading`. All profiles add features detected from markup and options. A page JSON profile of `none` drops site enablements and keeps site opt-outs. Page choices override site choices. Site and page options merge recursively by key, with arrays replaced. Put theme configuration before the entry. `options.theme.mode` accepts `light`, `dark`, or `null` for system preference when no choice is saved.

| Field | Shape and behavior |
| --- | --- |
| `title` | Site name in the sidebar and the browser title suffix. The sidebar name links to the first navigable page. |
| `root` | Directory path relative to the manifest file. Defaults to `.` (its folder). Use `..` for `assets/site.js`. The directory must contain the manifest. Use `/` separators and omit the scheme, leading slash, query, and fragment. |
| `pages` | Array of path strings or objects with `title?`, `path?`, `pages?`, `collapsed?`. Path-bearing groups are links as well as groups. Reading order is depth-first, with each linked parent before its children. Omit a title to display the path or `Untitled`. `collapsed` starts a group closed unless it contains the current page. |
| `sectionColors`, `pages[].sectionColors` | `{default?, roles?: {role: color}}` using named colours. Nested groups inherit the default and role mappings. A page entry can select a mapped role with `sectionRole`. [Section lines](../layout/sections.md) |
| `glossaryPage` | Path or `{path, title?}`. Defaults to `Glossary` and appends a navigation entry unless an existing page has the same resolved URL ignoring its fragment. |
| `profile`, `features` | `"reading"` or `"none"` starting profile and optional feature overrides. Use `false` to opt out and `true` for script-only features. Pages can override site settings. [Feature IDs and dependencies](include-order.md) |
| `options.roles.colors` | Map of role names to named colours. Trimmed, lowercased keys must match `^[a-z0-9][a-z0-9_-]*$`. Invalid entries warn and are ignored. [Roles](../layout/roles.md) |
| `options.roles.tips` | Map of role names to nonempty hover text. Tags and legend entries of that role without their own tip show it. Tips for unknown roles or blank text warn and are ignored. [Roles](../layout/roles.md) |
| `options.tags.glossary` | Map of glossary tag labels to nonempty tips or `{tip, color?, role?}`. Circle-shaped term types; every term and running-text tip needs one. [Tags](../reading/tags.md) |
| `options.tags.classes` | Map of class names to `{shape, label?, tags?: [labels]}`. One non-circle shape per class; a label belongs to one class. [Tags](../reading/tags.md) |
| `options.tooltips.terms` | Map of terms to definition strings or `{text, title?, more?, tags?}`. `more` is author HTML and `text` is plain text with optional inline TeX. `tags` lists glossary tag labels; strings are untagged and warn. [Tooltips](../reading/tooltips.md) |
| `options.tooltips` | `{autoLink?: boolean, hold?: number}`. Auto-link is off unless `true`. Hold defaults to 600 ms. [Tooltips](../reading/tooltips.md) |
| `options.math.macros` | KaTeX macro map. Use doubled backslashes in JS string literals, for example `'\\R': '\\mathbb{R}'`. [Math](../reading/math.md) |
| `options.citations.entries` | Map of citation keys to strings or structured entries. [Citations](../reading/citations.md) |
| `options.references` | `{equations?: 'all' \| 'labeled'}`. `all` makes every eligible display equation count. The default counts labeled or explicitly opted-in display equations. [References](../reading/references.md) |
| `options.shortcuts` | Map shortcut IDs to key strings or `null` to disable. Page entries override site entries by ID. [Keyboard shortcuts](../interact/shortcuts.md) |
| `options[feature].instances[id]` | Instance options by plain host ID, including `mapping`, `transform`, and view-specific options. [Charts](../data/charts.md), [playback](../data/chart-playback.md), [results](../data/results-tables.md), [scenarios](../interact/scenarios.md), [matrix](../data/matrix.md). |
| `selectionGroups` | Named group options `{initial?: string \| null, persist?: boolean}`. Site and page definitions merge by group and field. [Linked selection](../interact/linked-highlighting.md) |
| `parameterScopes` | Named maps of parameter definitions. Site and page entries merge by scope, parameter, and field. Named charts and results can bind `select` and `multiselect` values through their instance filters. [Parameters](../interact/parameters.md) |
| `sources` | Named maps of `{recordKey?, fields?}`. Site and page entries merge by source and field. Fields share labels, units, precision, intervals, and ordered categories across views and choices. [Source declarations](../data/data-blocks.md#source-declarations) |
| `assets.search` | `{output, include?}`. Both paths use the site root. `include` is an array replacing the default page list for generation. Page `options.search.index` can override the output with a page-relative path or clear with `null`. [Search index](../tools/search-index.md) |
| `assets.data` | Map of source names to `{source, output, type?}` for generation. Paths use the site root. `source` identifies the raw input for generation. The entry uses `output` to load wrapped scripts before setup if `data` is enabled. [Data wrappers](../tools/file-wrapper.md) |

- `pages[].path`, `glossaryPage`, and all paths in `assets` resolve from `root`. An inline manifest uses its page's location as the manifest location. Invalid roots report `manifest-root` and fall back to the manifest folder on the page. Asset tools and export preparation reject invalid roots. HTML URLs such as the manifest script's `src` still resolve from the page.
- Set `mode: "presentation"` in a deck's page JSON or `mode: "infographic"` in a poster's. List them with reading pages in `pages`. Page mode defaults to `reading`; another value → `page-mode`. Feature profiles and choices apply in every mode; both fixed-canvas modes enable `grid` unless `features` names it. [Presentation pages](../layout/presentation.md) · [Infographic pages](../layout/infographic.md)
- Assign explicit IDs to headings linked across pages if their text may change. Build the search index again after page or manifest changes that affect indexed content or paths.
- Root `sectionColors.default` is `blue`. Unknown colours and malformed entries warn in the console and are ignored.
- Diagnostics: `page-config` (page JSON not `type="application/json"` or not an object; ignored), `page-config-count` (more than one `script[data-op-page]`; first wins), `profile`, `features`, `feature-choice` ([include order](include-order.md#diagnostics)), `theme-mode` (invalid `options.theme.mode`), `feature-option` (non-object or invalid entry in a keyed option map such as `roles.colors`, `tags.glossary`, `tooltips.terms`, `math.macros`), `asset-path` (search or data path not local to the site), `data-wrapper` (wrapper loaded but did not register its name).
- Set each page entry's title to match its first `h1`. It supplies an empty browser title, and the site name completes it as `Page · Site`. OffPrint reports `page-title-mismatch` when the heading and manifest title differ. A group title supplies its pages' header eyebrow unless the header has an authored eyebrow or `data-op-no-eyebrow`.

[Navigation](../layout/navigation.md) · [Core source](../../js/core.js)
