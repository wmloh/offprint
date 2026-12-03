# Authoring conventions

Recommended structure and conventions for agents building OffPrint sites: documentation, reports, experiment-results viewers, or any mix in one project. Not enforced, but following them keeps pages exportable, consistent, and easy to maintain. Find feature references through [LIB_MAP.tsv](LIB_MAP.tsv), and read the relevant reference before writing markup.

## Project layout

A project keeps one shared library copy in `showcase/offprint/` and one or more **sites** in `showcase/sites/`. Keep project code, pipelines, and raw run outputs outside `showcase/`. A site is a self-contained root with exactly one manifest, its own navigation, search, glossary, and export. Names in `<…>` are placeholders.

```text
<project>/
  showcase/
    offprint/                        shared library copy, kept as shipped
    sites/
      <site>/                        e.g. guide/ or sweep-results/ (select this root for export and refresh)
        index.html                   first manifest page
        glossary.html                optional glossaryPage
        refresh-assets.py            site launcher for data wrappers and search index (see Data)
        pages/<group>/<page>.html     one folder per manifest group, one level deep
        assets/
          site.js                    site manifest
          site.css                   optional author stylesheet
          scripts/<name>.js          author scripts (last resort, see Custom code)
          data/                      dynamic or large static named sources
            quizzes/<stack>.json     quiz stacks and banks, one file per stack (see Data)
          generated/                 generated data wrappers and search index
          media/                     local images, SVG, fonts, and video posters
      <other-site>/                  same structure, loading the same ../../offprint/
      <folder>/<site>/               optional grouping folder (add one ../ per level)
```

- Site root holds everything its pages load except `offprint/`. Use only relative URLs. `../` may leave the root only to reach the library. Match path case exactly. [Site structure](setup/site-structure.md)
- One site per reader-facing unit that needs its own navigation, search, and export: a guide, a report, one experiment's viewer. Put experiments in one site, one group each, when readers compare them or they share sources, terms, roles, selection groups, or parameter scopes. Those are per manifest and never cross sites.
- Sites are siblings, never nested: a site root contains no other manifest. Grouping folders above sites are plain folders, not sites.
- Only the library is shared. Stylesheets, scripts, media, data, terms, and citations are per site. Copy a small common file into each site rather than linking outside the root.
- Pipelines write dynamic sources into `<site>/assets/data/`, either directly or as a copy step of the run, because refresh rejects source paths that leave the site root. Keep raw run directories outside sites.
- Relative links to another site's pages work from disk, but export disables them. Do not rely on them for content.
- The skeleton below is for `showcase/sites/<site>/pages/<group>/<page>.html`. From a site-root page such as `index.html`, use `../../offprint/` for the library and `assets/` for site files. Add one `../` to library paths per grouping level under `sites/`.
- Mirror manifest groups in `pages/<group>/`. Use lowercase hyphenated file and site folder names that are stable, because export routes, search paths, and cross-page anchors depend on them.
- Keep heavy unrelated trees such as `.git`, `node_modules`, raw archives, and pipeline outputs not consumed by pages outside every site root.

## Page skeleton

Start a new page from the matching annotated template in `templates/` (reading, deck, or infographic skeleton, plus a pattern catalogue per mode), which applies the hierarchy rules below. [Page templates](setup/templates.md)

```html
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Page · Site</title>
  <link rel="stylesheet" href="../../../../offprint/offprint.css">
  <link rel="stylesheet" href="../../assets/site.css">          <!-- optional -->
  <script src="../../assets/site.js" data-op-site></script>
  <script type="application/json" data-op-page>{"features": {"chart": true}}</script>  <!-- page-only -->
  <script src="../../../../offprint/offprint.js"></script>
  <script src="../../assets/scripts/name.js"></script>          <!-- optional, after entry -->
</head>
<body>
  <nav class="op-sidebar" aria-label="Site navigation"><div data-op-nav></div></nav>
  <main class="op-page">
    <header><p class="op-eyebrow">Group</p><h1>Page</h1><p>Lead.</p></header>
    …
  </main>
</body>
</html>
```

- Head order is fixed: stylesheets → manifest → page JSON → entry → author scripts. [Include order](setup/include-order.md)
- One `h1` per page. Use `h2` for sections (they get colour cycling and section lines) and `h3`/`h4` below them. Do not skip levels.

## Configuration

