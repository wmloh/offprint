window.OffPrintSite = {
  "title": "My Notes",
  "profile": "reading",
  "features": {
    "math": true
  },
  "pages": [
    { "title": "Introduction", "path": "index.html" },
    {
      "title": "Basics",
      "sectionColors": { "default": "purple", "roles": { "worked-example": "green" } },
      "pages": [
        { "title": "Vectors", "path": "basics/vectors.html" },
        { "title": "Matrices", "path": "basics/matrices.html" }
      ]
    }
  ],
  "options": {
    "roles": {
      "colors": { "definition": "blue", "theorem": "purple", "example": "green", "warning": "red" },
      "tips": {
        "definition": "A term defined for use in what follows.",
        "theorem": "A proven statement.",
        "example": "A worked instance of an idea.",
        "warning": "A common mistake or pitfall."
      }
    },
    "tags": {
      "glossary": {
        "Quantity": { "tip": "A value that can be measured or calculated.", "color": "blue" },
        "Operation": { "tip": "A way to combine or transform quantities.", "color": "purple" }
      },
      "classes": {
        "content-kind": { "shape": "square", "label": "Content kind", "tags": ["Definition", "Example"] }
      }
    },
    "tooltips": {
      "terms": { "vector": { "text": "A quantity with magnitude and direction.", "tags": ["Quantity"] } },
      "autoLink": false,
      "hold": 600
    },
    "citations": {
      "entries": {
        "strang2016": {
          "author": "Gilbert Strang",
          "title": "Introduction to Linear Algebra",
          "publisher": "Wellesley-Cambridge Press",
          "year": 2016
        }
      }
    },
    "references": { "equations": "labeled" },
    "math": { "macros": { "\\R": "\\mathbb{R}" } }
  }
};
