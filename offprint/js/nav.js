(function (root) {
  'use strict';

  var OffPrint = root.OffPrint;
  if (!OffPrint) {
    if (typeof console !== 'undefined') console.warn('[offprint] nav.js needs core.js loaded before it.');
    return;
  }

  var DRAWER = '(max-width: 860px), (any-hover: none)';
  var SPY_LINE = 0.3;
  var SVG = '<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" ' +
    'stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"';
  var MENU = SVG + ' width="18" height="18"><path d="M2.5 4h11M2.5 8h11M2.5 12h11"/></svg>';

  var WIDTH_KEY = 'offprint-nav-width';
  var WIDTH_MIN = 200;
  var WIDTH_MAX = 480;
  var WIDTH_SHARE = 0.4;
  var WIDTH_STEP = 16;

  var slugify = OffPrint.util.slug;
  var uniqueSlug = OffPrint.util.uniqueSlug;

  var pageKey = OffPrint._pageKey;

  function findCurrent(order, href) {
    var key = pageKey(href);
    if (key === null) return -1;
    for (var i = 0; i < order.length; i++) {
      if (pageKey(order[i].href) === key) return i;
    }
    return -1;
  }

  // The active heading is the last one above the spy line, or the last heading once the page is scrolled to the end.
  function pickActive(tops, line, atBottom) {
    if (!tops.length) return -1;
    if (atBottom) return tops.length - 1;
    var active = -1;
    for (var i = 0; i < tops.length && tops[i] <= line; i++) active = i;
    return active;
  }

  function sectionProgress(tops, index, line, end, atBottom) {
    if (index < 0) return 0;
    if (atBottom) return 1;
    var start = tops[index];
    var limit = index + 1 < tops.length ? tops[index + 1] : end;
    return limit > start ? Math.min(1, Math.max(0, (line - start) / (limit - start))) : 0;
  }

  function outlineSections(items) {
    var sections = items.filter(function (item) { return item.level === 1 && item.id; });
    return sections.length > 1 ? sections : [];
  }

  function clampWidth(width, viewport) {
    var max = Math.max(WIDTH_MIN, Math.min(WIDTH_MAX, Math.round(viewport * WIDTH_SHARE)));
    return Math.round(Math.min(max, Math.max(WIDTH_MIN, width)));
  }

  function make(tag, className, text) {
    var el = document.createElement(tag);
    if (className) el.className = className;
    if (text != null) el.textContent = text;
    return el;
  }

  function collectHeadings(scope) {
    var used = new Set(OffPrint._all('[id]').map(function (el) { return el.id; }));
    var headings = OffPrint._all('h1, h2, h3', scope).filter(function (h) {
      return !h.closest('.op-sidebar') && !OffPrint._component.closestFlag(h, 'no-outline', 'navigation');
    });
    // Keep generated h2 and h3 anchors compatible with existing links and search indexes.
    headings.forEach(function (h) {
      if (!h.id && h.tagName !== 'H1') h.id = uniqueSlug(slugify(h.textContent), used);
    });
    return headings.map(function (h) {
      if (!h.id) h.id = uniqueSlug(slugify(h.textContent), used);
      return { level: Number(h.tagName[1]), id: h.id, text: h.textContent.trim(), el: h };
    });
  }

  function headingUrl(href, id) {
    return String(href).split('#')[0] + '#' + encodeURIComponent(id);
  }

  function renderOutline(sections, href, links) {
    var list = make('ul', 'op-outline');
    sections.forEach(function (section) {
      var li = make('li', 'op-outline-item');
      var link = make('a', 'op-outline-link', section.text);
      link.href = headingUrl(href, section.id);
      if (links) links[section.id] = link;
      li.appendChild(link);
      list.appendChild(li);
    });
    return list;
  }

  var motions = new WeakMap();

  function slide(list, open, animate) {
    OffPrint._reading.slide(list, open, motions, {
      collapsed: list.hidden, animate: animate,
      expand: function () { list.hidden = false; },
      settle: function () { list.hidden = !open; }
    });
  }

  function disclosure(caret, list, open, changed) {
    function render(animate) {
      caret.setAttribute('aria-expanded', String(open));
      slide(list, open, animate);
    }

    function toggle() {
      open = !open;
      if (changed) changed(open);
      render(true);
    }

    caret.addEventListener('click', toggle);
    render(false);
    return toggle;
  }

  function pageCaret(title, box, ctx) {
    var caret = make('button', 'op-nav-caret');
    caret.type = 'button';
    caret.innerHTML = OffPrint._reading.outlineCaret;
    caret.setAttribute('aria-label', 'Toggle ' + title);
    box.id = 'op-nav-group-' + (++ctx.groups);
    caret.setAttribute('aria-controls', box.id);
    return caret;
  }

  function pageDisclosure(caret, entry, ctx, open) {
    var key = entry.key;
    return disclosure(caret, entry.box, ctx.groupsOpen[key] ?? open, function (value) {
      ctx.groupsOpen[key] = value;
    });
  }

  function renderPages(pages, ctx, prefix) {
    var list = make('ul', 'op-nav-list');
    var found = false;
    pages.forEach(function (page, index) {
      var li = make('li', 'op-nav-item');
      var row = make('div', 'op-nav-row');
      var isCurrent = page === ctx.current;
      var outline = isCurrent && ctx.outline;
      var key = prefix + index;
      var sub = page.pages.length ? renderPages(page.pages, ctx, key + '.') : null;
      var entry = { page: page, li: li, row: row, box: null, key: key, outline: outline };
      var label;

      if (page.href) {
        label = make('a', 'op-nav-link', page.title);
        label.href = page.href;
        ctx.entries.set(pageKey(page.href), entry);
        if (isCurrent) label.setAttribute('aria-current', 'page');
        else ctx.others.push(entry);
      } else {
        label = make(sub ? 'button' : 'span', 'op-nav-label', page.title);
        if (sub) label.type = 'button';
      }

      if (sub || outline) {
        entry.box = make('div', 'op-nav-group');
        if (outline) entry.box.appendChild(outline);
        if (sub) entry.box.appendChild(sub.list);
        var caret = pageCaret(page.title, entry.box, ctx);
        var toggle = pageDisclosure(caret, entry, ctx, !page.collapsed || isCurrent || sub?.found);
        if (!page.href) {
          li.classList.add('op-nav-page-group');
          label.addEventListener('click', toggle);
        }
        row.appendChild(caret);
      } else {
        row.appendChild(make('span', 'op-nav-caret-space'));
      }

      row.appendChild(label);
      li.appendChild(row);
      if (entry.box) li.appendChild(entry.box);
      list.appendChild(li);
      found = found || isCurrent || sub && sub.found;
    });
    return { list: list, found: found };
  }

  // Another page's indexed headings become a collapsed outline under its entry.
  function attachOutline(entry, sections, ctx) {
    if (entry.outline) return;
    var items = outlineSections(sections).map(function (section) {
      return { id: section.id, text: section.title };
    });
    if (!items.length) return;
    var outline = entry.outline = renderOutline(items, entry.page.href);
    if (entry.box) {
      entry.box.insertBefore(outline, entry.box.firstChild);
      return;
    }
    entry.box = make('div', 'op-nav-group');
    entry.box.appendChild(outline);
    var caret = pageCaret(entry.page.title, entry.box, ctx);
    entry.row.replaceChild(caret, entry.row.querySelector('.op-nav-caret-space'));
    entry.li.appendChild(entry.box);
    pageDisclosure(caret, entry, ctx, false);
  }

  function outlineOthers(ctx, sidebar, restore) {
    var search = OffPrint._search;
    if (!ctx.others.length || !search || typeof search.pages !== 'function') return;
    search.pages(function (indexed) {
      if (!indexed) return;
      var keepPosition = restore && sidebar.scrollTop === restore.top;
      var byKey = {};
      indexed.forEach(function (page) { byKey[pageKey(page.href)] = page; });
      ctx.others.forEach(function (entry) {
        var page = byKey[pageKey(entry.page.href)];
        if (page) attachOutline(entry, page.outline, ctx);
      });
      if (keepPosition) restore.apply();
    });
  }

  function rememberSidebar(site, sidebar, ctx, arrival) {
    if (OffPrint._boot?.replaying) return;
    sidebar.addEventListener('click', function (event) {
      if (event.defaultPrevented || event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      var link = event.target.closest('a[href]');
      if (!link || link.target && link.target !== '_self' || link.hasAttribute('download')) return;
      var target = pageKey(link.href);
      var row = ctx.entries.get(target)?.row;
      if (target === pageKey(OffPrint._page) || !row) return;
      var offset = row.getBoundingClientRect().top - sidebar.getBoundingClientRect().top;
      try {
        root.sessionStorage.setItem('offprint-sidebar:' + site.base, JSON.stringify({
          href: link.href, at: Date.now(), top: sidebar.scrollTop, offset: offset, groups: ctx.groupsOpen
        }));
      } catch (error) { /* Navigation still works when storage is unavailable. */ }
    });
    if (!arrival) return;
    var row = ctx.entries.get(pageKey(OffPrint._page))?.row;
    var restore = {
      apply: function () {
        if (row?.getClientRects().length) {
          sidebar.scrollTop += row.getBoundingClientRect().top - sidebar.getBoundingClientRect().top - arrival.offset;
        } else {
          sidebar.scrollTop = arrival.top;
        }
        restore.top = sidebar.scrollTop;
      }
    };
    return restore;
  }

  function renderPager(main, order, index, floatingOnly) {
    if (index < 0 || OffPrint._component.closestFlag(main, 'no-pager', 'navigation')) return [];
    var prev = order[index - 1];
    var next = order[index + 1];
    var links = [];
    if (prev) links.push({ page: prev, rel: 'prev', label: 'Previous' });
    if (next) links.push({ page: next, rel: 'next', label: 'Next' });
    if (!links.length || floatingOnly) return links;
    var pager = make('nav', 'op-pager');
    pager.setAttribute('aria-label', 'Previous and next pages');
    links.forEach(function (entry) {
      var link = make('a', 'op-pager-link op-pager-' + entry.rel);
      link.href = entry.page.href;
      link.rel = entry.rel;
      link.appendChild(make('span', 'op-pager-dir', entry.label));
      link.appendChild(make('span', 'op-pager-title', entry.page.title));
      pager.appendChild(link);
    });
    main.appendChild(pager);
    return links;
  }

  function renderRail(headings) {
    var rail = make('nav', 'op-section-rail');
    rail.setAttribute('aria-label', 'Subsections on this page');
    var list = rail.appendChild(make('ol', 'op-section-list'));
    var entries = headings.map(function (heading, i) {
      var item = list.appendChild(make('li'));
      var link = item.appendChild(make('a', 'op-section-link'));
      link.href = '#' + encodeURIComponent(heading.id);
      link.setAttribute('aria-label', (i + 1) + '. ' + heading.text);
      var ring = link.appendChild(make('span', 'op-section-ring'));
      ring.setAttribute('aria-hidden', 'true');
      ring.innerHTML = '<svg viewBox="0 0 32 32" width="32" height="32" focusable="false">' +
        '<circle class="op-section-track" cx="16" cy="16" r="13.5"/>' +
        '<circle class="op-section-progress" cx="16" cy="16" r="13.5" pathLength="100" ' +
        'stroke-dasharray="100" stroke-dashoffset="100" transform="rotate(-90 16 16)"/></svg>';
      ring.appendChild(make('span', 'op-section-number', String(i + 1)));
      link.appendChild(make('span', 'op-section-name', heading.text));
      return { link: link, arc: ring.querySelector('.op-section-progress'), pct: 0 };
    });
    document.body.appendChild(rail);
    var active = -1;
    var visible = false;
    return {
      list: list,
      update: function (index, fraction) {
        if (!list.clientHeight) {
          visible = false;
          return;
        }
        if (index !== active) {
          if (active >= 0) entries[active].link.removeAttribute('aria-current');
          if (index >= 0) entries[index].link.setAttribute('aria-current', 'location');
        }
        if (index >= 0 && (index !== active || !visible) && !rail.matches(':hover, :focus-within')) {
          reveal(entries[index].link, list);
        }
        active = index;
        visible = true;
        entries.forEach(function (entry, i) {
          var pct = i < index ? 100 : i === index ? Math.round(100 * fraction) : 0;
          if (entry.pct === pct) return;
          entry.pct = pct;
          entry.arc.setAttribute('stroke-dashoffset', String(100 - pct));
        });
      }
    };
  }

  function reveal(link, box) {
    if (box.scrollHeight <= box.clientHeight) return;
    var r = link.getBoundingClientRect();
    var b = box.getBoundingClientRect();
    var pad = 48;
    if (r.top < b.top + pad) box.scrollTop -= b.top + pad - r.top;
    else if (r.bottom > b.bottom - pad) box.scrollTop += r.bottom - b.bottom + pad;
  }

  function spy(headings, links, sidebar, main, deck, infographic, restoring) {
    if (!headings.length) return;
    var active = null;

    function activate(link) {
      if (link === active) return;
      if (active) {
        active.classList.remove('is-active');
        active.removeAttribute('aria-current');
      }
      active = link;
      if (link) {
        link.classList.add('is-active');
        link.setAttribute('aria-current', 'location');
        if (!restoring && link.getClientRects().length) reveal(link, sidebar);
        restoring = false;
      }
    }

    if (infographic) {
      infographic.subscribe(function (canvas) { if (canvas) activate(links[canvas.id]); });
      return;
    }
    var rail = renderRail(headings);
    var sentinel = main.appendChild(make('div', 'op-outline-sentinel'));
    sentinel.setAttribute('aria-hidden', 'true');
    var section = null;
    var sectionLinks = headings.map(function (h) {
      if (h.level === 1) section = links[h.id] || null;
      return section;
    });
    var pending = false;

    function update() {
      pending = false;
      if (deck?.presenting) return;
      var height = root.innerHeight;
      var max = document.documentElement.scrollHeight - height;
      var remaining = Math.max(0, max - root.scrollY);
      var atBottom = max > 0 && remaining <= 2;
      // Near the end, follow the visible text below the usual reading line.
      var line = max > 0 ? Math.max(height * SPY_LINE, height - remaining) : height * SPY_LINE;
      var tops = headings.map(function (h) { return h.el.getBoundingClientRect().top; });
      var index = pickActive(tops, line, atBottom);
      rail.update(index, sectionProgress(tops, index, line, sentinel.getBoundingClientRect().top, atBottom));
      activate(index >= 0 ? sectionLinks[index] : null);
    }

    function schedule() {
      if (pending) return;
      pending = true;
      root.requestAnimationFrame(update);
    }

    root.addEventListener('scroll', schedule, { passive: true });
    root.addEventListener('resize', schedule);
    if (typeof root.ResizeObserver === 'function') {
      var observer = new root.ResizeObserver(schedule);
      observer.observe(main);
      observer.observe(rail.list);
    }
    deck?.subscribe(function (slide) {
      if (deck.presenting) activate(links[slide.id]);
      else schedule();
    });
    schedule();
  }

  function drawer(sidebar, deck) {
    var html = document.documentElement;
    var button = make('button', 'op-nav-toggle');
    var stageButton = deck && make('button', 'op-presentation-nav', 'Navigation');
    var backdrop = make('div', 'op-nav-backdrop');
    var narrow = root.matchMedia ? root.matchMedia(DRAWER) : null;

    if (!sidebar.id) sidebar.id = 'op-sidebar';
    if (!sidebar.hasAttribute('tabindex')) sidebar.tabIndex = -1;
    button.type = 'button';
    button.innerHTML = MENU;
    backdrop.setAttribute('aria-hidden', 'true');
    sidebar.parentNode.insertBefore(backdrop, sidebar.nextSibling);
    sidebar.parentNode.insertBefore(button, sidebar.nextSibling);
    if (stageButton) deck.tools.appendChild(stageButton);
    var buttons = stageButton ? [button, stageButton] : [button];
    buttons.forEach(function (control) {
      control.type = 'button';
      control.setAttribute('aria-controls', sidebar.id);
      control.addEventListener('click', function () { toggle(control, 'user'); });
    });
    var opener = button;
    var component = OffPrint._boot && OffPrint._component;
    var changes = component && component.signal('navigation', null, snapshot, { action: 'drawer' });

    function isOpen() {
      return html.classList.contains('op-nav-open');
    }

    function snapshot() { return Object.freeze({ open: isOpen() }); }

    function setOpen(open, moveFocus, origin) {
      var previous = snapshot();
      var changed = open !== isOpen();
      html.classList.toggle('op-nav-open', open);
      buttons.forEach(function (control) {
        control.setAttribute('aria-expanded', String(open));
        control.setAttribute('aria-label', open ? 'Close navigation' : 'Open navigation');
      });
      if (deck?.presenting && !html.hasAttribute('data-op-viewer-active')) sidebar.inert = !open;
      if (moveFocus && changed) {
        if (open) sidebar.focus({ preventScroll: true });
        else opener.focus();
      }
      if (changed && changes) changes.emit(snapshot(), previous, origin);
      return true;
    }

    // Another control, such as the control pill, can open the drawer and get focus back when it closes.
    function mutate(fn) { return component ? component.transaction(fn) : fn(); }
    function toggle(from, origin) {
      return mutate(function () {
        if (isOpen()) return setOpen(false, true, origin);
        opener = from || button;
        return setOpen(true, true, origin);
      });
    }
    function close(moveFocus, origin) {
      return mutate(function () { return setOpen(false, moveFocus, origin); });
    }

    function syncDrawer() {
      var stageDrawer = !!deck?.presenting && !html.hasAttribute('data-op-viewer-active');
      var on = stageDrawer || !!narrow?.matches;
      html.classList.toggle('op-has-drawer', on);
      if (deck) sidebar.inert = stageDrawer;
      close(false, 'init');
    }

    if (deck) deck.subscribeMode(syncDrawer);
    else syncDrawer();
    backdrop.addEventListener('click', function () { close(true, 'user'); });
    OffPrint.shortcuts.register({
      id: 'navigation.close-drawer', key: 'Escape', label: 'Close navigation drawer',
      scope: function () { return isOpen() && sidebar; },
      run: function () { close(true, 'user'); }
    });
    sidebar.addEventListener('click', function (event) {
      if (!event.defaultPrevented && isOpen() && event.target.closest('a[href]')) close(false, 'user');
    });
    narrow?.addEventListener('change', function () {
      if (!deck?.presenting) syncDrawer();
    });
    return {
      isOpen: isOpen,
      toggle: function (from) {
        var el = from == null || !component ? from : component.target(from, 'navigation', true);
        return from != null && !el ? false : toggle(el, 'api');
      },
      close: function () { return close(true, 'api'); },
      snapshot: snapshot,
      subscribe: changes && changes.subscribe,
      _toggleFromControl: function (from) {
        if (OffPrint._viewer?.toggleNavigation) return OffPrint._viewer.toggleNavigation();
        return toggle(from, 'user');
      },
      _refresh: syncDrawer
    };
  }

  function loadWidth() {
    if (OffPrint._boot?.replaying) return null;
    try {
      var value = parseFloat(root.localStorage.getItem(WIDTH_KEY));
      return isFinite(value) ? value : null;
    } catch (e) {
      return null;
    }
  }

  function saveWidth(value) {
    if (OffPrint._boot?.replaying) return;
    try {
      if (value === null) root.localStorage.removeItem(WIDTH_KEY);
      else root.localStorage.setItem(WIDTH_KEY, String(value));
    } catch (e) {
      // Storage can be blocked; the width then lasts only for this page view.
    }
  }

  function setWidth(width) {
    var style = document.documentElement.style;
    if (width === null) style.removeProperty('--op-sidebar-width');
    else style.setProperty('--op-sidebar-width', width + 'px');
  }

  // Restores the saved width before the first layout, so the page does not jump when nav.js initializes.
  if (typeof document !== 'undefined' && document.documentElement) {
    var savedWidth = loadWidth();
    if (savedWidth !== null) setWidth(clampWidth(savedWidth, root.innerWidth));
  }

  // A handle on the sidebar's right edge: drag or use arrow keys to resize, double-click to reset.
  function resizer(sidebar) {
    var html = document.documentElement;
    var handle = make('div', 'op-nav-resize');
    handle.tabIndex = 0;
    OffPrint.util.hint(handle, 'Drag to resize, double-click to reset');
    handle.setAttribute('role', 'separator');
    handle.setAttribute('aria-orientation', 'vertical');
    handle.setAttribute('aria-label', 'Resize navigation');
    handle.setAttribute('aria-controls', sidebar.id);
    handle.setAttribute('aria-valuemin', String(WIDTH_MIN));
    sidebar.parentNode.insertBefore(handle, sidebar.nextSibling);

    function sync() {
      handle.setAttribute('aria-valuemax', String(clampWidth(Infinity, root.innerWidth)));
      handle.setAttribute('aria-valuenow', String(Math.round(sidebar.getBoundingClientRect().width)));
    }

    function apply(width) {
      var value = clampWidth(width, root.innerWidth);
      setWidth(value);
      sync();
      return value;
    }

    // Modules that lay out around the sidebar, such as margin notes and bubbles, relayout on resize.
    function settled() {
      if (typeof root.Event === 'function') root.dispatchEvent(new root.Event('resize'));
    }

    handle.addEventListener('pointerdown', function (event) {
      if (event.button !== 0) return;
      event.preventDefault();
      var startX = event.clientX;
      var startWidth = sidebar.getBoundingClientRect().width;
      var width = startWidth;
      handle.setPointerCapture(event.pointerId);
      html.classList.add('op-nav-resizing');

      function move(e) {
        width = apply(startWidth + e.clientX - startX);
      }

      function end() {
        handle.removeEventListener('pointermove', move);
        handle.removeEventListener('pointerup', end);
        handle.removeEventListener('pointercancel', end);
        html.classList.remove('op-nav-resizing');
        saveWidth(width);
        settled();
      }

      handle.addEventListener('pointermove', move);
      handle.addEventListener('pointerup', end);
      handle.addEventListener('pointercancel', end);
    });

    handle.addEventListener('keydown', function (event) {
      var width = sidebar.getBoundingClientRect().width;
      if (event.key === 'ArrowLeft') width -= WIDTH_STEP;
      else if (event.key === 'ArrowRight') width += WIDTH_STEP;
      else if (event.key === 'Home') width = WIDTH_MIN;
      else if (event.key === 'End') width = Infinity;
      else return;
      event.preventDefault();
      saveWidth(apply(width));
      settled();
    });

    handle.addEventListener('dblclick', function () {
      setWidth(null);
      saveWidth(null);
      sync();
      settled();
    });

    root.addEventListener('resize', function () {
      var saved = loadWidth();
      if (saved !== null) apply(saved);
      else sync();
    });
    sync();
  }

  OffPrint._navigation = {
    slugify: slugify,
    uniqueSlug: uniqueSlug,
    pageKey: pageKey,
    findCurrent: findCurrent,
    pickActive: pickActive,
    sectionProgress: sectionProgress,
    outlineSections: outlineSections,
    clampWidth: clampWidth,
    headingUrl: headingUrl,
    drawer: null,
    pageLinks: []
  };

  OffPrint.register('nav', function (site) {
    var main = document.querySelector('.op-page') || document.querySelector('main') || document.body;
    var infographic = OffPrint._infographic?.stage ? OffPrint._infographic : null;
    var deck = !infographic && OffPrint._presentation?.stage ? OffPrint._presentation : null;
    var anchorHeadings = collectHeadings(main);
    var sections = infographic ? infographic.canvases.filter(function (canvas) {
      return !OffPrint._component.closestFlag(canvas, 'no-outline', 'navigation');
    }).map(function (canvas) {
      return { id: canvas.id, text: OffPrint._canvasTitle(canvas), el: canvas };
    }) : deck ? deck.slides.filter(function (slide) {
      return !OffPrint._component.closestFlag(slide, 'no-outline', 'navigation');
    }).map(function (slide) {
      return { id: slide.id, text: OffPrint._slideHeading(slide)?.textContent.trim() || slide.id, el: slide, level: 1 };
    }) : outlineSections(anchorHeadings);
    var hasTree = site.provided && site.pages.length > 0;
    var sidebar = document.querySelector('.op-sidebar');
    var index = hasTree ? findCurrent(site.order, OffPrint._page) : -1;
    var links = Object.create(null);
    var outline = sections.length > 1 ? renderOutline(sections, '', links) : null;
    var railHeadings = deck || infographic ? sections : anchorHeadings.filter(function (h) { return h.level < 3; });

    if (OffPrint._boot?.viewerToken) {
      OffPrint._navigation.pageLinks = renderPager(main, site.order, index, !!infographic);
      OffPrint._viewer?.mountPage(sections);
      if (deck && OffPrint._viewer) {
        var stageButton = deck.tools.appendChild(make('button', 'op-presentation-nav', 'Navigation'));
        stageButton.type = 'button';
        stageButton.addEventListener('click', OffPrint._viewer.toggleNavigation);
      }
      if (railHeadings.length && !infographic) spy(railHeadings, links, null, main, deck, null);
      return;
    }

    if (!hasTree && !outline && !sidebar) {
      if (railHeadings.length) spy(railHeadings, links, null, main, deck, infographic);
      return;
    }

    if (!sidebar) {
      sidebar = make('nav', 'op-sidebar');
      sidebar.setAttribute('aria-label', hasTree ? 'Site navigation' : 'Page outline');
      document.body.insertBefore(sidebar, document.body.firstChild);
    }
    var host = sidebar.querySelector('[data-op-nav]');
    if (!host) host = sidebar.appendChild(make('div'));
    host.classList.add('op-nav');
    host.textContent = '';

    var restore;
    var ctx;
    if (hasTree) {
      if (site.title) {
        var first = site.order[0];
        var title = make(first ? 'a' : 'div', 'op-nav-title', site.title);
        if (first) title.href = first.href;
        host.appendChild(title);
      }
      var arrival = OffPrint._boot?.sidebarArrival;
      var groupsOpen = Object.create(null);
      Object.entries(arrival?.groups || {}).forEach(function (pair) {
        if (typeof pair[1] === 'boolean') groupsOpen[pair[0]] = pair[1];
      });
      ctx = { current: site.order[index] || null, outline: outline, groups: 0, others: [],
        entries: new Map(), groupsOpen: groupsOpen };
      var pages = renderPages(site.pages, ctx, '');
      host.appendChild(pages.list);
      restore = rememberSidebar(site, sidebar, ctx, arrival);
      // Waits for search.js, which may load after nav.js, to register its index API.
      setTimeout(function () { outlineOthers(ctx, sidebar, restore); }, 0);
      if (pages.found) outline = null;
    }
    if (outline) {
      host.appendChild(make('div', 'op-nav-heading', deck ? 'Slides' : 'On this page'));
      host.appendChild(outline);
    }

    OffPrint._navigation.drawer = drawer(sidebar, deck);
    restore?.apply();
    spy(railHeadings, links, sidebar, main, deck, infographic, !!restore);
    OffPrint._navigation.pageLinks = renderPager(main, site.order, index, !!infographic);
    resizer(sidebar);
    if (ctx) OffPrint._viewer?.mountHost(sidebar, function (href, sections) {
      var entry = ctx.entries.get(pageKey(href));
      var scrollTop = sidebar.scrollTop;
      ctx.entries.forEach(function (item) {
        if (item === entry) item.row.lastChild.setAttribute('aria-current', 'page');
        else item.row.lastChild.removeAttribute('aria-current');
      });
      if (entry && sections) attachOutline(entry, sections, ctx);
      sidebar.scrollTop = scrollTop;
    });
  });
})(typeof window !== 'undefined' ? window : globalThis);
