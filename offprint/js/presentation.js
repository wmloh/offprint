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
  var TARGET_ATTRIBUTES = [['data-op-slide-group', true], ['data-op-cell', false]];
  var TARGETS = TARGET_ATTRIBUTES.map(function (entry) { return '[' + entry[0] + ']'; }).join(', ');
  var VERBS = ['show', 'hide', 'dim', 'focus', 'zoom'];
  var INACTIVE = 'data-op-slide-inactive';
  var UNREVEALED = 'data-op-slide-unrevealed';
  var LEAVING = 'data-op-slide-leaving';
  var INERT = 'data-op-slide-inert';
  var DIM = 'data-op-slide-dim';
  var BACKDROP = 'data-op-slide-backdrop';
  var FOCUS = 'data-op-slide-focus';
  var ZOOM = 'data-op-slide-zoom';
  var EMPHASIS_PATH = 'data-op-slide-emphasis-path';
  var SPOTLIGHT = 'data-op-slide-spotlight';
  var EASED = 'data-op-slide-eased';
  var MEASURE = 'data-op-slide-measure';
  var EMPHASIS = [FOCUS, ZOOM, EMPHASIS_PATH, BACKDROP];
  var AUTHORED = ['data-op-slide', 'data-op-slide-group', 'data-op-slide-steps', 'data-op-slide-transition', 'data-op-slide-reveal',
    'data-op-slide-detail', 'data-op-slide-layout'];
  var MARKERS = [INACTIVE, UNREVEALED, LEAVING, INERT, DIM, SPOTLIGHT, EASED, MEASURE].concat(EMPHASIS);
  var REPLACED = {
    'data-op-slide-build': 'Use data-op-slide-group="key"; groups without a data-op-slide-steps script show in order.'
  };
  var LAYOUTS = ['title'];
  var ZOOM_FIT = 0.8;
  var ZOOM_MAX = 3;
  var MOTION = { slide: 220, enter: 190, exit: 130, stagger: 45, maxDelay: 180, easing: 'ease-out' };
  var PLAYBACK = '.op-anim, [data-op-chart-playback]';
  var WIDGET = 'a[href], button, summary, input, textarea, select, audio[controls], video[controls], ' +
    '[role="button"], [role="slider"], [role="tab"], [role="option"], [role="menuitem"], ' +
    '[role="checkbox"], [role="radio"], [role="switch"], [role="treeitem"], [role="gridcell"], ' +
    '[tabindex]:not([tabindex="-1"]), ' + DETAIL;
  var listeners = new Map();
  var modeListeners = new Set();
  var animations = new Map();
  var stage;
  var chrome;
  var bar;
  var dock;
  var counter;
  var tools;
  var laserSurface;
  var slides = [];
  var records = new Map();
  var current;
  var at = 0;
  var pageSteps = new Map();
  var exportFragment = '';
  var exportRoute = boot.presentationRoute;
  var trackPosition;
  var updateControls;
  var scale = 1;
  var presenting = false;
  var rehearsalOpen = false;

  function fit() {
    if (!presenting) {
      var style = root.getComputedStyle(stage);
      var padding = (parseFloat(style.paddingLeft) || 0) + (parseFloat(style.paddingRight) || 0);
      scale = Math.min(Math.max(1, (stage.clientWidth || html.clientWidth) - padding) / WIDTH, 1);
      stage.style.setProperty('--op-slide-scale', scale);
      return;
    }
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
    return (presenting ? stage?.contains(el) : records.has(el.closest('[data-op-slide]'))) &&
      !el.closest(TOP_LAYER) ? scale : 1;
  }

  function scrollRegion(el) {
    var region = el.parentElement?.closest(DETAIL);
    return region && stage?.contains(region) && !el.closest(TOP_LAYER) ? region : null;
  }

  function viewport(el) {
    var slide = el.closest('[data-op-slide]');
    if (!records.has(slide)) return null;
    var region = scrollRegion(el);
    if (!region && !presenting) return null;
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

  function unique(list) {
    return list.filter(function (value, index) { return list.indexOf(value) === index; });
  }

  function outermost(items) {
    return items.filter(function (item) {
      return !items.some(function (other) { return other !== item && other.contains(item); });
    });
  }

  // Unknown data-op-slide-* attributes and layout values are reported once each; runtime markers are skipped.
  function checkAttributes(slide) {
    [slide].concat(Array.from(slide.querySelectorAll('*'))).forEach(function (el) {
      Array.from(el.attributes).forEach(function (attribute) {
        var name = attribute.name;
        if (!/^data-op-slide(?:-|$)/.test(name) || MARKERS.includes(name)) return;
        if (!AUTHORED.includes(name)) {
          boot.report('slide-attribute', 'presentation', el, 'Unknown presentation attribute ' + name + '.',
            REPLACED[name] || 'Use ' + AUTHORED.slice(1).join(', ') + '.', name);
        } else if (name === 'data-op-slide-layout') {
          if (el !== slide) {
            boot.report('slide-attribute', 'presentation', el, 'data-op-slide-layout applies only to a slide section.',
              'Move it to section[data-op-slide].', name);
          } else if (!LAYOUTS.includes(attribute.value)) {
            boot.report('slide-attribute', 'presentation', el, 'Unknown data-op-slide-layout value "' + attribute.value + '".',
              /^(?:figure|columns)$/.test(attribute.value) ? 'Use data-op-grid-preset="' + attribute.value + '" on the slide.' :
                'Choose ' + LAYOUTS.join(', ') + ', or arrange the slide with data-op-grid or data-op-grid-preset.',
              [name, attribute.value]);
          }
        } else if ((name === 'data-op-slide-steps' || name === 'data-op-slide-transition') && el !== slide) {
          boot.report('slide-attribute', 'presentation', el, name + ' applies only to a slide section.',
            'Move it to section[data-op-slide].', name);
        } else if (name === 'data-op-slide-reveal' && !el.hasAttribute('data-op-slide-group') && !el.hasAttribute('data-op-cell')) {
          boot.report('slide-attribute', 'presentation', el, 'data-op-slide-reveal applies only to a slide group.',
            'Add data-op-slide-group="key" to the element, or remove the reveal.', name);
        }
      });
    });
  }

  // Group keys and grid cell names share one slide-local namespace; several elements can carry one key.
  function readTargets(slide) {
    var targets = new Map();
    slide.querySelectorAll(TARGETS).forEach(function (item) {
      TARGET_ATTRIBUTES.forEach(function ([name, group]) {
        if (!item.hasAttribute(name)) return;
        var key = item.getAttribute(name);
        if (!key || /[\s,;]/.test(key) || key === 'all' || VERBS.includes(key)) {
          boot.report('slide-group', 'presentation', item, 'Invalid slide group key "' + key + '".',
            'Use a key without whitespace, commas, or semicolons that is not "all" or a step verb.', [name, key]);
          return;
        }
        var target = targets.get(key);
        if (!target) targets.set(key, target = { key: key, items: [], group: false,
          motion: variant(item, 'data-op-slide-reveal', ['fade', 'rise', 'stagger', 'none']) });
        target.group ||= group;
        if (!target.items.includes(item)) target.items.push(item);
      });
    });
    targets.forEach(function (target) { target.items = outermost(target.items); });
    return targets;
  }

  function stepIssue(slide, message, detail) {
    boot.report('slide-steps', 'presentation', slide, 'Slide "' + slide.id + '": ' + message,
      'Write data-op-slide-steps as "[show|hide|dim|focus|zoom] key…" clauses, "," within a step and ";" between steps.', detail);
  }

  // Without a script, each group shows in the order its key first occurs.
  function parseSteps(slide, targets) {
    var script = slide.getAttribute('data-op-slide-steps');
    if (script === null) {
      return Array.from(targets.values()).filter(function (target) { return target.group; })
        .map(function (target) { return [{ verb: 'show', keys: [target.key] }]; });
    }
    var steps = [];
    var parts = script.split(';');
    parts.forEach(function (part, index) {
      var number = steps.length + 1;
      if (!part.trim()) {
        if (index < parts.length - 1) stepIssue(slide, 'step ' + number + ' is empty.', script);
        return;
      }
      var clauses = [];
      part.split(',').forEach(function (text) {
        var words = text.trim().split(/\s+/).filter(Boolean);
        var verb = VERBS.includes(words[0]) ? words.shift() : 'show';
        if (!words.length) {
          stepIssue(slide, 'a clause in step ' + number + ' names no group.', text.trim());
          return;
        }
        var keys = [];
        words.forEach(function (word) {
          if (word === 'all') keys.push.apply(keys, Array.from(targets.keys()));
          else if (targets.has(word)) keys.push(word);
          else stepIssue(slide, 'step ' + number + ' names unknown group "' + word + '".', word);
        });
        if (keys.length) clauses.push({ verb: verb, keys: unique(keys) });
      });
      steps.push(clauses);
    });
    return steps;
  }

  function hiddenIn(record, state, el) {
    for (var key of state.hidden) {
      if (record.targets.get(key).items.some(function (item) { return item.contains(el); })) return true;
    }
    return false;
  }

  // State after each step: a group first named by `show` starts hidden; show, hide, and dim persist, focus and zoom
  // last one step. The resting state keeps the final persistent state without emphasis.
  function computeStates(record) {
    var first = new Map();
    record.steps.forEach(function (clauses, index) {
      clauses.forEach(function (clause) {
        clause.keys.forEach(function (key) {
          if (!first.has(key)) first.set(key, clause.verb);
          if (clause.verb === 'show' && !record.shows.has(key)) record.shows.set(key, index + 1);
        });
      });
    });
    var hidden = new Set();
    var dim = new Set();
    first.forEach(function (verb, key) { if (verb === 'show') hidden.add(key); });
    var states = [{ hidden: new Set(hidden), dim: new Set(dim), focus: [], zoom: [] }];
    record.steps.forEach(function (clauses, index) {
      var emphasis = { focus: [], zoom: [] };
      clauses.forEach(function (clause) {
        clause.keys.forEach(function (key) {
          if (clause.verb === 'show') {
            hidden.delete(key);
            dim.delete(key);
          } else if (clause.verb === 'hide') hidden.add(key);
          else if (clause.verb === 'dim') dim.add(key);
          else emphasis[clause.verb].push(key);
        });
      });
      var state = { hidden: new Set(hidden), dim: new Set(dim), focus: [], zoom: [] };
      ['focus', 'zoom'].forEach(function (verb) {
        state[verb] = unique(emphasis[verb]).filter(function (key) {
          if (!record.targets.get(key).items.every(function (item) { return hiddenIn(record, state, item); })) return true;
          stepIssue(record.slide, 'step ' + (index + 1) + ' cannot ' + verb + ' hidden group "' + key + '".', key);
          return false;
        });
      });
      if (state.focus.length && state.zoom.length) {
        stepIssue(record.slide, 'step ' + (index + 1) + ' combines focus and zoom; only zoom applies.', state.focus.join(' '));
        state.focus = [];
      }
      states.push(state);
    });
    var last = states[states.length - 1];
    record.rest = { hidden: last.hidden, dim: last.dim, focus: [], zoom: [] };
    record.pageSteps = record.steps.length + (last.focus.length || last.zoom.length ? 1 : 0);
    return states;
  }

  function readSlide(slide, index) {
    checkAttributes(slide);
    var targets = readTargets(slide);
    var entries = new Map();
    targets.forEach(function (target) {
      target.items.forEach(function (item, order) {
        if (!entries.has(item)) entries.set(item, { item: item, keys: [], motion: target.motion, order: order });
        entries.get(item).keys.push(target.key);
      });
    });
    var record = { slide: slide, index: index, targets: targets, entries: Array.from(entries.values()),
      steps: parseSteps(slide, targets), shows: new Map(), geometry: new Map(),
      title: OP._slideHeading(slide)?.textContent.trim().replace(/\s+/g, ' ') || slide.id,
      motion: variant(slide, 'data-op-slide-transition', ['fade', 'slide', 'none']) };
    record.states = computeStates(record);
    return record;
  }

  function stateAt(record, step) {
    return step > record.steps.length ? record.rest : record.states[step];
  }

  function hiddenAt(record, step, el) {
    return hiddenIn(record, stateAt(record, step), el);
  }

  // The nearest step that shows the target: the first from `from` onward, otherwise the latest before it.
  function reachStep(record, target, from, last = record.steps.length) {
    if (!hiddenAt(record, from, target)) return from;
    for (var step = from + 1; step <= last; step++) if (!hiddenAt(record, step, target)) return step;
    for (step = from - 1; step >= 0; step--) if (!hiddenAt(record, step, target)) return step;
    return from;
  }

  function clearEmphasis(scope) {
    scope.removeAttribute(SPOTLIGHT);
    scope.querySelectorAll(EMPHASIS.map(function (name) { return '[' + name + ']'; }).join(', ')).forEach(function (el) {
      EMPHASIS.forEach(function (name) { el.removeAttribute(name); });
    });
  }

  // Zoom geometry in slide units, measured without emphasis transforms: scale the union of the targets to fit about
  // 80% of the canvas and move its centre to the canvas centre.
  function measureZoom(slide, items) {
    var frame = slide.getBoundingClientRect();
    var factor = frame.width / WIDTH || 1;
    items.forEach(function (item) { item.setAttribute(MEASURE, ''); });
    var rects = items.map(function (item) { return item.getBoundingClientRect(); });
    items.forEach(function (item) { item.removeAttribute(MEASURE); });
    var left = Math.min.apply(null, rects.map(function (rect) { return rect.left; }));
    var top = Math.min.apply(null, rects.map(function (rect) { return rect.top; }));
    var width = (Math.max.apply(null, rects.map(function (rect) { return rect.right; })) - left) / factor;
    var height = (Math.max.apply(null, rects.map(function (rect) { return rect.bottom; })) - top) / factor;
    if (!(width > 0 && height > 0)) return null;
    var size = Math.min(Math.max(Math.min(WIDTH * ZOOM_FIT / width, HEIGHT * ZOOM_FIT / height), 1), ZOOM_MAX);
    var x = (left - frame.left) / factor + width / 2;
    var y = (top - frame.top) / factor + height / 2;
    var transform = 'translate(' + (WIDTH / 2 - x) + 'px, ' + (HEIGHT / 2 - y) + 'px) scale(' + size + ')';
    return rects.map(function (rect) {
      return { transform: transform,
        origin: (x - (rect.left - frame.left) / factor) + 'px ' + (y - (rect.top - frame.top) / factor) + 'px' };
    });
  }

  // Marks focus or zoom on `scope` (the live slide or a presenter clone). Ancestors of the targets stay undimmed;
  // focus dims their other children except the headline and eyebrow, and zoom raises a scrim instead.
  function emphasize(record, scope, resolve, state, measure) {
    clearEmphasis(scope);
    var zoom = state.zoom.length > 0;
    var keys = zoom ? state.zoom : state.focus;
    if (!keys.length) return;
    var live = outermost(unique(keys.flatMap(function (key) { return record.targets.get(key).items; })));
    var items = live.map(resolve);
    var path = new Set();
    items.forEach(function (item) {
      for (var el = item; el && el !== scope; el = el.parentElement) path.add(el);
    });
    path.forEach(function (el) {
      if (items.includes(el)) el.setAttribute(zoom ? ZOOM : FOCUS, '');
      else el.setAttribute(EMPHASIS_PATH, zoom ? 'zoom' : 'focus');
      el.setAttribute(EASED, '');
    });
    if (zoom) {
      var id = keys.join(' ');
      if (measure || !record.geometry.has(id)) record.geometry.set(id, measureZoom(record.slide, live));
      var geometry = record.geometry.get(id);
      scope.setAttribute(SPOTLIGHT, '');
      items.forEach(function (item, index) {
        if (!item || !geometry?.[index] || !item.style?.setProperty) return;
        item.style.setProperty('--op-slide-zoom-transform', geometry[index].transform);
        item.style.setProperty('--op-slide-zoom-origin', geometry[index].origin);
      });
    }
    var heading = OP._slideHeading(scope);
    path.forEach(function (el) {
      Array.from(el.parentElement.children).forEach(function (sibling) {
        if (path.has(sibling) || sibling.matches('script, style, template') ||
          (!zoom && (sibling.contains(heading) || sibling.matches('.op-eyebrow')))) return;
        sibling.setAttribute(BACKDROP, zoom ? 'zoom' : '');
        sibling.setAttribute(EASED, '');
      });
    });
  }

  // Applies a state to a live slide and returns the entries to hide, so callers can repair focus first.
  function applyState(record, state, direction) {
    var hiding = [];
    record.entries.forEach(function (entry) {
      var item = entry.item;
      var hidden = entry.keys.some(function (key) { return state.hidden.has(key); });
      if (hidden !== item.hasAttribute(UNREVEALED)) {
        if (hidden) hiding.push(entry);
        else {
          conceal(item, UNREVEALED, false);
          if (direction) reveal(item, entry.motion, entry.order, false);
        }
      }
      var dimmed = entry.keys.some(function (key) { return state.dim.has(key); });
      if (dimmed) item.setAttribute(EASED, '');
      item.toggleAttribute(DIM, dimmed);
    });
    emphasize(record, record.slide, function (item) { return item; }, state, true);
    return hiding;
  }

  function settleHidden(hiding, direction) {
    hiding.forEach(function (entry) {
      conceal(entry.item, UNREVEALED, true);
      pauseWithin(entry.item);
      if (direction) reveal(entry.item, entry.motion, 0, true);
    });
  }

  function settle(record, state) {
    settleHidden(applyState(record, state, 0), 0);
  }

  // Paints a step onto a presenter clone made from the live slide by cloneNode(true).
  function paint(clone, index, step) {
    var record = records.get(slides[index]);
    var originals = [record.slide].concat(Array.from(record.slide.querySelectorAll('*')));
    var copies = [clone].concat(Array.from(clone.querySelectorAll('*')));
    var mapped = new Map(originals.map(function (node, order) { return [node, copies[order]]; }));
    var state = stateAt(record, step);
    copies.forEach(function (el) {
      [INACTIVE, UNREVEALED, LEAVING, DIM, SPOTLIGHT, EASED, MEASURE].concat(EMPHASIS).forEach(function (name) {
        el.removeAttribute(name);
      });
      if (el.hasAttribute(INERT)) {
        el.removeAttribute(INERT);
        el.removeAttribute('inert');
      }
    });
    record.entries.forEach(function (entry) {
      var copy = mapped.get(entry.item);
      if (!copy) return;
      if (entry.keys.some(function (key) { return state.hidden.has(key); })) copy.setAttribute(UNREVEALED, '');
      if (entry.keys.some(function (key) { return state.dim.has(key); })) copy.setAttribute(DIM, '');
    });
    emphasize(record, clone, function (item) { return mapped.get(item); }, state, false);
    return clone;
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
    if (rehearsalOpen || !el.animate) return;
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

  function exposeTarget(next, target) {
    for (var parent = target.parentElement; parent && parent !== next.slide; parent = parent.parentElement) {
      if (parent.tagName === 'DETAILS' && !parent.querySelector('summary')?.contains(target)) parent.open = true;
    }
    OP._peekBubbles?.expose?.(target);
  }

  function setPosition(next, count, target, direction, focus) {
    var previous = current;
    var changedSlide = next !== previous;
    var changed = changedSlide || count !== at;
    var active = doc.activeElement;
    var hiding = [];
    if (changed) {
      animations.forEach(function (clear) { clear(); });
      conceal(next.slide, INACTIVE, false);
      if (!previous) slides.forEach(function (slide) {
        if (slide === next.slide) return;
        pauseWithin(slide);
        settle(records.get(slide), records.get(slide).states[0]);
      });
      hiding = applyState(next, next.states[count], direction && !changedSlide ? direction : 0);
    }
    exposeTarget(next, target);
    if (focus) focusTarget(target);
    else if (doc.hasFocus?.() !== false) {
      if (changedSlide && previous?.slide.contains(active)) focusTarget(target);
      else if (hiding.some(function (entry) { return entry.item.contains(active); })) focusTarget(next.slide);
    }
    if (scrollRegion(target)) target.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    if (!changed) return;
    current = next;
    at = count;
    settleHidden(hiding, direction && !changedSlide ? direction : 0);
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
    notifyPosition(changedSlide);
  }

  function notifyPosition(changedSlide) {
    updateControls?.();
    listeners.forEach(function (withBuilds, fn) {
      if (changedSlide || withBuilds) fn(current.slide);
    });
  }

  function pageStep(record) {
    return pageSteps.get(record) ?? record.pageSteps;
  }

  // Page view rests each slide after its last step; the slide's step pill replays the steps in place.
  function showPageStep(record, step, direction) {
    if (step === pageStep(record)) return;
    if (step === record.pageSteps) pageSteps.delete(record);
    else pageSteps.set(record, step);
    animations.forEach(function (clear, el) { if (record.slide.contains(el)) clear(); });
    var active = doc.activeElement;
    var hiding = applyState(record, stateAt(record, step), direction);
    if (hiding.some(function (entry) { return entry.item.contains(active); })) focusTarget(record.slide);
    settleHidden(hiding, direction);
    record.pill?.update();
  }

  function pagePosition(next, target, focus, scroll) {
    var changedSlide = next !== current;
    current = next;
    at = next.steps.length;
    if ((scroll || focus) && hiddenAt(next, pageStep(next), target)) {
      showPageStep(next, reachStep(next, target, pageStep(next), next.pageSteps), 0);
    }
    if (scroll || focus) exposeTarget(next, target);
    if (focus) focusTarget(target);
    if (scroll) target.scrollIntoView({ block: 'start', inline: 'nearest' });
    notifyPosition(changedSlide);
  }

  function applyMode(on) {
    if (presenting === on) return;
    presenting = on;
    OP._zoom?.closeWithin?.(stage);
    animations.forEach(function (clear) { clear(); });
    pageSteps.clear();
    slides.forEach(function (slide) {
      var record = records.get(slide);
      conceal(slide, INACTIVE, on);
      if (!on) settle(record, record.rest);
      record.pill?.update();
    });
    current = null;
    html.classList.toggle('op-presentation', on);
    html.classList.toggle('op-deck-page', !on);
    chrome.hidden = !on;
    modeListeners.forEach(function (fn) { fn(on); });
    fit();
    if (!on && !exportRoute && doc.fullscreenElement === html) doc.exitFullscreen().catch(function () {});
  }

  function recordFor(target) {
    return records.get(target.closest('[data-op-slide]'));
  }

  function savePosition(href, next, count) {
    var saved = root.history.state?.offprintPresentation;
    var state = { offprintPresentation: { slide: next.slide.id, step: count,
      ...(saved?.singleVisit ? { singleVisit: true } : {}) } };
    // Present creates one stage entry, so Back reaches the page from any slide.
    var push = href && !saved?.singleVisit && new URL(href, root.location.href).href !== root.location.href;
    var target = destination(root.location.hash);
    if (target && recordFor(target) === next && hiddenAt(next, count, target)) {
      href = '#' + encodeURIComponent(next.slide.id);
    }
    if (!href && saved?.slide === state.offprintPresentation.slide && saved.step === count) return;
    root.history[push ? 'pushState' : 'replaceState'](Object.assign({}, root.history.state, state), '', href);
  }

  function position() {
    return { slide: current.slide.id, step: at };
  }

  function validStep(next, step) {
    return Number.isInteger(step) && step >= 0 && step <= next.steps.length;
  }

  function savedStep(next, saved) {
    return saved?.slide === next.slide.id && validStep(next, saved.step) ? saved.step : null;
  }

  function visit(next, count, target, direction, focus, href) {
    count = reachStep(next, target, count);
    if (!exportRoute) savePosition(href, next, count);
    setPosition(next, count, target, direction, focus);
    trackPosition?.('user');
    if (exportRoute) {
      var previous = exportFragment;
      var linked = destination(previous && '#' + encodeURIComponent(previous));
      if (href || (linked && recordFor(linked) === next && hiddenAt(next, count, linked))) {
        exportFragment = next.slide.id;
      }
      exportRoute(position(), exportFragment, previous, true, presenting);
    }
  }

  function step(direction) {
    var count = at + direction;
    if (count >= 0 && count <= current.steps.length) {
      visit(current, count, current.slide, direction, false);
      return;
    }
    var next = records.get(slides[current.index + direction]);
    if (next) visit(next, direction > 0 ? 0 : next.steps.length, next.slide, direction,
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
    var on = new URL(root.location.href).searchParams.has('present');
    var linked = destination(root.location.hash);
    if (!linked && current && presenting === on) return;
    var target = linked || slides[0];
    var next = recordFor(target);
    applyMode(on);
    if (!on) {
      pagePosition(next, target, false, !!root.location.hash && !!linked);
      return;
    }
    visit(next, savedStep(next, root.history.state?.offprintPresentation) ?? 0, target, 0, false);
  }

  function go(href) {
    if (!stage || exportRoute) return false;
    var url;
    try { url = new URL(href, root.location.href); } catch (error) { return false; }
    var here = new URL(root.location.href);
    var presentLink = url.searchParams.has('present');
    url.searchParams.delete('present');
    here.searchParams.delete('present');
    if ((!url.hash && !presentLink) || url.href.split('#')[0] !== here.href.split('#')[0]) return false;
    var target = destination(url.hash);
    if (!target) return false;
    var next = recordFor(target);
    var hash = '#' + encodeURIComponent(target.id);
    if (presentLink && !presenting) enterStage(next.slide, target);
    else if (presenting) visit(next, next === current ? at : 0, target, Math.sign(next.index - current.index), true, hash);
    else {
      if (root.location.hash !== hash) root.history.pushState(null, '', hash);
      pagePosition(next, target, true, true);
      trackPosition?.('user');
    }
    return true;
  }

  function show(fragment, saved, focus, on) {
    if (!exportRoute || !current) return false;
    exportFragment = fragment;
    var target = fragment ? destination('#' + encodeURIComponent(fragment)) : on ? current.slide : slides[0];
    if (!target && fragment.toLowerCase() === 'top') target = slides[0];
    if (!target) target = slides[0];
    var next = recordFor(target);
    if (!fragment && saved) {
      target = destination('#' + encodeURIComponent(saved.slide)) || target;
      next = recordFor(target);
    }
    var count = savedStep(next, saved) ?? (on && presenting && next === current ? at : 0);
    applyMode(!!on);
    if (on) setPosition(next, reachStep(next, target, count), target, 0, focus);
    else {
      pagePosition(next, target, focus, !!fragment);
      if (!fragment) root.scrollTo?.({ top: 0 });
    }
    trackPosition?.('user');
    exportRoute(position(), fragment, fragment, true, presenting);
    return true;
  }

  function enterStage(slide, target = slide) {
    if (presenting) return;
    var next = records.get(slide);
    var count = reachStep(next, target, 0);
    var fragment = target.id;
    if (!exportRoute) {
      var url = new URL(root.location.href);
      url.search += (url.search ? '&' : '?') + 'present';
      url.hash = encodeURIComponent(fragment);
      root.history.pushState({ offprintPresentation: { slide: slide.id, step: count, singleVisit: true } }, '', url.href);
    }
    applyMode(true);
    setPosition(next, count, target, 0, true);
    if (exportRoute) {
      exportRoute(position(), slide.id, exportFragment, false, true);
      exportFragment = slide.id;
    }
    trackPosition?.('user');
  }

  function leaveStage() {
    if (!presenting || shortcutOverlayOpen()) return false;
    var next = current;
    if (!exportRoute) {
      var url = new URL(root.location.href);
      url.searchParams.delete('present');
      url.hash = encodeURIComponent(next.slide.id);
      root.history.replaceState(null, '', url.href);
    }
    applyMode(false);
    if (exportRoute) {
      exportRoute({ slide: next.slide.id, step: next.steps.length }, next.slide.id, exportFragment, true, false);
      exportFragment = next.slide.id;
    }
    pagePosition(next, next.slide, true, true);
    trackPosition?.('user');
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
      rehearsal?.check();
    }
    var pending = false;
    function schedule() {
      if (pending) return;
      pending = true;
      root.requestAnimationFrame(check);
    }
    var rehearsal = !exportRoute && !boot.replaying ? mountRehearsal(schedule) : null;
    subscribe(schedule, true);
    stage.addEventListener('load', schedule, true);
    stage.addEventListener('toggle', schedule, true);
    stage.addEventListener('animationend', schedule);
    stage.addEventListener('transitionend', schedule);
    doc.fonts?.ready.then(schedule);
    doc.fonts?.addEventListener('loadingdone', schedule);
    if (root.ResizeObserver) {
      var sizes = new root.ResizeObserver(schedule);
      slides.forEach(function (slide) {
        sizes.observe(slide);
        Array.from(slide.children).forEach(function (child) { sizes.observe(child); });
      });
    }
    if (root.MutationObserver) {
      new root.MutationObserver(function (changes) {
        if (changes.some(function (change) {
          var name = change.attributeName;
          return rehearsalOpen ? name !== 'data-op-rehearsal-measuring' : !name || ['class', 'hidden', 'open', 'style'].includes(name);
        })) schedule();
      }).observe(stage, { subtree: true, childList: true, characterData: true, attributes: true });
    }
    root.addEventListener('resize', schedule);
  }

  function outside(rect, bounds) {
    return rect.left < bounds.left - scale || rect.right > bounds.right + scale ||
      rect.top < bounds.top - scale || rect.bottom > bounds.bottom + scale;
  }

  function clipAxis(bounds, start, offset, length, scroll, extent, reverse, overflow) {
    if (!overflow || overflow === 'visible') return bounds;
    var clipped = [Math.max(bounds[0], start + offset), Math.min(bounds[1], start + offset + length)];
    if (clipped[0] >= clipped[1] || !['auto', 'scroll'].includes(overflow)) return clipped;
    // Convert the visible scrollport to the range reachable from the current scroll offset.
    var travel = Math.max(0, extent - length);
    return [clipped[0] - scroll - (reverse ? travel : 0), clipped[1] - scroll + (reverse ? 0 : travel)];
  }

  function inspectSlide(slide, canvas, observe) {
    var issues = [];
    var hidden = new Set();
    var record = records.get(slide);
    var state = record.states[slide === current.slide ? at : 0];
    record.entries.forEach(function (entry) {
      if (entry.keys.some(function (key) { return state.hidden.has(key); })) hidden.add(entry.item);
    });
    var range = doc.createRange?.();
    function inspectText(el, bounds, cell) {
      if (!range) return;
      Array.from(el.childNodes).forEach(function (node) {
        if (node.nodeType !== 3 || !node.textContent.trim()) return;
        range.selectNodeContents(node);
        Array.from(range.getClientRects()).forEach(function (line) {
          if (outside(line, bounds)) issues.push({ rect: line, control: false, cell: cell });
        });
      });
    }
    function within(bounds, rect) {
      return { left: Math.max(bounds.left, rect.left), right: Math.min(bounds.right, rect.right),
        top: Math.max(bounds.top, rect.top), bottom: Math.min(bounds.bottom, rect.bottom) };
    }
    function visitElement(el, clip, contentBounds, inert, cell) {
      if (hidden.has(el) || el.matches(TOP_LAYER)) return;
      var style = root.getComputedStyle(el);
      if (style.display === 'none' || style.contentVisibility === 'hidden') return;
      var visible = style.visibility !== 'hidden' && style.visibility !== 'collapse';
      var rect = el.getBoundingClientRect();
      var measurable = rect.width > 0 && rect.height > 0;
      inert ||= el.inert && !el.hasAttribute(INERT);
      var control = !inert && !el.matches(':disabled, [aria-disabled="true"]') && el.matches(WIDGET);
      var svg = el.namespaceURI === 'http://www.w3.org/2000/svg';
      var clipped = measurable && visible && outside(rect, control ? clip : contentBounds);
      if (measurable && (!svg || el.localName === 'svg' || control)) {
        observe(el);
        if (clipped) issues.push({ rect: rect, control: control, cell: cell });
      }
      // Inspect an SVG as a viewport, while still checking its focusable controls.
      if (svg && el.localName !== 'svg') {
        Array.from(el.children).forEach(function (child) { visitElement(child, clip, contentBounds, inert, cell); });
        return;
      }
      // Content and controls of a slide grid cell must stay inside its area, unless a step emphasis moves them.
      var emphasis = '[' + FOCUS + '], [' + ZOOM + ']';
      if (measurable && el.hasAttribute('data-op-grid-cell') &&
          el.parentElement?.getAttribute('data-op-grid-context') === 'slide' &&
          !el.matches(emphasis) && !el.querySelector(emphasis)) {
        cell = el.getAttribute('data-op-grid-cell');
        clip = within(clip, rect);
        contentBounds = within(contentBounds, rect);
      }
      if (measurable) {
        var x = clipAxis([clip.left, clip.right], rect.left, (el.clientLeft || 0) * scale,
          el.clientWidth * scale, (el.scrollLeft || 0) * scale, el.scrollWidth * scale, style.direction === 'rtl', style.overflowX);
        var y = clipAxis([clip.top, clip.bottom], rect.top, (el.clientTop || 0) * scale,
          el.clientHeight * scale, (el.scrollTop || 0) * scale, el.scrollHeight * scale, false, style.overflowY);
        clip = { left: x[0], right: x[1], top: y[0], bottom: y[1] };
        var boundedX = style.overflowX && style.overflowX !== 'visible';
        var boundedY = style.overflowY && style.overflowY !== 'visible';
        // The viewport represents intentionally clipped or scrolling content on each bounded axis.
        contentBounds = { left: boundedX ? -Infinity : contentBounds.left, right: boundedX ? Infinity : contentBounds.right,
          top: boundedY ? -Infinity : contentBounds.top, bottom: boundedY ? Infinity : contentBounds.bottom };
      }
      if (svg) contentBounds = { left: -Infinity, right: Infinity, top: -Infinity, bottom: Infinity };
      if (visible && !clipped && !svg) inspectText(el, contentBounds, cell);
      Array.from(el.children).forEach(function (child) { visitElement(child, clip, contentBounds, inert, cell); });
    }
    inspectText(slide, canvas);
    Array.from(slide.children).forEach(function (child) { visitElement(child, canvas, canvas, slide.inert && !slide.hasAttribute(INERT)); });
    return issues;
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

  function mountRehearsal(schedule) {
    var panel = doc.createElement('section');
    panel.id = 'op-rehearsal-panel';
    panel.className = 'op-rehearsal-panel';
    panel.setAttribute('aria-label', 'Slide rehearsal');
    var overlay = doc.createElement('div');
    overlay.className = 'op-rehearsal-overlay';
    overlay.setAttribute('aria-hidden', 'true');
    var safe = doc.createElement('div');
    safe.className = 'op-rehearsal-safe';
    var marks = doc.createElement('div');
    overlay.append(safe, marks);
    var heading = doc.createElement('h2');
    heading.textContent = 'Slide rehearsal';
    var header = doc.createElement('div');
    header.appendChild(heading);
    var close = button(header, 'Close rehearsal', function () { setOpen(false); });
    var summary = doc.createElement('p');
    summary.setAttribute('role', 'status');
    var legend = doc.createElement('p');
    legend.textContent = 'Dashed blue: safe area. Red: clipped content. Double red: clipped control.';
    var list = doc.createElement('ul');
    var rows = slides.map(function (slide, index) {
      var row = doc.createElement('li');
      var link = doc.createElement('a');
      link.setAttribute('href', '#' + encodeURIComponent(slide.id));
      link.textContent = (index + 1) + '. ' + records.get(slide).title;
      var detail = doc.createElement('span');
      row.append(link, detail);
      list.appendChild(row);
      return { row: row, link: link, detail: detail };
    });
    panel.append(header, summary, legend, list);
    chrome.append(overlay, panel);
    var control = button(tools, 'Rehearsal', function () { setOpen(!rehearsalOpen); });
    control.className = 'op-rehearsal-toggle';
    control.setAttribute('aria-controls', panel.id);
    var sizes = root.ResizeObserver && new root.ResizeObserver(schedule);
    var observed = new Set();

    function setOpen(open) {
      rehearsalOpen = open && !doc.fullscreenElement;
      control.setAttribute('aria-expanded', String(rehearsalOpen));
      panel.hidden = overlay.hidden = !rehearsalOpen;
      if (rehearsalOpen) {
        animations.forEach(function (clear) { clear(); });
        check();
        close.focus({ preventScroll: true });
      } else {
        sizes?.disconnect();
        observed.clear();
        marks.replaceChildren();
        if (!doc.fullscreenElement && panel.contains(doc.activeElement)) control.focus({ preventScroll: true });
      }
    }

    function mark(issue, canvas) {
      var rect = issue.rect;
      var left = Math.max(0, Math.min(canvas.width - 8, rect.left - canvas.left));
      var top = Math.max(0, Math.min(canvas.height - 8, rect.top - canvas.top));
      var marker = doc.createElement('div');
      marker.className = 'op-rehearsal-mark';
      marker.toggleAttribute('data-op-rehearsal-control', issue.control);
      Object.assign(marker.style, { left: left + 'px', top: top + 'px',
        width: Math.max(8, Math.min(canvas.right, rect.right) - canvas.left - left) + 'px',
        height: Math.max(8, Math.min(canvas.bottom, rect.bottom) - canvas.top - top) + 'px' });
      return marker;
    }

    function check() {
      if (!rehearsalOpen) return;
      var canvas = stage.getBoundingClientRect();
      if (!canvas.width || !canvas.height) return;
      var measured = new Set();
      stage.setAttribute('data-op-rehearsal-measuring', '');
      var results;
      try {
        results = slides.map(function (slide) {
          return inspectSlide(slide, canvas, function (el) { measured.add(el); });
        });
      } finally {
        stage.removeAttribute('data-op-rehearsal-measuring');
      }
      if (sizes) {
        observed.forEach(function (el) { if (!measured.has(el)) sizes.unobserve(el); });
        measured.forEach(function (el) { if (!observed.has(el)) sizes.observe(el); });
        observed = measured;
      }
      Object.assign(overlay.style, { left: canvas.left + 'px', top: canvas.top + 'px',
        width: canvas.width + 'px', height: canvas.height + 'px' });
      var padding = root.getComputedStyle(current.slide);
      Object.assign(safe.style, { top: (parseFloat(padding.paddingTop) || 0) * scale + 'px',
        right: (parseFloat(padding.paddingRight) || 0) * scale + 'px',
        bottom: (parseFloat(padding.paddingBottom) || 0) * scale + 'px',
        left: (parseFloat(padding.paddingLeft) || 0) * scale + 'px' });
      marks.replaceChildren(...results[current.index].map(function (issue) { return mark(issue, canvas); }));
      var affected = 0;
      results.forEach(function (issues, index) {
        var entry = rows[index];
        var active = index === current.index;
        entry.row.hidden = !issues.length;
        if (!issues.length) return;
        affected++;
        if (active) entry.link.setAttribute('aria-current', 'location');
        else entry.link.removeAttribute('aria-current');
        var state = active && current.steps.length ? 'step ' + at + ' of ' + current.steps.length : 'opening step';
        var cells = unique(issues.map(function (issue) { return issue.cell; }).filter(Boolean));
        var label = ' · ' + state + ' · ' + issues.length + (issues.length === 1 ? ' issue' : ' issues') +
          (cells.length ? ' · ' + (cells.length === 1 ? 'cell ' : 'cells ') + cells.join(', ') : '');
        if (entry.detail.textContent !== label) entry.detail.textContent = label;
      });
      var message = affected ? affected + (affected === 1 ? ' slide with clipping.' : ' slides with clipping.') : 'No clipping found.';
      if (summary.textContent !== message) summary.textContent = message;
    }

    setOpen(false);
    doc.addEventListener('fullscreenchange', function () {
      control.hidden = !!doc.fullscreenElement;
      if (doc.fullscreenElement) setOpen(false);
    });
    doc.addEventListener('keydown', function (event) {
      if (!rehearsalOpen || event.key !== 'Escape' || event.defaultPrevented || shortcutOverlayOpen()) return;
      event.preventDefault();
      setOpen(false);
    });
    stage.addEventListener('scroll', function () { if (rehearsalOpen) schedule(); }, true);
    subscribeMode(function (on) { if (!on && rehearsalOpen) setOpen(false); });
    return { check: check };
  }

  function toolbarVisibility() {
    dock.addEventListener('pointerenter', function (event) {
      if (event.pointerType !== 'touch' && !event.buttons) dock.setAttribute('data-op-toolbar-hover', '');
    });
    dock.addEventListener('pointerleave', function (event) {
      if (event.pointerType !== 'touch') dock.removeAttribute('data-op-toolbar-hover');
    });
    root.addEventListener('blur', function () { dock.removeAttribute('data-op-toolbar-hover'); });

    function expand(open) {
      var label = open ? 'Hide presentation toolbar' : 'Show presentation toolbar';
      toggle.setAttribute('aria-expanded', String(open));
      toggle.setAttribute('aria-label', label);
      if (OP._tooltips) OP.util.hint(toggle, label);
    }

    var toggle = button(dock, 'Show presentation toolbar', function () {
      var open = toggle.getAttribute('aria-expanded') === 'true';
      if (open && bar.contains(doc.activeElement)) toggle.focus({ preventScroll: true });
      expand(!open);
    }, OP._icons.toolbar);
    toggle.className = 'op-presentation-toggle';
    toggle.setAttribute('aria-controls', bar.id);
    var count = toggle.appendChild(doc.createElement('span'));
    count.className = 'op-presentation-count';
    count.setAttribute('aria-hidden', 'true');
    counter = count.appendChild(doc.createElement('span'));
    expand(false);
  }

  function shortcutOverlayOpen() {
    return OP._zoom?.isOpen() || OP._navigation?.drawer?.isOpen() ||
      !!doc.querySelector('dialog[open], [popover]:popover-open, .op-filter-menu, .op-tooltip.is-expanded');
  }

  function shortcutScope(event, target) {
    if (!presenting || event.key === 'Tab' || shortcutOverlayOpen()) return null;
    if (chrome.contains(target)) {
      if (event.key === 'Enter' || event.key === ' ') return null;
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
    if (!exportRoute || !presenting || (direction !== -1 && direction !== 1) || shortcutOverlayOpen()) return false;
    step(direction);
    return true;
  }

  function mountOverview(group) {
    var dialog = doc.createElement('dialog');
    dialog.id = 'op-presentation-overview';
    dialog.className = 'op-presentation-overview';
    var heading = doc.createElement('h2');
    heading.id = dialog.id + '-heading';
    heading.textContent = 'Slide overview';
    dialog.setAttribute('aria-labelledby', heading.id);
    var header = doc.createElement('div');
    header.className = 'op-presentation-overview-header';
    header.appendChild(heading);
    button(header, 'Close', dismiss).setAttribute('aria-label', 'Close slide overview');
    var input = doc.createElement('input');
    input.type = 'search';
    input.setAttribute('autocomplete', 'off');
    input.placeholder = 'Filter by title or slide number';
    input.setAttribute('aria-label', input.placeholder);
    input.setAttribute('autofocus', '');
    var empty = doc.createElement('p');
    empty.setAttribute('role', 'status');
    var list = doc.createElement('ul');
    var rows = slides.map(function (slide, index) {
      var record = records.get(slide);
      var packaged = boot.presentationSlides?.[index];
      var title = packaged?.[0] === slide.id ? packaged[1] : record.title;
      var number = String(index + 1);
      var row = list.appendChild(doc.createElement('li'));
      var choice = button(row, number + '. ' + title, function () {
        dismiss();
        jumpToSlide(record);
      });
      var status = choice.appendChild(doc.createElement('span'));
      return { row: row, choice: choice, status: status, number: number, title: title.toLowerCase() };
    });
    dialog.append(header, input, empty, list);
    chrome.appendChild(dialog);
    var control = button(group, 'Overview', function () {
      input.value = '';
      filter();
      dialog.showModal();
      list.scrollTop = 0;
      input.focus();
    });
    control.className = 'op-presentation-overview-toggle';
    control.setAttribute('aria-haspopup', 'dialog');
    control.setAttribute('aria-controls', dialog.id);

    function dismiss() {
      dialog.close();
      control.focus({ preventScroll: true });
    }

    function filter() {
      var query = input.value.trim().toLowerCase();
      var found = false;
      rows.forEach(function (entry) {
        entry.row.hidden = query !== entry.number && !entry.title.includes(query);
        if (!entry.row.hidden) found = true;
      });
      empty.textContent = found ? '' : 'No matching slides.';
    }

    input.addEventListener('input', function () {
      filter();
      list.scrollTop = 0;
    });
    dialog.addEventListener('cancel', function (event) {
      event.preventDefault();
      dismiss();
    });
    subscribeMode(function (on) { if (!on && dialog.open) dialog.close(); });
    dialog.addEventListener('keydown', function (event) {
      if (event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      var key = event.key;
      if (key === 'Escape') {
        event.preventDefault();
        dismiss();
        return;
      }
      var fromInput = event.target === input;
      if (key !== 'ArrowDown' && key !== 'ArrowUp' && !(fromInput && key === 'Enter')) return;
      var matches = rows.filter(function (entry) { return !entry.row.hidden; })
        .map(function (entry) { return entry.choice; });
      var index = matches.indexOf(event.target);
      if (!matches.length || (!fromInput && index < 0)) return;
      event.preventDefault();
      if (key === 'Enter') matches[0].click();
      else if (key === 'ArrowDown') matches[index + 1]?.focus();
      else (fromInput ? matches.at(-1) : matches[index - 1] || input).focus();
    });

    return function () {
      rows.forEach(function (entry, index) {
        var active = index === current.index;
        if (active) entry.choice.setAttribute('aria-current', 'true');
        else entry.choice.removeAttribute('aria-current');
        entry.status.textContent = active ? 'Current slide' +
          (current.steps.length ? ' · Step ' + at + ' of ' + current.steps.length : '') : '';
      });
    };
  }

  function jumpToSlide(next) {
    if (next && next !== current) visit(next, 0, next.slide, Math.sign(next.index - current.index), false,
      '#' + encodeURIComponent(next.slide.id));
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
    var stepping = doc.createElement('div');
    stepping.className = 'op-presentation-stepping';
    var updateOverview = mountOverview(group);
    group.appendChild(stepping);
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
      var count = current.steps.length;
      previous.setAttribute('aria-disabled', String(!current.index && !at));
      next.setAttribute('aria-disabled', String(current.index === slides.length - 1 && at === count));
      progress.textContent = 'Slide ' + (current.index + 1) + ' of ' + slides.length +
        (count ? ' · Step ' + at + ' of ' + count : '');
      if (counter) counter.textContent = (current.index + 1) + ' / ' + slides.length;
      updateOverview();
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
      laser.setEnabled(presenting && tool === 'laser' && !zoomed);
    }
    [['cursor', 'Cursor', '1'], ['laser', 'Laser', '3']].forEach(function ([tool, label, key]) {
      var action = function () { choose(tool); };
      var control = buttons[tool] = button(tools, label, action);
      var id = 'presentation.' + tool;
      OP.shortcuts.register({ id: id, key: key, scope: shortcutScope, label: label, exactShift: true, run: action });
      OP._shortcutHint(control, id, label, !!OP._tooltips);
    });
    choose('cursor');
    subscribeMode(function (on) {
      laserSurface.hidden = !on;
      if (!on) choose('cursor');
    });
    subscribe(laser.clear, true);
    OP._zoom?.subscribe(function (current) {
      zoomed = !!current;
      laser.setEnabled(presenting && selected === 'laser' && !zoomed);
    }, { immediate: true });
    doc.addEventListener('fullscreenchange', laser.clear);
    root.addEventListener('resize', laser.clear);
    root.addEventListener('blur', laser.clear);
  }

  var presenterDeck = {
    document: doc,
    stage: function () { return stage; },
    slides: function () {
      return slides.map(function (slide) {
        var record = records.get(slide);
        return { slide: slide, id: slide.id, index: record.index, title: record.title, steps: record.steps.length,
          shows: new Map(record.shows) };
      });
    },
    position: function () { return { index: current.index, step: at }; },
    paint: paint,
    step: function (direction) {
      if (!presenting || shortcutOverlayOpen()) return false;
      step(direction);
      return true;
    },
    keys: navigationKeys,
    subscribe: subscribe
  };

  // The presenter window opens synchronously inside the click so pop-up blockers see the user's action.
  function presenterControl() {
    var status = doc.createElement('span');
    status.setAttribute('role', 'status');
    function failed(message, fix) {
      status.textContent = message;
      boot.report('presenter-window', 'presentation', control, message, fix);
    }
    var control = button(tools, 'Presenter', function () {
      status.textContent = '';
      var win = root.open('', 'offprint-presenter', 'popup,width=1280,height=760');
      if (!win) {
        failed('Presenter window blocked', 'Allow pop-up windows for this file and choose Presenter again.');
        return;
      }
      var ready = OP._presenter ? Promise.resolve(true) : boot.load(new URL('js/presenter.js', boot.entryURL).href);
      ready.then(function (loaded) {
        if (loaded && OP._presenter) {
          try {
            OP._presenter.open(win, presenterDeck);
            return;
          } catch (error) {
            failed('Presenter window unavailable', 'Close the presenter window and choose Presenter again. ' + error.message);
            return;
          }
        }
        win.close();
        failed('Presenter view unavailable', 'Restore js/presenter.js beside the OffPrint entry.');
      });
    });
    control.className = 'op-presenter-toggle';
    if (OP._tooltips) OP.util.hint(control, 'Open presenter view in a separate window');
    bar.appendChild(status);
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
    html.classList.add('op-deck-page');
    slides.forEach(function (slide, index) {
      var record = readSlide(slide, index);
      records.set(slide, record);
      if (!slide.hasAttribute('aria-label') && !slide.hasAttribute('aria-labelledby')) {
        slide.setAttribute('aria-label', record.title);
      }
      slide.querySelectorAll(DETAIL).forEach(function (detail) {
        if (!detail.hasAttribute('tabindex')) detail.tabIndex = 0;
      });
      settle(record, record.rest);
    });
    chrome = doc.createElement('div');
    chrome.className = 'op-presentation-chrome';
    chrome.hidden = true;
    var rail = chrome.appendChild(doc.createElement('div'));
    rail.className = 'op-presentation-rail';
    dock = rail.appendChild(doc.createElement('div'));
    dock.className = 'op-presentation-dock';
    var reveal = dock.appendChild(doc.createElement('div'));
    reveal.className = 'op-presentation-reveal';
    bar = doc.createElement('div');
    bar.id = 'op-presentation-toolbar';
    bar.className = 'op-presentation-bar';
    bar.setAttribute('role', 'group');
    bar.setAttribute('aria-label', 'Presentation controls');
    tools = doc.createElement('div');
    tools.className = 'op-presentation-actions';
    bar.appendChild(tools);
    reveal.appendChild(bar);
    doc.body.insertBefore(chrome, stage);
    fit();
    root.addEventListener('resize', fit);
    if (root.ResizeObserver) new root.ResizeObserver(fit).observe(stage);
    if (!exportRoute) sync();
    if (!current) pagePosition(records.get(slides[0]), slides[0], false, false);
  }

  function pageActions() {
    function addActions(before) {
      var actions = doc.createElement('div');
      actions.className = 'op-deck-actions';
      stage.insertBefore(actions, before);
      return actions;
    }
    var pill = doc.querySelector('.op-controls-bar .op-controls') || addActions(slides[0]);
    button(pill, 'Present', function () { enterStage(slides[0]); }).className = 'op-button op-deck-present';
    slides.forEach(function (slide) {
      var record = records.get(slide);
      var actions = addActions(slide);
      if (record.steps.length && OP._sequence) stepPill(record, actions);
      var action = button(actions, 'Present from here', function () { enterStage(slide); });
      action.className = 'op-button';
      action.setAttribute('aria-label', 'Present from here: ' + record.title);
    });
  }

  // The shared step pill over page view positions 0…n, plus the resting state when the last step carries emphasis.
  function stepPill(record, parent) {
    var last = record.pageSteps;
    var count = record.steps.length;
    var entry = {
      controller: { snapshot: function () {
        var index = pageStep(record);
        return { index: index, count: last + 1, canPrev: index > 0, canNext: index < last };
      } },
      run: function (method) {
        var index = pageStep(record);
        var next = method === 'reset' ? 0 : index + (method === 'prev' ? -1 : 1);
        if (next >= 0 && next <= last && !presenting) showPageStep(record, next, next > index ? 1 : -1);
        return true;
      }
    };
    record.pill = OP._sequence.pill(entry, {
      className: 'op-deck-steps', label: 'Steps: ' + record.title, controls: record.slide.id,
      resetLabel: 'Replay from the first step', prevLabel: 'Previous step', nextLabel: 'Next step',
      canReset: function (state) { return state.index > 0; },
      status: function (state) {
        return state.index > count ? 'Final state' : 'Step ' + state.index + ' of ' + count;
      }
    });
    parent.appendChild(record.pill.element);
    record.pill.update();
  }

  function mount(laser) {
    if (!stage) return;
    if (!exportRoute) sync();
    pageActions();
    toolbarVisibility();
    button(tools, 'Page view', leaveStage);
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
    if (!exportRoute && !boot.replaying) presenterControl();
    doc.addEventListener('keydown', function (event) {
      if (!presenting || event.key !== 'Escape' || event.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
          event.defaultPrevented || rehearsalOpen || shortcutOverlayOpen()) return;
      event.preventDefault();
      leaveStage();
    }, true);
    if (!exportRoute) {
      doc.addEventListener('click', followLink);
      root.addEventListener('hashchange', sync);
      root.addEventListener('popstate', sync);
    }
    trackPosition = OP._readerState?.watch('presentation', 'deck', position, function (saved) {
      if (!saved || typeof saved.slide !== 'string') return false;
      var next = records.get(doc.getElementById(saved.slide));
      if (!next) return false;
      if (!validStep(next, saved.step)) return false;
      if (presenting) setPosition(next, saved.step, next.slide, 0, false);
      else pagePosition(next, next.slide, false, false);
      return true;
    }, { order: 100 });
    watchOverflow();
  }

  function subscribe(fn, withBuilds) {
    listeners.set(fn, withBuilds);
    fn(current?.slide);
    return function () { listeners.delete(fn); };
  }

  function subscribeMode(fn) {
    modeListeners.add(fn);
    fn(presenting);
    return function () { modeListeners.delete(fn); };
  }

  OP._presentation = {
    prepare: prepare, mount: mount, go: go, show: show,
    navigationKeys: navigationKeys, stepFromShell: stepFromShell, leaveStage: leaveStage, subscribeMode: subscribeMode,
    get presenting() { return presenting; },
    get stage() { return stage; },
    get chrome() { return chrome; },
    get tools() { return tools; },
    get slides() { return slides.slice(); },
    isHidden: isHidden,
    scaleFor: scaleFor, scrollRegion: scrollRegion, viewport: viewport, anchorVisible: anchorVisible, subscribe: subscribe
  };
})(window);
