const test = require('node:test');
const assert = require('node:assert/strict');
const { element, page } = require('../support/offline-page');

test('custom figures expose keyed animation state and committed zoom lifecycle events', async () => {
  const p = page({ config: { profile: 'none', features: { animation: true, zoom: true },
    options: { shortcuts: { 'zoom.close': 'q' } } } });
  const figure = p.body.appendChild(element('figure'));
  const svg = figure.appendChild(element('svg'));
  figure.querySelector = selector => selector === 'svg' ? svg : null;
  p.ids.set('custom-figure', figure);
  const events = [];
  figure.addEventListener('op:step', event => events.push([event.detail.key, event.detail.origin, event.bubbles]));
  let animation;
  p.OP.setup(OP => {
    animation = OP._animation.mount('custom-figure', { steps: [{ key: 'trace', label: 'Trace', actions: [] }] });
  });
  await p.start();
  assert.ok(animation);
  assert.equal(p.OP._animation.mount(figure), animation);
  assert.deepEqual({ ...animation.snapshot() }, { key: 'start', index: 0, count: 2, canPrev: false, canNext: true, playing: false });
  const steps = [];
  animation.subscribe((state, meta) => steps.push([state.key, meta.origin]));
  assert.equal(animation.select('unknown'), false);
  assert.equal(animation.select('trace'), true);
  animation.timeline.ends[0] = 0;
  assert.equal(animation.time, 400);
  assert.equal(animation.reset(), true);
  assert.deepEqual(steps, [['trace', 'api'], ['start', 'reset']]);
  assert.deepEqual(events, [['start', 'init', true], ['trace', 'api', true], ['start', 'reset', true]]);

  const zoom = p.OP._zoom;
  const observed = [];
  zoom.subscribe(state => observed.push(state ? figure.parentNode === state.stage : figure.parentNode === p.body));
  assert.equal(zoom.open('custom-figure'), true);
  const open = zoom.snapshot();
  assert.equal(zoom.open(figure), true);
  assert.equal(open.overlay.childNodes.find(child => child.className === 'op-zoom-close').getAttribute('aria-keyshortcuts'), 'Q');
  assert.equal(p.key('Escape', open.overlay).defaultPrevented, false);
  assert.equal(p.key('q', open.overlay).defaultPrevented, true);
  assert.equal(p.events.at(-1).type, 'op:zoom:closing');
  assert.equal(figure.parentNode, open.stage);
  open.overlay.dispatchEvent(new Event('transitionend'));
  assert.equal(p.events.at(-1).type, 'op:zoom:change');
  assert.equal(p.events.at(-1).detail.current, null);
  assert.deepEqual(observed, [true, true]);
  assert.equal(p.body.focused, true);
});

