// Results tables: table[data-op-results] gets sortable headers, optional heatmap shading per numeric column
// (data-op-heat, with an optional fixed data-op-heat-range), bold best values (data-op-best="max" or "min" on a
// header cell), and labelled pass/fail rules (data-op-threshold="<= 25", data-op-threshold-label).
// Opt-in filters: data-op-filters on the table (or data-op-filter on one header) adds header menus, and
// data-op-chips="Label: Column <= 25 & Other = a | b; …" adds named chips. Heat and best marks follow visible rows.
(function (root) {
  'use strict';

  var OffPrint = root.OffPrint;
  if (!OffPrint) {
    if (typeof console !== 'undefined') console.warn('[offprint] results.js needs core.js loaded before it.');
    return;
  }

  // Leading number of a result cell, allowing a currency sign, units, a ± spread, and footnote marks:
  // "92.1 ± 0.3" -> 92.1, "1,204 ms" -> 1204, "−3.5%" -> -3.5. Labels, blanks, and dashes give null.
  var CELL = /^[<>~≈]?\s*[$€£]?\s*([-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?)\s*(?:%|[A-Za-zµ×/]{1,4})?\s*(?:(?:±|\+\/?-)\s*(?:\d+\.?\d*|\.\d+)\s*%?)?\s*[*†‡]*$/i;

  function parseCell(text) {
    var t = String(text == null ? '' : text).trim().replace(/−/g, '-').replace(/(\d),(?=\d{3}\b)/g, '$1');
    var m = t.match(CELL);
    return m ? parseFloat(m[1]) : null;
  }

  // A column is numeric when every filled cell parses and at least one does; dashes and blanks count as empty.
  function numericColumn(texts) {
    var any = false;
    for (var i = 0; i < texts.length; i++) {
      var t = String(texts[i] == null ? '' : texts[i]).trim();
      if (!t || /^[-–—?]$|^n\/?a$/i.test(t)) continue;
      if (parseCell(t) === null) return false;
      any = true;
    }
    return any;
  }

  // Row order for a column: numbers or text, ascending or descending, empty cells last, ties in original order.
  function sortOrder(values, dir, numeric) {
    var sign = dir === 'desc' ? -1 : 1;
    var collator = typeof Intl !== 'undefined' ? new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' }) : null;
    return values.map(function (v, i) { return i; }).sort(function (a, b) {
      var va = values[a];
      var vb = values[b];
      var ea = va === null || va === '';
      var eb = vb === null || vb === '';
      if (ea || eb) return ea === eb ? a - b : ea ? 1 : -1;
      var c = numeric ? va - vb : collator ? collator.compare(va, vb) : String(va).localeCompare(String(vb));
      return c ? sign * c : a - b;
    });
  }

  // Indexes holding the best value (ties included) for "max" or "min".
  function best(values, dir) {
    var nums = values.filter(function (v) { return v !== null; });
    if (!nums.length) return [];
    var target = dir === 'min' ? Math.min.apply(null, nums) : Math.max.apply(null, nums);
    return values.reduce(function (out, v, i) { if (v === target) out.push(i); return out; }, []);
  }

  // Shading strength 0..1 per value, where 1 is the best end ("max" or "min"); a flat column shades nothing.
  // A fixed [lo, hi] range replaces the column's own extent and saturates values beyond it.
  function heat(values, dir, range) {
    var nums = values.filter(function (v) { return v !== null; });
    if (!nums.length) return values.map(function () { return null; });
    var lo = range ? range[0] : Math.min.apply(null, nums);
    var hi = range ? range[1] : Math.max.apply(null, nums);
    return values.map(function (v) {
      if (v === null) return null;
      if (hi === lo) return 0;
      var t = Math.min(1, Math.max(0, (v - lo) / (hi - lo)));
      return +(dir === 'min' ? 1 - t : t).toFixed(4);
    });
  }

  // "0, 60" or "0 ms, 60 ms" -> [0, 60]; anything else, or a range that is not increasing, gives null.
  function heatRange(text) {
    var parts = String(text == null ? '' : text).split(',');
    if (parts.length !== 2) return null;
    var lo = parseCell(parts[0]);
    var hi = parseCell(parts[1]);
    return lo !== null && hi !== null && lo < hi ? [lo, hi] : null;
  }

  // "<= 25 ms" -> { op: '<=', value: 25, text: '25 ms' }; also accepts <, >, >=, ≤, and ≥.
  function threshold(text) {
    var m = String(text == null ? '' : text).trim().match(/^(<=|>=|<|>|≤|≥)\s*(.+)$/);
    var value = m ? parseCell(m[2]) : null;
    if (value === null) return null;
    return { op: m[1] === '≤' ? '<=' : m[1] === '≥' ? '>=' : m[1], value: value, text: m[2].trim() };
  }

  // true (pass), false (fail), or null for a missing value.
  function verdict(rule, v) {
    if (v === null || v === undefined) return null;
    return rule.op === '<' ? v < rule.value : rule.op === '<=' ? v <= rule.value : rule.op === '>' ? v > rule.value : v >= rule.value;
  }

  var SYMBOLS = { '<': '<', '<=': '≤', '>': '>', '>=': '≥' };

  function direction(value) {
    value = String(value || '').toLowerCase();
    return value === 'min' || value === 'lower' || value === 'low' ? 'min' : value === 'max' || value === 'higher' || value === 'high' ? 'max' : null;
  }

  // Filters below. Time columns hold ISO dates or date-times: "2026-03-01", "2026-03-01 14:05", or
  // "2026-03-01T14:05:09Z" and "+09:00" offsets. Times without a zone read as UTC, like the filter bounds.
  var ISO_TIME = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d+))?)?\s*(Z|[+-]\d{2}(?::?\d{2})?)?)?$/i;

  function timeParts(text) {
    var m = String(text == null ? '' : text).trim().match(ISO_TIME);
    if (!m) return null;
    var month = +m[2] - 1;
    var day = +m[3];
    var date = new Date(0);
    date.setUTCFullYear(+m[1], month, day);
    var h = +(m[4] || 0);
    var min = +(m[5] || 0);
    var s = +(m[6] || 0);
    if (date.getUTCMonth() !== month || date.getUTCDate() !== day || h > 23 || min > 59 || s > 59) return null;
    var offset = 0;
    if (m[8] && m[8].toUpperCase() !== 'Z') {
      var zone = m[8].replace(':', '');
      var oh = +zone.slice(1, 3);
      var om = zone.length > 3 ? +zone.slice(3) : 0;
      if (oh > 23 || om > 59) return null;
      offset = (zone.charAt(0) === '-' ? -1 : 1) * (oh * 60 + om) * 60000;
    }
    var ms = m[7] ? +(m[7] + '00').slice(0, 3) : 0;
    return { ms: date.getTime() + ((h * 60 + min) * 60 + s) * 1000 + ms - offset, date: !m[4], zone: !!m[8] };
  }

  function timeValue(text) {
    var parts = timeParts(text);
    return parts ? parts.ms : null;
  }

  // Like numericColumn: every filled cell is a date or time and at least one is.
  function timeColumn(texts) {
    var any = false;
    for (var i = 0; i < texts.length; i++) {
      var t = String(texts[i] == null ? '' : texts[i]).trim();
      if (!t || /^[-–—?]$|^n\/?a$/i.test(t)) continue;
      if (!timeParts(t)) return false;
      any = true;
    }
    return any;
  }

  // Whether one cell passes a column filter: { excluded: [texts] } for value lists, or { min, max } bounds (either
  // may be null) for numbers and times. Once a bound is set, a missing value fails.
  function passes(filter, value, key) {
    if (!filter) return true;
    if (filter.excluded) return filter.excluded.indexOf(key) < 0;
    if (filter.min == null && filter.max == null) return true;
    if (value === null || value === undefined) return false;
    return (filter.min == null || value >= filter.min) && (filter.max == null || value <= filter.max);
  }

  function filterActive(filter) {
    return !!filter && (filter.excluded ? filter.excluded.length > 0 : filter.min != null || filter.max != null);
  }

  var OPS = { '≤': '<=', '≥': '>=', '≠': '!=' };

  // "Fast: Latency (ms) <= 25 & Optimizer = adam | sgd; Large: Params (M) >= 2" -> chips with their conditions.
  // A part that does not read as "Label: conditions" comes back with an error instead.
  function parseChips(text) {
    return String(text == null ? '' : text).split(';').map(function (part) { return part.trim(); }).filter(Boolean).map(function (part) {
      var at = part.indexOf(':');
      var label = at > 0 ? part.slice(0, at).trim() : '';
      if (!label) return { text: part, error: 'write it as "Label: Column <= 25".' };
      var conds = [];
      var bad = null;
      part.slice(at + 1).split('&').forEach(function (c) {
        var m = c.trim().match(/^(.+?)\s*(<=|>=|!=|≤|≥|≠|=|<|>)\s*(.+)$/);
        if (m) conds.push({ column: m[1].trim(), op: OPS[m[2]] || m[2], text: m[3].trim() });
        else bad = bad || c.trim();
      });
      if (bad !== null || !conds.length) return { label: label, text: part, error: '"' + (bad || part) + '" needs a column, an operator, and a value.' };
      return { label: label, conds: conds };
    });
  }

  // A chip condition for a column of kind 'number', 'time', or 'text' becomes { test(value, key) } or { error }.
  // = and != take alternatives split by |; text matches whole cells, ignoring case; missing numbers never match.
  function condition(cond, kind) {
    var alts = cond.text.split('|').map(function (t) { return t.trim(); }).filter(Boolean);
    var equal = cond.op === '=' || cond.op === '!=';
    if (kind === 'text') {
      if (!equal) return { error: '"' + cond.column + '" holds text, so use = or != with it.' };
      var want = alts.map(function (t) { return t.toLowerCase(); });
      return { test: function (v, key) { return (want.indexOf(String(key).toLowerCase()) >= 0) === (cond.op === '='); } };
    }
    var nums = alts.map(kind === 'time' ? timeValue : parseCell);
    if (!nums.length || nums.indexOf(null) >= 0 || (!equal && nums.length > 1)) {
      return { error: '"' + cond.text + '" is not ' + (kind === 'time' ? 'a date or time' : 'a number') + (equal ? '' : ' (one value only)') + '.' };
    }
    return {
      test: function (v) {
        if (v === null || v === undefined) return false;
        if (equal) return (nums.indexOf(v) >= 0) === (cond.op === '=');
        return verdict({ op: cond.op, value: nums[0] }, v);
      }
    };
  }

  var ARROWS = '<svg viewBox="0 0 10 12" width="8" height="10" aria-hidden="true" focusable="false">' +
    '<path class="op-sort-up" d="M5 1 9 5H1z"/><path class="op-sort-down" d="M5 11 1 7h8z"/></svg>';

  var FUNNEL = '<svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true" focusable="false">' +
    '<path d="M1 2h10L7.2 6.6V10L4.8 11V6.6z"/></svg>';

  // Filter state saved per data block, so Show more and dropped files keep the reader's filters by column name.
  var SAVED = typeof WeakMap === 'function' ? new WeakMap() : null;
  var CONTROLLERS = typeof WeakMap === 'function' ? new WeakMap() : null;
  var BARS = typeof WeakMap === 'function' ? new WeakMap() : null;

  function make(tag, cls, text) {
    var el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text != null) el.textContent = text;
    return el;
  }

  function plural(n, word) {
    return n + ' ' + word + (n === 1 ? '' : 's');
  }

  var rowAnimations = new WeakMap();
  var leavingRows = new WeakMap();
  var rowTiming = { duration: 220, easing: 'ease-out' };

  function rowKey(value) {
    return (typeof value === 'string' || Number.isFinite(value)) ? String(value).trim() : '';
  }

  function rowPositions(table) {
    var positions = new Map();
    var rows = table.tBodies[0]?.rows || [];
    Array.from(rows).forEach(function (row) {
      var key = rowKey(row.getAttribute('data-op-results-key'));
      if (!key) return;
      if (positions.has(key)) {
        positions.set(key, null);
        return;
      }
      var box = row.hidden ? null : row.getBoundingClientRect();
      positions.set(key, { row: row, box: box && box.width && box.height ? box : null });
    });
    return positions;
  }

  function fadeRemovedRow(table, row, box, widths, opacity, key, leaving) {
    // A detached copy can finish fading without occupying a row or duplicating accessible content.
    var ghost = document.createElement('table');
    ghost.className = table.className;
    ghost.setAttribute('inert', '');
    ghost.setAttribute('aria-hidden', 'true');
    var deck = OffPrint._presentation;
    var scaled = deck?.stage?.contains(table);
    var scale = deck?.scaleFor(table) || 1;
    Object.assign(ghost.style, {
      position: scaled ? 'absolute' : 'fixed', top: (scaled ? 0 : box.top) + 'px',
      left: (scaled ? 0 : box.left) + 'px', width: box.width / scale + 'px',
      maxWidth: 'none', margin: '0', tableLayout: 'fixed', pointerEvents: 'none'
    });
    var copy = row.cloneNode(true);
    copy.hidden = false;
    copy.removeAttribute('id');
    copy.querySelectorAll('[id]').forEach(function (el) { el.removeAttribute('id'); });
    Array.from(copy.cells).forEach(function (cell, i) {
      cell.style.boxSizing = 'border-box';
      cell.style.width = widths[i] + 'px';
    });
    ghost.createTBody().appendChild(copy);
    table.before(ghost);
    if (scaled) {
      var origin = ghost.getBoundingClientRect();
      ghost.style.top = (box.top - origin.top) / scale + 'px';
      ghost.style.left = (box.left - origin.left) / scale + 'px';
    }
    var animation = ghost.animate([{ opacity: opacity }, { opacity: 0 }], rowTiming);
    function remove() {
      ghost.remove();
      if (leaving.get(key) === animation) leaving.delete(key);
    }
    animation.onfinish = animation.oncancel = remove;
    leaving.set(key, animation);
  }

  var keyedResults = new WeakSet();

  function captureRowMotion(table) {
    if ((!table.hasAttribute('data-op-row-key') && !keyedResults.has(table)) || !table.isConnected || !table.animate ||
        OffPrint._boot?.capturing || OffPrint._readerState?.applying?.() || root.matchMedia?.('print').matches ||
        OffPrint._presentation?.isHidden(table)) return;
    var scale = OffPrint._presentation?.scaleFor(table) || 1;
    var before = rowPositions(table);
    before.forEach(function (item) {
      if (!item?.box) return;
      item.widths = Array.from(item.row.cells, function (cell) { return cell.getBoundingClientRect().width / scale; });
      item.opacity = rowAnimations.has(item.row) ? Number(root.getComputedStyle(item.row).opacity) : 1;
    });
    return function () {
      before.forEach(function (item) {
        if (!item) return;
        rowAnimations.get(item.row)?.cancel();
        rowAnimations.delete(item.row);
      });
      var after = rowPositions(table);
      var leaving = leavingRows.get(table);
      if (!leaving) leavingRows.set(table, leaving = new Map());
      before.forEach(function (item, key) {
        if (item?.box && after.get(key) !== null && !after.get(key)?.box) {
          fadeRemovedRow(table, item.row, item.box, item.widths, item.opacity, key, leaving);
        }
      });
      after.forEach(function (item, key) {
        var old = before.get(key);
        if (!item?.box || old === null) return;
        leaving.get(key)?.cancel();
        var distance = old?.box ? (old.box.top - item.box.top) / scale : 0;
        var opacity = old?.box ? old.opacity : 0;
        if (Math.abs(distance) < 0.5 && opacity === 1) return;
        var animation = item.row.animate([
          { translate: '0 ' + distance + 'px', opacity: opacity },
          { translate: 'none', opacity: 1 }
        ], rowTiming);
        rowAnimations.set(item.row, animation);
        animation.onfinish = function () {
          if (rowAnimations.get(item.row) === animation) rowAnimations.delete(item.row);
        };
      });
    };
  }

  function enhance(table, settings) {
    settings = settings || {};
    if (table.classList.contains('op-results')) return;
    var head = table.tHead ? table.tHead.rows[table.tHead.rows.length - 1] : null;
    var body = table.tBodies[0];
    if (!head || !body) {
      OffPrint._warnOnce('results-head', 'A results table needs a thead and a tbody.', table);
      return;
    }
    var rows = Array.prototype.slice.call(body.rows);
    var heatAll = table.getAttribute('data-op-heat');
    var filterAll = table.getAttribute('data-op-filters');
    var tint = OffPrint._data(table, 'heat-color', null);
    if (tint) table.style.setProperty('--op-heat-color', 'var(--op-' + tint + ')');
    table.classList.add('op-results');

    var columns = Array.prototype.map.call(head.cells, function (th, c) {
      var texts = rows.map(function (tr) {
        var cell = tr.cells[c];
        if (!cell) return '';
        var given = cell.getAttribute('data-op-value');
        return given !== null ? given : cell.textContent;
      });
      var keys = texts.map(function (t) { return String(t).trim(); });
      var typeTexts = rows.length || !settings.referenceTexts ? texts : settings.referenceTexts[c];
      var numeric = numericColumn(typeTexts);
      var time = !numeric && timeColumn(typeTexts);
      var values = keys.map(function (t) { return numeric ? parseCell(t) : time ? timeValue(t) : t; });
      var bestDir = direction(OffPrint._data(th, 'best', null));
      var heatAttr = th.getAttribute('data-op-heat');
      var rangeAttr = th.getAttribute('data-op-heat-range');
      var range = rangeAttr !== null ? heatRange(rangeAttr) : null;
      if (rangeAttr !== null && !range) OffPrint._warnOnce('results-range:' + rangeAttr, 'Ignoring heat range "' + rangeAttr + '": use two increasing numbers such as "0, 60".', th);
      var heatOn = numeric && (heatAttr !== null ? heatAttr !== 'false' : !!range || (heatAll !== null && heatAll !== 'false' && c > 0));
      var heatDir = direction(heatAttr) || bestDir || direction(heatAll) || 'max';
      var cellTint = OffPrint._data(th, 'heat-color', null);
      var ruleAttr = th.getAttribute('data-op-threshold');
      var rule = ruleAttr !== null ? threshold(ruleAttr) : null;
      if (ruleAttr !== null && !rule) OffPrint._warnOnce('results-threshold:' + ruleAttr, 'Ignoring threshold "' + ruleAttr + '": use <, <=, >, or >= and a number, such as "<= 25".', th);
      if (rule && !numeric) {
        OffPrint._warnOnce('results-threshold-text', 'A threshold needs a number column; ignoring it.', th);
        rule = null;
      }
      var filterAttr = th.getAttribute('data-op-filter');
      var filterOn = th.colSpan <= 1 && !th.hasAttribute('data-op-no-filter') && filterAttr !== 'false' &&
        (filterAttr !== null || (filterAll !== null && filterAll !== 'false'));
      var name = (th.getAttribute('data-op-field') || th.textContent).trim();

      if (rule) {
        // Each classified cell keeps its text and gains a visible verdict; missing values get none.
        values.forEach(function (v, r) {
          var cell = rows[r].cells[c];
          var pass = verdict(rule, v);
          if (!cell || pass === null) return;
          var tag = document.createElement('span');
          tag.className = 'op-verdict';
          tag.textContent = pass ? 'Pass' : 'Fail';
          cell.classList.add(pass ? 'op-pass' : 'op-fail');
          cell.appendChild(document.createTextNode(' '));
          cell.appendChild(tag);
        });
      }
      if (numeric) th.classList.add('op-num');
      rows.forEach(function (tr) { if (numeric && tr.cells[c]) tr.cells[c].classList.add('op-num'); });
      return {
        th: th, name: name, label: th.textContent.trim(), explicit: th.hasAttribute('data-op-field'),
        keys: keys, values: values, numeric: numeric, labels: settings.labels?.[c],
        kind: numeric ? 'number' : time ? 'time' : 'text', dateOnly: time && typeTexts.every(function (k) { var p = timeParts(k); return !p || p.date; }),
        zoned: time && typeTexts.some(function (k) { var p = timeParts(k); return p && p.zone; }),
        best: bestDir, rule: rule, heatOn: heatOn, heatDir: heatDir, range: range, cellTint: cellTint,
        filter: filterOn ? (filterAttr === 'values' || !(numeric || time) ? 'values' : numeric ? 'range' : 'time') : null
      };
    });

    // Heat and best marks over the rows that pass the filters; a fixed range keeps every shade where it was.
    var shade = function (mask) {
      columns.forEach(function (col, c) {
        var shown = col.values.map(function (v, r) { return !mask || mask[r] ? v : null; });
        if (col.heatOn) {
          var h = heat(shown, col.heatDir, col.range);
          rows.forEach(function (tr, r) {
            var cell = tr.cells[c];
            if (!cell) return;
            if (h[r] === null) {
              cell.classList.remove('op-heat');
              cell.style.removeProperty('--op-heat');
              return;
            }
            cell.classList.add('op-heat');
            cell.style.setProperty('--op-heat', h[r]);
            if (col.cellTint) cell.style.setProperty('--op-heat-color', 'var(--op-' + col.cellTint + ')');
          });
        }
        if (col.numeric && col.best) {
          var top = best(shown, col.best);
          rows.forEach(function (tr, r) {
            var cell = tr.cells[c];
            if (!cell) return;
            if (top.indexOf(r) >= 0) cell.classList.add('op-best');
            else cell.classList.remove('op-best');
          });
        }
      });
    };
    shade(null);

    var state = { col: -1, dir: null };
    if (settings.sort) {
      state.col = columns.findIndex(function (col) { return col.name === settings.sort.field; });
      if (state.col >= 0) state.dir = settings.sort.dir;
    }
    var apply = function () {
      var order;
      if (state.col < 0) order = rows;
      else {
        var col = columns[state.col];
        order = sortOrder(col.values, state.dir, col.kind !== 'text').map(function (i) { return rows[i]; });
      }
      order.forEach(function (tr) { body.appendChild(tr); });
      columns.forEach(function (col, c) {
        if (!col.button) return;
        var dir = state.col === c ? state.dir : null;
        col.th.setAttribute('aria-sort', dir === 'asc' ? 'ascending' : dir === 'desc' ? 'descending' : 'none');
        col.button.setAttribute('data-op-sorted', dir || '');
      });
    };

    columns.forEach(function (col, c) {
      if (col.th.hasAttribute('data-op-no-sort') || col.th.colSpan > 1) return;
      var button = document.createElement('button');
      button.type = 'button';
      button.className = 'op-sort';
      while (col.th.firstChild) button.appendChild(col.th.firstChild);
      button.insertAdjacentHTML('beforeend', '<span class="op-sort-icon">' + ARROWS + '</span>');
      col.th.appendChild(button);
      col.th.setAttribute('aria-sort', 'none');
      col.button = button;
      // First click puts the best (or largest numbers, or A to Z, or earliest) first; the third restores the written order.
      var first = col.best === 'min' ? 'asc' : col.numeric ? 'desc' : 'asc';
      button.addEventListener('click', function () {
        var moveRows = captureRowMotion(table);
        if (state.col !== c) state = { col: c, dir: first };
        else if (state.dir === first) state.dir = first === 'asc' ? 'desc' : 'asc';
        else state = { col: -1, dir: null };
        apply();
        moveRows?.();
        settings.onFilter?.('user');
      });
    });

    var filtering = setupFilters(table, body, rows, columns, shade, settings);
    if (state.col >= 0) apply();

    // The rule sits under the header text so readers can see what Pass means.
    columns.forEach(function (col) {
      if (!col.rule) return;
      var label = OffPrint._data(col.th, 'threshold-label', '').trim();
      var note = document.createElement('span');
      note.className = 'op-rule';
      note.textContent = (label || 'Pass') + ': ' + SYMBOLS[col.rule.op] + ' ' + col.rule.text;
      col.th.appendChild(note);
    });
    return {
      sort: function () { return state.col < 0 ? null : { field: columns[state.col].name, dir: state.dir }; },
      sortBy: function (sort) {
        if (sort === null) state = { col: -1, dir: null };
        else {
          var col = columns.findIndex(function (column) { return column.name === sort.field && column.button; });
          if (col < 0 || !['asc', 'desc'].includes(sort.dir)) return false;
          state = { col: col, dir: sort.dir };
        }
        apply();
        return true;
      },
      filter: filtering,
      snapshot: function () { return filtering ? filtering.snapshot() : { shown: rows.length, total: rows.length, filters: {}, chips: [] }; }
    };
  }

  function findColumn(columns, name) {
    var exact = columns.find(function (col) { return col.name === name; });
    if (exact) return exact;
    var lower = name.toLowerCase();
    for (var i = 0; i < columns.length; i++) {
      if (!columns[i].explicit && (columns[i].name.toLowerCase() === lower || columns[i].label.toLowerCase() === lower)) return columns[i];
    }
    return null;
  }

  // Header menus, chips, the row count, and Clear. Rows that fail stay in the body (so sorting still moves them)
  // but are hidden; an extra body says so when none pass.
  function setupFilters(table, body, rows, columns, shade, settings) {
    var chipsAttr = table.getAttribute('data-op-chips');
    var chips = [];
    parseChips(chipsAttr).forEach(function (chip) {
      if (chip.error) {
        OffPrint._warnOnce('results-chip:' + chip.text, 'Ignoring filter chip "' + chip.text + '": ' + chip.error, table);
        return;
      }
      var tests = [];
      var problem = null;
      chip.conds.forEach(function (cond) {
        var col = findColumn(columns, cond.column);
        var made = col ? condition(cond, col.kind) : { error: 'there is no column "' + cond.column + '".' };
        if (made.error) problem = problem || made.error;
        else tests.push({ col: col, test: made.test });
      });
      if (problem) OffPrint._warnOnce('results-chip:' + chip.label + ':' + problem, 'Ignoring filter chip "' + chip.label + '": ' + problem, table);
      else chips.push({ label: chip.label, tests: tests, on: false });
    });
    var filtered = columns.filter(function (col) { return col.filter; });
    if (!filtered.length && !chips.length) return;

    var holder = table.closest('.op-data');
    var saved = settings.filters || (SAVED && holder ? SAVED.get(holder) : null);
    var filters = Object.create(null);
    if (saved) {
      filtered.forEach(function (col) {
        var f = saved.filters[col.name];
        if (f && !!f.excluded === (col.filter === 'values')) filters[col.name] = f;
      });
      chips.forEach(function (chip) { chip.on = saved.chips.indexOf(chip.label) >= 0; });
    }

    var bar = make('div', 'op-filter-bar');
    bar.setAttribute('role', 'group');
    bar.setAttribute('aria-label', 'Table filters');
    var chipGroup = null;
    if (chips.length) {
      chipGroup = OffPrint._choices.create({
        label: 'Quick filters',
        hideLabel: true,
        multiple: true,
        display: 'chips',
        className: 'op-filter-chips',
        options: chips.map(function (chip, i) { return { value: String(i), label: chip.label }; }),
        onChange: function (on) {
          chips.forEach(function (chip, i) { chip.on = on.indexOf(String(i)) >= 0; });
          refresh();
        }
      });
      bar.appendChild(chipGroup.el);
    }
    var count = make('span', 'op-filter-count');
    count.setAttribute('aria-live', 'polite');
    var clear = make('button', 'op-button op-filter-clear', 'Clear filters');
    clear.type = 'button';
    clear.addEventListener('click', function () { api.clear(); });
    bar.appendChild(count);
    bar.appendChild(clear);
    if (table.parentNode) table.parentNode.insertBefore(bar, table);
    if (BARS) BARS.set(table, bar);

    var emptyBody = make('tbody', 'op-filter-empty');
    var emptyCell = emptyBody.insertRow().insertCell();
    emptyCell.colSpan = Math.max(1, columns.length);
    emptyCell.textContent = 'No rows match these filters. ';
    var emptyClear = make('button', 'op-button', 'Clear filters');
    emptyClear.type = 'button';
    emptyClear.hidden = !!settings.noMatches;
    emptyClear.addEventListener('click', function () { api.clear(); });
    emptyCell.appendChild(emptyClear);
    emptyBody.hidden = true;
    table.appendChild(emptyBody);

    var menu = null;
    var origin = 'user';

    var state;
    var refresh = function (animate) {
      var mask = rows.map(function (tr, r) {
        return columns.every(function (col) { return passes(filters[col.name], col.values[r], col.keys[r]); }) &&
          chips.every(function (chip) {
            return !chip.on || chip.tests.every(function (t) { return t.test(t.col.values[r], t.col.keys[r]); });
          });
      });
      var moveRows = animate === false ? null : captureRowMotion(table);
      var shown = 0;
      rows.forEach(function (tr, r) {
        tr.hidden = !mask[r];
        if (mask[r]) shown++;
      });
      var active = chips.some(function (chip) { return chip.on; }) ||
        filtered.some(function (col) { return filterActive(filters[col.name]); });
      count.textContent = active ? shown + ' of ' + plural(rows.length, 'row') + ' match' : plural(rows.length, 'row');
      clear.disabled = !active;
      emptyBody.hidden = shown > 0;
      moveRows?.();
      shade(active ? mask : null);
      if (chipGroup) chipGroup.show(chips.map(function (chip, i) { return chip.on ? String(i) : null; }).filter(Boolean));
      filtered.forEach(function (col) {
        var on = filterActive(filters[col.name]);
        col.toggle.setAttribute('data-op-active', on ? 'true' : 'false');
        col.toggle.setAttribute('aria-label', 'Filter ' + col.label + (on ? ' (filtered)' : ''));
      });
      if (SAVED && holder) {
        var keep = { filters: Object.create(null), chips: chips.filter(function (chip) { return chip.on; }).map(function (chip) { return chip.label; }) };
        Object.keys(filters).forEach(function (name) { if (filterActive(filters[name])) keep.filters[name] = filters[name]; });
        SAVED.set(holder, keep);
      }
      state = { shown: shown, total: rows.length, filters: Object.fromEntries(Object.entries(filters).map(function (entry) {
        var filter = entry[1];
        return [entry[0], filter.excluded ? { excluded: filter.excluded.slice() } : { min: filter.min, max: filter.max }];
      })), chips: chips.filter(function (chip) { return chip.on; }).map(function (chip) { return chip.label; }) };
      if (settings.onFilter) settings.onFilter(origin);
    };

    // Header buttons sit beside the sort button (or the header text) in one row.
    filtered.forEach(function (col) {
      var toggle = make('button', 'op-filter-toggle');
      toggle.type = 'button';
      toggle.setAttribute('aria-haspopup', 'dialog');
      toggle.setAttribute('aria-expanded', 'false');
      toggle.innerHTML = FUNNEL;
      toggle.addEventListener('click', function () {
        if (menu && menu.col === col) closeMenu(false);
        else openMenu(col);
      });
      col.toggle = toggle;
      var row = make('div', 'op-head');
      if (col.button) {
        col.th.insertBefore(row, col.button);
        row.appendChild(col.button);
      } else {
        var label = make('span', 'op-head-label');
        while (col.th.firstChild) label.appendChild(col.th.firstChild);
        col.th.appendChild(row);
        row.appendChild(label);
        col.th.classList.add('op-filterable');
      }
      row.appendChild(toggle);
    });

    var setFilter = function (col, filter) {
      if (filterActive(filter)) filters[col.name] = filter;
      else delete filters[col.name];
      refresh();
    };

    function closeMenu(refocus) {
      if (!menu) return;
      var col = menu.col;
      menu.el.remove();
      document.removeEventListener('pointerdown', menu.outside, true);
      document.removeEventListener('keydown', menu.key, true);
      window.removeEventListener('scroll', menu.place, true);
      window.removeEventListener('resize', menu.place);
      menu.unsubscribe?.();
      col.toggle.setAttribute('aria-expanded', 'false');
      col.toggle.removeAttribute('aria-controls');
      menu = null;
      if (refocus) col.toggle.focus({ preventScroll: true });
    }

    function openMenu(col) {
      closeMenu(false);
      var el = make('div', 'op-filter-menu');
      el.id = 'op-filter-menu-' + Math.random().toString(36).slice(2, 8);
      el.setAttribute('role', 'dialog');
      el.setAttribute('aria-label', 'Filter ' + col.label);
      el.appendChild(make('p', 'op-filter-title', col.label));
      if (col.filter === 'values') valueList(el, col);
      else boundInputs(el, col);
      var reset = make('button', 'op-button op-filter-reset', 'Reset column');
      reset.type = 'button';
      reset.addEventListener('click', function () {
        setFilter(col, null);
        openMenu(col);
      });
      el.appendChild(reset);
      document.body.appendChild(el);
      col.toggle.setAttribute('aria-expanded', 'true');
      col.toggle.setAttribute('aria-controls', el.id);
      menu = {
        el: el,
        col: col,
        place: function () {
          var at = col.toggle.getBoundingClientRect();
          var vw = document.documentElement.clientWidth;
          var vh = document.documentElement.clientHeight;
          if (at.bottom <= 0 || at.top >= vh || at.right <= 0 || at.left >= vw ||
              OffPrint._presentation?.anchorVisible(col.toggle) === false) {
            closeMenu(false);
            return false;
          }
          var above = at.top - 12;
          var below = vh - at.bottom - 12;
          var h = el.scrollHeight + el.offsetHeight - el.clientHeight;
          var upwards = h > below && above > below;
          el.style.maxHeight = Math.max(0, upwards ? above : below) + 'px';
          var w = el.offsetWidth;
          el.style.left = Math.max(8, Math.min(at.right - w, vw - w - 8)) + 'px';
          el.style.top = upwards ? 'auto' : at.bottom + 4 + 'px';
          el.style.bottom = upwards ? vh - at.top + 4 + 'px' : 'auto';
          return true;
        },
        outside: function (e) {
          if (!el.contains(e.target) && !col.toggle.contains(e.target)) closeMenu(false);
        },
        key: function (e) {
          if (e.key === 'Escape') {
            e.stopPropagation();
            closeMenu(true);
          }
        }
      };
      el.addEventListener('focusout', function (e) {
        if (menu && menu.el === el && e.relatedTarget && !el.contains(e.relatedTarget) && e.relatedTarget !== col.toggle) closeMenu(false);
      });
      document.addEventListener('pointerdown', menu.outside, true);
      document.addEventListener('keydown', menu.key, true);
      window.addEventListener('scroll', menu.place, true);
      window.addEventListener('resize', menu.place);
      if (!menu.place()) return;
      menu.unsubscribe = OffPrint._presentation?.subscribe(menu.place, true);
      var first = el.querySelector('input, button');
      if (first) first.focus({ preventScroll: true });
    }

    // Unticking a value hides its rows. Categories lead, then remaining values sort as usual.
    function valueList(el, col) {
      var seen = Object.create(null);
      var firsts = [];
      col.keys.forEach(function (k, r) {
        if (Object.prototype.hasOwnProperty.call(seen, k)) seen[k]++;
        else {
          seen[k] = 1;
          firsts.push(r);
        }
      });
      var order = sortOrder(firsts.map(function (r) { return col.values[r]; }), 'asc', col.kind !== 'text').map(function (i) { return col.keys[firsts[i]]; });
      if (col.labels?.size) order = Array.from(col.labels.keys()).filter(function (key) { return Object.hasOwn(seen, key); })
        .concat(order.filter(function (key) { return !col.labels.has(key); }));
      var excluded = (filters[col.name] && filters[col.name].excluded) || [];
      var tools = make('div', 'op-filter-tools');
      var update = function (shown) {
        setFilter(col, { excluded: order.filter(function (key) { return shown.indexOf(key) < 0; }) });
        values.show(shown);
      };
      [['All', true], ['None', false]].forEach(function (pair) {
        var b = make('button', 'op-button', pair[0]);
        b.type = 'button';
        b.addEventListener('click', function () { update(pair[1] ? order.slice() : []); });
        tools.appendChild(b);
      });
      el.appendChild(tools);
      // Value lists can be long, so they stay chips that wrap inside the scrolling menu.
      var values = OffPrint._choices.create({
        label: 'Values shown',
        hideLabel: true,
        multiple: true,
        display: 'chips',
        className: 'op-filter-values',
        options: order.map(function (key) {
          return {
            value: key,
            label: col.labels?.get(key) ?? (key || '(blank)'),
            note: seen[key],
            mark: key ? null : function (chip) { chip.classList.add('op-filter-blank'); }
          };
        }),
        onChange: update
      });
      values.show(order.filter(function (key) { return excluded.indexOf(key) < 0; }));
      el.appendChild(values.el);
    }

    // Min and Max for numbers, From and To for times; empty boxes leave that side open.
    function boundInputs(el, col) {
      var nums = col.values.filter(function (v) { return v !== null && v !== ''; });
      var lo = Math.min.apply(null, nums);
      var hi = Math.max.apply(null, nums);
      var current = filters[col.name] || { min: null, max: null };
      var time = col.filter === 'time';
      var type = time ? (col.dateOnly ? 'date' : 'datetime-local') : 'number';
      var show = function (v) {
        if (v == null) return '';
        if (!time) return String(v);
        var iso = new Date(v).toISOString();
        return col.dateOnly ? iso.slice(0, 10) : iso.slice(0, 19);
      };
      var inputs = {};
      var grid = make('div', 'op-filter-bounds');
      [['min', time ? 'From' : 'Min', lo], ['max', time ? 'To' : 'Max', hi]].forEach(function (side) {
        var label = make('label');
        label.appendChild(make('span', null, side[1] + (time && col.zoned ? ' (UTC)' : '')));
        var input = make('input');
        input.type = type;
        if (!time) input.step = 'any';
        else if (!col.dateOnly) input.step = '1';
        input.placeholder = show(side[2]);
        input.value = show(current[side[0]]);
        input.addEventListener('input', function () {
          var read = function (i) { return i.value.trim() === '' ? null : time ? timeValue(i.value) : parseCell(i.value); };
          setFilter(col, { min: read(inputs.min), max: read(inputs.max) });
        });
        inputs[side[0]] = input;
        label.appendChild(input);
        grid.appendChild(label);
      });
      el.appendChild(grid);
      el.appendChild(make('p', 'op-filter-extent', 'Column: ' + show(lo) + ' to ' + show(hi) + '. Rows without a value are hidden once a bound is set.'));
    }

    function write(fn) {
      if (!settings.onFilter) { fn(); return true; }
      return OffPrint._dataViews.transaction(function () {
        origin = 'api';
        try { fn(); } finally { origin = 'user'; }
        return true;
      });
    }
    var api = {
      set: function (name, filter) {
        var col = findColumn(filtered, String(name));
        if (!col) return false;
        return write(function () { setFilter(col, filter); });
      },
      chip: function (label, on) {
        var chip = chips.filter(function (c) { return c.label.toLowerCase() === String(label).toLowerCase(); })[0];
        if (!chip) return false;
        return write(function () {
          chip.on = on === undefined ? !chip.on : !!on;
          refresh();
        });
      },
      clear: function () {
        write(function () {
          filters = Object.create(null);
          chips.forEach(function (chip) { chip.on = false; });
          closeMenu(false);
          refresh();
        });
      },
      shown: function () { return rows.filter(function (tr) { return !tr.hidden; }).length; }
    };
    if (CONTROLLERS) CONTROLLERS.set(table, api);
    refresh(false);
    function restore(next) {
      if (Object.keys(next.filters).some(function (name) {
        var col = filtered.find(function (col) { return col.name === name; });
        var filter = next.filters[name];
        if (!filter || !col) return true;
        if (col.filter === 'values') return !Array.isArray(filter.excluded) ||
          filter.excluded.some(function (key) { return !col.keys.includes(key); });
        return ![filter.min, filter.max].every(function (v) { return v == null || Number.isFinite(v); });
      }) || next.chips.some(function (label) { return !chips.some(function (chip) { return chip.label === label; }); })) return false;
      filters = Object.assign(Object.create(null), next.filters);
      chips.forEach(function (chip) { chip.on = next.chips.includes(chip.label); });
      refresh(false);
      return true;
    }
    return { api: api, bar: bar, close: closeMenu, restore: restore, snapshot: function () { return state; } };
  }

  var resultViews = new WeakMap();
  var uploadInputs = new WeakMap();

  function mount(target, instance) {
    var runtime = OffPrint._dataViews;
    var table = runtime.target(target);
    if (!table || table.tagName !== 'TABLE') return null;
    if (resultViews.has(table)) return resultViews.get(table);
    var data = OffPrint._dataSource;
    var options = data ? data.options('results', table, instance) : instance || {};
    var named = table.hasAttribute('data-op-source');
    if (named && !data) {
      runtime.issue('results', table, 'Enable data to use a named results source.');
      return null;
    }
    var declaration = named ? data.declaration(table.getAttribute('data-op-source').trim()) : {};
    var filter;
    if (named) {
      try { filter = data.filter(options); }
      catch (error) { runtime.issue('results', table, error.message); return null; }
    }
    var authoredHead = table.tHead && table.tHead.rows.length;
    if (!authoredHead && !options.mapping) {
      runtime.issue('results', table, 'A results table needs authored headers or a column mapping.');
      return null;
    }
    var template = authoredHead ? table.tHead.cloneNode(true) : document.createElement('thead');
    if (!template.rows.length) template.insertRow();
    var caps = data ? OffPrint._dataSource.limits(table, options) : { maxBytes: 1024 * 1024, maxRows: 5000 };
    var authoredKeyField = OffPrint._data(table, 'row-key', null)?.trim();

    function prepare(records, mapping, parsed, values) {
      if (!Array.isArray(records) || records.some(function (record) {
        return !record || typeof record !== 'object' || Array.isArray(record);
      })) throw new Error('Results need an array of records.');
      if (records.length > caps.maxRows) throw new Error('Results exceed the ' + caps.maxRows + '-row limit.');
      var head = template.cloneNode(true);
      var row = head.rows[head.rows.length - 1];
      var originals = Array.from(row.cells);
      function key(cell) {
        return (cell.getAttribute('data-op-field') || cell.textContent).trim();
      }
      var columns = originals.map(function (cell) {
        return { field: key(cell), strict: cell.hasAttribute('data-op-field') };
      });
      var keyField = authoredKeyField ?? (mapping && Object.hasOwn(mapping, 'recordKey') ? mapping.recordKey : declaration.recordKey);
      if (mapping !== undefined) {
        if (!data) throw new Error('Enable data to use an explicit results mapping.');
        var mapped = Array.isArray(mapping?.columns) ? mapping.columns.map(function (column) {
          return data.field(declaration, column);
        }) : null;
        columns = data.columns(records, { columns: mapped }, null, parsed).map(function (col, i) {
          return Object.assign({}, mapped[i], col, { strict: true });
        });
        row.textContent = '';
      } else if (data) {
        data.columns(records, undefined, template, parsed);
        columns = columns.map(function (column) { return data.field(declaration, column); });
      }
      columns.forEach(function (col, i) {
        var cell = mapping === undefined ? originals[i] :
          originals.find(function (th) { return key(th) === col.field; }) || document.createElement('th');
        if (col.label !== undefined || col.unit || !cell.textContent.trim()) {
          cell.textContent = (col.label ?? (cell.textContent.trim() || col.field)) + (col.unit ? ' (' + col.unit + ')' : '');
        }
        if (mapping !== undefined) {
          cell.setAttribute('data-op-field', col.field);
          cell.setAttribute('scope', 'col');
          row.appendChild(cell);
        }
        col.readInterval = data?.interval(records, col.interval, parsed, 'Results column ' + JSON.stringify(col.field));
        col.labels = new Map(data?.categories(declaration, col.field)?.map(function (choice) {
          return [choice.value, choice.label];
        }));
      });
      var cells = new Map();
      records.forEach(function (record) {
        cells.set(record, columns.map(function (col) {
          var field = col.field;
          if (!col.strict && !Object.hasOwn(record, field)) {
            field = Object.keys(record).find(function (key) { return key.toLowerCase() === col.field.toLowerCase(); });
          }
          var value = field === undefined || !Object.hasOwn(record, field) ? null : record[field];
          if ((col.strict && !Object.hasOwn(record, col.field)) ||
              (value !== null && !['number', 'boolean', 'string'].includes(typeof value)) ||
              (typeof value === 'number' && !Number.isFinite(value))) {
            throw new Error('Results field "' + col.field + '" must contain a scalar value.');
          }
          var text = value == null ? '' : String(value);
          var interval = col.readInterval?.(record);
          if (interval && !Number.isFinite(parseCell(text))) {
            throw new Error('Results column ' + JSON.stringify(col.field) + ' needs a finite estimate to supply an interval.');
          }
          var display = value == null ? '' : col.labels.get(text) ?? data?.numberText(value, col.digits) ?? text;
          return { text: text, display: display, interval: interval, digits: col.digits };
        }));
      });
      var rows = filter ? filter.rows(records, parsed, values) : records;
      var body = document.createElement('tbody');
      rows.forEach(function (record) {
        var row = body.insertRow();
        var identity = keyField && Object.hasOwn(record, keyField) ? rowKey(record[keyField]) : '';
        if (identity) row.setAttribute('data-op-results-key', identity);
        cells.get(record).forEach(function (entry) {
          var cell = row.insertCell();
          cell.textContent = entry.display;
          if (entry.interval || entry.display !== entry.text) cell.setAttribute('data-op-value', entry.text);
          if (entry.interval) {
            cell.appendChild(make('span', 'op-results-interval', OffPrint._interval.text(entry.interval, function (value) {
              return data.numberText(value, entry.digits);
            })));
          }
        });
      });
      var noMatches = Boolean(filter && !rows.length);
      return { head: head, body: body, labels: columns.map(function (col) { return col.labels; }),
        keyed: Boolean(keyField), noMatches: noMatches, referenceTexts: noMatches ?
        columns.map(function (_, c) { return records.map(function (record) { return cells.get(record)[c].text; }); }) : null };
    }

    function localRecords(records, mapping, parsed) {
      function refilter(values) {
        var prepared = prepare(records, mapping, parsed, values);
        if (filter && filter.scope) prepared.refilter = refilter;
        return prepared;
      }
      return refilter();
    }

    var original;
    var current;
    var rendering = true;
    function onFilter(origin) {
      if (!rendering) {
        controller.change(origin);
        track?.(origin);
      }
    }
    var track = OffPrint._readerState?.watch('results', table, function () {
      var view = current?.interaction;
      if (!view) return undefined;
      var filters = view.snapshot();
      return { sort: view.sort(), filters: filters.filters, chips: filters.chips };
    }, function (saved) {
      var view = current?.interaction;
      if (!view || !saved || !saved.filters || !Array.isArray(saved.chips)) return false;
      var previous = view.sort();
      if (!view.sortBy(saved.sort)) return false;
      var accepted = view.filter ? view.filter.restore(saved) : !Object.keys(saved.filters).length && !saved.chips.length;
      if (!accepted) view.sortBy(previous);
      return accepted;
    }, { order: 10, current: function () { return true; } });
    var controller = runtime.controller('results', table, {
      prepare: function (records) {
        if (uploadInputs.has(records)) {
          var input = data.input(uploadInputs.get(records), OffPrint._data(table, 'source', null), 0);
          if (input.bytes > caps.maxBytes) throw new Error('The file exceeds this table’s size limit.');
          var value = data.transform(options, table, input);
          if (filter && value !== input.snapshot.value && data.size(JSON.stringify(value)) > caps.maxBytes) {
            throw new Error('Transformed data exceeds the table’s size limit.');
          }
          if (options.transformOutput === 'spec') return prepare(value.records, value.mapping);
          if (!options.mapping && !OffPrint.data.table(input.parsed)) {
            throw new Error('A results table needs CSV or a list of flat records.');
          }
          return localRecords(value, options.mapping, value === input.snapshot.value ? input.parsed : null);
        }
        if (data) {
          var parsed = data.input({ type: 'value', value: records }, null, 0);
          if (parsed.bytes > caps.maxBytes) throw new Error('Results exceed this table’s size limit.');
          records = parsed.snapshot.value;
        }
        return localRecords(records, options.mapping);
      },
      render: function (prepared, origin) {
        if (!prepared && !original) return;
        if (!prepared) prepared = original;
        if (current === original && prepared === original) return;
        var moveRows = origin === 'init' ? null : captureRowMotion(table);
        rendering = true;
        var previous = current && current.interaction;
        var active = previous && previous.filter;
        if (active) { active.close(false); active.bar.remove(); }
        CONTROLLERS.delete(table);
        BARS.delete(table);
        if (current) current.sections.forEach(function (section) { section.remove(); });
        if (prepared.keyed) keyedResults.add(table);
        else keyedResults.delete(table);
        if (prepared === original) {
          current = original;
          original.sections.forEach(function (section) { table.appendChild(section); });
          var filter = original.interaction && original.interaction.filter;
          if (filter) {
            table.before(filter.bar);
            CONTROLLERS.set(table, filter.api);
            BARS.set(table, filter.bar);
          }
        } else {
          var head = prepared.head.cloneNode(true);
          var body = prepared.body.cloneNode(true);
          table.appendChild(head);
          table.appendChild(body);
          table.classList.remove('op-results');
          var interaction = enhance(table, {
            sort: previous && previous.sort(), filters: active && active.snapshot(), onFilter: onFilter,
            referenceTexts: prepared.referenceTexts, noMatches: prepared.noMatches, labels: prepared.labels
          });
          if (prepared.noMatches && interaction && !interaction.filter) {
            var empty = table.createTBody();
            var cell = empty.insertRow().insertCell();
            cell.colSpan = Math.max(1, head.rows[head.rows.length - 1].cells.length);
            cell.setAttribute('role', 'status');
            cell.textContent = 'No rows match these filters.';
          }
          current = { interaction: interaction, sections: [head].concat(Array.from(table.tBodies)) };
        }
        rendering = false;
        moveRows?.();
      },
      snapshot: function () { return current && current.interaction ? current.interaction.snapshot() : null; }
    }, 'filter');
    resultViews.set(table, controller.api);
    var interaction = authoredHead && table.tBodies[0] ? enhance(table, { onFilter: onFilter }) : null;
    original = current = { interaction: interaction, sections: [table.tHead].concat(Array.from(table.tBodies)).filter(Boolean) };
    rendering = false;
    if (named) data.binding('results', table, options, function (records, mapping, input, spec, caps, values) {
      if (spec) return prepare(records && records.records, records && records.mapping);
      return prepare(records, mapping, records === input.snapshot.value ? input.parsed : null, values);
    }, filter).mount(controller);
    else controller.start(original);
    if (!controller.api.snapshot() && interaction) controller.change('init');
    return controller.api;
  }

  OffPrint._results = {
    enhance: enhance,
    mount: mount,
    get: function (target) { return resultViews.get(OffPrint._dataViews.target(target)) || null; },
    _upload: function (entry) {
      var input = {};
      uploadInputs.set(input, entry);
      return input;
    },
    parseCell: parseCell,
    numericColumn: numericColumn,
    sortOrder: sortOrder,
    best: best,
    heat: heat,
    heatRange: heatRange,
    threshold: threshold,
    verdict: verdict,
    timeValue: timeValue,
    timeColumn: timeColumn,
    passes: passes,
    parseChips: parseChips,
    condition: condition,
    // { set(column, filter), chip(label, on), clear(), shown() } for a filtered table, or null.
    filters: function (table) { return CONTROLLERS ? CONTROLLERS.get(table) || null : null; },
    bar: function (table) { return BARS ? BARS.get(table) || null : null; }
  };

  OffPrint.register('results', function () {
    OffPrint._all('table[data-op-results]').forEach(function (table) {
      if (!OffPrint._dataViews) enhance(table);
      else if (!table.classList.contains('op-results') &&
        !table.closest('[data-op-data-view]:not(.op-data-ready)')) mount(table);
    });
  });
})(typeof window !== 'undefined' ? window : globalThis);
