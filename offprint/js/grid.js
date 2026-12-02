// Named-area grids: data-op-grid="m1 m2 / chart chart" (rows split by "/", "." leaves an area empty) places direct
// children named by data-op-cell; data-op-grid-preset places unnamed children in source order instead. Optional
// data-op-grid-rows and data-op-grid-cols list one track per map row or column. Reading-page grids switch to the
// data-op-grid-narrow map, or one area per row in map reading order, below --op-grid-collapse. On a slide section, the
// leading eyebrow, heading, and lead paragraph take full-width header rows above the map. The script only writes
// custom properties and markers, so without it, and in print, children stay stacked.
(function (root) {
  'use strict';

  var OP = root.OffPrint;
  if (!OP) {
    if (typeof console !== 'undefined') console.warn('[offprint] grid.js needs core.js loaded before it.');
    return;
  }

  var doc = root.document;
  var boot = OP._boot;
  var HOST = '[data-op-grid], [data-op-grid-preset]';
  var NAME = /^[A-Za-z_][\w-]*$/;
  var HEAD = '.op-eyebrow, h1, h2, h3, h4, h5, h6, hgroup, header';
  var HEADING = 'h1, h2, h3, h4, h5, h6, hgroup';
  var SKIP = 'script, style, template, link, meta';
  var FR = /^(?:\d+\.?\d*|\.\d+)fr$/;
  var TRENDS = ['up', 'down', 'flat'];
  var TONES = ['good', 'bad', 'neutral'];
  var COLLAPSE = 576;
  var PRESETS = {
    columns: { map: 'a b' },
    thirds: { map: 'a b c' },
    split: { map: 'a a b' },
    metrics: { map: 'a b c / d d d / e e f', slideRows: 'auto auto 1fr' },
    figure: { map: 'a' }
  };
  var records = new Map();
  var sizes = typeof root.ResizeObserver === 'function' ? new root.ResizeObserver(function (entries) {
    entries.forEach(function (entry) { collapse(records.get(entry.target)); });
  }) : null;

  function report(code, el, message, correction, input) {
    if (boot) boot.report(code, 'grid', el, message, correction, input);
    else OP._warnOnce(code + ':' + input, message + ' ' + correction, el);
  }

  // Rows of area names, with each name's area checked to be one filled rectangle.
  function parseMap(host, attribute, text) {
    var rows = String(text).split('/').map(function (row) { return row.trim().split(/\s+/).filter(Boolean); });
    var fix = 'Write equal rows of cell names split by "/", with "." for an empty area and each name forming a rectangle.';
    var problem = rows.some(function (row) { return !row.length; }) ? 'has an empty row' :
      rows.some(function (row) { return row.length !== rows[0].length; }) ? 'has rows of different lengths' : '';
    var bad = [].concat.apply([], rows).filter(function (name) { return name !== '.' && (!NAME.test(name) || /^op-/i.test(name)); });
    if (!problem && bad.length) problem = 'has invalid cell name "' + bad[0] + '"';
    var boxes = new Map();
    if (!problem) rows.forEach(function (row, y) {
      row.forEach(function (name, x) {
        if (name === '.') return;
        var box = boxes.get(name);
        if (!box) boxes.set(name, box = { top: y, bottom: y, left: x, right: x, count: 0 });
        box.top = Math.min(box.top, y);
        box.bottom = Math.max(box.bottom, y);
        box.left = Math.min(box.left, x);
        box.right = Math.max(box.right, x);
        box.count++;
      });
    });
    boxes.forEach(function (box, name) {
      if (!problem && (box.bottom - box.top + 1) * (box.right - box.left + 1) !== box.count) {
        problem = 'places "' + name + '" in an area that is not a rectangle';
      }
    });
    if (problem) {
      report('grid-map', host, attribute + ' ' + problem + '.', fix, text);
      return null;
    }
    return { rows: rows, width: rows[0].length, names: Array.from(boxes.keys()) };
  }

  function splitTracks(text) {
    var out = [];
    var depth = 0;
    var word = '';
    for (var ch of String(text).trim()) {
      if (ch === '(') depth++;
      if (ch === ')') depth--;
      if (/\s/.test(ch) && !depth) {
        if (word) out.push(word);
        word = '';
      } else word += ch;
    }
    if (word) out.push(word);
    return out;
  }

  function validTrack(track) {
    if (root.CSS && typeof root.CSS.supports === 'function') return root.CSS.supports('grid-template-rows', track);
    return /^(?:auto|min-content|max-content|(?:\d+\.?\d*|\.\d+)(?:fr|px|r?em|ch|%|vh|vw|cq[iwbh])|(?:minmax|fit-content)\(.+\))$/.test(track);
  }

  // Flexible tracks become minmax(0, n fr) so wide content cannot widen its column or grow its row.
  function tracks(host, attribute, count, text = host.getAttribute(attribute)) {
    if (text == null) return null;
    var list = splitTracks(text);
    var bad = list.find(function (track) { return !validTrack(track); });
    if (list.length !== count || bad) {
      report('grid-tracks', host, attribute + (bad ? ' has invalid track "' + bad + '".' :
        ' lists ' + list.length + ' tracks for ' + count + (count === 1 ? ' map track.' : ' map tracks.')),
        'List one CSS track size per map ' + (attribute.endsWith('rows') ? 'row' : 'column') + ', such as "auto 1fr".', text);
      return null;
    }
    return list.map(function (track) { return FR.test(track) ? 'minmax(0, ' + track + ')' : track; }).join(' ');
  }

  function repeat(count, track) {
    return Array(count).fill(track).join(' ');
  }

  function areas(rows) {
    return rows.map(function (row) { return '"' + row.join(' ') + '"'; }).join(' ');
  }

  // A slide section's leading eyebrow and headings, plus one lead paragraph after a heading, without cell names.
  function header(kids) {
    var head = [];
    while (kids.length && !kids[0].hasAttribute('data-op-cell') && (kids[0].matches(HEAD) ||
      (head.length && kids[0].matches('p') && head[head.length - 1].matches(HEADING)))) head.push(kids.shift());
    return head;
  }

  function assign(host, spec, kids, preset) {
    var cells = new Map();
    var loose = [];
    var pending = [];
    kids.forEach(function (el) {
      var name = el.getAttribute('data-op-cell');
      if (name === null) {
        if (preset) pending.push(el);
        else {
          report('grid-cell', el, 'A grid child has no data-op-cell name.', 'Name its area with data-op-cell, or move it out of the grid.',
            el.localName);
          loose.push(el);
        }
      } else if (!spec.names.includes(name)) {
        report('grid-cell', el, 'Grid cell "' + name + '" is not in the grid map.', 'Add "' + name + '" to the map or rename the cell.', name);
        loose.push(el);
      } else if (cells.has(name)) {
        report('grid-cell', el, 'Grid cell "' + name + '" is used by more than one child.', 'Give each child its own area name.', name);
        loose.push(el);
      } else cells.set(name, el);
    });
    pending.forEach(function (el) {
      var name = spec.names.find(function (area) { return !cells.has(area); });
      if (name) cells.set(name, el);
      else {
        report('grid-cell', el, 'The "' + preset + '" grid preset has more children than its ' + spec.names.length + ' areas.',
          'Remove the extra child, choose a larger preset, or write a data-op-grid map.', preset);
        loose.push(el);
      }
    });
    if (!preset) spec.names.forEach(function (name) {
      if (!cells.has(name)) report('grid-map', host, 'Grid area "' + name + '" has no cell.',
        'Add a child with data-op-cell="' + name + '", or use "." for an empty area.', name);
    });
    return { cells: cells, loose: loose };
  }

  // The narrow map keeps the wide cells: unknown names leave their area empty and missing cells follow in wide order.
  function narrowRows(host, spec, used, slide) {
    var text = host.getAttribute('data-op-grid-narrow');
    if (text !== null && slide) {
      report('grid-narrow', host, 'Slide grids keep their map on the fixed canvas.', 'Remove data-op-grid-narrow from the slide grid.', text);
      return null;
    }
    if (slide) return null;
    var narrow = text === null ? null : parseMap(host, 'data-op-grid-narrow', text);
    narrow?.names.forEach(function (name) {
      if (!used.includes(name)) report('grid-narrow', host, 'data-op-grid-narrow names "' + name + '", which has no cell in the grid.',
        'Use the cell names of the grid map.', name);
    });
    var rows = narrow ? narrow.rows.map(function (row) {
      return row.map(function (name) { return name === '.' || used.includes(name) ? name : '.'; });
    }) : [];
    var width = narrow ? narrow.width : 1;
    used.forEach(function (name) {
      if (!rows.some(function (row) { return row.includes(name); })) rows.push(Array(width).fill(name));
    });
    return { rows: rows, width: width };
  }

  function prepare(host) {
    if (records.has(host)) return;
    // Infographic canvases are fixed 1920×1080 compositions, so their grids behave as slide grids.
    var frame = { presentation: '[data-op-slide]', infographic: '[data-op-canvas]' }[boot?.pageMode];
    var slide = frame ? host.closest(frame) : null;
    var map = host.getAttribute('data-op-grid');
    var preset = host.getAttribute('data-op-grid-preset');
    var spec;
    if (map !== null) {
      if (preset !== null) report('grid-preset', host, 'A grid has both data-op-grid and data-op-grid-preset; the map applies.',
        'Keep one of the two attributes.', preset);
      preset = null;
      spec = parseMap(host, 'data-op-grid', map);
    } else if (Object.prototype.hasOwnProperty.call(PRESETS, preset)) {
      spec = parseMap(host, 'data-op-grid-preset', PRESETS[preset].map);
    } else {
      report('grid-preset', host, 'Unknown grid preset "' + preset + '".', 'Choose ' + Object.keys(PRESETS).join(', ') + '.', preset);
    }
    if (!spec) return;
    var kids = Array.from(host.children).filter(function (el) { return !el.matches(SKIP); });
    var head = slide === host ? header(kids) : [];
    var placed = assign(host, spec, kids, preset);
    var used = spec.names.filter(function (name) { return placed.cells.has(name); });
    var headRows = head.map(function (_, index) { return Array(spec.width).fill('op-head-' + (index + 1)); });
    var rows = tracks(host, 'data-op-grid-rows', spec.rows.length) ||
      (slide && preset ? tracks(host, 'data-op-grid-rows', spec.rows.length, PRESETS[preset].slideRows) : null) ||
      repeat(spec.rows.length, slide ? 'minmax(0, 1fr)' : 'auto');
    var style = host.style;
    style.setProperty('--op-grid-areas', areas(headRows.concat(spec.rows)));
    style.setProperty('--op-grid-rows', (head.length ? repeat(head.length, 'auto') + ' ' : '') + rows);
    style.setProperty('--op-grid-cols', tracks(host, 'data-op-grid-cols', spec.width) || repeat(spec.width, 'minmax(0, 1fr)'));
    var narrow = narrowRows(host, spec, used, slide);
    if (narrow) {
      style.setProperty('--op-grid-narrow-areas', areas(narrow.rows));
      style.setProperty('--op-grid-narrow-rows', repeat(narrow.rows.length, 'auto'));
      style.setProperty('--op-grid-narrow-cols', repeat(narrow.width, 'minmax(0, 1fr)'));
    }
    // Print and the stacked fallbacks follow the header, then map reading order, then any unplaced children.
    head.forEach(function (el, index) {
      el.setAttribute('data-op-grid-head', index === head.length - 1 ? 'last' : '');
      el.style.setProperty('grid-area', 'op-head-' + (index + 1));
      el.style.setProperty('--op-grid-order', String(index - head.length));
    });
    placed.cells.forEach(function (el, name) {
      el.setAttribute('data-op-grid-cell', name);
      el.style.setProperty('grid-area', name);
      el.style.setProperty('--op-grid-order', String(spec.names.indexOf(name)));
    });
    placed.loose.forEach(function (el, index) {
      el.setAttribute('data-op-grid-loose', '');
      el.style.setProperty('--op-grid-order', String(spec.names.length + index));
    });
    host.setAttribute('data-op-grid-context', slide ? 'slide' : 'page');
    host.setAttribute('data-op-grid-ready', '');
    var record = { host: host, slide: slide, cells: placed.cells, narrow: !!narrow };
    records.set(host, record);
    if (narrow) {
      collapse(record);
      sizes?.observe(host);
    }
  }

  function threshold(el) {
    var style = root.getComputedStyle(el);
    var text = String(style.getPropertyValue?.('--op-grid-collapse') || '').trim();
    var value = parseFloat(text);
    if (!isFinite(value)) return COLLAPSE;
    if (/rem$/.test(text)) return value * (parseFloat(root.getComputedStyle(doc.documentElement).fontSize) || 16);
    if (/em$/.test(text)) return value * (parseFloat(style.fontSize) || 16);
    return value;
  }

  function collapse(record) {
    if (!record || !record.narrow) return;
    var width = record.host.clientWidth;
    if (!width) return;
    var layout = width < threshold(record.host) ? 'narrow' : 'wide';
    if (record.host.getAttribute('data-op-grid-layout') !== layout) record.host.setAttribute('data-op-grid-layout', layout);
  }

  // Stat tiles are static markup; the script only reports values it cannot style.
  function checkStat(tile) {
    if (!tile.querySelector('.op-stat-value')) {
      report('stat-markup', tile, 'A stat tile has no .op-stat-value.', 'Add an element with class "op-stat-value".', 'value');
    }
    tile.querySelectorAll('.op-stat-delta').forEach(function (delta) {
      [['data-op-trend', TRENDS], ['data-op-tone', TONES]].forEach(function ([attribute, choices]) {
        var value = delta.getAttribute(attribute);
        if (value !== null && !choices.includes(value)) {
          report('stat-markup', delta, 'Unknown ' + attribute + ' value "' + value + '".', 'Choose ' + choices.join(', ') + '.', value);
        }
      });
      if (!delta.textContent.trim()) {
        report('stat-markup', delta, 'A stat delta has no text.', 'Describe the change in words; the arrow and colour only support it.', 'delta');
      }
    });
  }

  function start() {
    OP._all(HOST).forEach(prepare);
    OP._all('.op-stat').forEach(checkStat);
  }

  OP.register('grid', start);
})(typeof window !== 'undefined' ? window : globalThis);
