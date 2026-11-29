const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { parseHTML } = require('../../offprint/tools/refresh-assets');
const { library } = require('../support/offline-page');
const { draw } = require('../support/mounted-chart');

function styleOf(el) {
  if (!el._style) {
    const properties = new Map();
    el._style = { setProperty: (key, value) => properties.set(key, String(value)), removeProperty: key => properties.delete(key),
      getPropertyValue: key => properties.get(key) || '' };
  }
  return el._style;
}

function grids(body, { mode = 'reading', computed = {} } = {}) {
  const document = parseHTML('<!doctype html><html><head></head><body>' + body + '</body></html>');
  const proto = Object.getPrototypeOf(document.body);
  Object.defineProperty(proto, 'style', { configurable: true, get() { return styleOf(this); } });
  const diagnostics = [];
  const observers = [];
  const boot = { pageMode: mode, canInitialize: () => true, optionLayers: () => [], merge: Object.assign, after() {},
    report: (code, feature, target, message) => diagnostics.push({ code, target, message }),
    moduleFailed: (_, error) => { throw error; } };
  const context = vm.createContext({ document, console, CustomEvent, OffPrint: { _boot: boot, _site: {} },
    getComputedStyle: el => ({ fontSize: '16px', getPropertyValue: key => computed[key] ?? '' }),
    ResizeObserver: class {
      constructor(callback) { observers.push(this); this.callback = callback; this.targets = []; }
      observe(el) { this.targets.push(el); }
    },
    MutationObserver: class { observe() {} } });
  context.window = context;
  for (const name of ['core', 'grid']) vm.runInContext(fs.readFileSync(new URL('js/' + name + '.js', library), 'utf8'), context);
  boot.initialize();
  const $ = selector => document.querySelector(selector);
  const vars = (el, ...keys) => keys.map(key => el.style.getPropertyValue(key));
  const resize = (el, width) => {
    el.clientWidth = width;
    observers.forEach(observer => observer.targets.includes(el) && observer.callback([{ target: el }]));
  };
  return { document, diagnostics, $, vars, resize, codes: () => diagnostics.map(item => item.code) };
}

test('grid maps write areas, flexible tracks, and reading order, and report invalid maps, tracks, and cells', () => {
  const g = grids(`
    <div id="ok" data-op-grid="m1 m2 m3 / desc desc desc / chart chart table" data-op-grid-cols="1fr 1fr 2fr"
      data-op-grid-rows="auto auto minmax(12rem, 1fr)">
      <figure data-op-cell="chart"></figure><p data-op-cell="desc"></p><div data-op-cell="m3"></div>
      <div data-op-cell="m1"></div><div data-op-cell="m2"></div><table data-op-cell="table"></table><script></script>
    </div>
    <div id="ragged" data-op-grid="a b / c"><p data-op-cell="a"></p></div>
    <div id="bent" data-op-grid="a b / b b"><p data-op-cell="a"></p></div>
    <div id="named" data-op-grid="a op-head"><p data-op-cell="a"></p></div>
    <div id="cells" data-op-grid="a b c" data-op-grid-cols="1fr 1fr" data-op-grid-rows="tall">
      <p data-op-cell="a"></p><p data-op-cell="a"></p><p data-op-cell="zz"></p><p></p>
    </div>`);
  const ok = g.$('#ok');
  assert.equal(ok.getAttribute('data-op-grid-ready'), '');
  assert.equal(ok.getAttribute('data-op-grid-context'), 'page');
  assert.deepEqual(g.vars(ok, '--op-grid-areas', '--op-grid-rows', '--op-grid-cols'), [
    '"m1 m2 m3" "desc desc desc" "chart chart table"', 'auto auto minmax(12rem, 1fr)',
    'minmax(0, 1fr) minmax(0, 1fr) minmax(0, 2fr)']);
  const chart = ok.querySelector('figure');
  assert.equal(chart.getAttribute('data-op-grid-cell'), 'chart');
  assert.equal(chart.style.getPropertyValue('grid-area'), 'chart');
  assert.deepEqual(['m1', 'm2', 'm3', 'desc', 'chart', 'table'].map(name =>
    ok.querySelector(`[data-op-cell="${name}"]`).style.getPropertyValue('--op-grid-order')), ['0', '1', '2', '3', '4', '5']);
  assert.equal(ok.querySelector('script').hasAttribute('data-op-grid-cell'), false);
  assert.equal(g.vars(ok, '--op-grid-narrow-areas')[0], '"m1" "m2" "m3" "desc" "chart" "table"');

  for (const id of ['ragged', 'bent', 'named']) assert.equal(g.$('#' + id).hasAttribute('data-op-grid-ready'), false);
  assert.match(g.diagnostics.find(item => item.target === g.$('#ragged')).message, /different lengths/);
  assert.match(g.diagnostics.find(item => item.target === g.$('#bent')).message, /"b" in an area that is not a rectangle/);
  assert.match(g.diagnostics.find(item => item.target === g.$('#named')).message, /invalid cell name "op-head"/);

  const cells = g.$('#cells');
  assert.deepEqual(g.vars(cells, '--op-grid-rows', '--op-grid-cols'), ['auto', 'minmax(0, 1fr) minmax(0, 1fr) minmax(0, 1fr)']);
  const [first, repeat, unknown, unnamed] = cells.children;
  assert.equal(first.getAttribute('data-op-grid-cell'), 'a');
  assert.deepEqual([repeat, unknown, unnamed].map(el => el.hasAttribute('data-op-grid-loose')), [true, true, true]);
  assert.deepEqual([repeat, unknown, unnamed].map(el => el.style.getPropertyValue('--op-grid-order')), ['3', '4', '5']);
  assert.deepEqual(g.diagnostics.filter(item => item.target === cells || cells.contains(item.target)).map(item => item.message), [
    'Grid cell "a" is used by more than one child.', 'Grid cell "zz" is not in the grid map.',
    'A grid child has no data-op-cell name.', 'Grid area "b" has no cell.', 'Grid area "c" has no cell.',
    'data-op-grid-rows has invalid track "tall".', 'data-op-grid-cols lists 2 tracks for 3 map tracks.']);
});

