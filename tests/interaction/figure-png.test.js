const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = (file) => fs.readFileSync(path.join(__dirname, '../../offprint/js', file), 'utf8');
const core = read('core.js');
const source = read('figure-png.js');
const XHTML = 'http://www.w3.org/1999/xhtml';
const SVG = 'http://www.w3.org/2000/svg';

// Just enough DOM for figure-png.js: elements with attributes, cloning, a shadow root, and offsets from data-w/data-h.
class El {
  constructor(doc, tag, ns = XHTML) {
    Object.assign(this, { ownerDocument: doc, localName: tag, namespaceURI: ns, nodeType: 1, attrs: new Map(),
      children: [], parentNode: null, text: '' });
    this.tagName = ns === XHTML ? tag.toUpperCase() : tag;
    const props = this.props = new Map();
    this.style = { setProperty: (name, value) => props.set(name, value) };
    const el = this;
    this.classList = {
      list: () => (el.getAttribute('class') || '').split(/\s+/).filter(Boolean),
      contains: (name) => el.classList.list().includes(name),
      remove: (name) => el.setAttribute('class', el.classList.list().filter((n) => n !== name).join(' '))
    };
  }
  get parentElement() { return this.parentNode instanceof El ? this.parentNode : null; }
  get isConnected() {
    let node = this;
    while (node.parentNode) node = node.parentNode;
    return node === this.ownerDocument.documentElement;
  }
  get id() { return this.getAttribute('id') || ''; }
  get offsetWidth() { return Number(this.getAttribute('data-w') || 0); }
  get offsetHeight() { return Number(this.getAttribute('data-h') || 0); }
  get textContent() { return this.text + this.children.map((c) => c.textContent).join(''); }
  set textContent(value) { this.children = []; this.text = String(value); }
  getAttribute(n) { return this.attrs.has(n) ? this.attrs.get(n) : null; }
  setAttribute(n, v) { this.attrs.set(n, String(v)); }
  hasAttribute(n) { return this.attrs.has(n); }
  removeAttribute(n) { this.attrs.delete(n); }
  toggleAttribute(n, on) { if (on) this.setAttribute(n, ''); else this.removeAttribute(n); }
  getAttributeNS(_, n) { return this.getAttribute('xlink:' + n); }
  removeAttributeNS(_, n) { this.removeAttribute('xlink:' + n); }
  appendChild(c) { c.remove(); this.children.push(c); c.parentNode = this; return c; }
  insertBefore(c, ref) {
    c.remove();
    const i = ref ? this.children.indexOf(ref) : -1;
    this.children.splice(i < 0 ? this.children.length : i, 0, c);
    c.parentNode = this;
    return c;
  }
  remove() {
    if (this.parentNode) this.parentNode.children.splice(this.parentNode.children.indexOf(this), 1);
    this.parentNode = null;
  }
  replaceWith(node) { this.parentNode.insertBefore(node, this); this.remove(); }
  get nextSibling() { return this.parentNode?.children[this.parentNode.children.indexOf(this) + 1] || null; }
  contains(el) { for (let n = el; n; n = n.parentNode) if (n === this) return true; return false; }
  descendants() { return this.children.flatMap((c) => [c, ...c.descendants()]); }
  matches(selector) { return selector.split(',').map((s) => s.trim()).includes(this.localName); }
  closest(selector) {
    for (let el = this; el; el = el.parentElement) if (el.matches(selector)) return el;
    return null;
  }
  querySelectorAll(selector) { return this.descendants().filter((el) => selector === '*' || el.matches(selector)); }
  querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
  attachShadow() { this.shadow = new El(this.ownerDocument, '#shadow'); this.shadow.parentNode = this; return this.shadow; }
  cloneNode() {
    const copy = new El(this.ownerDocument, this.localName, this.namespaceURI);
    this.attrs.forEach((v, k) => copy.attrs.set(k, v));
    copy.text = this.text;
    this.children.forEach((c) => copy.appendChild(c.cloneNode(true)));
    return copy;
  }
  getBoundingClientRect() { return { width: this.offsetWidth, height: this.offsetHeight }; }
}

function declaration(values) {
  return Object.assign(Object.keys(values), { getPropertyValue: (name) => values[name] ?? '' });
}

