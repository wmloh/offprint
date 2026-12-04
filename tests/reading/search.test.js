const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { parseHTML } = require('../../offprint/tools/refresh-assets.js');

const read = (file) => fs.readFileSync(path.join(__dirname, '../../offprint/js', file), 'utf8');

function load() {
  const context = vm.createContext({ URL, console: { warn: () => {} } });
  context.window = context;
  vm.runInContext(read('core.js'), context);
  vm.runInContext(read('search.js'), context);
  return Object.assign({}, context.OffPrint._search, { context });
}

const json = (value) => JSON.parse(JSON.stringify(value));

const entries = [
  { page: 'Vectors', title: 'Vectors', text: 'A vector is an arrow. The dot product appears later.' },
  { page: 'Vectors', title: 'Length and the dot product', text: 'The dot product measures alignment.' },
  { page: 'Matrices', title: 'Multiplying matrices', text: 'Each entry is a dot product of a row and a column.' },
  { page: 'Matrices', title: 'Order matters', text: 'Products do not commute.' },
  { page: 'Dot notation', title: 'Notation', text: 'Unrelated text about symbols.' }
];

test('ranking requires every word and prefers section titles, then page titles, then text', () => {
  const search = load();
  const titles = (query) => json(search.rank(entries, query).map((r) => r.entry.title));
  assert.deepEqual(titles('dot product'), ['Length and the dot product', 'Vectors', 'Multiplying matrices']);
  assert.deepEqual(titles('dot'), ['Length and the dot product', 'Notation', 'Vectors', 'Multiplying matrices']);
  assert.deepEqual(titles('matrices order'), ['Order matters']);
  assert.deepEqual(titles('   '), []);
});

test('whole-word matches outrank mid-word matches and ties keep index order', () => {
  const search = load();
  const list = [
    { page: 'P', title: 'Eigenvectors', text: '' },
    { page: 'P', title: 'Vectors', text: '' },
    { page: 'P', title: 'Vectors again', text: '' }
  ];
  assert.deepEqual(json(search.rank(list, 'vector').map((r) => r.entry.title)), ['Vectors', 'Vectors again', 'Eigenvectors']);
  assert.deepEqual(json(search.rank(list, 'vector', 1).map((r) => r.entry.title)), ['Vectors']);
});

test('highlights mark every token without overlaps, and snippets centre the first hit', () => {
  const search = load();
  assert.deepEqual(json(search.highlight('Dot product of dots', ['dot', 'do'])), [
    { text: 'Dot', hit: true }, { text: ' product of ', hit: false }, { text: 'dot', hit: true }, { text: 's', hit: false }
  ]);
  const text = 'word '.repeat(60) + 'needle ' + 'tail '.repeat(60);
  const piece = search.snippet(text, ['needle'], 80);
  assert.match(piece, /^….*needle.*…$/);
  assert.ok(piece.length <= 82);
  assert.equal(search.snippet('short text', ['x']), 'short text');
});

test('indexed pages resolve URLs and carry outlines and glossary terms when present', () => {
  const search = load();
  const context = search.context;
  context.OffPrint._site = { provided: true, base: 'file:///notes/' };
  const sections = [{ id: 'x', level: 2, title: 'X' }];
  const outline = [{ id: 'heading', level: 1, title: 'B' }, ...sections];
  const terms = [{ text: 'x', tip: 'y', tags: [], section: '' }];
  const page = { path: 'a/b.html', title: 'B', sections };
  context.OffPrintSearch = { pages: [page, { ...page, path: 'c.html', outline, terms }] };
  let result;
  search.pages((pages) => { result = pages; });
  assert.deepEqual(json(result), [
    { href: 'file:///notes/a/b.html', title: 'B', sections, outline: sections, terms: null },
    { href: 'file:///notes/c.html', title: 'B', sections, outline, terms }
  ]);
});

test('the index records numbered items with ids, sub-figure labels, and captions without their numbers', () => {
  const search = load();
  const page = (options) => parseHTML('<!doctype html><title>P</title>' +
    (options ? '<script type="application/json" data-op-page>' + JSON.stringify({ options }) + '</script>' : '') +
    '<body><main class="op-page"><h1>P</h1><figure id="arch"><figure id="enc"><img alt="">' +
    '<figcaption><span class="op-label">(a)</span> Encoder <em>stack</em>.</figcaption></figure>' +
    '<figcaption>Model.</figcaption></figure><figure><figcaption>No id.</figcaption></figure>' +
    '<div class="op-math" data-op-display>x</div><div class="op-math" data-op-display id="eq">y</div>' +
    '<section data-op-no-search><figure id="hidden"><figcaption>Hidden.</figcaption></figure></section></main>');
  assert.deepEqual(json(search.extract(page()).refs), [
    { id: 'arch', label: 'Figure 1', text: 'Model.' },
    { id: 'enc', label: 'Figure 1(a)', text: 'Encoder stack.' },
    { id: 'eq', label: 'Equation (1)', text: '' }
  ]);
  assert.equal(search.extract(page(), '', { equations: 'all' }).refs[2].label, 'Equation (2)');
  assert.equal(search.extract(page({ references: { equations: 'labeled' } }), '', { equations: 'all' }).refs[2].label,
    'Equation (1)');
});
