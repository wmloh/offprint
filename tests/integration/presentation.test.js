const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { parseHTML, inspect } = require('../../offprint/tools/refresh-assets');
const { library, page } = require('../support/offline-page');
const { load } = require('../support/export-runtime');

const fixture = new URL('../fixtures/presentation-pages/', 'file://' + __filename);
const deckSource = fs.readFileSync(new URL('deck.html', fixture), 'utf8');
const widgetSource = fs.readFileSync(new URL('widgets.html', fixture), 'utf8');

function bounds(left, top, width, height) {
  return { left, top, width, height, right: left + width, bottom: top + height };
}

function point(layer, type, clientX, clientY, props = {}) {
  const event = Object.assign(new Event(type, { cancelable: true }), { clientX, clientY, button: 0, pointerId: 1 }, props);
  layer.dispatchEvent(event);
  return event.defaultPrevented;
}

function presentation(source = deckSource, hash = '', shortcuts,
  { reading, modules = [], site, globals, presentationRoute, presentationSlides, readerState = !!presentationRoute } = {}) {
  const document = parseHTML(source);
  document.compatMode = 'CSS1Compat';
  const location = new URL('deck.html' + hash, fixture);
  const windowEvents = new EventTarget();
  const diagnostics = [];
  const frames = [];
  const history = [];
  const animations = [];
  const playback = new Map();
  const stage = document.querySelector('main');
  const observed = [];
  const mutations = [];
  const after = [];
  const html = document.documentElement;
  function events(element) {
    const target = new EventTarget();
    element.addEventListener = target.addEventListener.bind(target);
    element.removeEventListener = target.removeEventListener.bind(target);
    element.dispatchEvent = target.dispatchEvent.bind(target);
    return element;
  }
  events(document);
  const query = document.querySelector.bind(document);
  document.querySelector = selector => query(selector.replace(':popover-open', '[data-test-popover-open]'));
  const create = document.createElement.bind(document);
  document.createElement = tag => element(create(tag));
  document.createElementNS = (_, tag) => document.createElement(tag);
  function element(el) {
    events(el);
    const closest = el.closest.bind(el);
    el.closest = selector => closest(selector.replace('dialog:modal', 'dialog[open]').replace(':popover-open', '[data-test-popover-open]'));
    const queryAll = el.querySelectorAll.bind(el);
    el.querySelectorAll = selector => selector.startsWith(':scope > ') ?
      el.children.filter(child => child.matches(selector.slice(9))) : queryAll(selector);
    const matches = el.matches.bind(el);
    el.matches = selector => selector === ':hover' ? false : selector === ':focus-within' ? el.contains(document.activeElement) :
      matches(selector.replace('dialog:modal', 'dialog[open]').replace(':popover-open', '[data-test-popover-open]').replace(':disabled', '[disabled]'));
    el.replaceWith = node => el.parentNode.replaceChild(node, el);
    el.remove = () => {
      if (!el.parentNode) return;
      el.parentNode.childNodes.splice(el.parentNode.childNodes.indexOf(el), 1);
      el.parentNode = null;
    };
    el.removeChild = child => { child.remove(); return child; };
    el.before = node => el.parentNode.insertBefore(node, el);
    el.append = (...nodes) => nodes.forEach(node => el.appendChild(node));
    el.replaceChildren = (...nodes) => { el.textContent = ''; el.append(...nodes); };
    if (el.matches('table')) el.createTHead = () => el.appendChild(document.createElement('thead'));
    if (el.matches('thead, tbody')) el.insertRow = () => el.appendChild(document.createElement('tr'));
    if (el.matches('tr')) el.insertCell = () => el.appendChild(document.createElement('td'));
    Object.defineProperties(el, {
      tabIndex: { get: () => Number(el.getAttribute('tabindex') ?? -1), set: value => el.setAttribute('tabindex', value) },
      inert: { get: () => el.hasAttribute('inert'), set: on => el.toggleAttribute('inert', on) },
      hidden: { get: () => el.hasAttribute('hidden'), set: on => el.toggleAttribute('hidden', on) },
      type: { get: () => el.getAttribute('type'), set: value => el.setAttribute('type', value) },
      valueAsNumber: { get: () => Number(el.value) }
    });
    el.toggleAttribute = (name, on) => on ? el.setAttribute(name, '') : el.removeAttribute(name);
    el.focus = () => {
      if (el.closest('[inert]') || document.activeElement === el) return;
      document.activeElement?.dispatchEvent(new Event('blur'));
      document.activeElement = el;
    };
    el.click = () => el.dispatchEvent(new Event('click'));
    if (el.matches('dialog')) {
      el.showModal = () => el.setAttribute('open', '');
      el.close = () => el.removeAttribute('open');
    }
    el.scrollIntoView = () => { el.scrolled = true; };
    if (el.tagName === 'SPAN') {
      let markup;
      Object.defineProperty(el, 'innerHTML', {
        get: () => markup,
        set(value) {
          markup = value;
          if (value.includes('class="op-progress-bar"')) {
            el.appendChild(document.createElement('circle')).className = 'op-progress-bar';
          }
        }
      });
    }
    el.getBoundingClientRect = () => bounds(0, 0, 400, 100);
    el.getClientRects = () => [el.getBoundingClientRect()];
    const properties = new Map();
    el.style = { setProperty: (key, value) => properties.set(key, value), getPropertyValue: key => properties.get(key) || '',
      removeProperty: key => properties.delete(key) };
    el.animate = (frames, options) => {
      const animation = { el, frames, options, cancel() { animation.cancelled = true; } };
      animations.push(animation);
      return animation;
    };
    return el;
  }
  for (const el of document.querySelectorAll('html, body, main, main *')) element(el);
  document.activeElement = document.body;
  const style = new Map();
  stage.style = { setProperty: (key, value) => style.set(key, value) };
  html.clientWidth = 1200;
  html.clientHeight = 900;
  document.fullscreenEnabled = true;
  const fullscreen = [];
  html.requestFullscreen = () => {
    fullscreen.push('enter');
    document.fullscreenElement = html;
    document.dispatchEvent(new Event('fullscreenchange'));
  };
  document.exitFullscreen = async () => {
    fullscreen.push('exit');
    document.fullscreenElement = null;
    document.dispatchEvent(new Event('fullscreenchange'));
  };
  const boot = {
    presentationRoute,
    presentationSlides,
    pageMode: 'presentation',
    entryURL: new URL('offprint.js', library).href,
    enabled: id => id === 'search' || modules.includes(id) || (id === 'callouts' && modules.includes('reveal')),
    report: (code, feature, target, message, correction) => diagnostics.push({ code, target, message, correction }),
    mountExport: chrome => { chrome.setAttribute('data-export-mounted', ''); },
    after: (_, fn) => after.push(fn), canInitialize: () => true, optionLayers: () => [], merge: Object.assign,
    moduleFailed: (_, error) => { throw error; }
  };
  const context = vm.createContext({ document, location, URL, console, CustomEvent, TextEncoder, AbortController,
    OffPrint: { _boot: boot }, innerHeight: 900, scrollY: 0,
    setInterval: () => 1, clearInterval() {}, setTimeout, clearTimeout,
    getComputedStyle: () => ({ borderLeftWidth: '1px', borderRightWidth: '1px', direction: 'ltr',
      getPropertyValue: () => '' }),
    addEventListener: windowEvents.addEventListener.bind(windowEvents),
    removeEventListener: windowEvents.removeEventListener.bind(windowEvents),
    requestAnimationFrame: callback => frames.push(callback),
    cancelAnimationFrame() {},
    ResizeObserver: class {
      observe(el) { observed.push(el); }
      unobserve() {}
      disconnect() {}
    },
    MutationObserver: class {
      constructor(callback) { this.callback = callback; }
      observe(target, options) { mutations.push({ callback: this.callback, target, options }); }
      disconnect() {}
    },
    history: {
      state: null,
      pushState(state, _, href) {
        this.state = state;
        location.href = new URL(href, location).href;
        history.push({ href: location.href, state });
      },
      replaceState(state, _, href) {
        const entry = history.at(-1)?.href === location.href ? history.at(-1) : null;
        this.state = state;
        if (href) location.href = new URL(href, location).href;
        if (entry) Object.assign(entry, { href: location.href, state });
      }
    }, ...globals
  });
  context.window = context;
  const load = file => vm.runInContext(fs.readFileSync(new URL('js/' + file + '.js', library), 'utf8'), context);
  load('core');
  const OP = context.OffPrint;
  OP._site = { ...site, options: { shortcuts } };
  OP.sequence.get = host => playback.get(host);
  OP._search = { icon: '<svg aria-hidden="true"></svg>', open: el => { el.searchOpened = true; } };
  if (!reading || modules.includes('zoomtools')) load('laser');
  if (!reading) load('presentation');
  const deck = OP._presentation;
  if (readerState) {
    context.OffPrintExportContext = { interactive: true, identities: [] };
    load('reader-state');
    OP._page = location.href;
    OP._readerState.prepare(document, location.href, location.href, {});
  }
  if (modules.includes('math')) {
    const katex = new URL('vendor/katex/katex.min.js', library);
    vm.runInContext(fs.readFileSync(katex, 'utf8'), context);
  }
  modules.forEach(load);
  boot.readData?.();
  deck?.prepare();
  boot.initialize();
  after.forEach(callback => callback());
  deck?.mount(OP._laser);
  if (readerState) OP._readerState.start();
  return { deck, document, html, stage, style, diagnostics, history, observed, fullscreen, animations, playback, location, OP,
    load,
    navigate(href, state = null) {
      location.href = new URL(href, location).href;
      context.history.state = state;
      windowEvents.dispatchEvent(new Event('popstate'));
    },
    changeHash(hash, event = 'hashchange', state = null) {
      location.hash = hash;
      context.history.state = state;
      windowEvents.dispatchEvent(new Event(event));
    },
    resize(width, height) {
      html.clientWidth = width;
      html.clientHeight = height;
      windowEvents.dispatchEvent(new Event('resize'));
    },
    scroll() { windowEvents.dispatchEvent(new Event('scroll')); },
    mutate(target, attributeName) {
      mutations.forEach(observer => {
        const { options } = observer;
        if (options.attributes && (target === observer.target || (options.subtree && observer.target.contains(target))) &&
          (!options.attributeFilter || options.attributeFilter.includes(attributeName))) {
          observer.callback([{ target, type: 'attributes', attributeName }]);
        }
      });
    },
    flush() { frames.splice(0).forEach(callback => callback()); },
    key(key, target = document.activeElement, props = {}) {
      const event = Object.assign(new Event('keydown', { cancelable: true }), { key }, props);
      Object.defineProperty(event, 'target', { value: target });
      event.composedPath = () => [target, document];
      document.dispatchEvent(event);
      if (!event.defaultPrevented) target.closest('dialog[open]')?.dispatchEvent(event);
      return event.defaultPrevented;
    },
    button(label) {
      return [...deck.chrome.querySelectorAll('button')].find(el => (el.getAttribute('aria-label') || el.textContent) === label);
    },
    click(link, props = {}) {
      const event = Object.assign(new Event('click', { cancelable: true }), { button: 0 }, props);
      Object.defineProperty(event, 'target', { value: link });
      link.href = new URL(link.getAttribute('href'), location).href;
      document.dispatchEvent(event);
      return event;
    }
  };
}

function stagePresentation(source, hash = '', shortcuts, options) {
  return presentation(source, '?present' + hash, shortcuts, options);
}

