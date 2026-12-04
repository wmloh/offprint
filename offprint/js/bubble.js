// Peek bubbles: every <details> in the page becomes a small tinted bubble showing its title. Near the viewport centre
// it grows in place, with a smooth animation, into a larger bubble holding the content; bubbles open at the same time
// each grow where they stand. The content is clear only while the pointer is over it (or focus is in it; a tap keeps
// it clear), and scrolling past the bubble shrinks it back, holding the text below it still.
(function (root) {
  'use strict';

  var OffPrint = root.OffPrint;
  if (!OffPrint) {
    if (typeof console !== 'undefined') console.warn('[offprint] bubble.js needs core.js loaded before it.');
    return;
  }

  // Fractions of the viewport height: a bubble opens once its centre rises above `open`, stays open while its top
  // is above `keep`, and collapses once its bottom passes above `passed`. At most MOST are open at once.
  var BAND = { open: 0.6, keep: 0.75, passed: 0.1 };
  var MOST = 3;
  var DURATION = 420;
  var EASE = 'cubic-bezier(0.2, 0.8, 0.2, 1)';
  var doc = root.document;
  var count = 0;
  var exposures = new WeakMap();

  // Indexes of the bubbles to show, in page order. Open ones keep a wider band so they do not flicker at the edge.
  // At most MOST are shown, preferring those nearest the viewport centre. `skip` marks dismissed bubbles.
  function pick(boxes, vh, open) {
    var chosen = [];
    boxes.forEach(function (b, i) {
      if (b.skip || (!b.requested && b.bottom < vh * BAND.passed)) return;
      var centre = (b.top + b.bottom) / 2;
      if (!b.requested && (open.indexOf(i) >= 0 ? b.top > vh * BAND.keep : centre > vh * BAND.open)) return;
      chosen.push({ index: i, dist: b.requested ? 0 : Math.abs(centre - vh / 2) });
    });
    return chosen.sort(function (a, b) { return a.dist - b.dist; }).slice(0, MOST)
      .map(function (c) { return c.index; }).sort(function (a, b) { return a - b; });
  }

  function make(tag, className) {
    var el = doc.createElement(tag);
    if (className) el.className = className;
    return el;
  }

  // A slide bubble keeps its sheet in the slide so builds and fragment links can find every descendant.
  function build(details, store) {
    var summary = details.querySelector(':scope > summary');
    var anchor = make('div', 'op-bubble');
    var title = make('span', 'op-bubble-title');
    var sheet = make('div', 'op-bubble-sheet');
    // op-page gives the content the page's typography and lets page modules (code, zoom) find it.
    var body = make('div', 'op-bubble-body op-page');

    Array.prototype.forEach.call(details.attributes, function (attr) {
      // data-op-reveal is dropped: reveal.js may already have chosen its targets, which would leave the bubble hidden.
      if (attr.name === 'open' || attr.name === 'data-op-reveal') return;
      if (attr.name === 'class') anchor.className += ' ' + attr.value;
      else anchor.setAttribute(attr.name, attr.value);
    });
    if (summary) {
      while (summary.firstChild) title.appendChild(summary.firstChild);
      summary.remove();
    } else title.textContent = 'Details';
    while (details.firstChild) body.appendChild(details.firstChild);

    sheet.id = 'op-bubble-' + (++count);
    anchor.setAttribute('role', 'button');
    anchor.tabIndex = 0;
    anchor.setAttribute('aria-expanded', 'false');
    anchor.setAttribute('aria-controls', sheet.id);
    anchor.appendChild(title);

    body.tabIndex = 0;
    sheet.appendChild(body);
    if (store) store.appendChild(sheet);
    else {
      anchor.classList.add('op-slide-bubble');
      anchor.appendChild(sheet);
    }

    details.replaceWith(anchor);
    return { anchor: anchor, sheet: sheet, body: body, open: false, dismissed: false, wantReveal: false, anim: null };
  }

  function rectOf(el) {
    var r = el.getBoundingClientRect();
    return { top: r.top, bottom: r.bottom, height: r.height };
  }

  function stop(b) {
    if (b.anim) b.anim.forEach(function (a) { a.cancel(); });
    b.anim = null;
  }

  // Grows or shrinks the bubble between two sizes: its width, and the sheet's height and opacity.
  function resize(b, width, height, opacity, done) {
    var opts = { duration: DURATION, easing: EASE };
    var anims = b.anim = [
      b.anchor.animate([{ width: width[0] + 'px' }, { width: width[1] + 'px' }], opts),
      b.sheet.animate([{ height: height[0] + 'px', opacity: opacity[0] }, { height: height[1] + 'px', opacity: opacity[1] }], opts)
    ];
    anims[1].onfinish = function () {
      if (b.anim !== anims) return;
      b.anim = null;
      done();
    };
    return anims;
  }

  // Keeps the text below a shrinking bubble still by scrolling with the change in its height, frame by frame.
  // Browser scroll anchoring is paused meanwhile so that it does not adjust a second time.
  var holding = 0;
  function scrollBy(region, distance) {
    if (region) region.scrollTop += distance;
    else root.scrollBy(0, distance);
  }

  function hold(b, region) {
    var html = doc.documentElement;
    var last = b.anchor.offsetHeight;
    var live = true;
    holding++;
    html.classList.add('op-bubble-holding');
    function step() {
      var h = b.anchor.offsetHeight;
      if (h !== last) scrollBy(region, h - last);
      last = h;
    }
    (function frame() {
      if (!live) return;
      step();
      root.requestAnimationFrame(frame);
    })();
    return function () {
      if (!live) return;
      step();
      live = false;
      if (--holding === 0) html.classList.remove('op-bubble-holding');
    };
  }

  function reveal(b, on) {
    b.anchor.classList.toggle('is-revealed', on !== false && b.open);
  }

  function setup(details, region, deck) {
    var store;
    if (!region) {
      store = make('div', 'op-bubble-store');
      store.setAttribute('aria-hidden', 'true');
      store.inert = true;
      doc.body.appendChild(store);
    }
    var initiallyOpen = details.map(function (el) { return el.open; });
    var bubbles = details.map(function (el) { return build(el, store); });
    var shown = [];
    var pending = false;

    // Ends a shrink's scroll hold at the bubble's current height, before its animation is cancelled.
    function unhold(b) {
      if (b.release) b.release();
      b.release = null;
    }

    function open(b, animate) {
      unhold(b);
      // Reopening mid-shrink grows from the current size.
      var from = b.anchor.offsetWidth;
      var fromHeight = b.anim ? b.sheet.offsetHeight : 0;
      var fromOpacity = b.anim ? parseFloat(root.getComputedStyle(b.sheet).opacity) || 0 : 0;
      stop(b);
      b.open = true;
      b.anchor.setAttribute('aria-expanded', 'true');
      if (store) b.anchor.appendChild(b.sheet);
      b.anchor.classList.add('is-open');
      if (animate && typeof b.anchor.animate === 'function') {
        resize(b, [from, b.anchor.offsetWidth], [fromHeight, b.sheet.offsetHeight], [fromOpacity, 1], function () {});
      }
      if (b.wantReveal) {
        b.wantReveal = false;
        reveal(b);
        b.body.focus({ preventScroll: true });
      }
    }

    function close(b, animate) {
      if (!b.open) return;
      var hadFocus = b.sheet.contains(doc.activeElement);
      b.open = false;
      b.requested = false;
      b.anchor.setAttribute('aria-expanded', 'false');
      reveal(b, false);
      var view = deck?.viewport(b.anchor);
      var top = view?.top || 0;
      var vh = view?.height ?? root.innerHeight;
      var bottom = rectOf(b.anchor).bottom - top;
      var from = [b.anchor.offsetWidth, b.sheet.offsetHeight, parseFloat(root.getComputedStyle(b.sheet).opacity)];
      var height = b.anchor.offsetHeight;
      stop(b);
      var settle = function () {
        b.anchor.classList.remove('is-open');
        if (store) store.appendChild(b.sheet);
      };
      // Measures the collapsed width; nothing is painted before the bubble is put back to shrink.
      settle();
      var to = b.anchor.offsetWidth;
      if (hadFocus) b.anchor.focus({ preventScroll: true });
      if (!animate || typeof b.anchor.animate !== 'function') {
        // When the bubble is above the viewport, keep the reader's place in the text.
        if (bottom <= 0) scrollBy(region, b.anchor.offsetHeight - height);
        return;
      }
      b.anchor.classList.add('is-open');
      if (store) b.anchor.appendChild(b.sheet);
      // Scrolled past: the bubble sits above the middle, so the text the reader is on stays put while it shrinks.
      if (bottom < vh / 2) b.release = hold(b, region);
      resize(b, [from[0], to], [from[1], 0], [isFinite(from[2]) ? from[2] : 1, 0], function () {
        settle();
        unhold(b);
      });
    }

    function update() {
      pending = false;
      if (region && !deck.anchorVisible(region)) return;
      var view = deck?.viewport(bubbles[0].anchor);
      var vh = view?.height ?? root.innerHeight;
      var boxes = bubbles.map(function (b) {
        var box = rectOf(b.anchor);
        if (view) {
          box.top -= view.top;
          box.bottom -= view.top;
          if (box.bottom <= 0 || box.top >= vh) b.requested = false;
          box.requested = b.requested;
        }
        // A dismissed bubble becomes a candidate again once it has left the band.
        if (b.dismissed && (box.bottom < vh * BAND.passed || box.top > vh * BAND.keep)) b.dismissed = false;
        box.skip = b.dismissed || deck?.isHidden(b.anchor);
        return box;
      });
      var next = pick(boxes, vh, shown);
      shown.forEach(function (i) { if (next.indexOf(i) < 0) close(bubbles[i], true); });
      next.forEach(function (i) { if (shown.indexOf(i) < 0) open(bubbles[i], true); });
      shown = next;
    }

    function schedule() {
      if (pending) return;
      pending = true;
      root.requestAnimationFrame(update);
    }

    function activate(b) {
      if (region) {
        exposures.get(b.sheet)();
        b.anchor.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      if (b.open) {
        reveal(b);
        b.body.focus({ preventScroll: true });
        return;
      }
      b.dismissed = false;
      b.wantReveal = true;
      b.anchor.scrollIntoView({ behavior: 'smooth', block: 'center' });
      schedule();
    }

    bubbles.forEach(function (b, i) {
      var sheet = b.sheet;
      if (region) {
        var expose = function () {
          b.dismissed = false;
          b.requested = true;
          if (!b.open) open(b, false);
          reveal(b);
          if (!shown.includes(i)) shown.push(i);
        };
        exposures.set(sheet, expose);
      }
      var show = function () { reveal(b); };
      sheet.addEventListener('pointerenter', show);
      sheet.addEventListener('pointerdown', show);
      sheet.addEventListener('focusin', show);
      // Touch fires pointerleave right after a tap, so a tapped bubble stays clear until it collapses.
      sheet.addEventListener('pointerleave', function (event) {
        if (event.pointerType !== 'touch') reveal(b, false);
      });
      sheet.addEventListener('focusout', function (event) {
        if (!sheet.contains(event.relatedTarget) && !sheet.matches(':hover')) reveal(b, false);
      });
      b.anchor.addEventListener('click', function (event) {
        if (sheet.contains(event.target)) return;
        activate(b);
      });
      b.anchor.addEventListener('keydown', function (event) {
        if (event.key === 'Escape' && b.open) {
          event.preventDefault();
          b.dismissed = true;
          close(b, true);
          shown = shown.filter(function (j) { return j !== i; });
          b.anchor.focus({ preventScroll: true });
          return;
        }
        if (event.target !== b.anchor || (event.key !== 'Enter' && event.key !== ' ')) return;
        event.preventDefault();
        activate(b);
      });
    });

    root.addEventListener('scroll', schedule, { capture: !!region, passive: true });
    root.addEventListener('resize', schedule);
    update();
    if (region) {
      bubbles.forEach(function (b, i) { if (initiallyOpen[i]) exposures.get(b.sheet)(); });
      deck.subscribe(schedule, true);
    }
  }

  OffPrint._peekBubbles = {
    pick: pick,
    band: Object.assign({}, BAND),
    most: MOST,
    expose: function (el) {
      var sheet = el.closest('.op-bubble-sheet');
      exposures.get(sheet)?.();
    }
  };

  OffPrint.register('bubble', function () {
    var page = doc.querySelector('.op-page') || doc.querySelector('main') || doc.body;
    var list = OffPrint._all('details', page).filter(function (el) {
      return !OffPrint._component.closestFlag(el, 'no-bubble', 'peek-bubbles') &&
        !el.parentElement.closest('details, .op-dropdown-panel');
    });
    if (!list.length) return;
    var deck = OffPrint._presentation;
    if (!deck?.stage) {
      setup(list);
      return;
    }
    var regions = new Map();
    list.forEach(function (el) {
      var region = deck.scrollRegion(el);
      if (!region || el.matches('[data-op-slide-group], [data-op-cell], [data-op-slide-detail], [data-op-reveal]')) return;
      if (!regions.has(region)) regions.set(region, []);
      regions.get(region).push(el);
    });
    regions.forEach(function (contents, region) { setup(contents, region, deck); });
  });
})(typeof window !== 'undefined' ? window : globalThis);
