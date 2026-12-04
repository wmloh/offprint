# Offline setup and initialization

Copy `offprint/` with its CSS, scripts, and vendor assets. Open the HTML directly in a modern browser.

```html
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Field notes</title>
  <link rel="stylesheet" href="offprint/offprint.css">
  <script src="offprint/offprint.js"></script>
  <script defer src="page.js"></script>
</head>
<body>
  <main class="op-page">
    <h1>Field notes</h1>
    <p>Start here.</p>
  </main>
</body>
</html>
```

- Optional `<script src="assets/site.js" data-op-site></script>` ([manifest](manifest.md)) and one `<script type="application/json" data-op-page>` (page options, features, mode) before the synchronous entry in the head. Page-relative URLs for includes; the entry locates feature assets from its own URL.
- Features such as charts and tabs are detected from markup and load with their dependencies. Page JSON or the manifest set options, opt-outs, and script-only features. `data-op-profile="none"` on the entry starts without reading defaults.
- Multi-page sites: follow [site structure](site-structure.md) so export can read every resource.
- Load author scripts after the entry. See the [extension API](../extend/api.md) for setup, ready, and feature registration.

[Include order](include-order.md) · [Manifest](manifest.md) · [Entry source](../../offprint.js)
