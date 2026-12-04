const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const core = fs.readFileSync(path.join(__dirname, '../../offprint/js/core.js'), 'utf8');
const source = fs.readFileSync(path.join(__dirname, '../../offprint/js/theme.js'), 'utf8');

function load({ stored = null, dark = false, storage } = {}) {
  const store = new Map(stored === null ? [] : [['offprint-theme', stored]]);
  const attrs = {};
  const window = {
    OffPrint: { _boot: {} },
    localStorage: storage || {
      getItem: (key) => (store.has(key) ? store.get(key) : null),
      setItem: (key, value) => store.set(key, String(value)),
      removeItem: (key) => store.delete(key)
    },
    matchMedia: () => ({ matches: dark }),
    document: {
      readyState: 'loading',
      addEventListener() {},
      documentElement: {
        setAttribute: (name, value) => { attrs[name] = value; },
        removeAttribute: (name) => { delete attrs[name]; }
      }
    }
  };
  const context = vm.createContext({ window });
  vm.runInContext(core, context);
  vm.runInContext(source, context);
  return { theme: window.OffPrint._theme, store, attrs };
}

test('only light and dark exist; unknown values fall back to the OS preference', () => {
  const { theme } = load();
  assert.deepEqual([...theme.modes], ['light', 'dark']);
  assert.equal(theme.normalize('system'), 'light');
  assert.equal(theme.normalize('system', true), 'dark');
  assert.equal(theme.next('light'), 'dark');
  assert.equal(theme.next('dark'), 'light');
  assert.equal(theme.next('bogus'), 'dark');
});

test('the first visit follows the OS and always sets an explicit theme without saving it', () => {
  const dark = load({ dark: true });
  assert.equal(dark.theme.get(), 'dark');
  assert.equal(dark.attrs['data-op-theme'], 'dark');
  assert.equal(dark.store.has('offprint-theme'), false);
  const light = load();
  assert.equal(light.theme.current(), 'light');
  assert.equal(light.attrs['data-op-theme'], 'light');
});

test('a saved choice wins over the OS, and stale "system" values fall back to it', () => {
  assert.equal(load({ stored: 'light', dark: true }).theme.get(), 'light');
  assert.equal(load({ stored: 'system', dark: true }).theme.get(), 'dark');
  const { theme, store, attrs } = load();
  theme.set('dark');
  assert.equal(store.get('offprint-theme'), 'dark');
  assert.equal(attrs['data-op-theme'], 'dark');
});

test('blocked storage still switches themes without throwing', () => {
  const blocked = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); }, removeItem() { throw new Error('denied'); } };
  const { theme, attrs } = load({ storage: blocked, dark: true });
  assert.equal(theme.get(), 'dark');
  assert.equal(theme.set('light'), true);
  assert.equal(attrs['data-op-theme'], 'light');
});

// A parsed page with just enough layout and events for zoom.js and tooltip.js.
function pinnedPage(pageTheme) {
  const { parseHTML } = require('../../offprint/tools/refresh-assets');
  const doc = parseHTML(`<!doctype html><html data-op-theme="${pageTheme}"><body><main class="op-page">
    <section data-op-theme="dark"><figure id="dark-fig"></figure><span id="dark-tip">a</span>
      <div data-op-theme="light"><figure id="light-fig"></figure></div></section>
    <figure id="page-fig"></figure><span id="page-tip">b</span></main></body></html>`);
  const proto = Object.getPrototypeOf(doc.body);
  proto.getBoundingClientRect = () => ({ left: 0, top: 0, right: 10, bottom: 10, width: 10, height: 10 });
  proto.getClientRects = () => [];
  proto.focus = () => {};
  Object.defineProperty(proto, 'style', { configurable: true, get() {
    return this._style || (this._style = { setProperty() {}, removeProperty() {}, getPropertyValue: () => '' });
  } });
  for (const target of [proto, Object.getPrototypeOf(doc)]) {
    for (const name of ['addEventListener', 'removeEventListener', 'dispatchEvent']) {
      target[name] = function (...args) { return (this._events || (this._events = new EventTarget()))[name](...args); };
    }
  }
  const context = vm.createContext({ document: doc, console, URL, Event, CustomEvent, EventTarget, AbortController,
    setTimeout, clearTimeout, innerWidth: 1920, innerHeight: 1080, requestAnimationFrame: () => 0, cancelAnimationFrame() {},
    getComputedStyle: () => ({ margin: '0', display: 'block', getPropertyValue: () => '' }) });
  context.window = context;
  for (const file of ['core.js', 'zoom.js', 'tooltip.js']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../../offprint/js', file), 'utf8'), context);
  }
  return { OP: context.OffPrint, doc, $: id => doc.getElementById(id) };
}

test('pinned blocks keep their theme in either page theme, and zoom views and tooltips follow the nearest one', () => {
  const css = fs.readFileSync(path.join(__dirname, '../../offprint/css/tokens.css'), 'utf8');
  assert.match(css, /^\[data-op-theme="dark"\] \{ color-scheme: dark; \}/m, 'pins are not limited to the root');
  assert.match(css, /:where\(\[data-op-theme="light"\]:not\(:root\), \[data-op-theme="dark"\]:not\(:root\)\) \{\s*background-color: var\(--op-bg\);\s*color: var\(--op-text\);/);
  for (const pageTheme of ['light', 'dark']) {
    const { OP, doc, $ } = pinnedPage(pageTheme);
    assert.deepEqual(['dark-fig', 'light-fig', 'page-fig'].map(id => OP._pinnedTheme($(id))), ['dark', 'light', null]);

    const zoomed = id => {
      const other = pinnedPage(pageTheme);
      assert.equal(other.OP._zoom.open(other.$(id)), true);
      return other.doc.querySelector('.op-zoom');
    };
    assert.equal(zoomed('light-fig').getAttribute('data-op-theme'), 'light', 'the nearest pin wins');
    assert.equal(zoomed('page-fig').hasAttribute('data-op-theme'), false, 'unpinned views follow the page');

    const card = id => {
      OP._tooltips.attach($(id), '', 'Tip ' + id, {});
      $(id).dispatchEvent(new Event('focus'));
      return doc.querySelector('.op-tooltip.is-visible');
    };
    assert.equal(card('dark-tip').getAttribute('data-op-theme'), 'dark');
    assert.equal(card('page-tip').hasAttribute('data-op-theme'), false);
  }
});