test('page view keeps wide live canvases and routes slide links and a single presentation visit', () => {
  const p = presentation(deckSource, '?example=1#sample%25notes', undefined, { modules: ['nav', 'controls'] });
  const [summary, measurements] = p.deck.slides;
  const notes = p.document.getElementById('sample%notes');
  const peak = summary.querySelector('[data-op-slide-group="peak"]');
  const fromHere = p.stage.querySelectorAll('.op-deck-actions button').at(-1);
  const original = p.location.href;

  assert.equal(p.html.classList.contains('op-deck-page'), true);
  assert.ok(p.document.querySelector('.op-controls-bar .op-deck-present'));
  assert.deepEqual(p.document.querySelectorAll('.op-outline-link').map(link => link.href), ['#summary', '#measurements']);
  assert.equal(p.deck.chrome.hidden, true);
  assert.equal(p.document.querySelector('.op-presentation-laser').hidden, true);
  assert.equal(p.deck.isHidden(peak), false);
  assert.equal(p.deck.isHidden(notes), false);
  assert.equal(notes.closest('details').open, true);
  assert.equal(notes.scrolled, true);
  p.stage.clientWidth = 1440;
  p.resize(1920, 1080);
  assert.equal(p.deck.scaleFor(notes), .75);
  assert.equal(p.key('PageDown'), false);
  assert.equal(p.key('Escape'), false);

  fromHere.click();
  assert.equal(p.location.searchParams.has('present'), true);
  assert.equal(p.location.hash, '#measurements');
  assert.equal(p.deck.chrome.hidden, false);
  assert.equal(p.deck.isHidden(summary), true);
  assert.equal(p.deck.isHidden(notes), true);
  assert.equal(p.document.activeElement, measurements);
  p.button('Previous').click();
  assert.equal(p.location.hash, '#summary');
  assert.equal(p.history.length, 1);
  const stageEntry = { ...p.history[0] };

  p.navigate(original);
  assert.equal(p.deck.presenting, false);
  assert.equal(p.deck.isHidden(notes), false);
  assert.equal(p.deck.isHidden(peak), false);
  p.navigate(stageEntry.href, stageEntry.state);
  assert.equal(p.deck.presenting, true);
  assert.equal(p.deck.isHidden(peak), false);
  assert.equal(p.key('Escape'), true);
  assert.equal(p.location.search, '?example=1');
  assert.equal(p.location.hash, '#summary');
  assert.equal(p.document.activeElement, summary);
  assert.equal(summary.scrolled, true);

  assert.equal(p.deck.go('#measurements-2'), true);
  assert.equal(p.document.activeElement, measurements.querySelector('h2'));
  assert.equal(p.document.activeElement.scrolled, true);
  assert.equal(p.deck.go('?example=1&present#sample%25notes'), true);
  assert.equal(p.deck.presenting, true);
  assert.equal(p.deck.isHidden(notes), false);
  p.button('Page view').click();
  assert.equal(p.location.hash, '#measurements');
  assert.equal(p.document.activeElement, measurements);
  assert.equal(measurements.scrolled, true);
  assert.equal(measurements.parentElement, p.stage);
});

test('slide overview filters by title or number, supports keyboard navigation, and preserves the current build', () => {
  const p = stagePresentation();
  const control = p.button('Overview');
  const dialog = p.document.getElementById(control.getAttribute('aria-controls'));
  const input = dialog.querySelector('input');
  const rows = dialog.querySelectorAll('li');
  const [first, second] = rows.map(row => row.querySelector('button'));
  const filter = value => {
    input.value = value;
    input.dispatchEvent(new Event('input'));
    return rows.filter(row => !row.hidden);
  };

  p.button('Next').click();
  control.click();
  assert.equal(p.document.activeElement, input);
  assert.match(first.textContent, /^1\. Response peaks after four minutes/);
  assert.equal(first.getAttribute('aria-current'), 'true');
  assert.equal(first.querySelector('span').textContent, 'Current slide · Step 1 of 1');
  assert.deepEqual(filter('missing'), []);
  assert.equal(dialog.querySelector('[role="status"]').textContent, 'No matching slides.');
  assert.deepEqual(filter(' ReSPoNse '), [rows[0]]);
  assert.equal(p.key('ArrowRight'), false);
  assert.equal(p.key('Enter'), true);
  assert.equal(dialog.hasAttribute('open'), false);
  assert.equal(p.document.activeElement, control);
  assert.equal(p.stage.querySelector('[data-op-slide-group="peak"]').inert, false);
  assert.equal(p.history.length, 0);

  control.click();
  assert.deepEqual(filter('2'), [rows[1]]);
  assert.equal(p.key('ArrowDown'), true);
  assert.equal(p.document.activeElement, second);
  assert.equal(p.key('ArrowUp'), true);
  assert.equal(p.document.activeElement, input);
  assert.equal(p.key('Escape'), true);
  assert.equal(p.document.activeElement, control);
  assert.equal(p.history.length, 0);

  control.click();
  assert.equal(input.value, '');
  filter('2');
  p.key('ArrowDown');
  second.click();
  assert.equal(p.document.activeElement, control);
  assert.equal(second.getAttribute('aria-current'), 'true');
  assert.equal(first.hasAttribute('aria-current'), false);
  assert.equal(p.location.hash, '#measurements');
  assert.deepEqual({ ...p.history[0].state.offprintPresentation }, { slide: 'measurements', step: 0 });
  p.changeHash('', 'popstate', { offprintPresentation: { slide: 'summary', step: 1 } });
  assert.equal(first.getAttribute('aria-current'), 'true');
  assert.equal(p.stage.querySelector('[data-op-slide-group="peak"]').inert, false);
  control.click();
  assert.equal(dialog.dispatchEvent(new Event('cancel', { cancelable: true })), false);
  assert.equal(p.document.activeElement, control);
  assert.equal(dialog.hasAttribute('open'), false);
});

test('Interactive slide overview uses packaged titles and sends selection through the deck route', () => {
  const routes = [];
  const p = presentation(deckSource, '', undefined, {
    presentationSlides: [['summary', 'Packaged summary', 1], ['measurements', 'Packaged results', 1]],
    presentationRoute: (position, ...route) => routes.push([{ ...position }, ...route])
  });
  p.stage.querySelector('.op-deck-present').click();
  const control = p.button('Overview');
  const dialog = p.document.getElementById(control.getAttribute('aria-controls'));
  const input = dialog.querySelector('input');
  control.click();
  assert.equal(p.deck.stepFromShell(1), false);
  input.value = 'packaged results';
  input.dispatchEvent(new Event('input'));
  assert.equal(p.key('Enter'), true);
  assert.deepEqual(routes, [
    [{ slide: 'summary', step: 0 }, 'summary', '', false, true],
    [{ slide: 'measurements', step: 0 }, 'measurements', 'summary', true, true]
  ]);
  assert.equal(p.history.length, 0);
  assert.equal(p.document.activeElement, control);
});

test('an exported deck replays keyed builds and hands fragment history to the export shell', () => {
  const routes = [];
  const opts = { presentationRoute: (position, ...route) => routes.push([{ ...position }, ...route]) };
  const first = presentation(deckSource, '', undefined, opts);
  assert.equal(first.deck.chrome.hidden, true);
  assert.equal(first.deck.stepFromShell(1), false);
  assert.ok(first.deck.show('sample%notes', null, true));
  assert.equal(first.document.activeElement.scrolled, true);
  assert.equal(routes.at(-1).at(-1), false);
  assert.equal(first.button('Fullscreen'), undefined);
  assert.equal(first.button('Rehearsal'), undefined);
  assert.equal(first.deck.chrome.querySelector('.op-rehearsal-overlay'), null);
  assert.ok(first.deck.show('sample%notes', null, true, true));
  assert.equal(first.document.activeElement.id, 'sample%notes');
  assert.equal(first.document.querySelector('details').open, true);
  assert.deepEqual(routes.at(-1), [{ slide: 'measurements', step: 2 }, 'sample%notes', 'sample%notes', true, true]);

  const saved = first.OP._readerState.capture();
  assert.deepEqual(first.history, []);
  assert.equal(first.key('ArrowLeft', first.button('Previous')), true);
  assert.deepEqual(routes.at(-1), [{ slide: 'measurements', step: 1 }, 'measurements', 'sample%notes', true, true]);
  assert.equal(first.click(first.document.querySelector('[href="#summary"]')).defaultPrevented, false);

  const returned = presentation(deckSource, '', undefined, opts);
  assert.equal(returned.OP._readerState.replay(saved).issues.length, 0);
  assert.ok(returned.deck.show('', { slide: 'measurements', step: 2 }, false, true));
  assert.deepEqual(routes.at(-1), [{ slide: 'measurements', step: 2 }, '', '', true, true]);
  assert.ok(returned.deck.show('summary', null, true, true));
  assert.equal(returned.key('ArrowRight'), true);
  assert.equal(returned.key('PageDown'), true);
  assert.deepEqual(routes.at(-1), [{ slide: 'measurements', step: 0 }, 'measurements', 'summary', true, true]);
  assert.ok(returned.deck.show('summary', { slide: 'summary', step: 1 }, false, true));
  assert.deepEqual(routes.at(-1), [{ slide: 'summary', step: 1 }, 'summary', 'summary', true, true]);
  returned.document.hasFocus = () => false;
  returned.document.body.focus();
  assert.equal(returned.deck.stepFromShell(1), true);
  assert.equal(returned.document.activeElement, returned.document.body);
  assert.deepEqual(routes.at(-1), [{ slide: 'measurements', step: 0 }, 'measurements', 'summary', true, true]);
  returned.document.hasFocus = () => true;
  let routeCount = routes.length;
  assert.equal(returned.key('PageDown', undefined, { repeat: true }), true);
  assert.equal(routes.length, routeCount);
  assert.equal(returned.key('PageDown'), true);
  assert.deepEqual(routes.at(-1), [{ slide: 'measurements', step: 1 }, 'measurements', 'measurements', true, true]);
  assert.equal(returned.deck.stepFromShell(-1), true);
  assert.deepEqual(routes.at(-1), [{ slide: 'measurements', step: 0 }, 'measurements', 'measurements', true, true]);
  returned.OP._zoom = { isOpen: () => true };
  routeCount = routes.length;
  assert.equal(returned.deck.stepFromShell(1), false);
  assert.equal(returned.deck.stepFromShell(0), false);
  assert.equal(routes.length, routeCount);
});

