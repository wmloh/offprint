// Figure zoom: clicking a page image or figure opens it in a frosted full-screen view. Escape, the backdrop,
// or the close button return it to the page. The element itself moves, so animations and sliders keep working.
// A Save PNG menu in the view draws the figure through OffPrint.figure.toPNG from figure-png.js.
(function (root) {
  'use strict';

  var OffPrint = root.OffPrint;
  if (!OffPrint) {
    if (typeof console !== 'undefined') console.warn('[offprint] zoom.js needs core.js loaded before it.');
    return;
  }

  var TRIGGERS = '.op-page img, .op-page figure, [data-op-zoom]';
  var DIAGRAMS = 'figure.op-timeline, figure.op-gantt, figure.op-sequence, figure.op-tree-diagram';
  // A page figure zooms by default only when it shows a graphic: a chart, diagram, picture, or authored SVG.
  // Figures of tables, data views, code, controls, or card panels zoom only with data-op-zoom.
  var GRAPHICS = 'img, canvas, video, [data-op-chart], [data-op-facets], .op-chart, .op-pipeline, .op-timeline, .op-gantt, ' +
    '.op-sequence, .op-tree-diagram';
  var CONTROL = 'a, button, label, summary, [role="button"], .op-anim-controls, .op-tree, .op-data, [data-op-data-view]';
  // Focusable regions without a control role, such as chart plots, still open the zoom view.
  var SKIP = 'a, button, input, select, textarea, label, summary, [contenteditable], [role="button"], [role="link"], ' +
    '[role="tab"], [role="slider"], [role="checkbox"], [role="switch"], [role="option"], [role="menuitem"], ' +
    '[role="treeitem"], [aria-expanded], [tabindex][aria-describedby], [data-op-term], [data-op-tip], .op-anim-controls, ' +
    '.op-anim-caption, .op-tree, .op-data, [data-op-data-view]';
  var CLOSE_ICON = '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false" fill="none" ' +
    'stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M4 4l8 8M12 4l-8 8"/></svg>';
  var CLOSE_MS = 260;
  var SAVE_ICON = '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false" fill="none" ' +
    'stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">' +
    '<path d="M8 2v8m-3-3 3 3 3-3M2.5 10v3.5h11V10"/></svg>';
  var SCALES = [2, 3, 4];
  var THEMES = [['current', 'As shown'], ['light', 'Light'], ['dark', 'Dark']];
  // PNG choices and a chosen site folder last for the page.
  var choice = { scale: 2, theme: 'current' };
  var imageFolder = null;
  var menus = 0;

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
    var cap = OffPrint._ownCaption(target) || target.querySelector('figcaption');
    var img = target.tagName === 'IMG' ? target : null;
    var svg = target.querySelector && target.querySelector('svg[aria-label]');
    var text = (img && img.alt) || (svg && svg.getAttribute('aria-label')) || (cap && cap.textContent.trim()) || '';
    return text ? 'Enlarged: ' + text : 'Enlarged figure';
  }

  function make(tag, className, text) {
    var el = document.createElement(tag);
    if (className) el.className = className;
    if (text) el.textContent = text;
    return el;
  }

  function saveFile(blob, name) {
    if (boot?.saveFile) return boot.saveFile(blob, name);
    var url = URL.createObjectURL(blob);
    var link = make('a');
    link.href = url;
    link.download = name;
    link.hidden = true;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 30000);
  }

  // Resolves page image URLs to files in a chosen site folder, through the export dialog's folder mapping.
  async function folderImages(files) {
    if (!OffPrint._exportPackage) await boot?.loadExport?.('js/export-package.js');
    if (!OffPrint._exportPackage?.folder) throw Error('The export tools could not load.');
    var site = OffPrint._exportPackage.folder(files, new URL(OffPrint._page || root.location.href));
    return function (url) {
      try { return site.file(new URL(url)) || null; } catch (error) { return null; }
    };
  }

  // The Save PNG button and its menu of scales and themes. Unreadable local images ask for the site folder.
  function saveControls(state) {
    if (!OffPrint.figure?.toPNG) return null;
    var id = 'op-zoom-save-' + (++menus);
    var button = make('button', 'op-zoom-save');
    button.type = 'button';
    button.setAttribute('aria-label', 'Save PNG');
    button.setAttribute('aria-expanded', 'false');
    button.setAttribute('aria-controls', id);
    button.innerHTML = SAVE_ICON;
    OffPrint.util.hint(button, 'Save PNG');
    var menu = make('div', 'op-zoom-save-menu');
    menu.id = id;
    menu.hidden = true;
    menu.setAttribute('role', 'group');
    menu.setAttribute('aria-label', 'Save PNG');

    function group(legend, name, items, key) {
      var set = make('fieldset', 'op-zoom-save-group');
      set.appendChild(make('legend', null, legend));
      items.forEach(function (item) {
        var label = make('label');
        var input = make('input');
        input.type = 'radio';
        input.name = id + '-' + name;
        input.value = String(item[0]);
        input.checked = item[0] === choice[key];
        input.addEventListener('change', function () { if (input.checked) choice[key] = item[0]; });
        label.appendChild(input);
        label.appendChild(make('span', null, item[1]));
        set.appendChild(label);
      });
      return set;
    }

    var folder = make('div', 'op-zoom-save-folder');
    folder.hidden = true;
    var picker = make('input');
    picker.type = 'file';
    picker.setAttribute('webkitdirectory', '');
    picker.hidden = true;
    var choose = make('button', 'op-button', 'Choose site folder');
    choose.type = 'button';
    folder.appendChild(choose);
    folder.appendChild(picker);
    var status = make('p', 'op-zoom-save-status');
    status.setAttribute('aria-live', 'polite');
    status.hidden = true;
    var go = make('button', 'op-button', 'Save PNG');
    go.type = 'button';
    menu.appendChild(group('Scale', 'scale', SCALES.map(function (n) { return [n, n + '×']; }), 'scale'));
    menu.appendChild(group('Theme', 'theme', THEMES, 'theme'));
    menu.appendChild(folder);
    menu.appendChild(status);
    menu.appendChild(go);
    var busy = false;

    function setOpen(on, focus) {
      menu.hidden = !on;
      button.setAttribute('aria-expanded', String(on));
      if (on) (menu.querySelector('input:checked') || go).focus({ preventScroll: true });
      else if (focus) button.focus({ preventScroll: true });
    }

    function say(text) {
      status.hidden = !text;
      status.textContent = text;
    }

    async function run() {
      if (busy) return;
      busy = true;
      go.setAttribute('aria-busy', 'true');
      say('Drawing the figure…');
      try {
        var scale = choice.scale;
        var blob = await OffPrint.figure.toPNG(state.target, { scale: scale, theme: choice.theme,
          images: imageFolder || undefined });
        if (state.listeners.signal.aborted) return;
        var name = OffPrint._figurePNG.filename(state.target, scale);
        await saveFile(blob, name);
        say('Saved ' + name + '.');
      } catch (error) {
        if (state.listeners.signal.aborted) return;
        if (error.code === 'images' && !imageFolder && !boot?.saveFile) {
          folder.hidden = false;
          say(error.message + ' Choose the site folder to include local images.');
          choose.focus({ preventScroll: true });
        } else if (error.code === 'blocked') say('This browser blocked the PNG. Try Chrome, Edge, or Firefox.');
        else say(error.message || 'The PNG could not be saved.');
      } finally {
        busy = false;
        go.removeAttribute('aria-busy');
      }
    }

    var options = { signal: state.listeners.signal };
    button.addEventListener('click', function () { setOpen(menu.hidden); }, options);
    go.addEventListener('click', run, options);
    choose.addEventListener('click', function () { picker.click(); }, options);
    picker.addEventListener('change', async function () {
      var files = Array.from(picker.files || []);
      picker.value = '';
      if (!files.length) return;
      try {
        imageFolder = await folderImages(files);
        folder.hidden = true;
      } catch (error) {
        say(error.message);
        return;
      }
      run();
    }, options);
    return { button: button, menu: menu, isOpen: function () { return !menu.hidden; },
      close: function (focus) { setOpen(false, focus); } };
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
    placeholder.style.gridArea = styles.gridArea;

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
    var listeners = new AbortController();
    var save = saveControls({ target: target, listeners: listeners });
    if (save) {
      overlay.appendChild(save.button);
      overlay.appendChild(save.menu);
    }
    overlay.appendChild(closeButton);
    document.body.appendChild(overlay);
    document.documentElement.classList.add('op-zoom-open');

    var removeShortcut = OffPrint.shortcuts.register({
      id: 'zoom.close', key: 'Escape', label: 'Close enlarged figure', scope: overlay, editable: true,
      active: function () { return true; },
      run: function () {
        if (save?.isOpen()) save.close(true);
        else close('user');
      }
    });
    OffPrint._shortcutHint(closeButton, 'zoom.close', 'Close');
    var state = open = { target: target, placeholder: placeholder, overlay: overlay, stage: stage, opener: opener,
      removeShortcut: removeShortcut, listeners: listeners, save: save };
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
      if (save?.isOpen() && !save.menu.contains(event.target) && !save.button.contains(event.target)) {
        save.close(false);
        return;
      }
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

  function graphic(figure) {
    if (figure.querySelector('.op-card-panel')) return false;
    if (figure.matches(GRAPHICS) || figure.querySelector(GRAPHICS)) return true;
    return Array.prototype.some.call(figure.querySelectorAll('svg'), function (svg) {
      return !svg.parentElement?.closest('svg') && !svg.closest(CONTROL);
    });
  }

  function isTrigger(el) {
    var diagram = el.closest(DIAGRAMS);
    if (diagram) return el === diagram && (boot ? component.flag(el, 'zoom', 'zoom', true) : el.getAttribute('data-op-zoom') !== 'false');
    if (el.getAttribute('data-op-zoom') === 'false') return false;
    if (boot ? component.flag(el, 'zoom', 'zoom') : el.hasAttribute('data-op-zoom')) return true;
    if (el.matches('.op-page img')) return true;
    return el.matches('.op-page figure') && graphic(el);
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
