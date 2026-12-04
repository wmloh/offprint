const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const { load } = require('../support/export-runtime');

test('Reader routes selected pages and encoded fragments through history and focuses followed links', () => {
  const { run } = load()._exportReader;
  const location = new URL('file:///moved/Reader.html#page-2/caf%C3%A9%2Fmore');
  const opened = [];
  const actions = [];
  const targets = new Map();
  const window = new EventTarget();
  const document = new EventTarget();
  const host = { dataset: { initial: 'page-1' }, replaceChildren: frame => opened.push(frame) };
  const bundle = {
    textContent: JSON.stringify({ assets: [], pages: [
      { id: 'page-1', title: 'First', markup: ['first'] },
      { id: 'page-2', title: 'Second', markup: ['second'] }
    ] }), remove() {}
  };
  document.querySelector = selector => ({ '#export-bundle': bundle, '#export-page': host })[selector];
  document.createElement = tag => {
    assert.equal(tag, 'iframe');
    const frame = new EventTarget();
    const content = new EventTarget();
    content.URL = 'about:srcdoc';
    content.querySelector = () => null;
    content.getElementById = id => targets.get(id);
    content.getElementsByName = () => [];
    content.body = { focus: () => actions.push('body focus') };
    frame.contentDocument = content;
    frame.contentWindow = { scrollTo: () => actions.push('top') };
    frame.setAttribute = (name, value) => {
      assert.equal(name, 'sandbox');
      assert.doesNotMatch(value, /allow-scripts/);
    };
    return frame;
  };
  const attrs = new Map();
  targets.set('café/more', {
    tabIndex: -1, hasAttribute: name => attrs.has(name),
    scrollIntoView: () => actions.push('scroll to café'),
    focus: () => actions.push('heading focus')
  });
  function controls() {
    return { mount() {}, follow() {}, scrolled() {}, page() {} };
  }
  const assemble = markup => markup[0];
  const figureSteps = () => target => assert.equal(target, targets.get('café/more'));
  vm.runInNewContext(`(${run})(assemble, figureSteps, null, controls)`,
    { document, window, location, assemble, figureSteps, controls });
  assert.equal(opened[0].srcdoc, 'second');
  opened[0].dispatchEvent(new Event('load'));
  assert.deepEqual(actions, ['scroll to café']);

  const click = new Event('click', { cancelable: true });
  Object.defineProperty(click, 'target', { value: { closest: () => ({ getAttribute: () => '#page-1' }) } });
  opened[0].contentDocument.dispatchEvent(click);
  assert.equal(click.defaultPrevented, true);
  assert.equal(location.hash, '#page-1');
  window.dispatchEvent(new Event('hashchange'));
  opened[1].dispatchEvent(new Event('load'));
  assert.deepEqual(actions.slice(-2), ['top', 'body focus']);

  // Deliver the hash changes emitted by Back and Forward without a browser history stack.
  location.hash = '#page-2/caf%C3%A9%2Fmore';
  window.dispatchEvent(new Event('hashchange'));
  opened[2].dispatchEvent(new Event('load'));
  assert.equal(actions.at(-1), 'scroll to café');
  const same = new Event('click', { cancelable: true });
  Object.defineProperty(same, 'target', { value: { closest: () => ({ getAttribute: () => location.hash }) } });
  document.dispatchEvent(same);
  assert.equal(actions.at(-1), 'heading focus');
  assert.equal(opened.length, 3);
  location.hash = '#page-1';
  window.dispatchEvent(new Event('hashchange'));
  opened[3].dispatchEvent(new Event('load'));
  assert.equal(actions.at(-1), 'top');
});

