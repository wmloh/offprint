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
        glossary.html                glossaryPage, listed last by default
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
- Copy `site.template.js` to `assets/site.js`. Its `"root": ".."` sets the base for the page tree, glossary, and asset paths. Use paths such as `pages/<group>/<page>.html` and `assets/data/runs.csv`. Keep each HTML script or stylesheet URL relative to the page.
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
  <title>Page</title>
  <link rel="stylesheet" href="../../../../offprint/offprint.css">
  <link rel="stylesheet" href="../../assets/site.css">          <!-- optional -->
  <script src="../../assets/site.js" data-op-site></script>
  <script src="../../../../offprint/offprint.js"></script>
  <script src="../../assets/scripts/name.js"></script>          <!-- optional, after entry -->
</head>
<body>
  <main class="op-page">
    <header><h1>Page</h1><p>Lead.</p></header>
    …
  </main>
</body>
</html>
```

- Head order is fixed: stylesheets → manifest → page JSON → entry → author scripts. [Include order](setup/include-order.md)
- Use the same title for the manifest page entry and its `h1`. OffPrint builds the sidebar, inserts the group eyebrow, and appends the site title to the browser title. Author an eyebrow to override the group name, or set `data-op-no-eyebrow` on the header to omit it. [Navigation](layout/navigation.md)
- Use one `h1` per reading page, `h2` for sections with margin lines, and `h3`/`h4` below them. Assign section-line colours by topic in the page group's `sectionColors`. [Section lines](layout/sections.md)

## Configuration

- Put settings used by two or more pages in `site.js`, including shared feature overrides, `options.roles`, `options.tags`, `options.tooltips.terms`, `options.citations.entries`, `options.math.macros`, `options.shortcuts`, `selectionGroups`, `parameterScopes`, `sources`, and `assets`. [Manifest](setup/manifest.md)
- Page JSON holds page-specific feature overrides and options. Add `"mode": "presentation"` there for a fixed-canvas deck, or `"mode": "infographic"` for a one-canvas poster, in a mixed site. [Presentation pages](layout/presentation.md) · [Infographic pages](layout/infographic.md)
- Decks: arrange slides with `data-op-slide-layout="title"` or a grid preset or map, name step targets with `data-op-slide-group`, and order them in `data-op-slide-steps`. Size text with `.op-lead`, `.op-claim`, the slide type-scale tokens, and `data-op-slide-style="bold"` on `main` for large type; mark the key card with `data-op-color` on `.op-content-card`; wrap groups that replace each other in `.op-stack`. Use grids and `.op-stat` tiles on reading pages too instead of custom layout CSS. [Presentation type scale](layout/presentation.md#type-scale) · [Grids and stat tiles](layout/grid.md)
- Infographics: write `data-op-tour` steps as tile keys only; a key on another canvas zooms there and back. Write `canvas-id:key` only for a key that several canvases share, and keep each step's keys on one canvas. [Glow and tour](layout/infographic.md#glow-and-tour)
- The manifest is strict JSON inside one `window.OffPrintSite = {…};` assignment: no comments, trailing commas, or expressions.
- Register every page in `pages`. An unlisted page is missing from navigation, prev/next links, search, and export page pickers.

## Features

- Keep the default `reading` profile unless the page needs a smaller starting set. OffPrint detects features and their dependencies from authored markup and configuration in either profile.
- Use `features` for opt-outs and dependencies that only author scripts use. Add a shared override to the manifest or a local override to page JSON. OffPrint reports when page markup needs an opted-out feature. [Include order](setup/include-order.md)

### Charts and diagrams

- Choose the shipped OffPrint chart or diagram that best answers the reader’s question, including for static evidence. Find its reference in [LIB_MAP.tsv](LIB_MAP.tsv) and adapt the example. [Chart and diagram chooser](../templates/reading-patterns.html#chart-choice)
- Use [timeline](diagram/timelines.md) for dated or numeric events and spans. Adapt event labels, lanes, and keyed details. Use [Gantt](diagram/gantt.md) for task schedules with dependencies or progress, and a [line chart](data/charts.md) for measured values over time.
- Use [pipeline](diagram/pipelines.md) for connected stages, branches, and merges. Adapt the block fields, direction, routing, and edge labels. Use a [Sankey](data/chart-sankey.md) when the width of each flow should encode a quantity.
- Use documented options, mappings, tokens, and add-ons to close gaps. Keep the built-in component and its authored fallback when adapting the visual. Custom SVG, canvas, HTML/CSS, and third-party renderers must not duplicate a shipped chart or diagram. Follow the ladder below for a genuine capability gap.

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

- Order of preference: semantic classes and text roles (`.op-eyebrow`, `.op-fields`, `.op-lead`, `.op-claim`, callouts, tags), then `data-op-role` or `data-op-color`, then token overrides, then rules in `site.css`. [Tokens](layout/tokens.md) · [Roles](layout/roles.md) · [Text roles](layout/text-roles.md)
- Restyle by overriding tokens on `:root` or a wrapper. Set `-light`/`-dark` inputs where a token has them. A wrapper's `style=""` may hold known `--op-*` overrides only; anything else reports `inline-style` or `unknown-token`. [Block overrides](layout/tokens.md#block-overrides)
- Keep a block in one theme with `data-op-theme="light"` or `"dark"` on it, not hard-coded colours or `--op-bg`/`--op-text` overrides. [Pinned blocks](layout/theme.md#pinned-blocks)
- One author stylesheet, `assets/site.css`. Its rules use token variables only (`var(--op-…)`): no literal colours, fonts, font sizes, or spacing. Do not restyle `.op-*` internals. Do not use `<style>` blocks.
- Reserve accent colours for a small set of site-wide meanings. Define a role with a tip and reuse it across prose, tags, callouts, SVG, and legends. Tags with the same purpose can share a colour. Use explicit labels or grouping to distinguish them.
- Check both themes. Size layouts for a 1920×1080 viewport, and confirm they still work in the narrow layout.

### Visual composition

- Start with OffPrint’s reading styles. Decide what readers should notice first, then give that content the strongest emphasis. Use short, descriptive headings and lead each section with its main point so readers can scan for what they need.
- Let heading size show the structure. Open a section or slide with one `.op-lead` paragraph and state a recommendation or question as one `.op-claim`. Use bold for key words or action labels, and keep secondary labels subdued but readable. Keep labels and captions close to what they describe, give related items a consistent look, and leave more space between topics than within them.
- Keep section backgrounds neutral so accent colours can draw attention to specific content. Let OffPrint’s headings and section lines mark section boundaries. Reserve tinted backgrounds for small elements such as callouts and tags.
- Use infographic tiles in regular reading pages to organize short, related blocks side by side and give key points more emphasis than surrounding prose. Vary the treatment where it helps readers scan or compare. Use short Markdown-formatted text, small graphs such as sparklines, or horizontal pill bars for comparisons and progress. Keep full charts and interactive card panels in their own page sections, outside the tiles. [Grids and stat tiles](layout/grid.md)
- When a diagram, chart, or example makes a long explanation easier to grasp, lead with it and state the takeaway briefly. Keep essential context and caveats visible beside the visual.
- Prefer [card panels](interact/card-panels.md) for options, cases, or steps with details readers can explore in any order. Enable `cards` and write one headed `section[data-op-card]` per option. Keep the main takeaway visible above the panel. [Working pattern](../templates/reading-patterns.html#card-panel)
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

- Use a direct fallback table as the source for tabular chart readings. Put chart options in adjacent direct JSON, with no `series` or `data`. Use `data-op-key` on series headers and keyed readings, `data-op-marked` on the first cell of a marked category, and `data-op-value` for raw readings or gaps under formatted text. Date-only x cells on time axes mean midnight UTC. Keep rich point data such as interval bounds in JSON and resolve any diagnostic that identifies a differing fallback cell. [SVG charts](data/charts.md)
- Static data is fixed once written. Dynamic data is produced by an external process. Pages never load raw files directly, because `file://` blocks fetches. Pages load only the wrappers in `generated/`. [Data wrappers](tools/file-wrapper.md) · [Named sources](data/data-blocks.md)
- Put reusable keys, labels, units, digits, interval fields, and category order under `sources`. Name fields in each view's mapping and write an override only when the view needs a different value. Derive choice parameters with `choices: {source, field}`. Keep visible headers and controls in static fallbacks. [Source declarations](data/data-blocks.md#source-declarations)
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
    raise SystemExit(main(site / 'assets/site.js'))
