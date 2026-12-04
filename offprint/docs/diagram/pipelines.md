# Pipeline diagrams

`pipeline` is detected from `.op-pipeline` (loads `diagram-core` and `detail-pane`). Host `figure.op-pipeline` with a direct `ol.op-pipe-blocks` of `li.op-pipe-block` and optional `li.op-pipe-junction`, `li.op-pipe-op`, and `li.op-pipe-group` items, an optional direct [`.op-detail-pane`](../interact/detail-panes.md), and an optional `figcaption`. Needs at least one block anywhere.

```html
<figure class="op-pipeline" id="flow" data-op-detail-layout="side">
  <ol class="op-pipe-blocks">
    <li class="op-pipe-block" id="ingest" data-op-to="clean check">
      <p class="op-pipe-eyebrow">Stage 1</p>
      <p class="op-pipe-headline">Ingest</p>
      <p class="op-pipe-description">Read raw files.</p>
    </li>
    <li class="op-pipe-block" id="clean" data-op-color="blue">
      <p class="op-pipe-eyebrow"></p>
      <p class="op-pipe-headline">Clean</p>
      <p class="op-pipe-links">Leads to <a class="op-pipe-link" href="#j" data-op-line="dashed">merge</a></p>
    </li>
    <li class="op-pipe-block" id="check" data-op-to="j"><p class="op-pipe-headline">Check</p></li>
    <li class="op-pipe-junction" id="j" data-op-to="report"></li>
    <li class="op-pipe-block" id="report"><p class="op-pipe-headline">Report</p></li>
  </ol>
  <div class="op-detail-pane">
    <div data-op-key="ingest">…</div><div data-op-key="clean">…</div>…
  </div>
</figure>
```

## Blocks and fields

- Structured fields: direct `.op-pipe-eyebrow`, `.op-pipe-headline`, `.op-pipe-description`. Missing, `:empty`, or whitespace-only fields (no media/inputs) get `data-op-pipe-empty` and `display: none`; spacing is a flex gap, so it closes up. Rechecked on DOM mutation.
- Field overrides: `data-op-color`/`data-op-role` tint a field; `hidden` hides it; `style` takes only `--op-*` tokens (other properties report `inline-style`), so use an author stylesheet for anything else.
- Display override: direct `.op-pipe-display` replaces the visual template (fields become visually hidden, stay the accessible text and no-script/print content). Elements with `data-op-slot="eyebrow|headline|description"` inside it receive live copies of that field (IDs stripped); empty field → slot hidden. Display is `aria-hidden`.
- Block keys: `data-op-key`, else the ID. IDs are generated when missing (`<host id>-<n>`); give IDs to link targets. Block `data-op-color`/`data-op-role` tints border, background, and leading edge.
- Size: host `data-op-block-width` (CSS length) or `--op-pipe-block-width` (default 12rem). Blocks in one rank share the tallest height. Per block `data-op-width`, `data-op-height` (CSS length) opt out.
- Position: automatic ranks (longest path; cycles broken at DFS back edges; sources pulled next to their first successor) and half-row cross positions (barycentre ordering, forks/merges centred). Per block `data-op-col` (whole, 1-based rank) and `data-op-row` (1-based, steps of 0.5) pin. Gaps: `--op-pipe-gap-x` (4.5rem), `--op-pipe-gap-y` (1.25rem).
- Host `data-op-direction="right|down"` (default right).

## Style tokens and paper preset

- Host `data-op-pipe-style="paper"`: compact, print-style figures for papers. It only overrides `--op-pipe-*` tokens on the host, so a later stylesheet or the host `style` can still change any of them. Other values report a diagnostic and keep the default style. Works in pinned-theme blocks (colours use `light-dark()`, resolved where used), zoom (the host moves with its attribute), Reader handouts, and Interactive exports.
- Tokens (default → paper):