function serialize(el) {
  if (!(el instanceof El)) return '';
  const attrs = [...el.attrs].map(([k, v]) => ' ' + k + '="' + v.replace(/"/g, '&quot;') + '"').join('');
  return '<' + el.localName + attrs + '>' + el.text + el.children.map(serialize).join('') + '</' + el.localName + '>';
}

function setup({ block = false, sheets = [], library } = {}) {
  const doc = { URL: 'file:///site/page.html#intro', baseURI: 'file:///site/page.html', styleSheets: sheets };
  doc.documentElement = new El(doc, 'html');
  doc.body = doc.documentElement.appendChild(new El(doc, 'body'));
  doc.createElement = (tag) => {
    const el = new El(doc, tag);
    if (tag === 'canvas') {
      el.getContext = () => ({ drawImage: (...args) => env.draws.push({ canvas: el, args }) });
      el.toBlob = (done) => {
        if (block) throw Object.assign(new Error('Tainted'), { name: 'SecurityError' });
        done(new Blob(['png'], { type: 'image/png' }));
      };
    }
    return el;
  };
  doc.createElementNS = (ns, tag) => new El(doc, tag, ns);
  doc.getElementById = (id) => doc.documentElement.descendants().find((el) => el.id === id) || null;
  const env = { doc, draws: [], images: [], seen: [], reports: [] };

  // Computed styles: samples in the shadow root get defaults; page elements read their theme and classes.
  function computed(el, pseudo) {
    assert.ok(el.isConnected, 'styles are read while the clone is in the page');
    let shadow = false;
    let theme = 'light';
    for (let n = el; n; n = n.parentNode) {
      if (n.localName === '#shadow') shadow = true;
      if (n.getAttribute?.('data-op-theme') && theme === 'light') theme = n.getAttribute('data-op-theme');
    }
    const base = { display: el.namespaceURI === SVG ? 'inline' : 'block', color: 'rgb(0, 0, 0)',
      'font-family': 'serif', 'font-size': '16px', 'border-top-style': 'none', 'background-color': 'rgba(0, 0, 0, 0)',
      'transition-duration': '0s', '--op-bg': 'light-dark(#fff, #111)' };
    if (shadow) return declaration(pseudo ? { ...base, content: 'none' } : base);
    if (!pseudo) env.seen.push(el);
    const ink = theme === 'dark' ? 'rgb(240, 240, 240)' : 'rgb(20, 20, 20)';
    const cls = el.getAttribute('class') || '';
    if (pseudo) {
      return declaration(cls.includes('arrow') && pseudo === '::before' ?
        { ...base, content: '"→"', color: ink, 'font-family': 'KaTeX_AMS' } : { content: 'none' });
    }
    const values = { ...base, color: ink, 'font-family': 'Inter, sans-serif', 'transition-duration': '0.2s' };
    const bg = el.props.get('background-color');
    if (bg) values['background-color'] = bg === 'var(--op-bg)' ? (theme === 'dark' ? 'rgb(17, 17, 17)' : 'rgb(255, 255, 255)') : bg;
    if (cls.includes('math')) values['font-family'] = 'KaTeX_Main, serif';
    if (cls.includes('hidden')) values.display = 'none';
    if (cls.includes('bg')) values['background-image'] = 'url("file:///site/bg.png")';
    if (el.localName === 'path') {
      Object.assign(values, { display: 'inline', fill: ink, d: 'path("M 0 0 L 9 9")',
        'marker-end': 'url("file:///site/page.html#arrow")' });
    }
    return declaration(values);
  }

  class FakeImage {
    set src(value) { this.value = value; env.images.push(value); queueMicrotask(() => this.onload()); }
    get src() { return this.value; }
    decode() { return Promise.resolve(); }
  }
  class FakeReader {
    readAsDataURL(blob) {
      blob.text().then((text) => {
        this.result = 'data:' + blob.type + ';base64,' + Buffer.from(text).toString('base64');
        this.onload();
      });
    }
  }
  const context = vm.createContext({
    document: doc, Map, Set, URL, Blob, Promise, queueMicrotask, getComputedStyle: computed, Image: FakeImage,
    FileReader: FakeReader, XMLSerializer: class { serializeToString(el) { return serialize(el); } },
    fetch: async (url) => { throw new Error('fetch ' + url); }
  });
  context.window = context;
  doc.defaultView = context;
  vm.runInContext(core, context);
  context.OffPrint._boot = { report: (...args) => env.reports.push(args) };
  if (library) context.OffPrint._exportLibrary = library;
  vm.runInContext(source, context);
  env.OffPrint = context.OffPrint;
  return env;
}

function figure(env) {
  const { doc } = env;
  const make = (parent, tag, attrs = {}, ns = XHTML) => {
    const el = parent.appendChild(new El(doc, tag, ns));
    Object.entries(attrs).forEach(([k, v]) => k === 'text' ? (el.text = v) : el.setAttribute(k, v));
    return el;
  };
  const fig = make(doc.body, 'figure', { id: 'fig-arch', class: 'op-zoomable op-zoomed', 'data-w': 300, 'data-h': 200 });
  const svg = make(fig, 'svg', {}, SVG);
  make(svg, 'path', { d: 'M 0 0 L 9 9' }, SVG);
  const img = make(fig, 'img', { src: 'pic.png' });
  img.currentSrc = 'file:///site/pic.png';
  make(fig, 'span', { class: 'math', text: 'x' });
  make(fig, 'span', { class: 'arrow', text: 'to' });
  make(fig, 'div', { class: 'bg' });
  make(make(fig, 'div', { class: 'hidden' }), 'img', { src: 'hidden.png' });
  make(fig, 'script', { text: 'alert(1)' });
  make(fig, 'figcaption', { text: 'Figure 2(a): Encoder stack' });
  return fig;
}

const katex = {
  styles: { 'vendor/katex/katex.min.css': '.katex{font:normal 1.21em KaTeX_Main}' +
    '@font-face{font-display:block;font-family:KaTeX_Main;font-style:normal;font-weight:400;' +
    'src:url(fonts/KaTeX_Main-Regular.woff2) format("woff2")}' +
    '@font-face{font-family:KaTeX_Size1;src:url(fonts/KaTeX_Size1-Regular.woff2) format("woff2")}' },
  fonts: { 'vendor/katex/fonts/KaTeX_Main-Regular.woff2': 'TUFJTg==', 'vendor/katex/fonts/KaTeX_Size1-Regular.woff2': 'U0laRQ==' }
};

function face(family, src) {
  const values = { 'font-family': '"' + family + '"', 'font-weight': '400', src };
  return { cssText: '@font-face { font-family: "' + family + '"; }', style: declaration(values) };
}

const sheets = [
  { get cssRules() { throw new Error('SecurityError'); } },
  { href: null, cssRules: [face('Inter', 'url("data:font/woff2;base64,SU5URVI=") format("woff2"), url("inter.woff2")'),
    face('Unused', 'url("data:font/woff2;base64,VU5VU0VE")')] }
];

function svgText(env) {
  const src = env.images.at(-1);
  assert.match(src, /^data:image\/svg\+xml;charset=utf-8,/);
  return decodeURIComponent(src.slice(src.indexOf(',') + 1));
}

test('declarations keep paint properties that differ from tag defaults or the parent', () => {
  const { OffPrint } = setup();
  const own = declaration({ color: 'red', 'margin-top': '0px', 'border-top-style': 'none', cursor: 'pointer',
    'transition-duration': '1s', '--op-x': '1', fill: 'blue', d: 'path("M 0 0")' });
  const sample = declaration({ color: 'black', 'margin-top': '0px', 'border-top-style': 'none', fill: 'blue' });
  const parent = declaration({ color: 'red', 'margin-top': '0px', 'border-top-style': 'none', fill: 'green' });
  const skipD = (name) => name === 'd';
  assert.equal(OffPrint._figurePNG.declarations(own, sample, parent, skipD), 'color:red;margin-top:0px;fill:blue');
  assert.equal(OffPrint._figurePNG.declarations(own, null, null),
    'color:red;margin-top:0px;border-top-style:none;fill:blue;d:path("M 0 0")');
});

test('toPNG inlines styles, pseudo-elements, fonts, and images into a scaled, themed drawing', async () => {
  const env = setup({ sheets, library: katex });
  const fig = figure(env);
  const asked = [];
  const blob = await env.OffPrint.figure.toPNG('fig-arch', { scale: 3, theme: 'dark', images: async (url) => {
    asked.push(url);
    return new Blob(['img:' + url.split('/').pop()], { type: 'image/png' });
  } });
  assert.equal(blob.type, 'image/png');
  // The page is left as it was: the clone and the style samples are gone.
  assert.deepEqual(env.doc.body.children, [fig]);
  assert.equal(fig.getAttribute('data-op-theme'), null);
  assert.ok(env.seen.every((el) => el !== fig && !fig.contains(el)), 'styles come from the themed clone');
  assert.deepEqual(asked.sort(), ['file:///site/bg.png', 'file:///site/pic.png']);

  const svg = svgText(env);
  assert.match(svg, /^<svg xmlns="http:\/\/www.w3.org\/2000\/svg" width="900" height="600" viewBox="0 0 300 200">/);
  assert.deepEqual(env.draws.map(({ canvas, args }) => [canvas.width, canvas.height, args.slice(1)]),
    [[900, 600, [0, 0, 900, 600]]]);
  assert.match(svg, /<figure id="fig-arch" class="op-zoomed" [^>]*aria-hidden="true" inert="" data-op-no-zoom="" data-op-theme="dark" style="[^"]*color:rgb\(240, 240, 240\)/);
  assert.match(svg, /style="[^"]*background-color:rgb\(17, 17, 17\)[^"]*;position:relative;[^"]*box-shadow:none;[^"]*width:300px;height:200px/);
  assert.doesNotMatch(svg, /transition|--op-bg|script|hidden\.png|alert/);
  assert.doesNotMatch(svg, /class="hidden"/);
  // Paths keep their d attribute; references into the page become fragments.
  assert.match(svg, /<path d="M 0 0 L 9 9" style="[^"]*fill:rgb\(240, 240, 240\)[^"]*marker-end:url\(&quot;#arrow&quot;\)"/);
  assert.doesNotMatch(svg, /d:path/);
  assert.match(svg, /<img src="data:image\/png;base64,aW1nOnBpYy5wbmc=" style=/);
  assert.match(svg, /background-image:url\(&quot;data:image\/png;base64,aW1nOmJnLnBuZw==&quot;\)/);
  assert.match(svg, /<span class="arrow" style="[^"]*" data-op-png="\d+">to<\/span>/);
  assert.match(svg, /\[data-op-png="\d+"\]::before\{[^}]*color:rgb\(240, 240, 240\);font-family:KaTeX_AMS;[^}]*content:"→"\}/);
  // Fonts: readable page faces with their unreadable sources dropped, then KaTeX faces from the bundled library.
  assert.match(svg, /@font-face\{font-family:"Inter";font-weight:400;src:url\("data:font\/woff2;base64,SU5URVI="\) format\("woff2"\)\}/);
  assert.match(svg, /font-family:KaTeX_Main;[^}]*src:url\(data:font\/woff2;base64,TUFJTg==\) format\("woff2"\)/);
  assert.doesNotMatch(svg, /Unused|KaTeX_Size1|inter\.woff2/);
});

