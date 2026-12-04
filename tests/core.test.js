const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../offprint/js/core.js'), 'utf8');

function load() {
  const warnings = [];
  const window = {};
  vm.runInNewContext(source, {
    window,
    URL,
    console: { warn: (message) => warnings.push(message) }
  });
  return { OffPrint: window.OffPrint, warnings };
}

const plain = (value) => JSON.parse(JSON.stringify(value));

test('missing manifest normalizes to site defaults', () => {
  const { OffPrint, warnings } = load();
  const site = OffPrint._normalizeSite(undefined, 'file:///notes/index.html');
  assert.deepEqual(plain(site), {
    provided: false,
    base: 'file:///notes/index.html',
    root: 'file:///notes/',
    title: '',
    pages: [],
    order: [],
    glossaryPage: null,
    sectionColors: { default: 'blue', roles: {} },
    roles: {},
    roleTips: {},
    tags: { glossary: {}, classes: {}, labels: {} },
    glossary: {},
    terms: {},
    macros: {},
    bibliography: {},
    refs: {},
    search: null
  });
  assert.equal(warnings.length, 0);
});

test('page paths resolve against the manifest and keep reading order', () => {
  const { OffPrint, warnings } = load();
  const site = OffPrint._normalizeSite({
    title: 'Notes',
    pages: [
      'index.html',
      { title: 'Basics', path: 'basics/index.html', collapsed: true, pages: [
        { title: 'Vectors', path: 'basics/vectors.html' }
      ] },
      { title: 'More', pages: [{ title: 'Other', path: '../other/page.html' }] },
      { title: 'External', path: 'https://example.com/a.html' },
      { title: 'Broken' }
    ]
  }, 'file:///repo/docs/site.js');

  assert.equal(site.provided, true);
  assert.equal(site.root, 'file:///repo/docs/');
  assert.equal(site.pages.length, 4);
  assert.equal(site.pages[0].title, 'index.html');
  assert.equal(site.pages[1].collapsed, true);
  assert.equal(site.pages[2].href, null);
  assert.deepEqual(plain(site.order.map((page) => page.href)), [
    'file:///repo/docs/index.html',
    'file:///repo/docs/basics/index.html',
    'file:///repo/docs/basics/vectors.html',
    'file:///repo/other/page.html',
    'https://example.com/a.html'
  ]);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /pages\[4\]/);
});

test('the declared site root resolves pages, glossary, and the index while retaining the manifest URL', () => {
  const { OffPrint, warnings } = load();
  const manifest = 'file:///repo/Field%20notes/settings/assets/site.js';
  const site = OffPrint._normalizeSite({
    root: '../..', pages: ['index.html'], glossaryPage: 'pages/glossary.html',
    assets: { search: { output: 'assets/generated/search.js' } }
  }, manifest);
  assert.equal(site.base, manifest);
  assert.equal(site.root, 'file:///repo/Field%20notes/');
  assert.deepEqual(Array.from(site.order, page => page.href), [
    'file:///repo/Field%20notes/index.html', 'file:///repo/Field%20notes/pages/glossary.html'
  ]);
  assert.equal(site.search, 'file:///repo/Field%20notes/assets/generated/search.js');
  assert.deepEqual(warnings, []);
});

test('invalid or unrelated roots warn and fall back to the manifest folder', () => {
  for (const [root, problem] of [
    [null, /relative directory path/], ['', /relative directory path/], ['/repo', /relative directory path/],
    ['https://example.com/', /relative directory path/], ['..?x', /relative directory path/],
    ['%2f', /relative directory path/], ['%xx', /relative directory path/],
    ['../assets-other', /must contain the manifest/], ['child', /must contain the manifest/]
  ]) {
    const { OffPrint, warnings } = load();
    const site = OffPrint._normalizeSite({ root, pages: ['index.html'] }, 'file:///repo/assets/site.js');
    assert.equal(site.root, 'file:///repo/assets/');
    assert.equal(site.order[0].href, 'file:///repo/assets/index.html');
    assert.equal(warnings.length, 1);
    assert.match(warnings[0], problem);
  }
});

test('roles are lowercased and invalid entries warn once', () => {
  const { OffPrint, warnings } = load();
  const raw = { options: { roles: { colors: { Theorem: 'Purple', bad: 'teal', 'no spaces': 'red' } } } };
  const site = OffPrint._normalizeSite(raw, 'file:///x/site.js');
  OffPrint._normalizeSite(raw, 'file:///x/site.js');
  assert.deepEqual(plain(site.roles), { theorem: 'purple' });
  assert.equal(warnings.length, 3);
});

