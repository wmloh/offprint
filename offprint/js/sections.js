// Draw continuous section lines in a separate layer so focus-mode filters leave them sharp.
(function (root) {
  'use strict';

  var OffPrint = root.OffPrint;
  if (!OffPrint) {
    if (typeof console !== 'undefined') console.warn('[offprint] sections.js needs core.js loaded before it.');
    return;
  }

  var SKIP = 'script, style, template, .op-pager, .op-section-lines';

  function roleColor(roles, role, fallback) {
    var key = role?.trim().toLowerCase();
    if (!key) return fallback;
    if (Object.hasOwn(roles, key)) return roles[key];
    OffPrint._warnOnce('section-role:' + key, 'Unknown section role "' + role + '"; add it to the page group’s sectionColors.roles.');
    return fallback;
  }

  function px(el, name, fallback) {
    var value = parseFloat(root.getComputedStyle(el).getPropertyValue(name));
    return isFinite(value) ? value : fallback;
  }

  function visible(el) {
    if (el.matches(SKIP)) return false;
    var style = root.getComputedStyle(el);
    if (style.display === 'none' || style.position === 'fixed' || style.position === 'absolute') return false;
    var rect = el.getBoundingClientRect();
    return rect.width > 0 || rect.height > 0;
  }

  function setup(page, deck, colors, defaultColor) {
    var pending = false;
    var layer = document.createElement('div');
    layer.className = 'op-section-lines';
    layer.setAttribute('aria-hidden', 'true');
    var lines = [];

    function line(i) {
      if (lines[i]) return lines[i];
      var el = document.createElement('span');
      el.className = 'op-section-line';
      lines[i] = layer.appendChild(el);
      return el;
    }

    function layout() {
      pending = false;
      if (deck?.isHidden(page)) return;
      var scale = deck?.scaleFor(page) || 1;
      var children = Array.prototype.slice.call(page.children);
      var headings = children.filter(function (el) { return el.tagName === 'H2'; });
      while (lines.length > headings.length) layer.removeChild(lines.pop());
      if (!headings.length) return;
      if (layer.parentNode !== page) page.appendChild(layer);

      var first = headings.find(function (heading) { return !deck?.isHidden(heading) && visible(heading); }) || headings[0];
      var column = first.getBoundingClientRect().left;
      var offset = px(first, '--op-section-offset', 14);
      var width = px(first, '--op-section-line-width', 2);
      var rail = document.querySelector('.op-section-rail');
      var railRect = rail && root.getComputedStyle(rail).display !== 'none' ? rail.getBoundingClientRect() : null;
      var lineLeft = OffPrint._reading.sectionLineLeft(column, offset * scale, width * scale, railRect);

      var origin = page.getBoundingClientRect();
      headings.forEach(function (h, i) {
        var color = roleColor(colors.roles, h.getAttribute('data-op-section-role'), defaultColor);
        var ink = 'var(--op-' + color + ')';
        h.style.setProperty('--op-section-color', ink);
        var top = h.getBoundingClientRect().top;
        var end = h.getBoundingClientRect().bottom;
        for (var index = children.indexOf(h) + 1; index < children.length && children[index].tagName !== 'H2'; index++) {
          if (!deck?.isHidden(children[index]) && visible(children[index])) {
            end = Math.max(end, children[index].getBoundingClientRect().bottom);
          }
        }
        var length = Math.max(0, Math.round((end - top) / scale));
        var el = line(i);
        el.style.setProperty('--op-section-color', ink);
        el.hidden = !!deck?.isHidden(h) || !visible(h);
        el.style.top = Math.round((top - origin.top) / scale + 0.15 * px(h, 'font-size', 24)) + 'px';
        el.style.left = (lineLeft - origin.left) / scale + 'px';
        el.style.height = length + 'px';
      });
    }

    function schedule() {
      if (pending) return;
      pending = true;
      root.requestAnimationFrame(layout);
    }

    page.classList.add('op-sections-drawn');
    layout();
    root.addEventListener('resize', schedule);
    if (root.ResizeObserver) {
      var observer = new root.ResizeObserver(schedule);
      observer.observe(page);
      var rail = document.querySelector('.op-section-rail');
      if (rail) observer.observe(rail);
      if (deck) Array.from(page.children).forEach(function (child) {
        if (child !== layer) observer.observe(child);
      });
    }
    if (deck) {
      deck.subscribe(function (slide) { if (slide === page) schedule(); }, true);
      deck.subscribeMode(function (on) { if (!on) schedule(); });
    }
    // Deeper changes that move content resize the page.
    if (root.MutationObserver) {
      new root.MutationObserver(function (records) {
        if (records.some(function (r) {
          return r.type === 'childList' ? r.target === page : r.target.parentElement === page && r.target.tagName === 'H2';
        })) schedule();
      }).observe(page, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-op-section-role'] });
    }
    // Reveals and the sidebar settle through transitions without resizing the page.
    document.addEventListener('transitionend', function (event) {
      var t = event.target;
      if (t === document.body || t.parentElement === page ||
        (t.classList && (t.classList.contains('op-sidebar') || t.classList.contains('op-section-rail')))) schedule();
    });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(schedule);
    return layout;
  }

  var layoutPage = null;
  OffPrint._sections = {
    layout: function () {
      if (!layoutPage) return false;
      layoutPage();
      return true;
    }
  };

  OffPrint.register('sections', function (site) {
    var page = document.querySelector('.op-page:not(.op-bubble-body)');
    if (!page) return;
    var key = OffPrint._pageKey(OffPrint._page);
    var entry = site.order.find(function (item) { return OffPrint._pageKey(item.href) === key; });
    var colors = entry?.sectionColors || site.sectionColors;
    var defaultColor = roleColor(colors.roles, entry?.sectionRole, colors.default);
    var deck = OffPrint._presentation;
    var slides = deck?.stage ? deck.slides : OffPrint._boot?.pageMode === 'presentation' ? OffPrint._deckSlides(document, page) : [];
    var layouts = (slides.length ? slides : [page]).map(function (container) {
      return setup(container, deck, colors, defaultColor);
    });
    layoutPage = function () { layouts.forEach(function (layout) { layout(); }); };
  });
})(typeof window !== 'undefined' ? window : globalThis);