test('the zoom view saves a PNG at the chosen scale and theme and asks for the site folder for local images', async () => {
  const downloads = [];
  const timer = (fn, ms) => { const id = setTimeout(fn, ms); id.unref?.(); return id; };
  const p = page({ config: { profile: 'none', features: { zoom: true } }, download: node => downloads.push(node),
    globals: { setTimeout: timer } });
  const figure = p.body.appendChild(element('figure'));
  figure.id = 'fig-arch';
  p.ids.set('fig-arch', figure);
  await p.start();
  const calls = [];
  let result = new Blob(['png'], { type: 'image/png' });
  p.OP.figure.toPNG = async (el, options) => {
    calls.push([el, { ...options }]);
    if (result instanceof Error) throw result;
    return result;
  };
  assert.equal(p.OP._zoom.open(figure), true);
  const { overlay } = p.OP._zoom.snapshot();
  const find = (node, name) => node.childNodes.find(child => child.className === name);
  const button = find(overlay, 'op-zoom-save');
  const menu = find(overlay, 'op-zoom-save-menu');
  assert.ok(find(overlay, 'op-zoom-close'));
  assert.ok(find(overlay, 'op-zoomtools'), 'the tool pill is always present');
  assert.equal(button.getAttribute('aria-label'), 'Save PNG');
  assert.equal(button.getAttribute('aria-controls'), menu.id);
  assert.equal(button.title, 'Save PNG');
  assert.equal(menu.hidden, true);
  button.dispatchEvent(new Event('click'));
  assert.equal(menu.hidden, false);
  assert.equal(button.getAttribute('aria-expanded'), 'true');

  const [scales, themes, folder, status, save] = menu.childNodes;
  const choices = set => set.childNodes.slice(1).map(label => label.childNodes[0]);
  assert.deepEqual(choices(scales).map(input => [input.value, input.checked]), [['2', true], ['3', false], ['4', false]]);
  assert.deepEqual(choices(themes).map(input => input.value), ['current', 'light', 'dark']);
  const pick = input => { input.checked = true; input.dispatchEvent(new Event('change')); };
  pick(choices(scales)[2]);
  pick(choices(themes)[2]);
  save.dispatchEvent(new Event('click'));
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(calls.map(([el, options]) => [el, options.scale, options.theme, options.images]),
    [[figure, 4, 'dark', undefined]]);
  assert.deepEqual(downloads.map(link => link.download), ['fig-arch-4x.png']);
  assert.match(downloads[0].href, /^blob:/);
  assert.equal(status.textContent, 'Saved fig-arch-4x.png.');

  result = Object.assign(new Error('A local image in the figure could not be read.'), { code: 'images' });
  save.dispatchEvent(new Event('click'));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(folder.hidden, false);
  assert.equal(status.textContent, 'A local image in the figure could not be read. Choose the site folder to include local images.');
  result = Object.assign(new Error('Blocked'), { code: 'blocked' });
  save.dispatchEvent(new Event('click'));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(status.textContent, 'This browser blocked the PNG. Try Chrome, Edge, or Firefox.');

  // Escape closes the menu first, then the view; choices last for the page.
  assert.equal(p.key('Escape', overlay).defaultPrevented, true);
  assert.equal(menu.hidden, true);
  assert.equal(p.OP._zoom.isOpen(), true);
  p.key('Escape', overlay);
  overlay.dispatchEvent(new Event('transitionend'));
  assert.equal(p.OP._zoom.isOpen(), false);
  p.OP._zoom.open(figure);
  const again = find(p.OP._zoom.snapshot().overlay, 'op-zoom-save-menu');
  assert.deepEqual(choices(again.childNodes[0]).map(input => input.checked), [false, false, true]);
  assert.notEqual(again.id, menu.id);
});

test('graphic figures and diagrams zoom by default, others need an opt-in, and they open from the background or keyboard', async () => {
  const p = page({ config: { profile: 'none', features: { zoom: true } } });
  // The fourth and fifth figures hold a chart; the sixth holds only a data view.
  const figures = ['op-timeline', 'op-sequence', 'op-tree-diagram', 'regular', 'regular', 'regular'].map((cls, i) => {
    const figure = p.body.appendChild(element('figure'));
    const background = figure.appendChild(element('div'));
    const control = figure.appendChild(element('button'));
    if (i === 0) figure.setAttribute('data-op-zoom', '');
    if (i === 1 || i === 4) figure.setAttribute('data-op-zoom', 'false');
    figure.matches = (selector) => selector === '.op-page figure' || (i === 3 || i === 4) && selector.includes('[data-op-chart]');
    for (const target of [figure, background, control]) {
      target.closest = (selector) => {
        if (selector.includes('figure.' + cls) || selector.includes('.op-page figure')) return figure;
        return null;
      };
    }
    control.matches = (selector) => selector.split(', ').includes('button');
    return { figure, background, control };
  });
  p.body.querySelectorAll = (selector) => selector.startsWith('.op-page img') ? figures.map(({ figure }) => figure) : [];
  await p.start();
  assert.deepEqual(figures.map(({ figure }) => figure.classList.contains('op-zoomable')), [true, false, true, true, false, false]);
  p.click(figures[1].background);
  p.click(figures[4].background);
  p.click(figures[5].background);
  p.click(figures[0].control);
  assert.equal(p.OP._zoom.snapshot(), null);
  p.click(figures[2].background);
  assert.equal(p.OP._zoom.snapshot().target, figures[2].figure);
  p.OP._zoom.close();
  p.OP._zoom.snapshot().overlay.dispatchEvent(new Event('transitionend'));
  p.click(figures[0].background);
  const open = p.OP._zoom.snapshot();
  assert.equal(open.target, figures[0].figure);
  assert.equal(open.target.parentNode, open.stage);
  p.OP._zoom.close();
  open.overlay.dispatchEvent(new Event('transitionend'));
  assert.equal(p.OP._zoom.snapshot(), null);
  assert.equal(p.key('Enter', figures[0].figure).defaultPrevented, true);
  assert.equal(p.OP._zoom.snapshot().target, figures[0].figure);
});

