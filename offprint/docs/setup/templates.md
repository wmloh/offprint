# Page templates

Copyable, comment-heavy pages in [`templates/`](../../templates/) that show how to organize content and use features for visual hierarchy. Start every new page from the matching skeleton; swap sections from its pattern catalogue. Comments in each file explain the job, hierarchy, layout, and steps of every block; keep them while drafting, delete them before shipping if you like.

| File | Mode | Contents |
| --- | --- | --- |
| `reading.html` | reading | Results report: answer-first header (lead claim, fields, stat tiles), claim-led evidence sections (annotated line, interval split view, stat pairs), visible method, explorable results table, limits and next steps |
| `reading-patterns.html` | reading | Guide header, key numbers + chart map, compare options, process list, timeline, interactive card panel, brief inline help and peek bubble, warning, linked exploration, IMRaD order, chart and diagram chooser, checklist |
| `deck.html` | presentation | Assertion–evidence decision deck: title claim, decision, metrics, claim + chart + zoom, interval split, walk-through build, quality pairs, options, the ask, backup detail region |
| `deck-patterns.html` | presentation | Agenda stagger, divider, one big number, prompt → answer in a stack, compare in turn, spotlight table, pipeline evidence, billboard claim, bento status, quote, recap |
| `infographic.html` | infographic | Billboard-centred poster: banner, central finding, stat tiles, method and evidence portals into child canvases, 10-step tour |
| `infographic-patterns.html` | infographic | Gallery root of portal cards into IMRaD, pitch, bento, KPI strip, process (three levels), and compare canvases |

## Copying

- Templates link `../offprint.css` and `../offprint.js` from `templates/`. In a site page (`<site>/pages/<group>/`), use the library path from [Authoring](../AUTHORING.md#page-skeleton) and add `script[data-op-site]` before the page JSON. With `"root": ".."` in `assets/site.js`, register the page as `pages/<group>/<page>.html`.
- Match the manifest page title to the page's `h1`. OffPrint supplies the sidebar, the group eyebrow, and the site suffix in the browser title. Keep any authored eyebrow that carries information specific to the page.
- Move page-JSON `options` used by several pages (roles, glossary tags, terms) to the manifest. Keep the component markup that lets OffPrint detect its features.
- Data is fictional (a help-desk pilot); replace all words and numbers but keep the structure. No `<style>`; inline `style` holds `--op-*` token overrides only (per-slide accent: `style="--op-slide-accent: …"`); pin a slide or card with `data-op-theme`; other tweaks go in `assets/site.css` with tokens.
- Enclosure uses `.op-content-card` ([grid](../layout/grid.md#content-card)), with a `data-op-color` accent on the one card a slide is about; pictograms are inline SVG with `stroke="currentColor"`, `data-op-color` on the `svg`, `aria-hidden="true"` beside text that carries the meaning.

## Shared hierarchy rules

- Decide the one thing readers must notice first; give it the strongest signal and keep neighbours quiet. Signal ladder: loud (callouts, tags, shading, accents) rarely; strong (headings, charts, tables, tiles) a few per view; medium (eyebrows, fields, bold, links) freely; quiet (text, notes, bubbles, tooltips) everywhere else.
- Colour carries meaning: site roles or one accent per slide/canvas; claim series in accent, context gray. Same measure → same scale and units across views; bars from zero; fallback tables kept.
- Numbers need context: label, unit, comparison or target, change in words (Few). 3–5 stat tiles per view.
- Keep essential context visible and avoid disclosures by default. Reserve peek bubbles for brief optional asides. Use sections, backup slides, or child canvases for longer supporting material. [Content conventions](../AUTHORING.md#content-conventions)
- Copy and adapt the shipped chart or diagram that answers the reader’s question. Use the timeline for events on an axis and the pipeline for connected stages. [Chart and diagram chooser](../../templates/reading-patterns.html#chart-choice) · [Chart and diagram conventions](../AUTHORING.md#charts-and-diagrams)
- Run the squint test (focus mode) or glance test (3 s per slide, Duarte); check both themes, Reader export, and the 1080p budget.

## Per mode

- Reading: answer first (BLUF). Header = lead claim with bold number, fields (decision, data, limits), stat row. h2 = short label (outline, search); first sentence under it = claim (NN/g layer-cake scanning). One figure per claim; caption says what to notice. ≤ 1 callout per section, never beside a chart. Guided evidence, then reader-driven exploration last (Segel and Heer martini glass).
- Presentation: every headline a full-sentence claim, ≤ 2 lines; body is evidence, ≤ ~30 words (Alley assertion–evidence; recall gains reported, replications mixed). One `.op-lead` under a headline at most; questions and recommendations in cards as `.op-claim`. Build most slides in speaking order: one idea per Next, dim covered points, focus or zoom what you are discussing (Mayer segmenting and signaling). Slides must read correctly at rest (page view, print, Reader). End on the ask; backups static.
- Infographic: one plain-language finding in the centre (#betterposter; anecdotal support), banner title = finding. ≤ 25 words in the claim, ≤ 40 per tile, ≤ 6 tiles per canvas; depth in portal child canvases with their own claim headlines; ≤ 3 levels. Tour: one glow per idea, tile keys only (they route to their canvas). Poster eye-tracking: designed scan paths are often not followed; viewers dwell on intro and conclusion. Recognizable pictograms and titles aid recall (Borkin et al.), but memorable is not the same as clear.

[Authoring](../AUTHORING.md) · [Presentation](../layout/presentation.md) · [Infographic](../layout/infographic.md) · [Grid](../layout/grid.md)
