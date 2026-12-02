// Infographic pages: one root section[data-op-canvas] opened directly as a fitted 1920×1080 poster, with the shared
// toolbar pill for fullscreen, Cursor and Laser, the navigation drawer, search, and theme.
(function (root) {
  'use strict';

  var OP = root.OffPrint;
  var boot = OP._boot;
  var doc = root.document;
  var html = doc.documentElement;
  var CANVAS = 'data-op-canvas';
  var TOP_LAYER = ':popover-open, dialog:modal';
  var MARKUP = 'Use one main.op-page directly inside body whose content is one section[data-op-canvas] with a unique ID.';
  var listeners = new Map();
  var ui;
  var stage;
  var canvas;

  function markupIssue(target, message) {
    boot.report('infographic-markup', 'infographic', target, message, MARKUP, message);
  }

  // Broken markup is reported to the console and leaves the page in its authored reading layout.
  function rootCanvas(page) {
    if (!page || page.tagName !== 'MAIN' || page.parentElement !== doc.body || doc.querySelectorAll('.op-page').length !== 1) {
      markupIssue(page, 'An infographic needs one main.op-page directly inside body.');
      return null;
    }
    var valid = true;
    var canvases = [];
    Array.from(page.childNodes).forEach(function (child) {
      if (child.nodeType === 1 && child.hasAttribute(CANVAS)) canvases.push(child);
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
    var uses = Array.from(doc.querySelectorAll('[id]')).filter(function (el) { return el.id === top.id; }).length;
    var problem = top.tagName !== 'SECTION' ? 'The root canvas must be a section element.' :
      !top.id || /[\t\n\f\r ]/.test(top.id) || uses !== 1 ? 'The root canvas needs a unique, nonempty ID without whitespace.' :
      top.hasAttribute('hidden') || top.hasAttribute('inert') ? 'The root canvas must be available in the authored page.' : null;
    if (problem) markupIssue(top, problem);
    var slide = page.querySelector('[data-op-slide]');
    if (slide) markupIssue(slide, 'Slides belong to presentation pages; arrange an infographic canvas with a grid.');
    return valid && !problem ? top : null;
  }

  function fit() {
    ui.fit();
  }

  function scaleFor(el) {
    return stage?.contains(el) && !el.closest(TOP_LAYER) ? ui.scale : 1;
  }

  function viewport(el) {
    if (!stage?.contains(el)) return null;
    var bounds = canvas.getBoundingClientRect();
    return { top: bounds.top, height: bounds.height, scrolled: 0, remaining: 0 };
  }

  function subscribe(fn, withSteps) {
    listeners.set(fn, withSteps);
    fn(canvas);
    return function () { listeners.delete(fn); };
  }

  // The canvas is always on stage.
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
    OP._searchHeadingIds(doc, stage);
    stage.classList.add('op-infographic-stage');
    html.classList.add('op-presentation', 'op-infographic');
    if (!canvas.hasAttribute('aria-label') && !canvas.hasAttribute('aria-labelledby')) {
      canvas.setAttribute('aria-label', OP._slideHeading(canvas)?.textContent.trim().replace(/\s+/g, ' ') || canvas.id);
    }
    ui = OP._stage.create({ stage: stage, feature: 'infographic', toolbar: 'infographic', id: 'op-infographic-toolbar',
      label: 'Infographic controls' });
    fit();
    root.addEventListener('resize', fit);
  }

  function mount(laser) {
    if (!stage) return;
    ui.toggle(false);
    ui.search();
    ui.theme();
    if (!boot.replaying) ui.fullscreen(fit);
    if (laser) ui.pointing(laser, { prefix: 'infographic', scope: ui.scope(function () { return true; }), fit: fit,
      active: function () { return true; }, subscribeMode: subscribeMode, subscribe: subscribe });
  }

  var api = OP._infographic = {
    prepare: prepare, mount: mount,
    get stage() { return stage; },
    get chrome() { return ui?.chrome; },
    get tools() { return ui?.tools; },
    get canvas() { return canvas; },
    get presenting() { return !!stage; },
    // Infographics have no slides, so outlines, search sections, and section lines follow headings as on reading pages.
    get slides() { return []; },
    go: function () { return false; },
    isHidden: function () { return false; },
    anchorVisible: function () { return true; },
    scrollRegion: function () { return null; },
    scaleFor: scaleFor, viewport: viewport, subscribe: subscribe, subscribeMode: subscribeMode
  };
  // Modules that adapt to a scaled canvas (tooltips, popovers, figure zoom, reveals, charts, and the navigation drawer)
  // read the active stage surface from OffPrint._presentation.
  OP._presentation = api;
})(window);
