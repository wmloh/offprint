# Site glossary page

`glossary` is detected from `[data-op-glossary]` (reading profile; needs `tooltips`). Indexed tips and term uses need a configured search index. [Math](math.md) renders TeX in definitions when the page has `.op-math` or `features.math: true`.

```html
<main class="op-page">
  <h1>Glossary</h1>
  <div data-op-glossary></div>
</main>
```

- Set `glossaryPage: 'glossary.html'` or `{path: 'glossary.html', title: 'Terms'}` in the manifest to append the glossary as the final navigation page. An existing entry for that path keeps its position.
- Merges the normalized manifest glossary with indexed `data-op-tip` definitions keyed by visible term text. A manifest definition takes precedence. Otherwise the first indexed definition is primary. Distinct definitions are listed as variants with source links. Comparison collapses whitespace and ignores case.
- Tags: an entry's `tags` are the union of manifest and indexed tip tags, manifest first; each variant keeps its own `tags`. Rows show circle chips (or dashed `Untagged`) with the registry tip as tooltip. Unknown keys (index built with older settings) warn and hide.
- Filter: a `.op-glossary-filter` group of `aria-pressed` circle chips, in registry order with counts, plus `Untagged` when any entry lacks tags. Any selected tag matches (OR); empty selection shows all. Hides non-matching `dt`/`dd`, empty letter groups, and disables their letter jumps; `Show all` clears; a polite status reports `Showing n of m terms`. `matches(entry, selected)` and `filterTags(entries, registry)` are exported; the untagged key is `''`.
- Indexed manual and auto-linked terms add used-on links to the corresponding manifest entries. Each link targets the page or its indexed section. Groups are alphabetical, with nonletters under Other. Letter and term anchors have bases such as `glossary-a` and `term-vector`.
- A missing index or older index without glossary data yields a manifest-only view with a notice. An index whose tip records lack `tags` (built before glossary tags; it may hold tips on tags and controls) has its tip records skipped, keeps term uses, and shows a rebuild notice. Rebuild the index after changing tips, uses, or page anchors.

[Tooltip definitions](tooltips.md) · [Search index builder](../tools/search-index.md) · [Glossary source](../../js/glossary.js)