test('unknown role lookups warn once and return null', () => {
  const { OffPrint, warnings } = load();
  const site = OffPrint._normalizeSite({ options: { roles: { colors: { proof: 'gray' } } } }, 'file:///x/site.js');
  assert.equal(OffPrint._roleColor('Proof', site), 'gray');
  assert.equal(OffPrint._roleColor('lemma', site), null);
  assert.equal(OffPrint._roleColor('lemma', site), null);
  assert.equal(warnings.length, 1);
});

test('non-object manifest fields are ignored with a warning', () => {
  const { OffPrint, warnings } = load();
  const site = OffPrint._normalizeSite({ pages: 'index.html', options: { tooltips: { terms: [] }, math: { macros: null } } }, 'file:///x/site.js');
  assert.deepEqual(plain(site.pages), []);
  assert.deepEqual(plain(site.glossary), {});
  assert.deepEqual(plain(site.macros), {});
  assert.equal(warnings.length, 2);
});

test('copyText uses the clipboard and falls back to execCommand when it is refused', async () => {
  const copied = [];
  let allowFallback = true;
  const area = { style: {}, setAttribute() {}, select() { copied.push('fallback:' + this.value); }, remove() {} };
  const document = {
    readyState: 'loading',
    addEventListener() {},
    createElement: () => area,
    body: { appendChild() {} },
    execCommand: () => allowFallback
  };
  const clipboard = { writeText: (text) => (text === 'refused' ? Promise.reject(new Error('no')) : (copied.push(text), Promise.resolve())) };
  const window = { navigator: { clipboard }, isSecureContext: true };
  vm.runInNewContext(source, { window, document, URL, console: { warn() {} } });
  const { OffPrint } = window;
  await OffPrint.util.copyText('plain');
  await OffPrint.util.copyText('refused');
  allowFallback = false;
  await assert.rejects(OffPrint.util.copyText('refused'));
  assert.deepEqual(copied, ['plain', 'fallback:refused', 'fallback:refused']);
});

test('bibliography, refs, and the search index path are read from the manifest', () => {
  const { OffPrint } = load();
  const site = OffPrint._normalizeSite({
    options: { citations: { entries: { a: 'Entry' } }, references: { equations: 'all' } },
    assets: { search: { output: 'search-index.js' } }
  }, 'file:///repo/docs/site.js');
  assert.deepEqual(plain(site.bibliography), { a: 'Entry' });
  assert.deepEqual(plain(site.refs), { equations: 'all' });
  assert.equal(site.search, 'file:///repo/docs/search-index.js');
});

test('legacy top-level manifest keys do not supply feature options', () => {
  const { OffPrint, warnings } = load();
  const site = OffPrint._normalizeSite({
    roles: { example: 'blue' },
    glossary: { example: 'Definition' },
    terms: { hold: 1, autoLink: true },
    macros: { R: 'legacy macro' },
    bibliography: { a: 'Entry' },
    refs: { equations: 'all' },
    search: 'legacy.js'
  }, 'file:///repo/docs/site.js');
  for (const key of ['roles', 'glossary', 'terms', 'macros', 'bibliography', 'refs']) {
    assert.deepEqual(plain(site[key]), {}, key);
  }
  assert.equal(site.search, null);
  assert.deepEqual(warnings, []);
});

test('core does not register a standalone page startup handler', () => {
  const listeners = [];
  const document = { readyState: 'loading', addEventListener: (...args) => listeners.push(args) };
  const window = {};
  vm.runInNewContext(source, { window, document, URL });
  assert.deepEqual(listeners, []);
  assert.equal(window.OffPrint._site, null);
});

test('max-width attributes accept positive lengths and percentages only', () => {
  const { OffPrint } = load();
  const parse = OffPrint._maxWidth;
  assert.equal(parse(' 720PX '), '720px');
  assert.equal(parse('80%'), '80%');
  assert.equal(parse('.5em'), '0.5em');
  assert.equal(parse('42rem'), '42rem');
  for (const bad of [null, '', '0px', '720', '-10px', 'calc(100% - 2em)', '10 px', 'wide']) assert.equal(parse(bad), null);
});

