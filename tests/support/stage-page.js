const fs = require('node:fs');
const vm = require('node:vm');
const { parseHTML } = require('../../offprint/tools/refresh-assets');
const { library } = require('./offline-page');

function bounds(left, top, width, height) {
  return { left, top, width, height, right: left + width, bottom: top + height };
}

function point(layer, type, clientX, clientY, props = {}) {
  const event = Object.assign(new Event(type, { cancelable: true }), { clientX, clientY, button: 0, pointerId: 1 }, props);
  layer.dispatchEvent(event);
  return event.defaultPrevented;
}

// Mounts a deck or infographic page in a parsed DOM with the browser surface the stage modules use.
function stagePage(source, url, shortcuts, { reading, modules = [], site, globals, presentationRoute, presentationSlides,
  readerState = !!presentationRoute, mode = 'presentation', pageConfig } = {}) {
  const document = parseHTML(source);
  document.compatMode = 'CSS1Compat';
  const location = new URL(url);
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
    el.querySelectorAll = selector => {
      if (!selector.includes(':scope')) return queryAll(selector);
      el.setAttribute('data-test-scope', '');
      try {
        return queryAll(selector.replaceAll(':scope', '[data-test-scope]'));
      } finally {
        el.removeAttribute('data-test-scope');
      }
    };
    const matches = el.matches.bind(el);
    el.matches = selector => selector === ':hover' ? false : selector === ':focus-visible' ? el === document.activeElement :
      selector === ':focus-within' ? el.contains(document.activeElement) :
      matches(selector.replace('dialog:modal', 'dialog[open]').replace(':popover-open', '[data-test-popover-open]').replace(':disabled', '[disabled]'));
    el.replaceWith = node => el.parentNode.replaceChild(node, el);
    el.remove = () => {
      if (!el.parentNode) return;
      el.parentNode.childNodes.splice(el.parentNode.childNodes.indexOf(el), 1);
      el.parentNode = null;
    };
    el.removeChild = child => { child.remove(); return child; };
    el.before = node => el.parentNode.insertBefore(node, el);
    el.cloneNode = deep => {
      const copy = document.createElement(el.tagName.toLowerCase());
      el.attributes.forEach(({ name, value }) => copy.setAttribute(name, value));
      if (deep) el.childNodes.forEach(node => {
        if (node.nodeType === 1) copy.appendChild(node.cloneNode(true));
        else if (node.nodeType === 3) copy.appendChild(document.createTextNode(node.nodeValue));
      });
      return copy;
    };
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
    // Authored radios and checkboxes report their value attribute, as in browsers.
    if (el.tagName === 'INPUT' && el.value === undefined && el.hasAttribute('value')) {
      let value = el.getAttribute('value');
      Object.defineProperty(el, 'value', { configurable: true, get: () => value, set: next => { value = String(next); } });
    }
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
    pageMode: mode,
    entryURL: new URL('offprint.js', library).href,
    enabled: id => id === 'search' || modules.includes(id) || (id === 'callouts' && modules.includes('reveal')),
    report: (code, feature, target, message, correction) => diagnostics.push({ code, target, message, correction }),
    mountExport: chrome => { chrome.setAttribute('data-export-mounted', ''); },
    after: (_, fn) => after.push(fn), canInitialize: () => true, merge: Object.assign,
    // pageConfig mirrors the entry's option layers for one page JSON object; without it no options apply.
    optionLayers: (feature, id) => {
      if (!pageConfig) return [];
      const layer = pageConfig.options?.[feature] || {};
      return id ? [layer, layer.instances?.[id] || {}] : [layer];
    },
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
  OP._page = location.href;
  OP._site = { ...site, ...(pageConfig && {
    parameterScopes: pageConfig.parameterScopes, selectionGroups: pageConfig.selectionGroups, sources: pageConfig.sources
  }),
    options: { shortcuts } };
  OP.sequence.get = host => playback.get(host);
  OP._search = { icon: '<svg aria-hidden="true"></svg>', open: el => { el.searchOpened = true; } };
  if (!reading || modules.includes('zoomtools')) load('laser');
  if (!reading) {
    load('stage');
    load(mode);
  }
  const deck = OP._presentation;
  if (readerState) {
    context.OffPrintExportContext = { interactive: true, identities: [] };
    load('reader-state');
    OP._readerState.prepare(document, location.href, location.href, {});
  }
  if (modules.includes('math')) {
    const katex = new URL('vendor/katex/katex.min.js', library);
    vm.runInContext(fs.readFileSync(katex, 'utf8'), context);
  }
  modules.forEach(load);
  boot.readData?.();
  boot.prepareParameters?.(true);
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
    fire(type, props) { windowEvents.dispatchEvent(Object.assign(new Event(type), props)); },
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

// Captures a mounted stage page for a Reader handout through page-snapshot.js, copying nodes into a parsed document.
function captureHandout(p) {
  const queryAll = p.document.querySelectorAll.bind(p.document);
  p.document.querySelectorAll = selector => {
    if (selector.includes('figure:has(')) return [];
    if (selector.startsWith('style,link')) return queryAll('style,link[href]');
    return queryAll(selector);
  };
  p.document.implementation.createHTMLDocument = () => {
    const output = parseHTML('<!doctype html><title>Snapshot</title>');
    const create = output.createElement.bind(output);
    output.createElement = tag => Object.assign(create(tag), { append(...nodes) { nodes.forEach(node => this.appendChild(node)); } });
    function copy(node) {
      if (node.nodeType !== 1) return output.createTextNode(node.textContent);
      const el = output.createElement(node.localName);
      for (const { name, value } of node.attributes) el.setAttribute(name, value);
      const properties = new Map(node === p.stage ? p.style : []);
      el.style = { removeProperty: name => properties.delete(name), getPropertyValue: name => properties.get(name) };
      el.remove = () => el.parentNode.childNodes.splice(el.parentNode.childNodes.indexOf(el), 1);
      el.append = (...nodes) => nodes.forEach(node => el.appendChild(node));
      el.replaceWith = other => el.parentNode.replaceChild(other, el);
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

module.exports = { bounds, captureHandout, point, stagePage };
