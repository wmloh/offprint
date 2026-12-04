const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { parseHTML } = require('../../offprint/tools/refresh-assets');
const { stagePage } = require('../support/stage-page');

const folder = new URL('../../offprint/templates/', 'file://' + __filename);
// Results tables need table.tHead, which the parsed test DOM lacks; results have their own suites.
const templates = {
  'reading.html': { reading: true, modules: ['grid', 'chart', 'chart-annotations', 'chart-intervals', 'reveal', 'bubble'], charts: 2 },
  'reading-patterns.html': { reading: true, modules: ['grid', 'chart', 'chart-intervals', 'choices', 'dropdowns', 'data', 'params', 'bubble', 'detail', 'steps'],
    charts: 2 },
  'deck.html': { mode: 'presentation', modules: ['grid', 'chart', 'chart-annotations', 'chart-intervals'], charts: 3, slides: 10 },
  'deck-patterns.html': { mode: 'presentation', modules: ['grid', 'chart'], charts: 4, slides: 11 },
  'infographic.html': { mode: 'infographic', modules: ['grid', 'chart', 'chart-annotations', 'chart-intervals'], charts: 3,
    canvases: ['poster', 'method', 'evidence'], tour: 10 },
  'infographic-patterns.html': { mode: 'infographic', modules: ['grid', 'chart'], charts: 4,
    canvases: ['gallery', 'imrad', 'pitch', 'bento', 'kpi', 'process', 'routing', 'compare'], tour: 5 }
};

test('page templates mount without diagnostics, keep chart fallbacks, and use no inline styles', () => {
  assert.deepEqual(fs.readdirSync(folder).filter(name => name.endsWith('.html')).sort(), Object.keys(templates).sort());
  for (const [name, { modules, charts, slides, canvases, tour, ...options }] of Object.entries(templates)) {
    const url = new URL(name, folder);
    const source = fs.readFileSync(url, 'utf8');
    assert.doesNotMatch(source, /<style|\sstyle="/, name);
    const pageConfig = JSON.parse(parseHTML(source).querySelector('script[data-op-page]').textContent);
    const p = stagePage(source, url.href, {}, { ...options, modules, pageConfig });
    assert.deepEqual(p.diagnostics.map(item => item.code + ': ' + item.message), [], name);
    const hosts = p.document.querySelectorAll('[data-op-chart]');
    assert.equal(hosts.length, charts, name);
    hosts.forEach(host => {
      assert.ok(p.OP._chart.get(host), name + ' ' + host.id);
      assert.ok(host.querySelector('table'), name + ' ' + host.id + ' keeps a fallback table');
    });
    if (name === 'reading-patterns.html') {
      const after = p.document.querySelector('[data-op-detail="pilot-after"]');
      assert.equal(after.getAttribute('aria-selected'), 'false');
      after.click();
      assert.equal(after.getAttribute('aria-selected'), 'true');
      assert.equal(p.document.getElementById('pilot-after').inert, false);
    }
    if (slides) assert.equal(p.deck.slides.length, slides, name);
    if (canvases) {
      assert.deepEqual(Array.from(p.deck.canvases, canvas => canvas.id), canvases, name);
      assert.equal(p.deck.tour.length, tour, name);
      for (let step = 1; step <= tour; step++) assert.ok(p.deck.tour.go(step), name + ' step ' + step);
      assert.equal(p.deck.current, p.deck.canvas, name + ' ends its tour on the root canvas');
    }
  }
});