test('the isolated author frame applies one deck step per command alongside its own keyboard input', async () => {
  const { authorFrame } = load()._exportReader;
  const positions = [];
  const p = presentation(deckSource, '', { 'presentation.prev': null, 'presentation.next': 'Ctrl+PageDown' },
    { presentationRoute: position => positions.push({ ...position }) });
  const sent = [];
  const port = { postMessage: message => sent.push(message) };
  const detached = { remove() {} };
  const document = p.document;
  document.currentScript = detached;
  const query = document.querySelector.bind(document);
  document.querySelector = selector => selector.startsWith('meta') ? detached : query(selector);
  document.scrollingElement = { clientHeight: 900, scrollHeight: 1800, scrollTop: 0 };
  vm.runInNewContext(`(${authorFrame})('session', startInteractive, null, reading)`, {
    document, window: { OffPrint: p.OP }, AbortController,
    startInteractive: async () => p.OP._readerState,
    MessageChannel: class { port1 = port; },
    MutationObserver: class { observe() {} },
    ResizeObserver: class { observe() {} },
    reading: p.OP._reading, requestAnimationFrame: () => 1, getComputedStyle: () => ({}),
    addEventListener() {}, parent: { postMessage() {} }
  });
  const receive = data => port.onmessage({ data });
  await receive({ type: 'init', payload: { slides: [['summary', 'Summary', 1], ['measurements', 'Measurements', 1]] } });
  assert.equal(sent[0].type, 'ready', JSON.stringify(sent[0]));
  assert.equal(JSON.stringify(sent[0].navigationKeys), '[[],["Control+PageDown"],["1","3"]]');
  assert.equal(sent[1].type, 'progress');
  await receive({ type: 'step', direction: 1 });
  assert.deepEqual(positions, []);
  await receive({ type: 'scroll', fragment: 'summary', focus: true,
    position: { slide: 'summary', step: 0, presenting: true } });
  assert.equal(p.deck.presenting, true);
  positions.length = 0;
  await receive({ type: 'step', direction: 1 });
  assert.deepEqual(positions, [{ slide: 'summary', step: 1 }]);
  assert.equal(p.key('PageDown', undefined, { ctrlKey: true }), true);
  assert.equal(p.key('PageDown', undefined, { ctrlKey: true, repeat: true }), true);
  await receive({ type: 'step', direction: 1, key: 'PageDown' });
  assert.deepEqual(positions, [{ slide: 'summary', step: 1 }, { slide: 'measurements', step: 0 }]);
  await receive({ type: 'step', direction: 1 });
  assert.deepEqual(positions.at(-1), { slide: 'measurements', step: 1 });
  p.OP._zoom = { isOpen: () => true };
  await receive({ type: 'step', direction: 1 });
  assert.equal(positions.length, 3);
  p.OP._zoom = null;
  await receive({ type: 'page-view', extra: true });
  assert.equal(p.deck.presenting, true);
  await receive({ type: 'page-view' });
  assert.equal(p.deck.presenting, false);
  assert.equal(p.deck.chrome.hidden, true);
  assert.equal(p.document.getElementById('measurements').scrolled, true);
});

function captureHandout(p) {
  const queryAll = p.document.querySelectorAll.bind(p.document);
  p.document.querySelectorAll = selector => {
    if (selector.includes('figure:has(')) return [];
    if (selector.startsWith('style,link')) return queryAll('style,link[href]');
    return queryAll(selector);
  };
  p.document.implementation.createHTMLDocument = () => {
    const output = parseHTML('<!doctype html><title>Snapshot</title>');
    function copy(node) {
      if (node.nodeType !== 1) return output.createTextNode(node.textContent);
      const el = output.createElement(node.localName);
      for (const { name, value } of node.attributes) el.setAttribute(name, value);
      const properties = new Map(node === p.stage ? p.style : []);
      el.style = { removeProperty: name => properties.delete(name), getPropertyValue: name => properties.get(name) };
      el.remove = () => el.parentNode.childNodes.splice(el.parentNode.childNodes.indexOf(el), 1);
      el.append = (...nodes) => nodes.forEach(node => el.appendChild(node));
      node.childNodes.forEach(child => el.appendChild(copy(child)));
      return el;
    }
    output.importNode = copy;
    output.body.replaceWith = body => output.documentElement.replaceChild(body, output.body);
    return output;
  };
  p.load('page-snapshot');
  return p.OP._pageSnapshot.capture(undefined, { interactive: true });
}

test('Reader capture linearizes a mounted deck while keeping authored widget visibility', async () => {
  const source = deckSource.replace('Every run used the same starting conditions.</p>',
    'Every run used the same starting conditions.<span id="authored-hidden" hidden>Hidden</span></p>');
  const p = stagePresentation(source, '', undefined, { readerState: true });
  p.button('Rehearsal').dispatchEvent(new Event('click'));
  p.button('Overview').click();
  assert.equal(p.deck.chrome.querySelector('.op-rehearsal-panel').hidden, false);
  assert.ok(p.stage.querySelector('[data-op-slide-inactive] [data-op-slide-unrevealed]'));
  const snapshot = await captureHandout(p);
  const geometry = ['--op-slide-scale', '--op-slide-left', '--op-slide-top'];
  const stage = snapshot.body.querySelector('main');
  assert.equal(stage.hasAttribute('data-op-snapshot-deck'), true);
  assert.deepEqual(stage.children.map(node => node.id), ['summary', 'measurements']);
  assert.equal(stage.querySelectorAll('[data-op-slide-group]').length, 4);
  assert.ok(stage.querySelector('[id="sample%notes"]'));
  assert.equal(stage.querySelector('[data-op-slide-inactive],[data-op-slide-unrevealed],[inert],[hidden]'), null);
  assert.equal(snapshot.body.querySelector('.op-presentation-chrome, .op-presentation-laser, .op-rehearsal-panel, .op-rehearsal-overlay, .op-deck-actions'), null);
  assert.equal(snapshot.body.querySelector('.op-presentation-overview'), null);
  assert.ok(geometry.every(name => !stage.style.getPropertyValue(name)));
  assert.equal(p.stage.querySelector('#authored-hidden').hasAttribute('hidden'), true);
  assert.ok(snapshot.committed.views.some(([key]) => key.includes('"presentation"')));
});

test('deck startup and same-page links route stable slide and descendant fragments through history', () => {
  const p = stagePresentation(deckSource, '#sample%25notes');
  const [summary, measurements] = p.deck.slides;
  const notes = p.document.getElementById('sample%notes');
  assert.equal(summary.inert, true);
  assert.equal(measurements.inert, false);
  assert.equal(notes.closest('details').open, true);
  assert.equal(notes.scrolled, true);
  assert.equal(notes.closest('[data-op-slide-detail]').tabIndex, 0);
  assert.equal(p.deck.tools.hasAttribute('data-export-mounted'), true);
  const search = p.button('Search');
  assert.match(search.innerHTML, /^<svg /);
  search.dispatchEvent(new Event('click'));
  assert.equal(search.searchOpened, true);

  assert.equal(p.click(measurements.querySelector('a[href="#summary"]')).defaultPrevented, true);
  assert.equal(p.document.activeElement, summary);
  assert.equal(measurements.inert, true);
  assert.equal(measurements.parentElement, p.stage);
  assert.equal(new URL(p.history[0].href).hash, '#summary');
  assert.equal(p.click(summary.querySelector('a'), { ctrlKey: true }).defaultPrevented, false);
  assert.equal(p.history.length, 1);
  p.changeHash('#sample%25notes', 'popstate');
  assert.equal(p.document.activeElement, notes);
  assert.equal(p.click(measurements.querySelector('a[href="index.html"]')).defaultPrevented, false);
  assert.equal(p.deck.go('#measurements-2'), true);
  assert.equal(p.document.activeElement, measurements.querySelector('h2'));
  assert.equal(p.deck.go('#unknown'), false);
  p.changeHash('');
  assert.equal(summary.inert, false);
});

test('next and previous follow cumulative build groups with stable focus, animations, and history', () => {
  const p = stagePresentation(deckSource.replace('<p data-op-slide-group="peak">', '<p class="op-anim" data-op-slide-group="peak">'));
  const [summary, measurements] = p.deck.slides;
  const peak = summary.querySelector('[data-op-slide-group]');
  const conditions = measurements.querySelectorAll('[data-op-slide-group="conditions"]');
  const detail = measurements.querySelector('[data-op-slide-group="details"]');
  const progress = p.deck.chrome.querySelector('.op-presentation-progress');
  const previous = p.button('Previous');
  const next = p.button('Next');
  let pauses = 0;
  p.playback.set(peak, { pause: () => { pauses++; } });
  assert.equal(previous.getAttribute('aria-disabled'), 'true');
  assert.equal(peak.inert, true);
  assert.equal(progress.textContent, 'Slide 1 of 2 · Step 0 of 1');
  assert.equal(p.key('PageDown'), true);
  assert.equal(peak.inert, false);
  assert.equal(p.history.length, 0);
  const opening = p.animations.at(-1);
  const link = peak.querySelector('a');
  link.focus();
  previous.dispatchEvent(new Event('click'));
  assert.equal(p.document.activeElement, summary);
  assert.equal(peak.inert, true);
  assert.equal(pauses, 1);
  assert.equal(opening.cancelled, true);
  assert.equal(peak.hasAttribute('data-op-slide-leaving'), true);
  const reverse = p.animations.at(-1);
  assert.equal(p.key('ArrowRight'), true);
  assert.equal(reverse.cancelled, true);
  assert.equal(peak.hasAttribute('data-op-slide-leaving'), false);

  next.dispatchEvent(new Event('click'));
  assert.equal(p.document.activeElement, measurements);
  assert.equal(pauses, 2);
  assert.equal(summary.inert, true);
  assert.equal(peak.parentElement, summary);
  assert.equal(p.deck.chrome.querySelector('.op-presentation-count').textContent, '2 / 2');
  assert.equal(p.location.hash, '#measurements');
  assert.equal(p.history.length, 1);
  assert.ok(conditions.every(item => item.inert));
  assert.match(p.animations.findLast(item => item.el === measurements).frames[0].translate, /^22px/);

  assert.equal(p.key('PageDown'), true);
  assert.ok(conditions.every(item => !item.inert));
  assert.equal(detail.inert, true);
  assert.deepEqual(p.animations.slice(-2).map(item => item.options.delay), [0, 45]);
  assert.equal(summary.hasAttribute('data-op-slide-leaving'), false);
  p.key('ArrowRight');
  assert.equal(detail.inert, false);
  assert.equal(next.getAttribute('aria-disabled'), 'true');
  assert.equal(p.history[0].state.offprintPresentation.step, 2);
  const fullVisit = p.history[0].state;
  p.key('ArrowLeft');
  p.key('ArrowLeft');
  p.key('PageUp');
  assert.equal(peak.inert, false);
  assert.equal(p.location.hash, '#summary');
  p.changeHash('#measurements', 'popstate', fullVisit);
  p.changeHash('#measurements', 'hashchange', fullVisit);
  assert.equal(detail.inert, false);
  assert.equal(progress.textContent, 'Slide 2 of 2 · Step 2 of 2');

  assert.equal(p.deck.chrome.querySelector('select'), null);
});

test('the toolbar dock opens on hover or its toggle, shows a slide counter, and returns focus when closing', () => {
  const p = stagePresentation(deckSource, '', { 'presentation.next': 'N' }, { modules: ['tooltip', 'theme'] });
  const { chrome, tools } = p.deck;
  const toggle = p.button('Show presentation toolbar');
  const bar = p.document.getElementById(toggle.getAttribute('aria-controls'));
  const next = p.button('Next');
  const theme = tools.querySelector('.op-theme-toggle');
  const dock = chrome.querySelector('.op-presentation-dock');
  const hover = () => dock.hasAttribute('data-op-toolbar-hover');

  assert.equal(bar.contains(next), true);
  assert.equal(bar.contains(toggle), false);
  assert.equal(toggle.parentElement, dock);
  assert.equal(toggle.querySelector('.op-presentation-count').textContent, '1 / 2');
  assert.equal(bar.querySelector('[role="status"]').textContent, 'Slide 1 of 2 · Step 0 of 1');
  assert.equal(next.innerHTML, p.OP._icons.next);
  assert.equal(next.getAttribute('aria-keyshortcuts'), 'N');
  next.dispatchEvent(new Event('focus'));
  assert.equal(p.document.querySelector('.op-tooltip-hint').textContent, 'Next (N)');
  assert.match(theme.getAttribute('aria-label'), /Switch to Dark/);
  theme.dispatchEvent(new Event('click'));
  assert.match(theme.getAttribute('aria-label'), /Switch to Light/);
  assert.equal(theme.hasAttribute('title'), false);

  assert.equal(hover(), false);
  point(dock, 'pointerenter', 1190, 5, { pointerType: 'touch' });
  point(dock, 'pointerenter', 1190, 5, { pointerType: 'mouse', buttons: 1 });
  assert.equal(hover(), false);
  assert.equal(point(dock, 'pointerenter', 1190, 5, { pointerType: 'mouse', buttons: 0 }), false);
  assert.equal(hover(), true);
  point(dock, 'pointerleave', 900, 300, { pointerType: 'mouse' });
  assert.equal(hover(), false);

  assert.equal(toggle.getAttribute('aria-expanded'), 'false');
  toggle.dispatchEvent(new Event('click'));
  assert.equal(toggle.getAttribute('aria-expanded'), 'true');
  assert.equal(p.button('Hide presentation toolbar'), toggle);
  next.focus();
  next.dispatchEvent(new Event('click'));
  assert.equal(p.document.activeElement, next);
  toggle.dispatchEvent(new Event('click'));
  assert.equal(toggle.getAttribute('aria-expanded'), 'false');
  assert.equal(p.document.activeElement, toggle);
  assert.equal(p.button('Show presentation toolbar'), toggle);
});