- Manifest-first: anything used by two or more pages goes in `site.js`. That includes `features`, `options.roles`, `options.tags`, `options.tooltips.terms`, `options.citations.entries`, `options.math.macros`, `options.shortcuts`, `selectionGroups`, `parameterScopes`, and `assets`. [Manifest](setup/manifest.md)
- Page JSON holds page-specific features and options. Add `"mode": "presentation"` there for a fixed-canvas deck, or `"mode": "infographic"` for a one-canvas poster, in a mixed site. [Presentation pages](layout/presentation.md) · [Infographic pages](layout/infographic.md)
- Decks: arrange slides with `data-op-slide-layout="title"` or a grid preset or map, name step targets with `data-op-slide-group`, and order them in `data-op-slide-steps`. Use grids and `.op-stat` tiles on reading pages too instead of custom layout CSS. [Grids and stat tiles](layout/grid.md)
- The manifest is strict JSON inside one `window.OffPrintSite = {…};` assignment: no comments, trailing commas, or expressions.
- Register every page in `pages`. An unlisted page is missing from navigation, prev/next links, search, and export page pickers.

## Features

- Keep the default `reading` profile and turn on only the features in use. Enable a feature in the manifest if several pages use it, or in page JSON if only one does. Use `profile: "none"` only for a documented reason.
- Enable dependencies explicitly when the reference names them, for example `data` with named-source charts or `parameters` for scoped filters. Never disable a feature that another enabled feature needs. [Include order](setup/include-order.md)

## Custom code ladder

Take the first rung that works. Moving down a rung requires that every rung above it has failed.

1. Markup: `data-op-*` attributes and `.op-*` classes from the feature references.
2. Options: manifest or page JSON, including instance options, `mapping`, `filter`, selection groups, and parameter scopes.
3. Composition: combine existing features through selection groups, parameters, step sequences, detail panes, and data transforms.
4. Extension API: `OffPrint.setup` + `OffPrint.register`, `OffPrint.data.defineTransform`, `OffPrint.chart.addon`, `OffPrint.quiz.defineType`, and controllers and events read in `ready`. [Extension API](extend/api.md)
5. A plain author script, as a last resort. Start the file with a one-line comment that names the gap and why rungs 1–4 failed.

- Never re-implement a shipped feature such as tabs, tooltips, dropdowns, dialogs, charts, tables, steppers, quizzes, reveals, or zoom. If a feature almost fits, use its options or an add-on.
- Author scripts are ordered classic `<script src>` files in `assets/scripts/`. Do not use modules, `async`, `fetch`/XHR, or CDNs. Use only public, non-underscore APIs. Keep authored HTML fallbacks readable without script.
- Name each file after its feature (`assets/scripts/<feature>.js`). Use the same ID in `OffPrint.register('<feature>', …)`.

## Styling

- Order of preference: semantic classes and text roles (`.op-eyebrow`, `.op-fields`, callouts, tags), then `data-op-role` or `data-op-color`, then token overrides, then rules in `site.css`. [Tokens](layout/tokens.md) · [Roles](layout/roles.md) · [Text roles](layout/text-roles.md)
- Restyle by overriding tokens on `:root` or a wrapper. Set `-light`/`-dark` inputs where a token has them.
- One author stylesheet, `assets/site.css`. Its rules use token variables only (`var(--op-…)`): no literal colours, fonts, font sizes, or spacing. Do not restyle `.op-*` internals. Do not use `<style>` blocks or style-bearing `style=""` attributes in pages.
- Reserve accent colours for a small set of site-wide meanings. Define a role with a tip and reuse it across prose, tags, callouts, SVG, and legends. Tags with the same purpose can share a colour. Use explicit labels or grouping to distinguish them.
- Check both themes. Size layouts for a 1920×1080 viewport, and confirm they still work in the narrow layout.

### Visual composition

