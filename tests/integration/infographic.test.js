const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { page } = require('../support/offline-page');
const { bounds, captureHandout, stagePage } = require('../support/stage-page');
const { parseHTML } = require('../../offprint/tools/refresh-assets');
const { load: loadExport } = require('../support/export-runtime');

const fixture = new URL('../fixtures/infographic/', 'file://' + __filename);
const posterSource = fs.readFileSync(new URL('poster.html', fixture), 'utf8');
const deckFixture = new URL('../fixtures/presentation-pages/', 'file://' + __filename);
const manifest = {};
vm.runInNewContext(fs.readFileSync(new URL('site.js', fixture), 'utf8'), { window: manifest });

function infographic(source = posterSource, options = {}) {
  return stagePage(source, new URL('poster.html', fixture), undefined, { mode: 'infographic', ...options });
}

function labels(p) {
  return p.deck.chrome.querySelectorAll('.op-presentation-bar button, #op-infographic-toolbar button')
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

test('infographics use the reading pill, auto-hide navigation, and a visible matching tools pill', () => {
  const entry = { title: manifest.OffPrintSite.pages[0].title, href: new URL('poster.html', fixture).href, pages: [] };
  const compact = Object.assign(new EventTarget(), { matches: false });
  const p = infographic(posterSource, { modules: ['theme', 'nav', 'controls'], globals: { matchMedia: () => compact },
    site: { title: manifest.OffPrintSite.title, provided: true, pages: [entry], order: [entry] } });
  const pill = p.document.querySelector('.op-controls-bar .op-controls');
  const sidebar = p.document.querySelector('.op-sidebar');
  const nav = pill.querySelector('.op-controls-nav');
  const search = pill.querySelector('.op-controls-search');
  assert.equal(pill.getAttribute('aria-label'), 'Page controls');
  assert.ok(pill.querySelector('.op-theme-toggle'));
  assert.ok(pill.hasAttribute('data-export-mounted'));
  assert.equal(pill.querySelector('.op-controls-progress, .op-controls-focus'), null);
  assert.equal(p.deck.tools.getAttribute('aria-label'), 'Infographic controls');
  assert.ok(p.deck.tools.classList.contains('op-controls'));
  assert.equal(p.deck.chrome.querySelector('.op-presentation-toggle'), null);
  assert.deepEqual(labels(p), ['Fullscreen', 'Cursor', 'Laser']);
  assert.ok(p.deck.tools.querySelectorAll('button').every(button => button.classList.contains('op-controls-btn')));

  assert.equal(nav.getAttribute('data-op-nav-mode'), 'auto');
  assert.equal(nav.getAttribute('aria-expanded'), 'false');
  assert.equal(sidebar.inert, true);
  p.fire('pointermove', { clientX: 2, pointerType: 'mouse' });
  assert.equal(nav.getAttribute('aria-expanded'), 'true');
  assert.equal(sidebar.inert, false);
  assert.equal(sidebar.querySelector('.op-nav-caret, .op-outline'), null);
  assert.equal(sidebar.querySelector('[aria-current="page"]').href, entry.href);
  p.fire('pointermove', { clientX: 500, pointerType: 'mouse' });
  assert.equal(nav.getAttribute('aria-expanded'), 'false');
  nav.dispatchEvent(Object.assign(new Event('keydown', { cancelable: true }), { key: 'ArrowDown' }));
  assert.equal(p.document.activeElement, sidebar.querySelector('[aria-current="page"]'));
  assert.equal(p.key('Escape'), true);
  assert.equal(p.document.activeElement, nav);
  assert.equal(nav.getAttribute('aria-expanded'), 'false');
  nav.click();
  assert.equal(nav.getAttribute('data-op-nav-mode'), 'shown');
  assert.equal(nav.getAttribute('aria-expanded'), 'true');
  compact.matches = true;
  compact.dispatchEvent(new Event('change'));
  nav.click();
  assert.equal(p.html.classList.contains('op-nav-open'), true);
  assert.equal(p.key('Escape'), true);
  assert.equal(p.html.classList.contains('op-nav-open'), false);

  search.click();
  assert.equal(search.searchOpened, true);
  const laser = p.document.querySelector('.op-presentation-laser .op-zoomtools-layer');
  assert.equal(p.key('3', p.document.body), true);
  assert.equal(p.button('Laser').getAttribute('aria-pressed'), 'true');
  assert.equal(laser.classList.contains('is-laser-active'), true);
  assert.equal(p.key('1', p.document.body), true);
  assert.equal(p.button('Cursor').getAttribute('aria-pressed'), 'true');
  assert.equal(laser.classList.contains('is-laser-active'), false);
  assert.equal(p.key('3', p.document.querySelector('figure table')), true);
  assert.equal(p.key('1', search), true);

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

test('settled canvases report content past the padded frame or past its own cell, with the space it has', async () => {
  const getComputedStyle = () => ({ paddingTop: '56px', paddingRight: '72px', paddingBottom: '56px', paddingLeft: '72px',
    overflowX: 'visible', overflowY: 'visible', borderLeftWidth: '1px', borderRightWidth: '1px', direction: 'ltr',
    getPropertyValue: () => '' });
  const p = infographic(posterSource, { globals: { getComputedStyle } });
  const note = p.document.getElementById('method-note');
  const value = p.document.querySelector('[data-op-cell="peak"] .op-stat-value');
  // At the 0.625 fit scale a 100px-tall rect is 160 canvas px; the note ends 96px below the 1024px content edge, and
  // the peak value spills 80px out of its tile.
  note.getBoundingClientRect = () => bounds(0, 600, 400, 100);
  value.getBoundingClientRect = () => bounds(0, 0, 400, 150);
  p.flush();
  assert.equal(p.deck.chrome.querySelector('.op-rehearsal-panel'), null);
  assert.deepEqual(p.diagnostics, [], 'measured only once the page has loaded');
  p.fire('load');
  await Promise.resolve();
  p.flush();
  p.flush();
  assert.deepEqual(p.diagnostics.map(d => [d.code, d.target, d.message]), [
    ['infographic-overflow', p.document.querySelector('[data-op-cell="peak"]'),
      'Infographic canvas "Response peaks after four minutes": tile "peak" (640×160px) runs 80px past its cell.'],
    ['infographic-overflow', note,
      'Infographic canvas "Response peaks after four minutes": tile "note" (640×160px) runs 96px past the 1776×968px content area.']]);
  assert.match(p.diagnostics[0].correction, /child canvas behind a data-op-portal tile/);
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

const nestedSource = fs.readFileSync(new URL('nested.html', fixture), 'utf8');

function nested(source = nestedSource, options = {}) {
  return stagePage(source, new URL(options.url || 'nested.html', fixture), undefined, { mode: 'infographic', ...options });
}

const plain = value => JSON.parse(JSON.stringify(value));

function ids(p) {
  return [...p.deck.canvases].map(el => el.id);
}

function crumbs(p) {
  return p.deck.trail.querySelectorAll('li').map(li => li.textContent);
}

function shownState(p) {
  return [...p.deck.canvases].map(el => [el.id, el.hasAttribute('data-op-canvas-inactive'), el.inert]);
}

function enterTile(tile) {
  tile.dispatchEvent(Object.assign(new Event('click'), { button: 0 }));
}

test('portal tiles attach same-file child canvases at any depth, moved beside the root in depth-first order', () => {
  const p = nested(nestedSource, { modules: ['grid'] });
  const doc = p.document;
  assert.deepEqual(p.diagnostics, []);
  assert.deepEqual(ids(p), ['study', 'methods', 'protocol', 'results']);
  assert.deepEqual(p.stage.children.map(el => el.id), ['study', 'methods', 'protocol', 'results']);
  assert.deepEqual(['methods', 'protocol', 'results'].map(id => p.deck.parentOf(doc.getElementById(id))?.id),
    ['study', 'methods', 'study']);
  assert.equal(p.deck.current.id, 'study');
  assert.deepEqual(shownState(p), [['study', false, false], ['methods', true, true], ['protocol', true, true], ['results', true, true]]);
  assert.deepEqual(doc.querySelectorAll('.op-portal-enter').map(a => [a.getAttribute('href'), a.getAttribute('aria-label')]),
    [['#methods', 'Open How we measured'], ['#results', 'Open Detailed results'], ['#protocol', 'Open Protocol']]);
  assert.ok(doc.querySelectorAll('.op-portal-enter').every(a => a.hasAttribute('data-op-no-preview')),
    'refocused cues open no preview card');
  assert.ok(doc.getElementById('methods-tile').hasAttribute('data-op-portal-ready'));
  assert.equal(doc.getElementById('methods-tile').getAttribute('data-op-cell'), 'methods');
  assert.equal(doc.getElementById('methods').getAttribute('data-op-grid-context'), 'slide');
  assert.deepEqual(crumbs(p), ['Response peaks after four minutes']);
  assert.equal(p.deck.trail.querySelectorAll('.op-infographic-chevron').length, 1);
  assert.equal(p.deck.trail.querySelector('a'), null);
  assert.equal(p.deck.isHidden(doc.getElementById('protocol-anim')), true);
  assert.equal(p.deck.anchorVisible(doc.getElementById('claim')), true);
  assert.equal(p.deck.scaleFor(doc.getElementById('protocol-anim')), 0.625);
});

test('nesting markup problems are console diagnostics and leave broken portals as ordinary tiles', () => {
  const missing = nested(nestedSource.replace('<div data-op-cell="protocol" data-op-portal>',
    '<div data-op-cell="protocol" data-op-portal><p>Nothing here</p></div><div data-op-cell="spare">'));
  const duplicate = nested(nestedSource.replace('<section data-op-canvas id="results" aria-label="Detailed results">',
    '<section data-op-canvas id="extra"><h2>Extra</h2></section><section data-op-canvas id="results" aria-label="Detailed results">'));
  const orphan = nested(nestedSource.replace('<p data-op-cell="claim" id="claim">One peak across three runs.</p>',
    '<div data-op-cell="claim"><section data-op-canvas id="loose"><h2>Loose</h2></section></div>'));
  const reused = nested(nestedSource.replace('id="protocol-steps"', 'id="results"'));
  const nestedPortal = nested(nestedSource.replace('<p>Three timed runs.</p>',
    '<div data-op-portal><section data-op-canvas id="inner"><h2>Inner</h2></section></div>'));
  const messages = p => p.diagnostics.map(item => [item.code, item.target.id || item.target.tagName, item.message]);

  assert.deepEqual(messages(missing), [['infographic-markup', 'DIV', 'A portal tile needs one child section[data-op-canvas] inside it.'],
    ['infographic-markup', 'protocol', 'A nested canvas needs its own portal tile.']]);
  assert.deepEqual(ids(missing), ['study', 'methods', 'results']);
  assert.deepEqual(messages(duplicate), [['infographic-markup', 'results', 'A portal tile holds exactly one child canvas.']]);
  assert.deepEqual(ids(duplicate), ['study', 'methods', 'protocol', 'extra']);
  assert.deepEqual(messages(orphan), [['infographic-markup', 'loose', 'A nested canvas needs its own portal tile.']]);
  assert.deepEqual(messages(reused), [['infographic-markup', 'results', 'The child canvas needs a unique, nonempty ID without whitespace.']]);
  assert.deepEqual(ids(reused), ['study', 'methods', 'protocol']);
  assert.equal(reused.document.querySelector('[data-op-cell="results"]').hasAttribute('data-op-portal-ready'), false);
  assert.deepEqual(messages(nestedPortal), [['infographic-markup', 'DIV', 'Portal tiles cannot nest; place the inner portal in the child canvas.'],
    ['infographic-markup', 'inner', 'A nested canvas needs its own portal tile.']]);
  [missing, duplicate, orphan, reused, nestedPortal].forEach(p => assert.equal(p.deck.stage, p.stage));
});

test('entering zooms a child out of its portal rectangle, and Escape or an ancestor chevron zooms back out', () => {
  const p = nested();
  const doc = p.document;
  const tile = doc.getElementById('methods-tile');
  enterTile(tile);
  assert.equal(p.deck.current.id, 'methods');
  assert.deepEqual(shownState(p).slice(0, 2), [['study', true, true], ['methods', false, false]]);
  assert.equal(doc.activeElement, doc.getElementById('methods'));
  assert.ok(p.stage.hasAttribute('data-op-canvas-moving'));
  assert.ok(doc.getElementById('study').hasAttribute('data-op-canvas-leaving'));
  // The harness tile is 400×100 screen pixels at scale 0.625: 640×160 canvas pixels at the top left.
  const frame = p.stage.querySelector('.op-infographic-frame');
  const full = { clipPath: 'inset(0px 0px 0px 0px round 0px)' };
  const centred = { transform: 'translate(0px, 300px) scale(3)' };
  const flat = '0 0 0 0 rgba(0, 0, 0, 0)';
  const whole = { left: '0px', top: '0px', width: '1920px', height: '1080px', borderRadius: '0px', borderWidth: '0px', boxShadow: flat };
  const pushed = { transform: 'translate(0px, 300px) scale(3)', opacity: 0, filter: 'blur(8px)' };
  assert.deepEqual(plain(p.animations.map(a => [a.el.id || a.el.className, a.frames.map(({ easing, ...key }) => key)])), [
    ['methods', [{ clipPath: 'inset(0px 1280px 920px 0px round 0px)' }, { ...full, offset: 0.65 }, full]],
    ['methods', [{ filter: 'blur(24px)' }, { filter: 'blur(24px)', offset: 0.6 }, { filter: 'blur(0px)' }]],
    ['methods', [{ opacity: 0 }, { opacity: 1, offset: 0.25 }, { opacity: 1 }]],
    ['op-infographic-ghost', [{ transform: 'translate(0px, 0px) scale(1)' }, { ...centred, offset: 0.65 }, centred]],
    ['op-infographic-ghost', [{ opacity: 1, filter: 'blur(0px)' }, { opacity: 1, filter: 'blur(0px)', offset: 0.1 },
      { opacity: 0, filter: 'blur(8px)', offset: 0.55 }, { opacity: 0, filter: 'blur(8px)' }]],
    ['op-infographic-frame', [
      { left: '0px', top: '0px', width: '640px', height: '160px', borderRadius: '0px', borderWidth: '1px', boxShadow: flat },
      { boxShadow: '0 32px 96px -8px rgba(0, 0, 0, 0.35)', offset: 0.3 }, { ...whole, offset: 0.65 }, whole]],
    ['study', [{ transform: 'none', opacity: 1, filter: 'blur(0px)' }, { ...pushed, offset: 0.65 }, pushed]]
  ]);
  assert.ok(p.animations.every(a => a.options.duration === 800 && a.options.direction === 'normal'),
    'every layer shares one timeline, played forwards when entering');
  const ghost = p.stage.querySelector('.op-infographic-ghost');
  assert.equal(ghost.querySelector('[data-op-canvas], .op-portal-enter'), null, 'the travelling summary leaves out the child canvas and cue');
  assert.equal(ghost.firstChild.hasAttribute('data-op-portal'), false);
  p.animations.at(-1).onfinish();
  assert.ok(p.animations.every(a => a.cancelled));
  assert.equal(frame.parentNode, null, 'the travelling outline is removed once the zoom settles');
  assert.equal(ghost.parentNode, null);
  assert.equal(p.stage.hasAttribute('data-op-canvas-moving'), false);
  assert.equal(doc.getElementById('study').hasAttribute('data-op-canvas-leaving'), false);
  assert.deepEqual(crumbs(p), ['Response peaks after four minutes', 'How we measured']);
  assert.equal(p.deck.trail.querySelector('a').getAttribute('href'), '#study');
  assert.equal(p.deck.trail.querySelector('[aria-current]').textContent, 'How we measured');

  p.click(doc.querySelector('a[href="#protocol"]'));
  assert.equal(p.deck.current.id, 'protocol');
  assert.deepEqual(crumbs(p), ['Response peaks after four minutes', 'How we measured', 'Protocol']);
  assert.equal(p.deck.trail.querySelectorAll('.op-infographic-chevron').length, 3);
  assert.deepEqual(p.deck.trail.querySelectorAll('a').map(link => link.getAttribute('href')), ['#study', '#methods']);
  assert.equal(p.deck.trail.querySelector('[aria-current]').tabIndex, 0);
  assert.equal(p.key('Escape', doc.body), true);
  assert.equal(p.deck.current.id, 'methods');
  assert.equal(doc.activeElement, doc.querySelector('a[href="#protocol"]'));
  const leaving = p.animations.slice(-7);
  assert.deepEqual(leaving.map(a => a.el.id || a.el.className), ['protocol', 'protocol', 'protocol', 'op-infographic-ghost',
    'op-infographic-ghost', 'op-infographic-frame', 'methods']);
  assert.ok(leaving.every(a => a.options.direction === 'reverse'), 'leaving plays the entering timeline backwards');
  assert.equal(p.key('Escape', doc.createElement('input')), false);
  p.click(p.deck.trail.querySelector('a[href="#study"]'));
  assert.equal(p.deck.current.id, 'study');
  assert.equal(p.deck.trail.querySelector('a'), null);
  assert.equal(p.key('Escape', doc.body), false);

  const count = p.animations.length;
  enterTile(doc.querySelector('[data-op-cell="results"]'));
  assert.equal(p.deck.current.id, 'results');
  doc.getElementById('results-menu-button').focus();
  assert.equal(p.key('Escape', doc.activeElement), true);
  assert.equal(p.deck.current.id, 'study');
  const inner = doc.querySelector('[data-op-cell="claim"]');
  inner.dispatchEvent(Object.assign(new Event('click'), { button: 0 }));
  assert.equal(p.deck.current.id, 'study');
  assert.equal(p.animations.length, count + 14);
});

test('each canvas has a URL fragment with history, and links into nested content enter its canvas', () => {
  const opened = nested(nestedSource, { url: 'nested.html#protocol-steps' });
  assert.equal(opened.deck.current.id, 'protocol');
  assert.deepEqual(crumbs(opened), ['Response peaks after four minutes', 'How we measured', 'Protocol']);
  assert.equal(opened.animations.length, 0);

  const p = nested();
  const base = p.location.href;
  enterTile(p.document.getElementById('methods-tile'));
  p.click(p.document.querySelector('a[href="#protocol"]'));
  p.deck.up();
  assert.deepEqual(p.history.map(entry => [new URL(entry.href).hash, entry.state.offprintInfographic.canvas]),
    [['#methods', 'methods'], ['#protocol', 'protocol'], ['#methods', 'methods']]);

  p.navigate(base + '#protocol');
  assert.equal(p.deck.current.id, 'protocol');
  const before = p.animations.length;
  p.navigate(base);
  assert.equal(p.deck.current.id, 'study');
  assert.equal(p.animations.at(-1).el.id, 'study');
  assert.equal(p.animations.length, before + 7);
  p.navigate(base + '#results');
  assert.equal(p.deck.current.id, 'results');
  p.navigate(base + '#protocol');
  assert.equal(p.deck.current.id, 'protocol');
  assert.equal(p.animations.length, before + 21, 'a jump between branches first zooms out to the shared ancestor');
  p.changeHash('#missing');
  assert.equal(p.deck.current.id, 'study');

  assert.equal(p.deck.go('#protocol-steps'), true);
  assert.equal(p.deck.current.id, 'protocol');
  assert.equal(p.document.activeElement.id, 'protocol-steps');
  assert.equal(p.deck.go('#nowhere'), false);
  assert.equal(p.deck.go('other.html#protocol'), false);
});

test('widgets in every canvas stay mounted while hidden canvases pause playback and close overlays', () => {
  const p = nested();
  const doc = p.document;
  const anim = doc.getElementById('protocol-anim');
  const menu = doc.getElementById('results-menu');
  const paused = [];
  p.playback.set(anim, { pause: () => paused.push('protocol') });
  menu.hidePopover = () => menu.removeAttribute('data-test-popover-open');
  const seen = [];
  p.deck.subscribe(el => seen.push(el?.id), true);

  p.deck.go('#protocol');
  p.deck.go('#results');
  menu.setAttribute('data-test-popover-open', '');
  assert.equal(p.deck.isHidden(anim), true);
  assert.deepEqual(paused, ['protocol']);
  p.deck.up();
  assert.equal(menu.hasAttribute('data-test-popover-open'), false);
  assert.deepEqual(seen, ['study', 'protocol', 'results', 'study']);
  assert.ok(anim.parentNode && doc.getElementById('protocol').contains(anim));
  assert.equal(p.playback.get(anim) !== undefined, true);
  p.deck.go('#protocol');
  assert.equal(p.deck.isHidden(anim), false);
  assert.equal(p.deck.scaleFor(anim), 0.625);
  assert.deepEqual({ ...p.deck.viewport(anim) }, { top: 0, height: 100, scrolled: 0, remaining: 0 });
});

const tourScript = 'claim; methods, results; enter methods, setup; protocol; enter protocol; leave, leave, results';
const tourSource = nestedSource.replace('<section data-op-canvas id="study"', `<section data-op-canvas id="study" data-op-tour="${tourScript}"`);

function glowing(p) {
  return p.stage.querySelectorAll('[data-op-tile-glow]').map(el => el.getAttribute('data-op-cell'));
}

function tourPill(p) {
  return p.document.getElementById('op-infographic-tour');
}

test('top-level tiles of every canvas are marked for glow emphasis, with nested cells left alone', () => {
  const source = nestedSource.replace('<p data-op-cell="claim" id="claim">One peak across three runs.</p>',
    '<div data-op-cell="claim" id="claim" data-op-grid="a b"><p data-op-cell="a">One peak</p><p data-op-cell="b">across runs.</p></div>');
  const p = nested(source, { modules: ['grid'] });
  const names = id => [...p.deck.tiles(p.document.getElementById(id))].map(el => el.getAttribute('data-op-grid-cell'));
  assert.deepEqual(names('study'), ['claim', 'methods', 'results']);
  assert.deepEqual(names('methods'), ['setup', 'protocol']);
  assert.deepEqual(names('protocol'), []);
  assert.equal(p.document.querySelector('[data-op-cell="a"]').hasAttribute('data-op-tile'), false);
  assert.equal(p.document.getElementById('methods-tile').hasAttribute('data-op-tile'), true);
  assert.deepEqual(glowing(p), []);
});

test('the root tour parses glow, enter, and leave clauses and reports malformed ones', () => {
  const p = nested(tourSource);
  assert.deepEqual(p.diagnostics, []);
  assert.equal(p.deck.tour.length, 6);

  const script = 'claim;; zoom claim; enter results extra; enter protocol; glow nowhere; leave; enter methods, leave, leave; glow;';
  const broken = nested(nestedSource.replace('<section data-op-canvas id="study"', `<section data-op-canvas id="study" data-op-tour="${script}"`)
    .replace('<section data-op-canvas id="protocol">', '<section data-op-canvas id="protocol" data-op-tour="setup">'));
  assert.deepEqual(broken.diagnostics.map(item => [item.code, item.target.id, item.message]), [
    ['infographic-tour', 'protocol', 'data-op-tour applies only to the root canvas.'],
    ['infographic-tour', 'study', 'Tour step 2: the step is empty.'],
    ['infographic-tour', 'study', 'Tour step 2: "zoom" is not a tour verb; tours only glow tiles and enter or leave canvases.'],
    ['infographic-tour', 'study', 'Tour step 3: "enter" names exactly one child canvas.'],
    ['infographic-tour', 'study', 'Tour step 4: "protocol" is not a child canvas of "study".'],
    ['infographic-tour', 'study', 'Tour step 5: no canvas has a tile "nowhere".'],
    ['infographic-tour', 'study', 'Tour step 6: "leave" cannot go above the root canvas.'],
    ['infographic-tour', 'study', 'Tour step 7: "leave" cannot go above the root canvas.'],
    ['infographic-tour', 'study', 'Tour step 8: a glow clause names no tile.']
  ]);
  assert.equal(broken.deck.tour.length, 8);
  assert.ok(broken.button('Tour'));

  const empty = nested(nestedSource.replace('<section data-op-canvas id="study"', '<section data-op-canvas id="study" data-op-tour=" ; "'));
  assert.deepEqual(empty.diagnostics.map(item => item.message), ['Tour step 1: the step is empty.', 'The tour has no steps.']);
  assert.equal(empty.button('Tour'), undefined);
  assert.equal(nested().button('Tour'), undefined);
});

test('the tour steps across levels in both directions, glowing tiles in the canvas each step shows', () => {
  const p = nested(tourSource, { modules: ['theme'] });
  const pill = tourPill(p);
  const tour = p.button('Tour');
  assert.ok(labels(p).indexOf('Tour') < labels(p).indexOf('Search'));
  assert.equal(pill.hidden, true);
  assert.equal(p.key('ArrowRight', p.document.body), false);

  tour.click();
  assert.equal(p.deck.tour.step, 1);
  assert.equal(tour.getAttribute('aria-pressed'), 'true');
  assert.equal(pill.hidden, false);
  assert.equal(pill.querySelector('.op-pill-count').textContent, 'Step 1 of 6');
  assert.equal(p.document.activeElement, pill.querySelector('.op-pill-next'));
  assert.equal(pill.querySelector('.op-pill-previous').getAttribute('aria-disabled'), 'true');
  assert.deepEqual(glowing(p), ['claim']);

  const seen = [];
  const record = () => seen.push([p.deck.current.id, glowing(p).join(' ')]);
  for (let i = 0; i < 5; i++) {
    assert.equal(p.key('ArrowRight', p.document.activeElement), true);
    record();
  }
  assert.deepEqual(seen, [['study', 'methods results'], ['methods', 'setup'], ['methods', 'protocol'], ['protocol', ''],
    ['study', 'results']]);
  assert.equal(pill.querySelector('.op-pill-next').getAttribute('aria-disabled'), 'true');
  assert.equal(p.key('ArrowRight', p.document.body), true);
  assert.equal(p.deck.tour.step, 6);

  seen.length = 0;
  for (let i = 0; i < 3; i++) {
    pill.querySelector('.op-pill-previous').click();
    record();
  }
  assert.deepEqual(seen, [['protocol', ''], ['methods', 'protocol'], ['methods', 'setup']]);
  assert.equal(p.animations.at(-1).options.direction, 'reverse', 'leaving the protocol canvas zooms out');
  assert.equal(pill.querySelector('.op-pill-count').textContent, 'Step 3 of 6');
  assert.equal(p.key('ArrowLeft', p.document.createElement('input')), false);
  assert.equal(p.key('ArrowLeft', p.document.body), true);
  assert.equal(p.deck.current.id, 'study');
  assert.deepEqual(glowing(p), ['methods', 'results']);
});

test('exiting the tour keeps the current level with every tile unglowing, and leaving it by navigation ends it', () => {
  const p = nested(tourSource);
  const pill = tourPill(p);
  p.button('Tour').click();
  p.key('ArrowRight');
  p.key('ArrowRight');
  assert.equal(p.deck.current.id, 'methods');
  assert.equal(p.key('Escape', p.document.activeElement), true);
  assert.equal(p.deck.tour.step, 0);
  assert.equal(p.deck.current.id, 'methods');
  assert.deepEqual(glowing(p), []);
  assert.equal(pill.hidden, true);
  assert.equal(p.document.activeElement, p.button('Tour'));
  assert.equal(p.button('Tour').getAttribute('aria-pressed'), 'false');
  assert.equal(p.history.at(-1).state.offprintInfographic.tour, null);
  assert.equal(p.key('Escape', p.document.body), true);
  assert.equal(p.deck.current.id, 'study');

  p.deck.tour.go(4);
  assert.equal(p.deck.current.id, 'methods');
  assert.equal(p.key('Escape', p.document.createElement('input')), false);
  pill.querySelector('.op-pill-exit').click();
  assert.equal(p.deck.tour.step, 0);
  assert.equal(p.deck.current.id, 'methods');

  p.button('Tour').click();
  assert.equal(p.deck.current.id, 'study', 'the tour starts from the root');
  enterTile(p.document.querySelector('[data-op-cell="results"]'));
  assert.equal(p.deck.current.id, 'results');
  assert.equal(p.deck.tour.step, 0);
  assert.equal(pill.hidden, true);
  p.button('Tour').click();
  p.button('Tour').click();
  assert.equal(p.deck.tour.step, 0, 'the Tour button toggles the tour off');
});

test('history and Interactive replay store the shown canvas and tour step', () => {
  const p = nested(tourSource, { readerState: true });
  const base = p.location.href;
  p.button('Tour').click();
  p.key('ArrowRight');
  p.key('ArrowRight');
  p.key('ArrowRight');
  assert.deepEqual(p.history.map(entry => [new URL(entry.href).hash, plain(entry.state.offprintInfographic)]),
    [['#methods', { canvas: 'methods', tour: 4 }]], 'glow-only steps update the entry; entering a canvas pushes one');

  const saved = p.OP._readerState.capture();
  const view = saved.record.views.find(([key]) => key === JSON.stringify(['infographic', ['name', 'canvas']]));
  assert.deepEqual(plain(view[1].value), { canvas: 'methods', tour: 4 });
  const copy = nested(tourSource, { readerState: true });
  copy.OP._readerState.replay(saved);
  assert.equal(copy.deck.current.id, 'methods');
  assert.equal(copy.deck.tour.step, 4);
  assert.deepEqual(glowing(copy), ['protocol']);
  assert.equal(tourPill(copy).hidden, false);

  p.navigate(base + '#study', { offprintInfographic: { canvas: 'study', tour: 2 } });
  assert.equal(p.deck.current.id, 'study');
  assert.equal(p.deck.tour.step, 2);
  assert.deepEqual(glowing(p), ['methods', 'results']);
  p.navigate(base + '#methods', { offprintInfographic: { canvas: 'methods', tour: 2 } });
  assert.equal(p.deck.current.id, 'methods');
  assert.equal(p.deck.tour.step, 0, 'a step saved for another canvas is not resumed');
  assert.deepEqual(glowing(p), []);

  const reloaded = nested(tourSource, { url: 'nested.html#methods',
    globals: { history: { state: { offprintInfographic: { canvas: 'methods', tour: 3 } }, pushState() {}, replaceState() {} } } });
  assert.equal(reloaded.deck.tour.step, 3);
  assert.deepEqual(glowing(reloaded), ['setup']);
});

// Adds a tile to the protocol canvas and two to the results canvas, one repeating the methods canvas's "setup".
function routedSource(script) {
  return nestedSource.replace('<section data-op-canvas id="study"', `<section data-op-canvas id="study" data-op-tour="${script}"`)
    .replace('<div class="op-anim" id="protocol-anim">Steps</div>', '<p data-op-cell="steps">Four steps.</p>')
    .replace('<section data-op-canvas id="protocol">', '<section data-op-canvas id="protocol" data-op-grid="steps">')
    .replace('<section data-op-canvas id="results" aria-label="Detailed results">',
      '<section data-op-canvas id="results" aria-label="Detailed results" data-op-grid="runs setup">' +
      '<p data-op-cell="runs">Three runs.</p><p data-op-cell="setup">Same sensor.</p>');
}

const routedScript = 'claim; steps; runs; methods:setup; claim, results; results:setup; setup';

test('tour tile keys route to the canvas that defines them, and qualified keys pick among repeats', () => {
  const p = nested(routedSource(routedScript));
  assert.deepEqual(p.diagnostics, []);
  p.button('Tour').click();
  const seen = [[p.deck.current.id, glowing(p).join(' ')]];
  for (let i = 0; i < 6; i++) {
    p.key('ArrowRight');
    seen.push([p.deck.current.id, glowing(p).join(' ')]);
  }
  assert.deepEqual(seen, [['study', 'claim'], ['protocol', 'steps'], ['results', 'runs'], ['methods', 'setup'],
    ['study', 'claim results'], ['results', 'setup'], ['results', 'setup']], 'a key in the shown canvas wins');
  assert.deepEqual(p.history.map(entry => [new URL(entry.href).hash, plain(entry.state.offprintInfographic)]),
    [['#protocol', { canvas: 'protocol', tour: 2 }], ['#results', { canvas: 'results', tour: 3 }],
      ['#methods', { canvas: 'methods', tour: 4 }], ['#study', { canvas: 'study', tour: 5 }],
      ['#results', { canvas: 'results', tour: 7 }]]);

  const broken = nested(routedSource('setup; nowhere; nobody:claim; study:nowhere; claim, runs'));
  assert.deepEqual(broken.diagnostics.map(item => item.message), [
    'Tour step 1: tile "setup" is on canvases "methods", "results"; write "methods:setup" or another canvas ID before it.',
    'Tour step 2: no canvas has a tile "nowhere".',
    'Tour step 3: "nobody:claim" names no canvas "nobody".',
    'Tour step 4: canvas "study" has no tile "nowhere".',
    'Tour step 5: tile "runs" is on canvas "results", not "study" with the step\'s other tiles; glow it in its own step.'
  ]);
  assert.equal(broken.deck.tour.length, 5);
});

test('a routed step between branches zooms out to the shared ancestor, then into the destination', () => {
  const p = nested(routedSource(routedScript));
  const canvas = id => p.document.getElementById(id);
  p.deck.tour.go(2);
  const before = p.animations.length;
  p.key('ArrowRight');
  assert.equal(p.deck.current.id, 'results');
  const out = p.animations.slice(before);
  assert.equal(out.length, 7);
  assert.ok(out.every(animation => animation.options.direction === 'reverse'));
  assert.ok(out.some(animation => animation.el === canvas('study')), 'the shared root is the outer layer');
  assert.ok(canvas('results').hasAttribute('data-op-canvas-waiting'));
  assert.ok(canvas('study').hasAttribute('data-op-canvas-leaving'));
  out.at(-1).onfinish();
  const into = p.animations.slice(before + 7);
  assert.equal(into.length, 7);
  assert.ok(into.every(animation => animation.options.direction === 'normal'));
  assert.ok(into.some(animation => animation.el === canvas('results')));
  assert.equal(canvas('results').hasAttribute('data-op-canvas-waiting'), false);
  into.at(-1).onfinish();
  assert.equal(p.stage.querySelector('[data-op-canvas-leaving], [data-op-canvas-waiting]'), null);

  p.key('ArrowRight');
  p.key('ArrowLeft');
  assert.equal(p.document.querySelectorAll('[data-op-canvas-waiting]').length, 1);
  p.deck.tour.go(5);
  assert.equal(p.stage.querySelector('[data-op-canvas-waiting]'), null, 'a newer move settles the pending zoom');
});

test('Interactive replay resumes a routed tour step on its canvas', () => {
  const routes = [];
  const presentationRoute = (position, ...route) => routes.push([{ ...position }, ...route]);
  const p = nested(routedSource(routedScript), { presentationRoute });
  p.deck.show('', null, false);
  p.deck.tour.go(3);
  assert.deepEqual(routes.at(-1), [{ slide: 'results', step: 3 }, 'results', '', false, true]);
  const saved = p.OP._readerState.capture();
  const copy = nested(routedSource(routedScript), { presentationRoute });
  assert.equal(copy.OP._readerState.replay(saved).issues.length, 0);
  copy.deck.show('', null, false);
  assert.deepEqual([copy.deck.current.id, copy.deck.tour.step, glowing(copy)], ['results', 3, ['runs']]);
});

test('count-ups and sparkline draws replay on page open and each time their canvas is shown', () => {
  let clock = 0;
  const source = nestedSource
    .replace('<p data-op-cell="claim" id="claim">One peak across three runs.</p>', '<div data-op-cell="claim" class="op-stat">' +
      '<p class="op-stat-value" id="peak" data-op-count>4<span class="op-stat-unit">min</span></p>' +
      '<div class="op-stat-spark" id="trend" data-op-values="1 4 2"></div></div>')
    .replace('<h2>Results by run</h2>', '<h2>Results by run</h2><p class="op-stat-value" id="runs" data-op-count>30</p>');
  const p = nested(source, { modules: ['grid'], globals: { performance: { now: () => clock } } });
  const doc = p.document;
  const peak = doc.getElementById('peak');
  const runs = doc.getElementById('runs');
  const clip = () => doc.querySelector('#trend svg').style.getPropertyValue('clip-path');
  assert.deepEqual(p.diagnostics, []);
  assert.deepEqual([peak.textContent, clip(), runs.textContent], ['0min', 'inset(0 100% 0 0)', '30']);
  clock = 1000;
  p.flush();
  assert.deepEqual([peak.textContent, clip()], ['4min', '']);

  enterTile(doc.querySelector('[data-op-cell="results"]'));
  assert.deepEqual([runs.textContent, peak.textContent], ['0', '4min']);
  clock = 2000;
  p.flush();
  assert.equal(runs.textContent, '30');
  p.key('Escape', doc.body);
  assert.deepEqual([p.deck.current.id, peak.textContent, runs.textContent], ['study', '0min', '30']);
});

test('print and Reader handouts place every canvas depth-first after its parent with final stat values', async () => {
  const authored = parseHTML(nestedSource);
  const main = authored.querySelector('main');
  const order = nested().OP._infographicCanvases(authored, main);
  assert.deepEqual(plain(order.map(item => [item.canvas.id, item.depth, item.parent?.canvas.id ?? null])),
    [['study', 0, null], ['methods', 1, 'study'], ['protocol', 2, 'methods'], ['results', 1, 'study']]);
  assert.deepEqual(main.children.map(el => el.id), ['study'], 'reading the order leaves the authored page alone');

  const source = tourSource.replace('<p data-op-cell="claim" id="claim">One peak across three runs.</p>',
    '<div data-op-cell="claim" class="op-stat"><p class="op-stat-value" id="peak" data-op-count>4<span class="op-stat-unit">min</span></p></div>')
    .replace('<article data-op-cell="methods"', '<article class="op-content-card" data-op-cell="methods"');
  const p = nested(source, { modules: ['grid'], readerState: true, globals: { performance: { now: () => 0 } } });
  p.button('Tour').click();
  p.key('ArrowRight');
  p.key('ArrowRight');
  assert.equal(p.deck.current.id, 'methods');
  p.deck.tour.exit();
  p.key('Escape', p.document.body);
  assert.equal(p.document.getElementById('peak').textContent, '0min', 'the count-up replays on return to the root');
  p.button('Tour').click();
  p.key('ArrowRight');
  const snapshot = await captureHandout(p);
  const handout = snapshot.body.querySelector('main');
  assert.equal(handout.hasAttribute('data-op-snapshot-infographic'), true);
  assert.equal(handout.classList.contains('op-infographic-stage'), false);
  assert.deepEqual(handout.children.map(el => el.id), ['study', 'methods', 'protocol', 'results']);
  assert.equal(handout.querySelector('[data-op-canvas-inactive], [data-op-canvas-inert], [inert], [data-op-tile], ' +
    '[data-op-tile-glow], [data-op-portal-ready]'), null);
  assert.equal(snapshot.body.querySelector('.op-portal-enter, .op-infographic-trail, .op-presentation-chrome, #op-infographic-tour'), null);
  assert.equal(handout.querySelector('#methods-tile.op-content-card h2').textContent, 'Methods');
  assert.equal(handout.querySelector('#peak').textContent, '4min');
  assert.equal(snapshot.body.querySelector('#results-menu').textContent, 'Run list');
  assert.ok(p.stage.querySelector('[data-op-canvas-inactive]'), 'capture leaves the live stage untouched');

  const css = fs.readFileSync(new URL('../../offprint/css/infographic.css', 'file://' + __filename), 'utf8');
  const print = css.slice(css.lastIndexOf('@media print'));
  assert.match(print, /\.op-infographic-stage > \[data-op-canvas\] ~ \[data-op-canvas\] \{\n    margin-block-start/);
  assert.doesNotMatch(print, /display: none|visibility|opacity/);
  assert.match(css.slice(0, css.indexOf('@media screen')), /\.op-portal-enter,\n\.op-infographic-trail \{ display: none; \}/);
});

test('Interactive exports route canvases and tour steps through the shell and replay them', () => {
  const routes = [];
  const presentationRoute = (position, ...route) => routes.push([{ ...position }, ...route]);
  const p = nested(tourSource, { presentationRoute });
  const keys = id => [...p.OP.shortcuts.keys(id)];
  assert.equal(p.button('Fullscreen'), undefined, 'the export shell owns fullscreen');
  assert.ok(p.deck.tools.hasAttribute('data-export-mounted'));
  assert.deepEqual(plain(p.deck.navigationKeys()), [keys('infographic.previous'), keys('infographic.next'),
    [...keys('infographic.cursor'), ...keys('infographic.laser')]]);
  assert.equal(p.deck.show('', null, false), true);
  assert.deepEqual(routes.at(-1), [{ slide: 'study', step: 0 }, '', '', true, true]);
  assert.equal(p.deck.go('#results'), false);
  const cue = p.document.querySelector('.op-portal-enter[href="#protocol"]');
  assert.equal(p.click(cue).defaultPrevented, false, 'links go to the shell');

  const portal = p.document.querySelector('[data-op-cell="results"]');
  const click = Object.assign(new Event('click', { cancelable: true }), { button: 0 });
  portal.dispatchEvent(click);
  assert.equal(click.defaultPrevented, true);
  assert.deepEqual(routes.at(-1), [{ slide: 'results', step: 0 }, 'results', '', false, true]);
  assert.equal(p.deck.show('protocol-steps', null, true), true);
  assert.equal(p.deck.current.id, 'protocol');
  assert.equal(p.document.activeElement.id, 'protocol-steps');
  assert.deepEqual(crumbs(p), ['Response peaks after four minutes', 'How we measured', 'Protocol']);
  assert.deepEqual(routes.at(-1), [{ slide: 'protocol', step: 0 }, 'protocol-steps', 'protocol-steps', true, true]);

  assert.equal(p.deck.stepFromShell(1), false, 'arrows pass through without a tour');
  p.button('Tour').click();
  assert.deepEqual(routes.at(-1), [{ slide: 'study', step: 1 }, 'study', 'protocol-steps', false, true]);
  assert.equal(p.deck.stepFromShell(1), true);
  assert.deepEqual(routes.at(-1), [{ slide: 'study', step: 2 }, 'study', 'study', true, true]);
  assert.equal(p.deck.stepFromShell(1), true);
  assert.deepEqual(routes.at(-1), [{ slide: 'methods', step: 3 }, 'methods', 'study', false, true]);
  assert.equal(p.deck.stepFromShell(0), false);
  const saved = p.OP._readerState.capture();
  assert.equal(p.deck.leaveStage(), true);
  assert.deepEqual([p.deck.current.id, p.deck.tour.step], ['methods', 0]);
  assert.deepEqual(routes.at(-1), [{ slide: 'methods', step: 0 }, 'methods', 'methods', true, true]);
  assert.equal(p.deck.leaveStage(), true);
  assert.deepEqual(routes.at(-1), [{ slide: 'study', step: 0 }, 'study', 'methods', false, true]);
  assert.equal(p.deck.leaveStage(), false);
  assert.deepEqual(p.history, [], 'the frame never writes its own history');

  const copy = nested(tourSource, { presentationRoute });
  assert.equal(copy.OP._readerState.replay(saved).issues.length, 0);
  assert.equal(copy.deck.show('', null, false), true);
  assert.deepEqual([copy.deck.current.id, copy.deck.tour.step, glowing(copy)], ['methods', 3, ['setup']]);
  assert.deepEqual(routes.at(-1), [{ slide: 'methods', step: 3 }, '', '', true, true]);
  copy.deck.show('', null, false);
  assert.deepEqual([copy.deck.current.id, copy.deck.tour.step], ['study', 0], 'a later page link returns to the root');
  copy.deck.show('methods', { slide: 'methods', step: 4 }, false);
  assert.deepEqual([copy.deck.current.id, copy.deck.tour.step, glowing(copy)], ['methods', 4, ['protocol']]);
  copy.deck.show('', { slide: 'protocol', step: 5 }, false);
  assert.deepEqual([copy.deck.current.id, copy.deck.tour.step], ['protocol', 5]);
  copy.deck.show('study', { slide: 'methods', step: 4 }, false);
  assert.deepEqual([copy.deck.current.id, copy.deck.tour.step], ['study', 0], 'a step saved for another canvas is not resumed');
});

test('Interactive packaging outlines infographic canvases depth-first and rejects broken markup', () => {
  const runtime = loadExport();
  const sections = (mode, html) => {
    const doc = parseHTML(html);
    return plain(runtime._exportPackage.stageSections(mode, doc, doc.querySelector('.op-page')));
  };
  assert.deepEqual(sections('infographic', nestedSource), [['study', 'Response peaks after four minutes', 1],
    ['methods', 'How we measured', 2], ['protocol', 'Protocol', 3], ['results', 'Detailed results', 2]]);
  assert.throws(() => sections('infographic', nestedSource.replace('<section data-op-canvas id="study"', '<section id="study"')),
    /inside the root canvas/);
  const deck = fs.readFileSync(new URL('deck.html', deckFixture), 'utf8');
  assert.deepEqual(sections('presentation', deck).map(([id, , level]) => [id, level]), [['summary', 1], ['measurements', 1]]);
});


test('the docs infographic demos mount their canvases, grids, charts, and tours without diagnostics', () => {
  const docsPage = path => new URL('../../docs/pages/' + path, 'file://' + __filename);
  const mount = path => nested(fs.readFileSync(docsPage(path), 'utf8'), { url: docsPage(path).href, modules: ['grid', 'chart'] });
  const pages = {
    'hierarchy/research-poster.html': [['poster', 'methods', 'analysis', 'results'], 12, 3, 3],
    'hierarchy/offprint-pitch.html': [['pitch', 'write', 'explain', 'share'], 8, 2, 3]
  };
  for (const [path, [canvases, steps, charts, portalCards]] of Object.entries(pages)) {
    const p = mount(path);
    assert.deepEqual(p.diagnostics.map(item => item.code + ': ' + item.message), [], path);
    assert.deepEqual(ids(p), canvases, path);
    assert.equal(p.deck.tour.length, steps, path);
    assert.equal(p.document.querySelectorAll('.op-content-card[data-op-portal-ready][data-op-grid-cell] > .op-portal-enter').length,
      portalCards, path);
    const hosts = p.document.querySelectorAll('[data-op-chart]');
    assert.equal(hosts.length, charts, path);
    hosts.forEach(host => assert.ok(p.OP._chart.get(host), path + ' ' + host.id));
    assert.ok(p.document.querySelectorAll('.op-stat').length > 0, path);
    for (let step = 1; step <= steps; step++) assert.ok(p.deck.tour.go(step), path + ' step ' + step);
    assert.equal(p.deck.current, p.deck.canvas, path + ' ends its tour on the root canvas');
  }
});