test('deep links expose their build and reverse navigation clears a hidden fragment', () => {
  const p = stagePresentation(deckSource, '#sample%25notes');
  const notes = p.document.getElementById('sample%notes');
  const region = notes.closest('[data-op-slide-group]');
  assert.equal(region.inert, false);
  assert.equal(p.deck.go('#sample%25notes'), true);
  assert.equal(p.document.activeElement, notes);
  assert.equal(p.key('PageUp'), false);
  p.button('Previous').dispatchEvent(new Event('click'));
  assert.equal(region.inert, true);
  assert.equal(p.document.activeElement.id, 'measurements');
  assert.equal(p.location.hash, '#measurements');
  assert.equal(p.history.length, 0);
});

test('authored motion can be disabled and completed exit animations release their markers', () => {
  const source = deckSource.replace('data-op-slide-transition="slide"', 'data-op-slide-transition="none"')
    .replace('data-op-slide-group="peak"', 'data-op-slide-group="peak" data-op-slide-reveal="none"');
  const p = stagePresentation(source);
  const [summary, measurements] = p.deck.slides;
  const selected = [];
  p.deck.subscribe(slide => selected.push(slide.id));
  p.key('PageDown');
  p.key('PageDown');
  assert.deepEqual(selected, ['summary', 'measurements']);
  assert.equal(p.animations.length, 0);
  assert.equal(summary.inert, true);
  p.key('PageUp');
  assert.equal(measurements.hasAttribute('data-op-slide-leaving'), true);
  p.animations.at(-1).onfinish();
  assert.equal(measurements.hasAttribute('data-op-slide-leaving'), false);
  assert.equal(measurements.inert, true);
});

test('slide shortcuts are remappable and leave focused widgets and open overlays in control', () => {
  const source = deckSource.replace('<h1>Response', '<button>Widget</button><input><h1>Response');
  const p = stagePresentation(source, '', { 'presentation.next': 'Enter', 'presentation.prev': null });
  const [summary] = p.deck.slides;
  const next = p.button('Next');
  const previous = p.button('Previous');
  assert.equal(next.getAttribute('aria-keyshortcuts'), 'Enter');
  assert.equal(previous.hasAttribute('aria-keyshortcuts'), false);
  assert.equal(p.key('PageDown'), false);
  assert.equal(p.key('Enter', summary.querySelector('button')), false);
  assert.equal(p.key('Enter', summary.querySelector('input')), false);
  assert.equal(p.key('Enter', next), false);
  p.OP._zoom = { isOpen: () => true };
  assert.equal(p.key('Enter'), false);
  p.OP._zoom = null;
  p.OP._navigation = { drawer: { isOpen: () => true } };
  assert.equal(p.key('Enter'), false);
  p.OP._navigation = null;
  const panel = p.document.body.appendChild(p.document.createElement('div'));
  panel.setAttribute('popover', '');
  panel.setAttribute('data-test-popover-open', '');
  assert.equal(p.key('Enter'), false);
  panel.removeAttribute('data-test-popover-open');
  assert.equal(p.key('Enter'), true);
  assert.equal(p.key('ArrowLeft'), false);
});

test('deck Laser follows the scaled stage and releases capture and traces across navigation and fullscreen', () => {
  let time = 1000;
  const p = stagePresentation(deckSource, '', { 'presentation.laser': 'L' }, {
    modules: ['tooltip'], globals: { performance: { now: () => time } }
  });
  const cursor = p.button('Cursor');
  const laser = p.button('Laser');
  const surface = p.document.querySelector('.op-presentation-laser');
  const layer = surface.querySelector('.op-zoomtools-layer');
  const ring = surface.querySelector('.op-zoomtools-ring');
  const dot = surface.querySelector('.op-zoomtools-laser');
  const trail = surface.querySelector('.op-zoomtools-trail');
  layer.getBoundingClientRect = () => bounds(...['left', 'top', 'width', 'height'].map(name => parseFloat(surface.style[name])));
  let captured = null;
  layer.setPointerCapture = id => { captured = id; };
  layer.hasPointerCapture = id => captured === id;
  layer.releasePointerCapture = () => { captured = null; };

  assert.equal(cursor.getAttribute('aria-pressed'), 'true');
  assert.equal(laser.getAttribute('aria-keyshortcuts'), 'L');
  assert.equal(laser.hasAttribute('title'), false);
  laser.dispatchEvent(new Event('focus'));
  const hint = p.document.querySelector('.op-tooltip-hint');
  assert.equal(hint.hidden, false);
  assert.equal(hint.textContent, 'Laser (L)');
  assert.equal(point(layer, 'pointerdown', 20, 140), false);
  assert.equal(p.key('3'), false);
  assert.equal(p.key('L', p.button('Next'), { shiftKey: true }), false);
  assert.equal(p.key('l', p.button('Next')), true);
  assert.equal(cursor.getAttribute('aria-pressed'), 'false');
  assert.equal(laser.getAttribute('aria-pressed'), 'true');
  assert.deepEqual(layer.getBoundingClientRect(), bounds(0, 112.5, 1200, 675));
  point(layer, 'pointermove', 20, 142.5);
  assert.equal(ring.style.transform, 'translate(20px, 30px)');
  assert.equal(ring.hidden, false);

  assert.equal(point(layer, 'pointerdown', 20, 142.5), true);
  assert.equal(captured, 1);
  point(layer, 'pointermove', 900, 700, { pointerId: 2 });
  point(layer, 'pointermove', 60, 162.5, { getCoalescedEvents: () => [
    { clientX: 40, clientY: 142.5 }, { clientX: 60, clientY: 162.5 }
  ] });
  assert.equal(dot.style.transform, 'translate(60px, 50px)');
  assert.equal(trail.querySelector('.is-core').getAttribute('d'), 'M20,30Q40,30 50,40L60,50');
  point(layer, 'pointerup', -15, 102.5);
  assert.equal(captured, null);
  assert.equal(ring.hidden, true);
  time += 1000;
  p.flush();
  assert.equal(trail.children[0].getAttribute('opacity'), '0.840');

  const clean = () => {
    assert.equal(captured, null);
    assert.equal(trail.children.length, 0);
    assert.equal(dot.hidden, true);
    assert.equal(ring.hidden, true);
  };
  for (const type of ['pointercancel', 'lostpointercapture']) {
    point(layer, 'pointerdown', 20, 142.5);
    point(layer, type, 20, 142.5);
    clean();
  }
  for (const label of ['Next', 'Next', 'Fullscreen', 'Exit fullscreen', 'Cursor']) {
    point(layer, 'pointerdown', 20, 142.5);
    assert.equal(captured, 1);
    p.button(label).dispatchEvent(new Event('click'));
    clean();
  }
  assert.equal(layer.classList.contains('is-laser-active'), false);
  assert.equal(p.key('l'), true);
  point(layer, 'pointerdown', 20, 142.5);
  p.resize(1600, 600);
  clean();
  assert.ok(Math.abs(layer.getBoundingClientRect().left - 266.667) < 0.001);
  assert.equal(p.key('1'), true);
  assert.equal(point(layer, 'pointerdown', 800, 300), false);
});

test('nested figure zoom owns the laser until close and the deck resumes without a trace', () => {
  const p = stagePresentation(widgetSource, '#trial', undefined, { modules: ['zoom', 'zoomtools'] });
  p.button('Next').dispatchEvent(new Event('click'));
  const figure = p.stage.querySelector('figure');
  const deckLaser = p.button('Laser');
  const layer = p.document.querySelector('.op-presentation-laser .op-zoomtools-layer');
  assert.equal(p.key('3'), true);
  assert.equal(point(layer, 'pointerdown', 20, 20), true);
  assert.equal(layer.querySelectorAll('.is-core').length, 1);

  const zoom = p.OP._zoom;
  assert.equal(zoom.open(figure), true);
  const { overlay } = zoom.snapshot();
  const zoomLayer = overlay.querySelector('.op-zoomtools-layer');
  assert.equal(layer.classList.contains('is-laser-active'), false);
  assert.equal(layer.querySelectorAll('.is-core').length, 0);
  assert.equal(deckLaser.getAttribute('aria-pressed'), 'true');
  assert.equal(p.OP._zoomTools.active(), 'cursor');
  assert.equal(p.key('3'), true);
  assert.equal(p.OP._zoomTools.active(), 'laser');
  assert.equal(point(zoomLayer, 'pointerdown', 20, 20), true);
  assert.equal(zoomLayer.querySelectorAll('.is-core').length, 1);
  assert.equal(p.key('1'), true);
  assert.equal(p.OP._zoomTools.active(), 'cursor');
  assert.equal(deckLaser.getAttribute('aria-pressed'), 'true');
  assert.equal(p.key('3'), true);
  assert.equal(point(zoomLayer, 'pointerdown', 100, 100), true);
  assert.equal(p.key('Escape'), true);
  assert.equal(layer.classList.contains('is-laser-active'), false);
  const transition = new Event('transitionend');
  Object.defineProperty(transition, 'target', { value: overlay });
  overlay.dispatchEvent(transition);
  assert.equal(zoom.isOpen(), false);
  assert.equal(layer.classList.contains('is-laser-active'), true);
  assert.equal(layer.querySelectorAll('.is-core').length, 0);
  assert.equal(!!zoomLayer.parentNode, false);
  assert.equal(zoomLayer.querySelectorAll('.is-core').length, 0);
});

test('the stage centers with a 1× cap, refits on fullscreen changes, and diagnoses oversized slides', () => {
  const p = stagePresentation();
  const [summary, measurements] = p.deck.slides;
  const geometry = () => Array.from(p.style.values());
  assert.deepEqual(geometry(), [0.625, '0px', '112.5px']);
  p.resize(2560, 1440);
  assert.deepEqual(geometry(), [1, '320px', '180px']);
  p.resize(1600, 600);
  assert.equal(p.style.get('--op-slide-scale'), 600 / 1080);
  assert.ok(Math.abs(parseFloat(p.style.get('--op-slide-left')) - 266.667) < 0.001);
  assert.equal(p.style.get('--op-slide-top'), '0px');

  const control = p.button('Fullscreen');
  assert.equal(control.innerHTML, p.OP._icons.fullscreen);
  p.html.clientWidth = 1280;
  p.html.clientHeight = 720;
  control.dispatchEvent(new Event('click'));
  assert.equal(p.document.fullscreenElement, p.html);
  assert.equal(p.button('Exit fullscreen'), control);
  assert.equal(control.innerHTML, p.OP._icons.exitFullscreen);
  assert.deepEqual(geometry(), [2 / 3, '0px', '0px']);
  control.dispatchEvent(new Event('click'));
  assert.deepEqual(p.fullscreen, ['enter', 'exit']);
  assert.equal(p.button('Fullscreen'), control);
  assert.equal(control.innerHTML, p.OP._icons.fullscreen);

  Object.assign(summary, { clientWidth: 1920, scrollWidth: 1950, clientHeight: 1080, scrollHeight: 1080 });
  Object.assign(measurements, { clientWidth: 1920, scrollWidth: 1920, clientHeight: 1080, scrollHeight: 1080 });
  measurements.querySelector('[data-op-slide-detail]').scrollHeight = 990;
  p.flush();
  assert.ok(p.observed.includes(measurements));
  assert.deepEqual(p.diagnostics.map(({ code, target }) => [code, target.id]), [['slide-overflow', 'summary']]);
});