- Start with OffPrint’s reading styles. Decide what readers should notice first, then give that content the strongest emphasis. Use short, descriptive headings and lead each section with its main point so readers can scan for what they need.
- Let heading size show the structure. Use bold for key words or action labels, and keep secondary labels subdued but readable. Keep labels and captions close to what they describe, give related items a consistent look, and leave more space between topics than within them.
- Keep section backgrounds neutral so accent colours can draw attention to specific content. Let OffPrint’s headings and section lines mark section boundaries. Reserve tinted backgrounds for small elements such as callouts and tags.
- When a diagram, chart, or example makes a long explanation easier to grasp, lead with it and state the takeaway briefly. Keep essential context and caveats visible beside the visual. Put optional depth in [peek bubbles](reading/peek-bubbles.md) or [sidenotes](reading/sidenotes.md).
- Use an interactive view when readers benefit from comparing cases, exploring data, or working through a process. Use a static visual when the point is visible at a glance. Give readers enough context to know what to look for or try.
- Use motion to explain a change, show a sequence, or provide feedback after an action. Keep nearby elements quiet so the motion is easy to follow.
- Mode specifics (answer-first reading pages, claim headlines and builds on slides, billboard-centred posters with portals) are in [Page templates](setup/templates.md#per-mode).

## Data

| Kind | Where | Form |
| --- | --- | --- |
| Static, ≤ ~100 rows or 10 KB | Inline, next to its view | `<script type="text/csv" data-op-source="name">` (or a TSV, JSON, YAML, XML, or Markdown MIME type), authored tables, or inline specs |
| Static, larger | `assets/data/` | Named source via `assets.data` wrapper |
| Dynamic (changes between runs, e.g. ML results) | `assets/data/` | Named source via `assets.data` wrapper, always |
| Quiz: one short quiz | Inline in its host | `<div data-op-quiz>` with a direct `script[type="application/json"]` |
| Quiz: stacks, banks, or sets edited as content | `assets/data/quizzes/` | JSON or YAML named source via `assets.data` wrapper, `<div data-op-quiz="name">` [Quizzes](interact/quiz.md) |

- Static data is fixed once written. Dynamic data is produced by an external process. Pages never load raw files directly, because `file://` blocks fetches. Pages load only the wrappers in `generated/`. [Data wrappers](tools/file-wrapper.md) · [Named sources](data/data-blocks.md)
- The pipeline overwrites the same file names in `assets/data/` each run. Field names, types, and keys are a contract with the pages, so treat renames as breaking changes. Changing values is fine.
- Every site ships its own `refresh-assets.py` at its root (no arguments, or `--check`). Set `LIBRARY` to the site's relative path to `offprint/`. [Terminal refresh](tools/refresh-assets.md)

```python
#!/usr/bin/env python3
from pathlib import Path
from runpy import run_path
LIBRARY = '../../offprint'
if __name__ == '__main__':
    site = Path(__file__).resolve().parent
    main = run_path(str(site / LIBRARY / 'tools/refresh_assets.py'))['main']
    raise SystemExit(main(site / 'assets/site.js', site_root=site))
```

- Refresh is all-or-nothing: one invalid data entry or blocked index blocks every output. Search needs Node.js; without it data still refreshes and the run exits 1. Prefer CSV, TSV, JSON, XML, or Markdown for dynamic sources; YAML needs PyYAML. Never hand-edit `generated/`.
- One source, many views: bind charts, results tables, matrices, and data views to the source name. Do not duplicate data across pages of a site. Filter with `filter`/`where` or a named transform instead of creating derived copies.

## Content conventions

- Tooltips: use `data-op-tip` with `data-op-tip-tags`, or `data-op-term` backed by `options.tooltips.terms` with `tags`. Define a recurring term once in the manifest. Never use a native `title` attribute; hint custom icon buttons with `OffPrint.util.hint(el, text)`. [Tooltips](reading/tooltips.md)
- Tags: every `.op-tag` has a class (registry label or `data-op-tag-class`) and a tooltip. Circle shapes are reserved for glossary tags. [Tags](reading/tags.md)
- References and citations: give figures, tables, and equations IDs and captions, and link with reference markup instead of typing "Figure 3". Cite manifest keys. [Cross-references](reading/references.md) · [Citations](reading/citations.md)
- Give an explicit `id` to any heading that another page links to. Formulas use `.op-math` with shared macros. Side remarks use sidenotes, and optional depth uses peek bubbles or callouts, not long parentheticals.
- Quizzes: one stack per file, stable quiz and question `id`s, consistent `group:value` tags (they drive the score-by-tag views), at most 8 shown questions per quiz (`draw` for banks), and a short no-script `<p>` that does not reveal answers. [Quizzes](interact/quiz.md)
- Interactive views: give hosts stable IDs and keys. Use one selection group or parameter scope per linked concept, and name each after the concept, not the widget.

## Naming

- Files and folders: lowercase-hyphen. Source, role, scope, group, and instance IDs: lowercase-hyphen nouns that are stable over time (`eval-runs`, `split`). Keep each ID identical everywhere it appears.
- Glossary tag labels and tag class labels: Title Case, short, and unique across the site.

## Export (hard requirement)

Every page must work in both **Reader** and **Interactive** standalone export. [Export](setup/export.md)

- Resources must be local, relative, and inside the site root. Remote media is dropped, and video keeps only its poster.
- Load data through wrappers or inline sources, never from runtime file reads.
- Author scripts use only the lifecycle API. Declare their extra files with `data-op-export-dependencies` and `data-op-export-resources`, and read them through `OffPrintExportFiles` in export. Startup errors fall back to the Reader capture, so treat a fallback as a bug.

## Anti-patterns

- Native `title` tooltips, untagged tips (red underline), unclassified tags (dashed outline).
- Literal hex, rgb, or px values in page markup or `site.css`, `<style>` blocks, and inline colour styles.
- Hand-built tabs, accordions, modals, tooltips, charts, sortable tables, quizzes, or scroll animations.
- `fetch`, ES modules, CDN links, `file://`, absolute or drive paths, and wrong-case paths.
- Edits inside `offprint/`. Use of `OffPrint._*` internals. Hand-edited `generated/` files.
- Shared options duplicated in page JSON, and data duplicated across pages.
- `profile: "none"` or blanket feature enabling without a reason.
- Content that is empty or broken without script.
