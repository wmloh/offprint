const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { parseHTML } = require('../../offprint/tools/refresh-assets.js');

const read = (file) => fs.readFileSync(path.join(__dirname, '../../offprint/js', file), 'utf8');

function load(files) {
  const warnings = [];
  const context = vm.createContext({ URL, console: { warn: (message) => warnings.push(message) } });
  context.window = context;
  vm.runInContext(read('core.js'), context);
  files.forEach((file) => vm.runInContext(read(file), context));
  return { OffPrint: context.OffPrint, warnings };
}

const json = (value) => JSON.parse(JSON.stringify(value));

test('figures, tables, and equations are numbered separately in page order', () => {
  const { OffPrint } = load(['refs.js']);
  const items = ['figure', 'equation', 'figure', 'table', 'equation'].map((kind) => ({ kind }));
  assert.deepEqual(json(OffPrint._references.numberItems(items)).map((item) => item.label), [
    'Figure 1', 'Equation (1)', 'Figure 2', 'Table 1', 'Equation (2)'
  ]);
});

const PANELS = '<main class="op-page"><figure id="intro"><img alt=""><figcaption>Intro.</figcaption></figure>' +
  '<figure id="arch"><figure id="enc"><img alt=""><figcaption>Encoder.</figcaption></figure>' +
  '<figure data-op-no-number><img alt=""><figcaption>Skipped.</figcaption></figure>' +
  '<figure><img alt=""></figure>' +
  '<figure id="dec"><figure id="deep"><figcaption>Too deep.</figcaption></figure></figure>' +
  '<figure data-op-number><img alt=""></figure><figcaption>Architecture.</figcaption></figure>' +
  '<figure data-op-no-number><figure id="free"><figcaption>Free.</figcaption></figure></figure>' +
  '<figure id="data"><table><tr><td>1</td></tr></table><figure id="inner"><figcaption>In.</figcaption></figure></figure>' +
  '<p><a id="local" href="#enc"></a> <a id="remote" href="other.html#panel-b"></a> <a id="named" href="other.html#panel-b">see</a> ' +
  '<a id="routed" href="#page-2/panel-b" data-export-destination="">Figure 3(b)</a></p>' +
  '</main>';

test('figures nested in a numbered figure are lettered sub-figures unless opted out or too deep', () => {
  const { OffPrint } = load([]);
  const doc = parseHTML('<!doctype html><title>t</title><body>' + PANELS);
  const items = OffPrint._numbered([doc.querySelector('main')], false)
    .map(({ el, kind, n, sub, label, caption }) => [el.id || el.getAttribute('data-op-number'), kind, n, sub, label, caption]);
  assert.deepEqual(json(items), [
    ['intro', 'figure', 1, null, 'Figure 1', 'Figure 1'],
    ['arch', 'figure', 2, null, 'Figure 2', 'Figure 2'],
    ['enc', 'figure', 2, 'a', 'Figure 2(a)', '(a)'],
    ['dec', 'figure', 2, 'b', 'Figure 2(b)', '(b)'],
    ['', 'figure', 2, 'c', 'Figure 2(c)', '(c)'],
    ['data', 'table', 1, null, 'Table 1', 'Table 1']
  ]);
});

