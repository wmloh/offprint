# Authoring conventions

Recommended structure and conventions for agents building OffPrint sites (documentation, reports, experiment-results viewers, or a mix). Not enforced; they keep pages exportable, consistent, and maintainable. Read the feature's reference via [LIB_MAP.tsv](LIB_MAP.tsv) before writing markup.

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

- Root, URL, nesting, and export rules: [Site structure](setup/site-structure.md). Manifest `root` and paths: [Site manifest](setup/manifest.md).
- One site per reader-facing unit that needs its own navigation, search, and export: a guide, a report, one experiment's viewer. Put experiments in one site, one group each, when readers compare them or share sources, terms, roles, selection groups, or parameter scopes; these are per manifest.
- Grouping folders above sites are plain folders, not sites. Per-site copies of small common files instead of links outside the root. Do not rely on links to another site's pages.
- Pipelines write dynamic sources into `<site>/assets/data/`, directly or as a copy step; raw run directories stay outside sites.
- The skeleton below is for `pages/<group>/<page>.html`. From a site-root page such as `index.html`, use `../../offprint/` and `assets/`. One more `../` to the library per grouping level under `sites/`.
- Mirror manifest groups in `pages/<group>/`. Stable lowercase-hyphen file and site folder names: export routes, search paths, and cross-page anchors depend on them.

## Page skeleton