test('Interactive routing cancels stale startup, disposes frames, and restores session state on return', async () => {
  const { run } = load()._exportReader;
  const location = new URL('file:///moved/Interactive.html#page-1');
  const window = new EventTarget();
  const document = new EventTarget();
  const status = {};
  let current;
  const host = { dataset: { initial: 'page-1' }, replaceChildren(message, frame) {
    assert.equal(message, status);
    if (current) current.detached = true;
    current = frame;
  } };
  const pages = ['page-1', 'page-2'].map(id => ({
    id, title: id, url: 'file:///source/' + id + '.html', markup: ['fallback for ' + id],
    interactive: { url: 'file:///source/' + id + '.html', base: 'file:///source/', markup: ["'nonce-op-export-nonce'"],
      state: { choice: 'exported ' + id } }
  }));
  const bundle = { textContent: JSON.stringify({ version: 1, mode: 'interactive', assets: [], pages, shared: ['code'] }),
    remove() {} };
  document.querySelector = selector => ({ '#export-bundle': bundle, '#export-page': host, '#export-status': status })[selector];
  document.createElement = () => {
    const frame = new EventTarget();
    frame.contentDocument = Object.assign(new EventTarget(), {
      URL: 'about:srcdoc', querySelector: () => null, getElementById: () => null, getElementsByName: () => [],
      body: { focus() {} }
    });
    frame.contentWindow = { scrollTo() {} };
    frame.setAttribute = (name, value) => { frame[name] = value; };
    return frame;
  };
  const startups = [];
  const mounts = [];
  function startInteractive(doc, payload, shared, nonce, saved, signal) {
    assert.equal(doc, current.contentDocument);
    assert.equal(shared[0], 'code');
    assert.ok(current.srcdoc.includes(nonce));
    const frame = current;
    const startup = { saved, signal };
    signal.addEventListener('abort', () => { startup.abortedBeforeDetach = !frame.detached; }, { once: true });
    return new Promise((resolve, reject) => startups.push(Object.assign(startup, { resolve, reject })));
  }
  function controls() {
    return { mount(doc, page) { mounts.push(page); }, follow() {}, scrolled() {}, page() {} };
  }
  vm.runInNewContext(`(${run})(assemble, figureSteps, null, controls, startInteractive, fileKey)`, {
    document, window, location, AbortController, URL, crypto: require('node:crypto').webcrypto,
    assemble: markup => markup[0], figureSteps: () => {}, controls, startInteractive, fileKey: url => url.pathname
  });
  const first = current;
  assert.match(first.sandbox, /allow-scripts/);
  assert.equal(startups.length, 0);
  first.dispatchEvent(new Event('load'));
  assert.equal(startups.length, 1);
  assert.equal(startups[0].saved.choice, 'exported page-1');

  function go(hash) {
    location.hash = hash;
    window.dispatchEvent(new Event('hashchange'));
    current.dispatchEvent(new Event('load'));
  }

  go('#page-2');
  assert.equal(startups.length, 2);
  assert.equal(first.detached, true);
  assert.equal(startups[0].signal.aborted, true);
  startups[0].resolve({ capture() { assert.fail('Cancelled page became active'); } });
  const page2State = { record: { choice: 'reader selection' }, payloads: new Map([['shared', 'dataset']]) };
  startups[1].resolve({ capture: () => page2State });
  await new Promise(setImmediate);
  assert.deepEqual(mounts, ['page-2']);
  assert.equal(current.inert, false);

  const click = new Event('click', { cancelable: true });
  const link = { ownerDocument: current.contentDocument, getAttribute(name) {
    return name === 'href' ? 'page-1.html#caf%C3%A9%2Fmore' : null;
  } };
  Object.defineProperty(click, 'target', { value: { closest: () => link } });
  current.contentDocument.dispatchEvent(click);
  assert.equal(location.hash, '#page-1/caf%C3%A9%2Fmore');
  go(location.hash);
  const failed = current;
  assert.equal(startups[1].abortedBeforeDetach, true);
  startups[2].reject(Error('Module could not load.'));
  await new Promise(setImmediate);
  assert.equal(failed.detached, true);
  assert.doesNotMatch(current.sandbox, /allow-scripts/);
  assert.equal(current.srcdoc, 'fallback for page-1');
  assert.match(status.textContent, /Showing the Reader view for page-1/);
  current.dispatchEvent(new Event('load'));
  go('#page-2');
  assert.equal(startups[3].saved, page2State);
  startups[3].resolve({});
  await new Promise(setImmediate);
  assert.deepEqual(mounts, ['page-2', 'page-1', 'page-2']);
  assert.equal(status.hidden, true);
});