| Token | Default | Paper | Drives |
| --- | --- | --- | --- |
| `--op-pipe-block-width` | 12rem | 9rem | Block width |
| `--op-pipe-gap-x` / `-gap-y` | 4.5rem / 1.25rem | 2.5rem / 0.75rem | Rank and row gaps |
| `--op-pipe-pad` | `--op-space-2` `--op-space-3` | 0.3rem 0.5rem | Block padding |
| `--op-pipe-radius` | `--op-radius-lg` | `--op-radius-sm` | Block and group corners (frame `rx`) |
| `--op-pipe-font-size` | 1em | 0.8125em | Block text; group labels and ×N 0.8125×, line labels 0.75×, end labels 0.6875× |
| `--op-pipe-line-width` | 1.5px | 1px | Lines, glyph strokes; traced/dotted lines and selected glyphs +0.5px |
| `--op-pipe-frame-width` | 1px | 1px | Block borders, group frames; glyph outlines 1.25× |
| `--op-pipe-border` | `--op-border` | dark ink, `light-dark()` | Block borders; mixed 45 % with the accent on accented blocks and groups |
| `--op-pipe-line` | `--op-text-faint` | dark ink, `light-dark()` | Lines, arrows, junctions; paper glyph strokes |
| `--op-pipe-group-line` / `-group-fill` | `--op-border-strong` / 3 % text tint | mid ink / transparent | Group frames |
| `--op-pipe-group-pad` | `--op-space-3` | `--op-space-2` | Group padding |
| `--op-pipe-accent-bar` | 3px | 0px | Inset accent edge on accented blocks |
| `--op-pipe-accent-fill` | 55% | 100% | Accent tint strength of accented block and glyph fills (flat `--op-accent-bg` in paper) |
| `--op-pipe-op-size` | 1.5rem | 1.125rem | Operator height |
| `--op-pipe-depth` | 0.5rem | 0.375rem | `box3d`/`stack` depth |
| `--op-pipe-junction-size` | 10px | 6px | Junction dot |
| `--op-pipe-arrow` | 8px | 6px | Arrowhead length (read in px through `scroll-margin-top` on `.op-pipe-lines`) |

- Unchanged by the preset: `--op-pipe-surface` (`--op-bg`), `--op-pipe-glyph-fill`, focus and selection rings.

## Groups

```html
<li class="op-pipe-group" id="enc" data-op-to="dec" data-op-repeat="N" data-op-line="dashed" data-op-color="blue">
  <p class="op-pipe-group-label">Encoder</p>
  <ol class="op-pipe-blocks">
    <li class="op-pipe-block" id="attn" data-op-to="ffn">…</li>
    <li class="op-pipe-group" id="sub" data-op-repeat="2"><p class="op-pipe-group-label">Sublayer</p>
      <ol class="op-pipe-blocks"><li class="op-pipe-block" id="ffn">…</li></ol></li>
  </ol>
</li>
```