test('tag classes own one shape each, the circle stays with glossary tags, and a label has one class', () => {
  const { OffPrint, warnings } = load();
  const tags = OffPrint._normalizeTags({
    glossary: { Basics: 'Everyday words.', ' Web ': { tip: 'Web words.', color: 'blue' }, Empty: '', Odd: { tip: 'x', role: 'nope' } },
    classes: {
      availability: { shape: 'Triangle', label: 'Availability', tags: ['On by default', 'on-request', 'basics'] },
      clash: { shape: 'triangle' },
      round: { shape: 'circle' },
      glossary: { shape: 'star' },
      odd: { shape: 'hexagon' },
      swatch: { shape: 'square' }
    }
  }, {});
  assert.deepEqual(plain(tags), {
    glossary: {
      basics: { label: 'Basics', tip: 'Everyday words.', color: null, role: null },
      web: { label: 'Web', tip: 'Web words.', color: 'blue', role: null },
      odd: { label: 'Odd', tip: 'x', color: null, role: null }
    },
    classes: {
      availability: { shape: 'triangle', label: 'Availability', tags: ['on by default', 'on request'] },
      swatch: { shape: 'square', label: 'swatch', tags: [] }
    },
    labels: { basics: 'glossary', web: 'glossary', odd: 'glossary', 'on by default': 'availability', 'on request': 'availability' }
  });
  const text = warnings.join('\n');
  for (const re of [/"Empty" needs a nonempty tip/, /unknown role "nope"/, /"basics" is listed in both "glossary" and "availability"/,
    /"clash": class "availability" already uses the triangle/, /"round": the circle is reserved/, /"glossary" is reserved/,
    /"odd": its shape must be one of triangle, star, square, heart, spades, diamond, clubs/]) assert.match(text, re);
  assert.deepEqual(plain(OffPrint._tagKeys(' Basics, web ,, BASICS ')), ['basics', 'web']);
  assert.deepEqual(plain(OffPrint._tagKeys(['Web', 3])), ['web']);
});

test('hints share one tooltip card, replace native titles, and fall back to title without tooltips', () => {
  const { OffPrint } = load();
  const el = () => {
    const attrs = {};
    return { attrs, set title(v) { attrs.title = v; }, removeAttribute(name) { delete attrs[name]; } };
  };
  const fallback = el();
  OffPrint.util.hint(fallback, 'Copy link');
  assert.equal(fallback.attrs.title, 'Copy link');
  OffPrint.util.hint(fallback, '');
  assert.equal('title' in fallback.attrs, false);

  const attached = [];
  const card = { body: { textContent: '' } };
  OffPrint._tooltips = { card: () => card, attach: (target, title, text, options) => attached.push({ target, options }) };
  const a = el();
  const b = el();
  a.attrs.title = 'old';
  OffPrint.util.hint(a, 'Undo');
  OffPrint.util.hint(a, 'Undo (Z)');
  OffPrint.util.hint(b, 'Clear');
  assert.equal('title' in a.attrs, false);
  assert.equal(attached.length, 2, 'each element attaches once');
  assert.ok(attached.every(({ options }) => options.card === card && options.describe === false));
  assert.equal(attached[0].options.enabled(), true);
  assert.equal(card.body.textContent, 'Undo (Z)');
  OffPrint.util.hint(a, 'Undone');
  assert.equal(card.body.textContent, 'Undone', 'the showing hint updates live');
  OffPrint.util.hint(b, '');
  assert.equal(attached[1].options.enabled(), false, 'an empty hint does not show');
});

test('the token list matches every --op-* name in the library stylesheets', () => {
  const { OffPrint } = load();
  const css = path.join(__dirname, '../offprint/css');
  const names = new Set(fs.readdirSync(css).filter(file => file.endsWith('.css'))
    .flatMap(file => fs.readFileSync(path.join(css, file), 'utf8').match(/--op-[a-z0-9-]*[a-z0-9]/g) || []));
  assert.deepEqual([...OffPrint._tokens].sort(), [...names].sort());
});

test('authored style attributes may only set known tokens, and block themes must be light or dark', () => {
  const { parseHTML } = require('../offprint/tools/refresh-assets');
  const doc = parseHTML(`<!doctype html><html data-op-theme="system" style="--op-section-line-width: 3px"><body>
    <div id="ok" style="--op-h2: light-dark(var(--op-blue), var(--op-purple)); --op-accent-bg: url(data:a;b)"></div>
    <p id="mixed" style="color: var(--op-h2); FONT-SIZE: 1.5em; content: 'a;b'; /* x: 1 */"></p>
    <span id="unknown" style="--op-hue: red; --brand: blue"></span>
    <section id="bad" data-op-theme="sepia"></section><section data-op-theme="dark"></section>
  </body></html>`);
  const reports = [];
  const window = { OffPrint: { _boot: { report: (code, feature, target, message, correction, input) =>
    reports.push([code, target.getAttribute('id'), input]) } } };
  vm.runInNewContext(source, { window, URL, console });
  assert.deepEqual(plain(window.OffPrint._styleDeclarations('a: 1; --op-x: f(1;2) ; ;b:"c;d"')), ['a', '--op-x', 'b']);
  window.OffPrint._checkStyles(doc);
  assert.deepEqual(reports, [
    ['theme-value', 'bad', 'sepia'],
    ['inline-style', 'mixed', 'color'], ['inline-style', 'mixed', 'font-size'], ['inline-style', 'mixed', 'content'],
    ['unknown-token', 'unknown', '--op-hue'], ['inline-style', 'unknown', '--brand']
  ]);
});
