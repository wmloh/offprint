const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { page } = require('../support/offline-page');
const { stagePage } = require('../support/stage-page');

const fixture = new URL('../fixtures/infographic/', 'file://' + __filename);
const posterSource = fs.readFileSync(new URL('poster.html', fixture), 'utf8');
const deckFixture = new URL('../fixtures/presentation-pages/', 'file://' + __filename);
const manifest = {};
vm.runInNewContext(fs.readFileSync(new URL('site.js', fixture), 'utf8'), { window: manifest });

function infographic(source = posterSource, options = {}) {
  return stagePage(source, new URL('poster.html', fixture), undefined, { mode: 'infographic', ...options });
}

function labels(p) {
  return p.deck.chrome.querySelectorAll('.op-presentation-bar button')
    .map(el => /theme/i.test(el.className) ? 'Theme' : el.getAttribute('aria-label') || el.textContent);
}

test('the entry loads the infographic stage, styles, laser, and grid on demand', async () => {
  const poster = page({ config: { mode: 'infographic', profile: 'none' } });
  const deck = page({ config: { mode: 'presentation', profile: 'none' } });
  const reading = page({ config: { profile: 'none' } });
  const gridless = page({ config: { mode: 'infographic', profile: 'none', features: { grid: false } } });
  const missing = page({ config: { mode: 'infographic', profile: 'none' }, fail: ['offprint/css/infographic.css'] });
  await Promise.all([poster.start(), deck.start(), reading.start(), gridless.start(), missing.start()]);
  const files = ['offprint/css/stage.css', 'offprint/css/infographic.css', 'offprint/js/stage.js', 'offprint/js/infographic.js',
    'offprint/css/laser.css', 'offprint/js/laser.js', 'offprint/js/grid.js'];
  assert.deepEqual(files.filter(file => !poster.loads.includes(file)), []);
  assert.equal(poster.loads.includes('offprint/js/presentation.js'), false);
  assert.equal(deck.loads.includes('offprint/js/infographic.js'), false);
  assert.ok(deck.loads.includes('offprint/js/stage.js') && deck.loads.includes('offprint/css/stage.css'));
  assert.ok(['stage', 'infographic', 'laser'].every(name => !reading.loads.some(file => file.endsWith('/' + name + '.js'))));
  assert.equal(gridless.loads.includes('offprint/js/grid.js'), false);
  assert.equal(poster.OP._boot.pageMode, 'infographic');
  assert.deepEqual(poster.events.map(event => event.detail.code), ['infographic-markup']);
  assert.deepEqual(missing.events.map(event => [event.detail.code, event.detail.feature]), [['asset', 'infographic']]);
  assert.equal(missing.loads.includes('offprint/js/infographic.js'), false);

  const plan = poster.OP._boot.exportPlan({}, { mode: 'infographic', profile: 'none' }, null, false);
  assert.equal(plan.mode, 'infographic');
  assert.ok(['js/stage.js', 'js/infographic.js', 'js/laser.js', 'js/grid.js'].every(path => plan.scripts.includes(path)));
  assert.deepEqual([...plan.styles].filter(path => /stage|infographic|laser/.test(path)),
    ['css/stage.css', 'css/infographic.css', 'css/laser.css']);
});