test('references fill sub-figure labels locally and from the search index across pages', async () => {
  const warnings = [];
  const context = vm.createContext({ URL, console: { warn: (message) => warnings.push(message) } });
  context.window = context;
  const doc = parseHTML('<!doctype html><title>t</title><body>' + PANELS);
  const proto = Object.getPrototypeOf(doc.body);
  proto.addEventListener = () => {};
  Object.assign(context, { document: doc, location: { href: 'file:///site/pages/a.html', hash: '' } });
  vm.runInContext(read('core.js'), context);
  vm.runInContext(read('search.js'), context);
  const OffPrint = context.OffPrint;
  let init;
  const register = OffPrint.register;
  OffPrint.register = (name, fn) => { if (name === 'refs') init = fn; else register(name, fn); };
  vm.runInContext(read('refs.js'), context);
  const site = { provided: true, base: 'file:///site/pages/', order: [{ href: 'file:///site/pages/other.html' }] };
  OffPrint._site = site;
  OffPrint._page = 'file:///site/pages/a.html';
  context.OffPrintSearch = { pages: [{ path: 'other.html', title: 'Other', sections: [{ id: '', title: 'Other' }],
    refs: [{ id: 'panel-b', label: 'Figure 3(b)', text: 'Decoder.' }] }] };
  init(site);
  await new Promise((resolve) => setTimeout(resolve));
  const caption = (id) => doc.getElementById(id).children.find((el) => el.tagName === 'FIGCAPTION').textContent;
  assert.equal(caption('enc'), '(a) Encoder.');
  assert.equal(caption('dec'), '(b)');
  assert.equal(doc.getElementById('enc').getAttribute('data-op-label'), 'Figure 2(a)');
  assert.equal(caption('arch'), 'Figure 2 Architecture.');
  assert.equal(caption('deep'), 'Too deep.');
  assert.equal(doc.getElementById('local').textContent, 'Figure 2(a)');
  assert.equal(doc.getElementById('remote').textContent, 'Figure 3(b)');
  assert.equal(doc.getElementById('named').textContent, 'see');
  // An Interactive export's route to another page is a cross-page link, not a missing same-page target.
  const routed = doc.getElementById('routed');
  assert.equal(routed.getAttribute('class'), 'op-ref op-ref-page');
  assert.equal(routed.textContent, 'Figure 3(b)');
  let hit;
  OffPrint._search.find('file:///site/pages/other.html#panel-b', (value) => { hit = value; });
  assert.deepEqual(json(hit), { page: 'Other', title: 'Figure 3(b)', text: 'Decoder.', label: 'Figure 3(b)' });
  assert.deepEqual(warnings, []);
});

test('citations number by first use, skip repeats, and report unknown keys once', () => {
  const { OffPrint } = load(['refs.js']);
  const bib = { a: 'A', b: 'B', c: 'C' };
  const lists = [' b, a ', 'zz a', 'c;b', 'zz'].map(OffPrint._citations.citeKeys);
  const result = OffPrint._references.assignNumbers(lists, bib);
  assert.deepEqual(json(result), { numbers: { b: 1, a: 2, c: 3 }, order: ['b', 'a', 'c'], missing: ['zz'] });
});

test('entries format authors, venue details, and links, and strings pass through', () => {
  const { OffPrint } = load(['refs.js']);
  const { citationText, formatEntry } = OffPrint._citations;
  const { joinAuthors } = OffPrint._references;
  assert.equal(citationText({
    author: 'A. Vaswani and N. Shazeer and N. Parmar',
    title: 'Attention is all you need',
    booktitle: 'NeurIPS',
    pages: '5998-6008',
    year: 2017
  }), 'A. Vaswani, N. Shazeer, and N. Parmar. Attention is all you need. NeurIPS, pp. 5998-6008, 2017.');
  assert.equal(citationText({ authors: ['Ada Lovelace'], title: 'Why?', year: 1843 }), 'Ada Lovelace. Why? 1843.');
  assert.equal(citationText('Preformatted entry.'), 'Preformatted entry.');
  assert.equal(formatEntry({ title: 'T', doi: '10.1/x' }).url, 'https://doi.org/10.1/x');
  assert.equal(joinAuthors(['A', 'B']), 'A and B');
  assert.equal(joinAuthors(['1', '2', '3', '4', '5', '6', '7']), '1, 2, 3, 4, 5, 6, et al.');
});

test('sidenotes go to the margin only when the column leaves room beside it', () => {
  const { OffPrint } = load(['notes.js']);
  const { fits, width, gap } = OffPrint._sidenotes;
  // A 1920px window with the sidebar shown leaves about 390px right of the column.
  assert.equal(fits(1920, 1530, width, gap, 16), true);
  assert.equal(fits(1440, 1290, width, gap, 16), false);
  assert.equal(fits(1000, 1000 - (width + gap + 16), width, gap, 16), true);
});
