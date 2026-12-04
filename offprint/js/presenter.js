// Private presenter window for source decks: current and next snapshots, elapsed time, and speaker notes read from a
// local Markdown file chosen in that window. The deck drives an about:blank popup it opened, so the popup shares the
// deck's origin under file://; only Previous and Next travel back to the deck.
(function (root) {
  'use strict';

  var OP = root.OffPrint;
  var WIDTH = 1920;
  var HEIGHT = 1080;
  var STATE = 'op-presenter-state';
  var session = null;

  function make(pdoc, tag, className, parent, text) {
    var el = pdoc.createElement(tag);
    if (className) el.className = className;
    if (text) el.textContent = text;
    if (parent) parent.appendChild(el);
    return el;
  }

  function formatTime(ms) {
    var total = Math.floor(Math.max(0, ms) / 1000);
    var h = Math.floor(total / 3600);
    var m = Math.floor(total / 60) % 60;
    var s = String(total % 60).padStart(2, '0');
    return h ? h + ':' + String(m).padStart(2, '0') + ':' + s : m + ':' + s;
  }

  // `## slide-id` starts a slide's notes and `### n` (1-based step) or `### group-key` (the step that first shows it)
  // the notes for one step; `#` titles are ignored.
  function parseNotes(text) {
    var slides = new Map();
    var target = null;
    var record = null;
    String(text).replace(/\r\n?/g, '\n').split('\n').forEach(function (line) {
      var heading = /^(#{1,3})[ \t]+(.*?)(?:[ \t]+#+)?[ \t]*$/.exec(line);
      if (heading && heading[1].length === 1) {
        record = target = null;
      } else if (heading && heading[1].length === 2) {
        var id = heading[2];
        record = slides.get(id) || { notes: [], steps: new Map() };
        slides.set(id, record);
        target = record.notes;
      } else if (heading && record) {
        var key = heading[2];
        if (!record.steps.has(key)) record.steps.set(key, []);
        target = record.steps.get(key);
      } else if (target) {
        target.push(line);
      }
    });
    return slides;
  }

  function stepOf(slide, key) {
    if (/^\d+$/.test(key)) return Number(key) >= 1 && Number(key) <= slide.steps ? Number(key) : 0;
    return slide.shows.get(key) || 0;
  }

  function unmatched(notes, slides) {
    var problems = [];
    var byId = new Map(slides.map(function (slide) { return [slide.id, slide]; }));
    notes.forEach(function (record, id) {
      var slide = byId.get(id);
      if (!slide) problems.push('No slide with ID “' + id + '”.');
      else record.steps.forEach(function (_, key) {
        if (!stepOf(slide, key)) problems.push('Slide “' + id + '” has no step “' + key + '”.');
      });
    });
    return problems;
  }

  function inline(pdoc, parent, text) {
    text.split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*\s][^*]*\*|_[^_\s][^_]*_)/).forEach(function (part, index) {
      if (!part) return;
      if (index % 2 === 0) parent.appendChild(pdoc.createTextNode(part));
      else if (part[0] === '`') make(pdoc, 'code', '', parent, part.slice(1, -1));
      else if (part[1] === '*') make(pdoc, 'strong', '', parent, part.slice(2, -2));
      else make(pdoc, 'em', '', parent, part.slice(1, -1));
    });
  }

  // Paragraphs, bullet and numbered lists, and simple inline emphasis, built as text nodes so notes never run as HTML.
  function renderBlocks(pdoc, parent, lines) {
    var paragraph = null;
    var list = null;
    lines.forEach(function (line) {
      var item = /^\s*(?:([-*+])|(\d+)[.)])\s+(.*)$/.exec(line);
      if (!line.trim()) {
        paragraph = list = null;
      } else if (item) {
        paragraph = null;
        var tag = item[1] ? 'ul' : 'ol';
        if (!list || list.tagName.toLowerCase() !== tag) list = make(pdoc, tag, '', parent);
        inline(pdoc, make(pdoc, 'li', '', list), item[3]);
      } else if (list && /^\s+/.test(line) && list.lastChild) {
        inline(pdoc, list.lastChild, ' ' + line.trim());
      } else {
        list = null;
        if (paragraph) paragraph.appendChild(pdoc.createTextNode(' '));
        else paragraph = make(pdoc, 'p', '', parent);
        inline(pdoc, paragraph, line.trim());
      }
    });
    return parent;
  }

  function hasText(lines) {
    return !!lines && lines.some(function (line) { return line.trim(); });
  }

  function readSaved(win, deckURL) {
    try {
      var saved = JSON.parse(win.document.getElementById(STATE)?.textContent || 'null');
      return saved && saved.deck === deckURL ? saved : null;
    } catch (error) {
      return null;
    }
  }

  function open(win, deck) {
    var doc = deck.document;
    var deckURL = String(root.location.href).split('#')[0];
    if (session && session.win === win && !win.closed && session.connected) {
      win.focus?.();
      return session;
    }
    session?.detach();
    var saved = readSaved(win, deckURL);
    var pdoc = win.document;
    if (typeof pdoc.open === 'function') {
      pdoc.open();
      pdoc.write('<!doctype html><html><head><meta charset="utf-8"></head><body></body></html>');
      pdoc.close();
    }
    var abort = new AbortController();
    var signal = abort.signal;
    var phtml = pdoc.documentElement;
    phtml.classList.add('op-presenter');
    pdoc.title = 'Presenter · ' + (doc.title || 'Deck');
    var base = make(pdoc, 'base', '', pdoc.head);
    base.setAttribute('href', deckURL);
    doc.querySelectorAll('link[href], style').forEach(function (node) {
      if (node.disabled || (node.tagName.toLowerCase() === 'link' && !/(^|\s)stylesheet(\s|$)/i.test(node.getAttribute('rel') || ''))) return;
      var copy;
      if (node.tagName.toLowerCase() === 'style') copy = make(pdoc, 'style', '', pdoc.head, node.textContent);
      else {
        copy = make(pdoc, 'link', '', pdoc.head);
        copy.setAttribute('rel', 'stylesheet');
        copy.setAttribute('href', node.href || new URL(node.getAttribute('href'), deckURL).href);
      }
      if (node.getAttribute('media')) copy.setAttribute('media', node.getAttribute('media'));
    });
    var own = make(pdoc, 'link', '', pdoc.head);
    own.setAttribute('rel', 'stylesheet');
    own.setAttribute('href', new URL('css/presenter.css', OP._boot.entryURL).href);
    own.addEventListener('load', layout, { signal: signal });
    var stateNode = make(pdoc, 'script', '', pdoc.head);
    stateNode.id = STATE;
    stateNode.setAttribute('type', 'application/json');

    var bar = make(pdoc, 'header', 'op-presenter-bar', pdoc.body);
    var position = make(pdoc, 'p', 'op-presenter-position', bar);
    position.setAttribute('role', 'status');
    var timer = make(pdoc, 'div', 'op-presenter-timer', bar);
    timer.setAttribute('role', 'group');
    timer.setAttribute('aria-label', 'Elapsed time');
    var clock = make(pdoc, 'span', 'op-presenter-clock', timer);
    clock.setAttribute('role', 'timer');
    var pause = action(timer, 'Pause', togglePause);
    action(timer, 'Reset', resetClock);
    var stepping = make(pdoc, 'div', 'op-presenter-stepping', bar);
    stepping.setAttribute('role', 'group');
    stepping.setAttribute('aria-label', 'Deck navigation');
    var previous = action(stepping, 'Previous', function () { forward(-1); }, OP._icons.prev);
    var next = action(stepping, 'Next', function () { forward(1); }, OP._icons.next);
    var notice = make(pdoc, 'p', 'op-presenter-notice', bar);
    notice.setAttribute('role', 'status');

    var layoutRoot = make(pdoc, 'main', 'op-presenter-layout', pdoc.body);
    var currentPane = pane('op-presenter-current', 'Current');
    var nextPane = pane('op-presenter-next', 'Next');
    var notesPane = make(pdoc, 'section', 'op-presenter-notes', layoutRoot);
    notesPane.setAttribute('aria-labelledby', 'op-presenter-notes-heading');
    var notesHead = make(pdoc, 'div', 'op-presenter-notes-head', notesPane);
    make(pdoc, 'h2', '', notesHead, 'Notes').id = 'op-presenter-notes-heading';
    var picker = make(pdoc, 'input', '', notesHead);
    picker.setAttribute('type', 'file');
    picker.setAttribute('accept', '.md,.markdown,.txt,text/markdown,text/plain');
    picker.hidden = true;
    action(notesHead, 'Choose notes file', function () { picker.click(); });
    var fileStatus = make(pdoc, 'p', 'op-presenter-file', notesPane);
    fileStatus.setAttribute('role', 'status');
    var problems = make(pdoc, 'ul', 'op-presenter-problems', notesPane);
    var notesBody = make(pdoc, 'div', 'op-presenter-notes-body', notesPane);

    var notes = new Map();
    var notesText = saved?.notes || '';
    var notesName = saved?.name || '';
    var started = saved ? Date.now() - (saved.elapsed || 0) : Date.now();
    var pausedAt = saved?.paused ? Date.now() : null;
    var ticking = win.setInterval(tick, 500);
    var snapshots = 0;

    function action(parent, label, run, icon) {
      var el = make(pdoc, 'button', '', parent);
      el.setAttribute('type', 'button');
      if (icon) el.innerHTML = icon;
      make(pdoc, 'span', '', el, label);
      el.addEventListener('click', run, { signal: signal });
      return el;
    }

    function pane(className, label) {
      var section = make(pdoc, 'section', className, layoutRoot);
      var heading = make(pdoc, 'h2', '', section, label);
      heading.id = className + '-heading';
      section.setAttribute('aria-labelledby', heading.id);
      var caption = make(pdoc, 'p', 'op-presenter-caption', section);
      var frame = make(pdoc, 'div', 'op-presenter-frame', section);
      return { caption: caption, frame: frame };
    }

    function elapsed() {
      return (pausedAt ?? Date.now()) - started;
    }

    function save() {
      stateNode.textContent = JSON.stringify({ deck: deckURL, notes: notesText, name: notesName,
        elapsed: elapsed(), paused: pausedAt !== null }).replace(/</g, '\\u003c');
    }

    function tick() {
      clock.textContent = formatTime(elapsed());
      save();
    }

    function togglePause() {
      if (pausedAt === null) pausedAt = Date.now();
      else {
        started += Date.now() - pausedAt;
        pausedAt = null;
      }
      pause.lastChild.textContent = pausedAt === null ? 'Pause' : 'Resume';
      pause.setAttribute('aria-pressed', String(pausedAt !== null));
      tick();
    }

    function resetClock() {
      started = Date.now();
      if (pausedAt !== null) pausedAt = started;
      tick();
    }

    function forward(direction) {
      if (!session?.connected) return;
      notice.textContent = deck.step(direction) ? '' : 'Close the open overlay in the deck window to continue.';
    }

    function loadNotes(text, name) {
      notesText = text;
      notesName = name;
      notes = parseNotes(text);
      var issues = unmatched(notes, deck.slides());
      problems.replaceChildren();
      issues.forEach(function (issue) { make(pdoc, 'li', '', problems, issue); });
      fileStatus.textContent = name ? 'Notes: ' + name + ' (' + notes.size + ' slide' + (notes.size === 1 ? '' : 's') + ')' : '';
      save();
      render();
    }

    picker.addEventListener('change', function () {
      var file = picker.files?.[0];
      if (!file) return;
      file.text().then(function (text) {
        loadNotes(text, file.name);
      }, function () {
        fileStatus.textContent = 'Could not read ' + file.name + '. Choose the file again.';
      });
      picker.value = '';
    }, { signal: signal });

    function syncTheme() {
      ['lang', 'dir', 'data-op-theme', 'style'].forEach(function (name) {
        var value = doc.documentElement.getAttribute(name);
        if (value === null) phtml.removeAttribute(name);
        else phtml.setAttribute(name, value);
      });
    }

    function snapshot(frame, slide, step) {
      var host = make(pdoc, 'main', '');
      var source = deck.stage();
      host.className = source.className;
      host.classList.add('op-presenter-stage');
      if (source.getAttribute('style')) host.setAttribute('style', source.getAttribute('style'));
      ['--op-slide-scale', '--op-slide-left', '--op-slide-top'].forEach(function (name) { host.style.removeProperty(name); });
      OP._pinTheme(host, slide.slide.parentElement);
      // Paint before sanitizing so the clone still mirrors the live slide's element order.
      var clone = OP._prepareClone(deck.paint(slide.slide.cloneNode(true), slide.index, step), '');
      clone.querySelectorAll('.op-chart-await').forEach(function (el) { el.classList.remove('op-chart-await'); });
      var from = slide.slide.querySelectorAll('canvas');
      clone.querySelectorAll('canvas').forEach(function (canvas, index) {
        try { canvas.getContext('2d').drawImage(from[index], 0, 0); } catch (error) { /* Leave a blank canvas. */ }
      });
      host.appendChild(clone);
      frame.replaceChildren(host);
      snapshots++;
    }

    function layout() {
      [currentPane, nextPane].forEach(function (entry) {
        var host = entry.frame.children[0];
        var width = entry.frame.clientWidth;
        if (host && width) host.style.setProperty('--op-presenter-scale', String(width / WIDTH));
      });
    }

    function stepLabel(slide, step) {
      return slide.steps ? 'Step ' + step + ' of ' + slide.steps : 'No steps';
    }

    function renderNotes(slide, step) {
      notesBody.replaceChildren();
      var record = notes.get(slide.id);
      if (!notes.size) {
        make(pdoc, 'p', 'op-presenter-empty', notesBody, notesName ? 'No notes in this file.' :
          'Choose a Markdown file with a “## slide-id” heading for each slide.');
        return;
      }
      if (!record || (!hasText(record.notes) && !Array.from(record.steps.values()).some(hasText))) {
        make(pdoc, 'p', 'op-presenter-empty', notesBody, 'No notes for this slide.');
        return;
      }
      if (hasText(record.notes)) renderBlocks(pdoc, make(pdoc, 'div', 'op-presenter-slide-notes', notesBody), record.notes);
      var blocks = [];
      record.steps.forEach(function (lines, key) {
        var order = stepOf(slide, key);
        if (order && hasText(lines)) blocks.push({ key: key, order: order, lines: lines });
      });
      blocks.sort(function (a, b) { return a.order - b.order; }).forEach(function (entry) {
        var order = entry.order;
        var state = order < step ? 'Shown' : order === step ? 'Now' : order === step + 1 ? 'Next' : 'Later';
        var block = make(pdoc, 'section', 'op-presenter-build is-' + state.toLowerCase(), notesBody);
        make(pdoc, 'h3', '', block, state + ' · Step ' + order + (/^\d+$/.test(entry.key) ? '' : ' (' + entry.key + ')'));
        renderBlocks(pdoc, block, entry.lines);
      });
    }

    function render() {
      if (win.closed) {
        session?.detach();
        return;
      }
      var slides = deck.slides();
      var at = deck.position();
      var slide = slides[at.index];
      syncTheme();
      position.textContent = 'Slide ' + (at.index + 1) + ' of ' + slides.length + ' · ' + slide.title +
        (slide.steps ? ' · ' + stepLabel(slide, at.step) : '');
      currentPane.caption.textContent = (at.index + 1) + '. ' + slide.title +
        (slide.steps ? ' · ' + stepLabel(slide, at.step) : '');
      snapshot(currentPane.frame, slide, at.step);
      var upcoming = at.step < slide.steps ? { slide: slide, step: at.step + 1 } :
        slides[at.index + 1] ? { slide: slides[at.index + 1], step: 0 } : null;
      if (!upcoming) {
        nextPane.caption.textContent = 'End of deck';
        nextPane.frame.replaceChildren();
      } else if (upcoming.slide === slide) {
        var shown = Array.from(slide.shows).filter(function (entry) { return entry[1] === upcoming.step; })
          .map(function (entry) { return entry[0]; });
        nextPane.caption.textContent = 'Next step · ' + stepLabel(slide, upcoming.step) +
          (shown.length ? ' (' + shown.join(', ') + ')' : '');
        snapshot(nextPane.frame, slide, upcoming.step);
      } else {
        nextPane.caption.textContent = 'Next slide · ' + (at.index + 2) + '. ' + upcoming.slide.title;
        snapshot(nextPane.frame, upcoming.slide, 0);
      }
      previous.setAttribute('aria-disabled', String(!at.index && !at.step));
      next.setAttribute('aria-disabled', String(!upcoming));
      renderNotes(slide, at.step);
      layout();
    }

    pdoc.addEventListener('keydown', function (event) {
      var target = event.target;
      if (event.defaultPrevented || target?.closest?.('input, textarea, select, [contenteditable]')) return;
      var parts = OP._shortcutInput().event(event);
      var keys = deck.keys();
      var direction = keys[1].includes(parts[0]) ? 1 : keys[0].includes(parts[0]) ? -1 : 0;
      if (!direction || (target?.closest?.('button') && (event.key === 'Enter' || event.key === ' '))) return;
      event.preventDefault();
      forward(direction);
    }, { signal: signal });
    win.addEventListener('resize', layout, { signal: signal });
    win.addEventListener('pagehide', function () { session?.detach(); }, { signal: signal });

    var themeWatch = root.MutationObserver && new root.MutationObserver(syncTheme);
    themeWatch?.observe(doc.documentElement, { attributes: true, attributeFilter: ['data-op-theme', 'style', 'lang', 'dir'] });
    var unsubscribe = deck.subscribe(function () { if (session?.win === win) render(); }, true);
    function deckLeaving() {
      if (session?.win !== win) return;
      session.detach();
      notice.textContent = 'The deck window closed or reloaded. Choose Presenter in the deck to reconnect.';
      bar.querySelectorAll('button').forEach(function (el) { el.setAttribute('aria-disabled', 'true'); });
    }
    root.addEventListener('pagehide', deckLeaving);

    session = {
      win: win,
      connected: true,
      get snapshots() { return snapshots; },
      detach: function () {
        if (!this.connected) return;
        this.connected = false;
        save();
        unsubscribe();
        themeWatch?.disconnect();
        win.clearInterval(ticking);
        root.removeEventListener('pagehide', deckLeaving);
        abort.abort();
        if (session === this) session = null;
      }
    };
    pause.setAttribute('aria-pressed', String(pausedAt !== null));
    if (pausedAt !== null) pause.lastChild.textContent = 'Resume';
    loadNotes(notesText, notesName);
    tick();
    win.focus?.();
    return session;
  }

  OP._presenter = { open: open, parseNotes: parseNotes, formatTime: formatTime,
    get session() { return session; } };
})(window);