test('current theme keeps the page theme and fills a transparent figure with the page background', async () => {
  const env = setup();
  const fig = figure(env);
  fig.descendants().filter((el) => ['img', 'div'].includes(el.localName)).forEach((el) => el.remove());
  await env.OffPrint.figure.toPNG(fig);
  const svg = svgText(env);
  assert.match(svg, /width="600" height="400" viewBox="0 0 300 200"/);
  assert.doesNotMatch(svg, /data-op-theme/);
  assert.match(svg, /background-color:rgb\(255, 255, 255\)/);
});

test('unreadable local images and invalid options reject with a code', async () => {
  const env = setup();
  const fig = figure(env);
  await assert.rejects(env.OffPrint.figure.toPNG(fig), (error) => error.code === 'images' &&
    error.urls.join() === 'file:///site/pic.png,file:///site/bg.png');
  await assert.rejects(env.OffPrint.figure.toPNG(fig, { scale: 9 }), { code: 'options' });
  await assert.rejects(env.OffPrint.figure.toPNG(fig, { theme: 'sepia' }), { code: 'options' });
  await assert.rejects(env.OffPrint.figure.toPNG('missing'), { code: 'target' });
  assert.deepEqual(env.doc.body.children, [fig]);
  assert.equal(env.reports.length, 0);
});

test('a blocked canvas rejects and reports a figure-png diagnostic', async () => {
  const env = setup({ block: true });
  const fig = figure(env);
  fig.descendants().filter((el) => ['img', 'div'].includes(el.localName)).forEach((el) => el.remove());
  await assert.rejects(env.OffPrint.figure.toPNG(fig, { scale: 2 }), { code: 'blocked' });
  assert.deepEqual(env.reports.map((args) => args.slice(0, 3)), [['figure-png', 'zoom', fig]]);
});

test('PNG file names come from the figure ID, then its caption', () => {
  const env = setup();
  const fig = figure(env);
  const name = env.OffPrint._figurePNG.filename;
  assert.equal(name(fig, 3), 'fig-arch-3x.png');
  fig.removeAttribute('id');
  assert.equal(name(fig, 2), 'figure-2-a-encoder-stack-2x.png');
  fig.querySelector('figcaption').remove();
  assert.equal(name(fig, 4), 'figure-4x.png');
});