test('rehearsal reports live build and opening slide clipping, and keeps reachable scrolled controls clear', () => {
  const source = deckSource.replace('<details>', '<div><button id="scroll-control">Scroll control</button></div><details>');
  const styles = new Map();
  const p = stagePresentation(source, '', undefined, { globals: { getComputedStyle: el => styles.get(el) || {} } });
  const [summary, measurements] = p.deck.slides;
  const title = summary.querySelector('h1');
  const detail = measurements.querySelector('[data-op-slide-detail]');
  const control = detail.querySelector('#scroll-control');
  p.stage.getBoundingClientRect = () => bounds(0, 0, 1200, 675);
  title.getBoundingClientRect = () => bounds(-20, 20, 300, 60);
  summary.querySelector('a').getBoundingClientRect = () => bounds(1180, 100, 55, 30);
  measurements.querySelector('h2').getBoundingClientRect = () => bounds(30, 650, 300, 45);
  detail.getBoundingClientRect = () => bounds(0, 400, 400, 100);
  detail.querySelectorAll('*').forEach(el => { el.getBoundingClientRect = () => bounds(20, 410, 150, 30); });
  control.getBoundingClientRect = () => bounds(20, 700, 150, 30);
  Object.assign(detail, { clientWidth: 640, clientHeight: 160, scrollWidth: 640, scrollHeight: 600 });
  styles.set(detail, { overflowX: 'auto', overflowY: 'auto' });
  styles.set(summary, { paddingTop: '84px', paddingLeft: '112px' });
  const toggle = p.button('Rehearsal');
  const panel = p.deck.chrome.querySelector('.op-rehearsal-panel');
  const overlay = p.deck.chrome.querySelector('.op-rehearsal-overlay');
  const rows = () => panel.querySelectorAll('li').filter(row => !row.hidden);
  const markers = () => overlay.querySelectorAll('.op-rehearsal-mark');
  assert.equal(panel.hidden, true);
  assert.equal(overlay.hidden, true);
  toggle.dispatchEvent(new Event('click'));
  assert.equal(toggle.getAttribute('aria-expanded'), 'true');
  assert.equal(p.document.activeElement.textContent, 'Close rehearsal');
  assert.equal(overlay.querySelector('.op-rehearsal-safe').style.left, '70px');
  assert.deepEqual(rows().map(row => row.querySelector('a').getAttribute('href')), ['#summary', '#measurements']);
  assert.match(rows()[1].textContent, /opening step/);
  assert.equal(markers().length, 1);
  assert.equal(p.stage.hasAttribute('data-op-rehearsal-measuring'), false);

  p.button('Next').dispatchEvent(new Event('click'));
  p.flush();
  assert.match(rows()[0].textContent, /step 1 of 1/);
  assert.equal(markers().length, 2);
  assert.equal(markers().filter(mark => mark.hasAttribute('data-op-rehearsal-control')).length, 1);
  title.getBoundingClientRect = () => bounds(0, 20, 300, 60);
  p.mutate(title, 'style');
  p.flush();
  assert.equal(markers().length, 1);

  assert.equal(p.click(rows()[1].querySelector('a')).defaultPrevented, true);
  p.flush();
  assert.equal(p.document.activeElement, measurements);
  assert.equal(rows().length, 1);
  assert.equal(rows()[0].querySelector('a').getAttribute('aria-current'), 'location');
  p.button('Next').dispatchEvent(new Event('click'));
  p.button('Next').dispatchEvent(new Event('click'));
  p.flush();
  assert.equal(markers().length, 1);
  styles.set(detail, { overflowX: 'clip', overflowY: 'clip' });
  p.mutate(detail, 'class');
  p.flush();
  assert.equal(markers().length, 2);
  assert.equal(markers().filter(mark => mark.hasAttribute('data-op-rehearsal-control')).length, 1);

  p.button('Fullscreen').dispatchEvent(new Event('click'));
  assert.equal(panel.hidden, true);
  assert.equal(overlay.hidden, true);
  assert.equal(toggle.hidden, true);
  assert.equal(markers().length, 0);
  p.button('Exit fullscreen').dispatchEvent(new Event('click'));
  assert.equal(toggle.hidden, false);
  assert.equal(panel.hidden, true);
  toggle.dispatchEvent(new Event('click'));
  assert.equal(p.key('Escape'), true);
  assert.equal(p.document.activeElement, toggle);

  const css = fs.readFileSync(new URL('css/presentation.css', library), 'utf8');
  const print = css.slice(css.indexOf('@media print'));
  assert.match(print, /:is\([^)]*\.op-rehearsal-panel, \.op-rehearsal-overlay[^)]*\) \{ display: none; \}/);
});

test('invalid deck sections retain their authored reading order', () => {
  for (const source of [
    deckSource.replace('id="summary"', ''),
    deckSource.replace('id="summary"', 'id="two words"'),
    deckSource.replace('id="summary"', 'id="measurements"'),
    deckSource.replace('</section>\n    <section', '<div data-op-slide id="nested"></div></section>\n    <section'),
    deckSource.replace('<main class="op-page">', '<main class="op-page"><p>Outside a slide</p>')
  ]) {
    const p = stagePresentation(source);
    assert.equal(p.deck.stage, undefined);
    assert.equal(p.html.classList.contains('op-presentation'), false);
    assert.equal(p.stage.querySelectorAll('section[data-op-slide]').length, 2);
    assert.equal(p.stage.querySelector('[inert]'), null);
    assert.ok(p.diagnostics.every(item => item.code === 'slide-markup'));
    assert.ok(p.diagnostics.length);
  }
});

test('the entry selects presentation independently of the site, profile, and feature settings', async () => {
  const reading = page({ config: { mode: 'reading' }, site: { profile: 'none', mode: 'presentation' } });
  const deck = page({ lateConfig: { mode: 'presentation', profile: 'none', features: { theme: true } } });
  const missing = page({ config: { mode: 'presentation', profile: 'none' }, fail: ['offprint/css/presentation.css'] });
  const unknown = page({ config: { profile: 'none', mode: 'slides' } });
  const gridless = page({ config: { mode: 'presentation', profile: 'none', features: { grid: false } } });
  await Promise.all([reading.start(), deck.start(), missing.start(), unknown.start(), gridless.start()]);
  assert.ok(deck.loads.includes('offprint/js/grid.js') && deck.loads.includes('offprint/css/grid.css'));
  assert.equal(reading.loads.includes('offprint/js/grid.js'), false);
  assert.equal(gridless.loads.includes('offprint/js/grid.js'), false);
  assert.equal(reading.loads.includes('offprint/js/presentation.js'), false);
  assert.equal(reading.loads.includes('offprint/js/laser.js'), false);
  assert.equal(deck.loads.includes('offprint/js/presentation.js'), true);
  assert.ok(deck.loads.includes('offprint/js/laser.js') && deck.loads.includes('offprint/css/laser.css'));
  assert.equal(deck.loads.includes('offprint/js/zoom.js'), false);
  assert.equal(deck.loads.includes('offprint/js/theme.js'), true);
  assert.equal(deck.loads.includes('offprint/js/nav.js'), false);
  assert.deepEqual(deck.events.map(event => event.detail.code), ['slide-markup']);
  assert.deepEqual(missing.events.map(event => event.detail.code), ['asset']);
  assert.deepEqual(unknown.events.map(event => event.detail.code), ['page-mode']);
});

test('the offline search builder indexes mixed pages by slide and descendant heading', async () => {
  const { jobs } = await inspect(fixture.pathname, { search: true });
  assert.equal(jobs.length, 1);
  assert.equal(jobs[0].errors.length, 0);
  const window = {};
  vm.runInNewContext(jobs[0].script, { window });
  const [reading, deck] = window.OffPrintSearch.pages;
  assert.equal(reading.title, 'Field notes');
  assert.equal(deck.title, 'Response deck');
  assert.deepEqual(Array.from(deck.outline, item => item.id), ['summary', 'measurements']);
  assert.deepEqual(Array.from(deck.sections, item => item.id), ['', 'summary', 'measurements', 'sample%notes']);
  assert.match(deck.sections[1].text, /three runs share the same peak/);
  assert.match(deck.sections[3].text, /Measurements started at minute zero/);
});

test('math, data, chart, timeline, parameters and quiz mount in both modes and survive deck revisits', () => {
  const manifest = {};
  vm.runInNewContext(fs.readFileSync(new URL('site.js', fixture), 'utf8'), { window: manifest });
  const modules = ['highlight', 'math', 'data', 'choices', 'params', 'chart', 'detail', 'diagram', 'timeline', 'quiz'];
  for (const file of ['index.html', 'widgets.html']) {
    let time = 100;
    const p = stagePresentation(fs.readFileSync(new URL(file, fixture), 'utf8'), '', undefined, {
      reading: file === 'index.html', site: manifest.OffPrintSite, modules, globals: { Date: class extends Date {
        static now() { return time; }
      } }
    });
    const doc = p.document;
    const gain = doc.querySelector('input[data-op-parameter]');
    const calc = doc.querySelector('[data-op-bind]');
    const chartHost = doc.querySelector('[data-op-chart]');
    const chart = p.OP._chart.get(chartHost);
    const timeline = p.OP._timeline.get(doc.querySelector('.op-timeline'));
    const quizHost = doc.querySelector('[data-op-quiz]');
    const quiz = p.OP.quiz.get(quizHost);
    assert.match(doc.querySelector('.op-math').innerHTML, /class="katex"/);
    assert.equal(doc.querySelector('[data-op-data-view]').querySelectorAll('tbody tr').length, 3,
      p.diagnostics.map(item => item.message).join('\n'));
    assert.ok(chart && timeline && quiz, p.diagnostics.map(item => item.message).join('\n'));
    if (p.deck) {
      assert.ok(p.deck.isHidden(chartHost));
      p.button('Next').dispatchEvent(new Event('click'));
      p.button('Next').dispatchEvent(new Event('click'));
      assert.equal(p.deck.isHidden(chartHost), false);
    }
    gain.value = '3';
    gain.dispatchEvent(new Event('input'));
    p.flush();
    assert.equal(calc.textContent, '6');
    chart.setRange([0, 2]);
    timeline.select('peak');
    assert.deepEqual(Array.from(chart.range()), [0, 2]);
    assert.equal(p.OP.selection.group('trial-events').snapshot().key, 'peak');
    quizHost.querySelector('.op-quiz-start').dispatchEvent(new Event('click'));
    assert.equal(quiz.state().expanded, true);
    const links = quizHost.querySelector('.op-quiz-match-links');
    assert.ok(links);
    const box = links.parentElement;
    const left = box.querySelector('[data-op-side="left"][data-op-index="0"]');
    const right = box.querySelector('[data-op-side="right"][data-op-index="0"]');
    Object.assign(box, { clientWidth: 500, clientHeight: 200 });
    const scale = p.deck?.scaleFor(box) ?? 1;
    links.getBoundingClientRect = () => bounds(100, 120, 500 * scale, 200 * scale);
    left.getBoundingClientRect = () => bounds(100, 120, 150 * scale, 40 * scale);
    right.getBoundingClientRect = () => bounds(100 + 350 * scale, 120, 150 * scale, 40 * scale);
    left.setPointerCapture = () => {};
    left.hasPointerCapture = () => false;
    doc.elementFromPoint = x => x > 100 + 300 * scale ? right : left;
    const point = (type, x) => left.dispatchEvent(Object.assign(new Event(type, { cancelable: true }),
      { button: 0, pointerId: 1, clientX: 100 + x * scale, clientY: 120 + 20 * scale }));
    p.flush();
    point('pointerdown', 150);
    point('pointermove', 350);
    point('pointerup', 350);
    const path = links.querySelector('.op-quiz-match-link');
    assert.equal(path.getAttribute('d'), 'M150 20C250 20 250 20 350 20');
    if (p.deck) {
      point('pointerdown', 150);
      time += 500;
      p.button('Previous').dispatchEvent(new Event('click'));
      assert.ok(p.deck.isHidden(quizHost));
      assert.equal(links.querySelector('.op-quiz-match-drag'), null);
      assert.equal(quiz.state().time, 500);
      time += 2000;
      p.button('Previous').dispatchEvent(new Event('click'));
      p.button('Next').dispatchEvent(new Event('click'));
      p.button('Next').dispatchEvent(new Event('click'));
      assert.strictEqual(p.OP._chart.get(chartHost), chart);
      assert.strictEqual(p.OP.quiz.get(quizHost), quiz);
      assert.strictEqual(quizHost.querySelector('.op-quiz-match-links'), links);
      assert.strictEqual(links.querySelector('.op-quiz-match-link'), path);
      assert.equal(quiz.state().time, 500);
      assert.equal(quiz.state().expanded, true);
      assert.deepEqual(Array.from(chart.range()), [0, 2]);
      assert.equal(timeline.snapshot().key, 'peak');
      assert.equal(calc.textContent, '6');

      p.button('Page view').click();
      assert.equal(p.deck.presenting, false);
      assert.equal(p.deck.isHidden(quizHost), false);
      assert.strictEqual(p.OP._chart.get(chartHost), chart);
      assert.strictEqual(p.OP.quiz.get(quizHost), quiz);
      assert.strictEqual(links.querySelector('.op-quiz-match-link'), path);
      assert.deepEqual(Array.from(chart.range()), [0, 2]);
      assert.equal(gain.value, '3');
      assert.equal(timeline.snapshot().key, 'peak');
      p.stage.querySelector('.op-deck-present').click();
      assert.equal(p.deck.presenting, true);
      assert.deepEqual(Array.from(chart.range()), [0, 2]);
      assert.equal(quiz.state().expanded, true);
    }
    assert.deepEqual(p.diagnostics, []);
  }
});

