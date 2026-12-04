// Figure zoom: clicking a page image or figure opens it in a frosted full-screen view. Escape, the backdrop,
// or the close button return it to the page. The element itself moves, so animations and sliders keep working.
(function (root) {
  'use strict';

  var OffPrint = root.OffPrint;
  if (!OffPrint) {
    if (typeof console !== 'undefined') console.warn('[offprint] zoom.js needs core.js loaded before it.');
    return;
  }

  var TRIGGERS = '.op-page img, .op-page figure, [data-op-zoom]';
  var DIAGRAMS = 'figure.op-timeline, figure.op-gantt, figure.op-sequence, figure.op-tree-diagram';
  // Focusable regions without a control role, such as chart plots, still open the zoom view.
  var SKIP = 'a, button, input, select, textarea, label, summary, [contenteditable], [role="button"], [role="link"], ' +
    '[role="tab"], [role="slider"], [role="checkbox"], [role="switch"], [role="option"], [role="menuitem"], ' +
    '[tabindex][aria-describedby], [data-op-term], [data-op-tip], .op-anim-controls, .op-anim-caption';
  var CLOSE_ICON = '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false" fill="none" ' +
    'stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M4 4l8 8M12 4l-8 8"/></svg>';
  var CLOSE_MS = 260;

  var open = null;
  var deactivate;
  var component = OffPrint._component;
  var boot = OffPrint._boot;
  var changes = component.signal('zoom', null, snapshot);
  var closing = component.signal('zoom', null, snapshot, { action: 'closing' });

  function snapshot() {
    return open ? Object.freeze({ target: open.target, overlay: open.overlay, stage: open.stage }) : null;
  }

  // The element that zooms for a trigger: its enclosing figure, else the trigger itself.
  function zoomTarget(el) {
    if (el.closest('.op-sidebar, .op-controls, a') || component.closestFlag(el, 'no-zoom', 'zoom')) return null;
    var figure = el.closest('.op-page figure');
    return figure || el;
  }

  function describe(target) {
    var cap = target.querySelector && target.querySelector('figcaption');
    var img = target.tagName === 'IMG' ? target : null;
    var svg = target.querySelector && target.querySelector('svg[aria-label]');
    var text = (img && img.alt) || (svg && svg.getAttribute('aria-label')) || (cap && cap.textContent.trim()) || '';
    return text ? 'Enlarged: ' + text : 'Enlarged figure';
  }

  function beginClose(origin, dispose) {
    if (!open) return;
    if (open.finish) {
      if (dispose) open.finish(false);
      return;
    }
    var state = open;
    var previous = snapshot();
    state.removeShortcut();
    root.cancelAnimationFrame(state.frame);
    state.overlay.classList.remove('is-open');
    document.documentElement.classList.remove('op-zoom-open');
    state.finish = function (restoreFocus) {
      if (open !== state) return;
      open = null;
      state.listeners.abort();
      clearTimeout(state.timer);
      if (state.placeholder.parentNode) state.placeholder.parentNode.replaceChild(state.target, state.placeholder);
      state.target.classList.remove('op-zoomed');
      state.overlay.remove();
      if (restoreFocus && state.opener?.isConnected) state.opener.focus?.({ preventScroll: true });
      changes.emit(null, previous, origin);
    };
    if (!boot) emit('op:zoomclose', state);
    closing.emit(null, previous, origin);
    if (dispose) state.finish(false);
    else {
      var finish = function () { component.transaction(function () { state.finish(true); }); };
      state.overlay.addEventListener('transitionend', function (event) {
        if (event.target === state.overlay) finish();
      }, { signal: state.listeners.signal });
      state.timer = setTimeout(finish, CLOSE_MS + 80);
    }
  }

  function close(origin) {
    return component.transaction(function () {
      beginClose(origin);
      return true;
    });
  }

  function emit(type, state) {
    var event;
    var detail = { target: state.target, overlay: state.overlay, stage: state.stage };
    if (typeof root.CustomEvent === 'function') event = new root.CustomEvent(type, { detail: detail });
    else {
      event = document.createEvent('CustomEvent');
      event.initCustomEvent(type, false, false, detail);
    }
    document.dispatchEvent(event);
  }

  function show(target, opener, origin) {
    var rect = target.getBoundingClientRect();
    var scale = OffPrint._presentation?.scaleFor(target) || 1;
    var styles = root.getComputedStyle(target);
    var placeholder = document.createElement('div');
    placeholder.className = 'op-zoom-placeholder';
    placeholder.style.height = rect.height / scale + 'px';
    placeholder.style.width = target.tagName === 'IMG' ? rect.width / scale + 'px' : '';
    placeholder.style.margin = styles.margin;
    placeholder.style.display = styles.display === 'inline' ? 'inline-block' : styles.display;

    var overlay = document.createElement('div');
    overlay.className = 'op-zoom';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', describe(target));
    var stage = document.createElement('div');
    stage.className = 'op-zoom-stage';
    var closeButton = document.createElement('button');
    closeButton.type = 'button';
    closeButton.className = 'op-zoom-close';
    closeButton.setAttribute('aria-label', 'Close');
    closeButton.innerHTML = CLOSE_ICON;

    // The view sits outside the figure's block, so it carries a theme pinned on the figure or its block.
    OffPrint._pinTheme(overlay, target);
    target.parentNode.replaceChild(placeholder, target);
    target.classList.add('op-zoomed');
    stage.appendChild(target);
    overlay.appendChild(stage);
    overlay.appendChild(closeButton);
    document.body.appendChild(overlay);
    document.documentElement.classList.add('op-zoom-open');

    var removeShortcut = OffPrint.shortcuts.register({
      id: 'zoom.close', key: 'Escape', label: 'Close enlarged figure', scope: overlay, editable: true,
      active: function () { return true; },
      run: function () { close('user'); }
    });
    OffPrint._shortcutHint(closeButton, 'zoom.close', 'Close');
    var state = open = { target: target, placeholder: placeholder, overlay: overlay, stage: stage, opener: opener,
      removeShortcut: removeShortcut, listeners: new AbortController() };
    var options = { signal: state.listeners.signal };
    overlay.addEventListener('keydown', function (event) {
      if (event.key !== 'Tab' || event.defaultPrevented) return;
      var items = OffPrint._all('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])', overlay)
        .filter(function (el) { return !el.disabled && el.getClientRects().length; });
      if (!items.length) return;
      var first = items[0];
      var last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    }, options);
    overlay.addEventListener('click', function (event) {
      if (event.target === overlay || event.target === stage) close('user');
    }, options);
    closeButton.addEventListener('click', function () { close('user'); }, options);
    // Two frames let the start state paint before the open transition.
    state.frame = root.requestAnimationFrame(function () {
      state.frame = root.requestAnimationFrame(function () {
        if (open && open.overlay === overlay && !open.finish) overlay.classList.add('is-open');
      });
    });
    closeButton.focus({ preventScroll: true });
    if (!boot) emit('op:zoomopen', open);
    changes.emit(snapshot(), null, origin);
  }

  function requestOpen(el, opener, origin) {
    return component.transaction(function () {
      var target = zoomTarget(el);
      if (!target || !target.parentNode || OffPrint._presentation?.isHidden(target)) return false;
      if (open && open.target.contains(target)) {
        if (!open.finish) return true;
        target = open.target;
      }
      if (open) {
        beginClose(origin);
        open.finish(true);
      }
      if (!target.parentNode) return false;
      show(target, opener, origin);
      return true;
    });
  }

  // The zoom trigger around a clicked node, unless the click landed on a control or link inside it.
  function triggerFor(node) {
    if (!node || typeof node.closest !== 'function' || node.closest('.op-zoom')) return null;
    if (component.closestFlag(node, 'no-zoom', 'zoom')) return null;
    var diagram = node.closest(DIAGRAMS);
    if (diagram && !isTrigger(diagram)) return null;
    var trigger = node.closest(TRIGGERS);
    while (trigger && !isTrigger(trigger)) trigger = trigger.parentElement && trigger.parentElement.closest(TRIGGERS);
    if (!trigger) return null;
    for (var el = node; el && el !== trigger; el = el.parentElement) if (el.matches(SKIP)) return null;
    return trigger;
  }

  function isTrigger(el) {
    var diagram = el.closest(DIAGRAMS);
    if (diagram) return el === diagram && component.flag(el, 'zoom', 'zoom');
    return el.matches('.op-page img, .op-page figure') ||
      (boot ? component.flag(el, 'zoom', 'zoom') : el.hasAttribute('data-op-zoom'));
  }

  OffPrint.register('zoom', function () {
    OffPrint._all(TRIGGERS).forEach(function (el) {
      if (!isTrigger(el)) return;
      var target = zoomTarget(el);
      if (!target) return;
      if (target.classList.contains('op-zoomable')) return;
      target.classList.add('op-zoomable');
      if (!target.hasAttribute('tabindex')) target.tabIndex = 0;
    });
    function click(event) {
      if (event.defaultPrevented || event.button !== 0) return;
      var trigger = triggerFor(event.target);
      var target = trigger && zoomTarget(trigger);
      if (!target) return;
      requestOpen(target, target, 'user');
    }
    document.addEventListener('click', click);
    var removeShortcut = OffPrint.shortcuts.register({
      id: 'zoom.open', key: ['Enter', 'Space'], label: 'Enlarge focused figure', scope: document.body,
      when: function (event, el) {
        return el && el.classList && el.classList.contains('op-zoomable') && !el.closest('.op-zoom');
      },
      run: function (event, el) { requestOpen(el, el, 'user'); }
    });
    deactivate = function () {
      document.removeEventListener('click', click);
      removeShortcut();
    };
  });

  OffPrint._zoom = {
    open: function (target) {
      var el = component.target(target, 'zoom', true);
      return !!el && requestOpen(el, document.activeElement, 'api');
    },
    close: function () { return close('api'); },
    closeWithin: function (container) {
      if (open && container.contains(open.placeholder)) {
        component.transaction(function () { beginClose('presentation', true); });
      }
    },
    dispose: function () {
      deactivate?.();
      deactivate = null;
      component.transaction(function () { beginClose('dispose', true); });
    },
    isOpen: function () { return !!open; },
    snapshotPlacement: function () { return open && { target: open.target, placeholder: open.placeholder }; },
    snapshot: snapshot,
    subscribe: changes.subscribe,
    current: snapshot
  };
})(typeof window !== 'undefined' ? window : globalThis);