test('an infographic opens straight into a fitted 1920×1080 canvas laid out as a fixed grid', () => {
  const p = infographic(posterSource, { modules: ['grid'] });
  const canvas = p.document.getElementById('poster');
  const note = p.document.getElementById('method-note');
  const geometry = () => ['--op-slide-scale', '--op-slide-left', '--op-slide-top'].map(key => p.style.get(key));

  assert.equal(p.deck, p.OP._infographic);
  assert.equal(p.deck.stage, p.stage);
  assert.equal(p.deck.canvas, canvas);
  assert.equal(p.deck.presenting, true);
  assert.deepEqual(['op-presentation', 'op-infographic'].map(name => p.html.classList.contains(name)), [true, true]);
  assert.equal(p.html.classList.contains('op-deck-page'), false);
  assert.equal(p.stage.classList.contains('op-infographic-stage'), true);
  assert.equal(p.deck.chrome.hidden, false);
  assert.equal(p.document.querySelector('.op-presentation-laser').hidden, false);
  assert.equal(canvas.getAttribute('aria-label'), 'Response peaks after four minutes');
  assert.equal(p.deck.slides.length, 0);
  assert.deepEqual(p.diagnostics, []);

  assert.deepEqual(geometry(), [0.625, '0px', '112.5px']);
  assert.equal(p.deck.scaleFor(note), 0.625);
  assert.equal(p.deck.scaleFor(p.document.body), 1);
  p.resize(3840, 2160);
  assert.deepEqual(geometry(), [1, '960px', '540px']);
  p.resize(1600, 1080);
  assert.deepEqual(geometry(), [1600 / 1920, '0px', '90px']);
  assert.deepEqual({ ...p.deck.viewport(note) }, { top: 0, height: 100, scrolled: 0, remaining: 0 });
  assert.equal(p.deck.isHidden(note), false);
  assert.equal(p.deck.anchorVisible(note), true);

  assert.equal(canvas.getAttribute('data-op-grid-context'), 'slide');
  assert.deepEqual(canvas.querySelectorAll('[data-op-grid-head]').map(el => el.tagName), ['P', 'H1', 'P']);
  assert.equal(note.getAttribute('data-op-grid-cell'), 'note');
});

test('the infographic toolbar pill offers fullscreen, cursor and laser, the navigation drawer, search, and theme', () => {
  const entry = { title: manifest.OffPrintSite.pages[0].title, href: 'poster.html', pages: [] };
  const p = infographic(posterSource, { modules: ['theme', 'nav'],
    site: { title: manifest.OffPrintSite.title, provided: true, pages: [entry], order: [entry] } });
  const toggle = p.deck.chrome.querySelector('.op-presentation-toggle');
  assert.equal(p.deck.chrome.querySelector('.op-presentation-bar').getAttribute('aria-label'), 'Infographic controls');
  assert.equal(toggle.getAttribute('aria-label'), 'Show infographic toolbar');
  assert.equal(toggle.querySelector('.op-presentation-count'), null);
  assert.deepEqual(labels(p), ['Open navigation', 'Search', 'Theme', 'Fullscreen', 'Cursor', 'Laser']);
  assert.ok(['Overview', 'Page view', 'Presenter', 'Rehearsal', 'Previous', 'Next', 'Export']
    .every(label => !labels(p).includes(label)));
  toggle.click();
  assert.equal(toggle.getAttribute('aria-expanded'), 'true');
  assert.equal(toggle.getAttribute('aria-label'), 'Hide infographic toolbar');

  p.button('Search').click();
  assert.equal(p.button('Search').searchOpened, true);
  const laser = p.document.querySelector('.op-presentation-laser .op-zoomtools-layer');
  assert.equal(p.key('3', p.document.body), true);
  assert.equal(p.button('Laser').getAttribute('aria-pressed'), 'true');
  assert.equal(laser.classList.contains('is-laser-active'), true);
  assert.equal(p.key('1', p.document.body), true);
  assert.equal(p.button('Cursor').getAttribute('aria-pressed'), 'true');
  assert.equal(laser.classList.contains('is-laser-active'), false);
  assert.equal(p.key('3', p.document.querySelector('figure table')), true);
  assert.equal(p.key('1', p.button('Search')), true);

  p.html.clientWidth = 1280;
  p.html.clientHeight = 720;
  p.button('Fullscreen').click();
  assert.deepEqual(p.fullscreen, ['enter']);
  assert.ok(p.button('Exit fullscreen'));
  assert.equal(p.style.get('--op-slide-scale'), 2 / 3);
});