test('slide builds and explicit scroll regions govern reveals and viewport overlays', () => {
  const p = stagePresentation(widgetSource, '', undefined, { modules: ['reveal', 'dropdowns', 'detail', 'zoom'] });
  const region = p.stage.querySelector('[data-op-slide-detail]');
  const samples = p.document.getElementById('raw-samples');
  const chart = region.querySelector('figure');
  const trigger = region.querySelector('button[popovertarget]');
  const panel = p.document.getElementById('trial-menu');
  region.getBoundingClientRect = () => bounds(100, 120, 250, 175);
  Object.assign(region, { clientTop: 0, clientHeight: 280, scrollHeight: 900, scrollTop: 0,
    clientWidth: 380, offsetWidth: 400 });
  chart.getBoundingClientRect = () => bounds(120, 130, 210, 80);
  samples.getBoundingClientRect = () => bounds(120, 320, 120, 24);
  trigger.getBoundingClientRect = () => bounds(120, 180, 100, 25);
  panel.offsetWidth = 220;
  panel.hidePopover = () => panel.removeAttribute('data-test-popover-open');
  p.flush();
  assert.equal(samples.classList.contains('op-revealed'), false);
  p.button('Next').dispatchEvent(new Event('click'));
  p.button('Next').dispatchEvent(new Event('click'));
  p.flush();
  assert.equal(samples.classList.contains('op-revealed'), false);

  samples.getBoundingClientRect = () => bounds(120, 225, 120, 24);
  region.scrollTop = 350;
  p.scroll();
  p.flush();
  assert.equal(samples.classList.contains('op-revealed'), true);

  p.OP._detail.scrollport(region);
  const hover = x => region.dispatchEvent(Object.assign(new Event('pointermove'), { clientX: x, pointerType: 'mouse' }));
  hover(336);
  assert.equal(region.classList.contains('op-scrollbar-hover'), false);
  hover(344);
  assert.equal(region.classList.contains('op-scrollbar-hover'), true);

  panel.setAttribute('data-test-popover-open', '');
  const stop = p.OP._dropdowns.follow(trigger, panel);
  assert.equal(panel.style.left, '120px');
  assert.equal(panel.style.top, '211px');
  assert.equal(p.deck.scaleFor(panel), 1);
  trigger.getBoundingClientRect = () => bounds(120, 300, 100, 25);
  p.scroll();
  assert.equal(panel.matches(':popover-open'), false);
  stop();

  assert.equal(p.OP._zoom.open(chart), true);
  const placeholder = p.OP._zoom.snapshotPlacement().placeholder;
  assert.equal(placeholder.style.height, '128px');
  assert.equal(p.deck.scaleFor(chart), 1);
  p.button('Previous').dispatchEvent(new Event('click'));
  assert.equal(p.OP._zoom.isOpen(), false);
  assert.equal(chart.parentElement, region);
  assert.equal(region.scrollTop, 350);
});

test('a slide bubble keeps its fragment target mounted and exposes it on a deep link', () => {
  const p = stagePresentation(deckSource, '', undefined, { modules: ['bubble'] });
  const target = p.document.getElementById('sample%notes');
  const sheet = target.closest('.op-bubble-sheet');
  const bubble = sheet.parentElement;
  assert.equal(p.deck.isHidden(target), true);
  assert.equal(bubble.getAttribute('aria-expanded'), 'false');
  assert.equal(p.deck.go('#sample%25notes'), true);
  assert.equal(p.deck.isHidden(target), false);
  assert.equal(bubble.getAttribute('aria-expanded'), 'true');
  assert.strictEqual(p.document.activeElement, target);
  assert.strictEqual(p.document.getElementById('sample%notes'), target);
});

test('the docs decks mount their layouts, grids, steps, and live charts without diagnostics', () => {
  const read = path => fs.readFileSync(new URL('../../docs/pages/' + path, 'file://' + __filename), 'utf8');
  const layouts = slide => slide.getAttribute('data-op-slide-layout') || slide.getAttribute('data-op-grid-preset') ||
    slide.getAttribute('data-op-grid') || slide.querySelector('[data-op-grid-preset]')?.getAttribute('data-op-grid-preset') || null;
  const starter = presentation(read('recipes/starter-deck.html'), '', undefined, { modules: ['grid', 'chart'] });
  assert.deepEqual(starter.diagnostics, []);
  assert.deepEqual([...starter.deck.slides].map(layouts), ['title', 'metrics', 'columns', 'title']);
  assert.ok(starter.OP._chart.get(starter.document.querySelector('#load-time-chart')));
  assert.equal(starter.document.querySelectorAll('.op-stat').length, 3);

  const demo = presentation(read('hierarchy/slideology.html'), '', undefined, { modules: ['grid', 'chart', 'chart-intervals'] });
  assert.deepEqual(demo.diagnostics, []);
  assert.deepEqual([...demo.deck.slides].map(layouts),
    ['title', 'split', 'columns', 'metrics', 'columns', 'range range notes', 'figure', null, 'thirds']);
  const charts = demo.document.querySelectorAll('[data-op-chart]');
  assert.equal(charts.length, 5);
  charts.forEach(host => assert.ok(demo.OP._chart.get(host), host.id));
  const verbs = new Set(demo.deck.slides.flatMap(slide => (slide.getAttribute('data-op-slide-steps') || '').split(/[;,]/)
    .map(clause => clause.trim().split(/\s+/)[0]).filter(word => ['hide', 'dim', 'focus', 'zoom'].includes(word))));
  assert.deepEqual([...verbs].sort(), ['dim', 'focus', 'hide', 'zoom']);
  for (const deck of [starter, demo]) {
    deck.document.querySelectorAll('[data-op-grid-ready]').forEach(grid => assert.equal(grid.getAttribute('data-op-grid-context'), 'slide'));
  }
  const css = fs.readFileSync(new URL('css/presentation.css', library), 'utf8');
  assert.ok(css.indexOf('[data-op-slide-layout="title"]') < css.indexOf('@media print'));
  assert.doesNotMatch(css, /data-op-slide-layout="(figure|columns)"/);
});

test('presentation attributes report removed, misplaced, and unknown values', () => {
  const p = presentation(deckSource.replace(/<main class="op-page">[\s\S]*<\/main>/, `<main class="op-page">
    <section data-op-slide id="legacy" data-op-slide-layout="columns" data-op-slide-transition="spin">
      <h2>Legacy</h2>
      <p data-op-slide-build="old">Old build</p>
      <div data-op-slide-layout="title" data-op-slide-steps="old"><p data-op-slide-reveal="fade" data-op-slide-colour="red">Loose</p></div>
    </section>
    <section data-op-slide id="current" data-op-slide-layout="poster"><h2>Current</h2><p data-op-slide-group="ok">Fine</p></section>
  </main>`));
  assert.deepEqual(p.diagnostics.filter(entry => ['slide-attribute', 'slide-motion'].includes(entry.code))
    .map(entry => entry.code + ': ' + entry.message), [
    'slide-attribute: Unknown data-op-slide-layout value "columns".',
    'slide-attribute: Unknown presentation attribute data-op-slide-build.',
    'slide-attribute: data-op-slide-layout applies only to a slide section.',
    'slide-attribute: data-op-slide-steps applies only to a slide section.',
    'slide-attribute: data-op-slide-reveal applies only to a slide group.',
    'slide-attribute: Unknown presentation attribute data-op-slide-colour.',
    'slide-motion: Unknown data-op-slide-transition value "spin".',
    'slide-attribute: Unknown data-op-slide-layout value "poster".'
  ]);
  const fix = p.diagnostics.find(entry => entry.message.includes('"columns"'));
  assert.equal(fix.correction, 'Use data-op-grid-preset="columns" on the slide.');
  assert.equal(p.document.querySelector('[data-op-slide-build]').hasAttribute('data-op-slide-unrevealed'), false);
  assert.equal(p.document.querySelectorAll('.op-deck-steps .op-pill-count').map(el => el.textContent).join(' | '), 'Step 1 of 1');
});

