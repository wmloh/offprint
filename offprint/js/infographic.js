// Infographic pages: one root section[data-op-canvas] opened directly as a fitted 1920×1080 poster, with a pill
// for poster tools beside the regular page controls. Portal tiles hold child
// canvases at any depth; entering one zooms from the tile into the child, with a breadcrumb trail, Escape to go up,
// and a URL fragment per canvas. Top-level tiles glow on hover and focus, and one root tour glows tiles and enters or
// leaves child canvases step by step.
(function (root) {
  'use strict';

  var OP = root.OffPrint;
  var boot = OP._boot;
  var doc = root.document;
  var html = doc.documentElement;
  var CANVAS = '[data-op-canvas]';
  var INACTIVE = 'data-op-canvas-inactive';
  var LEAVING = 'data-op-canvas-leaving';
  var INERT = 'data-op-canvas-inert';
  var MOVING = 'data-op-canvas-moving';
  var WAITING = 'data-op-canvas-waiting';
  var READY = 'data-op-portal-ready';
  var TILE = 'data-op-tile';
  var GLOW = 'data-op-tile-glow';
  var CELL = '[data-op-grid-cell], [data-op-cell]';
  var TOUR_VERBS = ['glow', 'enter', 'leave'];
  var SLIDE_VERBS = ['show', 'hide', 'dim', 'focus', 'zoom'];
  var TOP_LAYER = ':popover-open, dialog:modal';
  var TYPING = 'input, textarea, select, [contenteditable]:not([contenteditable="false"]), [aria-expanded="true"]';
  var WIDTH = OP._stage.WIDTH;
  var HEIGHT = OP._stage.HEIGHT;
  // Portal zoom on one timeline written for entering; leaving plays it backwards so the two mirror exactly. The
  // outline expands with a critically damped spring until `land` while the tile's summary fades out between the
  // `vanish` fractions; only then does the child sharpen, from `focus` to the end.
  var ZOOM = { duration: 800, land: 0.65, lift: 0.3, vanish: [0.1, 0.55], focus: 0.6, fade: 0.25, blur: 24, ghost: 8, backdrop: 8,
    easing: spring(7.5) };
  var FLAT = '0 0 0 0 rgba(0, 0, 0, 0)';
  var LIFT = '0 32px 96px -8px rgba(0, 0, 0, 0.35)';
  var LENS = '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false" fill="none" ' +
    'stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="7" cy="7" r="4.5"/>';
  var ICON_ENTER = LENS + '<path d="M5 7h4M7 5v4m3.5 1.5L14 14"/></svg>';
  var CHEVRON = '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false" fill="none" ' +
    'stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m5 9 7 7 7-7"/></svg>';
  var ICON_EXIT = '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false" fill="none" ' +
    'stroke="currentColor" stroke-width="1.4" stroke-linecap="round"><path d="m4.5 4.5 7 7m0-7-7 7"/></svg>';
  var MARKUP = 'Use one main.op-page directly inside body whose content is one section[data-op-canvas] with a unique ID.';
  var NESTING = 'Place each child section[data-op-canvas] with a unique ID inside its own data-op-portal tile.';
  var TOUR = 'Write data-op-tour on the root canvas as "[glow] tile…", "enter child-id", and "leave" clauses, "," within a ' +
    'step and ";" between steps. A tile key routes to the canvas that defines it; write "canvas-id:tile" for a key ' +
    'that several canvases use.';
  var FIT = 'Keep each canvas within its 1920×1080 frame: shorten text, shrink figures or stat tiles, or move detail ' +
    'into a child canvas behind a data-op-portal tile.';
  var listeners = new Map();
  var records = new Map();
  var order = [];
  var motion = [];
  var ui;
  var stage;
  var canvas;
  var shown;
  var trail;
  var tour = [];
  var touring = 0;
  var tourUI;
  var trackPosition;
  // Interactive exports route history through the export shell instead of this frame's own history.
  var exportRoute = boot.presentationRoute;
  var exportFragment = '';
  var routed = false;

  // 1 - (1 + kt)e^(-kt), normalised to end at 1: starts from rest and settles without overshoot.
  function spring(k) {
    if (!root.CSS?.supports?.('transition-timing-function', 'linear(0, 1)')) return 'cubic-bezier(0.32, 0.72, 0, 1)';
    var end = 1 - (1 + k) * Math.exp(-k);
    var points = [];
    for (var i = 0; i <= 32; i++) points.push(Math.round((1 - (1 + k * i / 32) * Math.exp(-k * i / 32)) / end * 1e4) / 1e4);
    return 'linear(' + points.join(', ') + ')';
  }

  function markupIssue(target, message, correction = MARKUP) {
    boot.report('infographic-markup', 'infographic', target, message, correction, message);
  }

  function enterCue(record) {
    var cue = doc.createElement('a');
    cue.className = 'op-portal-enter';
    cue.setAttribute('href', '#' + encodeURIComponent(record.canvas.id));
    cue.setAttribute('aria-label', 'Open ' + OP._canvasTitle(record.canvas));
    // Leaving a child canvas refocuses this cue, which must not open a cross-reference preview of the child.
    cue.setAttribute('data-op-no-preview', '');
    cue.innerHTML = ICON_ENTER + '<span aria-hidden="true">Open</span>';
    record.portal.setAttribute(READY, '');
    record.portal.appendChild(cue);
    record.cue = cue;
    record.portal.addEventListener('click', function (event) {
      if (event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      var hit = event.target.closest?.(OP._stage.WIDGET);
      if ((hit && hit !== record.portal && record.portal.contains(hit)) || String(root.getSelection?.() || '')) return;
      event.preventDefault();
      visit(record, record.canvas, record.canvas.id, true);
    });
  }

  function conceal(el, hidden) {
    el.toggleAttribute(INACTIVE, hidden);
    if (hidden && !el.inert) {
      el.setAttribute(INERT, '');
      el.inert = true;
    } else if (!hidden && el.hasAttribute(INERT)) {
      el.removeAttribute(INERT);
      el.inert = false;
    }
  }

  // Widgets in a canvas that leaves the screen stay mounted; their playback pauses and their overlays close.
  function closeWithin(el) {
    OP._stage.pauseWithin(el);
    el.querySelectorAll('[popover]').forEach(function (panel) {
      if (panel.matches(':popover-open')) panel.hidePopover();
    });
  }

  function focusTarget(target) {
    if (target.tabIndex < 0 && !target.hasAttribute('tabindex')) {
      target.tabIndex = -1;
      target.addEventListener('blur', function () { target.removeAttribute('tabindex'); }, { once: true });
    }
    target.focus({ preventScroll: true });
  }

  function above(ancestor, record) {
    for (var item = record.parent; item; item = item.parent) if (item === ancestor) return true;
    return false;
  }

  // The child of `ancestor` on the way down to `record`.
  function childToward(record, ancestor) {
    while (record.parent !== ancestor) record = record.parent;
    return record;
  }

  // A tile's rectangle in unscaled canvas pixels.
  function rectIn(el) {
    var outer = stage.getBoundingClientRect();
    var box = el.getBoundingClientRect();
    var factor = ui.scale || 1;
    return { x: (box.left - outer.left) / factor, y: (box.top - outer.top) / factor,
      w: box.width / factor, h: box.height / factor };
  }

  function px(value) {
    return Math.round(value * 100) / 100 + 'px';
  }

  function settleMotion() {
    motion.splice(0).forEach(function (animation) {
      animation.onfinish = null;
      animation.cancel();
    });
    order.forEach(function (record) {
      record.canvas.removeAttribute(LEAVING);
      record.canvas.removeAttribute(WAITING);
    });
    stage.querySelectorAll('.op-infographic-ghost, .op-infographic-frame').forEach(function (layer) { layer.remove(); });
    stage.removeAttribute(MOVING);
  }

  // A static copy of an element with its computed styles inlined, so it renders the same outside its grid and canvas.
  function paint(source, copy) {
    var look = root.getComputedStyle(source);
    var rules = [];
    for (var i = 0; i < look.length; i++) rules.push(look[i] + ':' + look.getPropertyValue(look[i]));
    copy.setAttribute('style', rules.concat('animation:none', 'transition:none').join(';'));
    var originals = Array.from(source.children);
    Array.from(copy.children).forEach(function (child, j) {
      if (originals[j].matches(CANVAS + ', .op-portal-enter')) child.remove();
      else paint(originals[j], child);
    });
  }

  // The portal's summary above the child canvas, without its background or border, so only its content travels.
  function ghostOf(portal, r) {
    var ghost = doc.createElement('div');
    var copy = portal.cloneNode(true);
    paint(portal, copy);
    [READY, TILE, GLOW, 'data-op-portal'].forEach(function (name) { copy.removeAttribute(name); });
    copy.setAttribute('style', (copy.getAttribute('style') || '') + ';position:relative;inset:auto;margin:0;' +
      'width:100%;height:100%;box-sizing:border-box;border-color:transparent;background:none;box-shadow:none;transform:none;translate:none;' +
      'scale:none;rotate:none;opacity:1;filter:none');
    ghost.className = 'op-infographic-ghost';
    ghost.setAttribute('aria-hidden', 'true');
    ghost.inert = true;
    ghost.style.setProperty('width', px(r.w));
    ghost.style.setProperty('height', px(r.h));
    ghost.appendChild(copy);
    return ghost;
  }

  // Entering expands the portal's outline to the full view: a window at the tile's rectangle uncovers the full-size,
  // strongly blurred child while a frame carries the tile's border and a lift shadow, the tile's summary glides to the
  // centre at its own aspect ratio and fades, and the parent pushes in on the tile, blurring and fading. Once the
  // outline lands the child sharpens. Leaving plays the same timeline in reverse. Jumps across several levels zoom
  // through the portal on the path.
  function zoom(previous, next) {
    var entering = above(previous, next);
    if (!entering && !above(next, previous)) return route(previous, next);
    var inner = entering ? next.canvas : previous.canvas;
    var outer = entering ? previous.canvas : next.canvas;
    var portal = childToward(entering ? next : previous, entering ? previous : next).portal;
    var r = rectIn(portal);
    if (!r.w || !r.h || !inner.animate || !outer.animate) return false;
    var look = root.getComputedStyle(portal);
    var radius = parseFloat(look.borderTopLeftRadius) || 0;
    var border = parseFloat(look.borderTopWidth) || 0;
    var p = Math.min(WIDTH / r.w, HEIGHT / r.h);
    var moving = { easing: ZOOM.easing };
    var landed = { offset: ZOOM.land };
    var sharp = 'blur(0px)';
    var hazy = 'blur(' + ZOOM.ghost + 'px)';
    var blurred = 'blur(' + ZOOM.blur + 'px)';
    var keys = [
      [inner, [Object.assign({ clipPath: 'inset(' + [r.y, WIDTH - r.x - r.w, HEIGHT - r.y - r.h, r.x].map(px).join(' ') +
        ' round ' + px(radius) + ')' }, moving), Object.assign({ clipPath: 'inset(0px 0px 0px 0px round 0px)' }, landed),
      { clipPath: 'inset(0px 0px 0px 0px round 0px)' }]],
      [inner, [{ filter: blurred }, { filter: blurred, offset: ZOOM.focus, easing: 'cubic-bezier(0.33, 1, 0.68, 1)' },
        { filter: sharp }]],
      [inner, [{ opacity: 0 }, { opacity: 1, offset: ZOOM.fade }, { opacity: 1 }]],
      [null, [Object.assign({ transform: 'translate(' + px(r.x) + ', ' + px(r.y) + ') scale(1)' }, moving),
        Object.assign({ transform: 'translate(' + px((WIDTH - r.w * p) / 2) + ', ' + px((HEIGHT - r.h * p) / 2) + ') scale(' + p + ')' },
          landed),
        { transform: 'translate(' + px((WIDTH - r.w * p) / 2) + ', ' + px((HEIGHT - r.h * p) / 2) + ') scale(' + p + ')' }]],
      [null, [{ opacity: 1, filter: sharp }, { opacity: 1, filter: sharp, offset: ZOOM.vanish[0] },
        { opacity: 0, filter: hazy, offset: ZOOM.vanish[1] }, { opacity: 0, filter: hazy }]],
      [null, [Object.assign({ left: px(r.x), top: px(r.y), width: px(r.w), height: px(r.h), borderRadius: px(radius),
        borderWidth: px(border || 1), boxShadow: FLAT }, moving), { boxShadow: LIFT, offset: ZOOM.lift },
      Object.assign({ left: '0px', top: '0px', width: px(WIDTH), height: px(HEIGHT), borderRadius: '0px', borderWidth: '0px',
        boxShadow: FLAT }, landed), { left: '0px', top: '0px', width: px(WIDTH), height: px(HEIGHT), borderRadius: '0px',
        borderWidth: '0px', boxShadow: FLAT }]],
      [outer, [Object.assign({ transform: 'none', opacity: 1, filter: sharp }, moving),
        Object.assign({ transform: 'translate(' + px(WIDTH / 2 - (r.x + r.w / 2) * p) + ', ' + px(HEIGHT / 2 - (r.y + r.h / 2) * p) +
          ') scale(' + p + ')', opacity: 0, filter: 'blur(' + ZOOM.backdrop + 'px)' }, landed),
        { transform: 'translate(' + px(WIDTH / 2 - (r.x + r.w / 2) * p) + ', ' + px(HEIGHT / 2 - (r.y + r.h / 2) * p) +
          ') scale(' + p + ')', opacity: 0, filter: 'blur(' + ZOOM.backdrop + 'px)' }]]
    ];
    var ghost = ghostOf(portal, r);
    var frame = doc.createElement('div');
    frame.className = 'op-infographic-frame';
    frame.setAttribute('aria-hidden', 'true');
    if (border) frame.style.setProperty('--op-infographic-frame-color', look.borderTopColor);
    stage.append(ghost, frame);
    keys[3][0] = keys[4][0] = ghost;
    keys[5][0] = frame;
    (entering ? outer : inner).setAttribute(LEAVING, '');
    stage.setAttribute(MOVING, '');
    var timing = { duration: ZOOM.duration, fill: 'both', direction: entering ? 'normal' : 'reverse' };
    keys.forEach(function (pair) { motion.push(pair[0].animate(pair[1], timing)); });
    motion[motion.length - 1].onfinish = settleMotion;
    return true;
  }

  // A move between branches zooms out to the nearest shared ancestor and then into the destination, which stays
  // hidden until the second zoom starts.
  function route(previous, next) {
    var shared = previous.parent;
    while (shared && !above(shared, next)) shared = shared.parent;
    if (!shared) return false;
    next.canvas.setAttribute(WAITING, '');
    shared.canvas.setAttribute(LEAVING, '');
    if (!zoom(previous, shared)) {
      settleMotion();
      return false;
    }
    motion[motion.length - 1].onfinish = function () {
      settleMotion();
      zoom(shared, next);
    };
    return true;
  }

  function show(next, target, focus, animate) {
    var previous = shown;
    var active = doc.activeElement;
    if (next !== previous) {
      settleMotion();
      conceal(next.canvas, false);
      if (animate && previous) zoom(previous, next);
      if (previous) {
        conceal(previous.canvas, true);
        closeWithin(previous.canvas);
      }
      shown = next;
      renderTrail();
      listeners.forEach(function (_, fn) { fn(next.canvas); });
    }
    if (focus || (previous && previous !== next && previous.canvas.contains(active))) focusTarget(target);
  }

  function position() {
    return { slide: shown.canvas.id, step: touring };
  }

  // History stores the shown canvas and tour step; a new fragment pushes an entry, otherwise the entry is updated.
  function remember(fragment) {
    if (exportRoute) {
      var previous = exportFragment;
      if (fragment) exportFragment = shown.canvas.id;
      exportRoute(position(), exportFragment, previous, exportFragment === previous, true);
      return;
    }
    var state = Object.assign({}, root.history.state,
      { offprintInfographic: { canvas: shown.canvas.id, tour: touring || null } });
    if (!fragment) {
      root.history.replaceState(state, '');
      return;
    }
    var href = '#' + encodeURIComponent(fragment);
    var push = new URL(href, root.location.href).href !== root.location.href;
    root.history[push ? 'pushState' : 'replaceState'](state, '', href);
  }

  // Moving anywhere outside the tour ends it and leaves the poster fully visible at the new level.
  function visit(next, target, fragment, focus, fromTour) {
    if (!fromTour) leaveTour();
    show(next, target, focus, true);
    remember(fragment);
    trackPosition?.('user');
  }

  function up() {
    var parent = shown?.parent;
    if (!parent) return false;
    visit(parent, shown.cue, parent.canvas.id, true);
    return true;
  }

  function recordOf(el) {
    for (var item = el.closest(CANVAS); item; item = item.parentElement?.closest(CANVAS)) {
      if (records.has(item)) return records.get(item);
    }
    return null;
  }

  function destination(hash) {
    if (!hash || hash === '#') return null;
    var id = hash.slice(1);
    try { id = decodeURIComponent(id); } catch (error) { /* Keep the literal ID. */ }
    var target = doc.getElementById(id);
    var record = target && stage.contains(target) ? recordOf(target) : null;
    return record ? { record: record, target: target } : null;
  }

  function sync() {
    var linked = destination(root.location.hash);
    var next = linked ? linked.record : order[0];
    var number = savedTour(root.history.state?.offprintInfographic, next);
    if (number) setTour(number);
    else leaveTour();
    if (next !== shown) show(next, linked ? linked.target : next.canvas, false, true);
  }

  function go(href) {
    if (!stage || exportRoute) return false;
    var url;
    try { url = new URL(href, root.location.href); } catch (error) { return false; }
    if (!url.hash || url.href.split('#')[0] !== root.location.href.split('#')[0]) return false;
    var linked = destination(url.hash);
    if (!linked) return false;
    visit(linked.record, linked.target, linked.target.id, true);
    return true;
  }

  function followLink(event) {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    var link = event.target.closest?.('a[href]');
    if (!link || link.hasAttribute('download')) return;
    var target = link.target || doc.querySelector('base[target]')?.target;
    if ((!target || target.toLowerCase() === '_self') && go(link.href)) event.preventDefault();
  }

  // The export shell shows a fragment with the position saved in its history entry. Without either, the first call
  // keeps the replayed view and later ones return to the root canvas.
  function showFromShell(fragment, saved, focus) {
    if (!exportRoute || !stage) return false;
    exportFragment = fragment;
    var linked = fragment ? destination('#' + encodeURIComponent(fragment)) : null;
    var stored = saved && typeof saved.slide === 'string' ? records.get(doc.getElementById(saved.slide)) : null;
    var keep = !fragment && !saved && !routed;
    var next = linked ? linked.record : !fragment && stored ? stored : keep ? shown : order[0];
    var number = keep ? touring : saved?.slide === next.canvas.id ? savedTour({ tour: saved.step }, next) : 0;
    if (number) setTour(number);
    else leaveTour();
    show(next, linked ? linked.target : next.canvas, focus, routed);
    routed = true;
    trackPosition?.('user');
    exportRoute(position(), fragment, fragment, true, true);
    return true;
  }

  function navigationKeys() {
    var keys = OP.shortcuts.keys;
    return [keys('infographic.previous'), keys('infographic.next'),
      keys('infographic.cursor').concat(keys('infographic.laser'))];
  }

  // Shell arrow keys step a running tour; shell Escape exits it, else goes up one level.
  function stepFromShell(direction) {
    if (!exportRoute || !touring || (direction !== -1 && direction !== 1) || OP._stage.overlayOpen()) return false;
    return runTour(touring + direction);
  }

  function escapeFromShell() {
    if (!exportRoute || OP._stage.overlayOpen()) return false;
    return endTour() || up();
  }

  function cellName(el) {
    return el.getAttribute('data-op-grid-cell') ?? el.getAttribute('data-op-cell');
  }

  // Top-level tiles: grid cells whose nearest canvas is this one and that sit in no other cell of it.
  function markTiles(record) {
    var el = record.canvas;
    Array.from(el.querySelectorAll(CELL)).forEach(function (tile) {
      if (tile.closest(CANVAS) !== el) return;
      var outer = tile.parentElement.closest(CELL);
      if (outer && outer !== el && el.contains(outer)) return;
      tile.setAttribute(TILE, '');
      var name = cellName(tile);
      if (!name) return;
      if (!record.tiles.has(name)) record.tiles.set(name, []);
      record.tiles.get(name).push(tile);
    });
  }

  // The furthest right and bottom edges reached by an element's laid-out descendants, without entering clipping or
  // scrolling boxes (SVG included), whose contents are cut off on purpose.
  function reach(el, edge) {
    Array.from(el.children).forEach(function (child) {
      var box = child.getBoundingClientRect();
      if (!box.width && !box.height) return;
      edge.right = Math.max(edge.right, box.right);
      edge.bottom = Math.max(edge.bottom, box.bottom);
      var style = root.getComputedStyle(child);
      if (!/hidden|clip|auto|scroll/.test(style.overflowX + ' ' + style.overflowY)) reach(child, edge);
    });
    return edge;
  }

  // Content past a canvas's padded 1920×1080 frame is clipped or crowds the edge, so once fonts, images, and charts
  // have settled every canvas is measured (hidden ones keep their layout) and each tile, or direct canvas child outside
  // the tiles, that overruns the content area or its own cell is reported with the space it has.
  function checkFit() {
    if (motion.length) return root.setTimeout(checkFit, ZOOM.duration);
    var factor = ui.scale || 1;
    order.forEach(function (record) {
      var el = record.canvas;
      var styles = root.getComputedStyle(el);
      var inset = ['Top', 'Right', 'Bottom', 'Left'].map(function (side) { return parseFloat(styles['padding' + side]) || 0; });
      var area = { right: WIDTH - inset[1], bottom: HEIGHT - inset[2], w: WIDTH - inset[1] - inset[3], h: HEIGHT - inset[0] - inset[2] };
      var origin = el.getBoundingClientRect();
      var title = OP._canvasTitle(el);
      var tiles = Array.from(el.querySelectorAll('[' + TILE + ']')).filter(function (tile) { return tile.closest(CANVAS) === el; });
      var loose = Array.from(el.children).filter(function (child) {
        return !child.matches('script, style, template') && !child.matches('[' + TILE + ']') &&
          !tiles.some(function (tile) { return child.contains(tile); });
      });
      tiles.concat(loose).forEach(function (item) {
        var box = item.getBoundingClientRect();
        var edge = reach(item, { right: box.right, bottom: box.bottom });
        var right = (edge.right - origin.left) / factor;
        var bottom = (edge.bottom - origin.top) / factor;
        var own = { right: (box.right - origin.left) / factor, bottom: (box.bottom - origin.top) / factor };
        var canvasOver = Math.max(right - area.right, bottom - area.bottom);
        var cellOver = item.hasAttribute(TILE) ? Math.max(right - own.right, bottom - own.bottom) : 0;
        var over = Math.round(Math.max(canvasOver, cellOver));
        if (over < 2) return;
        var name = item.hasAttribute(TILE) ? 'tile "' + (cellName(item) || item.localName) + '"' : item.localName;
        var size = Math.round(box.width / factor) + '×' + Math.round(box.height / factor) + 'px';
        var message = 'Infographic canvas "' + title + '": ' + name + ' (' + size + ') runs ' + over + 'px past ' +
          (canvasOver >= cellOver ? 'the ' + area.w + '×' + area.h + 'px content area.' : 'its cell.');
        boot.report('infographic-overflow', 'infographic', item, message, FIT, message);
      });
    });
  }

  // Measures after the load event, web fonts, and two frames, so late images, fonts, and chart layout are counted.
  function scheduleFitCheck() {
    if (boot.replaying) return;
    var run = function () {
      var fonts = doc.fonts?.ready || Promise.resolve();
      fonts.then(function () {
        root.requestAnimationFrame(function () { root.requestAnimationFrame(checkFit); });
      });
    };
    if (doc.readyState === 'complete') run();
    else root.addEventListener('load', run, { once: true });
  }

  function tourIssue(target, message, detail, correction = TOUR) {
    boot.report('infographic-tour', 'infographic', target, message, correction, detail);
  }

  // Steps run from the root. Within a step, enter and leave clauses move in order, then tile keys resolve in the canvas
  // reached so far, or else route the step to the one canvas that defines them ("canvas-id:key" names it outright).
  // One step glows tiles of one canvas. A failed clause is dropped; a step whose clauses all fail only clears the glow.
  function readTour() {
    stage.querySelectorAll('[data-op-tour]').forEach(function (el) {
      if (el !== canvas) tourIssue(el, 'data-op-tour applies only to the root canvas.', 'data-op-tour',
        'Move the tour to the root section[data-op-canvas].');
    });
    var script = canvas.getAttribute('data-op-tour');
    if (script === null) return [];
    var steps = [];
    var at = order[0];
    var byId = new Map(order.map(function (record) { return [record.canvas.id, record]; }));
    var parts = script.split(';');
    parts.forEach(function (part, index) {
      var number = steps.length + 1;
      var issue = function (message, detail) { tourIssue(canvas, 'Tour step ' + number + ': ' + message, detail); };
      if (!part.trim()) {
        if (index < parts.length - 1) issue('the step is empty.', script);
        return;
      }
      var keys = [];
      part.split(',').forEach(function (text) {
        var words = text.trim().split(/\s+/).filter(Boolean);
        var clause = words.join(' ');
        if (!words.length) return issue('a clause is empty.', part.trim());
        if (SLIDE_VERBS.includes(words[0])) {
          return issue('"' + words[0] + '" is not a tour verb; tours only glow tiles and enter or leave canvases.', clause);
        }
        var verb = TOUR_VERBS.includes(words[0]) ? words.shift() : 'glow';
        if (verb === 'leave') {
          if (words.length) issue('"leave" takes no canvas; it goes up one level.', clause);
          else if (!at.parent) issue('"leave" cannot go above the root canvas.', clause);
          else at = at.parent;
        } else if (verb === 'enter') {
          var child = words.length === 1 ? order.find(function (record) { return record.canvas.id === words[0]; }) : null;
          if (words.length !== 1) issue('"enter" names exactly one child canvas.', clause);
          else if (!child || child.parent !== at) issue('"' + words[0] + '" is not a child canvas of "' + at.canvas.id + '".', clause);
          else at = child;
        } else if (!words.length) issue('a glow clause names no tile.', clause);
        else keys.push.apply(keys, words);
      });
      var tiles = [];
      keys.filter(function (key, i) { return keys.indexOf(key) === i; }).forEach(function (key) {
        var target = tileCanvas(key, at, byId, issue);
        if (!target) return;
        if (target.record !== at && tiles.length) {
          return issue('tile "' + key + '" is on canvas "' + target.record.canvas.id + '", not "' + at.canvas.id +
            '" with the step\'s other tiles; glow it in its own step.', key);
        }
        at = target.record;
        at.tiles.get(target.name).forEach(function (tile) { if (!tiles.includes(tile)) tiles.push(tile); });
      });
      steps.push({ record: at, tiles: tiles });
    });
    if (!steps.length) tourIssue(canvas, 'The tour has no steps.', script);
    return steps;
  }

  // The canvas a tour tile key glows in: the named one for "canvas-id:key", the current one when it has the key, or the
  // only canvas that defines it.
  function tileCanvas(key, at, byId, issue) {
    var split = key.lastIndexOf(':');
    if (split > 0) {
      var id = key.slice(0, split);
      var name = key.slice(split + 1);
      var named = byId.get(id);
      if (!named) return issue('"' + key + '" names no canvas "' + id + '".', key);
      if (!named.tiles.has(name)) return issue('canvas "' + id + '" has no tile "' + name + '".', key);
      return { record: named, name: name };
    }
    if (at.tiles.has(key)) return { record: at, name: key };
    var found = order.filter(function (record) { return record.tiles.has(key); });
    if (found.length === 1) return { record: found[0], name: key };
    if (!found.length) return issue('no canvas has a tile "' + key + '".', key);
    var names = found.map(function (record) { return '"' + record.canvas.id + '"'; }).join(', ');
    return issue('tile "' + key + '" is on canvases ' + names + '; write "' + found[0].canvas.id + ':' + key +
      '" or another canvas ID before it.', key);
  }

  function glow(tiles) {
    stage.querySelectorAll('[' + GLOW + ']').forEach(function (el) {
      if (!tiles.includes(el)) el.removeAttribute(GLOW);
    });
    tiles.forEach(function (el) { el.setAttribute(GLOW, ''); });
  }

  function setTour(number) {
    touring = number;
    glow(tour[number - 1].tiles);
    tourUI.pill.element.hidden = false;
    tourUI.control.setAttribute('aria-pressed', 'true');
    tourUI.pill.update();
  }

  function leaveTour() {
    if (!touring) return;
    touring = 0;
    glow([]);
    var pill = tourUI.pill.element;
    if (pill.contains(doc.activeElement)) tourUI.control.focus({ preventScroll: true });
    pill.hidden = true;
    tourUI.control.setAttribute('aria-pressed', 'false');
  }

  function runTour(number, focus) {
    var step = tour[number - 1];
    if (!step) return false;
    setTour(number);
    if (step.record !== shown) visit(step.record, step.record.canvas, step.record.canvas.id, false, true);
    else {
      remember(null);
      trackPosition?.('user');
    }
    if (focus) {
      var buttons = tourUI.pill.buttons;
      (buttons.next.getAttribute('aria-disabled') === 'true' ? tourUI.exit : buttons.next).focus({ preventScroll: true });
    }
    return true;
  }

  // Exiting keeps the current level with the whole poster visible.
  function endTour() {
    if (!touring) return false;
    leaveTour();
    remember(null);
    trackPosition?.('user');
    return true;
  }

  function mountTour() {
    tour = readTour();
    if (!tour.length) return;
    var control = ui.tool('Tour', function () {
      if (!endTour()) runTour(1, true);
    }, OP._icons.tour);
    if (OP._tooltips) OP.util.hint(control, 'Tour');
    control.setAttribute('aria-pressed', 'false');
    control.setAttribute('aria-controls', 'op-infographic-tour');
    var entry = {
      controller: { snapshot: function () {
        return { index: touring - 1, count: tour.length, canPrev: touring > 1, canNext: touring < tour.length };
      } },
      run: function (method) { return runTour(touring + (method === 'prev' ? -1 : 1)); }
    };
    var pill = OP._sequence.pill(entry, { className: 'op-infographic-tour', label: 'Tour', omit: ['reset'],
      prevLabel: 'Previous step', nextLabel: 'Next step',
      status: function (state) { return 'Step ' + (state.index + 1) + ' of ' + state.count; } });
    pill.element.id = 'op-infographic-tour';
    pill.element.hidden = true;
    var exit = pill.element.appendChild(doc.createElement('button'));
    exit.type = 'button';
    exit.className = 'op-pill-button op-pill-exit';
    exit.innerHTML = ICON_EXIT;
    exit.setAttribute('aria-label', 'Exit tour');
    if (OP._tooltips) OP.util.hint(exit, 'Exit tour (Escape)');
    exit.addEventListener('click', endTour);
    ui.chrome.appendChild(pill.element);
    tourUI = { control: control, pill: pill, exit: exit };
    var scope = ui.scope(function () { return touring > 0; });
    [['previous', 'Previous step', 'ArrowLeft', -1], ['next', 'Next step', 'ArrowRight', 1]].forEach(function (spec) {
      var id = 'infographic.' + spec[0];
      OP.shortcuts.register({ id: id, key: spec[2], scope: scope, label: spec[1], exactShift: true,
        run: function () { runTour(touring + spec[3]); } });
      OP._shortcutHint(pill.buttons[spec[0]], id, spec[1], !!OP._tooltips);
    });
  }

  function savedTour(saved, record) {
    var number = saved?.tour;
    return Number.isInteger(number) && tour[number - 1]?.record === record ? number : 0;
  }

  function mountTrail() {
    var nav = doc.createElement('nav');
    nav.className = 'op-infographic-trail';
    nav.setAttribute('aria-label', 'Infographic levels');
    var list = nav.appendChild(doc.createElement('ol'));
    list.className = 'op-section-list';
    doc.body.insertBefore(nav, ui.chrome);
    return { nav: nav, list: list };
  }

  function renderTrail() {
    var chain = [];
    for (var item = shown; item; item = item.parent) chain.unshift(item);
    trail.list.replaceChildren(...chain.map(function (record) {
      var entry = doc.createElement('li');
      var current = record === shown;
      var crumb = entry.appendChild(doc.createElement(current ? 'span' : 'a'));
      crumb.className = 'op-section-link';
      var marker = crumb.appendChild(doc.createElement('span'));
      marker.className = 'op-infographic-chevron';
      marker.innerHTML = CHEVRON;
      var label = crumb.appendChild(doc.createElement('span'));
      label.className = 'op-section-name';
      label.textContent = OP._canvasTitle(record.canvas);
      if (current) {
        crumb.tabIndex = 0;
        crumb.setAttribute('aria-current', 'location');
      } else {
        crumb.setAttribute('href', '#' + encodeURIComponent(record.canvas.id));
        crumb.setAttribute('data-op-no-preview', '');
      }
      return entry;
    }));
    trail.list.scrollTop = trail.list.scrollHeight;
  }

  function fit() {
    ui.fit();
  }

  function scaleFor(el) {
    return stage?.contains(el) && !el.closest(TOP_LAYER) ? ui.scale : 1;
  }

  function isHidden(el) {
    return !!el.closest('[' + INACTIVE + ']');
  }

  function viewport(el) {
    if (!stage?.contains(el)) return null;
    var bounds = stage.getBoundingClientRect();
    return { top: bounds.top, height: bounds.height, scrolled: 0, remaining: 0 };
  }

  function subscribe(fn, withSteps) {
    listeners.set(fn, withSteps);
    fn(shown?.canvas);
    return function () { listeners.delete(fn); };
  }

  // The stage is always on while the infographic is mounted.
  function subscribeMode(fn) {
    fn(!!stage);
    return function () {};
  }

  function prepare() {
    var page = doc.querySelector('.op-page');
    // Broken root markup is reported to the console and leaves the page in its authored reading layout; a broken
    // portal stays an ordinary tile with its canvas inline.
    var found = OP._infographicCanvases(doc, page, function (target, message, nested) {
      markupIssue(target, message, nested ? NESTING : MARKUP);
    });
    if (!found.length) return;
    found.forEach(function (item) {
      var record = { canvas: item.canvas, parent: item.parent && records.get(item.parent.canvas), portal: item.portal,
        depth: item.depth, cue: null, tiles: new Map() };
      records.set(item.canvas, record);
      order.push(record);
    });
    canvas = found[0].canvas;
    stage = page;
    OP._searchHeadingIds(doc, stage);
    // Child canvases move beside the root in depth-first order, so each one fills the stage when shown.
    order.forEach(function (record) {
      var el = record.canvas;
      if (!el.hasAttribute('aria-label') && !el.hasAttribute('aria-labelledby')) {
        el.setAttribute('aria-label', OP._slideHeading(el)?.textContent.trim().replace(/\s+/g, ' ') || el.id);
      }
    });
    order.forEach(function (record) {
      if (!record.parent) return;
      stage.appendChild(record.canvas);
      enterCue(record);
    });
    stage.classList.add('op-infographic-stage');
    html.classList.add('op-presentation', 'op-infographic');
    ui = OP._stage.create({ stage: stage, feature: 'infographic', fixed: true, id: 'op-infographic-toolbar',
      label: 'Infographic controls' });
    trail = mountTrail();
    fit();
    root.addEventListener('resize', fit);
    var linked = destination(root.location.hash);
    shown = linked ? linked.record : order[0];
    order.forEach(function (record) { conceal(record.canvas, record !== shown); });
    renderTrail();
  }

  function mount(laser) {
    if (!stage) return;
    order.forEach(markTiles);
    mountTour();
    if (!html.classList.contains('op-has-controls')) {
      ui.search();
      ui.theme();
      var exportButton = boot.mountExport(ui.tools, true);
      if (exportButton && OP._tooltips) OP.util.hint(exportButton, 'Export');
    }
    if (!exportRoute && !boot.replaying) ui.fullscreen(fit);
    if (laser) ui.pointing(laser, { prefix: 'infographic', scope: ui.scope(function () { return true; }), fit: fit,
      active: function () { return true; }, subscribeMode: subscribeMode, subscribe: subscribe });
    var resumed = savedTour(root.history.state?.offprintInfographic, shown);
    if (resumed) setTour(resumed);
    order.forEach(function (record) { if (record !== shown) closeWithin(record.canvas); });
    // Escape exits a running tour, else goes up one level.
    doc.addEventListener('keydown', function (event) {
      if (event.key !== 'Escape' || event.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
          event.defaultPrevented || (!touring && !shown.parent) || OP._stage.overlayOpen() ||
          OP._controls?.isPeeking?.() ||
          event.target?.closest?.(TYPING)) return;
      event.preventDefault();
      if (!endTour()) up();
    }, true);
    if (!exportRoute) {
      doc.addEventListener('click', followLink);
      root.addEventListener('hashchange', sync);
      root.addEventListener('popstate', sync);
    }
    trackPosition = OP._readerState?.watch('infographic', 'canvas', function () {
      return { canvas: shown.canvas.id, tour: touring || null };
    }, function (saved) {
      var record = saved && typeof saved.canvas === 'string' ? records.get(doc.getElementById(saved.canvas)) : null;
      if (!record) return false;
      var number = savedTour(saved, record);
      if (saved.tour != null && !number) return false;
      if (number) setTour(number);
      else leaveTour();
      show(record, record.canvas, false, false);
      return true;
    }, { order: 100 });
    scheduleFitCheck();
  }

  var api = OP._infographic = {
    prepare: prepare, mount: mount, go: go, up: up, show: showFromShell,
    navigationKeys: navigationKeys, stepFromShell: stepFromShell, leaveStage: escapeFromShell,
    get stage() { return stage; },
    get chrome() { return ui?.chrome; },
    get tools() { return ui?.tools; },
    get trail() { return trail?.nav; },
    get canvas() { return canvas; },
    get current() { return shown?.canvas; },
    get canvases() { return order.map(function (record) { return record.canvas; }); },
    parentOf: function (el) { return records.get(el)?.parent?.canvas || null; },
    tiles: function (el) {
      return records.has(el) ? Array.from(el.querySelectorAll('[' + TILE + ']')).filter(function (tile) {
        return tile.closest(CANVAS) === el;
      }) : [];
    },
    tour: {
      get step() { return touring; },
      get length() { return tour.length; },
      go: function (number) { return runTour(number, false); },
      exit: endTour
    },
    get presenting() { return !!stage; },
    // Infographics have no slides, so outlines, search sections, and section lines follow headings as on reading pages.
    get slides() { return []; },
    isHidden: isHidden,
    anchorVisible: function (el) { return !isHidden(el); },
    scrollRegion: function () { return null; },
    scaleFor: scaleFor, viewport: viewport, subscribe: subscribe, subscribeMode: subscribeMode
  };
  // Modules that adapt to a scaled canvas (tooltips, popovers, figure zoom, reveals, charts, and the navigation drawer)
  // read the active stage surface from OffPrint._presentation.
  OP._presentation = api;
})(window);