test('presets place unnamed children in source order around named cells and report extra children and conflicts', () => {
  const g = grids(`
    <div id="split" data-op-grid-preset="split"><p id="text"></p><figure id="figure" data-op-cell="a"></figure></div>
    <div id="thirds" data-op-grid-preset="thirds"><p></p><p></p><p></p><p id="extra"></p></div>
    <div id="metrics" data-op-grid-preset="metrics" data-op-grid-rows="auto auto 20rem"></div>
    <div id="both" data-op-grid="x" data-op-grid-preset="columns"><p data-op-cell="x"></p></div>
    <div id="unknown" data-op-grid-preset="mosaic"><p></p></div>`);
  assert.equal(g.$('#figure').getAttribute('data-op-grid-cell'), 'a');
  assert.equal(g.$('#text').getAttribute('data-op-grid-cell'), 'b');
  assert.deepEqual(g.vars(g.$('#split'), '--op-grid-areas', '--op-grid-rows'), ['"a a b"', 'auto']);
  assert.equal(g.$('#extra').hasAttribute('data-op-grid-loose'), true);
  assert.deepEqual(g.vars(g.$('#metrics'), '--op-grid-areas', '--op-grid-rows'), ['"a b c" "d d d" "e e f"', 'auto auto 20rem']);
  assert.equal(g.vars(g.$('#both'), '--op-grid-areas')[0], '"x"');
  assert.equal(g.$('#unknown').hasAttribute('data-op-grid-ready'), false);
  assert.deepEqual(g.codes(), ['grid-cell', 'grid-preset', 'grid-preset']);
  assert.match(g.diagnostics[0].message, /"thirds" grid preset has more children than its 3 areas/);
  assert.match(g.diagnostics[2].message, /Unknown grid preset "mosaic"/);
});

test('reading grids switch to the narrow map below the collapse width and keep every cell', () => {
  const g = grids(`
    <div id="auto" data-op-grid="m1 m2 / chart chart"><p data-op-cell="chart"></p><p data-op-cell="m1"></p><p data-op-cell="m2"></p></div>
    <div id="mapped" data-op-grid="m1 m2 m3 / chart chart chart" data-op-grid-narrow="m1 m2 / chart chart / ghost ghost">
      <p data-op-cell="m1"></p><p data-op-cell="m2"></p><p data-op-cell="m3"></p><p data-op-cell="chart"></p>
    </div>`, { computed: { '--op-grid-collapse': '30rem' } });
  const auto = g.$('#auto');
  assert.deepEqual(g.vars(auto, '--op-grid-narrow-areas', '--op-grid-narrow-rows', '--op-grid-narrow-cols'),
    ['"m1" "m2" "chart"', 'auto auto auto', 'minmax(0, 1fr)']);
  assert.equal(auto.getAttribute('data-op-grid-layout'), null);
  g.resize(auto, 800);
  assert.equal(auto.getAttribute('data-op-grid-layout'), 'wide');
  g.resize(auto, 479);
  assert.equal(auto.getAttribute('data-op-grid-layout'), 'narrow');
  g.resize(auto, 480);
  assert.equal(auto.getAttribute('data-op-grid-layout'), 'wide');

  const mapped = g.$('#mapped');
  assert.deepEqual(g.vars(mapped, '--op-grid-narrow-areas', '--op-grid-narrow-cols'),
    ['"m1 m2" "chart chart" ". ." "m3 m3"', 'minmax(0, 1fr) minmax(0, 1fr)']);
  assert.deepEqual(g.diagnostics.map(item => item.message), ['data-op-grid-narrow names "ghost", which has no cell in the grid.']);
});