test('deck print pagination applies to source decks and Reader handouts without hiding builds', () => {
  const css = fs.readFileSync(new URL('css/presentation.css', library), 'utf8');
  const print = css.slice(css.indexOf('@media print'));
  const scope = ':is(.op-presentation-stage, [data-op-snapshot-deck]) > [data-op-slide]';
  assert.ok(print.includes(`${scope} :is(h1, h2, h3, h4, .op-eyebrow) {\n    break-after: avoid;`));
  assert.ok(print.includes(`${scope} figure:not(:has(table:not([hidden], [hidden] *))),`));
  assert.ok(print.includes(`${scope} figure > figcaption:last-child { break-before: avoid; }`));
  assert.doesNotMatch(print, /table\s*(,[^{]*)?\{[^}]*break-inside: avoid|data-op-slide-(build|detail|unrevealed)|visibility|opacity/);
  assert.equal(print.match(/display: none/g).length, 1);
});

function presenterWindow() {
  const document = parseHTML('<!doctype html><html><head></head><body></body></html>');
  const events = new EventTarget();
  const docEvents = new EventTarget();
  const intervals = new Set();
  const node = Object.getPrototypeOf(Object.getPrototypeOf(document.body));
  node.cloneNode ||= function (deep) {
    if (this.nodeType !== 1) return this.ownerDocument.createTextNode(this.nodeValue ?? '');
    const copy = this.ownerDocument.createElement(this.localName);
    this.attributes.forEach(({ name, value }) => copy.setAttribute(name, value));
    if (deep) this.childNodes.forEach(child => copy.appendChild(child.cloneNode(true)));
    return copy;
  };
  const wrap = el => {
    const target = new EventTarget();
    el.addEventListener = target.addEventListener.bind(target);
    el.dispatchEvent = target.dispatchEvent.bind(target);
    el.append = (...nodes) => nodes.forEach(child => el.appendChild(child));
    el.replaceChildren = (...nodes) => { el.textContent = ''; el.append(...nodes); };
    el.click = () => el.dispatchEvent(new Event('click'));
    el.clientWidth = 640;
    const properties = new Map();
    el.style = { setProperty: (key, value) => properties.set(key, value), removeProperty: key => properties.delete(key),
      getPropertyValue: key => properties.get(key) || '' };
    Object.defineProperty(el, 'hidden', { get: () => el.hasAttribute('hidden'), set: on => on ? el.setAttribute('hidden', '') :
      el.removeAttribute('hidden') });
    return el;
  };
  const create = document.createElement.bind(document);
  document.createElement = tag => wrap(create(tag));
  document.addEventListener = docEvents.addEventListener.bind(docEvents);
  document.dispatchEvent = docEvents.dispatchEvent.bind(docEvents);
  const writes = [];
  document.open = () => { document.head.textContent = ''; document.body.textContent = ''; };
  document.write = html => writes.push(html);
  document.close = () => {};
  const win = {
    document, closed: false, focused: 0,
    focus() { win.focused++; },
    close() { win.closed = true; },
    setInterval(fn) { intervals.add(fn); return fn; },
    clearInterval(fn) { intervals.delete(fn); },
    addEventListener: events.addEventListener.bind(events),
    dispatchEvent: events.dispatchEvent.bind(events)
  };
  const text = selector => document.querySelector(selector)?.textContent;
  return { win, document, writes, intervals, text,
    button: label => document.querySelectorAll('button').find(el => el.textContent === label),
    key(key) {
      const event = Object.assign(new Event('keydown', { cancelable: true }), { key });
      Object.defineProperty(event, 'target', { value: document.body });
      document.dispatchEvent(event);
      return event.defaultPrevented;
    },
    snapshot: pane => document.querySelector('.' + pane + ' .op-presenter-frame main > section')
  };
}

test('the presenter window follows deck input, forwards its own steps, and keeps local notes out of the deck', async () => {
  const popup = presenterWindow();
  const opened = [];
  const p = stagePresentation(deckSource, '', undefined, { globals: { open: (...args) => { opened.push(args); return popup.win; } } });
  const loaded = [];
  p.OP._boot.load = url => { loaded.push(url); p.load('presenter'); return Promise.resolve(true); };
  p.button('Presenter').click();
  await Promise.resolve();
  await Promise.resolve();
  assert.deepEqual(opened[0].slice(0, 2), ['', 'offprint-presenter']);
  assert.match(loaded[0], /\/offprint\/js\/presenter\.js$/);
  assert.match(popup.writes[0], /^<!doctype html>/);
  const links = popup.document.head.querySelectorAll('link').map(link => link.getAttribute('href'));
  assert.ok(links.includes(new URL('../../../offprint/offprint.css', p.location).href));
  assert.ok(links.some(href => href.endsWith('/offprint/css/presenter.css')));
  assert.equal(popup.document.querySelector('base').getAttribute('href'), p.location.href.split('#')[0]);
  const position = () => popup.text('.op-presenter-position');
  const nextCaption = () => popup.text('.op-presenter-next .op-presenter-caption');
  const revealed = pane => popup.snapshot(pane).querySelectorAll('[data-op-slide-group]')
    .map(el => el.hasAttribute('data-op-slide-unrevealed') ? 0 : 1);

  assert.equal(position(), 'Slide 1 of 2 · Response peaks after four minutes · Step 0 of 1');
  assert.equal(popup.snapshot('op-presenter-current').id, 'summary');
  assert.ok(popup.snapshot('op-presenter-current').hasAttribute('inert'));
  assert.deepEqual(revealed('op-presenter-current'), [0]);
  assert.equal(nextCaption(), 'Next step · Step 1 of 1 (peak)');
  assert.deepEqual(revealed('op-presenter-next'), [1]);
  assert.equal(popup.document.querySelector('.op-presenter-stage').style.getPropertyValue('--op-presenter-scale'), String(640 / 1920));

  assert.equal(p.key('ArrowRight'), true);
  assert.equal(position(), 'Slide 1 of 2 · Response peaks after four minutes · Step 1 of 1');
  assert.equal(nextCaption(), 'Next slide · 2. Measurements');
  assert.equal(popup.key('PageDown'), true);
  assert.equal(p.location.hash, '#measurements');
  assert.equal(position(), 'Slide 2 of 2 · Measurements · Step 0 of 2');
  assert.equal(popup.snapshot('op-presenter-current').id, 'measurements');
  popup.button('Next').click();
  popup.button('Next').click();
  assert.equal(nextCaption(), 'End of deck');
  assert.equal(popup.button('Next').getAttribute('aria-disabled'), 'true');
  popup.button('Previous').click();
  assert.equal(position(), 'Slide 2 of 2 · Measurements · Step 1 of 2');

  p.click(p.document.querySelector('a[href="#summary"]'));
  assert.equal(position(), 'Slide 1 of 2 · Response peaks after four minutes · Step 0 of 1');
  p.changeHash('#measurements', 'popstate', { offprintPresentation: { slide: 'measurements', step: 2 } });
  assert.equal(position(), 'Slide 2 of 2 · Measurements · Step 2 of 2');

  p.button('Overview').click();
  assert.equal(popup.key('ArrowLeft'), true);
  assert.equal(position(), 'Slide 2 of 2 · Measurements · Step 2 of 2');
  assert.match(popup.text('.op-presenter-notice'), /Close the open overlay/);
  p.document.querySelector('dialog').close();
  popup.key('ArrowLeft');
  assert.equal(position(), 'Slide 2 of 2 · Measurements · Step 1 of 2');
  assert.equal(popup.text('.op-presenter-notice'), '');

  const notes = '# Talk\n\n## measurements\nSet up the **runs** first.\n\n- Same start\n- Same interval\n\n' +
    '### conditions\nPoint at the conditions.\n\n### 2\nOpen the sampling details.\n\n### missing-build\nx\n\n' +
    '## missing-slide\nNothing here.\n';
  const picker = popup.document.querySelector('input');
  picker.files = [{ name: 'talk.md', text: async () => notes }];
  picker.dispatchEvent(new Event('change'));
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(popup.text('.op-presenter-file'), 'Notes: talk.md (2 slides)');
  assert.deepEqual(popup.document.querySelectorAll('.op-presenter-problems li').map(li => li.textContent),
    ['Slide “measurements” has no step “missing-build”.', 'No slide with ID “missing-slide”.']);
  assert.equal(popup.text('.op-presenter-slide-notes strong'), 'runs');
  assert.deepEqual(popup.document.querySelectorAll('.op-presenter-slide-notes li').map(li => li.textContent),
    ['Same start', 'Same interval']);
  assert.deepEqual(popup.document.querySelectorAll('.op-presenter-build h3').map(h => h.textContent),
    ['Now · Step 1 (conditions)', 'Next · Step 2']);
  assert.ok(!p.document.documentElement.textContent.includes('Point at the conditions'));
  popup.button('Previous').click();
  popup.button('Previous').click();
  assert.equal(position(), 'Slide 1 of 2 · Response peaks after four minutes · Step 1 of 1');
  assert.equal(popup.text('.op-presenter-empty'), 'No notes for this slide.');

  assert.equal(p.OP._presenter.formatTime(65_400), '1:05');
  assert.equal(p.OP._presenter.formatTime(3_723_000), '1:02:03');
  popup.button('Pause').click();
  assert.equal(popup.button('Resume').getAttribute('aria-pressed'), 'true');
  assert.equal(p.OP._presenter.session.win, popup.win);
  p.button('Presenter').click();
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(popup.writes.length, 1, 'an open presenter window is focused rather than rebuilt');

  p.OP._presenter.session.detach();
  assert.equal(popup.intervals.size, 0);
  const again = stagePresentation(deckSource, '#measurements', undefined, { globals: { open: () => popup.win } });
  again.OP._boot.load = () => { again.load('presenter'); return Promise.resolve(true); };
  again.button('Presenter').click();
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(popup.writes.length, 2);
  assert.equal(popup.text('.op-presenter-file'), 'Notes: talk.md (2 slides)');
  assert.ok(popup.button('Resume'), 'a reconnected presenter keeps its paused clock');
  assert.equal(popup.document.querySelectorAll('.op-presenter-bar').length, 1);
});

test('a blocked presenter window is reported and Interactive decks omit the presenter control', () => {
  const p = stagePresentation(deckSource, '', undefined, { globals: { open: () => null } });
  p.button('Presenter').click();
  assert.equal(p.diagnostics.at(-1).code, 'presenter-window');
  const exported = stagePresentation(deckSource, '', undefined, { presentationRoute: () => {} });
  assert.equal(exported.button('Presenter'), undefined);
});

const stepSource = deckSource.replace(/<main class="op-page">[\s\S]*<\/main>/, `<main class="op-page">
    <section data-op-slide id="plan"
      data-op-slide-steps="intro; chart, dim intro; focus chart; zoom table; hide intro, show late, focus late">
      <p class="op-eyebrow">Plan</p>
      <h2>Plan the trial</h2>
      <p data-op-slide-group="intro" id="intro-target">Start from the baseline.</p>
      <div data-op-cell="chart"><figure>Chart</figure></div>
      <div data-op-slide-group="table"><table id="table-target"><tr><td>1</td></tr></table></div>
      <p id="plain">Unnamed context stays visible.</p>
      <p data-op-slide-group="late" id="late-target">Run the next trial.</p>
    </section>
    <section data-op-slide id="errors" data-op-slide-steps="ghost; ; hide a, show; zoom a; focus b, zoom c">
      <h2>Errors</h2>
      <p data-op-slide-group="a">A</p>
      <p data-op-slide-group="b">B</p>
      <p data-op-slide-group="c">C</p>
      <p data-op-slide-group="all">Reserved</p>
      <p data-op-slide-group="has,comma">Comma</p>
    </section>
  </main>`);

function stepMarks(p) {
  const el = id => p.document.getElementById(id);
  const marks = item => ['unrevealed', 'dim', 'focus', 'zoom', 'backdrop'].filter(name => item.hasAttribute('data-op-slide-' + name));
  return { intro: marks(el('intro-target')), chart: marks(p.document.querySelector('[data-op-cell="chart"]')),
    table: marks(el('table-target').parentElement), plain: marks(el('plain')), late: marks(el('late-target')) };
}

test('slide step scripts report invalid keys, clauses, and emphasis, and keep linear order without a script', () => {
  const p = presentation(stepSource);
  const messages = p.diagnostics.filter(entry => ['slide-steps', 'slide-group'].includes(entry.code)).map(entry => entry.message);
  assert.deepEqual(messages, [
    'Invalid slide group key "all".',
    'Invalid slide group key "has,comma".',
    'Slide "errors": step 1 names unknown group "ghost".',
    'Slide "errors": step 2 is empty.',
    'Slide "errors": a clause in step 2 names no group.',
    'Slide "errors": step 3 cannot zoom hidden group "a".',
    'Slide "errors": step 4 combines focus and zoom; only zoom applies.'
  ]);
  const linear = presentation(deckSource);
  assert.equal(linear.diagnostics.length, 0);
  assert.equal(linear.document.querySelectorAll('.op-deck-steps .op-pill-count').map(el => el.textContent).join(' | '),
    'Step 1 of 1 | Step 2 of 2');
});

test('page view rests each slide after its steps and the step pill replays persistent and transient states', () => {
  const p = presentation(stepSource);
  const plan = p.document.getElementById('plan');
  const pill = p.stage.children[p.stage.children.indexOf(plan) - 1].querySelector('.op-deck-steps');
  const count = () => pill.querySelector('.op-pill-count').textContent;
  const press = name => pill.querySelector('.op-pill-' + name).click();
  assert.equal(pill.querySelector('.op-pill-next').getAttribute('aria-controls'), 'plan');
  assert.equal(count(), 'Final state');
  assert.deepEqual(stepMarks(p), { intro: ['unrevealed', 'dim'], chart: [], table: [], plain: [], late: [] });
  assert.equal(p.document.getElementById('intro-target').inert, true);
  assert.equal(pill.querySelector('.op-pill-next').getAttribute('aria-disabled'), 'true');

  press('reset');
  assert.equal(count(), 'Step 0 of 5');
  assert.deepEqual(stepMarks(p), { intro: ['unrevealed'], chart: ['unrevealed'], table: [], plain: [], late: ['unrevealed'] });
  press('next');
  press('next');
  assert.deepEqual(stepMarks(p), { intro: ['dim'], chart: [], table: [], plain: [], late: ['unrevealed'] });
  press('next');
  const marks = stepMarks(p);
  assert.deepEqual(marks, { intro: ['dim', 'backdrop'], chart: ['focus'], table: ['backdrop'], plain: ['backdrop'],
    late: ['unrevealed', 'backdrop'] });
  assert.equal(plan.querySelector('h2').hasAttribute('data-op-slide-backdrop'), false);
  assert.equal(plan.querySelector('.op-eyebrow').hasAttribute('data-op-slide-backdrop'), false);
  press('next');
  const table = p.document.getElementById('table-target').parentElement;
  assert.deepEqual(stepMarks(p), { intro: ['dim', 'backdrop'], chart: ['backdrop'], table: ['zoom'], plain: ['backdrop'],
    late: ['unrevealed', 'backdrop'] });
  assert.equal(plan.querySelector('h2').getAttribute('data-op-slide-backdrop'), 'zoom', 'zoom recedes the headline too');
  assert.equal(plan.hasAttribute('data-op-slide-spotlight'), true);
  // Every DOM-double box is 400 × 100 in a 400px slide, so the target spans the canvas width at 480 units tall.
  assert.equal(table.style.getPropertyValue('--op-slide-zoom-transform'), 'translate(0px, 300px) scale(1)');
  assert.equal(table.style.getPropertyValue('--op-slide-zoom-origin'), '960px 240px');
  press('previous');
  assert.equal(plan.hasAttribute('data-op-slide-spotlight'), false);
  assert.deepEqual(stepMarks(p).chart, ['focus']);
  press('next');
  press('next');
  assert.equal(count(), 'Step 5 of 5');
  assert.deepEqual(stepMarks(p).late, ['focus']);
  press('next');
  assert.equal(count(), 'Final state');
  assert.deepEqual(stepMarks(p), { intro: ['unrevealed', 'dim'], chart: [], table: [], plain: [], late: [] });

  press('reset');
  p.document.querySelector('.op-deck-present').click();
  assert.equal(p.html.classList.contains('op-presentation'), true);
  p.key('Escape');
  assert.equal(count(), 'Final state', 'returning to page view rests every slide again');
  p.changeHash('#intro-target');
  assert.equal(count(), 'Step 4 of 5', 'a link into a group hidden at rest replays the nearest step that shows it');
  assert.equal(p.document.getElementById('intro-target').hasAttribute('data-op-slide-unrevealed'), false);
});

test('stage steps compute each state from the script, replay on Previous, and store step indexes in history', () => {
  const p = stagePresentation(stepSource, '#plan');
  const progress = p.deck.chrome.querySelector('.op-presentation-progress');
  assert.equal(progress.textContent, 'Slide 1 of 2 · Step 0 of 5');
  assert.deepEqual(stepMarks(p), { intro: ['unrevealed'], chart: ['unrevealed'], table: [], plain: [], late: ['unrevealed'] });
  ['ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowRight'].forEach(key => p.key(key));
  assert.equal(progress.textContent, 'Slide 1 of 2 · Step 4 of 5');
  assert.deepEqual(stepMarks(p).table, ['zoom']);
  p.key('ArrowLeft');
  assert.deepEqual(stepMarks(p), { intro: ['dim', 'backdrop'], chart: ['focus'], table: ['backdrop'], plain: ['backdrop'],
    late: ['unrevealed', 'backdrop'] });
  p.key('ArrowRight');
  p.key('ArrowRight');
  p.key('ArrowRight');
  assert.equal(progress.textContent, 'Slide 2 of 2 · Step 0 of 4');
  assert.deepEqual({ ...p.history.at(-1).state.offprintPresentation }, { slide: 'errors', step: 0 });
  p.key('ArrowLeft');
  assert.equal(progress.textContent, 'Slide 1 of 2 · Step 5 of 5', 'Previous enters the slide at its last step');
  assert.deepEqual({ ...p.history.at(-1).state.offprintPresentation }, { slide: 'plan', step: 5 });
  assert.deepEqual(stepMarks(p).late, ['focus']);
  assert.deepEqual(stepMarks(p).intro, ['unrevealed', 'dim', 'backdrop']);
  p.changeHash('#plan', 'popstate', { offprintPresentation: { slide: 'plan', step: 2 } });
  assert.deepEqual(stepMarks(p), { intro: ['dim'], chart: [], table: [], plain: [], late: ['unrevealed'] });

  const linked = stagePresentation(stepSource, '#late-target');
  assert.equal(linked.deck.chrome.querySelector('.op-presentation-progress').textContent, 'Slide 1 of 2 · Step 5 of 5');
});

test('Reader capture clears step hiding, dimming, focus, and zoom from the handout', async () => {
  const p = stagePresentation(stepSource, '#plan', undefined, { readerState: true });
  ['ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowRight'].forEach(key => p.key(key));
  assert.ok(p.stage.querySelector('[data-op-slide-zoom]'));
  const snapshot = await captureHandout(p);
  const stage = snapshot.body.querySelector('main');
  assert.equal(stage.querySelectorAll('[data-op-slide-group]').length, 8);
  assert.equal(stage.querySelector(['unrevealed', 'dim', 'backdrop', 'focus', 'zoom', 'emphasis-path', 'spotlight', 'eased']
    .map(name => '[data-op-slide-' + name + ']').join(', ')), null);
  assert.ok(p.stage.querySelector('[data-op-slide-zoom]'), 'capture leaves the live stage untouched');
});

test('the presenter paints dimming and emphasis for the current and next steps', async () => {
  const popup = presenterWindow();
  const p = stagePresentation(stepSource, '#plan', undefined, { globals: { open: () => popup.win } });
  p.OP._boot.load = () => { p.load('presenter'); return Promise.resolve(true); };
  p.key('ArrowRight');
  p.key('ArrowRight');
  p.button('Presenter').click();
  await Promise.resolve();
  await Promise.resolve();
  const marks = (pane, selector) => ['unrevealed', 'dim', 'focus', 'backdrop']
    .filter(name => popup.snapshot(pane).querySelector(selector).hasAttribute('data-op-slide-' + name));
  assert.equal(popup.text('.op-presenter-next .op-presenter-caption'), 'Next step · Step 3 of 5');
  assert.deepEqual(marks('op-presenter-current', '[data-op-slide-group="intro"]'), ['dim']);
  assert.deepEqual(marks('op-presenter-current', '[data-op-cell="chart"]'), []);
  assert.deepEqual(marks('op-presenter-next', '[data-op-cell="chart"]'), ['focus']);
  assert.deepEqual(marks('op-presenter-next', '#plain'), ['backdrop']);
  assert.deepEqual(marks('op-presenter-next', '[data-op-slide-group="late"]'), ['unrevealed', 'backdrop']);
  assert.equal(p.document.getElementById('plain').hasAttribute('data-op-slide-backdrop'), false);
});

const gridSource = `<!doctype html><html lang="en"><head><title>Grid deck</title></head><body><main class="op-page">
  <section data-op-slide id="board" data-op-grid="chart notes" data-op-grid-cols="2fr 1fr" data-op-slide-steps="show notes; focus chart">
    <p class="op-eyebrow">Check-in</p>
    <h2>Shorter queues after the change</h2>
    <p>Medians from a fictional sample.</p>
    <figure data-op-cell="chart"><figcaption>Median wait</figcaption></figure>
    <aside data-op-cell="notes"><p id="note">Queues shortened on every weekday.</p></aside>
  </section>
  <section data-op-slide id="metrics">
    <h2>Three numbers</h2>
    <div data-op-grid-preset="metrics" data-op-grid-narrow="a / b">
      <div class="op-stat"><p class="op-stat-value">36</p></div><div class="op-stat"><p class="op-stat-value">12</p></div>
      <div class="op-stat"><p class="op-stat-value">4</p></div><p>Fictional sample.</p><figure></figure><table></table>
    </div>
  </section>
</main></body></html>`;

test('slide grids take header rows and fill-height tracks, and rehearsal reports content outside its cell', () => {
  const p = stagePresentation(gridSource, '', undefined, { modules: ['grid'] });
  const [board, metrics] = p.deck.slides;
  const style = (el, key) => el.style.getPropertyValue(key);
  assert.equal(board.getAttribute('data-op-grid-context'), 'slide');
  assert.equal(style(board, '--op-grid-areas'), '"op-head-1 op-head-1" "op-head-2 op-head-2" "op-head-3 op-head-3" "chart notes"');
  assert.equal(style(board, '--op-grid-rows'), 'auto auto auto minmax(0, 1fr)');
  assert.equal(style(board, '--op-grid-cols'), 'minmax(0, 2fr) minmax(0, 1fr)');
  assert.deepEqual(board.children.slice(0, 3).map(el => el.getAttribute('data-op-grid-head')), ['', '', 'last']);
  assert.equal(board.querySelector('figure').getAttribute('data-op-grid-cell'), 'chart');
  const grid = metrics.querySelector('[data-op-grid-preset]');
  assert.equal(metrics.hasAttribute('data-op-grid-ready'), false);
  assert.equal(style(grid, '--op-grid-rows'), 'auto auto minmax(0, 1fr)');
  assert.equal(style(grid, '--op-grid-narrow-areas'), '');
  assert.equal(grid.querySelector('table').getAttribute('data-op-grid-cell'), 'f');
  assert.deepEqual(p.diagnostics.map(item => item.code), ['grid-narrow']);

  const notes = board.querySelector('aside');
  const note = notes.querySelector('p');
  p.stage.getBoundingClientRect = () => bounds(0, 0, 1200, 675);
  notes.getBoundingClientRect = () => bounds(800, 200, 300, 300);
  note.getBoundingClientRect = () => bounds(800, 450, 300, 100);
  p.button('Rehearsal').dispatchEvent(new Event('click'));
  p.button('Next').dispatchEvent(new Event('click'));
  p.flush();
  const panel = p.deck.chrome.querySelector('.op-rehearsal-panel');
  const rows = () => panel.querySelectorAll('li').filter(row => !row.hidden).map(row => row.textContent);
  assert.deepEqual(rows(), ['1. Shorter queues after the change · step 1 of 2 · 1 issue · cell notes']);
  note.getBoundingClientRect = () => bounds(800, 300, 300, 100);
  p.mutate(note, 'style');
  p.flush();
  assert.deepEqual(rows(), []);
});
