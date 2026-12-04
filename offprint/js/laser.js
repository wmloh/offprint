(function (root) {
  'use strict';

  var doc = root.document;
  var NS = 'http://www.w3.org/2000/svg';
  var FADE_MS = 2500;
  var filterCount = 0;

  function svg(tag, attrs, parent) {
    var el = doc.createElementNS(NS, tag);
    Object.keys(attrs).forEach(function (key) { el.setAttribute(key, attrs[key]); });
    if (parent) parent.appendChild(el);
    return el;
  }

  function marker(surface, className) {
    var el = doc.createElement('div');
    el.className = className;
    el.setAttribute('aria-hidden', 'true');
    el.hidden = true;
    return surface.appendChild(el);
  }

  function now() {
    return root.performance?.now() ?? Date.now();
  }

  function fade(released, time, duration) {
    var k = Math.min(1, Math.max(0, (time - released) / duration));
    return 1 - k * k;
  }

  function pathOf(points) {
    if (!points.length) return '';
    var d = points.map(function (p, i) { return (i ? 'L' : 'M') + p[0] + ',' + p[1]; }).join('');
    return points.length === 1 ? d + 'l0.01,0' : d;
  }

  // Round the joins while keeping the beam endpoint under the pointer.
  function smoothPath(points) {
    var n = points.length;
    if (n < 3) return pathOf(points);
    var f = function (v) { return Math.round(v * 10) / 10; };
    var d = 'M' + f(points[0][0]) + ',' + f(points[0][1]);
    for (var i = 1; i < n - 1; i++) {
      var p = points[i];
      var q = points[i + 1];
      d += 'Q' + f(p[0]) + ',' + f(p[1]) + ' ' + f((p[0] + q[0]) / 2) + ',' + f((p[1] + q[1]) / 2);
    }
    return d + 'L' + f(points[n - 1][0]) + ',' + f(points[n - 1][1]);
  }

  function create(surface) {
    var layer = svg('svg', { class: 'op-zoomtools-layer', 'aria-hidden': 'true', focusable: 'false' }, surface);
    var filter = 'op-laser-glow-' + (++filterCount);
    var glow = svg('filter', { id: filter, filterUnits: 'userSpaceOnUse',
      x: '-10%', y: '-10%', width: '120%', height: '120%' }, svg('defs', {}, layer));
    svg('feGaussianBlur', { stdDeviation: '3.5' }, glow);
    var trail = svg('g', { class: 'op-zoomtools-trail' }, layer);
    var dot = marker(surface, 'op-zoomtools-laser');
    var ring = marker(surface, 'op-zoomtools-ring');
    var enabled = false;
    var drawing = null;
    var released = [];
    var frame = null;

    function fadeTraces() {
      frame = null;
      var time = now();
      released = released.filter(function (trace) {
        var alpha = fade(trace.released, time, FADE_MS);
        if (alpha > 0) {
          trace.group.setAttribute('opacity', alpha.toFixed(3));
          return true;
        }
        trail.removeChild(trace.group);
        return false;
      });
      if (released.length) frame = root.requestAnimationFrame(fadeTraces);
    }

    function releaseCapture() {
      var pointer = drawing.pointer;
      drawing = null;
      if (layer.hasPointerCapture?.(pointer)) layer.releasePointerCapture(pointer);
    }

    function clear() {
      if (drawing) releaseCapture();
      if (frame !== null) root.cancelAnimationFrame(frame);
      frame = null;
      released = [];
      trail.textContent = '';
      ring.hidden = dot.hidden = true;
    }

    function place(event, rect) {
      var x = event.clientX - rect.left;
      var y = event.clientY - rect.top;
      ring.hidden = !!drawing || event.pointerType === 'touch' || x < 0 || x >= rect.width || y < 0 || y >= rect.height;
      dot.hidden = !drawing;
      (drawing ? dot : ring).style.transform = 'translate(' + x + 'px, ' + y + 'px)';
    }

    function addPoints(samples, rect) {
      var points = drawing.points;
      var count = points.length;
      samples.forEach(function (sample) {
        var x = sample.clientX - rect.left;
        var y = sample.clientY - rect.top;
        var last = points[points.length - 1];
        if (!last || Math.abs(x - last[0]) >= 1.5 || Math.abs(y - last[1]) >= 1.5) points.push([x, y]);
      });
      if (points.length === count) return;
      var d = smoothPath(points);
      drawing.parts.forEach(function (part) { part.setAttribute('d', d); });
    }

    function move(event) {
      if (!enabled || (drawing && event.pointerId !== drawing.pointer)) return;
      var rect = layer.getBoundingClientRect();
      place(event, rect);
      if (!drawing) return;
      var samples = event.getCoalescedEvents?.();
      addPoints(samples?.length ? samples : [event], rect);
    }

    function down(event) {
      if (!enabled || drawing || event.button !== 0) return;
      event.preventDefault();
      var group = svg('g', {}, trail);
      drawing = { pointer: event.pointerId, group: group, points: [], parts: [
        svg('path', { class: 'is-glow', filter: 'url(#' + filter + ')' }, group),
        svg('path', { class: 'is-beam' }, group), svg('path', { class: 'is-core' }, group)
      ] };
      layer.setPointerCapture?.(event.pointerId);
      move(event);
    }

    function up(event) {
      if (!drawing || event.pointerId !== drawing.pointer) return;
      var rect = layer.getBoundingClientRect();
      addPoints([event], rect);
      drawing.released = now();
      released.push(drawing);
      releaseCapture();
      place(event, rect);
      if (frame === null) frame = root.requestAnimationFrame(fadeTraces);
    }

    function cancel(event) {
      if (!drawing || event.pointerId !== drawing.pointer) return;
      clear();
    }

    var events = { pointerdown: down, pointerenter: move, pointermove: move, pointerup: up, pointercancel: cancel,
      lostpointercapture: cancel, pointerleave: function () { if (!drawing) ring.hidden = true; } };
    Object.keys(events).forEach(function (type) { layer.addEventListener(type, events[type]); });

    return {
      layer: layer, ring: ring, clear: clear,
      setEnabled: function (on) {
        if (on === enabled) return;
        enabled = on;
        layer.classList.toggle('is-laser-active', on);
        if (!on) clear();
      },
      dispose: function () {
        clear();
        Object.keys(events).forEach(function (type) { layer.removeEventListener(type, events[type]); });
        [layer, dot, ring].forEach(function (el) { surface.removeChild(el); });
      }
    };
  }

  root.OffPrint._laser = { create: create, fade: fade, smoothPath: smoothPath, pathOf: pathOf };
})(typeof window !== 'undefined' ? window : globalThis);