test('grid styles stay screen-only, stack in print and Reader deck handouts, and fill slide cells', () => {
  const css = fs.readFileSync(new URL('css/grid.css', library), 'utf8');
  const print = css.slice(css.indexOf('@media print'));
  assert.match(css, /^@media screen \{\n  \[data-op-grid-ready\] \{\n    display: grid;/m);
  assert.match(print, /\[data-op-grid-ready\] \{\n    display: flex;\n    flex-direction: column;/);
  assert.match(css, /\[data-op-snapshot-deck\] \[data-op-grid-ready\] \{\n    display: flex;/);
  assert.match(css, /\[data-op-grid-ready\] > \* \{ order: var\(--op-grid-order, 0\); \}/);
  assert.match(css, /@media screen and \(max-width: 36rem\)/);
  assert.match(css, /> \[data-op-grid-cell\] > figure > \.op-chart \{\n    --op-chart-fill: 1;/);
  const tokens = fs.readFileSync(new URL('css/tokens.css', library), 'utf8');
  assert.match(tokens, /--op-grid-gap: var\(--op-space-5\);\n  --op-grid-collapse: 36rem;/);
});

test('stat tiles report missing values, unknown trends and tones, and deltas without words', () => {
  const g = grids(`
    <div class="op-stat" id="good"><p class="op-stat-label">Median</p><p class="op-stat-value">36<span class="op-stat-unit">s</span></p>
      <p class="op-stat-delta" data-op-trend="down" data-op-tone="good">12 s faster</p><p class="op-stat-context">n = 24</p></div>
    <div class="op-stat" id="bad"><p class="op-stat-label">Median</p>
      <p class="op-stat-delta" data-op-trend="sideways" data-op-tone="great"> </p></div>`);
  assert.ok(g.diagnostics.every(item => item.code === 'stat-markup' && g.$('#bad').contains(item.target)));
  assert.deepEqual(g.diagnostics.map(item => item.message), ['A stat tile has no .op-stat-value.',
    'Unknown data-op-trend value "sideways".', 'Unknown data-op-tone value "great".', 'A stat delta has no text.']);
  const css = fs.readFileSync(new URL('css/grid.css', library), 'utf8');
  for (const [trend, arrow] of [['up', '2191'], ['down', '2193'], ['flat', '2192']]) {
    assert.ok(css.includes(`.op-stat-delta[data-op-trend="${trend}"]::before { content: "\\${arrow}" / ""; }`));
  }
  assert.match(css, /\.op-stat-value \{[^}]*font-variant-numeric: tabular-nums;/);
});

test('a chart without an authored height fills its slide cell and redraws when the cell height changes', () => {
  const observers = [];
  let fill = '1';
  const globals = {
    getComputedStyle: el => ({ paddingTop: '4px', paddingBottom: '4px',
      getPropertyValue: key => key === '--op-chart-fill' && el.classList?.contains('op-chart') ? fill : '' }),
    ResizeObserver: class { constructor(callback) { observers.push(callback); } observe() {} },
    requestAnimationFrame: callback => { callback(); return 1; }, cancelAnimationFrame() {}
  };
  const spec = { type: 'line', series: [{ name: 'A', data: [[1, 2], [2, 3], [3, 5]] }] };
  const c = draw(spec, { animation: globals });
  const height = () => Number(c.host.all().find(el => el.tag === 'svg').getAttribute('height'));
  assert.equal(c.host.classList.contains('is-fill'), true);
  assert.equal(height(), 260);
  c.plot.clientHeight = 528;
  observers.forEach(callback => callback([]));
  assert.equal(height(), 520);
  c.plot.clientHeight = 60;
  observers.forEach(callback => callback([]));
  assert.equal(height(), 100);
  fill = '';
  observers.forEach(callback => callback([]));
  assert.equal(c.host.classList.contains('is-fill'), false);
  assert.equal(height(), 260);

  const fixed = draw({ ...spec, height: 300 }, { animation: globals });
  fixed.plot.clientHeight = 528;
  fill = '1';
  observers.forEach(callback => callback([]));
  assert.equal(fixed.host.classList.contains('is-fill'), false);
  assert.equal(Number(fixed.host.all().find(el => el.tag === 'svg').getAttribute('height')), 300);
});