```

- Refresh is all-or-nothing: one invalid data entry or blocked index blocks every output. Search needs Node.js; without it data still refreshes and the run exits 1. Prefer CSV, TSV, JSON, XML, or Markdown for dynamic sources; YAML needs PyYAML. Never hand-edit `generated/`.
- One source, many views: bind charts, results tables, matrices, and data views to the source name. Do not duplicate data across pages of a site. Filter with `filter`/`where` or a named transform instead of creating derived copies.

## Content conventions

- Add an inline hover/focus tooltip where readers first encounter an unfamiliar acronym, metric, or technical term. Wrap just the term. For a local definition, use `<span data-op-tip="Short definition." data-op-tip-tags="Measure">term</span>` and register `Measure` in `options.tags.glossary`. For recurring terms, define them once in the manifest under `options.tooltips.terms` with a `tags` array and mark their uses with `data-op-term`. Use `OffPrint.util.hint(el, text)` for custom icon buttons. [Tooltips](reading/tooltips.md)
- Give each tag meaning a consistent colour. Set `data-op-role` with a role from `options.roles.colors`, or use a named palette colour such as `data-op-color="blue"` for a local case. Use distinct colours for distinct meanings and keep the labels explicit. Every `.op-tag` needs a tooltip and a class assigned by its registered label or `data-op-tag-class`. Give glossary tag entries a `color` or `role` in `options.tags.glossary`. [Tags](reading/tags.md)
- References and citations: give figures, tables, and equations IDs and captions, and link with reference markup instead of typing "Figure 3". Cite manifest keys. [Cross-references](reading/references.md) · [Citations](reading/citations.md)
- Give an explicit `id` to any heading that another page links to. Formulas use `.op-math` with shared macros.
- Keep content visible by default. Avoid collapsible disclosures (`<details>` and accordions) for ordinary prose, methods, evidence, and caveats. Use headings and short paragraphs on the page, or link to a dedicated section or page for longer supplementary material. Use [sidenotes](reading/sidenotes.md) for brief side remarks.
- Use [peek bubbles](reading/peek-bubbles.md) sparingly for a single optional aside. Aim for one or two short sentences that fit without internal scrolling. Put longer explanations, tables, figures, and multi-step instructions in visible sections or on a linked page.
- Quizzes: one stack per file, stable quiz and question `id`s, consistent `group:value` tags (they drive the score-by-tag views), at most 8 shown questions per quiz (`draw` for banks), and a short no-script `<p>` that does not reveal answers. [Quizzes](interact/quiz.md)
- Interactive views: give linked hosts stable IDs and explicit keys. Independent cards, figure steps, tabs, and worked-example steps can derive keys from labels. Use one selection group or parameter scope per linked concept and name it for the concept.

## Naming

- Files and folders: lowercase-hyphen. Source, role, scope, group, and instance IDs: lowercase-hyphen nouns that are stable over time (`eval-runs`, `split`). Keep each ID identical everywhere it appears.
- Glossary tag labels and tag class labels: Title Case, short, and unique across the site.

## Export (hard requirement)

Every page must work in both **Reader** and **Interactive** standalone export. [Export](setup/export.md)

- Resources must be local, relative, and inside the site root. Remote media is dropped, and video keeps only its poster.
- Load data through wrappers or inline sources, never from runtime file reads.
- Author scripts use only the lifecycle API. Declare their extra files with `data-op-export-dependencies` and `data-op-export-resources`, and read them through `OffPrintExportFiles` in export. Startup errors fall back to the Reader capture, so treat a fallback as a bug.

## Anti-patterns

- Native `title` tooltips, untagged tips (red underline), unclassified tags (dashed outline), and a row of neutral tags for distinct meanings.
- Literal hex, rgb, or px values in page markup or `site.css`, `<style>` blocks, and inline styles other than `--op-*` token overrides.
- Light or dark sample panels built from fixed fills or swapped tokens instead of a pinned `data-op-theme`.
- Custom lead, claim, callout-card, slide type-size, or overlap (`grid-area`) rules in `site.css` where `.op-lead`, `.op-claim`, card accents, slide tokens, or `.op-stack` apply.
- Hand-built tabs, accordions, modals, tooltips, charts, diagrams, sortable tables, quizzes, or scroll animations.
- `fetch`, ES modules, CDN links, `file://`, absolute or drive paths, and wrong-case paths.
- Edits inside `offprint/`. Use of `OffPrint._*` internals. Hand-edited `generated/` files.
- Shared options duplicated in page JSON, and data duplicated across pages.
- Redundant feature enablements for components already present in the page markup.
- Content that is empty or broken without script.

## Pre-ship checklist

- Main text, methods, evidence, and caveats are visible on the page. Each peek bubble is brief and optional.
- Charts and diagrams use the closest shipped component and retain their readable fallback.
- Check both themes, the narrow layout, and both standalone export modes.
