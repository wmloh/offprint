# Section lines

`base` includes section lines unless `features.sections` is `false`. Each direct `h2` in `main.op-page` or in a slide marks a section. Its line extends through the last visible block before the next `h2`. Lower-level headings share their enclosing section's line.

```js
{
  "title": "Experiment",
  "sectionColors": { "default": "purple", "roles": { "data": "blue", "procedure": "green" } },
  "pages": ["overview.html", { "path": "measurements.html", "sectionRole": "data" }]
}
```

- Set `sectionColors` on a group in the [site manifest](../setup/manifest.md). Groups inherit defaults and merge role mappings from their ancestors. A site-wide `sectionColors` supplies the starting mapping and defaults to blue.
- A page's `sectionRole` selects its usual line colour. Set `data-op-section-role="procedure"` on an `h2` to select another mapped role for that section. Unmapped roles warn in the console and fall back to the page colour. Role names are case-insensitive. Heading text uses the separate `data-op-color` and `data-op-role` attributes.
- The lines stay sharp in focus mode and move clear of the numbered rail. Print uses heading-height marks in the assigned colours. With scripts off, `offprint.css` supplies blue heading-height marks.
- `--op-section-line-width`, `--op-section-line-strength`, and `--op-section-offset` set line width, colour strength, and distance from the column.

[Stylesheet](../../css/sections.css) · [Script](../../js/sections.js) · [Tokens](tokens.md)