test('broken infographic markup is reported only in the console and keeps the reading layout', () => {
  const sources = {
    'no canvas': posterSource.replace('data-op-canvas ', ''),
    'stray content': posterSource.replace('<main class="op-page">', '<main class="op-page"><p>Loose</p>'),
    'two canvases': posterSource.replace('</main>', '<section data-op-canvas id="second"><h2>Second</h2></section></main>'),
    'missing id': posterSource.replace('id="poster" ', ''),
    'div canvas': posterSource.replace('<section data-op-canvas', '<div data-op-canvas').replace('</section>\n  </main>', '</div>\n  </main>'),
    'hidden canvas': posterSource.replace('id="poster"', 'id="poster" hidden')
  };
  const messages = {};
  for (const [name, source] of Object.entries(sources)) {
    const p = infographic(source);
    assert.ok(!p.deck.stage, name);
    assert.equal(p.html.classList.contains('op-presentation'), false, name);
    assert.equal(p.document.querySelector('.op-presentation-chrome'), null, name);
    assert.ok(p.diagnostics.length && p.diagnostics.every(item => item.code === 'infographic-markup'), name);
    messages[name] = p.diagnostics.map(item => item.message);
  }
  assert.deepEqual(messages['no canvas'], ['Place infographic content inside the root canvas.',
    'An infographic needs a root section[data-op-canvas] inside main.op-page.']);
  assert.deepEqual(messages['two canvases'], ['An infographic has exactly one root canvas.']);
  assert.deepEqual(messages['missing id'], ['The root canvas needs a unique, nonempty ID without whitespace.']);
  assert.deepEqual(messages['div canvas'], ['The root canvas must be a section element.']);
  assert.deepEqual(messages['hidden canvas'], ['The root canvas must be available in the authored page.']);

  const slide = infographic(posterSource.replace('<p data-op-cell="note"', '<p data-op-slide data-op-cell="note"'));
  assert.equal(slide.deck.stage, slide.stage);
  assert.deepEqual(slide.diagnostics.map(item => [item.code, item.message]),
    [['infographic-markup', 'Slides belong to presentation pages; arrange an infographic canvas with a grid.']]);
});

test('an overfull canvas raises no rehearsal, overflow, or concision checks', () => {
  const p = infographic(posterSource.replace('Measured once a minute', 'Measured once a minute '.repeat(200)));
  const canvas = p.deck.canvas;
  Object.assign(canvas, { clientWidth: 1920, scrollWidth: 2400, clientHeight: 1080, scrollHeight: 1600 });
  p.resize(1920, 1080);
  p.flush();
  assert.deepEqual(p.diagnostics, []);
  assert.equal(p.deck.chrome.querySelector('.op-rehearsal-panel'), null);
});

test('deck stage chrome keeps its controls, labels, and counter on the shared stage helpers', () => {
  const source = fs.readFileSync(new URL('deck.html', deckFixture), 'utf8');
  const p = stagePage(source, new URL('deck.html?present', deckFixture), undefined, { modules: ['theme'] });
  const toggle = p.deck.chrome.querySelector('.op-presentation-toggle');
  assert.equal(p.deck, p.OP._presentation);
  assert.equal(p.OP._infographic, undefined);
  assert.equal(toggle.getAttribute('aria-label'), 'Show presentation toolbar');
  assert.equal(toggle.querySelector('.op-presentation-count').textContent, '1 / 2');
  assert.deepEqual(labels(p),
    ['Overview', 'Previous', 'Next', 'Page view', 'Search', 'Theme', 'Fullscreen', 'Cursor', 'Laser', 'Presenter', 'Rehearsal']);
  assert.equal(p.key('3', p.document.body), true);
  assert.equal(p.button('Laser').getAttribute('aria-pressed'), 'true');
  assert.equal(p.key('Escape'), true);
  assert.equal(p.deck.presenting, false);
  assert.equal(p.button('Cursor').getAttribute('aria-pressed'), 'true');
});
