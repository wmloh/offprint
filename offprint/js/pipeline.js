// Pipeline block diagrams: structured HTML blocks, operator glyphs, and nested groups placed in ranked columns and joined by curved or right-angled SVG lines.
(function (root) {
  'use strict';

  var OffPrint = root.OffPrint;
  if (!OffPrint || !OffPrint._diagram) {
    if (typeof console !== 'undefined') console.warn('[offprint] pipeline.js needs diagram.js loaded before it.');
    return;
  }

  var items = OffPrint._items;
  var sequence = OffPrint._sequence;
  var detail = OffPrint._detail;
  var diagram = OffPrint._diagram;
  var FIELDS = ['eyebrow', 'headline', 'description'];
  var SIDES = diagram.sides;
  var STEM = 12;
  var ARROW = 8;
  var GAP = 5;
  // Right-angled lines keep MARGIN from items and round corners by CORNER; skip lines clear items by CLEAR and stack LANE apart.
  var MARGIN = 12;
  var CORNER = 6;
  var CLEAR = 16;
  var LANE = 10;
  var KINDS = ['block', 'junction', 'group', 'op'];
  var NOUNS = { block: 'block', junction: 'junction', group: 'group', op: 'operator' };
  var REPEAT = /^(?:[1-9]\d{0,5}|[A-Za-z][A-Za-z0-9_']{0,7})$/;
  var hosts = new WeakMap();
  var models = new WeakMap();
  var serial = 0;

  // ---- Glyphs: operator symbols, block outlines, and corner marks drawn into small token-styled SVGs ----

  var GLYPH_NAME = /^[a-z][a-z0-9-]*$/;
  var USES = { op: 'operator', shape: 'shape', mark: 'mark' };
  var PORTS = ['circle', 'box', 'center', 'side'];
  var MARK = 16;
  var glyphs = new Map();
  var failed = new WeakSet();

  function glyphProblem(name, spec) {
    if (typeof name !== 'string' || !GLYPH_NAME.test(name)) return 'the name must match ^[a-z][a-z0-9-]*$';
    if (glyphs.has(name)) return 'the name is taken';
    if (!spec || typeof spec !== 'object') return 'the spec must be an object';
    if (typeof spec.draw !== 'function') return 'draw must be a function';
    if (spec.use !== undefined && !USES[spec.use]) return 'use must be op, shape, or mark';
    if (spec.port !== undefined && typeof spec.port !== 'function' && !PORTS.includes(spec.port)) {
      return 'port must be circle, box, center, side, or a function';
    }
    if (spec.ratio !== undefined && typeof spec.ratio !== 'function' && !(spec.ratio > 0)) return 'ratio must be a positive number or a function';
    if (spec.label !== undefined && typeof spec.label !== 'string') return 'label must be a string';
    return '';
  }

  // Register a glyph for data-op-op (use "op", the default), data-op-shape (use "shape"), or data-op-mark (use "mark").
  function glyph(name, spec) {
    var problem = glyphProblem(name, spec);
    if (problem) {
      OffPrint._warnOnce('pipeline-glyph:' + name + ':' + problem, 'Pipeline glyph ' + JSON.stringify(name) + ' was not registered: ' + problem + '.');
      return false;
    }
    var use = spec.use || 'op';
    glyphs.set(name, {
      name: name, use: use, draw: spec.draw, port: spec.port || (use === 'shape' ? 'side' : 'circle'), ratio: spec.ratio || 1,
      label: spec.label || name.charAt(0).toUpperCase() + name.slice(1).replace(/-/g, ' ')
    });
    return true;
  }

  function glyphNames(use) {
    return Array.from(glyphs.values()).filter(function (g) { return !use || g.use === use; }).map(function (g) { return g.name; });
  }

  // A port in the glyph's own box: toward is the outward unit direction of the line, side its block side.
  function glyphPort(g, box, toward, side) {
    var cx = box.width / 2;
    var cy = box.height / 2;
    var port = g.port;
    var p;
    if (typeof port === 'function') {
      try { p = port(box, toward, side); } catch (error) { p = null; }
      if (Array.isArray(p) && p.length === 2 && p.every(Number.isFinite)) return p;
      OffPrint._warnOnce('pipeline-glyph-port:' + g.name, 'Pipeline glyph "' + g.name + '" port did not return an [x, y] point; using its centre.');
      return [cx, cy];
    }
    if (port === 'center') return [cx, cy];
    if (port === 'side') return [cx + SIDES[side][0] * cx, cy + SIDES[side][1] * cy];
    if (port === 'box') {
      var t = Math.min(toward[0] ? cx / Math.abs(toward[0]) : Infinity, toward[1] ? cy / Math.abs(toward[1]) : Infinity);
      return [cx + toward[0] * t, cy + toward[1] * t];
    }
    var s = 1 / Math.sqrt(Math.pow(toward[0] / cx, 2) + Math.pow(toward[1] / cy, 2));
    return [cx + toward[0] * s, cy + toward[1] * s];
  }

  var glyphKit = {
    svg: function (name, attrs, parent) { return diagram.svg(name, attrs, parent); }
  };

  function ring(svg, box) {
    var r = Math.min(box.width, box.height) / 2;
    diagram.svg('circle', { class: 'op-pipe-glyph-fill', cx: box.width / 2, cy: box.height / 2, r: r }, svg);
    return r;
  }

  function strokes(svg, d) {
    diagram.svg('path', { class: 'op-pipe-glyph-line', d: d }, svg);
  }

  function cross(svg, box, angle) {
    var r = ring(svg, box) * 0.55;
    var cx = box.width / 2;
    var cy = box.height / 2;
    var a = [Math.cos(angle) * r, Math.sin(angle) * r];
    strokes(svg, 'M' + (cx - a[0]) + ' ' + (cy - a[1]) + 'L' + (cx + a[0]) + ' ' + (cy + a[1]) +
      'M' + (cx + a[1]) + ' ' + (cy - a[0]) + 'L' + (cx - a[1]) + ' ' + (cy + a[0]));
  }

  function polygon(svg, points, extra) {
    diagram.svg('polygon', { class: 'op-pipe-glyph-fill' + (extra ? ' ' + extra : ''), points: points.map(function (p) { return p.join(','); }).join(' ') }, svg);
  }

  // Trapezoids taper along the flow; their cross-side ports sit on the slanted edges.
  function trapezoid(narrow) {
    function taper(box) { return (box.down ? box.width : box.height) * 0.18; }
    return {
      use: 'shape', label: narrow ? 'Trapezoid' : 'Reverse trapezoid',
      draw: function (svg, box) {
        var w = box.width;
        var h = box.height;
        var t = taper(box);
        var a = narrow ? 0 : t;
        var b = narrow ? t : 0;
        polygon(svg, box.down ? [[a, 0], [w - a, 0], [w - b, h], [b, h]] : [[0, a], [w, b], [w, h - b], [0, h - a]]);
      },
      port: function (box, toward, side) {
        var inset = taper(box) / 2;
        var d = SIDES[side];
        var cross = box.down ? d[0] : d[1];
        var p = [box.width / 2 + d[0] * box.width / 2, box.height / 2 + d[1] * box.height / 2];
        if (cross) p[box.down ? 0 : 1] -= cross * inset;
        return p;
      }
    };
  }

  // Sheets stepped back by the depth token; the front sheet sits bottom-left.
  function sheets(svg, box, count) {
    var n = Math.max(1, count);
    var step = n > 1 ? box.depth / (n - 1) : 0;
    for (var k = n - 1; k >= 0; k--) {
      var x = k * step;
      var y = (n - 1 - k) * step;
      diagram.svg('rect', { class: 'op-pipe-glyph-fill' + (k ? ' op-pipe-glyph-back' : ''), x: x, y: y,
        width: box.width - box.depth, height: box.height - box.depth, rx: 2 }, svg);
    }
  }

  glyph('add', { label: 'Add', draw: function (svg, box) { cross(svg, box, 0); } });
  glyph('mul', { label: 'Multiply', draw: function (svg, box) { cross(svg, box, Math.PI / 4); } });
  glyph('concat', {
    label: 'Concatenate',
    draw: function (svg, box) {
      var r = ring(svg, box) * 0.5;
      var cx = box.width / 2;
      var cy = box.height / 2;
      strokes(svg, [-0.3, 0.3].map(function (k) { return 'M' + (cx + k * r) + ' ' + (cy - r) + 'V' + (cy + r); }).join(''));
    }
  });
  glyph('sigmoid', {
    label: 'Sigmoid',
    draw: function (svg, box) {
      var r = ring(svg, box);
      var cx = box.width / 2;
      var cy = box.height / 2;
      strokes(svg, 'M' + (cx - r * 0.6) + ' ' + (cy + r * 0.4) + 'C' + cx + ' ' + (cy + r * 0.4) + ' ' + cx + ' ' + (cy - r * 0.4) +
        ' ' + (cx + r * 0.6) + ' ' + (cy - r * 0.4));
    }
  });
  glyph('softmax', {
    label: 'Softmax', ratio: 2.75, port: 'box',
    draw: function (svg, box) {
      diagram.svg('rect', { class: 'op-pipe-glyph-fill', x: 0, y: 0, width: box.width, height: box.height, rx: box.height / 2 }, svg);
      diagram.svg('text', { class: 'op-pipe-glyph-text', x: box.width / 2, y: box.height / 2, 'text-anchor': 'middle', 'dominant-baseline': 'central' }, svg)
        .textContent = 'softmax';
    }
  });
  glyph('tokens', {
    label: 'Tokens', port: 'box',
    ratio: function (count) { var n = count || 4; return n + (n - 1) * 0.25; },
    draw: function (svg, box) {
      var n = box.count || 4;
      var side = box.height;
      for (var i = 0; i < n; i++) {
        diagram.svg('rect', { class: 'op-pipe-glyph-fill', x: i * side * 1.25, y: 0, width: side, height: side, rx: 2 }, svg);
      }
    }
  });
  glyph('trapezoid', trapezoid(true));
  glyph('trapezoid-reverse', trapezoid(false));
  glyph('box3d', {
    use: 'shape', label: '3D box',
    draw: function (svg, box) {
      var w = box.width;
      var h = box.height;
      var d = box.depth;
      diagram.svg('rect', { class: 'op-pipe-glyph-fill', x: 0, y: d, width: w - d, height: h - d }, svg);
      polygon(svg, [[0, d], [d, 0], [w, 0], [w - d, d]], 'op-pipe-glyph-back');
      polygon(svg, [[w - d, d], [w, 0], [w, h - d], [w - d, h]], 'op-pipe-glyph-side');
    }
  });
  glyph('stack', { use: 'shape', label: 'Feature-map stack', draw: function (svg, box) { sheets(svg, box, box.count || 3); } });
  glyph('frozen', {
    use: 'mark', label: 'Frozen',
    draw: function (svg) {
      strokes(svg, [0, 60, 120].map(function (deg) {
        var a = deg * Math.PI / 180;
        var x = Math.cos(a) * 6.5;
        var y = Math.sin(a) * 6.5;
        return 'M' + (8 - x) + ' ' + (8 - y) + 'L' + (8 + x) + ' ' + (8 + y);
      }).join(''));
    }
  });
  glyph('trainable', {
    use: 'mark', label: 'Trainable',
    draw: function (svg) {
      diagram.svg('path', { class: 'op-pipe-glyph-ink', d: 'M8 1C9 5 13 6.5 13 10.5A5 5 0 0 1 3 10.5C3 8 4.5 6.5 5.5 5.5C5.5 7.5 6.5 8.5 7.5 8.5C7 6 7 3.5 8 1Z' }, svg);
    }
  });
  // An operator with a missing or unknown name still mounts as a plain ring.
  var FALLBACK = { name: '', use: 'op', port: 'circle', ratio: 1, label: 'Operator', draw: function (svg, box) { ring(svg, box); } };

  function glyphSvg(className) {
    return diagram.svg('svg', { class: className, 'aria-hidden': 'true', focusable: 'false' });
  }

  function drawGlyph(g, svg, box) {
    svg.replaceChildren();
    svg.setAttribute('width', box.width);
    svg.setAttribute('height', box.height);
    svg.setAttribute('viewBox', '0 0 ' + box.width + ' ' + box.height);
    try {
      g.draw(svg, box, glyphKit);
    } catch (error) {
      if (failed.has(box.el)) return;
      failed.add(box.el);
      issue(box.el, 'Pipeline glyph "' + g.name + '" failed to draw: ' + (error && error.message || error) + '.', 'Fix the draw function passed to OffPrint.pipeline.glyph.');
    }
  }

  function ratioOf(g, count) {
    var ratio = typeof g.ratio === 'function' ? g.ratio(count) : g.ratio;
    return Number.isFinite(ratio) && ratio > 0 ? ratio : 1;
  }

  // ---- Layout geometry (pure) ----

  function adjacency(count, edges) {
    var out = [];
    var into = [];
    for (var i = 0; i < count; i++) { out.push([]); into.push([]); }
    edges.forEach(function (edge, index) {
      out[edge.from].push(index);
      into[edge.to].push(index);
    });
    return { out: out, into: into };
  }

  // Longest-path ranks over the graph without its back edges. Pinned columns win.
  function ranks(count, edges, pins) {
    var adj = adjacency(count, edges);
    var back = new Set();
    var mark = [];
    function visit(v) {
      mark[v] = 1;
      adj.out[v].forEach(function (index) {
        var w = edges[index].to;
        if (mark[w] === 1) back.add(index);
        else if (!mark[w]) visit(w);
      });
      mark[v] = 2;
    }
    for (var v = 0; v < count; v++) if (!mark[v]) visit(v);

    var indegree = [];
    for (v = 0; v < count; v++) {
      indegree[v] = adj.into[v].filter(function (index) { return !back.has(index); }).length;
    }
    var queue = [];
    for (v = 0; v < count; v++) if (!indegree[v]) queue.push(v);
    var order = [];
    while (queue.length) {
      var next = queue.shift();
      order.push(next);
      adj.out[next].forEach(function (index) {
        if (back.has(index)) return;
        var w = edges[index].to;
        if (--indegree[w] === 0) queue.push(w);
      });
    }
    var rank = [];
    order.forEach(function (node) {
      if (pins[node] != null) {
        rank[node] = pins[node];
        return;
      }
      rank[node] = adj.into[node].reduce(function (r, index) {
        return back.has(index) ? r : Math.max(r, rank[edges[index].from] + 1);
      }, 0);
    });
    // Pull unpinned sources next to their earliest successor.
    order.slice().reverse().forEach(function (node) {
      if (pins[node] != null || adj.into[node].some(function (index) { return !back.has(index); })) return;
      var next = adj.out[node].filter(function (index) { return !back.has(index); })
        .map(function (index) { return rank[edges[index].to]; });
      if (next.length) rank[node] = Math.max(rank[node], Math.min.apply(null, next) - 1);
    });
    return { rank: rank, back: back };
  }

  // Cross positions in half rows, so a fork source can sit midway between two branches.
  function rows(count, edges, rank, pins) {
    var preds = [];
    var succs = [];
    for (var v = 0; v < count; v++) { preds.push([]); succs.push([]); }
    edges.forEach(function (edge) {
      if (rank[edge.to] > rank[edge.from]) {
        preds[edge.to].push(edge.from);
        succs[edge.from].push(edge.to);
      }
    });
    var layers = [];
    for (v = 0; v < count; v++) (layers[rank[v]] = layers[rank[v]] || []).push(v);
    var pos = [];
    layers.forEach(function (list) { list.forEach(function (node, i) { pos[node] = i; }); });

    function sweep(list, neighbors) {
      var key = {};
      list.forEach(function (node) {
        var near = neighbors[node];
        key[node] = pins[node] != null ? pins[node] / 2 : near.length ? diagram.mean(near.map(function (u) { return pos[u]; })) : pos[node];
      });
      list.sort(function (a, b) { return key[a] - key[b] || pos[a] - pos[b]; });
      list.forEach(function (node, i) { pos[node] = i; });
    }
    for (var pass = 0; pass < 4; pass++) {
      layers.forEach(function (list) { sweep(list, preds); });
      for (var r = layers.length - 1; r >= 0; r--) if (layers[r]) sweep(layers[r], succs);
    }

    var h = [];
    function taken(list) {
      return list.filter(function (node) { return pins[node] != null; }).map(function (node) { return pins[node]; });
    }
    function clashes(fixed, at, self) {
      return fixed.some(function (other) { return other !== self && Math.abs(other - at) < 2; });
    }
    layers.forEach(function (list) {
      var fixed = taken(list);
      var last = -Infinity;
      list.forEach(function (node) {
        if (pins[node] != null) {
          h[node] = pins[node];
          last = Math.max(last, h[node]);
          return;
        }
        var placed = preds[node].filter(function (u) { return h[u] !== undefined; });
        var want = placed.length ? Math.round(diagram.mean(placed.map(function (u) { return h[u]; }))) : 0;
        var at = Math.max(want, last + 2);
        while (clashes(fixed, at)) at++;
        h[node] = at;
        last = at;
      });
    });

    // Center fork sources on their branches, then let single-successor sources follow them.
    for (var rank_ = layers.length - 1; rank_ >= 0; rank_--) {
      var list = layers[rank_];
      if (!list) continue;
      list.sort(function (a, b) { return h[a] - h[b]; });
      var fixed = taken(list);
      list.forEach(function (node, i) {
        if (pins[node] != null || !succs[node].length) return;
        if (preds[node].length && succs[node].length < 2) return;
        var want = Math.round(diagram.mean(succs[node].map(function (u) { return h[u]; })));
        var lo = i > 0 ? h[list[i - 1]] + 2 : 0;
        var hi = i < list.length - 1 ? h[list[i + 1]] - 2 : Infinity;
        want = Math.min(Math.max(want, lo, 0), hi);
        if (want >= lo && !clashes(fixed, want)) h[node] = want;
      });
    }
    return h;
  }

  function chain(parents, v) {
    var list = [];
    for (; v !== -1; v = parents[v]) list.push(v);
    return list;
  }

  // The two sibling ancestors (or the nodes themselves) that a line joins in their closest shared container.
  // Null when one end contains the other.
  function lift(parents, u, v) {
    var up = chain(parents, u);
    var down = chain(parents, v);
    for (var j = 0; j < down.length; j++) {
      for (var i = 0; i < up.length; i++) {
        if (parents[up[i]] === parents[down[j]]) {
          return up[i] === down[j] ? null : { container: parents[up[i]], a: up[i], b: down[j] };
        }
      }
    }
    return null;
  }

  // Ranks and rows inside every container (the top level is -1, groups are their own index), with lines
  // between containers lifted to the sibling groups that hold their ends. Groups then act as single nodes.
  function nest(parents, edges, cols, pins) {
    var lifted = edges.map(function (edge) { return lift(parents, edge.from, edge.to); });
    var rank = [];
    var h = [];
    var back = new Set();
    var containers = [-1].concat(parents.filter(function (p, i) { return p !== -1 && parents.indexOf(p) === i; }));
    containers.forEach(function (c) {
      var members = [];
      parents.forEach(function (p, v) { if (p === c) members.push(v); });
      if (!members.length) return;
      var local = new Map(members.map(function (v, i) { return [v, i]; }));
      var list = [];
      var source = [];
      lifted.forEach(function (link, i) {
        if (link && link.container === c) {
          list.push({ from: local.get(link.a), to: local.get(link.b) });
          source.push(i);
        }
      });
      var graph = ranks(members.length, list, members.map(function (v) { return cols[v]; }));
      var row = rows(members.length, list, graph.rank, members.map(function (v) { return pins[v]; }));
      members.forEach(function (v, i) {
        rank[v] = graph.rank[i];
        h[v] = row[i];
      });
      graph.back.forEach(function (i) { back.add(source[i]); });
    });
    return { rank: rank, h: h, back: back, lifted: lifted };
  }

  // "col row; col row" in one-based grid units; rows accept halves.
  function parseVia(text) {
    if (!text || !text.trim()) return [];
    var points = text.split(';').map(function (pair) {
      var parts = pair.trim().split(/[\s,]+/).map(Number);
      return parts.length === 2 && parts.every(Number.isFinite) ? [parts[0] - 1, (parts[1] - 1) * 2] : null;
    });
    return points.includes(null) ? null : points;
  }

  // ---- Right-angled routing (pure) ----

  var DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]];
  var EPS = 0.5;

  function dirIndex(d) {
    return d ? DIRS.findIndex(function (k) { return k[0] === Math.sign(Math.round(d[0])) && k[1] === Math.sign(Math.round(d[1])); }) : -1;
  }

  // The axis direction closest to a vector.
  function axisOf(v) {
    return Math.abs(v[0]) >= Math.abs(v[1]) ? [v[0] < 0 ? -1 : 1, 0] : [0, v[1] < 0 ? -1 : 1];
  }

  // Boxes are [x0, y0, x1, y1]; touching a box edge is allowed, entering its interior is not.
  function hits(box, a, b) {
    return Math.max(a[0], b[0]) > box[0] + EPS && Math.min(a[0], b[0]) < box[2] - EPS &&
      Math.max(a[1], b[1]) > box[1] + EPS && Math.min(a[1], b[1]) < box[3] - EPS;
  }

  function clear(boxes, list) {
    for (var i = 1; i < list.length; i++) {
      for (var k = 0; k < boxes.length; k++) if (hits(boxes[k], list[i - 1], list[i])) return false;
    }
    return true;
  }

  function same(a, b) { return Math.abs(a[0] - b[0]) < 1e-6 && Math.abs(a[1] - b[1]) < 1e-6; }

  // Drop repeated points and the middle of straight runs.
  function simplify(points) {
    var out = [];
    points.forEach(function (p) {
      if (out.length && same(out[out.length - 1], p)) return;
      if (out.length > 1) {
        var a = out[out.length - 2];
        var b = out[out.length - 1];
        // Only a point inside a straight run goes; a turn back stays.
        var run = (a[0] === b[0] && b[0] === p[0]) || (a[1] === b[1] && b[1] === p[1]);
        if (run && (b[0] - a[0]) * (p[0] - b[0]) + (b[1] - a[1]) * (p[1] - b[1]) >= 0) out.pop();
      }
      out.push(p);
    });
    return out;
  }

  function sorted(values) {
    return values.sort(function (a, b) { return a - b; }).filter(function (v, i, list) { return !i || v - list[i - 1] > 1e-6; });
  }

  function edgesOf(boxes, axis) {
    var list = [];
    boxes.forEach(function (b) { list.push(b[axis], b[axis + 2]); });
    return list;
  }

  // The first point a stub reaches: the inflated edge of its own box, or a margin away from a bare point.
  function stub(p, dir, rect, margin) {
    if (!dir) return p;
    if (!rect) return diagram.add(p, diagram.mul(dir, margin));
    var q = p.slice();
    var axis = dir[0] ? 0 : 1;
    var lo = axis ? rect.y : rect.x;
    var hi = lo + (axis ? rect.h : rect.w);
    q[axis] = dir[axis] > 0 ? Math.max(p[axis], hi + margin) : Math.min(p[axis], lo - margin);
    return q;
  }

  // Fewest bends, then shortest length, over a grid of the inflated box edges. Directions are travel directions; null leaves them free.
  function gridRoute(a, startDir, z, endDir, boxes, bend) {
    var xs = sorted([a[0], z[0]].concat(edgesOf(boxes, 0)));
    var ys = sorted([a[1], z[1]].concat(edgesOf(boxes, 1)));
    var nx = xs.length;
    var ny = ys.length;
    function find(list, v) { return list.findIndex(function (w) { return Math.abs(w - v) < 1e-6; }); }
    var start = [find(xs, a[0]), find(ys, a[1])];
    var goal = [find(xs, z[0]), find(ys, z[1])];
    // Open grid steps: horizontal from (i, j) to (i + 1, j), vertical from (i, j) to (i, j + 1).
    var openX = [];
    var openY = [];
    for (var j = 0; j < ny; j++) {
      for (var i = 0; i < nx; i++) {
        var p = [xs[i], ys[j]];
        openX[j * nx + i] = i < nx - 1 && boxes.every(function (b) { return !hits(b, p, [xs[i + 1], ys[j]]); });
        openY[j * nx + i] = j < ny - 1 && boxes.every(function (b) { return !hits(b, p, [xs[i], ys[j + 1]]); });
      }
    }
    function open(i, j, k) {
      if (k === 0) return openX[j * nx + i];
      if (k === 2) return i > 0 && openX[j * nx + i - 1];
      if (k === 1) return openY[j * nx + i];
      return j > 0 && openY[(j - 1) * nx + i];
    }
    var first = dirIndex(startDir);
    var last = dirIndex(endDir);
    var cost = new Map();
    var prev = new Map();
    var heap = [];
    function push(item) {
      heap.push(item);
      for (var n = heap.length - 1; n > 0;) {
        var up = (n - 1) >> 1;
        if (heap[up][0] <= heap[n][0]) break;
        var t = heap[up]; heap[up] = heap[n]; heap[n] = t; n = up;
      }
    }
    function pop() {
      var top = heap[0];
      var end = heap.pop();
      if (heap.length) {
        heap[0] = end;
        for (var n = 0; ;) {
          var l = 2 * n + 1;
          var r = l + 1;
          var m = n;
          if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
          if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
          if (m === n) break;
          var t = heap[m]; heap[m] = heap[n]; heap[n] = t; n = m;
        }
      }
      return top;
    }
    var key0 = (start[1] * nx + start[0]) * 5 + first + 1;
    cost.set(key0, 0);
    push([0, start[0], start[1], first, key0]);
    var best = null;
    while (heap.length) {
      var item = pop();
      var c = item[0];
      if (c > cost.get(item[4])) continue;
      if (best && c >= best.cost) break;
      var ci = item[1];
      var cj = item[2];
      var d = item[3];
      if (ci === goal[0] && cj === goal[1]) {
        if (last >= 0 && d === (last + 2) % 4) continue;
        var total = c + (last >= 0 && d !== last ? bend : 0);
        if (!best || total < best.cost) best = { cost: total, key: item[4] };
        continue;
      }
      for (var k = 0; k < 4; k++) {
        if (d >= 0 && k === (d + 2) % 4 || !open(ci, cj, k)) continue;
        var ni = ci + DIRS[k][0];
        var nj = cj + DIRS[k][1];
        var next = c + Math.abs(xs[ni] - xs[ci]) + Math.abs(ys[nj] - ys[cj]) + (d >= 0 && k !== d ? bend : 0);
        var key = (nj * nx + ni) * 5 + k + 1;
        if (cost.has(key) && cost.get(key) <= next) continue;
        cost.set(key, next);
        prev.set(key, item[4]);
        push([next, ni, nj, k, key]);
      }
    }
    if (!best) return null;
    var points = [];
    for (var at = best.key; at !== undefined; at = prev.get(at)) {
      var cell = Math.floor(at / 5);
      points.unshift([xs[cell % nx], ys[Math.floor(cell / nx)]]);
    }
    return points;
  }

  // Slide each inner segment to the middle of the free span between its neighbours, so lines run down the gaps.
  // End segments keep at least margin, and the boxes holding the end points are left out.
  function nudge(points, boxes, margin) {
    var list = points.map(function (p) { return p.slice(); });
    var last = list.length - 1;
    boxes = boxes.filter(function (b) { return ![list[0], list[last]].some(function (p) { return within(b, p); }); });
    for (var k = 1; k + 2 <= last; k++) {
      var axis = list[k][0] === list[k + 1][0] ? 0 : 1;
      var before = list[k - 1][axis];
      var after = list[k + 2][axis];
      var lo = Math.min(before, after);
      var hi = Math.max(before, after);
      var now = list[k][axis];
      if (now < lo - 1e-6 || now > hi + 1e-6 || hi - lo < 1e-6) continue;
      if (k === 1) { if (before === lo) lo += margin; else hi -= margin; }
      if (k + 2 === last) { if (after === lo) lo += margin; else hi -= margin; }
      if (lo > hi || now < lo - 1e-6 || now > hi + 1e-6) continue;
      var test = function (v) {
        var p = list[k].slice();
        var q = list[k + 1].slice();
        p[axis] = v;
        q[axis] = v;
        return clear(boxes, [list[k - 1], p, q, list[k + 2]]);
      };
      var cuts = sorted([lo, hi, now].concat(edgesOf(boxes, axis)).filter(function (v) { return v >= lo && v <= hi; }));
      var at = cuts.findIndex(function (v) { return Math.abs(v - now) < 1e-6; });
      if (at < 0) continue;
      var left = at;
      var right = at;
      while (left > 0 && test((cuts[left - 1] + cuts[left]) / 2)) left--;
      while (right < cuts.length - 1 && test((cuts[right] + cuts[right + 1]) / 2)) right++;
      var v = (cuts[left] + cuts[right]) / 2;
      if (test(v)) {
        list[k][axis] = v;
        list[k + 1][axis] = v;
      }
    }
    return list;
  }

  function within(b, p) {
    return p[0] > b[0] + EPS && p[0] < b[2] - EPS && p[1] > b[1] + EPS && p[1] < b[3] - EPS;
  }

  // A right-angled route from start to end around the rects (stage {x, y, w, h}), through optional via points.
  function orthogonal(spec) {
    var margin = spec.margin;
    var boxes = spec.rects.map(function (r) { return [r.x - margin, r.y - margin, r.x + r.w + margin, r.y + r.h + margin]; });
    var a = stub(spec.start, spec.startDir, spec.startRect, margin);
    var z = stub(spec.end, spec.endDir && diagram.mul(spec.endDir, -1), spec.endRect, margin);
    // Facing ends closer than two margins meet halfway instead.
    if (spec.startDir && spec.endDir && !(spec.via || []).length) {
      var axis = spec.startDir[0] ? 0 : 1;
      var d = spec.startDir[axis];
      if (spec.endDir[axis] === d && (z[axis] - a[axis]) * d < 0) {
        a = a.slice();
        z = z.slice();
        a[axis] = z[axis] = (spec.start[axis] + spec.end[axis]) / 2;
      }
    }
    var stops = [a].concat(spec.via || [], [z]);
    // A stop inside an inflated box (a tight layout) frees that box.
    boxes = boxes.filter(function (b) { return !stops.some(function (p) { return within(b, p); }); });
    var path = [];
    for (var i = 1; i < stops.length; i++) {
      var leg = gridRoute(stops[i - 1], i === 1 ? spec.startDir : null, stops[i], i === stops.length - 1 ? spec.endDir : null, boxes, spec.bend || 40);
      // With no way around, cross the items rather than leave the grid.
      leg = leg || gridRoute(stops[i - 1], i === 1 ? spec.startDir : null, stops[i], i === stops.length - 1 ? spec.endDir : null, [], spec.bend || 40);
      path = path.concat(leg || [stops[i - 1], stops[i]]);
    }
    return simplify(nudge(simplify([spec.start].concat(path, [spec.end])), boxes, margin));
  }

  // Cubic segments for a polyline, with corners rounded by up to radius.
  function rounded(points, radius) {
    var segments = [];
    function line(a, b) {
      if (!same(a, b)) segments.push([a, diagram.add(a, diagram.mul(diagram.sub(b, a), 1 / 3)), diagram.add(a, diagram.mul(diagram.sub(b, a), 2 / 3)), b]);
    }
    var at = points[0];
    for (var i = 1; i < points.length - 1; i++) {
      var p = points[i];
      var din = diagram.sub(p, points[i - 1]);
      var dout = diagram.sub(points[i + 1], p);
      var r = Math.min(radius, diagram.length(din) / 2, diagram.length(dout) / 2);
      var u = diagram.unit(din);
      var w = diagram.unit(dout);
      var a = diagram.sub(p, diagram.mul(u, r));
      var b = diagram.add(p, diagram.mul(w, r));
      line(at, a);
      if (r > 0) segments.push([a, diagram.add(a, diagram.mul(u, r * 0.55)), diagram.sub(b, diagram.mul(w, r * 0.55)), b]);
      at = b;
    }
    line(at, points[points.length - 1]);
    if (!segments.length) line(points[0], diagram.add(points[0], [0.01, 0]));
    return segments;
  }

  // The point and travel direction at a distance along a polyline (a fraction of its length when fraction is true).
  function along(poly, at, fraction) {
    var lengths = [];
    var total = 0;
    for (var i = 1; i < poly.length; i++) {
      lengths.push(diagram.length(diagram.sub(poly[i], poly[i - 1])));
      total += lengths[i - 1];
    }
    var want = Math.min(Math.max(fraction ? at * total : at, 0), total);
    for (i = 0; i < lengths.length; i++) {
      if (want <= lengths[i] || i === lengths.length - 1) {
        var t = lengths[i] ? Math.min(want / lengths[i], 1) : 0;
        var d = diagram.sub(poly[i + 1], poly[i]);
        return { point: diagram.add(poly[i], diagram.mul(d, t)), tangent: diagram.unit(d), total: total };
      }
      want -= lengths[i];
    }
    return { point: poly[0], tangent: [1, 0], total: 0 };
  }

  // ---- Authored markup ----

  function issue(host, message, correction) {
    items.issue('pipeline', host, message, correction);
  }

  function isEmpty(field) {
    return !field.textContent.trim() && !field.querySelector('img, svg, video, canvas, iframe, math, .op-math, input, button');
  }

  function fieldsOf(block) {
    var found = {};
    FIELDS.forEach(function (name) { found[name] = block.querySelector(':scope > .op-pipe-' + name); });
    return found;
  }

  function positive(el, name, half) {
    var value = el.getAttribute('data-op-' + name);
    if (value === null) return null;
    var n = Number(value);
    if (Number.isFinite(n) && n >= 1 && (half ? Number.isInteger(n * 2) : Number.isInteger(n))) return half ? (n - 1) * 2 : n - 1;
    issue(el, 'Invalid data-op-' + name + ' value.', half ? 'Use a row of 1 or more in steps of 0.5.' : 'Use a whole column of 1 or more.');
    return null;
  }

  function kindOf(el) {
    return el.classList ? KINDS.find(function (kind) { return el.classList.contains('op-pipe-' + kind); }) : undefined;
  }

  // The registered glyph named by an item attribute, or null with a diagnostic when it is unknown.
  function glyphOf(el, use, attr) {
    var name = (el.getAttribute('data-op-' + attr) || '').trim();
    if (!name) {
      if (use === 'op') issue(el, 'A pipeline operator needs data-op-op.', 'Name an operator: ' + glyphNames('op').join(', ') + '.');
      return null;
    }
    if (use === 'shape' && name === 'rect') return null;
    var found = glyphs.get(name);
    if (found && found.use === use) return found;
    issue(el, 'Unknown pipeline ' + USES[use] + ' "' + name + '".',
      'Use ' + (use === 'shape' ? ['rect'] : []).concat(glyphNames(use)).join(', ') + ', or register one with OffPrint.pipeline.glyph.');
    return null;
  }

  function countOf(el) {
    var value = el.getAttribute('data-op-count');
    if (value === null) return null;
    var n = Number(value);
    if (Number.isInteger(n) && n >= 1 && n <= 32) return n;
    issue(el, 'Invalid data-op-count value.', 'Use a whole number from 1 to 32.');
    return null;
  }

  function inGlyph(el) {
    for (; el && el.nodeType !== 9; el = el.parentNode) {
      if (el.nodeType === 1 && el.classList && ['op-pipe-glyph', 'op-pipe-shape', 'op-pipe-mark'].some(function (name) {
        return el.classList.contains(name);
      })) return true;
      if (kindOf(el)) return false;
    }
    return false;
  }

  // The block, junction, group, or operator an element belongs to.
  function owner(el) {
    for (; el && el.nodeType === 1; el = el.parentNode) if (kindOf(el)) return el;
    return null;
  }

  function labelOf(group) {
    return group.querySelector(':scope > .op-pipe-group-label');
  }

  function checkGroup(group, inner) {
    var label = labelOf(group);
    if (!label || !label.textContent.trim()) {
      issue(group, 'A pipeline group needs a label.', 'Add a nonempty .op-pipe-group-label as a direct child of li.op-pipe-group.');
    }
    if (!inner || !Array.prototype.some.call(inner.children, kindOf)) {
      issue(group, 'A pipeline group needs a nested .op-pipe-blocks list with at least one item.',
        'Add an ol.op-pipe-blocks child holding li.op-pipe-block, li.op-pipe-junction, li.op-pipe-op, or li.op-pipe-group items.');
    }
    var repeat = group.getAttribute('data-op-repeat');
    if (repeat !== null && !REPEAT.test(repeat.trim())) {
      issue(group, 'Invalid data-op-repeat value.', 'Use a whole number of 1 or more, or a short symbol such as N.');
    }
    var line = group.getAttribute('data-op-line');
    if (line !== null && !/^(solid|dashed|dotted)$/.test(line)) {
      issue(group, 'Invalid data-op-line value on a pipeline group.', 'Use solid, dashed, or dotted.');
    }
    ['width', 'height'].forEach(function (name) {
      if (group.hasAttribute('data-op-' + name)) {
        issue(group, 'A pipeline group ignores data-op-' + name + '.', 'Groups size to their members; set sizes on blocks instead.');
      }
    });
  }

  // Blocks, junctions, and groups in document order, with each item's enclosing group index (-1 at the top level).
  function collect(list) {
    var els = [];
    var parents = [];
    (function walk(ol, parent) {
      Array.prototype.forEach.call(ol.children, function (el) {
        var kind = kindOf(el);
        if (!kind) return;
        var index = els.length;
        els.push(el);
        parents.push(parent);
        if (kind !== 'group') return;
        var inner = el.querySelector(':scope > .op-pipe-blocks');
        checkGroup(el, inner);
        if (inner) walk(inner, index);
      });
    })(list, -1);
    return { els: els, parents: parents };
  }

  function prepare(host) {
    if (models.has(host)) return models.get(host);
    var list = host.querySelector(':scope > .op-pipe-blocks');
    var found = list ? collect(list) : { els: [], parents: [] };
    var els = found.els;
    if (!els.some(function (el) { return kindOf(el) === 'block'; })) {
      issue(host, 'A pipeline needs a .op-pipe-blocks list with at least one block.', 'Add li.op-pipe-block items to an ol.op-pipe-blocks child.');
      models.set(host, null);
      return null;
    }
    var base = host.id || 'op-pipeline-' + (++serial);
    var selectable = els.filter(function (el) { return kindOf(el) !== 'junction'; });
    diagram.prepareNodes(els, selectable, base);
    var steps = host.querySelector(':scope > [data-op-pipeline-steps]');
    var domain = steps && items.domain('pipeline', host, OffPrint._all(':scope > li', steps));
    var model = { list: list, els: els, parents: found.parents, selectable: selectable,
      domain: items.domain('pipeline', host, selectable), steps: steps, stepDomain: domain };
    models.set(host, model.domain ? model : null);
    return models.get(host);
  }

  // Lines between items, plus lines that end on another line (their href or data-op-to names that line's link ID).
  function readEdges(host, nodes, stepIndex, down) {
    var index = new Map(nodes.map(function (node, i) { return [node.el.id, i]; }));
    var named = new Map();
    nodes.forEach(function (node) {
      OffPrint._all('.op-pipe-link', node.el).forEach(function (link) {
        if (owner(link) === node.el && link.id && !index.has(link.id)) named.set(link.id, link);
      });
    });
    var edges = [];
    var pairs = new Map();
    function add(from, id, link) {
      var to = index.get(id);
      var onto = to === undefined ? named.get(id) : null;
      if (onto === link && link) {
        issue(link, 'A pipeline line ends on itself.', 'Point the link at another line or item.');
        return;
      }
      if (!onto && (to === undefined || to === from)) {
        issue(nodes[from].el, to === undefined ? 'A pipeline line points to a missing block "' + id + '".' : 'A pipeline block links to itself.',
          'Use the ID of another block, junction, operator, group, or line link in the same pipeline.');
        return;
      }
      var key = from + '>' + (onto ? '#' + id : to);
      if (pairs.has(key)) {
        if (link) edges[pairs.get(key)].link = link;
        return;
      }
      pairs.set(key, edges.length);
      edges.push({ from: from, to: onto ? -1 : to, ontoLink: onto || null, link: link || null });
    }
    nodes.forEach(function (node, from) {
      (node.el.getAttribute('data-op-to') || '').split(/\s+/).filter(Boolean).forEach(function (id) { add(from, id); });
      OffPrint._all('.op-pipe-link', node.el).forEach(function (link) {
        if (owner(link) !== node.el) return;
        var href = link.getAttribute('href');
        var id = link.getAttribute('data-op-to') || (href && href.charAt(0) === '#' ? decodeURIComponent(href.slice(1)) : null);
        if (id) add(from, id, link);
      });
    });
    var flowAll = items.flag(host, 'flow', 'pipeline');
    var hostRoute = routeOf(host, 'curve');
    var across = down ? ['left', 'right'] : ['top', 'bottom'];
    edges.forEach(function (edge) {
      var link = edge.link;
      var get = function (name) { return link ? link.getAttribute('data-op-' + name) : null; };
      var via = parseVia(get('via'));
      if (via === null) {
        issue(link, 'Invalid data-op-via value.', 'Use one-based "column row" pairs separated by semicolons.');
        via = [];
      }
      ['exit', 'enter'].forEach(function (name) {
        if (get(name) !== null && !SIDES[get(name)]) {
          issue(link, 'Invalid data-op-' + name + ' side.', 'Use top, right, bottom, or left.');
        }
      });
      var arrow = get('arrow') || (edge.to >= 0 && nodes[edge.to].junction ? 'none' : 'end');
      if (!/^(none|end|start|both)$/.test(arrow)) arrow = 'end';
      var line = get('line') || 'solid';
      if (!/^(solid|dashed|dotted)$/.test(line)) line = 'solid';
      edge.label = get('label') || '';
      edge.labelStart = get('label-start') || '';
      edge.labelEnd = get('label-end') || '';
      edge.line = line;
      edge.arrow = arrow;
      edge.color = get('color');
      edge.role = get('role');
      edge.flow = link && link.hasAttribute('data-op-flow') ? items.flag(link, 'flow', 'pipeline') : flowAll;
      edge.exit = SIDES[get('exit')] ? get('exit') : null;
      edge.enter = SIDES[get('enter')] ? get('enter') : null;
      edge.route = link ? routeOf(link, hostRoute) : hostRoute;
      edge.skip = null;
      if (link && link.hasAttribute('data-op-skip')) {
        var side = get('skip').trim();
        if (edge.ontoLink) {
          issue(link, 'A pipeline skip link cannot end on another line.', 'Point data-op-skip links at a block, junction, operator, or group.');
        } else {
          if (side && side !== 'auto' && !across.includes(side)) {
            issue(link, 'Invalid data-op-skip value.', 'Use auto, ' + across.join(', or ') + ' (the sides across the flow).');
            side = '';
          }
          edge.skip = side && side !== 'auto' ? side : 'auto';
          if (via.length) {
            issue(link, 'A pipeline skip link ignores data-op-via.', 'Remove data-op-via or data-op-skip.');
            via = [];
          }
        }
      }
      edge.at = 0.5;
      if (get('at') !== null) {
        var at = Number(get('at'));
        if (!edge.ontoLink) issue(link, 'data-op-at applies only to lines that end on another line.', 'Point the link at a line link ID, or remove data-op-at.');
        else if (get('at').trim() === '' || !(at >= 0 && at <= 1)) issue(link, 'Invalid data-op-at value.', 'Use a fraction from 0 to 1 along the target line.');
        else edge.at = at;
      }
      edge.via = via;
      edge.step = link ? stepIndex(link, null) : null;
    });
    // A line may end on a drawn line that ends on an item, never on another line.
    edges.forEach(function (edge) {
      if (!edge.ontoLink) return;
      var host = edges.find(function (other) { return other.link === edge.ontoLink; });
      var where = edge.link || nodes[edge.from].el;
      var id = edge.ontoLink.id;
      if (!host) issue(where, 'A pipeline line ends on line "' + id + '", which draws nothing.', 'Point it at a .op-pipe-link that draws a line to an item.');
      else if (host.ontoLink) issue(where, 'A pipeline line ends on line "' + id + '", which itself ends on a line.', 'Point it at a line that ends on an item.');
      else {
        edge.host = host;
        edge.to = host.to;
      }
    });
    return edges.filter(function (edge) { return !edge.ontoLink || edge.host; });
  }

  function routeOf(el, fallback) {
    var value = el.getAttribute('data-op-route');
    if (value === null) return fallback;
    if (/^(curve|orthogonal)$/.test(value)) return value;
    issue(el, 'Invalid data-op-route value.', 'Use curve or orthogonal.');
    return fallback;
  }

  // ---- Mounted diagram ----

  function setup(host) {
    var model = prepare(host);
    if (!model) return;
    var down = host.getAttribute('data-op-direction') === 'down';
    if (host.hasAttribute('data-op-direction') && !/^(right|down)$/.test(host.getAttribute('data-op-direction'))) {
      issue(host, 'Invalid data-op-direction value.', 'Use right or down.');
    }
    if (host.hasAttribute('data-op-pipe-style') && host.getAttribute('data-op-pipe-style') !== 'paper') {
      issue(host, 'Invalid data-op-pipe-style value.', 'Use paper, or remove the attribute for the default style.');
    }
    var flowSide = down ? 'bottom' : 'right';
    var backSide = down ? 'right' : 'bottom';
    var opposite = { right: 'left', left: 'right', top: 'bottom', bottom: 'top' };

    function stepIndex(el, fallback) {
      var key = items.key(OffPrint._data(el, 'reveal-step'));
      if (!key || !model.stepDomain) return fallback;
      var index = model.stepDomain.keys.indexOf(key);
      if (index >= 0) return index + 1;
      issue(el, 'Unknown pipeline reveal step "' + key + '".', 'Use a key from the pipeline step list.');
      return fallback;
    }

    var parents = model.parents;
    var nodes = [];
    model.els.forEach(function (el, i) {
      var kind = kindOf(el);
      var parent = parents[i];
      var own = stepIndex(el, null);
      var node = {
        el: el, kind: kind, junction: kind === 'junction', group: kind === 'group', op: kind === 'op', parent: parent, members: [],
        col: positive(el, 'col'), row: positive(el, 'row', true),
        width: kind !== 'group' ? OffPrint._maxWidth(el.getAttribute('data-op-width')) : null,
        height: kind !== 'group' ? OffPrint._maxWidth(el.getAttribute('data-op-height')) : null,
        // Members appear no earlier than their group.
        step: parent === -1 ? own || 1 : Math.max(own || 0, nodes[parent].step),
        rect: null
      };
      if (node.group) {
        var line = el.getAttribute('data-op-line');
        var repeat = (el.getAttribute('data-op-repeat') || '').trim();
        node.line = /^(solid|dashed|dotted)$/.test(line) ? line : 'solid';
        node.repeat = REPEAT.test(repeat) ? repeat : '';
        node.label = labelOf(el);
        node.list = el.querySelector(':scope > .op-pipe-blocks');
      }
      ['shape', 'mark'].forEach(function (attr) {
        if (kind !== 'block' && el.hasAttribute('data-op-' + attr)) {
          issue(el, 'A pipeline ' + NOUNS[kind] + ' ignores data-op-' + attr + '.', 'Set data-op-' + attr + ' on blocks only.');
        }
      });
      if (node.op) node.glyph = glyphOf(el, 'op', 'op') || FALLBACK;
      if (kind === 'block') {
        node.shape = el.hasAttribute('data-op-shape') ? glyphOf(el, 'shape', 'shape') : null;
        node.mark = el.hasAttribute('data-op-mark') ? glyphOf(el, 'mark', 'mark') : null;
      }
      if (node.op || node.shape) node.count = countOf(el);
      if (parent !== -1) nodes[parent].members.push(i);
      nodes.push(node);
    });
    var edges = readEdges(host, nodes, stepIndex, down);
    // Lines onto lines take no part in ranking; they follow the line they end on.
    var ranked = edges.filter(function (edge) { return !edge.host; });
    var graph = nest(parents, ranked, nodes.map(function (node) { return node.col; }), nodes.map(function (node) { return node.row; }));
    var rank = graph.rank;
    var h = graph.h;
    var kept = new Set();
    ranked.forEach(function (edge, i) {
      var link = graph.lifted[i];
      if (!link) {
        issue(edge.link || nodes[edge.from].el, 'A pipeline line joins a group and its own member.',
          'Link a group only to blocks, junctions, or groups outside it.');
        return;
      }
      kept.add(edge);
      edge.container = link.container;
      edge.span = [rank[link.a], rank[link.b]];
      var backward = rank[link.b] < rank[link.a] || graph.back.has(i);
      var same = rank[link.b] === rank[link.a];
      if (edge.skip && (backward || same)) {
        issue(edge.link, 'A pipeline skip link must point forward along the flow.', 'Point data-op-skip links at an item in a later column, or remove data-op-skip.');
        edge.skip = null;
      }
      var exit = same ? (h[link.b] > h[link.a] ? (down ? 'right' : 'bottom') : (down ? 'left' : 'top')) : backward ? backSide : flowSide;
      var enter = same ? opposite[exit] : backward ? backSide : opposite[flowSide];
      // Operators aim lines at the other end, and skip links leave and enter across the flow, unless a side was authored.
      edge.fixed = { exit: Boolean(edge.exit), enter: Boolean(edge.enter) };
      edge.exit = edge.exit || exit;
      edge.enter = edge.enter || enter;
      if (!edge.step) edge.step = Math.max(nodes[edge.from].step, nodes[edge.to].step);
    });
    edges = edges.filter(function (edge) { return edge.host ? kept.has(edge.host) : kept.has(edge); });
    edges.forEach(function (edge) {
      if (!edge.host) return;
      edge.onto = edges.indexOf(edge.host);
      edge.fixed = { exit: Boolean(edge.exit), enter: true };
      edge.enter = null;
      if (!edge.step) edge.step = Math.max(nodes[edge.from].step, edge.host.step);
    });
    var selectIndex = model.selectable.map(function (el) { return model.els.indexOf(el); });
    var containers = [-1].concat(nodes.map(function (node, i) { return node.group && node.members.length ? i : null; })
      .filter(function (i) { return i !== null; }));

    // Wrap the list in a scroll area and a stage that also holds the line and label layers.
    var scroll = document.createElement('div');
    scroll.className = 'op-pipe-scroll';
    var stage = document.createElement('div');
    stage.className = 'op-pipe-stage';
    model.list.parentNode.insertBefore(scroll, model.list);
    scroll.appendChild(stage);
    stage.appendChild(model.list);
    var lines = diagram.svg('svg', { class: 'op-pipe-lines', 'aria-hidden': 'true', focusable: 'false' }, stage);
    var labels = document.createElement('div');
    labels.className = 'op-pipe-labels';
    labels.setAttribute('aria-hidden', 'true');
    stage.appendChild(labels);
    model.list.setAttribute('role', 'list');
    // Lines replace the visually hidden links, so only blocks take focus.
    OffPrint._all('.op-pipe-link', model.list).forEach(function (link) { link.tabIndex = -1; });
    if (!host.id) host.id = detail.uniqueId('op-pipeline');
    var width = OffPrint._maxWidth(host.getAttribute('data-op-block-width'));
    if (width) host.style.setProperty('--op-pipe-block-width', width);

    nodes.forEach(function (node) {
      if (node.op) {
        // Operators size from the token, widened by their glyph's ratio; their name comes from the glyph unless authored.
        node.svg = node.el.insertBefore(glyphSvg('op-pipe-glyph'), node.el.firstChild);
        node.el.style.width = 'calc(var(--op-pipe-op-size) * ' + ratioOf(node.glyph, node.count) + ')';
        if (!node.el.hasAttribute('aria-label')) node.el.setAttribute('aria-label', node.glyph.label);
      }
      if (node.shape) node.svg = node.el.insertBefore(glyphSvg('op-pipe-shape'), node.el.firstChild);
      if (node.mark) {
        var mark = document.createElement('span');
        mark.className = 'op-pipe-mark';
        mark.setAttribute('data-op-glyph', node.mark.name);
        var svg = mark.appendChild(glyphSvg('op-pipe-mark-glyph'));
        var text = mark.appendChild(document.createElement('span'));
        text.className = 'op-pipe-mark-text';
        text.textContent = node.mark.label + '.';
        node.el.appendChild(mark);
        drawGlyph(node.mark, svg, { width: MARK, height: MARK, down: down, count: null, depth: 0, el: node.el });
      }
      if (node.width) node.el.style.width = node.width;
      if (node.height) node.el.style.height = node.height;
      if (node.kind === 'block') refreshFields(node.el);
      if (node.group) {
        if (node.list) node.list.setAttribute('role', 'list');
        if (node.repeat) {
          node.marker = document.createElement('span');
          node.marker.className = 'op-pipe-repeat';
          node.marker.setAttribute('aria-hidden', 'true');
          node.marker.textContent = '×' + node.repeat;
          node.el.insertBefore(node.marker, node.list || null);
        }
        refreshGroup(node);
      }
    });
    describeLinks(nodes, edges);

    var state = {
      host: host, nodes: nodes, edges: edges, rank: rank, h: h, down: down, containers: containers,
      scroll: scroll, stage: stage, lines: lines, labels: labels, paths: [], stems: [], frames: [], tags: [],
      trace: null, step: 0, total: model.stepDomain ? model.stepDomain.keys.length : 0
    };

    // ---- Selection, detail pane, and keyboard ----
    var buttons = model.selectable;
    var selection = diagram.selection('pipeline', host, model.domain, function (index, key) {
      return { key: key, index: index, blockId: buttons[index].id };
    }, model.stepDomain ? 'block-selection-group' : 'selection-group');

    function hidden(i) { return nodes[i].el.hasAttribute('data-op-pipe-hidden'); }

    function within(i) {
      var all = new Set([i]);
      all.forEach(function (v) { nodes[v].members.forEach(function (m) { all.add(m); }); });
      return all;
    }

    // Successors or predecessors through junctions, counting lines that cross a group's edge to its members.
    // An item with none leaves through its group's lines.
    function neighbours(i, forward) {
      var inside = within(i);
      var found = [];
      var seen = new Set(inside);
      var any = false;
      (function walk(v) {
        edges.forEach(function (edge) {
          var near = forward ? edge.from : edge.to;
          var next = forward ? edge.to : edge.from;
          if (v === i ? !inside.has(near) || inside.has(next) : near !== v) return;
          any = true;
          if (seen.has(next)) return;
          seen.add(next);
          if (nodes[next].junction) walk(next);
          else if (!hidden(next)) found.push(next);
        });
      })(i);
      return !any && nodes[i].parent !== -1 ? neighbours(nodes[i].parent, forward) : found;
    }

    function firstMember(i) {
      return nodes[i].members.filter(function (v) { return !nodes[v].junction && !hidden(v); })
        .sort(function (a, b) { return rank[a] - rank[b] || h[a] - h[b]; })[0];
    }

    function closest(i, list) {
      var at = nodes[i].rect;
      var axis = down ? 'x' : 'y';
      return list.sort(function (a, b) {
        return Math.abs(nodes[a].rect[axis] - at[axis]) - Math.abs(nodes[b].rect[axis] - at[axis]);
      })[0];
    }

    function across(i, delta) {
      var list = selectIndex.filter(function (v) { return nodes[v].parent === nodes[i].parent && rank[v] === rank[i] && !hidden(v); })
        .sort(function (a, b) { return h[a] - h[b]; });
      return list[list.indexOf(i) + delta];
    }

    buttons.forEach(function (button, b) {
      var i = selectIndex[b];
      // Events from a group's members belong to the members.
      function own(event) { return owner(event.target) === button; }
      button.addEventListener('pointermove', function (event) {
        if (event.pointerType === 'touch' || hidden(i) || !own(event)) return;
        preview(state, i);
        if (selection.controller.snapshot().index !== b) selection.choose(b, 'user');
      });
      button.addEventListener('click', function (event) {
        if (hidden(i) || !own(event)) return;
        event.preventDefault();
        selection.choose(b, 'user');
      });
      button.addEventListener('focus', function () {
        preview(state, i);
        if (selection.controller.snapshot().index !== b) selection.choose(b, 'user');
        selection.roving(b);
      });
      button.addEventListener('keydown', function (event) {
        if (!own(event)) return;
        var along = down ? { ArrowDown: 1, ArrowUp: -1 } : { ArrowRight: 1, ArrowLeft: -1 };
        var side = down ? { ArrowRight: 1, ArrowLeft: -1 } : { ArrowDown: 1, ArrowUp: -1 };
        var visible = selectIndex.filter(function (v) { return !hidden(v); });
        var target;
        if (along[event.key]) target = closest(i, neighbours(i, along[event.key] > 0));
        else if (side[event.key]) target = across(i, side[event.key]);
        else if (event.key === 'Home') target = visible[0];
        else if (event.key === 'End') target = visible[visible.length - 1];
        else if (event.key === 'Enter' && nodes[i].group) target = firstMember(i);
        else if (event.key === 'Escape' && nodes[i].parent !== -1) {
          target = nodes[i].parent;
          event.stopPropagation();
        } else return;
        event.preventDefault();
        if (target !== undefined) nodes[target].el.focus();
      });
    });
    stage.addEventListener('pointerleave', function () {
      var focused = nodes.findIndex(function (node) { return node.el === document.activeElement; });
      preview(state, focused < 0 ? null : focused);
    });
    host.addEventListener('focusout', function (event) {
      if (!stage.contains(event.relatedTarget)) preview(state, null);
    });

    var steps = null;
    if (model.stepDomain) {
      var domain = model.stepDomain;
      var timer = null;
      var notes = domain.items.map(sequence.detail);

      function pause(origin) {
        if (timer === null) return true;
        root.clearInterval(timer);
        timer = null;
        var notify = steps.stage(origin);
        if (notify) notify();
        return true;
      }

      function play(origin) {
        if (timer !== null || domain.keys.length < 2) return false;
        timer = root.setInterval(function () {
          if (!steps.controller.snapshot().canNext) steps.run('pause', origin);
          else steps.choose(steps.controller.index + 1, 'playback');
        }, 1400);
        if (!steps.controller.snapshot().canNext) steps.choose(domain.initial, 'playback');
        var notify = steps.stage(origin);
        if (notify) notify();
        return true;
      }

      steps = sequence.indexed('pipeline', host, domain, function (index, previous, origin) {
        state.step = index + 1;
        reveal(state);
        sequence.showDetails(notes, index);
        var first = selectIndex.find(function (v) { return nodes[v].step === state.step; });
        if (first !== undefined && (origin === 'user' || origin === 'playback')) {
          selection.choose(selectIndex.indexOf(first), origin);
        }
      }, {
        playing: function () { return timer !== null; },
        stop: function (origin) {
          if (origin !== 'playback' && timer !== null) {
            root.clearInterval(timer);
            timer = null;
          }
        },
        transport: { play: play, pause: pause }
      });
      var pill = sequence.pill(steps, {
        className: 'op-pipe-steps', label: 'Pipeline steps',
        controls: scroll.id = detail.uniqueId(host.id + '-canvas'),
        initial: function () { return domain.initial; },
        canPlay: function () { return domain.keys.length > 1; },
        status: function (current) {
          return sequence.label(domain.items[current.index]) || 'Step ' + (current.index + 1) + ' of ' + current.count;
        }
      });
      if (domain.keys.length > 1) {
        var toolbar = document.createElement('div');
        toolbar.className = 'op-pipe-toolbar';
        toolbar.appendChild(pill.element);
        host.insertBefore(toolbar, scroll);
      }
      model.steps.hidden = true;
    }

    // ---- Detail pane ----
    var pane = host.querySelector(':scope > .op-detail-pane');
    if (pane) {
      var placement = host.getAttribute('data-op-detail-layout');
      if (placement && placement !== 'side' && placement !== 'below') issue(host, 'Invalid data-op-detail-layout value.', 'Use below or side.');
    }
    diagram.connectDetails(host, pane, selection.controller);

    state.layout = function () { layout(state); };
    var controller = Object.assign({}, selection.controller, {
      layout: function () { layout(state); return true; },
      fields: function (id, values) { return setFields(state, id, values); },
      steps: steps ? steps.controller : null
    });
    hosts.set(host, controller);

    host.classList.add('op-pipeline-ready');
    layout(state);
    if (steps) steps.start();
    else reveal(state);
    selection.start();

    var pending = 0;
    function schedule() {
      if (pending) return;
      pending = (root.requestAnimationFrame || root.setTimeout)(function () {
        pending = 0;
        layout(state);
      });
    }
    if (root.ResizeObserver) {
      // Groups take their size from layout, so their labels are watched instead.
      var observer = new root.ResizeObserver(schedule);
      nodes.forEach(function (node) {
        if (!node.group) observer.observe(node.el);
        else if (node.label) observer.observe(node.label);
      });
      observer.observe(scroll);
    }
    if (root.MutationObserver) {
      new root.MutationObserver(function (records) {
        var blocks = new Set();
        // Glyph redraws happen during layout, so they must not schedule another one.
        records = records.filter(function (record) { return !inGlyph(record.target); });
        records.forEach(function (record) {
          var el = owner(record.target.nodeType === 1 ? record.target : record.target.parentNode);
          if (el && kindOf(el) === 'block') blocks.add(el);
        });
        blocks.forEach(refreshFields);
        if (records.length) schedule();
      }).observe(model.list, { subtree: true, childList: true, characterData: true });
    }
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(schedule);
    root.addEventListener('load', schedule, { once: true });
  }

  // Mark empty fields and copy field content into override slots, so overrides follow the structured fields.
  function refreshFields(block) {
    var fields = fieldsOf(block);
    FIELDS.forEach(function (name) {
      var field = fields[name];
      if (field) field.toggleAttribute('data-op-pipe-empty', isEmpty(field));
    });
    var display = block.querySelector(':scope > .op-pipe-display');
    if (!display) return;
    display.setAttribute('aria-hidden', 'true');
    OffPrint._all('[data-op-slot]', display).forEach(function (slot) {
      var field = fields[slot.getAttribute('data-op-slot')];
      var copy = field ? field.cloneNode(true) : null;
      if (copy) OffPrint._all('[id]', copy).forEach(function (el) { el.removeAttribute('id'); });
      var text = copy ? Array.from(copy.childNodes) : [];
      if (slot.childNodes.length !== text.length || slot.innerHTML !== (copy ? copy.innerHTML : '')) slot.replaceChildren.apply(slot, text);
      slot.toggleAttribute('data-op-pipe-empty', !field || isEmpty(field));
    });
  }

  // A group is named by its label and repeat count, so its members' text stays out of its name.
  function refreshGroup(node) {
    var text = node.label ? node.label.textContent.trim() : '';
    var name = (text || node.el.id) + (node.repeat ? ', repeated ' + node.repeat + ' times' : '');
    if (node.el.getAttribute('aria-label') !== name) node.el.setAttribute('aria-label', name);
  }

  function setFields(state, id, values) {
    var node = state.nodes.find(function (n) { return n.el.id === id && n.kind === 'block'; });
    if (!node || !values || typeof values !== 'object') return false;
    var keys = Object.keys(values);
    if (keys.some(function (key) { return !FIELDS.includes(key) || (values[key] !== null && typeof values[key] !== 'string'); })) return false;
    var fields = fieldsOf(node.el);
    keys.forEach(function (name) {
      var field = fields[name];
      if (!field) {
        field = document.createElement('p');
        field.className = 'op-pipe-' + name;
        var after = FIELDS.slice(FIELDS.indexOf(name) + 1).map(function (n) { return fields[n]; }).find(Boolean);
        node.el.insertBefore(field, after || node.el.querySelector(':scope > .op-pipe-display, :scope > .op-pipe-links') || null);
        fields[name] = field;
      }
      field.textContent = values[name] || '';
    });
    refreshFields(node.el);
    describeLinks(state.nodes, state.edges);
    layout(state);
    return true;
  }

  // Blocks without authored links get a hidden "Leads to" sentence for screen readers.
  function describeLinks(nodes, edges) {
    function name(i) {
      if (nodes[i].op) return nodes[i].el.getAttribute('aria-label') || nodes[i].el.id;
      var headline = nodes[i].group ? nodes[i].label : nodes[i].el.querySelector(':scope > .op-pipe-headline');
      return headline && headline.textContent.trim() || nodes[i].el.id;
    }
    nodes.forEach(function (node, i) {
      if (node.junction || node.el.querySelector(':scope > .op-pipe-links')) return;
      var targets = [];
      var joins = [];
      var seen = new Set([i]);
      (function walk(v) {
        edges.forEach(function (edge) {
          if (edge.from !== v) return;
          if (edge.host) {
            joins.push('the line from ' + name(edge.host.from) + ' to ' + name(edge.host.to));
            return;
          }
          if (seen.has(edge.to)) return;
          seen.add(edge.to);
          if (nodes[edge.to].junction) walk(edge.to);
          else targets.push(name(edge.to) + (edge.skip ? ' (skip connection)' : ''));
        });
      })(i);
      var note = node.el.querySelector(':scope > .op-pipe-sr');
      if (!targets.length && !joins.length) {
        if (note) note.remove();
        return;
      }
      if (!note) {
        note = document.createElement('span');
        note.className = 'op-pipe-sr';
        node.el.appendChild(note);
      }
      var text = [targets.length && 'Leads to ' + targets.join(', ') + '.', joins.length && 'Joins ' + joins.join(', ') + '.']
        .filter(Boolean).join(' ');
      if (note.textContent !== text) note.textContent = text;
    });
  }

  function layout(state) {
    var nodes = state.nodes;
    var stage = state.stage;
    if (!stage.isConnected || !stage.offsetParent && root.getComputedStyle(stage).position !== 'fixed') return;
    var style = root.getComputedStyle(stage);
    var gapX = parseFloat(style.columnGap) || 0;
    var gapY = parseFloat(style.rowGap) || 0;
    var down = state.down;

    // Measure natural sizes, then give blocks in a rank of one container a shared height.
    nodes.forEach(function (node) { if (node.kind === 'block' && !node.height) node.el.style.minHeight = ''; });
    var sizes = nodes.map(function (node) { return node.group ? null : [node.el.offsetWidth, node.el.offsetHeight]; });
    var tallest = {};
    function rankKey(i) { return nodes[i].parent + ':' + state.rank[i]; }
    nodes.forEach(function (node, i) {
      if (node.kind !== 'block' || node.height) return;
      tallest[rankKey(i)] = Math.max(tallest[rankKey(i)] || 0, sizes[i][1]);
    });
    nodes.forEach(function (node, i) {
      if (node.kind !== 'block' || node.height) return;
      var target = tallest[rankKey(i)];
      if (target > sizes[i][1]) {
        node.el.style.minHeight = target + 'px';
        sizes[i][1] = target;
      }
    });

    var main = down ? 1 : 0;
    var crossAxis = 1 - main;
    var pad = state.host.getAttribute('data-op-pipe-style') === 'paper' ? 24 : 32;
    var local = [];
    // Lines that bend past the top or left edge shift everything by state.shift.
    var shift = state.shift || [0, 0];
    var offset = { '-1': [pad + shift[0], pad + shift[1]] };
    var top = null;
    nodes.forEach(function (node, i) { if (node.group && !node.members.length) sizes[i] = groupBox(node, [0, 0], offset, i); });

    // Lay out the deepest containers first, so each group knows its size before its own container is placed.
    state.containers.slice().reverse().forEach(function (container) {
      var members = container === -1 ? nodes.map(function (_, i) { return i; }).filter(function (i) { return nodes[i].parent === -1; })
        : nodes[container].members;
      var rank = members.map(function (v) { return state.rank[v]; });
      var h = members.map(function (v) { return state.h[v]; });
      var size = members.map(function (v) { return sizes[v]; });
      var bands = diagram.bands(rank, size.map(function (s) { return s[main]; }), down ? gapY : gapX);
      var c = diagram.centers(h, rank, size.map(function (s) { return s[crossAxis]; }), down ? gapX : gapY);
      var groupHeights = {};
      if (down) members.forEach(function (v, i) {
        if (nodes[v].group) groupHeights[rank[i]] = Math.max(groupHeights[rank[i]] || 0, size[i][1]);
      });
      var content = [];
      content[main] = bands.total;
      content[crossAxis] = Math.max.apply(null, h.map(function (row, i) { return c[row] + size[i][crossAxis] / 2; }));
      members.forEach(function (v, i) {
        var center = [];
        center[main] = bands.center[rank[i]];
        center[crossAxis] = c[h[i]];
        if (down && nodes[v].group) center[1] -= (groupHeights[rank[i]] - size[i][1]) / 2;
        local[v] = { x: center[0] - size[i][0] / 2, y: center[1] - size[i][1] / 2 };
      });
      if (container === -1) {
        top = { content: content, bands: bands.center, c: c };
        return;
      }
      sizes[container] = groupBox(nodes[container], content, offset, container, skipPadding(state, container));
    });

    // Then place every item inside its container, top-down, in absolute stage coordinates too.
    nodes.forEach(function (node, i) {
      var at = offset[node.parent];
      var base = node.parent === -1 ? [0, 0] : [nodes[node.parent].rect.x, nodes[node.parent].rect.y];
      var x = at[0] + local[i].x;
      var y = at[1] + local[i].y;
      node.rect = { x: base[0] + x, y: base[1] + y, w: sizes[i][0], h: sizes[i][1] };
      node.el.style.left = x + 'px';
      node.el.style.top = y + 'px';
      if (node.group) {
        node.el.style.width = sizes[i][0] + 'px';
        node.el.style.height = sizes[i][1] + 'px';
        refreshGroup(node);
      }
      if (!node.svg) return;
      node.box = { width: sizes[i][0], height: sizes[i][1], down: down, count: node.count, depth: 0, el: node.el };
      // The depth token resolves to pixels through a property with no visual effect on the outline SVG.
      if (node.shape) {
        var depth = parseFloat(root.getComputedStyle(node.svg).scrollMarginTop);
        node.box.depth = Math.min(Number.isFinite(depth) ? depth : 8, sizes[i][0] / 3, sizes[i][1] / 3);
      }
      var drawn = [node.box.width, node.box.height, node.box.depth].join(' ');
      if (node.drawn === drawn) return;
      node.drawn = drawn;
      drawGlyph(node.glyph || node.shape, node.svg, node.box);
    });
    var total = [top.content[0] + pad * 2 + shift[0], top.content[1] + pad * 2 + shift[1]];
    stage.style.width = total[0] + 'px';
    stage.style.height = total[1] + 'px';
    state.grid = { main: main, bands: top.bands, c: top.c, pad: [pad + shift[0], pad + shift[1]] };
    state.gaps = [gapX, gapY];
    // Right-angled lines keep under half the narrower gap from items, so every gap stays a channel.
    state.margin = Math.min(MARGIN, Math.max(4, Math.min(gapX, gapY) / 2 - 2));
    draw(state, total);
  }

  // A group's box: its padding, a header row for the label and repeat marker, and its members centred below.
  function groupBox(node, content, offset, index, lanes) {
    var style = root.getComputedStyle(node.el);
    function px(value) { return parseFloat(value) || 0; }
    var padding = [px(style.paddingTop), px(style.paddingRight), px(style.paddingBottom), px(style.paddingLeft)];
    var labelWidth = node.label ? node.label.offsetWidth : 0;
    var labelHeight = node.label ? node.label.offsetHeight + px(root.getComputedStyle(node.label).marginBottom) : 0;
    var markerWidth = node.marker ? node.marker.offsetWidth : 0;
    var header = Math.max(labelHeight, node.marker ? node.marker.offsetHeight : 0);
    var head = labelWidth + (markerWidth ? markerWidth + padding[1] : 0);
    var room = lanes || [0, 0, 0, 0];
    var body = content[0] + room[1] + room[3];
    var inner = Math.max(body, head);
    offset[index] = [padding[3] + room[3] + (inner - body) / 2, padding[0] + header + room[0]];
    return [inner + padding[1] + padding[3], padding[0] + header + room[0] + content[1] + room[2] + padding[2]];
  }

  // Keep residual routes inside their own frames, including room for overlapping skips on the same side.
  function skipPadding(state, container) {
    var spans = state.edges.filter(function (edge) { return edge.skip && edge.container === container; });
    var sides = ['top', 'right', 'bottom', 'left'];
    var padding = [0, 0, 0, 0];
    for (var i = state.down ? 1 : 0; i < sides.length; i += 2) {
      var side = sides[i];
      var local = spans.filter(function (edge) { return edge.skip === side || edge.skip === 'auto'; });
      var count = local.reduce(function (max, edge) {
        return Math.max(max, local.filter(function (other) {
          return other.span[0] <= edge.span[0] && other.span[1] > edge.span[0];
        }).length);
      }, 0);
      if (count) padding[i] = CLEAR + (count - 1) * LANE;
    }
    if (state.down) padding[1] = padding[3] = Math.max(padding[1], padding[3]);
    return padding;
  }

  function gridPoint(state, via) {
    var g = state.grid;
    var p = [];
    p[g.main] = diagram.interpolate(g.bands, via[0]) + g.pad[g.main];
    p[1 - g.main] = diagram.interpolate(g.c, via[1]) + g.pad[1 - g.main];
    return p;
  }

  function draw(state, total) {
    var nodes = state.nodes;
    var edges = state.edges;
    var lines = state.lines;
    var arrowSize = parseFloat(root.getComputedStyle(lines).scrollMarginTop) || ARROW;
    lines.replaceChildren();
    state.labels.replaceChildren();
    lines.setAttribute('width', total[0]);
    lines.setAttribute('height', total[1]);
    lines.setAttribute('viewBox', '0 0 ' + total[0] + ' ' + total[1]);
    var defs = diagram.svg('defs', {}, lines);
    var stageSize = total;
    var uid = state.host.id;

    // Group frames sit under the lines, so lines inside a group stay visible; outer frames are drawn first.
    state.frames = nodes.map(function (node) {
      if (!node.group) return null;
      var r = node.rect;
      return diagram.svg('rect', {
        class: 'op-pipe-group-frame op-pipe-line-' + node.line, x: r.x, y: r.y, width: r.w, height: r.h,
        rx: parseFloat(root.getComputedStyle(node.el).borderTopLeftRadius) || null,
        'data-op-color': node.el.getAttribute('data-op-color'), 'data-op-role': node.el.getAttribute('data-op-role')
      }, lines);
    });

    function centre(i) {
      var rect = nodes[i].rect;
      return [rect.x + rect.w / 2, rect.y + rect.h / 2];
    }
    var c = state.down ? 0 : 1;
    var m = 1 - c;

    // Items a line keeps clear of: those in the containers it runs through, apart from the groups it leaves or enters.
    function obstacles(ends) {
      var open = new Set([-1]);
      ends.forEach(function (i) { for (var p = nodes[i].parent; p !== -1; p = nodes[p].parent) open.add(p); });
      return nodes.map(function (_, i) { return i; }).filter(function (i) {
        return !nodes[i].junction && !open.has(i) && open.has(nodes[i].parent);
      });
    }

    // How far across the flow a skip line runs to clear the items between its ends.
    function level(list, lo, hi, sign, ends) {
      var band = [Math.min(ends[0], ends[1]), Math.max(ends[0], ends[1])];
      var at = sign < 0 ? band[0] - CLEAR : band[1] + CLEAR;
      for (var moved = true; moved;) {
        moved = false;
        list.forEach(function (i) {
          var r = nodes[i].rect;
          var r0 = [r.x, r.y];
          var r1 = [r.x + r.w, r.y + r.h];
          if (r1[m] <= lo + EPS || r0[m] >= hi - EPS) return;
          if (r1[c] <= Math.min(band[0], at) + EPS || r0[c] >= Math.max(band[1], at) - EPS) return;
          var next = sign < 0 ? r0[c] - CLEAR : r1[c] + CLEAR;
          if (sign < 0 ? next < at : next > at) {
            at = next;
            moved = true;
          }
        });
      }
      return at;
    }

    // Skip links pick the side across the flow with the shorter detour, unless one was authored, and leave and enter on it.
    edges.forEach(function (edge) {
      if (!edge.skip) return;
      var list = obstacles([edge.from, edge.to]).filter(function (i) { return i !== edge.from && i !== edge.to; });
      var span = [centre(edge.from)[m], centre(edge.to)[m]].sort(function (x, y) { return x - y; });
      function face(i, sign) { var r = nodes[i].rect; return sign < 0 ? [r.x, r.y][c] : [r.x + r.w, r.y + r.h][c]; }
      function detour(sign) {
        var ends = [face(edge.from, sign), face(edge.to, sign)];
        return Math.abs(level(list, span[0], span[1], sign, ends) - (sign < 0 ? Math.min(ends[0], ends[1]) : Math.max(ends[0], ends[1])));
      }
      var sides = state.down ? ['left', 'right'] : ['top', 'bottom'];
      edge.skipSide = edge.skip !== 'auto' ? edge.skip : detour(1) < detour(-1) ? sides[1] : sides[0];
      edge.skipList = list;
      edge.skipSpan = span;
      if (!edge.fixed.exit) edge.exit = edge.skipSide;
      if (!edge.fixed.enter) edge.enter = edge.skipSide;
    });
    // A line onto a line leaves the side facing the point it joins, unless one was authored.
    edges.forEach(function (edge) {
      if (!edge.host || edge.fixed.exit) return;
      var from = centre(edge.host.from);
      var guess = diagram.add(from, diagram.mul(diagram.sub(centre(edge.host.to), from), edge.at));
      var d = diagram.sub(guess, centre(edge.from));
      edge.exit = Object.keys(SIDES).sort(function (x, y) {
        return SIDES[y][0] * d[0] + SIDES[y][1] * d[1] - SIDES[x][0] * d[0] - SIDES[x][1] * d[1];
      })[0];
    });

    // Fork and merge stems: two or more lines sharing a block side share one short straight stem, then fan.
    var groups = new Map();
    edges.forEach(function (edge, i) {
      [['out', edge.from, edge.exit], ['in', edge.to, edge.enter]].forEach(function (end) {
        if (end[0] === 'in' && edge.host || nodes[end[1]].junction || nodes[end[1]].op) return;
        var key = end.join(':');
        if (!groups.has(key)) groups.set(key, { kind: end[0], node: end[1], side: end[2], edges: [] });
        groups.get(key).edges.push(i);
      });
    });
    var stemAt = {};
    var stems = [];
    groups.forEach(function (group, key) {
      if (group.edges.length < 2) return;
      var port = sidePoint(group.node, group.side, SIDES[group.side]);
      var gap = state.gaps[SIDES[group.side][0] ? 0 : 1];
      var length = group.edges.every(function (i) { return edges[i].skip; }) ? STEM : Math.min(STEM, gap / 2);
      var tip = diagram.add(port, diagram.mul(SIDES[group.side], length));
      stemAt[key] = tip;
      stems.push({ group: group, port: port, tip: tip });
    });

    // Block sides, or a glyph's port in stage coordinates; toward is the outward direction of the line.
    function sidePoint(i, side, toward) {
      var node = nodes[i];
      var g = node.glyph || node.shape;
      if (!g || !node.box) return diagram.sideOf(node.rect, side);
      var p = glyphPort(g, node.box, toward, side);
      return [node.rect.x + p[0], node.rect.y + p[1]];
    }

    function endpoint(node, side, kind, toward) {
      var key = [kind, node, side].join(':');
      if (stemAt[key]) return stemAt[key];
      return nodes[node].junction ? centre(node) : sidePoint(node, side, toward);
    }

    // A skip line: out across the flow, along past the items between its ends, and back in. Nested skips stack outward.
    var lanes = [];
    function skipLine(edge, a, startDir, b, endDir) {
      var sign = SIDES[edge.skipSide][c];
      var p = startDir[c] ? a : diagram.add(a, diagram.mul(startDir, MARGIN));
      var q = endDir[c] ? b : diagram.sub(b, diagram.mul(endDir, MARGIN));
      var at = level(edge.skipList, edge.skipSpan[0], edge.skipSpan[1], sign, [p[c], q[c]]);
      var lo = Math.min(p[m], q[m]);
      var hi = Math.max(p[m], q[m]);
      for (var moved = true; moved;) {
        moved = false;
        lanes.forEach(function (lane) {
          if (lane.container !== edge.container || lane.sign !== sign || lane.hi <= lo + EPS || lane.lo >= hi - EPS) return;
          if (sign < 0 ? at > lane.at - LANE : at < lane.at + LANE) {
            at = lane.at + sign * LANE;
            moved = true;
          }
        });
      }
      lanes.push({ container: edge.container, sign: sign, lo: lo, hi: hi, at: at });
      var p1 = p.slice();
      var q1 = q.slice();
      p1[c] = at;
      q1[c] = at;
      return simplify([a, p, p1, q1, q, b]);
    }

    // Curved skips rise along their first leg, flatten over the run, and fall into the target.
    function skipCurve(poly) {
      if (poly.length !== 4) return rounded(poly, CORNER * 3);
      var apex = diagram.mul(diagram.add(poly[1], poly[2]), 0.5);
      var t = diagram.unit(diagram.sub(poly[2], poly[1]));
      var k = diagram.length(diagram.sub(poly[2], poly[1])) / 4;
      return [[poly[0], poly[1], diagram.sub(apex, diagram.mul(t, k)), apex], [apex, diagram.add(apex, diagram.mul(t, k)), poly[2], poly[3]]];
    }

    function build(edge, shapes) {
      var from = nodes[edge.from];
      var to = edge.host ? null : nodes[edge.to];
      var ortho = edge.route === 'orthogonal';
      // Right-angled and skip lines leave and enter along their sides, operators included.
      var square = ortho || Boolean(edge.skip);
      var vias = edge.via.map(function (via) { return gridPoint(state, via); });
      var onto = null;
      if (edge.host) {
        var hit = along(shapes[edge.onto].poly, edge.at, true);
        var n = [-hit.tangent[1], hit.tangent[0]];
        var rel = diagram.sub(hit.point, vias.length ? vias[vias.length - 1] : centre(edge.from));
        if (n[0] * rel[0] + n[1] * rel[1] < 0) n = diagram.mul(n, -1);
        onto = { point: hit.point, dir: ortho ? axisOf(n) : n };
      }
      // An operator end aims at the nearest via point or the other end, unless its side was authored.
      function aim(i, side, fixed, target) {
        return fixed || square ? SIDES[side] : diagram.unit(diagram.sub(target, centre(i)));
      }
      var start = from.op ? null : endpoint(edge.from, edge.exit, 'out', SIDES[edge.exit]);
      var end = onto ? onto.point : to.op ? null : endpoint(edge.to, edge.enter, 'in', SIDES[edge.enter]);
      var out = from.op && aim(edge.from, edge.exit, edge.fixed.exit, vias[0] || end || centre(edge.to));
      if (out) start = endpoint(edge.from, edge.exit, 'out', out);
      var into = !onto && to.op && aim(edge.to, edge.enter, edge.fixed.enter, vias[vias.length - 1] || start);
      if (into) end = endpoint(edge.to, edge.enter, 'in', into);
      var merged = !onto && Boolean(stemAt[['in', edge.to, edge.enter].join(':')]);
      var forked = Boolean(stemAt[['out', edge.from, edge.exit].join(':')]);
      var endDir = onto ? onto.dir : into ? diagram.mul(into, -1) : diagram.mul(SIDES[edge.enter], -1);
      var startDir = out || SIDES[edge.exit];
      if (!square) {
        if (to && to.junction) endDir = diagram.unit(diagram.sub(end, start));
        if (from.junction) startDir = diagram.unit(diagram.sub(end, start));
      }
      var endArrow = !merged && (edge.arrow === 'end' || edge.arrow === 'both');
      var startArrow = !forked && (edge.arrow === 'start' || edge.arrow === 'both');
      var a = startArrow ? diagram.add(start, diagram.mul(startDir, arrowSize - 2)) : start;
      var b = endArrow ? diagram.sub(end, diagram.mul(endDir, arrowSize - 2)) : end;
      var segments;
      var poly;
      if (edge.skip) {
        poly = skipLine(edge, a, startDir, b, endDir);
        segments = ortho ? rounded(poly, CORNER) : skipCurve(poly);
        if (!ortho) poly = diagram.sample(segments, 20);
      } else if (ortho) {
        poly = orthogonal({
          start: start, startDir: startDir, startRect: from.junction ? null : from.rect,
          end: end, endDir: endDir, endRect: onto || to.junction ? null : to.rect, via: vias, margin: state.margin,
          rects: obstacles(edge.host ? [edge.from, edge.host.from, edge.host.to] : [edge.from, edge.to]).map(function (i) { return nodes[i].rect; })
        });
        poly[0] = a;
        poly[poly.length - 1] = b;
        segments = rounded(poly, CORNER);
      } else {
        segments = diagram.curve([a].concat(vias, [b]), startDir, endDir);
        poly = diagram.sample(segments, 20);
      }
      return {
        segments: segments, poly: poly,
        mid: square ? along(poly, 0.5, true).point : diagram.midpoint(segments),
        arrows: [startArrow && [start, diagram.mul(startDir, -1)], endArrow && [end, endDir]].filter(Boolean)
      };
    }

    // Plain lines first, then skips from the shortest span out, then lines that end on them.
    var shapes = [];
    edges.map(function (edge, i) {
      return [edge.host ? 2 : edge.skip ? 1 + Math.abs(edge.skipSpan[1] - edge.skipSpan[0]) / 1e7 : 0, i];
    }).sort(function (x, y) { return x[0] - y[0] || x[1] - y[1]; }).forEach(function (pair) {
      shapes[pair[1]] = build(edges[pair[1]], shapes);
    });

    // Shift everything when a line bends past the top or left edge, then draw again.
    var least = shapes.reduce(function (most, shape) {
      shape.poly.forEach(function (p) { most[0] = Math.min(most[0], p[0]); most[1] = Math.min(most[1], p[1]); });
      return most;
    }, [Infinity, Infinity]);
    var need = least.map(function (v) { return Math.max(0, Math.ceil(8 - v)); });
    if ((need[0] || need[1]) && !state.shifting) {
      var shift = state.shift || [0, 0];
      state.shift = [shift[0] + need[0], shift[1] + need[1]];
      state.shifting = true;
      try { layout(state); } finally { state.shifting = false; }
      return;
    }

    // Grow the stage when a loop bends past its edge, so the scroll area keeps it in view.
    var far = shapes.reduce(function (most, shape) {
      shape.poly.forEach(function (p) { most[0] = Math.max(most[0], p[0] + 8); most[1] = Math.max(most[1], p[1] + 8); });
      return most;
    }, stageSize.slice());
    if (far[0] > stageSize[0]) state.stage.style.width = far[0] + 'px';
    if (far[1] > stageSize[1]) state.stage.style.height = far[1] + 'px';
    state.scroll.style.setProperty('--op-pipe-canvas-width', far[0] + 'px');
    fitCanvas(state, far[0]);

    // Gaps go into the later line wherever two unrelated lines cross.
    var gaps = edges.map(function () { return []; });
    for (var i = 0; i < edges.length; i++) {
      for (var j = i + 1; j < edges.length; j++) {
        var shared = [edges[i].from, edges[i].to].some(function (n) { return n === edges[j].from || n === edges[j].to; }) ||
          edges[i].host === edges[j] || edges[j].host === edges[i];
        if (!shared) gaps[j] = gaps[j].concat(diagram.crossings(shapes[i].poly, shapes[j].poly, GAP));
      }
    }

    var occupied = [];
    nodes.forEach(function (node) {
      if (!node.group) {
        occupied.push(node.rect);
        return;
      }
      [node.label, node.marker].filter(Boolean).forEach(function (el) {
        occupied.push({ x: node.rect.x + el.offsetLeft, y: node.rect.y + el.offsetTop, w: el.offsetWidth, h: el.offsetHeight });
      });
    });

    function tag(edge, text, options, end) {
      var el = document.createElement('span');
      el.className = 'op-pipe-label';
      if (edge.color) el.setAttribute('data-op-color', edge.color);
      if (edge.role) el.setAttribute('data-op-role', edge.role);
      if (end) el.setAttribute('data-op-pipe-end', end);
      el.textContent = text;
      state.labels.appendChild(el);
      var w = el.offsetWidth;
      var h = el.offsetHeight;
      function bounds(option) {
        return { x: option.at[0] + option.align[0] * w, y: option.at[1] + option.align[1] * h, w: w, h: h };
      }
      var option = options.find(function (candidate) {
        var r = bounds(candidate);
        return r.x >= 1 && r.y >= 1 && r.x + w <= far[0] - 1 && r.y + h <= far[1] - 1 &&
          occupied.every(function (b) {
            return r.x + w <= b.x || r.x >= b.x + b.w || r.y + h <= b.y || r.y >= b.y + b.h;
          });
      }) || options[0];
      el.style.left = option.at[0] + 'px';
      el.style.top = option.at[1] + 'px';
      if (end) el.style.transform = 'translate(' + (option.align[0] * 100) + '%, ' + (option.align[1] * 100) + '%)';
      occupied.push(bounds(option));
      edge.tags.push(el);
    }

    function midTag(edge, shape) {
      var candidates = [shape.mid].concat([0.4, 0.6, 0.3, 0.7, 0.2, 0.8].map(function (fraction) {
        return along(shape.poly, fraction, true).point;
      }));
      tag(edge, edge.label, candidates.map(function (at) { return { at: at, align: [-0.5, -0.5] }; }));
    }

    // End labels sit beside the line and extend away from the end toward the middle of the route.
    function endTag(edge, poly, which, text) {
      var total = along(poly, 0).total;
      var end = which === 'end';
      var candidates = [];
      [6, 2, 12, 18, 24].forEach(function (distance) {
        if (distance > total / 2 && candidates.length) return;
        var hit = along(poly, end ? total - distance : distance);
        var away = diagram.mul(hit.tangent, end ? -1 : 1);
        if (Math.abs(away[0]) >= Math.abs(away[1])) {
          var x = away[0] > 0 ? 0 : -1;
          candidates.push({ at: diagram.add(hit.point, [0, -2]), align: [x, -1] },
            { at: diagram.add(hit.point, [0, 2]), align: [x, 0] },
            { at: diagram.add(hit.point, [0, -12]), align: [x, -1] },
            { at: diagram.add(hit.point, [0, 12]), align: [x, 0] });
        } else {
          var y = away[1] > 0 ? 0 : -1;
          candidates.push({ at: diagram.add(hit.point, [4, 0]), align: [0, y] },
            { at: diagram.add(hit.point, [-4, 0]), align: [-1, y] });
        }
      });
      tag(edge, text, candidates, which);
    }

    state.paths = edges.map(function (edge, index) {
      var g = diagram.svg('g', {
        class: 'op-pipe-edge op-pipe-line-' + edge.line + (edge.flow ? ' op-pipe-flow' : ''),
        'data-op-color': edge.color, 'data-op-role': edge.role
      }, lines);
      var mask = null;
      if (gaps[index].length) {
        mask = uid + '-gap-' + index;
        var mk = diagram.svg('mask', { id: mask, maskUnits: 'userSpaceOnUse', x: 0, y: 0, width: total[0], height: total[1] }, defs);
        diagram.svg('rect', { x: 0, y: 0, width: total[0], height: total[1], fill: 'white' }, mk);
        gaps[index].forEach(function (p) { diagram.svg('circle', { cx: p[0], cy: p[1], r: GAP, fill: 'black' }, mk); });
      }
      diagram.svg('path', { class: 'op-pipe-path', d: diagram.pathData(shapes[index].segments), mask: mask && 'url(#' + mask + ')' }, g);
      shapes[index].arrows.forEach(function (arrow) { arrowHead(g, arrow[0], arrow[1], arrowSize); });
      edge.tags = [];
      if (edge.label) midTag(edge, shapes[index]);
      if (edge.labelStart) endTag(edge, shapes[index].poly, 'start', edge.labelStart);
      if (edge.labelEnd) endTag(edge, shapes[index].poly, 'end', edge.labelEnd);
      return g;
    });

    state.stems = stems.map(function (stem) {
      var first = edges[stem.group.edges[0]];
      var g = diagram.svg('g', { class: 'op-pipe-edge op-pipe-stem', 'data-op-color': first.color, 'data-op-role': first.role }, lines);
      var inward = stem.group.kind === 'in';
      var arrow = inward && stem.group.edges.some(function (e) { return /end|both/.test(edges[e].arrow); });
      var dir = diagram.mul(SIDES[stem.group.side], -1);
      var end = arrow ? diagram.sub(stem.port, diagram.mul(dir, arrowSize - 2)) : stem.port;
      diagram.svg('path', { class: 'op-pipe-path', d: 'M' + stem.tip[0] + ' ' + stem.tip[1] + 'L' + end[0] + ' ' + end[1] }, g);
      if (arrow) arrowHead(g, stem.port, dir, arrowSize);
      return { g: g, edges: stem.group.edges };
    });
    reveal(state);
  }

  function fitCanvas(state, width) {
    var scroll = state.scroll;
    var ratio = scroll.clientWidth / width;
    if (!ratio) return;
    // Fit compact paper diagrams where their text stays readable. Wide diagrams keep their native size and pan.
    var fit = state.host.getAttribute('data-op-pipe-style') === 'paper' && ratio >= 0.72 && ratio < 1 &&
      root.CSS?.supports('zoom', '1');
    state.stage.style.zoom = fit ? String(Math.floor(ratio * 1000) / 1000) : '';
    var overflow = !fit && scroll.clientWidth < Math.floor(width);
    scroll.toggleAttribute('data-op-pipe-overflow', overflow);
    if (overflow) {
      scroll.setAttribute('tabindex', '0');
      scroll.setAttribute('role', 'region');
      scroll.setAttribute('aria-label', 'Pipeline diagram, scroll horizontally to see more');
    } else {
      scroll.removeAttribute('tabindex');
      scroll.removeAttribute('role');
      scroll.removeAttribute('aria-label');
    }
  }

  function arrowHead(g, tip, dir, size) {
    var base = diagram.sub(tip, diagram.mul(dir, size));
    var n = [-dir[1] * size * 0.55, dir[0] * size * 0.55];
    var a = diagram.add(base, n);
    var b = diagram.sub(base, n);
    diagram.svg('path', { class: 'op-pipe-arrow', d: 'M' + tip.join(' ') + 'L' + a.join(' ') + 'L' + b.join(' ') + 'Z' }, g);
  }

  // Emphasize everything upstream and downstream of a block or group; dim the rest.
  function preview(state, index) {
    if (state.trace === index) return;
    state.trace = index;
    paint(state);
  }

  // A group brings its members into the trace. An item with no lines that way continues through its group's lines.
  function reach(state, start, forward) {
    var nodes = state.nodes;
    var seen = new Set();
    var queue = [];
    function visit(v, inside) {
      if (seen.has(v)) return;
      seen.add(v);
      queue.push(v);
      if (inside) nodes[v].members.forEach(function (m) { visit(m, true); });
    }
    visit(start, true);
    while (queue.length) {
      var v = queue.shift();
      var any = false;
      state.edges.forEach(function (edge) {
        var next = forward ? edge.from === v && edge.to : edge.to === v && edge.from;
        if (next === false) return;
        any = true;
        visit(next, true);
      });
      if (!any && nodes[v].parent !== -1 && !seen.has(nodes[v].parent)) visit(nodes[v].parent, false);
    }
    return seen;
  }

  function paint(state) {
    var index = state.trace;
    var host = state.host;
    host.classList.toggle('op-pipe-tracing', index !== null);
    var up = index === null ? null : reach(state, index, false);
    var downstream = index === null ? null : reach(state, index, true);
    function on(edge) {
      return (up.has(edge.from) && up.has(edge.to)) || (downstream.has(edge.from) && downstream.has(edge.to));
    }
    // Groups around the traced item keep their frames bright.
    var around = new Set();
    for (var p = index === null ? -1 : state.nodes[index].parent; p !== -1; p = state.nodes[p].parent) around.add(p);
    state.nodes.forEach(function (node, i) {
      var traced = index !== null && (up.has(i) || downstream.has(i) || around.has(i));
      node.el.toggleAttribute('data-op-pipe-trace', traced);
      if (state.frames[i]) state.frames[i].toggleAttribute('data-op-pipe-trace', traced);
    });
    var active = state.edges.map(function (edge) { return index !== null && on(edge); });
    state.paths.forEach(function (g, i) {
      g.toggleAttribute('data-op-pipe-trace', active[i]);
      (state.edges[i].tags || []).forEach(function (tag) { tag.toggleAttribute('data-op-pipe-trace', active[i]); });
    });
    state.stems.forEach(function (stem) {
      stem.g.toggleAttribute('data-op-pipe-trace', stem.edges.some(function (i) { return active[i]; }));
    });
  }

  function reveal(state) {
    var step = state.total > 1 ? state.step || 1 : Infinity;
    var shown = state.edges.map(function (edge) { return edge.step <= step; });
    state.nodes.forEach(function (node, i) {
      node.el.toggleAttribute('data-op-pipe-hidden', node.step > step);
      node.el.toggleAttribute('data-op-pipe-current', state.total > 1 && node.step === step);
      if (state.frames[i]) state.frames[i].toggleAttribute('data-op-pipe-hidden', node.step > step);
    });
    state.paths.forEach(function (g, i) {
      g.toggleAttribute('data-op-pipe-hidden', !shown[i]);
      (state.edges[i].tags || []).forEach(function (tag) { tag.toggleAttribute('data-op-pipe-hidden', !shown[i]); });
    });
    state.stems.forEach(function (stem) {
      stem.g.toggleAttribute('data-op-pipe-hidden', !stem.edges.some(function (i) { return shown[i]; }));
    });
    paint(state);
  }

  OffPrint._pipeline = {
    ranks: ranks, rows: rows, nest: nest, parseVia: parseVia, isEmpty: isEmpty, glyphPort: glyphPort,
    orthogonal: orthogonal, rounded: rounded, along: along,
    glyph: function (name) { return glyphs.get(name) || null; },
    get: function (target) { return hosts.get(items.target(target)) || null; }
  };
  OffPrint.pipeline = { glyph: glyph, glyphs: glyphNames };

  items.scan('pipeline', function () {
    OffPrint._all('.op-pipeline').forEach(function (host) {
      var model = prepare(host);
      if (model && model.stepDomain) {
        items.collect('pipeline', host, model.stepDomain);
        items.collect('pipeline', host, model.domain, 'block-selection-group');
      } else items.collect('pipeline', host, model && model.domain);
    });
  });
  OffPrint.register('pipeline', function () { OffPrint._all('.op-pipeline').forEach(setup); });
})(typeof window !== 'undefined' ? window : globalThis);
