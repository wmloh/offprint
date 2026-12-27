// S-key search palette over the manifest's pages, read from a search index loaded as a script global.
(function (root) {
  'use strict';

  var OffPrint = root.OffPrint;
  if (!OffPrint) {
    if (typeof console !== 'undefined') console.warn('[offprint] search.js needs core.js loaded before it.');
    return;
  }

  var LIMIT = 30;
  var TEXT_CAP = 4000;
  var SNIPPET = 140;
  var SKIP = 'script, style, template, noscript, nav, ' +
    'button:not(.op-step-panel button[data-op-key]), ' +
    'svg, canvas, select, textarea, [hidden], ' +
    '[aria-hidden="true"], .op-math, .katex, .op-sidebar, .op-controls, .op-tooltip, .op-note-ref, ' +
    '.op-sidenote-num, .op-code-bar';
  var BLOCK = /^(P|LI|DIV|SECTION|ARTICLE|ASIDE|BLOCKQUOTE|PRE|TABLE|TR|TD|TH|CAPTION|FIGURE|FIGCAPTION|DL|DT|DD|UL|OL|H[1-6]|BR|HR|HEADER|FOOTER|MAIN|DETAILS|SUMMARY|BUTTON)$/;
  var hasOwn = Object.prototype.hasOwnProperty;
  var component = OffPrint._component;

  function clean(text) {
    return String(text).replace(/\s+/g, ' ').trim();
  }

  function pageRoot(doc) {
    return doc.querySelector('.op-page') || doc.querySelector('main') || doc.body;
  }

  var TERMS = '[data-op-tip], [data-op-term]';

  // One inline tip or glossary-term use: { text, tip, tags, section } or { text, term, section }, keyed by the
  // underlined text (or data-op-term). Only running-text tips are glossary entries; tags are glossary tag keys.
  // Repeats on a page are recorded once.
  function noteTerm(el, section, list, seen) {
    var text = clean(el.textContent);
    var record = null;
    if (el.hasAttribute('data-op-tip')) {
      var tip = clean(el.getAttribute('data-op-tip'));
      if (text && tip && OffPrint._glossaryTip(el)) {
        record = { text: text, tip: tip, tags: OffPrint._tagKeys(el.getAttribute('data-op-tip-tags')), section: section };
      }
    } else {
      var name = el.getAttribute('data-op-term');
      var key = OffPrint._termKey(name && name.trim() ? name : text);
      if (text && key) record = { text: text, term: key, section: section };
    }
    if (!record) return;
    var id = JSON.stringify([record.text, record.tip || '', record.term || '', record.tags || [], section]);
    if (seen[id]) return;
    seen[id] = true;
    list.push(record);
  }

  function pageConfig(doc) {
    var config = doc.querySelector('script[data-op-page]');
    if (!config || config.getAttribute('type') !== 'application/json') return;
    try {
      return JSON.parse(config.textContent);
    } catch (error) { /* Invalid configuration is diagnosed by the entry. */ }
  }

  // Caption text without the generated number label.
  function captionText(caption) {
    var parts = [];
    (function walk(node) {
      node.childNodes.forEach(function (child) {
        if (child.nodeType === 3) parts.push(child.nodeValue);
        else if (child.nodeType === 1 && !child.matches('.op-label, ' + SKIP)) walk(child);
      });
    })(caption);
    return clean(parts.join(''));
  }

  // Numbered items with ids, for cross-page reference labels and previews: [{ id, label, text }]. Equation numbering
  // follows the page's options.references.equations, then the given or site value.
  function numberedRefs(doc, main, config, equations) {
    var option = config?.options?.references?.equations;
    if (option !== 'all' && option !== 'labeled') option = equations || OffPrint._site?.refs?.equations;
    var refs = [];
    OffPrint._numbered([main], option === 'all').forEach(function (item) {
      var el = item.el;
      if (!el.id || el.parentElement.closest(SKIP) || component.closestFlag(el, 'no-search', 'search')) return;
      var caption = item.kind === 'equation' ? null : OffPrint._ownCaption(el);
      refs.push({ id: el.id, label: item.label, text: caption ? captionText(caption) : '' });
    });
    return refs;
  }

  // Splits a page into its intro and h2/h3 sections of plain text, plus the inline tips and glossary terms used in
  // them, and the numbered items with ids. Headings without ids get the ids nav.js would give them, so index links
  // match the live page. options.equations is the site's references.equations value.
  function extract(doc, title, options) {
    var main = pageRoot(doc);
    var config = pageConfig(doc);
    var mode = config?.mode;
    var presentation = doc === root.document && OffPrint._presentation;
    var infographic = doc === root.document && OffPrint._infographic;
    var slideNodes = presentation?.stage === main ? presentation.slides :
      mode === 'presentation' ? OffPrint._deckSlides(doc, main) : [];
    var canvases = infographic?.stage === main ? infographic.canvases : mode === 'infographic' ?
      OffPrint._infographicCanvases(doc, main).map(function (item) { return item.canvas; }) : [];
    var slides = new Map(slideNodes.map(function (slide) {
      return [slide, OffPrint._slideHeading(slide)];
    }));
    var used = OffPrint._searchHeadingIds(doc, main);
    var h1 = main.querySelector('h1');
    var titleEl = doc.querySelector('title');
    var pageTitle = clean(title || (slides.size && titleEl?.textContent) || (h1 && h1.textContent) || (titleEl && titleEl.textContent) || '');
    var sections = [{ id: '', title: pageTitle, level: 1, text: '' }];
    var outline = [];
    if (component.closestFlag(main, 'no-search', 'search')) {
      return { title: pageTitle, sections: sections, terms: [], outline: outline, refs: [] };
    }
    function includeInOutline(node) {
      return !node.closest(SKIP) && !component.closestFlag(node, 'no-outline', 'search') &&
        !component.closestFlag(node, 'no-search', 'search');
    }
    slides.forEach(function (heading, slide) {
      if (!includeInOutline(slide)) return;
      outline.push({ id: slide.id, title: clean(heading?.textContent || slide.id), level: 1 });
    });
    canvases.forEach(function (canvas) {
      if (!includeInOutline(canvas)) return;
      outline.push({ id: canvas.id, title: clean(OffPrint._canvasTitle(canvas)), level: 1 });
    });
    if (!slides.size && !canvases.length) Array.prototype.forEach.call(main.querySelectorAll('h1, h2'), function (h) {
      if (!includeInOutline(h)) return;
      var text = clean(h.textContent);
      if (!text) return;
      if (!h.id) h.id = OffPrint.util.uniqueSlug(OffPrint.util.slug(h.textContent), used);
      outline.push({ id: h.id, title: text, level: Number(h.tagName[1]) });
    });
    var parts = [[]];
    var terms = [];
    var seen = {};
    var slideHeading;
    var walker = doc.createTreeWalker(main, 5, {
      acceptNode: function (node) {
        if (node.nodeType === 1) {
          if (node.matches(SKIP) || component.closestFlag(node, 'no-search', 'search') ||
            node === slideHeading || !slides.size && node === h1) return 2;
          if (slides.has(node)) {
            slideHeading = slides.get(node);
            sections.push({ id: node.id, title: clean(slideHeading?.textContent || node.id), level: 1, text: '' });
            parts.push([]);
          }
          if (/^H[23]$/.test(node.tagName) && node.id && !component.closestFlag(node, 'no-outline', 'search')) {
            sections.push({ id: node.id, title: clean(node.textContent), level: node.tagName === 'H2' ? 2 : 3, text: '' });
            parts.push([]);
            return 2;
          }
          if (node.matches(TERMS)) noteTerm(node, sections[sections.length - 1].id, terms, seen);
          if (BLOCK.test(node.tagName)) parts[parts.length - 1].push(' ');
          return 3;
        }
        return 1;
      }
    });
    while (walker.nextNode()) {
      var node = walker.currentNode;
      if (node.nodeType === 3) parts[parts.length - 1].push(node.nodeValue);
    }
    sections.forEach(function (section, i) {
      var text = clean(parts[i].join(''));
      section.text = text.length > TEXT_CAP ? text.slice(0, TEXT_CAP).replace(/\s+\S*$/, '') : text;
    });
    return { title: pageTitle, sections: sections.filter(function (s, i) { return i === 0 || s.title; }),
      terms: terms, outline: outline, refs: numberedRefs(doc, main, config, options && options.equations) };
  }

  function tokens(query) {
    var seen = {};
    return clean(query).toLowerCase().split(' ').filter(function (t) {
      if (!t || hasOwn.call(seen, t)) return false;
      seen[t] = true;
      return true;
    });
  }

  function wordStart(text, at) {
    return at === 0 || !/[\p{L}\p{N}]/u.test(text.charAt(at - 1));
  }

  // Score of one token in one field: a whole-word start beats a mid-word match.
  function fieldScore(text, token, weight) {
    var at = text.indexOf(token);
    if (at < 0) return 0;
    var best = wordStart(text, at) ? 2 : 1;
    while (best < 2 && (at = text.indexOf(token, at + 1)) >= 0) {
      if (wordStart(text, at)) best = 2;
    }
    return weight * best;
  }

  function count(text, token) {
    var n = 0;
    for (var at = text.indexOf(token); at >= 0 && n < 5; at = text.indexOf(token, at + token.length)) n++;
    return n;
  }

  // Ranks entries { page, title, text } for a query. Every token must appear somewhere; section titles weigh most,
  // then page titles, then body text (with a small bonus for repeats), plus a bonus when the whole query appears.
  function rank(entries, query, limit) {
    var words = tokens(query);
    if (!words.length) return [];
    var phrase = words.join(' ');
    var out = [];
    entries.forEach(function (entry, index) {
      var title = String(entry.title || '').toLowerCase();
      var page = String(entry.page || '').toLowerCase();
      var text = String(entry.text || '').toLowerCase();
      var score = 0;
      for (var i = 0; i < words.length; i++) {
        var w = words[i];
        var s = fieldScore(title, w, 10) + fieldScore(page, w, 3) + fieldScore(text, w, 1);
        if (!s) return;
        score += s + Math.min(count(text, w), 5) * 0.2;
      }
      if (words.length > 1) {
        if (title.indexOf(phrase) >= 0) score += 15;
        else if (text.indexOf(phrase) >= 0) score += 4;
      }
      if (title === phrase) score += 10;
      out.push({ entry: entry, score: score, index: index });
    });
    out.sort(function (a, b) { return b.score - a.score || a.index - b.index; });
    return out.slice(0, limit || LIMIT);
  }

  // Splits text into [{ text, hit }] pieces with every token occurrence marked.
  function highlight(text, words) {
    text = String(text);
    var lower = text.toLowerCase();
    var marks = [];
    words.forEach(function (w) {
      for (var at = lower.indexOf(w); at >= 0 && w; at = lower.indexOf(w, at + w.length)) marks.push([at, at + w.length]);
    });
    marks.sort(function (a, b) { return a[0] - b[0] || b[1] - a[1]; });
    var out = [];
    var pos = 0;
    marks.forEach(function (m) {
      if (m[1] <= pos) return;
      var start = Math.max(m[0], pos);
      if (start > pos) out.push({ text: text.slice(pos, start), hit: false });
      out.push({ text: text.slice(start, m[1]), hit: true });
      pos = m[1];
    });
    if (pos < text.length) out.push({ text: text.slice(pos), hit: false });
    return out;
  }

  // A window of body text around the first token match, cut at word boundaries.
  function snippet(text, words, size) {
    text = String(text || '');
    size = size || SNIPPET;
    if (text.length <= size) return text;
    var lower = text.toLowerCase();
    var at = -1;
    words.forEach(function (w) {
      var i = lower.indexOf(w);
      if (i >= 0 && (at < 0 || i < at)) at = i;
    });
    var start = at < 0 ? 0 : Math.max(0, at - Math.round(size / 3));
    var end = Math.min(text.length, start + size);
    start = Math.max(0, end - size);
    var piece = text.slice(start, end);
    if (start > 0) piece = '…' + piece.replace(/^\S*\s/, '');
    if (end < text.length) piece = piece.replace(/\s\S*$/, '') + '…';
    return piece;
  }

  function pageKey(href) {
    return String(href).split('#')[0].split('?')[0].replace(/\/index\.html?$/i, '/');
  }

  // Index loading -----------------------------------------------------------

  var waiting = null;
  var failed = false;

  function index() {
    var value = root.OffPrintSearch;
    if (!value || !Array.isArray(value.pages)) return null;
    if ((value.format !== undefined || value.version !== undefined) &&
        (value.format !== 'offprint-search' || value.version !== 1)) return null;
    return value;
  }

  function load(callback) {
    if (index() || failed) return callback(index());
    var site = OffPrint._site;
    var src = site && (site.assets ? site.assets.search.output : site.search);
    if (!src) return callback(null);
    if (waiting) return waiting.push(callback);
    waiting = [callback];
    var done = function () {
      if (!index()) {
        failed = true;
        if (OffPrint._boot) OffPrint._boot.report('search-index', 'search', src,
          'The search index did not load or did not register its pages.',
          'Regenerate the classic search index and check its path. Current-page search is still available.');
        else OffPrint._warnOnce('search-index', 'Search index "' + src + '" did not load or does not set window.OffPrintSearch.');
      }
      var list = waiting;
      waiting = null;
      list.forEach(function (fn) { fn(index()); });
    };
    if (OffPrint._boot) {
      OffPrint._boot.load(src).then(done);
      return;
    }
    var script = document.createElement('script');
    script.src = src;
    script.onload = done;
    script.onerror = done;
    document.head.appendChild(script);
  }

  function base() {
    var site = OffPrint._site || {};
    return site.searchBase || (site.provided ? site.base : root.location.href);
  }

  // Search entries: the live current page plus every other page in the index.
  function entries(data) {
    var here = pageKey(root.location.href);
    var site = OffPrint._site || {};
    var current = null;
    (site.order || []).forEach(function (page) {
      if (!current && page.href && pageKey(page.href) === here) current = page.title;
    });
    var out = [];
    var live = extract(document, current);
    live.sections.forEach(function (s) {
      out.push({ page: live.title, title: s.title, level: s.level, text: s.text,
        href: s.id ? '#' + encodeURIComponent(s.id) : '#', current: true });
    });
    if (!data) return out;
    data.pages.forEach(function (page) {
      var href = OffPrint._resolvePath(page.path, base());
      if (!href || pageKey(href) === here) return;
      (page.sections || []).forEach(function (s) {
        out.push({
          page: page.title,
          title: s.title || page.title,
          level: s.level || 1,
          text: s.text || '',
          href: s.id ? href.split('#')[0] + '#' + encodeURIComponent(s.id) : href,
          current: false
        });
      });
    });
    return out;
  }

  // Looks up the index section or numbered item for a URL, for previews of links to other pages:
  // callback({ page, title, text, label? }|null). label is set for numbered items.
  function find(href, callback) {
    load(function (data) {
      if (!data) return callback(null);
      var key = pageKey(href);
      var hash = String(href).split('#')[1] || '';
      try {
        hash = decodeURIComponent(hash);
      } catch (e) {
        // Keep the raw hash.
      }
      for (var i = 0; i < data.pages.length; i++) {
        var page = data.pages[i];
        var url = OffPrint._resolvePath(page.path, base());
        if (!url || pageKey(url) !== key) continue;
        var sections = page.sections || [];
        for (var j = 0; j < sections.length; j++) {
          if ((sections[j].id || '') === hash) {
            return callback({ page: page.title, title: sections[j].title || page.title, text: sections[j].text || '' });
          }
        }
        var refs = Array.isArray(page.refs) ? page.refs : [];
        for (var k = 0; k < refs.length; k++) {
          if (hash && refs[k].id === hash) {
            return callback({ page: page.title, title: refs[k].label, text: refs[k].text || '', label: refs[k].label });
          }
        }
        return callback({ page: page.title, title: page.title, text: sections.length ? sections[0].text || '' : '' });
      }
      callback(null);
    });
  }

  // Palette -----------------------------------------------------------------

  var ICON = '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false" fill="none" ' +
    'stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><circle cx="7" cy="7" r="4.5"/>' +
    '<path d="M10.5 10.5l3.5 3.5"/></svg>';
  var ui = null;

  function make(tag, className, text) {
    var el = document.createElement(tag);
    if (className) el.className = className;
    if (text != null) el.textContent = text;
    return el;
  }

  function marked(el, text, words) {
    highlight(text, words).forEach(function (piece) {
      el.appendChild(piece.hit ? make('mark', null, piece.text) : document.createTextNode(piece.text));
    });
    return el;
  }

  function build() {
    var dialog = make('dialog', 'op-search');
    dialog.setAttribute('aria-label', 'Search');
    var bar = make('div', 'op-search-bar');
    var icon = make('span', 'op-search-icon');
    icon.innerHTML = ICON;
    var input = make('input', 'op-search-input');
    input.type = 'search';
    input.autofocus = true;
    input.placeholder = 'Search pages and sections';
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.setAttribute('role', 'combobox');
    input.setAttribute('aria-expanded', 'true');
    input.setAttribute('aria-controls', 'op-search-results');
    input.setAttribute('aria-autocomplete', 'list');
    var list = make('ul', 'op-search-results');
    list.id = 'op-search-results';
    list.setAttribute('role', 'listbox');
    list.setAttribute('aria-label', 'Results');
    var status = make('div', 'op-search-status');
    status.setAttribute('aria-live', 'polite');
    var foot = make('div', 'op-search-foot');
    foot.innerHTML = '<span><kbd>↑</kbd><kbd>↓</kbd> move</span><span><kbd>Enter</kbd> open</span>';
    var closeButton = make('button', 'op-button op-search-close');
    closeButton.type = 'button';
    closeButton.textContent = 'Close';
    OffPrint._shortcutHint(closeButton, 'search.close', 'Close search');
    closeButton.addEventListener('click', close);
    foot.appendChild(closeButton);
    dialog.addEventListener('cancel', function (event) {
      if (!OffPrint.shortcuts.keys('search.close').includes('Escape')) event.preventDefault();
    });
    bar.appendChild(icon);
    bar.appendChild(input);
    dialog.appendChild(bar);
    dialog.appendChild(list);
    dialog.appendChild(status);
    dialog.appendChild(foot);
    document.body.appendChild(dialog);

    var state = { dialog: dialog, input: input, list: list, status: status, items: [], active: -1, data: null };

    input.addEventListener('input', function () { update(state); });
    input.addEventListener('keydown', function (event) {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        var n = state.items.length;
        if (n) select(state, (state.active + (event.key === 'ArrowDown' ? 1 : -1) + n) % n);
      } else if (event.key === 'Enter') {
        event.preventDefault();
        if (state.active >= 0) go(state, state.items[state.active]);
      }
    });
    dialog.addEventListener('click', function (event) {
      if (event.target === dialog) close();
    });
    // overscroll-behavior only contains scrollable lists; block the page behind the bar, footer, backdrop, or a short list.
    dialog.addEventListener('wheel', function (event) {
      if (event.ctrlKey || (list.contains(event.target) && list.scrollHeight > list.clientHeight)) return;
      event.preventDefault();
    }, { passive: false });
    dialog.addEventListener('close', function () {
      if (!dialog.open && state.opener && state.opener.focus && document.contains(state.opener)) {
        state.opener.focus({ preventScroll: true });
      }
    });
    return state;
  }

  function select(state, i) {
    state.active = i;
    Array.prototype.forEach.call(state.list.children, function (li, j) {
      li.setAttribute('aria-selected', String(j === i));
      if (j === i) {
        state.input.setAttribute('aria-activedescendant', li.id);
        li.scrollIntoView({ block: 'nearest' });
      }
    });
    if (i < 0) state.input.removeAttribute('aria-activedescendant');
  }

  function go(state, item) {
    close();
    if (item.current) {
      if (OffPrint._presentation?.go(item.href)) {
        state.opener = null;
        return;
      }
      var id = item.href.slice(1);
      var target = id ? document.getElementById(decodeURIComponent(id)) : null;
      if (target) {
        if (root.history && root.history.pushState) root.history.pushState(null, '', item.href);
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } else {
        root.scrollTo({ top: 0, behavior: 'smooth' });
      }
      return;
    }
    var exit = state.dialog.getAnimations && state.dialog.getAnimations().find(function (animation) {
      return animation.transitionProperty === 'opacity';
    });
    function navigate() {
      if (!OffPrint._viewer?.navigate?.(item.href)) root.location.href = item.href;
    }
    if (exit) exit.finished.then(navigate, navigate);
    else navigate();
  }

  // With an empty query, the palette lists the manifest's pages, or this page's sections without a manifest.
  function defaults(all) {
    var site = OffPrint._site || {};
    var here = pageKey(root.location.href);
    if (site.order && site.order.length) {
      return site.order.map(function (page) {
        var current = pageKey(page.href) === here;
        return { page: page.title, title: page.title, level: 1, text: '', href: current ? '#' : page.href, current: current };
      });
    }
    return all.filter(function (e) { return e.current; });
  }

  function update(state) {
    // Extracting the live page walks the whole document, so it happens once per opening, not per keystroke.
    var all = state.all || (state.all = entries(state.data));
    var query = state.input.value;
    var words = tokens(query);
    var shown = words.length ? rank(all, query).map(function (r) { return r.entry; }) : defaults(all);
    state.items = shown;
    state.list.textContent = '';
    shown.forEach(function (item, i) {
      var li = make('li', 'op-search-item');
      li.id = 'op-search-item-' + i;
      li.setAttribute('role', 'option');
      var head = make('div', 'op-search-title');
      if (item.level === 3) head.classList.add('is-sub');
      marked(head, item.title, words);
      var where = make('div', 'op-search-where', item.current ? (item.level > 1 ? 'This page · ' + item.page : 'This page') : item.page);
      li.appendChild(head);
      if (item.level > 1 || !item.current) li.appendChild(where);
      if (words.length && item.text) li.appendChild(marked(make('div', 'op-search-snippet'), snippet(item.text, words), words));
      li.addEventListener('mousemove', function () { if (state.active !== i) select(state, i); });
      li.addEventListener('click', function () { go(state, item); });
      state.list.appendChild(li);
    });
    select(state, shown.length ? 0 : -1);
    var scope = state.data ? '' : ' (this page only: no search index loaded)';
    state.status.textContent = words.length ?
      (shown.length ? shown.length + (shown.length === 1 ? ' result' : ' results') : 'No results') + scope : scope.trim();
    state.status.hidden = !state.status.textContent;
  }

  function open(opener) {
    if (opener != null) {
      opener = component.target(opener, 'search', true);
      if (!opener) return false;
    }
    if (!ui) ui = build();
    if (ui.dialog.open) return true;
    ui.opener = opener || document.activeElement;
    ui.all = null;
    ui.dialog.showModal();
    ui.input.select();
    update(ui);
    load(function (data) {
      if (ui.data === data) return;
      ui.data = data;
      ui.all = null;
      if (ui.dialog.open) update(ui);
    });
    return true;
  }

  function close() {
    if (ui && ui.dialog.open) ui.dialog.close();
    return true;
  }

  function toggle(opener) {
    return ui && ui.dialog.open ? close() : open(opener);
  }

  // Indexed pages with resolved URLs, for other modules such as the sidebar and glossary:
  // callback([{ href, title, sections, terms }]|null). `terms` is null for an index built before terms were recorded.
  function pages(callback) {
    load(function (data) {
      if (!data) return callback(null);
      callback(data.pages.map(function (page) {
        return {
          href: OffPrint._resolvePath(page.path, base()),
          title: page.title,
          sections: page.sections || [],
          outline: page.outline || page.sections || [],
          terms: Array.isArray(page.terms) ? page.terms : null
        };
      }).filter(function (page) { return page.href; }));
    });
  }

  OffPrint._search = {
    extract: extract,
    tokens: tokens,
    rank: rank,
    highlight: highlight,
    snippet: snippet,
    load: load,
    find: find,
    pages: pages,
    open: open,
    close: close,
    toggle: toggle,
    icon: ICON
  };

  OffPrint.register('search', function () {
    OffPrint.shortcuts.register({ id: 'search.open', key: 's', label: 'Open search', run: function () { open(); } });
    OffPrint.shortcuts.register({
      id: 'search.close', key: 'Escape', label: 'Close search', editable: true,
      scope: function () { return ui && ui.dialog.open ? ui.dialog : null; },
      run: close
    });
  });
})(typeof window !== 'undefined' ? window : globalThis);
