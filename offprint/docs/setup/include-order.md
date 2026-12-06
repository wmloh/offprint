# Stylesheet and script order

Head order: optional static `offprint.css` → optional `script[data-op-site]` manifest → optional page JSON → synchronous `offprint.js` → ordered classic author scripts. OffPrint resolves feature assets from its own directory, skips stylesheets and scripts already on the page, and loads each URL once. With `offprint.css` linked, reading-profile styles (`tokens`, `base`, `text`, `sections`, `buttons`, `blocks`, `theme`, `roles`, `tooltip`, `search`, `refs`, `nav`, `notes`, `controls`) are not fetched again.

## Profiles and detection

- `reading` (default) starts with `base`, `blocks`, `theme`, `roles`, `navigation`, `controls`, `tooltips`, `references`, `citations`, `sidenotes`, `search`, `glossary`. `none` starts empty. Precedence: page JSON → entry `data-op-profile` → manifest → `reading`. Unknown value → `profile`.
- Every profile adds features detected at startup, then their dependencies. `base` also adds [section lines](../layout/sections.md) unless `sections: false`.
- Markup detection: each catalog entry's selector, e.g. `[data-op-chart]`, `.op-tabs`, `.op-stat`, `[data-op-tip]`. Detection-only markers: `[data-op-blocks]` (tags and callouts), `[data-op-references]` (numbering).
- Option and manifest detection: `theme` ← `options.theme.mode`; `tooltips` ← `options.tooltips.autoLink: true`; `references` ← `options.references.equations: "all"`; `search` ← page `options.search.index` or manifest `assets.search.output`; `navigation` ← manifest `pages`; `sections` ← manifest `sectionColors`; `controls` ← `options.controls` object; `data` ← `sources`, `[data-op-source]`, a named `[data-op-quiz]`, or a parameter with `choices: {source}`; `selection` ← `selectionGroups` or a parameter or chart spec with `selectionGroup`; `parameters` ← `parameterScopes`, a chart spec `bind`, or a consumer's `filter.fields`.
- Charts: host type, inline spec `type`, or site/page chart options for that host select the type add-on; a layer field or `data-op-<layer>` attribute selects `chart-fits` (`fits`, `residuals`) or `chart-annotations`. Facet matrices with `diagonal: "histogram"` add `chart-histogram`.
- Data views: `data-op-data-view="tree"` or `"markdown"` (or `auto` over a Markdown source) add `tree` or `markdown`; `code` adds the code view.
- `mode: "presentation"` or `"infographic"` adds `grid` unless `features` names it.
- Page-wide tools that also work with ordinary HTML: put `data-op-peek-bubbles` on `<body>`. Charts, diagrams, and pictures activate figure zoom and its tool pill by default (`data-op-no-zoom` opts out; `data-op-zoom` opts in tables and other blocks); `data-op-reveal` activates entrances. Pages without these markers keep native image and disclosure behavior.
- Reader capture and Interactive packaging resolve features per exported page; Interactive pages start exactly the packaged set.

## Overrides and dependencies

- `features.<id>: false` opts out; page choices override manifest choices. Page profile `none` ignores manifest `true` choices and keeps manifest opt-outs.
- `features.<id>: true` for APIs used only from author scripts, e.g. a spec passed to `OffPrint.chart()`. Shared choices go in the manifest, page-specific ones in page JSON.
- Dependencies load first. `blocks` → `tags`, `callouts`. Chart add-ons, `chart-playback`, `scenarios` → `chart`. `data-view`, `dropzone`, `matrix` → `data`. `parameters` → `choices`, `dropdowns`. `cards`, `figure-steps`, diagrams → `detail-pane`. `quiz` → `chart`, `cards`, `choices`, `dropdowns`. `glossary`, `citations` → `tooltips`. `zoom-tools` → `zoom`. Full list: [entry catalog](../../offprint.js).

## Diagnostics

| Code | Cause |
| --- | --- |
| `features` | `features` is not an object. |
| `feature-choice` | Unknown feature ID or non-boolean value. |
| `feature-disabled` | Page content or options need a feature set to `false`. |
| `dependency` | A required feature is disabled or failed; the dependent feature stays off. |
| `asset` | A feature, mode, data wrapper, or `core.js` file failed to load or register. |
| `feature-init` | A module threw during startup. |

[Offline setup](setup.md) · [Manifest](manifest.md)
