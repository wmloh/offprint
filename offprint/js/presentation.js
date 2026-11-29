(function (root) {
  'use strict';

  var OP = root.OffPrint;
  var boot = OP._boot;
  var doc = root.document;
  var html = doc.documentElement;
  var WIDTH = 1920;
  var HEIGHT = 1080;
  var DETAIL = '[data-op-slide-detail]';
  var TOP_LAYER = ':popover-open, dialog:modal';
  var BUILD = '[data-op-slide-build]';
  var INACTIVE = 'data-op-slide-inactive';
  var UNREVEALED = 'data-op-slide-unrevealed';
  var LEAVING = 'data-op-slide-leaving';
  var INERT = 'data-op-slide-inert';
  var MOTION = { slide: 220, enter: 190, exit: 130, stagger: 45, maxDelay: 180, easing: 'ease-out' };
  var PLAYBACK = '.op-anim, [data-op-chart-playback]';
  var WIDGET = 'a[href], button, summary, input, textarea, select, audio[controls], video[controls], ' +
    '[role="button"], [role="slider"], [role="tab"], [role="option"], [role="menuitem"], ' +
    '[role="checkbox"], [role="radio"], [role="switch"], [role="treeitem"], [role="gridcell"], ' +
    '[tabindex]:not([tabindex="-1"]), ' + DETAIL;
  var listeners = new Map();
  var animations = new Map();
  var stage;
  var chrome;
  var bar;
  var tools;
  var laserSurface;
  var slides = [];
  var records = new Map();
  var current;
  var build = 0;
  var exportFragment = '';
  var exportRoute = boot.presentationRoute;
  var trackPosition;
  var updateControls;
  var scale = 1;

  function fit() {
    var width = html.clientWidth || root.innerWidth;
    var height = html.clientHeight || root.innerHeight;
    scale = Math.min(width / WIDTH, height / HEIGHT, 1);
    var left = (width - WIDTH * scale) / 2 + 'px';
    var top = (height - HEIGHT * scale) / 2 + 'px';
    stage.style.setProperty('--op-slide-scale', scale);
    stage.style.setProperty('--op-slide-left', left);
    stage.style.setProperty('--op-slide-top', top);
    if (laserSurface) Object.assign(laserSurface.style, { left: left, top: top,
      width: WIDTH * scale + 'px', height: HEIGHT * scale + 'px' });
  }

  function scaleFor(el) {
    return stage?.contains(el) && !el.closest(TOP_LAYER) ? scale : 1;
  }

  function scrollRegion(el) {
    var region = el.parentElement?.closest(DETAIL);
    return region && stage?.contains(region) && !el.closest(TOP_LAYER) ? region : null;
  }

  function viewport(el) {
    var slide = el.closest('[data-op-slide]');
    if (!records.has(slide)) return null;
    var region = scrollRegion(el);
    var bounds = (region || slide).getBoundingClientRect();
    if (!region) return { top: bounds.top, height: bounds.height, scrolled: 0, remaining: 0 };
    var factor = scaleFor(region);
    return { top: bounds.top + region.clientTop * factor, height: region.clientHeight * factor,
      scrolled: region.scrollTop * factor, remaining: (region.scrollHeight - region.clientHeight - region.scrollTop) * factor };
  }

  function isHidden(el) {
    return !!el.closest('[' + INACTIVE + '], [' + UNREVEALED + ']');
  }

  function anchorVisible(el) {
    if (isHidden(el)) return false;
    var region = scrollRegion(el);
    if (!region) return true;
    var anchor = el.getBoundingClientRect();
    do {
      var bounds = region.getBoundingClientRect();
      if (anchor.bottom <= bounds.top || anchor.top >= bounds.bottom ||
          anchor.right <= bounds.left || anchor.left >= bounds.right) return false;
      region = scrollRegion(region);
    } while (region);
    return true;
  }

  function variant(el, attribute, choices) {
    var value = el.getAttribute(attribute);
    if (!value || choices.includes(value)) return value || choices[0];
    boot.report('slide-motion', 'presentation', el, 'Unknown ' + attribute + ' value "' + value + '".',
      'Choose ' + choices.join(', ') + '.', [attribute, value]);
    return choices[0];
  }

  function readSlide(slide, index) {
    var groups = new Map();
    slide.querySelectorAll(BUILD).forEach(function (item) {
      var key = item.getAttribute('data-op-slide-build');
      if (!key || /\s/.test(key) || item.parentElement.closest(BUILD)) {
        boot.report('slide-build', 'presentation', item, 'Invalid presentation build group.',
          'Give each build item a key without whitespace and place build items outside one another.', key);
        return;
      }
      if (!groups.has(key)) groups.set(key, { key: key, items: [],
        motion: variant(item, 'data-op-slide-reveal', ['rise', 'fade', 'stagger', 'none']) });
      groups.get(key).items.push(item);
    });
    return { slide: slide, index: index, groups: Array.from(groups.values()),
      title: OP._slideHeading(slide)?.textContent.trim() || slide.id,
      motion: variant(slide, 'data-op-slide-transition', ['fade', 'slide', 'none']) };
  }

  function conceal(el, attribute, hidden) {
    el.toggleAttribute(attribute, hidden);
    if (hidden && !el.inert) {
      el.setAttribute(INERT, '');
      el.inert = true;
    } else if (!hidden && el.hasAttribute(INERT)) {
      el.removeAttribute(INERT);
      el.inert = false;
    }
  }

  function animate(el, frames, duration, delay, leaving) {
    if (!el.animate) return;
    if (leaving) el.setAttribute(LEAVING, '');
    var animation = el.animate(frames, { duration: duration, delay: delay, fill: 'backwards', easing: MOTION.easing });
    function clear() {
      animation.onfinish = null;
      animation.cancel();
      if (leaving) el.removeAttribute(LEAVING);
      animations.delete(el);
    }
    animation.onfinish = clear;
    animations.set(el, clear);
  }

  function reveal(item, motion, order, hidden) {
    if (motion === 'none') return;
    var away = { opacity: 0 };
    var shown = { opacity: 1 };
    if (motion !== 'fade') {
      away.translate = '0 8px';
      shown.translate = 'none';
    }
    animate(item, hidden ? [shown, away] : [away, shown], hidden ? MOTION.exit : MOTION.enter,
      motion === 'stagger' && !hidden ? Math.min(order * MOTION.stagger, MOTION.maxDelay) : 0, hidden);
  }

  function pauseWithin(container) {
    OP._zoom?.closeWithin?.(container);
    var hosts = Array.from(container.querySelectorAll(PLAYBACK));
    if (container.matches(PLAYBACK)) hosts.unshift(container);
    hosts.forEach(function (host) { OP.sequence.get(host)?.pause?.(); });
    container.querySelectorAll('audio, video').forEach(function (media) { media.pause(); });
    if (container.matches('audio, video')) container.pause();
  }

  function focusTarget(target) {
    if (target.tabIndex < 0 && !target.hasAttribute('tabindex')) {
      target.tabIndex = -1;
      target.addEventListener('blur', function () { target.removeAttribute('tabindex'); }, { once: true });
    }
    target.focus({ preventScroll: true });
  }

  function setPosition(next, count, target, direction, focus) {
    var previous = current;
    var changedSlide = next !== previous;
    var changed = changedSlide || count !== build;
    var active = doc.activeElement;
    var hiding = [];
    if (changed) {
      animations.forEach(function (clear) { clear(); });
      conceal(next.slide, INACTIVE, false);
      next.groups.forEach(function (group, index) {
        group.items.forEach(function (item, order) {
          var hidden = index >= count;
          if (hidden === item.hasAttribute(UNREVEALED)) return;
          if (hidden) hiding.push({ item: item, motion: group.motion });
          else {
            conceal(item, UNREVEALED, false);
            if (direction && !changedSlide) reveal(item, group.motion, order, false);
          }
        });
      });
    }
    for (var parent = target.parentElement; parent && parent !== next.slide; parent = parent.parentElement) {
      if (parent.tagName === 'DETAILS' && !parent.querySelector('summary')?.contains(target)) parent.open = true;
    }
    OP._peekBubbles?.expose?.(target);
    if (focus) focusTarget(target);
    else if (doc.hasFocus?.() !== false) {
      if (changedSlide && previous?.slide.contains(active)) focusTarget(target);
      else if (hiding.some(function (entry) { return entry.item.contains(active); })) focusTarget(next.slide);
    }
    if (scrollRegion(target)) target.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    if (!changed) return;
    current = next;
    build = count;
    hiding.forEach(function (entry) {
      conceal(entry.item, UNREVEALED, true);
      pauseWithin(entry.item);
      if (direction && !changedSlide) reveal(entry.item, entry.motion, 0, true);
    });
    if (changedSlide && previous) {
      conceal(previous.slide, INACTIVE, true);
      pauseWithin(previous.slide);
      if (direction && next.motion !== 'none') {
        var from = { opacity: 1 };
        var away = { opacity: 0 };
        if (next.motion === 'slide') {
          from.translate = 'none';
          away.translate = -direction * 22 + 'px 0';
          animate(next.slide, [{ translate: direction * 22 + 'px 0' }, { translate: 'none' }], MOTION.slide, 0, false);
        }
        animate(previous.slide, [from, away], MOTION.slide, 0, true);
      }
    }
    updateControls?.();
    listeners.forEach(function (withBuilds, fn) {
      if (changedSlide || withBuilds) fn(next.slide);
    });
  }

  function recordFor(target) {
    return records.get(target.closest('[data-op-slide]'));
  }

  function minimumBuild(record, target) {
    return record.groups.findIndex(function (group) {
      return group.items.some(function (item) { return item.contains(target); });
    }) + 1;
  }

  function savePosition(href, next, count) {
    var state = { offprintPresentation: { slide: next.slide.id, build: next.groups[count - 1]?.key ?? null } };
    if (href && new URL(href, root.location.href).href !== root.location.href) {
      root.history.pushState(state, '', href);
      return;
    }
    var target = destination(root.location.hash);
    if (target && recordFor(target) === next && minimumBuild(next, target) > count) {
      href = '#' + encodeURIComponent(next.slide.id);
    }
    var saved = root.history.state?.offprintPresentation;
    if (!href && saved?.slide === state.offprintPresentation.slide && saved.build === state.offprintPresentation.build) return;
    root.history.replaceState(Object.assign({}, root.history.state, state), '', href);
  }

  function position() {
    return { slide: current.slide.id, build: current.groups[build - 1]?.key ?? null };
  }

  function buildCount(next, key) {
    return key === null ? 0 : next.groups.findIndex(function (group) { return group.key === key; }) + 1;
  }

  function visit(next, count, target, direction, focus, href) {
    count = Math.max(count, minimumBuild(next, target));
    if (!exportRoute) savePosition(href, next, count);
    setPosition(next, count, target, direction, focus);
    trackPosition?.('user');
    if (exportRoute) {
      var previous = exportFragment;
      var linked = destination(previous && '#' + encodeURIComponent(previous));
      if (href || (linked && recordFor(linked) === next && minimumBuild(next, linked) > count)) {
        exportFragment = next.slide.id;
      }
      exportRoute(position(), exportFragment, previous, !href);
    }
  }

  function step(direction) {
    var count = build + direction;
    if (count >= 0 && count <= current.groups.length) {
      visit(current, count, current.slide, direction, false);
      return;
    }
    var next = records.get(slides[current.index + direction]);
    if (next) visit(next, direction > 0 ? 0 : next.groups.length, next.slide, direction,
      doc.activeElement === doc.body && doc.hasFocus?.() !== false, '#' + encodeURIComponent(next.slide.id));
  }

  function destination(hash) {
    if (!hash) return slides[0] || null;
    var id = hash.slice(1);
    try { id = decodeURIComponent(id); } catch (error) { /* Keep the literal ID. */ }
    var target = doc.getElementById(id);
    return target && slides.includes(target.closest('[data-op-slide]')) ? target : null;
  }

  function sync() {
    var target = destination(root.location.hash);
    if (!target) return;
    var next = recordFor(target);
    var saved = root.history.state?.offprintPresentation;
    var count = saved?.slide === next.slide.id ? buildCount(next, saved.build) : 0;
    visit(next, count, target, 0, false);
  }

  function go(href) {
    if (!stage || exportRoute) return false;
    var url;
    try { url = new URL(href, root.location.href); } catch (error) { return false; }
    if (!url.href.includes('#') || url.href.split('#')[0] !== root.location.href.split('#')[0]) return false;
    var target = destination(url.hash);
    if (!target) return false;
    var next = recordFor(target);
    visit(next, next === current ? build : 0, target, Math.sign(next.index - current.index), true, url.href);
    return true;
  }

  function show(fragment, saved, focus) {
    if (!exportRoute || !current) return false;
    exportFragment = fragment;
    var target = fragment ? destination('#' + encodeURIComponent(fragment)) : current.slide;
    if (!target && fragment.toLowerCase() === 'top') target = slides[0];
    if (!target) return false;
    var next = recordFor(target);
    if (!fragment && saved) {
      target = destination('#' + encodeURIComponent(saved.slide)) || target;
      next = recordFor(target);
    }
    var count = saved?.slide === next.slide.id ? buildCount(next, saved.build) : next === current ? build : 0;
    setPosition(next, Math.max(count, minimumBuild(next, target)), target, 0, focus);
    trackPosition?.('user');
    exportRoute(position(), fragment, fragment, true);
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
    subscribe(schedule, true);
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

  function toolbarVisibility() {
    var edge = doc.createElement('div');
    edge.className = 'op-presentation-edge';
    edge.setAttribute('aria-hidden', 'true');
    chrome.insertBefore(edge, bar);
    chrome.addEventListener('pointerenter', function (event) {
      if (event.pointerType !== 'touch' && !event.buttons) chrome.setAttribute('data-op-toolbar-hover', '');
    });
    chrome.addEventListener('pointerleave', function (event) {
      if (event.pointerType !== 'touch') chrome.removeAttribute('data-op-toolbar-hover');
    });
    root.addEventListener('blur', function () { chrome.removeAttribute('data-op-toolbar-hover'); });

    function expand(open) {
      var label = open ? 'Hide presentation toolbar' : 'Show presentation toolbar';
      toggle.setAttribute('aria-expanded', String(open));
      toggle.setAttribute('aria-label', label);
      if (OP._tooltips) OP.util.hint(toggle, label);
    }

    var toggle = button(chrome, 'Show presentation toolbar', function () {
      var open = toggle.getAttribute('aria-expanded') === 'true';
      if (open && bar.contains(doc.activeElement)) toggle.focus({ preventScroll: true });
      expand(!open);
    }, OP._icons.toolbar);
    toggle.className = 'op-presentation-toggle';
    toggle.setAttribute('aria-controls', bar.id);
    chrome.insertBefore(toggle, bar);
    expand(false);
  }

  function shortcutOverlayOpen() {
    return OP._zoom?.isOpen() || OP._navigation?.drawer?.isOpen() ||
      !!doc.querySelector('dialog[open], [popover]:popover-open, .op-filter-menu, .op-tooltip.is-expanded');
  }

  function shortcutScope(event, target) {
    if (event.key === 'Tab' || shortcutOverlayOpen()) return null;
    if (chrome.contains(target)) {
      if (target.closest?.('select') || event.key === 'Enter' || event.key === ' ') return null;
    } else if (target?.closest?.(WIDGET) || (stage !== target && !stage.contains(target) && target !== doc.body && target !== html)) {
      return null;
    }
    return stage;
  }

  function navigationKeys() {
    var keys = OP.shortcuts.keys;
    return [keys('presentation.prev'), keys('presentation.next'),
      keys('presentation.cursor').concat(keys('presentation.laser'))];
  }

  function stepFromShell(direction) {
    if (!exportRoute || !current || (direction !== -1 && direction !== 1) || shortcutOverlayOpen()) return false;
    step(direction);
    return true;
  }

  function transport() {
    var group = doc.createElement('div');
    group.className = 'op-presentation-transport';
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', 'Slide navigation');
    bar.insertBefore(group, tools);
    var progress = doc.createElement('span');
    progress.className = 'op-presentation-progress';
    progress.setAttribute('role', 'status');
    var picker = doc.createElement('select');
    picker.setAttribute('aria-label', 'Go to slide');
    slides.forEach(function (slide, index) {
      var option = doc.createElement('option');
      option.value = slide.id;
      option.textContent = (index + 1) + '. ' + records.get(slide).title;
      picker.appendChild(option);
    });
    picker.addEventListener('change', function () {
      var next = records.get(doc.getElementById(picker.value));
      if (next && next !== current) visit(next, 0, next.slide, Math.sign(next.index - current.index), false,
        '#' + encodeURIComponent(next.slide.id));
    });
    var stepping = doc.createElement('div');
    stepping.className = 'op-presentation-stepping';
    group.append(picker, stepping);
    function stepControl(icon, label, keys, direction) {
      var action = function () { step(direction); };
      var el = button(stepping, label, action, OP._icons[icon]);
      var id = 'presentation.' + icon;
      OP.shortcuts.register({ id: id, key: keys, scope: shortcutScope, label: label, run: function (event) {
        if (!exportRoute || !event.repeat) action();
      } });
      OP._shortcutHint(el, id, label, !!OP._tooltips);
      return el;
    }
    var previous = stepControl('prev', 'Previous', ['ArrowLeft', 'PageUp'], -1);
    stepping.appendChild(progress);
    var next = stepControl('next', 'Next', ['ArrowRight', 'PageDown'], 1);
    updateControls = function () {
      var count = current.groups.length;
      previous.setAttribute('aria-disabled', String(!current.index && !build));
      next.setAttribute('aria-disabled', String(current.index === slides.length - 1 && build === count));
      progress.textContent = 'Slide ' + (current.index + 1) + ' of ' + slides.length +
        (count ? ' · Build ' + build + ' of ' + count : '');
      picker.value = current.slide.id;
    };
    updateControls();
  }

  function pointing(laserAPI) {
    laserSurface = doc.createElement('div');
    laserSurface.className = 'op-presentation-laser';
    laserSurface.setAttribute('aria-hidden', 'true');
    doc.body.insertBefore(laserSurface, chrome);
    fit();
    var laser = laserAPI.create(laserSurface);
    var selected = 'cursor';
    var zoomed = false;
    var buttons = {};
    function choose(tool) {
      selected = tool;
      buttons.cursor.setAttribute('aria-pressed', String(tool === 'cursor'));
      buttons.laser.setAttribute('aria-pressed', String(tool === 'laser'));
      laser.setEnabled(tool === 'laser' && !zoomed);
    }
    [['cursor', 'Cursor', '1'], ['laser', 'Laser', '3']].forEach(function ([tool, label, key]) {
      var action = function () { choose(tool); };
      var control = buttons[tool] = button(tools, label, action);
      var id = 'presentation.' + tool;
      OP.shortcuts.register({ id: id, key: key, scope: shortcutScope, label: label, exactShift: true, run: action });
      OP._shortcutHint(control, id, label, !!OP._tooltips);
    });
    choose('cursor');
    subscribe(laser.clear, true);
    OP._zoom?.subscribe(function (current) {
      zoomed = !!current;
      laser.setEnabled(selected === 'laser' && !zoomed);
    }, { immediate: true });
    doc.addEventListener('fullscreenchange', laser.clear);
    root.addEventListener('resize', laser.clear);
    root.addEventListener('blur', laser.clear);
  }

  function fullscreen() {
    if (!doc.fullscreenEnabled || !html.requestFullscreen) return;
    var status = doc.createElement('span');
    status.setAttribute('role', 'status');
    var control = button(tools, 'Fullscreen', async function () {
      status.textContent = '';
      try {
        if (doc.fullscreenElement) await doc.exitFullscreen();
        else await html.requestFullscreen();
      } catch (error) {
        status.textContent = 'Fullscreen unavailable';
        boot.report('presentation-fullscreen', 'presentation', control, 'Could not change fullscreen: ' + error.message,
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
      fit();
    });
    update();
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
    slides.forEach(function (slide, index) {
      var record = readSlide(slide, index);
      records.set(slide, record);
      conceal(slide, INACTIVE, true);
      record.groups.forEach(function (group) {
        group.items.forEach(function (item) { conceal(item, UNREVEALED, true); });
      });
      if (!slide.hasAttribute('aria-label') && !slide.hasAttribute('aria-labelledby')) {
        slide.setAttribute('aria-label', record.title);
      }
      slide.querySelectorAll(DETAIL).forEach(function (detail) {
        if (!detail.hasAttribute('tabindex')) detail.tabIndex = 0;
      });
    });
    chrome = doc.createElement('div');
    chrome.className = 'op-presentation-chrome';
    bar = doc.createElement('div');
    bar.id = 'op-presentation-toolbar';
    bar.className = 'op-presentation-bar';
    bar.setAttribute('role', 'group');
    bar.setAttribute('aria-label', 'Presentation controls');
    tools = doc.createElement('div');
    tools.className = 'op-presentation-actions';
    bar.appendChild(tools);
    chrome.appendChild(bar);
    doc.body.insertBefore(chrome, stage);
    html.classList.add('op-presentation');
    fit();
    root.addEventListener('resize', fit);
    if (!exportRoute) sync();
    if (!current) setPosition(records.get(slides[0]), 0, slides[0], 0, false);
  }

  function mount(laser) {
    if (!stage) return;
    if (!exportRoute) sync();
    toolbarVisibility();
    if (boot.enabled('search')) {
      var search = button(tools, 'Search', function (el) { OP._search.open(el); }, OP._search.icon);
      search.setAttribute('aria-haspopup', 'dialog');
      OP._shortcutHint(search, 'search.open', 'Search', !!OP._tooltips);
    }
    if (boot.enabled('theme')) {
      var theme = tools.appendChild(doc.createElement('button'));
      OP._theme.mount(theme);
      OP._theme.subscribe(function () {
        theme.removeAttribute('title');
        if (OP._tooltips) OP.util.hint(theme, theme.getAttribute('aria-label'));
      }, { immediate: true });
    }
    if (!exportRoute) fullscreen();
    var exportButton = boot.mountExport(tools, true);
    if (exportButton && OP._tooltips) OP.util.hint(exportButton, 'Export');
    transport();
    if (laser) pointing(laser);
    if (!exportRoute) {
      doc.addEventListener('click', followLink);
      root.addEventListener('hashchange', sync);
      root.addEventListener('popstate', sync);
    }
    trackPosition = OP._readerState?.watch('presentation', 'deck', position, function (saved) {
      if (!saved || typeof saved.slide !== 'string') return false;
      var next = records.get(doc.getElementById(saved.slide));
      if (!next) return false;
      var count = buildCount(next, saved.build);
      if (!count && saved.build !== null) return false;
      setPosition(next, count, next.slide, 0, false);
      return true;
    }, { order: 100 });
    watchOverflow();
  }

  function subscribe(fn, withBuilds) {
    listeners.set(fn, withBuilds);
    fn(current?.slide);
    return function () { listeners.delete(fn); };
  }

  OP._presentation = {
    prepare: prepare, mount: mount, go: go, show: show,
    navigationKeys: navigationKeys, stepFromShell: stepFromShell,
    get stage() { return stage; },
    get chrome() { return chrome; },
    get tools() { return tools; },
    get slides() { return slides.slice(); },
    isHidden: isHidden,
    scaleFor: scaleFor, scrollRegion: scrollRegion, viewport: viewport, anchorVisible: anchorVisible, subscribe: subscribe
  };
})(window);
