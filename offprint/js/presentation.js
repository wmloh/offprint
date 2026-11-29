(function (root) {
  'use strict';

  var OP = root.OffPrint;
  var boot = OP._boot;
  var doc = root.document;
  var html = doc.documentElement;
  var WIDTH = 1920;
  var HEIGHT = 1080;
  var DETAIL = '[data-op-slide-detail]';
  var listeners = new Set();
  var stage;
  var chrome;
  var slides = [];
  var current;

  function fit() {
    var width = html.clientWidth || root.innerWidth;
    var height = html.clientHeight || root.innerHeight;
    var scale = Math.min(width / WIDTH, height / HEIGHT, 1);
    stage.style.setProperty('--op-slide-scale', scale);
    stage.style.setProperty('--op-slide-left', (width - WIDTH * scale) / 2 + 'px');
    stage.style.setProperty('--op-slide-top', (height - HEIGHT * scale) / 2 + 'px');
  }

  function select(slide) {
    if (slide === current) return;
    slides.forEach(function (item) {
      var inactive = item !== slide;
      item.toggleAttribute('data-op-slide-inactive', inactive);
      item.inert = inactive;
    });
    current = slide;
    listeners.forEach(function (fn) { fn(current); });
  }

  function destination(hash) {
    if (!hash) return slides[0] || null;
    var id = hash.slice(1);
    try { id = decodeURIComponent(id); } catch (error) { /* Keep the literal ID. */ }
    var target = doc.getElementById(id);
    return target && slides.includes(target.closest('[data-op-slide]')) ? target : null;
  }

  function show(target, focus) {
    var slide = target.closest('[data-op-slide]');
    var moveFocus = focus || (current !== slide && current?.contains(doc.activeElement));
    select(slide);
    for (var parent = target.parentElement; parent && parent !== slide; parent = parent.parentElement) {
      if (parent.tagName === 'DETAILS' && !parent.querySelector('summary')?.contains(target)) parent.open = true;
    }
    if (moveFocus && target.focus) {
      if (target.tabIndex < 0 && !target.hasAttribute('tabindex')) {
        target.tabIndex = -1;
        target.addEventListener('blur', function () { target.removeAttribute('tabindex'); }, { once: true });
      }
      target.focus({ preventScroll: true });
    }
    if (target.closest(DETAIL)) target.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  function sync() {
    var target = destination(root.location.hash);
    if (target) show(target, false);
  }

  function go(href) {
    if (!stage) return false;
    var url;
    try { url = new URL(href, root.location.href); } catch (error) { return false; }
    if (!url.href.includes('#') || url.href.split('#')[0] !== root.location.href.split('#')[0]) return false;
    var target = destination(url.hash);
    if (!target) return false;
    if (url.href !== root.location.href) root.history.pushState(null, '', url.href);
    show(target, true);
    return true;
  }

  function followLink(event) {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    var link = event.target.closest?.('a[href]');
    if (!link || link.hasAttribute('download')) return;
    var target = link.target || doc.querySelector('base[target]')?.target;
    if ((!target || target.toLowerCase() === '_self') && go(link.href)) event.preventDefault();
  }

  function watchOverflow() {
    function check() {
      pending = false;
      slides.forEach(function (slide) {
        if (slide.scrollWidth > slide.clientWidth + 1 || slide.scrollHeight > slide.clientHeight + 1) {
          boot.report('slide-overflow', 'presentation', slide, 'Slide "' + slide.id + '" exceeds the 1920 × 1080 canvas.',
            'Split the content across slides or use a bounded data-op-slide-detail region.');
        }
      });
    }
    var pending = false;
    function schedule() {
      if (pending) return;
      pending = true;
      root.requestAnimationFrame(check);
    }
    schedule();
    stage.addEventListener('load', schedule, true);
    stage.addEventListener('transitionend', schedule);
    doc.fonts?.ready.then(schedule);
    if (root.ResizeObserver) {
      var sizes = new root.ResizeObserver(schedule);
      slides.forEach(function (slide) {
        sizes.observe(slide);
        Array.from(slide.children).forEach(function (child) { sizes.observe(child); });
      });
    }
    if (root.MutationObserver) {
      new root.MutationObserver(schedule).observe(stage, { subtree: true, childList: true, characterData: true,
        attributes: true, attributeFilter: ['class', 'hidden', 'open', 'style'] });
    }
    root.addEventListener('resize', schedule);
  }

  function button(label, action) {
    var el = doc.createElement('button');
    el.type = 'button';
    el.textContent = label;
    el.addEventListener('click', function () { action(el); });
    return chrome.appendChild(el);
  }

  function fullscreen() {
    if (!doc.fullscreenEnabled || !html.requestFullscreen) return;
    var status = doc.createElement('span');
    status.setAttribute('role', 'status');
    var control = button('Fullscreen', async function () {
      status.textContent = '';
      try {
        if (doc.fullscreenElement) await doc.exitFullscreen();
        else await html.requestFullscreen();
      } catch (error) {
        status.textContent = 'Fullscreen unavailable';
        boot.report('presentation-fullscreen', 'presentation', control, 'Could not change fullscreen: ' + error.message,
          'Check the browser’s fullscreen settings.');
      }
    });
    chrome.appendChild(status);
    doc.addEventListener('fullscreenchange', function () {
      control.textContent = doc.fullscreenElement ? 'Exit fullscreen' : 'Fullscreen';
      fit();
    });
  }

  function prepare() {
    var page = doc.querySelector('.op-page');
    slides = OP._deckSlides(doc, page, function (target, message) {
      boot.report('slide-markup', 'presentation', target, message,
        'Use one main.op-page with direct section[data-op-slide] children and unique IDs.', message);
    });
    if (!slides.length) return;
    stage = page;
    OP._searchHeadingIds(doc, stage);
    stage.classList.add('op-presentation-stage');
    slides.forEach(function (slide) {
      var heading = OP._slideHeading(slide);
      if (heading && !slide.hasAttribute('aria-label') && !slide.hasAttribute('aria-labelledby')) {
        slide.setAttribute('aria-label', heading.textContent.trim());
      }
      slide.querySelectorAll(DETAIL).forEach(function (detail) {
        if (!detail.hasAttribute('tabindex')) detail.tabIndex = 0;
      });
    });
    chrome = doc.createElement('div');
    chrome.className = 'op-presentation-chrome';
    chrome.setAttribute('role', 'group');
    chrome.setAttribute('aria-label', 'Presentation controls');
    doc.body.insertBefore(chrome, stage);
    html.classList.add('op-presentation');
    fit();
    select(destination(root.location.hash)?.closest('[data-op-slide]') || slides[0]);
  }

  function mount() {
    if (!stage) return;
    sync();
    if (boot.enabled('search')) button('Search', function (el) { OP._search.open(el); });
    if (boot.enabled('theme')) {
      var theme = chrome.appendChild(doc.createElement('button'));
      OP._theme.mount(theme);
      OP._theme.subscribe(function () {
        theme.removeAttribute('title');
        if (OP._tooltips) OP.util.hint(theme, theme.getAttribute('aria-label'));
      }, { immediate: true });
    }
    fullscreen();
    boot.mountExport(chrome);
    doc.addEventListener('click', followLink);
    root.addEventListener('hashchange', sync);
    root.addEventListener('popstate', sync);
    root.addEventListener('resize', fit);
    watchOverflow();
  }

  OP._presentation = {
    prepare: prepare, mount: mount, go: go,
    get stage() { return stage; },
    get chrome() { return chrome; },
    get slides() { return slides.slice(); },
    subscribe: function (fn) { listeners.add(fn); fn(current); }
  };
})(window);