Start each page from the matching annotated skeleton in `templates/` (reading, deck, or infographic, each with a pattern catalogue); they apply the [hierarchy rules](setup/templates.md#shared-hierarchy-rules).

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
- Same title for the manifest page entry and its `h1`; no authored sidebar, group eyebrow, or site title suffix (OffPrint fills them). [Navigation](layout/navigation.md)
- One `h1` per reading page, `h2` for sections with margin lines, `h3`/`h4` below. Section-line colours by topic in the group's `sectionColors`. [Section lines](layout/sections.md)

## Configuration

- Settings used by two or more pages go in `site.js`: shared feature overrides, `options.roles`, `options.tags`, `options.tooltips.terms`, `options.citations.entries`, `options.math.macros`, `options.shortcuts`, `selectionGroups`, `parameterScopes`, `sources`, `assets`. Keep the manifest strict JSON. [Manifest](setup/manifest.md)
- Page JSON holds page-specific overrides and options, including `"mode": "presentation"` (deck) or `"infographic"` (poster) in a mixed site. [Presentation pages](layout/presentation.md) · [Infographic pages](layout/infographic.md)
- Decks: title layout or grid preset or map per slide; `data-op-slide-group` targets ordered in `data-op-slide-steps`. Text size from `.op-lead`, `.op-claim`, slide type-scale tokens, and `data-op-slide-style="bold"`; key card via `data-op-color` on `.op-content-card`; groups that replace each other in `.op-stack`. Grids and `.op-stat` tiles on reading pages too, not custom layout CSS. [Presentation type scale](layout/presentation.md#type-scale) · [Grids and stat tiles](layout/grid.md)
- Infographics: `data-op-tour` steps as bare tile keys; `canvas-id:key` only for a key several canvases share. [Glow and tour](layout/infographic.md#glow-and-tour)
- Register every page in `pages`. An unlisted page is missing from navigation, prev/next links, search, and export page pickers.

## Features

- Keep the default `reading` profile unless the page needs a smaller starting set. OffPrint detects features and their dependencies from authored markup and configuration in either profile.
- Use `features` for opt-outs and dependencies that only author scripts use. Add a shared override to the manifest or a local override to page JSON. OffPrint reports when page markup needs an opted-out feature. [Include order](setup/include-order.md)

### Charts and diagrams

- Choose the shipped OffPrint chart or diagram that best answers the reader’s question, including for static evidence. Find its reference in [LIB_MAP.tsv](LIB_MAP.tsv) and adapt the example. [Chart and diagram chooser](../templates/reading-patterns.html#chart-choice)
- Use [timeline](diagram/timelines.md) for dated or numeric events and spans. Adapt event labels, lanes, and keyed details. Use [Gantt](diagram/gantt.md) for task schedules with dependencies or progress, and a [line chart](data/charts.md) for measured values over time.
- Use [pipeline](diagram/pipelines.md) for connected stages, branches, and merges. Adapt the block fields, direction, routing, and edge labels. Use a [Sankey](data/chart-sankey.md) when the width of each flow should encode a quantity.
- ML architecture figures (Transformer, U-Net, ViT, diffusion, and similar) are pipelines, never custom SVG: `data-op-pipe-style="paper"` + `data-op-route="orthogonal"` ([paper preset](diagram/pipelines.md#style-tokens-and-paper-preset)); repeated layers as [groups](diagram/pipelines.md#groups) with `data-op-repeat`; ⊕/⊗/concat/softmax [operators](diagram/pipelines.md#operators-shapes-and-marks), trapezoid/stack/box3d shapes, frozen/trainable marks; residuals as [skip links](diagram/pipelines.md#routing-skips-and-line-targets), tensor shapes as end labels; row pins for U-shapes. Split large models into lettered [sub-figures](reading/references.md) (overview + close-up). Readers save PNGs from [figure zoom](interact/figure-zoom.md).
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
- Restyle by overriding tokens on `:root` or a wrapper, setting `-light`/`-dark` inputs where a token has them. Inline `style` holds known `--op-*` overrides only. [Block overrides](layout/tokens.md#block-overrides)
- Keep a block in one theme with `data-op-theme="light"` or `"dark"`, not hard-coded colours or `--op-bg`/`--op-text` overrides. [Pinned blocks](layout/theme.md#pinned-blocks)
- One author stylesheet, `assets/site.css`, using token variables only (`var(--op-…)`): no literal colours, fonts, font sizes, or spacing, and no restyled `.op-*` internals.
- Reserve accent colours for a small set of site-wide meanings. Define a role with a tip and reuse it across prose, tags, callouts, SVG, and legends. Tags with the same purpose can share a colour. Use explicit labels or grouping to distinguish them.
- Check both themes. Size layouts for a 1920×1080 viewport, and confirm they still work in the narrow layout.

### Visual composition

- Start with OffPrint’s reading styles. Decide what readers should notice first, then give that content the strongest emphasis. Use short, descriptive headings and lead each section with its main point so readers can scan for what they need.
- Let heading size show the structure. Open a section or slide with one `.op-lead` paragraph and state a recommendation or question as one `.op-claim`. Use bold for key words or action labels, and keep secondary labels subdued but readable. Keep labels and captions close to what they describe, give related items a consistent look, and leave more space between topics than within them.
- Keep section backgrounds neutral so accent colours can draw attention to specific content. Let OffPrint’s headings and section lines mark section boundaries. Reserve tinted backgrounds for small elements such as callouts and tags.
- Use infographic tiles in regular reading pages to organize short, related blocks side by side and give key points more emphasis than surrounding prose. Vary the treatment where it helps readers scan or compare. Use short Markdown-formatted text, small graphs such as sparklines, or horizontal pill bars for comparisons and progress. Keep full charts and interactive card panels in their own page sections, outside the tiles. Size tiles to their content: put short tiles together in one `.op-tiles` row, not in full-width grid presets. [Tile sizing](layout/grid.md#tile-sizing)
- When a diagram, chart, or example makes a long explanation easier to grasp, lead with it and state the takeaway briefly. Keep essential context and caveats visible beside the visual.
- Prefer [card panels](interact/card-panels.md) for options, cases, or steps with details readers can explore in any order: one headed `section[data-op-card]` per option. Keep the main takeaway visible above the panel. [Working pattern](../templates/reading-patterns.html#card-panel)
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

- Tabular chart readings live in the direct fallback table, with options only in adjacent JSON (no `series` or `data`); rich point data such as interval bounds stays in JSON. Resolve any table mismatch diagnostic. [Table data](data/charts.md)
- Static data is fixed once written; dynamic data comes from an external process. Pages load only the wrappers in `generated/`, never raw files (`file://` blocks fetches). [Data wrappers](tools/file-wrapper.md) · [Named sources](data/data-blocks.md)
- Reusable keys, labels, units, digits, interval fields, and category order go under `sources`. Views name fields and override only where they differ; choice parameters use `choices: {source, field}`. Visible headers and controls stay in static fallbacks. [Source declarations](data/data-blocks.md#source-declarations)
- The pipeline overwrites the same file names in `assets/data/` each run. Field names, types, and keys are a contract with the pages: renames are breaking, value changes are fine.
- Every site ships its own `refresh-assets.py` at its root, with `LIBRARY` set to its relative path to `offprint/`. [Terminal refresh](tools/refresh-assets.md)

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

- Prefer CSV, TSV, JSON, XML, or Markdown for dynamic sources (YAML needs PyYAML at refresh). Never hand-edit `generated/`.
- One source, many views: bind charts, results tables, matrices, and data views to the source name, never duplicating data across pages. Filter with `filter`/`where` or a named transform, not derived copies.

## Content conventions

- Tooltip each unfamiliar acronym, metric, or technical term at first use, wrapping just the term: local `data-op-tip` with `data-op-tip-tags`, or a recurring manifest term marked with `data-op-term`. `OffPrint.util.hint(el, text)` for custom icon buttons. [Tooltips](reading/tooltips.md)
- One consistent colour per tag meaning: `data-op-role` for site meanings, a named `data-op-color` for a local case, and a `color` or `role` on glossary tag entries. Distinct colours for distinct meanings, with explicit labels; every tag classified and tipped. [Tags](reading/tags.md)
- Figures, tables, and equations get IDs and captions and are linked with reference markup, never typed "Figure 3". Multi-panel figures nest one captioned `figure` per panel for (a), (b) labels and `Figure 2(a)` links. Cite manifest keys. [Cross-references](reading/references.md) · [Citations](reading/citations.md)
- Explicit `id` on any heading another page links to, so changed text keeps the link. Formulas use `.op-math` with shared macros.
- Content visible by default: no `<details>` or accordions for ordinary prose, methods, evidence, or caveats. Longer supplementary material goes in its own section or page; brief side remarks in [sidenotes](reading/sidenotes.md).
- [Peek bubbles](reading/peek-bubbles.md) sparingly, for one optional aside of one or two short sentences that fits without internal scrolling.
- Quizzes: one stack per file, stable quiz and question `id`s, consistent `group:value` tags (they drive the score-by-tag views), at most 8 shown questions per quiz (`draw` for banks), and a short no-script `<p>` that does not reveal answers. [Quizzes](interact/quiz.md)
- Interactive views: give linked hosts stable IDs and explicit keys. Independent cards, figure steps, tabs, and worked-example steps can derive keys from labels. Use one selection group or parameter scope per linked concept and name it for the concept.

## Naming

- Files and folders: lowercase-hyphen. Source, role, scope, group, and instance IDs: lowercase-hyphen nouns that are stable over time (`eval-runs`, `split`). Keep each ID identical everywhere it appears.
- Glossary tag labels and tag class labels: Title Case, short, and unique across the site.

## Export (hard requirement)

Every page must work in both **Reader** and **Interactive** standalone export. [Export](setup/export.md)

- Resources follow the [site structure](setup/site-structure.md) rules; data comes from wrappers or inline sources.
- Author scripts use only the lifecycle API and declare and read their extra files as in [local author scripts](setup/export.md#local-author-scripts). Treat a Reader fallback in Interactive export as a bug.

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
