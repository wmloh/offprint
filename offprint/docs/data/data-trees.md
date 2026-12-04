# Data trees

`data-op-data-view="tree"` detects `tree` and `data-view`, or set it on a [dropzone](dropzones.md) output, to render a [named source](data-blocks.md). JSON/YAML/XML objects and lists keep their structure. CSV and TSV display as a list of records keyed by header.

```html
<div data-op-source="config" data-op-data-view="tree" data-op-tree-depth="2" data-op-max-rows="100"></div>
```

- Top-level entries are visible. `data-op-tree-depth` (or instance `treeDepth`) sets the number of levels to open (default `1`; a nonnegative integer, else `component-input`). Use `0` to start with every branch closed. Arrays use indexes, objects use keys, and scalars display typed text. Each branch or root list shows up to the block's row limit. Show more adds another batch to that list.
- Click to toggle a row. Up/Down move between visible rows. Right opens a branch or enters its children. Left closes it or moves to its parent. Home/End go to the first/last visible row. Enter/Space toggles a branch or activates Show more. `*` expands branches among the current row and its siblings. Expand all opens branches up to each child-list cap. Collapse all closes them.

[Data blocks](data-blocks.md) · [Dropzones](dropzones.md) · [Source](../../js/tree.js)
