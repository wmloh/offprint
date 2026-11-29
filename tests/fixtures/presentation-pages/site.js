window.OffPrintSite = {
  "title": "Presentation pages fixture",
  "features": {
    "math": true, "code": true, "data": true, "chart": true, "timeline": true,
    "quiz": true, "parameters": true, "selection": true, "dropdowns": true,
    "zoom": true, "reveals": true, "split-views": true, "peek-bubbles": true
  },
  "parameterScopes": {
    "trial": { "gain": { "type": "range", "min": 1, "max": 4, "step": 1, "default": 2 } }
  },
  "pages": [
    { "title": "Field notes", "path": "index.html" },
    { "title": "Response deck", "path": "deck.html" },
    { "title": "Widget deck", "path": "widgets.html" }
  ],
  "assets": { "search": { "output": "search-index.js" } }
};