test('an isolated deck routes slide history and captures its session before leaving for a reading page', () => {
  const { run, authorFrame } = load()._exportReader;
  const location = new URL('file:///moved/Interactive.html#page-2/caf%C3%A9%2Fmore');
  const window = new EventTarget();
  const document = Object.assign(new EventTarget(), { body: { append() {} } });
  document.activeElement = document.body;
  const status = {};
  let frame;
  const host = { dataset: { initial: 'page-1' }, replaceChildren: (_, current) => { frame = current; } };
  const slides = [['intro', 'Introduction', 1], ['results', 'Results', 1]];
  const downloads = [];
  const payload = {
    url: 'file:///source/deck.html', base: 'file:///source/', slides, markup: ['<body></body>'],
    modules: [], data: [], imports: [], inlineData: [], site: null, author: { before: [], after: [], files: [] }
  };
  const bundle = {
    textContent: JSON.stringify({ version: 1, mode: 'interactive', assets: [], shared: [], pages: [
      { id: 'page-1', title: 'Reading', url: 'file:///source/index.html', markup: ['reading'] },
      { id: 'page-2', title: 'Deck', url: payload.url, markup: ['<main>Linear handout</main>'],
        targets: ['intro', 'results', 'café/more'], interactive: payload }
    ] }),
    remove() {}
  };
  document.querySelector = selector => ({ '#export-bundle': bundle, '#export-page': host, '#export-status': status })[selector];
  document.createElement = () => Object.assign(new EventTarget(), {
    contentWindow: {}, contentDocument: null, setAttribute(name, value) { this[name] = value; },
    click() { downloads.push([this.download, this.href.slice(0, 5)]); }, remove() {}
  });
  const history = {
    writes: [],
    pushState(state, title, url) { this.replaceState(state, title, url); this.writes.push(location.hash); },
    replaceState(state, _, url) { this.state = state; location.href = new URL(url, location).href; }
  };
  const activeSlides = [];
  const progress = [];
  const chrome = { page() {}, follow() {}, scrolled() {}, deckPosition: (_, slide, presenting) => activeSlides.push([slide, presenting]),
    remoteProgress: data => progress.push(data.readings), remoteZoom() {},
    mountRemote(data, _, send, deck) { assert.deepEqual(JSON.stringify(deck), JSON.stringify(slides)); } };
  const readingSource = () => 'null';
  vm.runInNewContext(`(${run})(assemble, null, null, controls, null, fileKey, authorFrame, null, readingSource)`, {
    document, window, location, history, AbortController, URL, Blob, crypto: require('node:crypto').webcrypto,
    setTimeout: (fn, ms) => { const id = setTimeout(fn, ms); id.unref(); return id; }, clearTimeout,
    assemble: parts => parts[0], controls: () => chrome, fileKey: url => url.pathname, authorFrame, readingSource
  });
  function connect() {
    assert.equal(frame.sandbox, 'allow-scripts');
    assert.equal(frame.referrerPolicy, 'no-referrer');
    const session = /\)\("([\w-]+)"/.exec(frame.srcdoc)[1];
    const sent = [];
    const port = { postMessage: data => sent.push(data), close() { this.closed = true; } };
    function handshake(origin) {
      window.dispatchEvent(Object.assign(new Event('message'), {
        data: { type: 'offprint-author-connect', session }, source: frame.contentWindow, origin, ports: [port]
      }));
    }
    frame.dispatchEvent(new Event('load'));
    handshake('file://');
    assert.equal(sent.length, 0);
    handshake('null');
    assert.equal(sent[0].type, 'init');
    const send = data => port.onmessage({ data });
    send({ type: 'ready', headings: [], theme: null, navigationKeys: [[], 'PageDown', []] });
    assert.equal(frame.inert, true);
    send({ type: 'ready', headings: [], theme: null, navigationKeys: [[], ['PageDown'], []] });
    assert.equal(frame.inert, false);
    return { sent, send, port };
  }
  const first = connect();
  assert.equal(first.sent.at(-1).fragment, 'café/more');
  assert.equal(first.sent.at(-1).focus, true);
  // The shell saves figure PNGs for the frame only while its zoom view is open, with a plain .png name.
  const png = new Blob(['png'], { type: 'image/png' });
  first.send({ type: 'save', blob: png, name: 'fig-2x.png' });
  first.send({ type: 'zoom', open: true });
  first.send({ type: 'save', blob: png, name: '../fig.png' });
  first.send({ type: 'save', blob: new Blob(['<p>'], { type: 'text/html' }), name: 'fig.png' });
  first.send({ type: 'save', blob: 'png', name: 'fig.png' });
  first.send({ type: 'save', blob: png, name: 'fig-2x.png' });
  first.send({ type: 'zoom', open: false });
  first.send({ type: 'save', blob: png, name: 'fig-3x.png' });
  assert.deepEqual(downloads, [['fig-2x.png', 'blob:']]);
  const report = { type: 'progress', readings: [4, 220], height: 240, percent: 10, bottom: false, remaining: 20, end: 270 };
  first.send({ ...report, readings: [4] });
  first.send(report);
  assert.equal(JSON.stringify(progress), '[[4,220]]');
  const route = (slide, step, fragment, previous, replace, presenting) => first.send({
    type: 'deck', position: { slide, step }, fragment, previous, replace, presenting
  });
  route('unknown', 0, 'unknown', 'café/more', false, true);
  route('intro', 0, 'intro', 'café/more', false, 'true');
  route('intro', 'details', 'intro', 'café/more', false, true);
  route('intro', -1, 'intro', 'café/more', false, true);
  assert.deepEqual(history.writes, []);
  route('intro', 2, 'café/more', 'café/more', true, false);
  const pageEntry = history.state;
  route('intro', 0, 'intro', 'café/more', false, true);
  route('results', 0, 'results', 'intro', true, true);
  assert.deepEqual(activeSlides, [['intro', false], ['intro', true], ['results', true]]);
  assert.deepEqual(history.writes, ['#page-2/intro']);
  const stageEntry = history.state;
  history.replaceState(pageEntry, '', '#page-2/caf%C3%A9%2Fmore');
  window.dispatchEvent(new Event('hashchange'));
  assert.equal(first.sent.at(-1).position.presenting, false);
  history.replaceState(stageEntry, '', '#page-2/results');
  window.dispatchEvent(new Event('hashchange'));
  assert.equal(first.sent.at(-1).position.presenting, true);
  route('results', 0, 'results', 'results', true, false);
  window.dispatchEvent(new Event('popstate'));
  assert.equal(first.sent.at(-1).position.presenting, false);
  first.send({ type: 'link', href: '#page-1/omitted' });
  assert.equal(location.hash, '#page-2/results');
  first.send({ type: 'link', href: '../source/index.html' });
  assert.equal(location.hash, '#page-1');
  window.dispatchEvent(new Event('hashchange'));
  assert.equal(first.sent.at(-1).type, 'capture');
  const committed = { record: { slide: 'results' }, payloads: new Map() };
  first.send({ type: 'state', value: committed });
  assert.equal(first.port.closed, true);
  assert.equal(frame.srcdoc, 'reading');
  location.hash = '#page-2/intro';
  window.dispatchEvent(new Event('hashchange'));
  const second = connect();
  assert.equal(second.sent[0].saved, committed);
  assert.equal(second.sent.at(-1).fragment, 'intro');
  second.send({ type: 'failure', reason: 'Stage initialization failed.' });
  assert.equal(frame.srcdoc, '<main>Linear handout</main>');
  assert.equal(frame.sandbox.includes('allow-scripts'), false);
  assert.match(status.textContent, /Reader view.*Stage initialization failed/);
});
