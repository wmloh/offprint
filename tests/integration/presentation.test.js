const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { parseHTML, inspect } = require('../../offprint/tools/refresh-assets');
const { library, page } = require('../support/offline-page');

const fixture = new URL('../fixtures/presentation-pages/', 'file://' + __filename);
const deckSource = fs.readFileSync(new URL('deck.html', fixture), 'utf8');

function presentation(source = deckSource, hash = '') {
  const document = parseHTML(source);
  const location = new URL('deck.html' + hash, fixture);
  const windowEvents = new EventTarget();
  const diagnostics = [];
  const frames = [];
  const history = [];
  const stage = document.querySelector('main');
  const observed = [];
  const html = document.documentElement;
  function events(element) {
    const target = new EventTarget();
    element.addEventListener = target.addEventListener.bind(target);
    element.dispatchEvent = target.dispatchEvent.bind(target);
    return element;
  }
  events(document);
  const create = document.createElement.bind(document);
  document.createElement = tag => events(create(tag));
  for (const el of document.querySelectorAll('main, main *')) {
    events(el);
    Object.defineProperties(el, {
      tabIndex: { get: () => Number(el.getAttribute('tabindex') ?? -1), set: value => el.setAttribute('tabindex', value) },
      inert: { get: () => el.hasAttribute('inert'), set: on => on ? el.setAttribute('inert', '') : el.removeAttribute('inert') }
    });
    el.toggleAttribute = (name, on) => on ? el.setAttribute(name, '') : el.removeAttribute(name);
    el.focus = () => { document.activeElement = el; };
    el.scrollIntoView = () => { el.scrolled = true; };
  }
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
  document.exitFullscreen = () => {
    fullscreen.push('exit');
    document.fullscreenElement = null;
    document.dispatchEvent(new Event('fullscreenchange'));
  };
  const context = vm.createContext({ document, location, URL, console,
    addEventListener: windowEvents.addEventListener.bind(windowEvents),
    requestAnimationFrame: callback => frames.push(callback),
    ResizeObserver: class { observe(el) { observed.push(el); } },
    history: { pushState(_, __, href) { history.push(href); location.href = href; } }
  });
  context.window = context;
  const load = file => vm.runInContext(fs.readFileSync(new URL('js/' + file + '.js', library), 'utf8'), context);
  load('core');
  const OP = context.OffPrint;
  OP._boot = {
    enabled: id => id === 'search',
    report: (code, feature, target, message) => diagnostics.push({ code, target, message }),
    mountExport: chrome => { chrome.setAttribute('data-export-mounted', ''); }
  };
  OP._search = { open: el => { el.searchOpened = true; } };
  load('presentation');
  const deck = OP._presentation;
  deck.prepare();
  deck.mount();
  return { deck, document, html, stage, style, diagnostics, history, observed, fullscreen,
    changeHash(hash, event = 'hashchange') {
      location.hash = hash;
      windowEvents.dispatchEvent(new Event(event));
    },
    resize(width, height) {
      html.clientWidth = width;
      html.clientHeight = height;
      windowEvents.dispatchEvent(new Event('resize'));
    },
    flush() { frames.splice(0).forEach(callback => callback()); },
    click(link, props = {}) {
      const event = Object.assign(new Event('click', { cancelable: true }), { button: 0 }, props);
      Object.defineProperty(event, 'target', { value: link });
      link.href = new URL(link.getAttribute('href'), location).href;
      document.dispatchEvent(event);
      return event;
    }
  };
}

test('deck startup and same-page links route stable slide and descendant fragments through history', () => {
  const p = presentation(deckSource, '#sample%25notes');
  const [summary, measurements] = p.deck.slides;
  const notes = p.document.getElementById('sample%notes');
  assert.equal(summary.inert, true);
  assert.equal(measurements.inert, false);
  assert.equal(notes.closest('details').open, true);
  assert.equal(notes.scrolled, true);
  assert.equal(notes.closest('[data-op-slide-detail]').tabIndex, 0);
  assert.equal(p.deck.chrome.hasAttribute('data-export-mounted'), true);
  const search = p.deck.chrome.querySelector('button');
  assert.equal(search.textContent, 'Search');
  search.dispatchEvent(new Event('click'));
  assert.equal(search.searchOpened, true);

  assert.equal(p.click(measurements.querySelector('a[href="#summary"]')).defaultPrevented, true);
  assert.equal(p.document.activeElement, summary);
  assert.equal(measurements.inert, true);
  assert.equal(measurements.parentElement, p.stage);
  assert.equal(new URL(p.history[0]).hash, '#summary');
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

test('the stage centers with a 1× cap, refits on fullscreen changes, and diagnoses oversized slides', () => {
  const p = presentation();
  const [summary, measurements] = p.deck.slides;
  const geometry = () => Array.from(p.style.values());
  assert.deepEqual(geometry(), [0.625, '0px', '112.5px']);
  p.resize(2560, 1440);
  assert.deepEqual(geometry(), [1, '320px', '180px']);
  p.resize(1600, 600);
  assert.equal(p.style.get('--op-slide-scale'), 600 / 1080);
  assert.ok(Math.abs(parseFloat(p.style.get('--op-slide-left')) - 266.667) < 0.001);
  assert.equal(p.style.get('--op-slide-top'), '0px');

  const control = [...p.deck.chrome.querySelectorAll('button')].find(el => el.textContent === 'Fullscreen');
  p.html.clientWidth = 1280;
  p.html.clientHeight = 720;
  control.dispatchEvent(new Event('click'));
  assert.equal(p.document.fullscreenElement, p.html);
  assert.equal(control.textContent, 'Exit fullscreen');
  assert.deepEqual(geometry(), [2 / 3, '0px', '0px']);
  control.dispatchEvent(new Event('click'));
  assert.deepEqual(p.fullscreen, ['enter', 'exit']);
  assert.equal(control.textContent, 'Fullscreen');

  Object.assign(summary, { clientWidth: 1920, scrollWidth: 1950, clientHeight: 1080, scrollHeight: 1080 });
  Object.assign(measurements, { clientWidth: 1920, scrollWidth: 1920, clientHeight: 1080, scrollHeight: 1080 });
  measurements.querySelector('[data-op-slide-detail]').scrollHeight = 990;
  p.flush();
  assert.ok(p.observed.includes(measurements));
  assert.deepEqual(p.diagnostics.map(({ code, target }) => [code, target.id]), [['slide-overflow', 'summary']]);
});

test('invalid deck sections retain their authored reading order', () => {
  for (const source of [
    deckSource.replace('id="summary"', ''),
    deckSource.replace('id="summary"', 'id="two words"'),
    deckSource.replace('id="summary"', 'id="measurements"'),
    deckSource.replace('</section>\n    <section', '<div data-op-slide id="nested"></div></section>\n    <section'),
    deckSource.replace('<main class="op-page">', '<main class="op-page"><p>Outside a slide</p>')
  ]) {
    const p = presentation(source);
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
  await Promise.all([reading.start(), deck.start(), missing.start(), unknown.start()]);
  assert.equal(reading.loads.includes('offprint/js/presentation.js'), false);
  assert.equal(deck.loads.includes('offprint/js/presentation.js'), true);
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
