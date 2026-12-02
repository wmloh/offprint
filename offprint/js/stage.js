// Shared chrome for fixed 1920×1080 stages (presentation decks and infographics): viewport fit scaling, the faint
// toolbar pill, fullscreen, search and theme buttons, and the Cursor and Laser tools.
(function (root) {
  'use strict';

  var OP = root.OffPrint;
  var boot = OP._boot;
  var doc = root.document;
  var html = doc.documentElement;
  var WIDTH = 1920;
  var HEIGHT = 1080;
  var WIDGET = 'a[href], button, summary, input, textarea, select, audio[controls], video[controls], ' +
    '[role="button"], [role="slider"], [role="tab"], [role="option"], [role="menuitem"], ' +
    '[role="checkbox"], [role="radio"], [role="switch"], [role="treeitem"], [role="gridcell"], ' +
    '[tabindex]:not([tabindex="-1"]), [data-op-slide-detail]';
  var PLAYBACK = '.op-anim, [data-op-chart-playback]';

  function nameButton(el, label, icon) {
    if (icon) {
      el.innerHTML = icon;
      el.setAttribute('aria-label', label);
    } else el.textContent = label;
  }

  function button(parent, label, action, icon) {
    var el = doc.createElement('button');
    el.type = 'button';
    nameButton(el, label, icon);
    el.addEventListener('click', function () { action(el); });
    return parent.appendChild(el);
  }

  function overlayOpen() {
    return OP._zoom?.isOpen() || OP._navigation?.drawer?.isOpen() ||
      !!doc.querySelector('dialog[open], [popover]:popover-open, .op-filter-menu, .op-tooltip.is-expanded');
  }

  // Pauses playback and media and closes an enlarged figure inside a container that leaves the stage.
  function pauseWithin(container) {
    OP._zoom?.closeWithin?.(container);
    var hosts = Array.from(container.querySelectorAll(PLAYBACK));
    if (container.matches(PLAYBACK)) hosts.unshift(container);
    hosts.forEach(function (host) { OP.sequence.get(host)?.pause?.(); });
    container.querySelectorAll('audio, video').forEach(function (media) { media.pause(); });
    if (container.matches('audio, video')) container.pause();
  }

  // A fixed toolbar uses the reading control styles; decks use the expanding dock.
  function create(options) {
    var stage = options.stage;
    var feature = options.feature;
    var fixed = options.fixed;
    var chrome = doc.createElement('div');
    chrome.className = fixed ? 'op-presentation-chrome op-infographic-chrome' : 'op-presentation-chrome';
    chrome.hidden = !!options.hidden;
    var bar = doc.createElement('div');
    bar.id = options.id;
    bar.setAttribute('role', 'group');
    bar.setAttribute('aria-label', options.label);
    var dock;
    var tools = bar;
    if (fixed) {
      bar.className = 'op-controls';
      chrome.appendChild(bar);
    } else {
      var rail = chrome.appendChild(doc.createElement('div'));
      rail.className = 'op-presentation-rail';
      dock = rail.appendChild(doc.createElement('div'));
      dock.className = 'op-presentation-dock';
      var reveal = dock.appendChild(doc.createElement('div'));
      reveal.className = 'op-presentation-reveal';
      bar.className = 'op-presentation-bar';
      tools = bar.appendChild(doc.createElement('div'));
      tools.className = 'op-presentation-actions';
      reveal.appendChild(bar);
    }
    doc.body.insertBefore(chrome, stage);
    var surface = null;

    function tool(label, action, icon) {
      var control = button(tools, label, action, icon);
      if (fixed) control.classList.add('op-controls-btn');
      return control;
    }

    var ui = {
      chrome: chrome, dock: dock, bar: bar, tools: tools, tool: tool, counter: null, scale: 1,
      width: WIDTH, height: HEIGHT,

      // Centres the canvas in the viewport, scaled to fit up to 1×, and keeps the laser surface over it.
      fit: function () {
        var width = html.clientWidth || root.innerWidth;
        var height = html.clientHeight || root.innerHeight;
        var scale = ui.scale = Math.min(width / WIDTH, height / HEIGHT, 1);
        var left = (width - WIDTH * scale) / 2 + 'px';
        var top = (height - HEIGHT * scale) / 2 + 'px';
        stage.style.setProperty('--op-slide-scale', scale);
        stage.style.setProperty('--op-slide-left', left);
        stage.style.setProperty('--op-slide-top', top);
        if (surface) Object.assign(surface.style, { left: left, top: top,
          width: WIDTH * scale + 'px', height: HEIGHT * scale + 'px' });
        return scale;
      },

      // Shortcut scope for stage keys: the stage, its chrome, or an unfocused page while `active()` holds.
      scope: function (active) {
        return function (event, target) {
          if (!active() || event.key === 'Tab' || overlayOpen()) return null;
          if (chrome.contains(target) || (fixed && target?.closest?.('.op-controls-bar'))) {
            if (event.key === 'Enter' || event.key === ' ') return null;
          } else if (target?.closest?.(WIDGET) ||
              (stage !== target && !stage.contains(target) && target !== doc.body && target !== html)) {
            return null;
          }
          return stage;
        };
      },

      // The pill's toggle pins or closes the bar; hover and keyboard focus widen it without pinning.
      toggle: function (count) {
        var name = options.toolbar + ' toolbar';
        dock.addEventListener('pointerenter', function (event) {
          if (event.pointerType !== 'touch' && !event.buttons) dock.setAttribute('data-op-toolbar-hover', '');
        });
        dock.addEventListener('pointerleave', function (event) {
          if (event.pointerType !== 'touch') dock.removeAttribute('data-op-toolbar-hover');
        });
        root.addEventListener('blur', function () { dock.removeAttribute('data-op-toolbar-hover'); });

        function expand(open) {
          var label = (open ? 'Hide ' : 'Show ') + name;
          control.setAttribute('aria-expanded', String(open));
          control.setAttribute('aria-label', label);
          if (OP._tooltips) OP.util.hint(control, label);
        }

        var control = button(dock, 'Show ' + name, function () {
          var open = control.getAttribute('aria-expanded') === 'true';
          if (open && bar.contains(doc.activeElement)) control.focus({ preventScroll: true });
          expand(!open);
        }, OP._icons.toolbar);
        control.className = 'op-presentation-toggle';
        control.setAttribute('aria-controls', bar.id);
        if (count) {
          var span = control.appendChild(doc.createElement('span'));
          span.className = 'op-presentation-count';
          span.setAttribute('aria-hidden', 'true');
          ui.counter = span.appendChild(doc.createElement('span'));
        }
        expand(false);
        return control;
      },

      search: function () {
        if (!boot.enabled('search')) return;
        var control = tool('Search', function (el) { OP._search.open(el); }, OP._search.icon);
        control.setAttribute('aria-haspopup', 'dialog');
        OP._shortcutHint(control, 'search.open', 'Search', !!OP._tooltips);
      },

      theme: function () {
        if (!boot.enabled('theme')) return;
        var control = tools.appendChild(doc.createElement('button'));
        OP._theme.mount(control);
        OP._theme.subscribe(function () {
          control.removeAttribute('title');
          if (OP._tooltips) OP.util.hint(control, control.getAttribute('aria-label'));
        }, { immediate: true });
      },

      fullscreen: function (onChange) {
        if (!doc.fullscreenEnabled || !html.requestFullscreen) return;
        var status = doc.createElement('span');
        status.setAttribute('role', 'status');
        var control = tool('Fullscreen', async function () {
          status.textContent = '';
          try {
            if (doc.fullscreenElement) await doc.exitFullscreen();
            else await html.requestFullscreen();
          } catch (error) {
            status.textContent = 'Fullscreen unavailable';
            boot.report(feature + '-fullscreen', feature, control, 'Could not change fullscreen: ' + error.message,
              'Check the browser’s fullscreen settings.');
          }
        }, OP._icons.fullscreen);
        bar.appendChild(status);
        function update() {
          var active = !!doc.fullscreenElement;
          var label = active ? 'Exit fullscreen' : 'Fullscreen';
          nameButton(control, label, active ? OP._icons.exitFullscreen : OP._icons.fullscreen);
          if (OP._tooltips) OP.util.hint(control, label);
        }
        doc.addEventListener('fullscreenchange', function () {
          update();
          onChange();
        });
        update();
      },

      // hooks: prefix (shortcut IDs), scope, active(), fit(), subscribeMode(fn), subscribe(fn, withSteps).
      pointing: function (laserAPI, hooks) {
        surface = doc.createElement('div');
        surface.className = 'op-presentation-laser';
        surface.setAttribute('aria-hidden', 'true');
        doc.body.insertBefore(surface, chrome);
        hooks.fit();
        var laser = laserAPI.create(surface);
        var selected = 'cursor';
        var zoomed = false;
        var buttons = {};
        function sync() {
          laser.setEnabled(hooks.active() && selected === 'laser' && !zoomed);
        }
        function choose(tool) {
          selected = tool;
          buttons.cursor.setAttribute('aria-pressed', String(tool === 'cursor'));
          buttons.laser.setAttribute('aria-pressed', String(tool === 'laser'));
          sync();
        }
        [['cursor', 'Cursor', '1'], ['laser', 'Laser', '3']].forEach(function ([tool, label, key]) {
          var action = function () { choose(tool); };
          var control = buttons[tool] = ui.tool(label, action, fixed ? OP._icons[tool] : undefined);
          var id = hooks.prefix + '.' + tool;
          OP.shortcuts.register({ id: id, key: key, scope: hooks.scope, label: label, exactShift: true, run: action });
          OP._shortcutHint(control, id, label, !!OP._tooltips);
        });
        choose('cursor');
        hooks.subscribeMode(function (on) {
          surface.hidden = !on;
          if (!on) choose('cursor');
        });
        hooks.subscribe(laser.clear, true);
        OP._zoom?.subscribe(function (current) {
          zoomed = !!current;
          sync();
        }, { immediate: true });
        doc.addEventListener('fullscreenchange', laser.clear);
        root.addEventListener('resize', laser.clear);
        root.addEventListener('blur', laser.clear);
        return laser;
      }
    };
    return ui;
  }

  OP._stage = { create: create, button: button, nameButton: nameButton, overlayOpen: overlayOpen, pauseWithin: pauseWithin,
    WIDGET: WIDGET, WIDTH: WIDTH, HEIGHT: HEIGHT };
})(window);