- `li.op-pipe-group` anywhere a block may go: direct `.op-pipe-group-label` (required, any element) and direct nested `ol.op-pipe-blocks` of blocks, junctions, or groups; any depth.
- Attributes: `data-op-repeat` (whole number ≥ 1 or a short symbol such as `N`, `L`; shows `×N`), `data-op-line="solid|dashed|dotted"` (frame stroke), `data-op-color`/`data-op-role` (frame tint, label colour), `data-op-col`/`data-op-row` (pin in the parent's grid), `data-op-key`, `data-op-reveal-step`. `data-op-width`/`data-op-height` are ignored (reported).
- Layout: compound node. Members are ranked and rowed inside the group (member pins count from the group's own column/row 1), then the box wraps them with `--op-pipe-group-pad` (default `--op-space-3`) and a header row for the label and the top-right `×N` marker; members centre under a wider label. In its parent the group is one node, so outside items never overlap it. Rank height sharing is per group. `data-op-via` stays in top-level grid units.
- Lines: `data-op-to` or a direct `.op-pipe-links` on the group start lines at its box; IDs of groups end lines at its box. Lines may cross into members of other groups. Ranking lifts each line to the sibling items holding its ends. A line between a group and its own member is reported and dropped. Forks, merges, junctions, crossings, and stems work on group boxes.
- Frame: SVG `rect.op-pipe-group-frame` under the lines (`--op-pipe-group-fill`, `--op-pipe-group-line`, `border-radius` of the group as `rx`). The `li` is transparent and carries focus and selection rings.
- Accessible name: `aria-label` = label + `, repeated N times`. Screen-reader "Leads to" names a group by its label.

## Operators, shapes, and marks

```html
<li class="op-pipe-op" id="res" data-op-op="add" data-op-to="norm"></li>
<li class="op-pipe-op" id="seq" data-op-op="tokens" data-op-count="6" aria-label="Patch tokens"></li>
<li class="op-pipe-block" id="enc" data-op-shape="trapezoid" data-op-mark="frozen">…</li>
```

- Operator `li.op-pipe-op`, `data-op-op` = `add` (⊕), `mul` (⊗), `concat` (‖ in a ring), `sigmoid` (S-curve in a ring), `softmax` (pill with text), `tokens` (row of `data-op-count` squares, default 4), or a [registered](../extend/api.md#pipeline-glyphs) `op` glyph. Leave the item empty apart from `.op-pipe-links`.
- Operators size from `--op-pipe-op-size` (1.5rem) high × the glyph ratio (softmax 2.75; tokens n + 0.25(n − 1)); `data-op-width`/`data-op-height` override. Rank height sharing skips them.
- Operators connect like junctions (no stems, any number of lines, a many-to-many relay) but each line ends on the glyph outline (circle; softmax/tokens box) aimed at the other end, or first/last `data-op-via` point; an authored `data-op-exit`/`data-op-enter` aims along that side instead. Default arrow `end`.
- Operators are selectable: keys, detail panes, tracing, roving focus, along/across keys, steps, and `blockId` work as for blocks. Accessible name: authored `aria-label`, else the glyph label (`Add`, `Multiply`, `Concatenate`, `Sigmoid`, `Softmax`, `Tokens`). Screen-reader "Leads to" names operators by it.
- Block `data-op-shape` = `rect` (default), `trapezoid` (narrows along the flow), `trapezoid-reverse` (widens), `box3d`, `stack` (`data-op-count` sheets, default 3), or a registered `shape` glyph. The block border, background, and inset accent give way to an SVG outline `svg.op-pipe-shape` behind the fields, drawn at the block's laid-out size (shared rank heights included). `box3d`/`stack` add `--op-pipe-depth` (0.5rem) to top and right padding; trapezoids get `--op-space-4` inline padding. Trapezoid cross-side ports sit on the slanted edges; other ports stay at side midpoints. Selection outlines the shape.
- Block `data-op-mark` = `frozen` (snowflake, `--op-blue`) or `trainable` (flame, `--op-orange`), or a registered `mark` glyph: a 0.875rem corner glyph `.op-pipe-mark` (top right) plus hidden text (`Frozen.`) in the block's accessible text.
- Colours: `--op-pipe-glyph-line` (`--op-text-muted`) and `--op-pipe-glyph-fill` (`--op-pipe-surface`); `data-op-color`/`data-op-role` on an operator or shaped block switch both to the accent. Classes for glyph parts: `.op-pipe-glyph-fill` (filled outline), `.op-pipe-glyph-line` (stroke), `.op-pipe-glyph-ink` (solid), `.op-pipe-glyph-text`, `.op-pipe-glyph-back`/`-side` (shaded faces).
- Without script and in print: operators read as their symbol and name (`⊕ Add`; `aria-label` text when authored; the raw name for registered glyphs), marks as `(frozen)`, and glyph SVGs are hidden. Reader handouts keep the drawn glyphs; Interactive exports replay operator selection and steps.

## Lines

- Shorthand: `data-op-to="id id"` on a block or junction (IDs of items or of line links). Styled/fallback form: `.op-pipe-link` inside the source, target from `href="#id"` or `data-op-to`. A link replaces the shorthand edge for the same pair. Put links in `.op-pipe-links` for a visible no-script "Leads to" line; otherwise a visually hidden `.op-pipe-sr` sentence is generated (resolved through junctions).
- Link attributes: `data-op-label` (text at the line's midpoint; arc-length midpoint for right-angled and skip lines), `data-op-label-start`/`data-op-label-end` (small text beside the line near that end, e.g. tensor shapes), `data-op-line="solid|dashed|dotted"` (default solid), `data-op-arrow="end|start|both|none"` (default end; none into junctions); unknown line or arrow values fall back to the default silently, `data-op-color`/`data-op-role`, `data-op-flow` (moving dashes; host `data-op-flow` enables all), `data-op-exit`/`data-op-enter` = `top|right|bottom|left`, `data-op-via="col row; col row"` (1-based grid units, fractional allowed), `data-op-route`, `data-op-skip`, `data-op-at` (see below), `data-op-reveal-step`.
- Default sides: exit is the flow side and entry the opposite side. Same-rank edges use the facing cross sides; backward edges loop out of and into the cross-positive side (bottom for right, right for down).
- Fork/merge: two or more lines on one block side share a 12px straight stem, then fan. One arrowhead on a merge stem.
- Junctions: `--op-pipe-junction-size` (10px) dots; lines meet at the centre. Many-to-many relays (`A, B → • → C, D`). No selection or focus. Use an operator for a labelled meeting point.
- Crossings: lines not sharing a block or junction (or a line and the line it ends on) are intersected numerically (curves at 20 samples per segment, right-angled lines as polylines); the later line in document order gets a 5px masked gap.
- Colour: `--op-pipe-line` (default `--op-text-faint`); label surface `--op-pipe-surface` (default `--op-bg`); group frames `--op-pipe-group-line` (`--op-border-strong`) and `--op-pipe-group-fill` (3 % text tint).

## Routing, skips, and line targets

```html
<figure class="op-pipeline" data-op-route="orthogonal">…
  <li class="op-pipe-block" id="x"><p class="op-pipe-links">
    <a class="op-pipe-link" id="x-attn" href="#attn" data-op-label-start="n × d">Attention</a>
    <a class="op-pipe-link" href="#sum" data-op-skip>sum</a></p></li>
  <li class="op-pipe-block" id="mask"><p class="op-pipe-links">Joins
    <a class="op-pipe-link" href="#x-attn" data-op-at="0.6">the line from x to Attention</a></p></li>
```

- `data-op-route="curve|orthogonal"` on the host (default `curve`); the same attribute on a link overrides it for that line. Existing pipelines keep curves.
- Orthogonal: right angles with 6px rounded corners. Ends leave and enter along their sides (operators too, no aiming). Route = fewest bends then shortest length over a grid of item edges inflated by a margin (12px, capped below half the narrower gap so every gap stays a channel); inner segments then slide to the middle of their free span, so lines run down gap centres. Obstacles: blocks, operators, and groups in the containers the line runs through, except groups it leaves or enters (their members are covered by the group box); junctions are not obstacles. Facing ends closer than two margins meet halfway. `data-op-via` points are waypoints. With no way around, a route ignores obstacles rather than fail.
- Skip links: `data-op-skip` on a `.op-pipe-link` (`auto`/empty, or a side across the flow: `top|bottom` for right, `left|right` for down). The line leaves the source and enters the target on that side, runs 16px past every item between its ends (iterating until clear), and returns. `auto` picks the side with the shorter detour (ties: top/left). Nested skips on one side stack 10px apart, shortest span innermost. Two skips on one side share a fork stem. Orthogonal: rounded polyline; curve: rises along the first leg, flattens over the run, falls into the target. Authored `data-op-exit`/`data-op-enter` on the flow side add a stub. Skips take part in ranking like other lines and must point forward (later rank in their shared container).
- Line targets: a link whose `href="#id"` or `data-op-to` names another `.op-pipe-link` ID in the pipeline ends on that line, at its arc-length midpoint or `data-op-at` (0–1). It arrives square to the line (axis-aligned when orthogonal), with its arrow tip on the line; the source leaves on the side facing the target point unless `data-op-exit` is set. Target lines may be curves, right-angled, or skips, but not lines that themselves end on a line. Line targets skip ranking, stems, and merges; for tracing, keys, steps, and "Leads to" they lead where the target line leads. Default reveal step is the later of the source and the target line.
- Stage shift: when a line would pass within 8px of the top or left edge (stacked skips, loops), the whole layout shifts by the overflow; right and bottom overflow grows the stage.
- Screen readers: the generated sentence marks skips (`Leads to Add (skip connection).`) and names joined lines (`Joins the line from Gate to Attention.`). Authored `.op-pipe-links` text is read as written, so name the joined line in it; `.op-pipe-link[data-op-skip]::after` adds ` (skip connection)` on screen readers, without script, and in print.
- End labels: `.op-pipe-label[data-op-pipe-end="start|end"]`, 0.6875 × `--op-pipe-font-size` tabular numerals, no surface; 6px from that end, above a run across (2px) or right of a run down (4px), extending away from the end. They dim, trace, and reveal with their line.

## Interaction

- Mouse/pen hover, click, and focus select a block, operator, or group (sticky; touch swipes do not). A member's events stay with the member; a group's padding and header select the group. Snapshot `blockId` is the selected item's ID. Selection drives the linked pane, sets `aria-current="true"`, and joins `data-op-selection-group` on unstepped pipelines, or `data-op-block-selection-group` on stepped pipelines, with `data-op-selection-mode="both|publish|follow"` like [cards](../interact/card-panels.md).
- Hover/focus trace: `.op-pipe-tracing` on the host; upstream and downstream blocks, junctions, groups, frames, lines, and labels get `data-op-pipe-trace`; the rest dim to 30 %. Tracing a group includes its members. An item with no lines in one direction continues through its group's lines. Groups around the traced item stay bright. Dimmed groups fade only their frame, label, and marker. Leaving the stage clears it unless an item keeps focus.
- Keyboard: one roving tab stop over blocks, operators, and groups. Along the flow (Right/Left, or Down/Up for `down`) moves to the nearest successor/predecessor through junctions (a group also follows lines crossing its edge to members; an item with none uses its group's); across moves within the rank of the same group; Enter on a group focuses its first member; Escape in a group focuses the group (stops propagation); Home/End go to the first/last visible item in document order.
- Detail pane: a direct `.op-detail-pane` links automatically. `data-op-detail-layout="side"` puts it beside the canvas at a container width ≥ 46rem (sticky, `--op-detail-pane-max: min(30rem, 60svh)`); otherwise below. External panes use `data-op-detail-for="<pipeline id>"`.

## Steps

- Add a direct `ol[data-op-pipeline-steps]` with keyed `li` items. Each can supply a `[data-op-step-label]` child, `data-op-detail` note ID, or `data-op-initial`.
- Set `data-op-reveal-step="key"` on blocks, junctions, operators, and groups to reveal them at that step. Unassigned items appear on the first step; group members appear no earlier than their group. Lines appear at the later of their two ends unless their link specifies a reveal key. Reveals fade without layout shift.
- A [step pill](../layout/buttons.md#step-pill) with Play/Pause precedes the canvas. Playback advances every 1.4 s. Reader navigation selects the first item of the new step. To follow a worked example, set the same `data-op-selection-group` on both hosts and match their step keys. Use `data-op-selection-mode="follow"` on the pipeline if only the stepper should publish.

## Fallback and events

- No script or print: numbered list of blocks with fields and authored links (skip links marked ` (skip connection)`); groups become nested sections with the label and `×N` (CSS from `data-op-repeat`) and a left rule styled by `data-op-line`; the pane shows every detail; lines, frames, labels, and the pill are omitted. Empty junctions are hidden. Reader handouts keep the mounted layout with frames, routed lines, and end labels; items hidden by steps are dropped. Interactive exports replay group selection and steps. Interactive exports keep `#id` hrefs of pipeline links, so line targets resolve.
- Horizontal overflow scrolls inside `.op-pipe-scroll`; the host keeps the figure width cap. Relayout on block resize, field mutation, font load, and page load. Hidden hosts lay out when shown.
- `op:pipeline:change` bubbles from the host with `{current, previous, origin}` and `{key, index, blockId}` states. For stepped diagrams, use `OffPrint.sequence.get(idOrHost)` for the [shared controller](../interact/step-contract.md).
- Diagnostics (`component-input`, feature `pipeline`): missing list or blocks, missing link targets, self links, group-to-own-member links, groups without a label or member list, invalid `data-op-repeat` or group `data-op-line`, group sizes, operators without `data-op-op`, unknown operators, shapes, or marks (the operator mounts as a plain ring; the block keeps its rectangle), `data-op-shape`/`data-op-mark` on non-blocks, `data-op-count` outside 1–32, glyph draw errors, invalid `data-op-route` (host or link; falls back to the host value or curve), invalid `data-op-skip` sides (treated as `auto`), skips with `data-op-via` (via dropped), skips pointing backward or within a rank (drawn as plain lines), skips onto lines, lines ending on themselves, on lines that draw nothing, or on lines that end on lines (dropped), `data-op-at` outside 0–1 or on a line that ends on an item, duplicate keys, invalid col/row/sides/via/direction/layout, `data-op-pipe-style` other than `paper`, unknown reveal keys.

[Detail panes](../interact/detail-panes.md) · [Card panels](../interact/card-panels.md) · [Source](../../js/pipeline.js)
