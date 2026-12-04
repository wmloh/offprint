(function (root) {
  'use strict';

  function assemble(markup, assets) {
    var sheets = new Map();

    function assetURL(reference) {
      var [id, suffix] = reference;
      var asset = assets[id];
      if (typeof asset === 'string') return asset + suffix;
      if (!sheets.has(id)) {
        var bytes = new TextEncoder().encode(expand(asset, true));
        var chunks = [];
        for (var offset = 0; offset < bytes.length; offset += 8192) {
          chunks.push(String.fromCharCode.apply(null, bytes.subarray(offset, offset + 8192)));
        }
        sheets.set(id, 'data:text/css;charset=utf-8;base64,' + btoa(chunks.join('')));
      }
      return sheets.get(id) + suffix;
    }

    function expand(parts, css) {
      return parts.map(function (part) {
        if (typeof part === 'string') return part;
        var url = assetURL(part);
        if (!css) return url;
        return '"' + url.replace(/["\\\n\r\f]/g, function (character) {
          return '\\' + character.codePointAt(0).toString(16) + ' ';
        }) + '"';
      }).join('');
    }

    return markup.map(function (part) {
      if (typeof part === 'string') return part;
      var [css, value] = part;
      return expand(value, css).replace(/&/g, '&amp;').replace(/"/g, '&quot;')
        .replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\r/g, '&#13;');
    }).join('');
  }

  function figureSteps(doc, saved, onChange) {
    var tracks = new Map();
    for (var node of doc.querySelectorAll('[data-op-reader-step-svg]')) {
      var [id, changes] = JSON.parse(node.getAttribute('data-op-reader-step-svg'));
      if (!tracks.has(id)) tracks.set(id, []);
      tracks.get(id).push([node, changes]);
    }
    var details = new Map();
    for (var node of doc.querySelectorAll('[data-op-reader-step-detail]')) {
      var [id, slot] = node.getAttribute('data-op-reader-step-detail').split(':').map(Number);
      if (!details.has(id)) details.set(id, new Map());
      details.get(id).set(slot, node);
    }
    var reveals = new Map();

    function mount(host) {
      var [id, initial, steps] = JSON.parse(host.getAttribute('data-op-reader-steps'));
      var drawing = tracks.get(id) || [];
      var notes = details.get(id) || new Map();
      if (!steps.length) return;
      var previous = doc.createElement('button');
      previous.type = 'button';
      previous.textContent = 'Previous';
      var next = doc.createElement('button');
      next.type = 'button';
      next.textContent = 'Next';
      var select = doc.createElement('select');
      select.setAttribute('aria-label', 'Figure step');
      steps.forEach(function ([key, label]) {
        var option = doc.createElement('option');
        option.value = key;
        option.textContent = label;
        select.append(option);
      });
      var caption = doc.createElement('p');
      caption.className = 'op-anim-caption';
      caption.setAttribute('aria-live', 'polite');
      var index;

      function choose(at) {
        if (at < 0 || at >= steps.length || at === index) return;
        onChange?.();
        index = at;
        var [key, , slots, text] = steps[at];
        saved.set(id, at);
        select.value = key;
        previous.setAttribute('aria-disabled', String(at === 0));
        next.setAttribute('aria-disabled', String(at === steps.length - 1));
        caption.textContent = text;
        caption.hidden = !text;
        var selected = new Set(slots);
        notes.forEach(function (node, slot) { node.hidden = !selected.has(slot); });
        drawing.forEach(function ([node, changes]) {
          var state = new Map();
          for (var [step, prop, value] of changes) {
            if (step <= at) state.set(prop, value);
          }
          state.forEach(function (value, prop) {
            if (prop.startsWith('.')) node.style.setProperty(prop.slice(1), value);
            else node.setAttribute(prop, value);
          });
        });
      }

      notes.forEach(function (node, slot) {
        reveals.set(node, function () {
          if (node.hidden) choose(steps.findIndex(function (step) { return step[2].includes(slot); }));
        });
      });
      var group = doc.createElement('div');
      group.className = 'op-reader-step-controls';
      group.setAttribute('role', 'group');
      group.setAttribute('aria-label', 'Figure steps');
      group.append(previous, select, next);
      previous.addEventListener('click', function () { choose(index - 1); });
      next.addEventListener('click', function () { choose(index + 1); });
      select.addEventListener('change', function () { choose(select.selectedIndex); });
      host.replaceChildren(group, caption);
      choose(saved.get(id) ?? initial);
    }

    doc.querySelectorAll('[data-op-reader-steps]').forEach(mount);
    return function reveal(target) {
      var ancestors = [];
      for (var node = target; node; node = node.parentElement) {
        if (reveals.has(node)) ancestors.push(node);
      }
      ancestors.reverse().forEach(function (node) { reveals.get(node)(); });
    };
  }

  function headings(doc) {
    var main = doc.querySelector('.op-page') || doc.querySelector('main') || doc.body;
    return Array.from(main.querySelectorAll('h1,h2,h3')).filter(function (heading) {
      return !heading.closest('[data-op-no-outline=""],[data-op-no-outline="true"],[data-op-snapshot-tips]');
    });
  }

  // Source text for an object of self-contained functions and JSON values, such as core.js OffPrint._reading.
  function readingSource(reading) {
    return '{' + Object.keys(reading).map(function (key) {
      var value = reading[key];
      return JSON.stringify(key) + ':' + (typeof value === 'function' ? String(value) : JSON.stringify(value));
    }).join(',') + '}';
  }

  // reading is core.js OffPrint._reading, shared with the live controls.js and nav.js.
  function controls(host, headings, tips, navigate, icons, reading, shortcutInput) {
    var html = document.documentElement;
    var pill = document.querySelector('#export-pill');
    var pager = document.querySelector('#export-pager');
    var sidebar = document.querySelector('#export-sidebar');
    var toc = document.querySelector('#export-contents');
    var close = document.querySelector('#export-close');
    var separator = document.querySelector('#export-resize');
    var edge = document.querySelector('#export-edge');
    var shade = document.querySelector('#export-shade');
    var compact = matchMedia('(max-width: 860px), (any-hover: none)');
    var mode = 'shown';
    var infographicMode = 'auto';
    var navOpen = false;
    var drawer = false;
    var peek = false;
    var width = 260;
    var focused = false;
    var theme;
    var view;
    var remote;
    var navigationKeys;
    var shortcutEvent = shortcutInput?.().event;
    var drawLines;
    var sections = [];
    var blocks = [];
    var outline;
    var outlineCaret;
    var activePageLink;
    var updateID = 0;
    var currentSection;
    var jumpOrigin;
    var lastJump = null;
    var zoomed = false;
    var zoomWatch;
    var railActive = null;
    var railSeen = false;
    var railRight;
    var railSpace;
    var lastRemote;
    var content;
    var deck = false;
    var infographic = false;
    var deckFullscreen = false;

    function updateFullscreen() {
      var active = !!document.fullscreenElement;
      var available = active ? !!document.exitFullscreen : !!(document.fullscreenEnabled && html.requestFullscreen);
      fullscreen.innerHTML = active ? icons.exitFullscreen : icons.fullscreen;
      fullscreen.setAttribute('aria-disabled', String(!available));
      fullscreenName(active ? 'Exit fullscreen' : 'Fullscreen',
        available ? '' : 'Fullscreen is unavailable in this browser.');
    }

    async function toggleFullscreen() {
      if (fullscreen.getAttribute('aria-disabled') === 'true') return;
      hideTip?.();
      fullscreenStatus.hidden = true;
      var frame = host.querySelector('iframe');
      try {
        if (document.fullscreenElement) await document.exitFullscreen();
        else {
          deckFullscreen = true;
          await html.requestFullscreen();
        }
        if (deck && frame === host.querySelector('iframe')) frame?.focus();
      } catch (error) {
        deckFullscreen = document.fullscreenElement === html && deckFullscreen;
        if (deck && frame === host.querySelector('iframe')) {
          fullscreenStatus.textContent = 'Fullscreen unavailable';
          fullscreenStatus.hidden = false;
        }
      }
    }

    function setDeck(on, poster) {
      poster = on && !!poster;
      fullscreen.hidden = !on;
      fullscreenStatus.hidden = true;
      if (deck === on && infographic === poster) return;
      deck = on;
      if (infographic !== poster) peek = false;
      infographic = poster;
      if (on) updateFullscreen();
      drawer = false;
      html.toggleAttribute('data-export-deck', on);
      html.toggleAttribute('data-export-infographic', poster);
      progress.hidden = on;
      rail.hidden = on || !railList.children.length;
      focusButton.hidden = on || !sections.length;
      if (view) view.document.documentElement.classList.toggle('op-focus-mode', !on && focused);
      else remote?.send({ type: 'focus', value: !on && focused });
      if (!on && deckFullscreen && document.fullscreenElement) document.exitFullscreen().catch(function () {});
      layout();
    }

    function make(tag, text) {
      var node = document.createElement(tag);
      if (text) node.textContent = text;
      return node;
    }

    // The numbered subsection rail shown in the left margin while the navigation panel is closed, as in nav.js.
    html.classList.add('op-has-controls');
    html.setAttribute('data-nav-init', '');
    var rail = make('nav');
    rail.className = 'op-section-rail';
    rail.hidden = true;
    rail.setAttribute('aria-label', 'Subsections on this page');
    var railList = make('ol');
    railList.className = 'op-section-list';
    rail.append(railList);
    document.body.append(rail);

    function railItem(hash, label) {
      var item = make('li');
      var link = make('a');
      var number = railList.children.length + 1;
      link.className = 'op-section-link';
      link.href = hash;
      link.setAttribute('data-export-destination', '');
      link.setAttribute('aria-label', number + '. ' + label);
      var ring = make('span');
      ring.className = 'op-section-ring';
      ring.setAttribute('aria-hidden', 'true');
      ring.innerHTML = '<svg viewBox="0 0 32 32" width="32" height="32" focusable="false">' +
        '<circle class="op-section-track" cx="16" cy="16" r="13.5"/>' +
        '<circle class="op-section-progress" cx="16" cy="16" r="13.5" pathLength="100" ' +
        'stroke-dasharray="100" stroke-dashoffset="100" transform="rotate(-90 16 16)"/></svg>';
      var digits = make('span', String(number));
      digits.className = 'op-section-number';
      ring.append(digits);
      var name = make('span', label);
      name.className = 'op-section-name';
      link.append(ring, name);
      item.append(link);
      railList.append(item);
      return { item: item, link: link, arc: ring.querySelector('.op-section-progress'), pct: 0 };
    }

    // tops holds each rail heading's viewport top, or null while it is not rendered.
    function updateRail(tops, height, remaining, end, bottom) {
      var entries = sections.filter(function (section) { return section.rail; });
      var shown = [];
      var shownTops = [];
      entries.forEach(function (section, index) {
        section.rail.item.hidden = tops[index] === null;
        if (tops[index] !== null) { shown.push(section.rail); shownTops.push(tops[index]); }
      });
      // Near the end, follow the visible text below the usual reading line.
      var line = remaining === null ? height * .3 : Math.max(height * .3, height - remaining);
      var index = bottom ? shownTops.length - 1 : -1;
      if (!bottom) for (var at = 0; at < shownTops.length && shownTops[at] <= line; at++) index = at;
      var fraction = 0;
      if (index >= 0) {
        var start = shownTops[index];
        var limit = index + 1 < shownTops.length ? shownTops[index + 1] : end;
        fraction = bottom ? 1 : limit > start ? Math.min(1, Math.max(0, (line - start) / (limit - start))) : 0;
      }
      var active = shown[index] || null;
      if (active !== railActive) {
        railActive?.link.removeAttribute('aria-current');
        active?.link.setAttribute('aria-current', 'location');
      }
      var displayed = railList.clientHeight > 0;
      if (active && displayed && (active !== railActive || !railSeen) && !rail.matches(':hover, :focus-within') &&
          railList.scrollHeight > railList.clientHeight) {
        var r = active.link.getBoundingClientRect();
        var b = railList.getBoundingClientRect();
        if (r.top < b.top + 48) railList.scrollTop -= b.top + 48 - r.top;
        else if (r.bottom > b.bottom - 48) railList.scrollTop += r.bottom - b.bottom + 48;
      }
      railActive = active;
      railSeen = displayed;
      shown.forEach(function (entry, at) {
        var pct = at < index ? 100 : at === index ? Math.round(100 * fraction) : 0;
        if (entry.pct === pct) return;
        entry.pct = pct;
        entry.arc.setAttribute('stroke-dashoffset', String(100 - pct));
      });
    }

    // The page scrollbar stays transparent until the pointer comes within 40px of it, as with controls.js.
    function nearScrollbar(doc) {
      var root = doc.documentElement;
      root.classList.add('op-scrollbar-auto');
      doc.addEventListener('pointermove', function (event) {
        root.classList.toggle('op-scrollbar-near', event.clientX >= (root.clientWidth || doc.defaultView.innerWidth) - 40);
      }, { passive: true });
      root.addEventListener('pointerleave', function () { root.classList.remove('op-scrollbar-near'); });
    }

    // Tells the page where the rail's edge falls, so its section lines stay clear of it.
    function syncRail() {
      var right = rail.hidden || !rail.getClientRects().length ? null : Math.ceil(rail.getBoundingClientRect().right);
      if (!(right > 0)) right = null;
      if (right === railRight) return;
      railRight = right;
      if (remote) remote.send({ type: 'rail', value: right });
      else if (view) {
        var root = view.document.documentElement;
        root.toggleAttribute('data-export-rail', right !== null);
        if (right !== null) root.style.setProperty('--export-rail-right', right + 'px');
        view.dispatchEvent(new view.Event('resize'));
      }
    }

    var bank = make('div');
    bank.hidden = true;
    bank.setAttribute('data-op-snapshot-tips', '');
    document.body.append(bank);
    function hint(node, id, label, key) {
      var card = make('div');
      card.id = 'export-hint-' + id;
      card.className = 'op-tooltip';
      card.setAttribute('role', 'tooltip');
      bank.append(card);
      node.setAttribute('data-op-snapshot-tip', card.id);
      if (key) node.setAttribute('aria-keyshortcuts', key);
      function name(text, detail) {
        node.setAttribute('aria-label', text);
        card.textContent = detail || text + (key ? ' (' + key + ')' : '');
      }
      name(label);
      return name;
    }

    function button(id, label, key, drawing, action) {
      var el = make('button');
      el.type = 'button';
      el.className = 'op-controls-btn op-controls-' + id;
      el.innerHTML = drawing;
      var name = hint(el, id, label, key);
      el.addEventListener('click', action);
      pill.append(el);
      return [el, name];
    }

    var navIcons = { shown: icons.nav, hidden: icons.navHidden, auto: icons.navAuto };
    var navLabels = { shown: 'Navigation shown. Select to hide', hidden: 'Navigation hidden. Select for auto-hide',
      auto: 'Navigation auto-hide. Select to keep it open' };
    var progress = make('span');
    progress.className = 'op-controls-progress';
    progress.tabIndex = 0;
    progress.setAttribute('role', 'progressbar');
    progress.setAttribute('aria-valuemin', '0');
    progress.setAttribute('aria-valuemax', '100');
    progress.setAttribute('aria-valuenow', '0');
    progress.innerHTML = icons.progress;
    var ring = progress.querySelector('.op-progress-bar');
    hint(progress, 'progress', 'Reading progress');
    pill.append(progress);

    var [navButton, navName] = button('nav', 'Navigation', 'N', navIcons.shown, toggleNav);
    navButton.setAttribute('aria-controls', sidebar.id);
    var [focusButton, focusName] = button('focus', 'Turn on focus mode', 'F', icons.focus, toggleFocus);
    focusButton.setAttribute('aria-pressed', 'false');
    var [themeButton, themeName] = button('theme', 'Switch theme', 'T', icons.dark, toggleTheme);
    var [fullscreen, fullscreenName] = button('fullscreen', 'Fullscreen', null, icons.fullscreen, toggleFullscreen);
    fullscreen.id = 'export-fullscreen';
    fullscreen.hidden = true;
    var fullscreenStatus = make('span');
    fullscreenStatus.id = 'export-fullscreen-status';
    fullscreenStatus.className = 'op-tooltip';
    fullscreenStatus.setAttribute('role', 'status');
    fullscreenStatus.hidden = true;
    pill.append(fullscreenStatus);
    document.addEventListener('fullscreenchange', function () {
      if (!document.fullscreenElement) deckFullscreen = false;
      if (!deck && deckFullscreen) document.exitFullscreen().catch(function () {});
      fullscreenStatus.hidden = true;
      updateFullscreen();
    });

    var pageLinks = Array.from(pager.querySelectorAll('a'), function (link, index) {
      link.innerHTML = index ? icons.next : icons.prev;
      return [link, hint(link, link.id, index ? 'Next page' : 'Previous page')];
    });
    var progressHint = document.getElementById('export-hint-progress');
    var hideTip = tips(document);

    function drawerLayout() { return (deck && !infographic) || compact.matches; }

    function currentNavMode() { return infographic ? infographicMode : mode; }

    function layout() {
      var mobile = drawerLayout();
      var currentMode = currentNavMode();
      var shown = mobile ? drawer : currentMode === 'shown' || (currentMode === 'auto' && peek);
      var modal = mobile && drawer;
      navOpen = shown;
      sidebar.hidden = false;
      html.classList.toggle('op-nav-hidden', !shown);
      close.hidden = shade.hidden = !modal;
      host.inert = modal;
      pill.inert = pager.inert = modal || zoomed;
      html.toggleAttribute('data-drawer', modal);
      html.toggleAttribute('data-zoom', zoomed);
      if (modal) {
        sidebar.setAttribute('role', 'dialog');
        sidebar.setAttribute('aria-label', 'Navigation');
        sidebar.setAttribute('aria-modal', 'true');
      } else {
        for (var attr of ['role', 'aria-label', 'aria-modal']) sidebar.removeAttribute(attr);
      }
      separator.hidden = mobile || !shown;
      edge.hidden = mobile || currentMode !== 'auto' || shown;
      html.style.setProperty('--nav-slot', !mobile && shown ? 'var(--nav-width)' : '0px');
      navButton.setAttribute('aria-expanded', String(shown));
      var navMode = mobile ? 'shown' : currentMode;
      if (navButton.getAttribute('data-op-nav-mode') !== navMode) {
        navButton.setAttribute('data-op-nav-mode', navMode);
        navButton.innerHTML = navIcons[navMode];
      }
      navName(mobile ? 'Open navigation' : navLabels[currentMode]);
      syncRail();
      if (lastRemote) updateRemote(lastRemote);
      schedule();
    }

    function closeDrawer(restoreFocus) {
      if (!drawer) return;
      drawer = false;
      layout();
      if (restoreFocus) navButton.focus();
    }

    function toggleNav() {
      hideTip?.();
      if (drawerLayout()) {
        drawer = true;
        layout();
        close.focus();
      } else {
        var returnFocus = sidebar.contains(document.activeElement) || document.activeElement === separator;
        var next = { shown: 'hidden', hidden: 'auto', auto: 'shown' }[currentNavMode()];
        if (infographic) infographicMode = next;
        else mode = next;
        peek = false;
        layout();
        if (returnFocus && !navOpen) navButton.focus();
      }
    }

    function setWidth(value) {
      var max = Math.min(480, Math.round(innerWidth * .4));
      width = Math.max(200, Math.min(value, max));
      html.style.setProperty('--nav-width', width + 'px');
      separator.setAttribute('aria-valuemin', '200');
      separator.setAttribute('aria-valuemax', String(max));
      separator.setAttribute('aria-valuenow', String(width));
    }

    function stopPeeking() {
      if (!peek || sidebar.contains(document.activeElement) || document.activeElement === separator ||
          sidebar.matches(':hover') || separator.matches(':hover')) return;
      peek = false;
      layout();
    }

    edge.addEventListener('pointerenter', function () { peek = true; layout(); });
    navButton.addEventListener('keydown', function (event) {
      var navMode = currentNavMode();
      if (event.key !== 'ArrowDown' || drawerLayout() || navMode === 'hidden') return;
      event.preventDefault();
      if (navMode === 'auto') { peek = true; layout(); }
      (toc.querySelector('[aria-current="page"]') || toc.querySelector('a'))?.focus();
    });
    for (var el of [sidebar, separator]) {
      el.addEventListener('pointerleave', function () { requestAnimationFrame(stopPeeking); });
      el.addEventListener('focusout', function () { requestAnimationFrame(stopPeeking); });
    }
    separator.addEventListener('pointerdown', function (event) {
      separator.setPointerCapture(event.pointerId);
      html.setAttribute('data-nav-resizing', '');
    });
    separator.addEventListener('pointermove', function (event) {
      if (separator.hasPointerCapture(event.pointerId)) setWidth(event.clientX);
    });
    separator.addEventListener('lostpointercapture', function () {
      html.removeAttribute('data-nav-resizing');
      stopPeeking();
    });
    separator.addEventListener('dblclick', function () { setWidth(260); });
    separator.addEventListener('keydown', function (event) {
      var values = { ArrowLeft: width - 16, ArrowRight: width + 16, Home: 200, End: 480 };
      if (!Object.hasOwn(values, event.key)) return;
      event.preventDefault();
      setWidth(values[event.key]);
    });
    compact.addEventListener('change', function () {
      if (deck && !infographic) return;
      var restore = sidebar.contains(document.activeElement) || document.activeElement === separator;
      var closeFocused = document.activeElement === close;
      drawer = peek = false;
      layout();
      if (closeFocused || restore && (!navOpen || document.activeElement === separator)) navButton.focus();
    });
    window.addEventListener('resize', function () { if (!compact.matches) setWidth(width); });
    // Page groups slide open and shut like nav.js. data-closing keeps a closing group laid out until its slide ends.
    var slides = new WeakMap();
    toc.addEventListener('click', function (event) {
      var summary = event.target.closest?.('summary');
      var group = summary?.parentElement;
      var list = group?.querySelector(':scope > ul');
      if (!list || !toc.contains(group)) return;
      event.preventDefault();
      var open = !group.open || group.hasAttribute('data-closing');
      reading.slide(list, open, slides, {
        collapsed: !group.open,
        expand: function () {
          group.open = true;
          group.toggleAttribute('data-closing', !open);
        },
        settle: function () {
          group.removeAttribute('data-closing');
          group.open = open;
        }
      });
    });
    close.addEventListener('click', function () { closeDrawer(true); });
    shade.addEventListener('click', function () { closeDrawer(true); });

    function applyTheme() {
      html.setAttribute('data-op-theme', theme);
      view?.document.documentElement.setAttribute('data-op-theme', theme);
      remote?.send({ type: 'theme', value: theme });
      themeName(theme === 'dark' ? 'Theme: Dark. Switch to Light.' : 'Theme: Light. Switch to Dark.');
      themeButton.innerHTML = icons[theme];
    }

    function toggleTheme() {
      theme = theme === 'dark' ? 'light' : 'dark';
      applyTheme();
    }

    function toggleFocus() {
      if (focusButton.hidden) return;
      focused = !focused;
      focusButton.setAttribute('aria-pressed', String(focused));
      focusName(focused ? 'Turn off focus mode' : 'Turn on focus mode');
      view?.document.documentElement.classList.toggle('op-focus-mode', focused);
      remote?.send({ type: 'focus', value: focused });
      update();
    }

    function visible(section) {
      return section.node.getClientRects().length > 0;
    }

    function sectionLines(page) {
      if (!page.matches('.op-page:not(.op-bubble-body)') && !page.hasAttribute('data-op-slide')) return null;
      var doc = page.ownerDocument;
      var frame = doc.defaultView;
      var layer = doc.createElement('div');
      layer.className = 'op-section-lines';
      layer.setAttribute('aria-hidden', 'true');
      page.classList.add('op-sections-drawn');
      page.append(layer);

      return function () {
        var pageRect = page.getBoundingClientRect();
        var space = doc.querySelector('[data-export-rail-space]');
        var railRect = space?.getClientRects().length ? space.getBoundingClientRect() : null;
        var marks = [];
        var mark;
        for (var node of page.children) {
          if (node.matches('script,style,template,.op-pager,.op-section-lines,.op-export-pop,[data-op-snapshot-tips]')) continue;
          if (node.localName === 'h2') mark = null;
          if (!node.getClientRects().length) continue;
          var style = frame.getComputedStyle(node);
          if (style.position === 'absolute' || style.position === 'fixed') continue;
          var rect = node.getBoundingClientRect();
          if (node.localName === 'h2') {
            var line = doc.createElement('span');
            var offset = parseFloat(style.getPropertyValue('--op-section-offset')) || 14;
            var width = parseFloat(style.getPropertyValue('--op-section-line-width')) || 2;
            line.className = 'op-section-line';
            var color = style.getPropertyValue('--op-section-color').trim();
            if (color) line.style.setProperty('--op-section-color', color);
            line.style.left = (reading.sectionLineLeft(rect.left, offset, width, railRect) - pageRect.left) + 'px';
            line.style.top = (rect.top - pageRect.top + .15 * parseFloat(style.fontSize)) + 'px';
            mark = { line: line, top: rect.top, end: rect.bottom };
            marks.push(mark);
          } else if (mark) {
            mark.end = Math.max(mark.end, rect.bottom);
          }
        }
        layer.replaceChildren(...marks.map(function (entry) {
          entry.line.style.height = Math.max(0, entry.end - entry.top) + 'px';
          return entry.line;
        }));
      };
    }

    function updateProgress(percent) {
      progress.setAttribute('aria-valuenow', String(percent));
      ring.setAttribute('stroke-dashoffset', String(100 - percent));
      progressHint.textContent = 'Read ' + percent + '%';
    }

    function activateSection(section) {
      if (currentSection === section) return;
      if (currentSection) {
        currentSection.link.removeAttribute('aria-current');
        currentSection.link.classList.remove('is-active');
      }
      currentSection = section;
      if (currentSection) {
        currentSection.link.setAttribute('aria-current', 'location');
        currentSection.link.classList.add('is-active');
      }
    }

    function update() {
      if (!view || deck) return;
      var scroller = view.document.scrollingElement;
      var height = scroller.clientHeight;
      var max = scroller.scrollHeight - height;
      var bottom = max > 0 && scroller.scrollTop >= max - 2;
      var percent = max > 0 ? Math.round(100 * Math.max(0, Math.min(1, scroller.scrollTop / max))) : 100;
      updateProgress(percent);
      var sectionAtTop;
      sections.forEach(function (section) {
        var shown = visible(section);
        if (section.item) section.item.hidden = !shown;
        if (!shown) return;
        var top = section.node.getBoundingClientRect().top;
        if (section.link && (bottom || top <= height * .25)) sectionAtTop = section;
      });
      activateSection(sectionAtTop);
      var end = content.getBoundingClientRect().bottom - (parseFloat(view.getComputedStyle(content).paddingBottom) || 0);
      updateRail(sections.filter(function (section) { return section.rail; }).map(function (section) {
        return visible(section) ? section.node.getBoundingClientRect().top : null;
      }), height, max > 0 ? max - scroller.scrollTop : null, end, bottom);
      blocks.forEach(function (block) {
        var rect = block.node.getBoundingClientRect();
        block.node.classList.toggle('op-focus-dim', focused && reading.dimmed(rect.top, rect.bottom, height, block.title));
      });
    }

    function schedule() {
      if (updateID) return;
      updateID = requestAnimationFrame(function () { updateID = 0; update(); });
    }

    function updateRemote(message) {
      if (remote.anchor && remote.readings?.some(function (top, index) {
        return top !== null && message.readings[index] !== null && top !== message.readings[index];
      })) remote.anchor = null;
      remote.readings = message.readings;
      lastRemote = message;
      var activeSection;
      sections.forEach(function (section, index) {
        if (!section.item) return;
        var top = message.readings[index];
        section.item.hidden = top === null;
        if (top !== null && (message.bottom || top <= message.height * .25)) activeSection = section;
      });
      activateSection(activeSection);
      updateRail(sections.flatMap(function (section, index) {
        return section.rail ? [message.readings[index]] : [];
      }), message.height, message.remaining, message.end, message.bottom);
      var percent = Math.max(0, Math.min(100, message.percent));
      updateProgress(percent);
    }

    function addSection(id, label, level, page, staged) {
      var hash = '#' + page + '/' + encodeURIComponent(id);
      var rail = !deck && level < 3 ? railItem(hash, label || id) : null;
      if (!outline || level !== 1 && !staged) return { hash: hash, rail: rail };
      var item = make('li');
      item.className = 'op-outline-item';
      var link = make('a', label || id);
      link.className = 'op-outline-link';
      link.href = hash;
      link.setAttribute('data-export-destination', '');
      item.append(link);
      outline.append(item);
      return { hash: hash, item: item, link: link, rail: rail };
    }

    function mountSections(items, page, staged) {
      if (activePageLink && items.filter(function (item) { return staged || item[2] === 1; }).length > 1) {
        outline = make('ul');
        outline.id = 'export-page-outline';
        outline.className = 'op-outline';
        var row = activePageLink.parentElement;
        row.after(outline);
        outlineCaret = make('button');
        outlineCaret.className = 'op-nav-caret';
        outlineCaret.type = 'button';
        outlineCaret.innerHTML = reading.outlineCaret;
        outlineCaret.setAttribute('aria-label', 'Toggle ' + activePageLink.textContent);
        outlineCaret.setAttribute('aria-controls', outline.id);
        outlineCaret.setAttribute('aria-expanded', 'true');
        outlineCaret.addEventListener('click', function () {
          outline.hidden = !outline.hidden;
          outlineCaret.setAttribute('aria-expanded', String(!outline.hidden));
        });
        row.insertBefore(outlineCaret, activePageLink);
      }
      return items.map(function ([id, label, level]) { return addSection(id, label, level, page, staged); });
    }

    // Jumps glide like controls.js and chain from the last target while a quick run of presses is still scrolling.
    function jump(direction) {
      var now = Date.now();
      var from = lastJump && now - lastJump.time < reading.jumpChain ? lastJump.index : -1;
      var offsets;
      if (remote) {
        if (from < 0) from = sections.findIndex(function (section) { return section.hash === remote.anchor; });
        offsets = remote.readings || [];
      } else if (view) {
        if (from < 0 && jumpOrigin?.top === view.scrollY) {
          from = sections.findIndex(function (section) { return section.hash === jumpOrigin.hash; });
        }
        offsets = sections.map(function (section) {
          if (!visible(section)) return null;
          var margin = parseFloat(view.getComputedStyle(section.node).scrollMarginTop) || 0;
          return section.node.getBoundingClientRect().top - margin;
        });
      } else return;
      var at = reading.nextHeading(offsets, direction, from);
      if (at < 0) return;
      lastJump = { index: at, time: now };
      navigate(sections[at].hash, true);
    }

    function deckKey(event) {
      if (!navigationKeys || zoomed || event.key === 'Tab' ||
          document.querySelector('dialog[open], [popover]:popover-open, .op-filter-menu, .op-tooltip.is-expanded')) return false;
      var target = event.composedPath?.()[0] || event.target;
      if (target !== document.body && target !== html &&
          (!pill.contains(target) || !target.closest?.('button') || event.key === 'Enter' || event.key === ' ')) return false;
      var [key, shifted] = shortcutEvent(event);
      var [previous, next, tools] = navigationKeys;
      // An exact tool binding in the deck takes precedence over a shifted navigation alias.
      if (tools.includes(key)) return false;
      var direction = previous.includes(key) ? -1 : next.includes(key) ? 1 :
        previous.includes(shifted) ? -1 : next.includes(shifted) ? 1 : 0;
      if (!direction) return false;
      if (!event.repeat) {
        if (remote) remote.send({ type: 'step', direction: direction });
        else if (!view.OffPrint._presentation.stepFromShell(direction)) return false;
      }
      event.preventDefault();
      return true;
    }

    function keys(event, inShell) {
      if (event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      var key = event.key.toLowerCase();
      if (drawer) {
        if (key === 'escape' || key === 'n') {
          event.preventDefault();
          closeDrawer(true);
        }
        return;
      }
      if (key === 'escape' && peek) {
        if (sidebar.contains(document.activeElement) || document.activeElement === separator) navButton.focus();
        peek = false;
        layout();
        return;
      }
      if (event.target.closest?.('input,select,textarea,[contenteditable]')) return;
      if (deck && key === 'escape' && inShell && !zoomed) {
        if (remote) remote.send({ type: 'page-view' });
        else view?.OffPrint?._presentation.leaveStage();
        event.preventDefault();
        return;
      }
      if (deck && !['n', 't'].includes(key)) return;
      var action = { n: toggleNav, f: toggleFocus, t: toggleTheme,
        j: function () { jump(1); }, k: function () { jump(-1); } }[key];
      if (typeof action !== 'function' || key.length !== 1) return;
      event.preventDefault();
      if (!event.repeat) action();
    }

    document.addEventListener('keydown', function (event) {
      if (deck && !drawer && shortcutEvent && deckKey(event)) return;
      keys(event, true);
    });
    sidebar.addEventListener('keydown', function (event) {
      if (!drawer || event.key !== 'Tab') return;
      var last = Array.from(toc.querySelectorAll('a,summary')).findLast(function (link) { return link.getClientRects().length; });
      if (event.shiftKey ? event.target === close : event.target === last) {
        event.preventDefault();
        (event.shiftKey ? last : close)?.focus();
      }
    });
    function refreshLayout() {
      drawLines?.();
      schedule();
    }

    // The figure zoom view covers only the page frame, so the shell hides its own controls while it is open.
    function setZoom(open) {
      if (zoomed === open) return;
      zoomed = open;
      layout();
    }
    var observer = new ResizeObserver(refreshLayout);
    new ResizeObserver(syncRail).observe(rail);
    setWidth(width);
    layout();
    requestAnimationFrame(function () {
      requestAnimationFrame(function () { html.removeAttribute('data-nav-init'); });
    });

    return {
      follow: function (restoreFocus) { hideTip?.(); closeDrawer(restoreFocus); },
      page: function (page, adjacent) {
        view = remote = drawLines = lastRemote = content = railSpace = null;
        navigationKeys = null;
        railList.replaceChildren();
        railRight = undefined;
        railActive = null;
        railSeen = false;
        rail.hidden = true;
        zoomWatch?.disconnect();
        zoomWatch = null;
        setZoom(false);
        sections = [];
        blocks = [];
        observer.disconnect();
        jumpOrigin = lastJump = null;
        currentSection = null;
        outline?.remove();
        outlineCaret?.remove();
        outline = outlineCaret = activePageLink = null;
        focusButton.hidden = true;
        setDeck(false);
        updateProgress(0);
        toc.querySelectorAll('.op-nav-link').forEach(function (link) {
          if (link.hash === '#' + page) {
            activePageLink = link;
            link.setAttribute('aria-current', 'page');
            for (var group = link.closest('details'); group; group = group.parentElement.closest('details')) {
              group.open = true;
            }
          } else link.removeAttribute('aria-current');
        });
        pageLinks.forEach(function ([link, name], index) {
          var record = adjacent[index];
          link.hidden = !record;
          if (record) {
            link.href = '#' + record.id;
            name((index ? 'Next: ' : 'Previous: ') + record.title);
          }
        });
        pager.hidden = adjacent.every(function (record) { return !record; });
      },
      mount: function (doc, page, slides) {
        view = doc.defaultView;
        navigationKeys = slides && view.OffPrint?._presentation?.navigationKeys();
        doc.documentElement.classList.toggle('op-focus-mode', focused);
        theme ??= doc.documentElement.getAttribute('data-op-theme') === 'dark' ||
          (doc.documentElement.getAttribute('data-op-theme') !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches) ? 'dark' : 'light';
        applyTheme();
        zoomWatch = new view.MutationObserver(function () {
          setZoom(doc.documentElement.classList.contains('op-zoom-open'));
        });
        zoomWatch.observe(doc.documentElement, { attributes: true, attributeFilter: ['class'] });
        doc.addEventListener('keydown', keys);
        var main = doc.querySelector('.op-page') || doc.querySelector('main') || doc.body;
        var stageSelector = main.hasAttribute('data-op-snapshot-deck') ? '[data-op-slide]' :
          main.hasAttribute('data-op-snapshot-infographic') ? '[data-op-canvas]' : '';
        var stageItems = stageSelector && Array.from(main.children).filter(function (node) {
          return node.id && node.matches(stageSelector) && !node.closest('[data-op-no-outline=""],[data-op-no-outline="true"]');
        }).map(function (node) {
          var heading = doc.getElementById(node.getAttribute('aria-labelledby')) || node.querySelector('h1,h2,h3');
          return [node.id, node.getAttribute('aria-label') || heading?.textContent.trim() || node.id, 1];
        });
        var items = slides || stageItems || headings(doc).filter(function (node) { return node.id; }).map(function (node) {
          return [node.id, node.textContent.trim().replace(/\s+/g, ' '), Number(node.localName[1])];
        });
        sections = mountSections(items, page, !!(slides || stageItems)).map(function (section, index) {
          return { ...section, node: doc.getElementById(items[index][0]) };
        });
        focusButton.hidden = !sections.length;
        blocks = reading.focusBlocks(main);
        content = main;
        rail.hidden = !railList.children.length;
        railSpace = doc.createElement('div');
        railSpace.className = 'op-section-rail';
        railSpace.setAttribute('data-export-rail-space', '');
        railSpace.setAttribute('aria-hidden', 'true');
        doc.documentElement.append(railSpace);
        nearScrollbar(doc);
        view.addEventListener('scroll', schedule, { passive: true });
        view.addEventListener('resize', refreshLayout);
        if (!view.OffPrint?._sections) {
          var lineLayouts = stageSelector === '[data-op-slide]' ? Array.from(main.children).filter(function (node) {
            return node.hasAttribute('data-op-slide');
          }).map(sectionLines) : [sectionLines(main)];
          drawLines = function () { lineLayouts.forEach(function (layout) { layout?.(); }); };
        }
        observer.observe(main);
        doc.fonts?.ready.then(function () { if (view === doc.defaultView) refreshLayout(); });
        syncRail();
        refreshLayout();
      },
      mountRemote: function (data, page, send, slides) {
        remote = { send: send };
        navigationKeys = slides && data.navigationKeys;
        theme ??= data.theme === 'dark' ||
          (data.theme !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches) ? 'dark' : 'light';
        applyTheme();
        send({ type: 'focus', value: focused });
        sections = mountSections(slides || data.headings, page, !!slides);
        focusButton.hidden = deck || !sections.length;
        rail.hidden = !railList.children.length;
        syncRail();
      },
      remoteProgress: function (message) { if (!deck) updateRemote(message); },
      remoteKey: function (key) {
        if (drawer) {
          if (key === 'n') closeDrawer(true);
          return;
        }
        if (deck && !['n', 't'].includes(key)) return;
        ({ n: toggleNav, f: toggleFocus, t: toggleTheme,
          j: function () { jump(1); }, k: function () { jump(-1); } })[key]();
      },
      remoteZoom: setZoom,
      deckPosition: function (page, slide, presenting, infographicPage) {
        setDeck(presenting, infographicPage);
        var hash = '#' + page + '/' + encodeURIComponent(slide);
        activateSection(sections.find(function (section) { return section.hash === hash; }));
      },
      scrolled: function (hash) {
        if (remote) { remote.anchor = hash; return; }
        jumpOrigin = { hash: hash, top: view.scrollY };
        schedule();
      },
      update: refreshLayout
    };
  }

  async function startInteractive(doc, payload, shared, nonce, saved, signal, presentationRoute, save) {
    var view = doc.defaultView;
    var paths = new Map(payload.modules);
    var author = payload.author;
    var authorPhase = !!author;
    function failedAuthor(event) {
      if (authorPhase) authorFailure ||= event.type === 'error' ? 'An author script failed.' : 'An author script rejected a promise.';
    }
    var authorFailure;
    if (author) {
      view.addEventListener('error', failedAuthor);
      view.addEventListener('unhandledrejection', failedAuthor);
      signal.addEventListener('abort', function () {
        view.removeEventListener('error', failedAuthor);
        view.removeEventListener('unhandledrejection', failedAuthor);
      }, { once: true });
      var files = new Map(author.files.map(function ([url, kind, value]) {
        return [url, [kind, kind === 'text' ? shared[value] : value]];
      }));
      function readFile(path, kind) {
        var file = files.get(new URL(path, payload.base).href);
        if (file?.[0] !== kind) throw Error('The author file is unavailable: ' + path);
        return file[1];
      }
      view.OffPrintExportFiles = Object.freeze({
        text: function (path) { return readFile(path, 'text'); },
        url: function (path) { return readFile(path, 'url'); }
      });
    }
    var styles = new Set(payload.styles);
    var data = new Map(payload.data);
    var library = new URL('.', payload.entryURL).href;
    if (payload.inlineData?.length) {
      for (var definition of doc.querySelectorAll('[data-op-export-data]')) {
        var text = shared[payload.inlineData[Number(definition.getAttribute('data-op-export-data'))]];
        if (typeof text !== 'string') throw Error('An authored dataset could not be restored.');
        definition.textContent = text;
        definition.removeAttribute('data-op-export-data');
      }
    }

    function execute(path, entry) {
      signal.throwIfAborted();
      return executeCode(paths.get(path), entry);
    }

    function executeCode(index, entry) {
      var code = shared[index];
      if (typeof code !== 'string') return false;
      var script = doc.createElement('script');
      if (entry && payload.profile !== null) script.setAttribute('data-op-profile', payload.profile);
      var failed = false;
      function scriptError(event) { if (event instanceof view.ErrorEvent || !author) failed = true; }
      if (author) {
        return new Promise(function (resolve) {
          var url = view.URL.createObjectURL(new view.Blob([code], { type: 'text/javascript' }));
          function finish(ok) {
            view.removeEventListener('error', scriptError);
            signal.removeEventListener('abort', abort);
            script.remove();
            view.URL.revokeObjectURL(url);
            resolve(ok && !failed);
          }
          function abort() { finish(false); }
          signal.addEventListener('abort', abort, { once: true });
          view.addEventListener('error', scriptError);
          script.addEventListener('load', function () { finish(true); }, { once: true });
          script.addEventListener('error', abort, { once: true });
          script.src = url;
          doc.head.append(script);
        });
      }
      script.nonce = nonce;
      script.textContent = code;
      view.addEventListener('error', scriptError);
      try { doc.head.append(script); }
      finally {
        view.removeEventListener('error', scriptError);
        script.remove();
      }
      return !failed;
    }

    var release;
    var authored = author && new Promise(function (resolve) { release = resolve; });
    if (payload.site !== null) view.OffPrintSite = structuredClone(shared[payload.site]);
    view.OffPrintExportContext = {
      interactive: true, entryURL: payload.entryURL, pageURL: payload.url, siteURL: payload.siteURL,
      freshView: !saved,
      presentationRoute: presentationRoute,
      presentationSlides: payload.slides,
      save: save || null,
      combinedStyles: payload.combined, features: payload.features, identities: payload.identities,
      hasData: function (name) { return data.has(name); },
      loadModule: function (url, css) {
        var path = url.startsWith(library) && url.slice(library.length);
        if (author) return authored.then(function (ok) { return ok && (css ? styles.has(path) : execute(path)); });
        return css ? styles.has(path) : execute(path);
      },
      loadAsset: function (kind, url, name) {
        signal.throwIfAborted();
        if (kind !== 'data' || !data.has(name)) return false;
        (view.OffPrintData ||= Object.create(null))[name] = structuredClone(shared[data.get(name)]);
        return true;
      }
    };
    async function runAuthors(scripts) {
      for (var [name, index] of scripts) {
        signal.throwIfAborted();
        if (!await executeCode(index)) throw Error('Author script failed: ' + name);
      }
    }
    if (author) {
      try {
        await runAuthors(author.before);
        if (!await execute('offprint.js', true) || !view.OffPrint?.ready) throw Error('OffPrint could not start.');
        await runAuthors(author.after);
        doc.dispatchEvent(new view.Event('DOMContentLoaded', { bubbles: true }));
        release(true);
      } catch (error) {
        release(false);
        throw error;
      }
    } else if (!execute('offprint.js', true) || !view.OffPrint?.ready) {
      throw Error('OffPrint could not start.');
    }
    var runtime = await new Promise(function (resolve, reject) {
      var timer = setTimeout(function () { finish(Error('OffPrint startup timed out.')); }, 8000);
      function abort() { finish(signal.reason); }
      function finish(error, runtime) {
        clearTimeout(timer);
        signal.removeEventListener('abort', abort);
        if (error) reject(error);
        else resolve(runtime);
      }
      signal.addEventListener('abort', abort, { once: true });
      view.OffPrint.ready(function (runtime) { finish(null, runtime); });
      if (signal.aborted) abort();
    });
    signal.throwIfAborted();
    if (author) {
      authorPhase = false;
      var issue = runtime.diagnostics.list().find(function (issue) { return ['setup-failed', 'ready-failed'].includes(issue.code); });
      if (authorFailure || issue) throw Error(authorFailure || issue.message);
    }
    if (!runtime._site || !runtime._readerState ||
        payload.features.some(function (feature) { return !runtime._boot.enabled(feature); }) ||
        runtime.diagnostics.list().some(function (issue) {
          return ['asset', 'data-wrapper', 'feature-init'].includes(issue.code);
        })) {
      throw Error('A required OffPrint feature could not initialize.');
    }
    if (payload.slides) {
      var deck = runtime._presentation;
      if (!deck?.stage) throw Error('The presentation stage could not initialize.');
      // Infographic canvases stand in for slides.
      var mountedSlides = runtime._infographic ? runtime._infographic.canvases : deck.slides;
      if (mountedSlides.length !== payload.slides.length ||
          payload.slides.some(function ([id], index) { return mountedSlides[index].id !== id; })) {
        throw Error('The mounted slides do not match the packaged presentation.');
      }
    }
    var chartDataIssue = runtime.diagnostics.list().find(function (issue) {
      return issue.code === 'data-input' && issue.feature === 'chart';
    });
    if (chartDataIssue) throw Error('A chart could not load its data. ' + chartDataIssue.message);
    var state = saved?.record ? saved : { record: saved, status: 'saved',
      payloads: new Map((payload.imports || []).map(function ([key, index]) { return [key, shared[index]]; })) };
    if (state.record) {
      var result = runtime._readerState.replay(state);
      if (result.status === 'stale' || result.issues.length) throw Error('The committed view could not be restored.');
    }
    if (runtime._zoom) signal.addEventListener('abort', runtime._zoom.dispose, { once: true });
    return runtime._readerState;
  }

  function authorFrame(session, startInteractive, headings, reading) {
    // Keep the bootstrap nonce out of the DOM seen by any later script.
    document.currentScript.remove();
    document.querySelector('meta[http-equiv="Content-Security-Policy"]').remove();
    var channel = new MessageChannel();
    var port = channel.port1;
    var send = port.postMessage.bind(port);
    var controller = new AbortController();
    var state;
    var sections;
    var focus = false;
    var mount;
    var deck;

    function inspect() {
      if (deck?.presenting) return;
      var scroller = document.scrollingElement;
      var height = scroller.clientHeight;
      var max = scroller.scrollHeight - height;
      var readings = sections.map(function (node) {
        return node.getClientRects().length ? node.getBoundingClientRect().top : null;
      });
      for (var block of mount) {
        var rect = block.node.getBoundingClientRect();
        block.node.classList.toggle('op-focus-dim', focus && reading.dimmed(rect.top, rect.bottom, height, block.title));
      }
      var main = document.querySelector('.op-page') || document.querySelector('main') || document.body;
      send({ type: 'progress', readings: readings, height: height,
        percent: max > 0 ? Math.round(100 * scroller.scrollTop / max) : 100,
        bottom: max > 0 && scroller.scrollTop >= max - 2, remaining: max > 0 ? max - scroller.scrollTop : null,
        end: main.getBoundingClientRect().bottom - (parseFloat(getComputedStyle(main).paddingBottom) || 0) });
    }

    function scroll(fragment, takeFocus, smooth, position) {
      if (deck?.show(fragment, position, takeFocus, position?.presenting === true)) {
        inspect();
        return;
      }
      var target = fragment && (document.getElementById(fragment) ||
        Array.from(document.getElementsByName(fragment)).find(function (node) { return node.localName === 'a'; }));
      if (target) target.scrollIntoView({ behavior: smooth ? 'smooth' : 'instant' });
      else scrollTo({ left: 0, top: 0, behavior: 'instant' });
      if (takeFocus) {
        target ||= document.body;
        if (!target.hasAttribute('tabindex') && target.tabIndex < 0) target.tabIndex = -1;
        target.focus({ preventScroll: true });
      }
      inspect();
    }

    async function init(data) {
      var route = data.payload.slides && function (position, fragment, previous, replace, presenting) {
        send({ type: 'deck', position: position, fragment: fragment, previous: previous, replace: replace, presenting: presenting });
      };
      state = await startInteractive(document, data.payload, data.shared, null, data.saved, controller.signal, route,
        function (blob, name) { send({ type: 'save', blob: blob, name: name }); });
      deck = route && window.OffPrint._presentation;
      var main = document.querySelector('.op-page') || document.querySelector('main') || document.body;
      sections = deck ? deck.slides : headings(document).filter(function (node) { return node.id; });
      mount = reading.focusBlocks(main);
      send({ type: 'ready', headings: deck ? [] : sections.map(function (node) {
        return [node.id, node.textContent.trim().replace(/\s+/g, ' '), Number(node.localName[1])];
      }), theme: document.documentElement.getAttribute('data-op-theme'),
        ...(deck ? { navigationKeys: deck.navigationKeys() } : {}) });
      var raf;
      function schedule() {
        if (!raf) raf = requestAnimationFrame(function () { raf = 0; inspect(); });
      }
      var observer = new ResizeObserver(schedule);
      observer.observe(main);
      addEventListener('scroll', schedule, { passive: true });
      addEventListener('resize', schedule);
      deck?.subscribeMode(schedule);
      document.addEventListener('click', function (event) {
        var link = event.target.closest?.('a[href],area[href]');
        if (!link || event.defaultPrevented) return;
        event.preventDefault();
        var href = link.getAttribute('data-export-destination') || link.getAttribute('href');
        if (href) send({ type: 'link', href: href });
      });
      document.addEventListener('keydown', function (event) {
        if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
            event.target.closest?.('input,select,textarea,[contenteditable]')) return;
        var key = event.key.toLowerCase();
        if (!(deck?.presenting ? ['n', 't'] : ['n', 'f', 't', 'j', 'k']).includes(key)) return;
        event.preventDefault();
        if (!event.repeat) send({ type: 'key', key: key });
      });
      addEventListener('error', function (event) {
        if (event instanceof ErrorEvent) send({ type: 'failure', reason: 'A page script failed.' });
      });
      addEventListener('unhandledrejection', function () {
        send({ type: 'failure', reason: 'A page script rejected a promise.' });
      });
      var root = document.documentElement;
      root.classList.add('op-scrollbar-auto');
      document.addEventListener('pointermove', function (event) {
        root.classList.toggle('op-scrollbar-near', event.clientX >= (root.clientWidth || innerWidth) - 40);
      }, { passive: true });
      root.addEventListener('pointerleave', function () { root.classList.remove('op-scrollbar-near'); });
      var space = document.createElement('div');
      space.className = 'op-section-rail';
      space.setAttribute('data-export-rail-space', '');
      space.setAttribute('aria-hidden', 'true');
      root.append(space);
      var zoomed = false;
      new MutationObserver(function () {
        var open = document.documentElement.classList.contains('op-zoom-open');
        if (open !== zoomed) send({ type: 'zoom', open: zoomed = open });
      }).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
      inspect();
    }

    port.onmessage = async function (event) {
      var data = event.data;
      try {
        switch (data.type) {
          case 'init': await init(data); break;
          case 'theme': document.documentElement.setAttribute('data-op-theme', data.value); break;
          case 'focus':
            focus = data.value;
            document.documentElement.classList.toggle('op-focus-mode', focus);
            inspect();
            break;
          case 'scroll': scroll(data.fragment, data.focus, data.smooth === true, data.position); break;
          case 'step':
            if (Object.keys(data).length === 2) deck?.stepFromShell(data.direction);
            break;
          case 'page-view':
            if (Object.keys(data).length === 1) deck?.leaveStage();
            break;
          case 'rail':
            document.documentElement.toggleAttribute('data-export-rail', data.value !== null);
            if (data.value !== null) document.documentElement.style.setProperty('--export-rail-right', data.value + 'px');
            dispatchEvent(new Event('resize'));
            break;
          case 'capture': send({ type: 'state', value: state.capture() }); break;
        }
      } catch (error) {
        send({ type: 'failure', reason: String(error?.message || error).slice(0, 300) });
      }
    };
    addEventListener('pagehide', function () { controller.abort(); port.close(); }, { once: true });
    parent.postMessage({ type: 'offprint-author-connect', session: session }, '*', [channel.port2]);
  }

  function reader(assemble, figureSteps, headings, controls, startInteractive, fileKey, authorFrame, reading,
      readingSource, shortcutInput) {
    var bundle = JSON.parse(document.querySelector('#export-bundle').textContent);
    document.querySelector('#export-bundle').remove();
    var pages = new Map(bundle.pages.map(function (page) { return [page.id, page]; }));
    var host = document.querySelector('#export-page');
    var frame;
    var active;
    var ready = false;
    var deck;
    var routedHash;
    var focusHash;
    var smoothHash = null;
    var hideTip = null;
    var revealStep = null;
    var pageSteps = new Map();
    var interactive = bundle.mode === 'interactive';
    var status = interactive && document.querySelector('#export-status');
    var committed = new Map();
    var sourcePages = new Map(interactive && fileKey ? bundle.pages.map(function (page) {
      return [fileKey(new URL(page.url), true), page.id];
    }) : []);
    var running, pageState, isolated;
    var chrome = controls(host, headings, tips, navigate, bundle.icons, reading, shortcutInput);

    // Interactive page frames cannot download, so the shell saves their figure PNGs.
    function saveFile(blob, name) {
      if (Object.prototype.toString.call(blob) !== '[object Blob]' || blob.type !== 'image/png' ||
          blob.size > 256 * 1024 * 1024 || typeof name !== 'string' || !/^[\w.-]{1,120}\.png$/.test(name)) return false;
      var url = URL.createObjectURL(new Blob([blob], { type: 'image/png' }));
      var link = document.createElement('a');
      link.href = url;
      link.download = name;
      link.hidden = true;
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 30000);
      return true;
    }

    function destination() {
      var [page, fragment] = location.hash.slice(1).split('/');
      if (!pages.has(page)) page = host.dataset.initial;
      try { fragment = decodeURIComponent(fragment || ''); } catch (error) { fragment = ''; }
      return [page, fragment];
    }

    function deckRoute(record, position, fragment, previous, replace, presenting) {
      var [page, selected] = destination();
      if (!ready || page !== active || page !== record.id || previous !== selected ||
          !position || Object.keys(position).length !== 2 ||
          !record.interactive.slides.some(function ([id]) { return id === position.slide; }) ||
          !(Number.isInteger(position.step) && position.step >= 0) ||
          typeof fragment !== 'string' || typeof replace !== 'boolean' || typeof presenting !== 'boolean' ||
          (fragment !== selected && fragment !== position.slide)) return;
      var state = { offprintPresentation: { page: page, slide: position.slide, step: position.step, presenting: presenting } };
      var hash = fragment === selected ? location.href : '#' + page + '/' + encodeURIComponent(fragment);
      if (replace) history.replaceState(state, '', hash);
      else history.pushState(state, '', hash);
      routedHash = location.hash;
      chrome.deckPosition(page, position.slide, presenting, record.interactive.infographic);
    }

    function scroll(fragment, entered) {
      if (!ready) return;
      var focus = focusHash === location.hash ||
        (entered && !!deck && !!fragment && (document.activeElement === document.body || document.activeElement === frame));
      var behavior = smoothHash === location.hash ? 'smooth' : 'instant';
      smoothHash = null;
      var position = deck && history.state?.offprintPresentation;
      if (position?.page !== active) position = null;
      if (isolated) {
        isolated.send({ type: 'scroll', fragment: fragment, focus: focus, smooth: behavior === 'smooth',
          ...(deck ? { position: position } : {}) });
        focusHash = null;
        chrome.scrolled(location.hash);
        return;
      }
      var doc = frame.contentDocument;
      if (deck && doc.defaultView.OffPrint._presentation.show(fragment, position, focus, position?.presenting === true)) {
        focusHash = null;
        return;
      }
      var heading = fragment && (doc.getElementById(fragment) ||
        Array.from(doc.getElementsByName(fragment)).find(function (node) { return node.localName === 'a'; }));
      if (heading) {
        revealStep?.(heading);
        for (var parent = heading.parentElement; parent; parent = parent.parentElement) {
          if (parent.localName === 'details' && !parent.querySelector('summary')?.contains(heading)) parent.open = true;
        }
        heading.scrollIntoView({ behavior: behavior });
        if (focus) {
          if (!heading.hasAttribute('tabindex') && heading.tabIndex < 0) heading.tabIndex = -1;
          heading.focus({ preventScroll: true });
        }
      } else {
        frame.contentWindow.scrollTo({ left: 0, top: 0, behavior: 'instant' });
        if (focus) {
          doc.body.tabIndex = -1;
          doc.body.focus({ preventScroll: true });
        }
      }
      focusHash = null;
      chrome.scrolled(location.hash);
    }

    // Shows an anchor's captured tooltip cards beside it on hover, keyboard focus, or tap, like the live page.
    function tips(doc) {
      var bank = doc.querySelector('[data-op-snapshot-tips]');
      if (!bank) return null;
      var view = doc.defaultView;
      var pop = doc.createElement('div');
      pop.className = 'op-export-pop';
      pop.hidden = true;
      doc.body.append(pop);
      var active = null;
      var timer = 0;
      var leaving = 0;
      var touched = false;

      function place() {
        var rects = active.getClientRects();
        var rect = rects.length ? rects[0] : active.getBoundingClientRect();
        var width = doc.documentElement.clientWidth;
        var height = view.innerHeight;
        var below = rect.bottom + 8;
        var above = rect.top - 8 - pop.offsetHeight;
        var top = below + pop.offsetHeight <= height - 8 || above < 8 ? below : above;
        pop.setAttribute('data-op-side', top === below ? 'below' : 'above');
        var left = rect.left + rect.width / 2 - pop.offsetWidth / 2;
        pop.style.top = Math.round(top) + 'px';
        pop.style.left = Math.round(Math.max(8, Math.min(left, width - 8 - pop.offsetWidth))) + 'px';
      }

      // The pop fades and slides in and out like the live tooltip cards.
      function show(anchor, cards) {
        clearTimeout(timer);
        if (active === anchor) return;
        active = null;
        stow();
        active = anchor;
        // Cards follow a theme pinned on the anchor's block, as on the live page.
        var pinned = anchor.closest('[data-op-theme="light"], [data-op-theme="dark"]');
        cards.forEach(function (card) {
          if (pinned && pinned !== doc.documentElement) card.setAttribute('data-op-theme', pinned.getAttribute('data-op-theme'));
          else card.removeAttribute('data-op-theme');
        });
        pop.append(...cards);
        pop.classList.toggle('is-wide', cards.some(function (card) { return card.querySelector('.op-tooltip-more'); }));
        pop.hidden = false;
        place();
        pop.getBoundingClientRect();
        pop.classList.add('is-visible');
      }

      function stow() {
        clearTimeout(leaving);
        pop.classList.remove('is-visible');
        if (active || pop.hidden) return;
        pop.hidden = true;
        bank.append(...pop.children);
      }

      function hide() {
        clearTimeout(timer);
        if (!active) return;
        active = null;
        pop.classList.remove('is-visible');
        clearTimeout(leaving);
        leaving = setTimeout(stow, 150);
      }

      function later(fn) {
        clearTimeout(timer);
        timer = setTimeout(fn, 120);
      }

      doc.querySelectorAll('[data-op-snapshot-tip]').forEach(function (anchor) {
        var ids = anchor.getAttribute('data-op-snapshot-tip');
        var cards = ids.split(/\s+/)
          .map(function (id) { return doc.getElementById(id); })
          .filter(function (node) { return node && bank.contains(node); });
        if (!cards.length) return;
        if (!anchor.hasAttribute('aria-describedby')) anchor.setAttribute('aria-describedby', ids);
        anchor.addEventListener('mouseenter', function () { later(function () { show(anchor, cards); }); });
        anchor.addEventListener('mouseleave', function () { later(hide); });
        anchor.addEventListener('focus', function () { if (!touched) show(anchor, cards); });
        anchor.addEventListener('blur', function () {
          if (active === anchor && !pop.matches(':hover')) hide();
        });
        anchor.addEventListener('click', function () {
          if (!touched || anchor.closest('a[href]')) return;
          if (active === anchor) hide();
          else show(anchor, cards);
        });
      });
      pop.addEventListener('mouseenter', function () { clearTimeout(timer); });
      pop.addEventListener('mouseleave', function () { later(hide); });
      doc.addEventListener('pointerdown', function (event) {
        touched = event.pointerType !== 'mouse';
        if (active && !active.contains(event.target) && !pop.contains(event.target)) hide();
      }, true);
      doc.addEventListener('keydown', function (event) {
        touched = false;
        if (event.key === 'Escape') hide();
      });
      view.addEventListener('scroll', function () { if (active) place(); }, { passive: true, capture: true });
      view.addEventListener('resize', function () { if (active) place(); });
      return hide;
    }

    function navigate(hash, smooth) {
      hideTip?.();
      chrome.follow();
      focusHash = hash;
      smoothHash = smooth ? hash : null;
      if (location.hash === hash) render();
      else if (deck && history.state?.offprintPresentation?.presenting === true && hash.slice(1).split('/')[0] === active) {
        history.replaceState(history.state, '', hash);
        render();
      } else location.hash = hash;
    }

    function follow(event) {
      var link = event.target.closest?.('[data-export-destination],a[href],area[href]');
      if (!link || event.defaultPrevented) return;
      var route = link.getAttribute('data-export-destination');
      if (route !== null) {
        route ||= link.getAttribute('href');
        event.preventDefault();
        if (route?.startsWith('#') && pages.has(route.slice(1).split('/')[0])) navigate(route);
      } else if (pageState && link.ownerDocument === frame.contentDocument) {
        var value = link.getAttribute('href') || link.getAttribute('xlink:href');
        if (!value) return;
        var payload = pages.get(active).interactive;
        try {
          var local = value.trim().startsWith('#');
          var url = new URL(value, local ? payload.url : payload.base);
          var page = local ? active : sourcePages.get(fileKey(url, true));
          if (page) {
            event.preventDefault();
            var fragment = decodeURIComponent(url.hash.slice(1));
            navigate('#' + page + (fragment ? '/' + encodeURIComponent(fragment) : ''));
            return;
          }
          if (['https:', 'http:', 'mailto:', 'tel:', 'sms:'].includes(url.protocol)) {
            link.setAttribute('href', url.href);
            link.setAttribute('target', '_blank');
            link.setAttribute('rel', 'noopener noreferrer');
            return;
          }
        } catch (error) {}
        event.preventDefault();
      }
    }

    function openAuthorFrame(current, record, payload, saved, markup, nonce, fallback) {
      var session = crypto.randomUUID();
      var port, loaded, started, headingCount, captureTimer, zoomed;
      var deadline = setTimeout(function () { fallback('The author page did not finish starting.'); }, 10000);
      var targets = new Set(record.targets);
      var state = isolated = {
        send: function (data) { port?.postMessage(data); },
        capture: function () {
          if (!started) return false;
          if (!captureTimer) {
            captureTimer = setTimeout(finishCapture, 150);
            state.send({ type: 'capture' });
          }
          return true;
        },
        close: function () {
          clearTimeout(deadline);
          clearTimeout(captureTimer);
          window.removeEventListener('message', connect);
          port?.close();
        }
      };

      function finishCapture() {
        clearTimeout(captureTimer);
        captureTimer = null;
        render(true);
      }

      function init() {
        if (!loaded || !port) return;
        // Remap references so the opaque frame receives only inputs for this page.
        var shared = [];
        var indices = new Map();
        function take(index) {
          if (!indices.has(index)) {
            indices.set(index, shared.length);
            shared.push(bundle.shared[index]);
          }
          return indices.get(index);
        }
        function entries(list) {
          return list.map(function ([key, index]) { return [key, take(index)]; });
        }
        var author = payload.author;
        state.send({ type: 'init', saved: saved, shared: shared, payload: {
          ...payload, markup: undefined,
          site: payload.site === null ? null : take(payload.site),
          modules: entries(payload.modules), data: entries(payload.data), imports: entries(payload.imports),
          inlineData: payload.inlineData.map(take),
          author: { before: entries(author.before), after: entries(author.after),
            files: author.files.map(function ([url, kind, value]) {
              return [url, kind, kind === 'text' ? take(value) : bundle.assets[value[0]] + value[1]];
            }) }
        } });
      }

      function receive(event) {
        if (isolated !== state || current !== frame) return;
        var data = event.data;
        if (!data || Object.prototype.toString.call(data) !== '[object Object]' || typeof data.type !== 'string') return;
        var size = Object.keys(data).length;
        if (data.type === 'failure' && size === 2 && typeof data.reason === 'string' && data.reason.length <= 300) {
          fallback(data.reason);
        } else if (!started) {
          if (data.type !== 'ready' || size !== (payload.slides ? 4 : 3) ||
              !Array.isArray(data.headings) || data.headings.length > 10000 ||
              ![null, 'light', 'dark'].includes(data.theme) || !data.headings.every(function (item) {
                return Array.isArray(item) && item.length === 3 && typeof item[0] === 'string' &&
                  typeof item[1] === 'string' && item[1].length <= 2000 && [1, 2, 3].includes(item[2]);
              }) || payload.slides && (!Array.isArray(data.navigationKeys) || data.navigationKeys.length !== 3 ||
                !data.navigationKeys.every(function (keys) {
                  return Array.isArray(keys) && keys.length <= 2 && keys.every(function (key) {
                    return typeof key === 'string';
                  });
                }))) return;
          headingCount = payload.slides?.length ?? data.headings.length;
          // Only rendered headings with known destinations are offered by the outer outline.
          var retained = (payload.slides || data.headings).map(function (item, index) {
            return payload.slides || targets.has(item[0]) ? index : -1;
          })
            .filter(function (index) { return index >= 0; });
          state.readings = retained;
          started = ready = true;
          deck = payload.slides;
          clearTimeout(deadline);
          current.inert = false;
          chrome.mountRemote({ ...data, headings: payload.slides ? [] : retained.map(function (index) { return data.headings[index]; }) },
            record.id, state.send, deck);
          scroll(destination()[1], true);
        } else if (deck && data.type === 'deck' && size === 6) {
          deckRoute(record, data.position, data.fragment, data.previous, data.replace, data.presenting);
        } else if (data.type === 'progress' && size === 7 && Array.isArray(data.readings) &&
            data.readings.length === headingCount && data.readings.every(function (value) { return value === null || Number.isFinite(value); }) &&
            Number.isFinite(data.height) && Number.isFinite(data.percent) && typeof data.bottom === 'boolean' &&
            Number.isFinite(data.end) && (data.remaining === null || Number.isFinite(data.remaining))) {
          chrome.remoteProgress({ ...data, readings: state.readings.map(function (index) { return data.readings[index]; }) });
        } else if (data.type === 'zoom' && size === 2 && typeof data.open === 'boolean') {
          chrome.remoteZoom(zoomed = data.open);
        } else if (data.type === 'save' && size === 3 && zoomed) {
          saveFile(data.blob, data.name);
        } else if (data.type === 'key' && size === 2 && ['n', 'f', 't', 'j', 'k'].includes(data.key)) {
          chrome.remoteKey(data.key);
        } else if (data.type === 'link' && size === 2 && typeof data.href === 'string' && data.href.length <= 8192) {
          try {
            var href = data.href;
            var [page, fragment, extra] = href.slice(1).split('/');
            if (!href.startsWith('#') || !pages.has(page)) {
              var local = href.trim().startsWith('#');
              var url = new URL(href, local ? payload.url : payload.base);
              page = local ? record.id : sourcePages.get(fileKey(url, true));
              fragment = url.hash.slice(1);
              extra = undefined;
            }
            if (extra !== undefined || !pages.has(page)) return;
            var id = decodeURIComponent(fragment || '');
            if (!id || id.toLowerCase() === 'top' || pages.get(page).targets?.includes(id)) {
              navigate('#' + page + (id ? '/' + encodeURIComponent(id) : ''));
            }
          } catch (error) {}
        } else if (data.type === 'state' && size === 2 && captureTimer) {
          // Session replay uses the library's existing record and import validation.
          if (data.value && typeof data.value === 'object') committed.set(record.id, data.value);
          finishCapture();
        }
      }

      function connect(event) {
        var data = event.data;
        if (current !== frame || event.source !== current.contentWindow || event.origin !== 'null' ||
            !data || data.type !== 'offprint-author-connect' || data.session !== session ||
            Object.keys(data).length !== 2 || event.ports.length !== 1 || port) return;
        window.removeEventListener('message', connect);
        port = event.ports[0];
        port.onmessage = receive;
        init();
      }

      current.addEventListener('load', function () {
        if (current !== frame) return;
        if (loaded) fallback('The author page frame navigated.');
        else { loaded = true; init(); }
      });
      window.addEventListener('message', connect);
      var code = '(' + authorFrame + ')(' + JSON.stringify(session) + ',' +
        startInteractive + ',' + headings + ',' + readingSource(reading) + ');';
      var end = markup.lastIndexOf('</body>');
      current.srcdoc = markup.slice(0, end) + '<script nonce="' + nonce + '">' + code + '<' + '/script>' + markup.slice(end);
    }

    function render(skipCapture) {
      routedHash = location.hash;
      var [page, fragment] = destination();
      if (active === page) {
        scroll(fragment);
        return;
      }
      if (!skipCapture && isolated?.capture()) return;
      isolated?.close();
      isolated = null;
      if (pageState) committed.set(active, pageState.capture());
      pageState = null;
      running?.abort();
      running = null;
      active = page;
      ready = false;
      deck = null;
      hideTip?.();
      hideTip = revealStep = null;
      var record = pages.get(page);
      var index = bundle.pages.indexOf(record);
      var adjacent = record.noPager ? [] : [bundle.pages[index - 1], bundle.pages[index + 1]];
      chrome.page(page, adjacent);
      if (status) {
        status.hidden = true;
        status.textContent = '';
      }

      function mount(payload, reason) {
        if (reason && status) {
          status.textContent = 'Showing the Reader view for ' + record.title + '. ' + reason;
          status.hidden = false;
        }
        var current = frame = document.createElement('iframe');
        current.title = record.title;
        current.inert = !!payload;
        current.setAttribute('sandbox', payload?.author ? 'allow-scripts' :
          'allow-same-origin allow-popups allow-popups-to-escape-sandbox' + (payload ? ' allow-scripts' : ''));
        if (payload?.author) current.referrerPolicy = 'no-referrer';
        var controller = payload ? running = new AbortController() : null;
        var nonce = payload ? Array.from(crypto.getRandomValues(new Uint8Array(24)), function (byte) {
          return byte.toString(16).padStart(2, '0');
        }).join('') : null;

        function fallback(reason) {
          controller.abort();
          isolated?.close();
          isolated = null;
          ready = false;
          deck = null;
          chrome.page(page, adjacent);
          running = null;
          mount(null, reason);
        }

        if (!payload?.author) current.addEventListener('load', async function () {
          if (current !== frame) return;
          var doc = current.contentDocument;
          if (doc?.URL !== 'about:srcdoc') {
            if (payload) fallback('The page frame could not load.');
            return;
          }
          if (payload) {
            try {
              var state = await startInteractive(doc, payload, bundle.shared, nonce,
                committed.get(page) || payload.state, controller.signal, payload.slides && function (position, fragment, previous, replace, presenting) {
                  if (current === frame) deckRoute(record, position, fragment, previous, replace, presenting);
                }, function (blob, name) { return current === frame && saveFile(blob, name); });
              if (current !== frame || controller.signal.aborted) return;
              pageState = state;
              deck = payload.slides;
            } catch (error) {
              if (current !== frame || controller.signal.aborted) return;
              fallback(error.message);
              return;
            }
          } else {
            hideTip = tips(doc);
            if (!pageSteps.has(page)) pageSteps.set(page, new Map());
            revealStep = figureSteps(doc, pageSteps.get(page), function () { hideTip?.(); chrome.update(); });
          }
          doc.addEventListener('click', follow);
          current.inert = false;
          chrome.mount(doc, page, deck);
          ready = true;
          scroll(destination()[1], true);
        }, { once: true });
        try {
          var markup = assemble(payload?.markup || record.markup, bundle.assets);
          if (payload) markup = markup.replace("'nonce-op-export-nonce'", "'nonce-" + nonce + "'" +
            (payload.author ? ' blob:' : ''));
          if (payload?.author) openAuthorFrame(current, record, payload, committed.get(page) || payload.state, markup, nonce, fallback);
          else current.srcdoc = markup;
        } catch (error) {
          if (!payload) throw error;
          fallback('The page resources could not be assembled.');
          return;
        }
        host.replaceChildren(...(status ? [status] : []), current);
      }

      var payload = interactive && bundle.version === 1 && record.interactive;
      mount(payload, interactive && !payload ? 'Interactive content is unavailable for this page.' : null);
    }

    document.addEventListener('click', follow);
    window.addEventListener('hashchange', function () {
      chrome.follow(focusHash !== location.hash);
      render();
    });
    window.addEventListener('popstate', function () {
      // Page and stage can have the same fragment, in which case hashchange will not fire.
      if (location.hash === routedHash) render();
    });
    render();
  }

  root.OffPrint._exportReader = { run: reader, assemble: assemble, figureSteps: figureSteps, headings: headings,
    controls: controls, startInteractive: startInteractive, authorFrame: authorFrame, readingSource: readingSource };
})(window);