test('figures holding a card panel stay in place unless they opt in to zoom', () => {
  const fs = require('node:fs');
  const { stagePage } = require('../support/stage-page');
  const url = new URL('../../docs/pages/explain/cards.html', 'file://' + __filename);
  const source = fs.readFileSync(url, 'utf8').replace('<figure id="extras-demo">', '<figure id="extras-demo" data-op-zoom>');
  const p = stagePage(source, url.href, {}, { reading: true, modules: ['detail', 'steps', 'figure-png', 'zoom'] });
  assert.equal(p.document.getElementById('see-it-demo').classList.contains('op-zoomable'), false);
  assert.equal(p.document.getElementById('extras-demo').classList.contains('op-zoomable'), true);
});

test('the model architecture gallery mounts every paper-style pipeline with panels, references, steps, and details', () => {
  const fs = require('node:fs');
  const { stagePage } = require('../support/stage-page');
  const url = new URL('../../docs/pages/recipes/model-architecture-gallery.html', 'file://' + __filename);
  const source = fs.readFileSync(url, 'utf8');
  assert.doesNotMatch(source, /<svg|<script(?![^>]*(data-op-site|offprint\.js))/, 'markup only, no custom SVG or author scripts');
  const p = stagePage(source, url.href, {}, { reading: true, modules: ['detail', 'steps', 'diagram', 'pipeline', 'refs', 'figure-png', 'zoom'] });
  assert.deepEqual(p.diagnostics.map(item => item.code + ': ' + item.message), []);
  const hosts = p.document.querySelectorAll('.op-pipeline');
  assert.deepEqual(hosts.map(host => host.id), ['transformer-figure', 'scaled-attention', 'multi-head-attention',
    'u-net-figure', 'vit-overview', 'vit-encoder', 'diffusion-figure']);
  hosts.forEach(host => {
    assert.ok(host.classList.contains('op-pipeline-ready') && p.OP._pipeline.get(host), host.id);
    assert.equal(host.getAttribute('data-op-pipe-style'), 'paper', host.id);
    assert.equal(host.getAttribute('data-op-route'), 'orthogonal', host.id);
  });
  const label = id => p.document.getElementById(id).getAttribute('data-op-label');
  assert.deepEqual(['transformer-figure', 'attention-panels', 'scaled-attention', 'multi-head-attention', 'u-net-figure',
    'vit-figure', 'vit-overview', 'vit-encoder', 'diffusion-figure'].map(label),
  ['Figure 1', 'Figure 2', 'Figure 2(a)', 'Figure 2(b)', 'Figure 3', 'Figure 4', 'Figure 4(a)', 'Figure 4(b)', 'Figure 5']);
  const prose = p.document.querySelectorAll('main > p').flatMap(el => el.querySelectorAll('a'))
    .filter(a => /^#(scaled-attention|multi-head-attention|vit-overview|vit-encoder)$/.test(a.getAttribute('href')));
  assert.deepEqual(prose.map(a => a.textContent), ['Figure 2(b)', 'Figure 2(a)', 'Figure 4(a)', 'Figure 4(b)']);

  const transformer = p.OP._pipeline.get('transformer-figure');
  assert.equal(transformer.steps.snapshot().key, 'embed');
  assert.equal(p.document.getElementById('tf-encoder').hasAttribute('data-op-pipe-hidden'), true);
  assert.equal(transformer.steps.select('predict'), true);
  assert.equal(p.document.getElementById('tf-softmax').hasAttribute('data-op-pipe-hidden'), false);
  const pane = p.document.querySelector('#transformer-figure > .op-detail-pane');
  assert.equal(transformer.select('tf-dec-cross', 'user'), true);
  assert.equal(pane.querySelector('[data-op-key="tf-dec-cross"]').inert, false);
  assert.equal(pane.querySelector('[data-op-key="tf-encoder"]').inert, true);
  assert.equal(p.document.getElementById('tf-encoder').getAttribute('aria-label'), 'Encoder, repeated N times');

  assert.equal(p.OP._zoom.open(p.document.getElementById('u-net-figure')), true);
  assert.ok(p.OP._zoom.snapshot().overlay.childNodes.some(node => node.className === 'op-zoom-save'));
});
