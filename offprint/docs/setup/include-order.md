# Stylesheet and script order

Load the optional static `offprint.css` for reading styles. In the head, put the optional marked manifest and any early page JSON before synchronous `offprint.js`. Load ordered classic author scripts after the entry. OffPrint resolves feature assets from its own directory and loads each URL once.

## Profiles and detection

- `reading` starts with `base`, `blocks`, `theme`, `roles`, `navigation`, `controls`, `tooltips`, `references`, `citations`, `sidenotes`, `search`, and `glossary`. `none` starts with an empty set of defaults. Both detect features at startup and resolve their dependencies. `base` also brings in [section lines](../layout/sections.md) unless disabled.
- Detection follows the component markup and relevant options. A chart can request an add-on through its host type, inline spec, or site/page chart options for that host. Named sources activate `data`. Selection groups, parameter scopes, choice controls, bindings, and scoped record filters activate `selection` or `parameters` as needed. Reader capture and Interactive packaging resolve features per page.
- For page-wide tools that also work with ordinary HTML, put `data-op-zoom-tools` or `data-op-peek-bubbles` on `<body>`. Use `data-op-zoom` to activate figure zoom alone, and `data-op-reveal` to activate entrances. A plain image or disclosure can keep its usual browser behavior on pages that omit these markers.

## Overrides and dependencies

- Set `features.<id>: false` to opt out. Page choices override site choices. A page JSON profile of `none` drops inherited site enablements and keeps site opt-outs. OffPrint reports `feature-disabled` when page content requests an opted-out feature. A disabled requirement also blocks features that depend on it and reports a dependency issue.
- Set `features.<id>: true` for code that needs an API whose use is only visible to an author script, such as a chart built from a spec passed to `OffPrint.chart()`. Put shared overrides in the manifest and page-specific overrides in page JSON.
- [The entry catalog](../../offprint.js) lists selectable IDs, detection rules, and dependencies. `blocks` includes `tags` and `callouts`. Chart add-ons and chart playback include `chart`. `data-view`, `dropzone`, and `matrix` include `data`. `parameters` includes `choices` and `dropdowns`. `zoom-tools` includes `zoom`.

[Offline setup](setup.md) · [Manifest](manifest.md)
