// Infographic pages: one root section[data-op-canvas] opened directly as a fitted 1920×1080 poster, with the shared
// toolbar pill for fullscreen, Cursor and Laser, the navigation drawer, search, and theme. Portal tiles hold child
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
  var PORTAL = '[data-op-portal]';
  var INACTIVE = 'data-op-canvas-inactive';
  var LEAVING = 'data-op-canvas-leaving';
  var INERT = 'data-op-canvas-inert';
  var MOVING = 'data-op-canvas-moving';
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
  var ZOOM = { duration: 480, fade: 0.45, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' };
  var LENS = '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false" fill="none" ' +
    'stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="7" cy="7" r="4.5"/>';
  var ICON_ENTER = LENS + '<path d="M5 7h4M7 5v4m3.5 1.5L14 14"/></svg>';
  var ICON_UP = LENS + '<path d="M5 7h4m1.5 3.5L14 14"/></svg>';
  var ICON_EXIT = '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false" fill="none" ' +
    'stroke="currentColor" stroke-width="1.4" stroke-linecap="round"><path d="m4.5 4.5 7 7m0-7-7 7"/></svg>';
  var MARKUP = 'Use one main.op-page directly inside body whose content is one section[data-op-canvas] with a unique ID.';
  var NESTING = 'Place each child section[data-op-canvas] with a unique ID inside its own data-op-portal tile.';
  var TOUR = 'Write data-op-tour on the root canvas as "[glow] tile…", "enter child-id", and "leave" clauses, "," within a ' +
    'step and ";" between steps.';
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

  function markupIssue(target, message, correction = MARKUP) {
    boot.report('infographic-markup', 'infographic', target, message, correction, message);
  }

  function canvasProblem(el, name) {
    var uses = Array.from(doc.querySelectorAll('[id]')).filter(function (other) { return other.id === el.id; }).length;
    return el.tagName !== 'SECTION' ? 'The ' + name + ' canvas must be a section element.' :
      !el.id || /[\t\n\f\r ]/.test(el.id) || uses !== 1 ? 'The ' + name + ' canvas needs a unique, nonempty ID without whitespace.' :
      el.hasAttribute('hidden') || el.hasAttribute('inert') ? 'The ' + name + ' canvas must be available in the authored page.' : null;
  }

  // Broken root markup is reported to the console and leaves the page in its authored reading layout.
  function rootCanvas(page) {
    if (!page || page.tagName !== 'MAIN' || page.parentElement !== doc.body || doc.querySelectorAll('.op-page').length !== 1) {
      markupIssue(page, 'An infographic needs one main.op-page directly inside body.');
      return null;
    }
    var valid = true;
    var canvases = [];
    Array.from(page.childNodes).forEach(function (child) {
      if (child.nodeType === 1 && child.hasAttribute('data-op-canvas')) canvases.push(child);
      else if ((child.nodeType === 1 && !child.matches('script, style, template, noscript')) ||
          (child.nodeType === 3 && child.textContent.trim())) {
        markupIssue(child, 'Place infographic content inside the root canvas.');
        valid = false;
      }
    });
    if (canvases.length !== 1) {
      markupIssue(canvases[1] || page, canvases.length ? 'An infographic has exactly one root canvas.' :
        'An infographic needs a root section[data-op-canvas] inside main.op-page.');
      return null;
    }
    var top = canvases[0];
    var problem = canvasProblem(top, 'root');
    if (problem) markupIssue(top, problem);
    var slide = page.querySelector('[data-op-slide]');
    if (slide) markupIssue(slide, 'Slides belong to presentation pages; arrange an infographic canvas with a grid.');
    return valid && !problem ? top : null;
  }

  // Reads a canvas and, depth-first, the child canvases held by its portal tiles. A broken portal stays an ordinary
  // tile, and its child canvas stays inline.
  function readCanvas(el, parent, portal, claimed) {
    var record = { canvas: el, parent: parent, portal: portal, depth: parent ? parent.depth + 1 : 0, cue: null,
      tiles: new Map() };
    records.set(el, record);
    order.push(record);
    claimed.add(el);
    Array.from(el.querySelectorAll(PORTAL)).forEach(function (tile) {
      if (tile.parentElement.closest(CANVAS) !== el) return;
      if (tile.matches(CANVAS)) {
        markupIssue(tile, 'A portal tile cannot be a canvas itself.', NESTING);
        return;
      }
      var outer = tile.parentElement.closest(PORTAL);
      if (outer && outer !== el && el.contains(outer)) {
        markupIssue(tile, 'Portal tiles cannot nest; place the inner portal in the child canvas.', NESTING);
        return;
      }
      var targets = Array.from(tile.querySelectorAll(CANVAS)).filter(function (child) {
        return child.parentElement.closest(CANVAS + ', ' + PORTAL) === tile;
      });
      targets.forEach(function (child) { claimed.add(child); });
      if (!targets.length) {
        markupIssue(tile, 'A portal tile needs one child section[data-op-canvas] inside it.', NESTING);
        return;
      }
      if (targets.length > 1) markupIssue(targets[1], 'A portal tile holds exactly one child canvas.', NESTING);
      var problem = canvasProblem(targets[0], 'child');
      if (problem) markupIssue(targets[0], problem, NESTING);
      else readCanvas(targets[0], record, tile, claimed);
    });
    return record;
  }

  function titleOf(el) {
    var ids = el.getAttribute('aria-labelledby');
    if (ids) {
      return ids.split(/\s+/).map(function (id) { return doc.getElementById(id)?.textContent.trim() || ''; })
        .filter(Boolean).join(' ') || el.id;
    }
    return el.getAttribute('aria-label') || el.id;
  }

  function enterCue(record) {
    var cue = doc.createElement('a');
    cue.className = 'op-portal-enter';
    cue.setAttribute('href', '#' + encodeURIComponent(record.canvas.id));
    cue.setAttribute('aria-label', 'Open ' + titleOf(record.canvas));
    cue.innerHTML = ICON_ENTER + '<span aria-hidden="true">Open</span>';
    record.portal.setAttribute(READY, '');
    record.portal.appendChild(cue);
    record.cue = cue;
    record.portal.addEventListener('click', function (event) {
      if (event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      var hit = event.target.closest?.(OP._stage.WIDGET);
      if ((hit && hit !== record.portal && record.portal.contains(hit)) || String(root.getSelection?.() || '')) return;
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
    order.forEach(function (record) { record.canvas.removeAttribute(LEAVING); });
    stage.removeAttribute(MOVING);
  }

  // Entering grows the child canvas out of its portal's rectangle while the parent zooms in on that tile and fades;
  // leaving runs the same zoom in reverse. Jumps across several levels zoom through the portal on the path.
  function zoom(previous, next) {
    var entering = above(previous, next);
    if (!entering && !above(next, previous)) return;
    var inner = entering ? next.canvas : previous.canvas;
    var outer = entering ? previous.canvas : next.canvas;
    var portal = childToward(entering ? next : previous, entering ? previous : next).portal;
    var r = rectIn(portal);
    if (!r.w || !r.h || !inner.animate || !outer.animate) return;
    var s = Math.max(r.w / WIDTH, r.h / HEIGHT);
    var tx = r.x + r.w / 2 - WIDTH * s / 2;
    var ty = r.y + r.h / 2 - HEIGHT * s / 2;
    var top = (r.y - ty) / s;
    var left = (r.x - tx) / s;
    var radius = parseFloat(root.getComputedStyle(portal).borderTopLeftRadius) || 0;
    var small = { transform: 'translate(' + px(tx) + ', ' + px(ty) + ') scale(' + s + ')',
      clipPath: 'inset(' + [top, WIDTH - left - r.w / s, HEIGHT - top - r.h / s, left].map(px).join(' ') +
        ' round ' + px(radius / s) + ')' };
    var full = { transform: 'none', clipPath: 'inset(0px 0px 0px 0px round 0px)' };
    var p = 1 / s;
    var near = { transform: 'translate(' + px(WIDTH / 2 - (r.x + r.w / 2) * p) + ', ' + px(HEIGHT / 2 - (r.y + r.h / 2) * p) +
      ') scale(' + p + ')', opacity: 0 };
    var far = { transform: 'none', opacity: 1 };
    var timing = { duration: ZOOM.duration, easing: ZOOM.easing, fill: 'both' };
    var fade = { duration: ZOOM.duration * ZOOM.fade, delay: entering ? 0 : ZOOM.duration * (1 - ZOOM.fade), fill: 'both' };
    (entering ? outer : inner).setAttribute(LEAVING, '');
    stage.setAttribute(MOVING, '');
    var main = inner.animate(entering ? [small, full] : [full, small], timing);
    motion.push(main, inner.animate(entering ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 1 }, { opacity: 0 }], fade),
      outer.animate(entering ? [far, near] : [near, far], timing));
    main.onfinish = settleMotion;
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

  // History stores the shown canvas and tour step; a new fragment pushes an entry, otherwise the entry is updated.
  function remember(fragment) {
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
    if (!stage) return false;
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

  function tourIssue(target, message, detail, correction = TOUR) {
    boot.report('infographic-tour', 'infographic', target, message, correction, detail);
  }

  // Steps run from the root. Within a step, enter and leave clauses move in order, and tile keys resolve in the canvas
  // the step ends on. A failed clause is dropped; a step whose clauses all fail only clears the glow.
  function readTour() {
    stage.querySelectorAll('[data-op-tour]').forEach(function (el) {
      if (el !== canvas) tourIssue(el, 'data-op-tour applies only to the root canvas.', 'data-op-tour',
        'Move the tour to the root section[data-op-canvas].');
    });
    var script = canvas.getAttribute('data-op-tour');
    if (script === null) return [];
    var steps = [];
    var at = order[0];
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
        if (at.tiles.has(key)) tiles.push.apply(tiles, at.tiles.get(key));
        else issue('canvas "' + at.canvas.id + '" has no tile "' + key + '".', key);
      });
      steps.push({ record: at, tiles: tiles });
    });
    if (!steps.length) tourIssue(canvas, 'The tour has no steps.', script);
    return steps;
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
    var control = OP._stage.button(ui.tools, 'Tour', function () {
      if (!endTour()) runTour(1, true);
    });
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
    var control = OP._stage.button(nav, 'Up one level', up, ICON_UP);
    control.className = 'op-infographic-up';
    var list = nav.appendChild(doc.createElement('ol'));
    doc.body.insertBefore(nav, ui.chrome);
    return { nav: nav, up: control, list: list };
  }

  function renderTrail() {
    var chain = [];
    for (var item = shown; item; item = item.parent) chain.unshift(item);
    trail.up.hidden = !shown.parent;
    trail.list.replaceChildren(...chain.map(function (record, index) {
      var entry = doc.createElement('li');
      var last = index === chain.length - 1;
      var crumb = entry.appendChild(doc.createElement(last ? 'span' : 'a'));
      crumb.textContent = titleOf(record.canvas);
      if (last) crumb.setAttribute('aria-current', 'location');
      else crumb.setAttribute('href', '#' + encodeURIComponent(record.canvas.id));
      return entry;
    }));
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
    var found = rootCanvas(page);
    if (!found) return;
    canvas = found;
    stage = page;
    var claimed = new Set();
    readCanvas(canvas, null, null, claimed);
    page.querySelectorAll(CANVAS).forEach(function (el) {
      if (!claimed.has(el)) markupIssue(el, 'A nested canvas needs its own portal tile.', NESTING);
    });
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
    ui = OP._stage.create({ stage: stage, feature: 'infographic', toolbar: 'infographic', id: 'op-infographic-toolbar',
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
    ui.toggle(false);
    order.forEach(markTiles);
    mountTour();
    ui.search();
    ui.theme();
    if (!boot.replaying) ui.fullscreen(fit);
    if (laser) ui.pointing(laser, { prefix: 'infographic', scope: ui.scope(function () { return true; }), fit: fit,
      active: function () { return true; }, subscribeMode: subscribeMode, subscribe: subscribe });
    if (OP._tooltips) OP.util.hint(trail.up, 'Up one level (Escape)');
    var resumed = savedTour(root.history.state?.offprintInfographic, shown);
    if (resumed) setTour(resumed);
    order.forEach(function (record) { if (record !== shown) closeWithin(record.canvas); });
    // Escape exits a running tour, else goes up one level.
    doc.addEventListener('keydown', function (event) {
      if (event.key !== 'Escape' || event.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
          event.defaultPrevented || (!touring && !shown.parent) || OP._stage.overlayOpen() ||
          event.target?.closest?.(TYPING)) return;
      event.preventDefault();
      if (!endTour()) up();
    }, true);
    doc.addEventListener('click', followLink);
    root.addEventListener('hashchange', sync);
    root.addEventListener('popstate', sync);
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
  }

  var api = OP._infographic = {
    prepare: prepare, mount: mount, go: go, up: up,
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
