const test = require('node:test');
const assert = require('node:assert/strict');
const { Node, setup, GROUP, KEY } = require('../support/mounted-chart');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = (file) => fs.readFileSync(path.join(__dirname, '../../offprint/js', file), 'utf8');
const context = vm.createContext({ console });
context.window = context;
['core.js', 'detail.js', 'diagram.js', 'pipeline.js'].forEach((file) => vm.runInContext(read(file), context));
const P = context.OffPrint._pipeline;
const D = context.OffPrint._diagram;
const edges = (pairs) => pairs.map(([from, to]) => ({ from, to }));
const none = (n) => Array(n).fill(null);
const plain = (value) => JSON.parse(JSON.stringify(value));

test('ranks follow the longest path, break cycles at back edges, and honour pinned columns', () => {
  const chain = P.ranks(4, edges([[0, 1], [1, 2], [2, 0], [0, 3]]), none(4));
  assert.deepEqual(plain(chain.rank), [0, 1, 2, 1]);
  assert.deepEqual([...chain.back], [2]);

  // A late source moves next to its successor instead of waiting in the first column.
  const merge = P.ranks(4, edges([[0, 1], [1, 2], [3, 2]]), none(4));
  assert.deepEqual(plain(merge.rank), [0, 1, 2, 1]);

  const pinned = P.ranks(3, edges([[0, 1], [1, 2]]), [null, 3, null]);
  assert.deepEqual(plain(pinned.rank), [2, 3, 4]);
});

test('rows centre forks and merges on half rows and keep pinned rows clear', () => {
  const fork = edges([[0, 1], [0, 2]]);
  assert.deepEqual(plain(P.rows(3, fork, [0, 1, 1], none(3))), [1, 0, 2]);

  const merge = edges([[0, 2], [1, 2]]);
  assert.deepEqual(plain(P.rows(3, merge, [0, 0, 1], none(3))), [0, 2, 1]);

  // A chain into a fork stays straight while both ends of the fork split around it.
  const chain = edges([[0, 1], [1, 2], [1, 3]]);
  assert.deepEqual(plain(P.rows(4, chain, [0, 1, 2, 2], none(4))), [1, 1, 0, 2]);

  const pinned = P.rows(3, edges([[0, 1], [0, 2]]), [0, 1, 1], [null, 0, null]);
  assert.equal(pinned[1], 0);
  assert.ok(Math.abs(pinned[2] - pinned[1]) >= 2);
});

test('centres give neighbours their gap, share the space across half rows, and start at the edge', () => {
  const c = D.centers([0, 2, 1], [0, 0, 1], [40, 60, 30], 20);
  assert.equal(c[2] - c[0], 40 / 2 + 20 + 60 / 2);
  assert.equal(c[1], (c[0] + c[2]) / 2);
  assert.equal(c[0], 20);

  const b = D.bands([0, 1, 1, 3], [100, 80, 120, 10], 50);
  assert.deepEqual(plain(b.center), [50, 210, 320, 375]);
  assert.equal(b.total, 380);
  assert.equal(D.interpolate([0, 10, 30], 1.5), 20);
  assert.equal(D.interpolate([0, 10, 30], 3), 50);
});

test('curves run straight between aligned ports and gaps are found only where lines cross', () => {
  const straight = D.curve([[0, 0], [100, 0]], [1, 0], [1, 0]);
  assert.ok(D.sample(straight, 10).every(([, y]) => y === 0));
  assert.match(D.pathData(straight), /^M0 0C/);

  const a = D.sample(D.curve([[0, 0], [100, 100]], [1, 0], [1, 0]), 20);
  const b = D.sample(D.curve([[0, 100], [100, 0]], [1, 0], [1, 0]), 20);
  const c = D.sample(D.curve([[0, 200], [100, 200]], [1, 0], [1, 0]), 20);
  const hits = D.crossings(a, b, 5);
  assert.equal(hits.length, 1);
  assert.ok(Math.abs(hits[0][0] - 50) < 1 && Math.abs(hits[0][1] - 50) < 1);
  assert.equal(D.crossings(a, c, 5).length, 0);

  const via = D.curve([[0, 0], [50, 40], [100, 0]], [1, 0], [1, 0]);
  assert.equal(via.length, 2);
  assert.deepEqual(plain(via[0][3]), [50, 40]);
});

test('via points and empty fields are parsed strictly', () => {
  assert.deepEqual(plain(P.parseVia('2.5 1; 3 1.5')), [[1.5, 0], [2, 1]]);
  assert.deepEqual(plain(P.parseVia('')), []);
  assert.equal(P.parseVia('2'), null);
  assert.equal(P.parseVia('a b'), null);

  const field = (text, media = false) => ({ textContent: text, querySelector: () => media || null });
  assert.equal(P.isEmpty(field('  \n ')), true);
  assert.equal(P.isEmpty(field('Clean')), false);
  assert.equal(P.isEmpty(field('', {})), false);
});

test('a mounted pipeline preserves fork geometry, tracing, keyboard navigation, and keyed details', () => {
  let host, document, inline, external;
  const graph = [];
  const { OffPrint, warnings } = setup({
    modules: ['detail', 'diagram', 'pipeline'],
    groups: { flow: { initial: 'write' } },
    animation: { addEventListener() {}, getComputedStyle: () => ({ columnGap: '40px', rowGap: '20px', position: 'fixed' }) },
    enhance(_op, doc) {
      document = doc;
      document.readyState = 'complete';
      function add(parent, tag, attrs) {
        const el = parent.appendChild(new Node(tag));
        Object.entries(attrs).forEach(([key, value]) => el.setAttribute(key, value));
        return el;
      }
      host = add(document.body, 'figure', { id: 'flow', class: 'op-pipeline', [GROUP]: 'flow', 'data-op-detail-layout': 'side' });
      // A connected stage allows the production measurement and SVG drawing to run.
      const create = doc.createElement;
      doc.createElement = (tag) => Object.assign(create(tag), { isConnected: true });
      const list = add(host, 'ol', { class: 'op-pipe-blocks' });
      [
        ['write', 'links terms', 100, 40],
        ['links', 'merge', 80, 30],
        ['terms', 'merge', 120, 50],
        ['merge', 'share', 12, 12],
        ['share', '', 90, 40]
      ].forEach(([id, to, width, height]) => {
        const el = add(list, 'li', { id, class: id === 'merge' ? 'op-pipe-junction' : 'op-pipe-block', 'data-op-to': to });
        el.offsetWidth = width;
        el.offsetHeight = height;
        el.focus = () => {
          document.activeElement = el;
          el.dispatchEvent(new Event('focus'));
        };
        graph.push(el);
      });
      const route = add(graph[2], 'a', { class: 'op-pipe-link', href: '#merge', 'data-op-line': 'dashed', 'data-op-label': 'Review' });
      route.textContent = 'Review';
      inline = add(host, 'div', { class: 'op-detail-pane' });
      external = add(doc.body, 'div', { class: 'op-detail-pane', 'data-op-detail-for': 'flow' });
      [inline, external].forEach(pane => {
        ['write', 'links', 'terms', 'share'].forEach(key => add(pane, 'div', { [KEY]: key }));
      });
    }
  });
  const stage = host.querySelector('.op-pipe-stage');
  const lines = host.querySelector('.op-pipe-lines');
  const controller = OffPrint._pipeline.get('flow');
  const [write, links, terms, merge, share] = graph;
  const geometry = () => ({
    blocks: graph.map(({ style }) => [style.left, style.top, style.minHeight]),
    viewBox: lines.getAttribute('viewBox'),
    paths: lines.querySelectorAll('.op-pipe-path').map(path => path.getAttribute('d')),
    label: host.querySelector('.op-pipe-label').textContent
  });
  const original = geometry();
  assert.deepEqual(original, {
    blocks: [
      ['32px', '72px', ''],
      ['192px', '32px', '50px'],
      ['172px', '102px', ''],
      ['332px', '86px', undefined],
      ['384px', '72px', '']
    ],
    viewBox: '0 0 506 184',
    paths: [
      'M144 92C168 92 162 57 186 57',
      'M144 92C168 92 142 127 166 127',
      'M272 57C303.4 57 310.3 77.3 338 92',
      'M292 127C316.3 127 318.7 106.7 338 92',
      'M338 92C362 92 354 92 378 92',
      'M144 92L132 92'
    ],
    label: 'Review'
  });
  assert.equal(controller.layout(), true);
  assert.deepEqual(geometry(), original);
  assert.equal(terms.querySelector('.op-pipe-link').tabIndex, -1);
  assert.ok(lines.querySelector('.op-pipe-line-dashed'));
  assert.deepEqual(warnings, []);

  function current(key) {
    assert.equal(controller.snapshot().key, key);
    assert.equal(controller.snapshot().blockId, key);
    assert.equal(OffPrint.selection.group('flow').get(), key);
    [inline, external].forEach(pane => {
      assert.equal(OffPrint._detailPane.get(pane).snapshot().key, key);
      assert.deepEqual(pane.children.filter(child => !child.inert).map(child => child.getAttribute(KEY)), [key]);
    });
    assert.deepEqual(graph.filter(el => el.hasAttribute('aria-current')).map(el => el.id), [key]);
  }

  function fire(el, type, props) {
    const event = Object.assign(new Event(type, { cancelable: true }), props);
    el.dispatchEvent(event);
    return event;
  }

  current('write');
  assert.equal(write.tabIndex, 0);
  fire(terms, 'pointermove', { pointerType: 'touch' });
  current('write');
  fire(terms, 'pointermove', { pointerType: 'mouse' });
  current('terms');
  assert.deepEqual(graph.filter(el => el.hasAttribute('data-op-pipe-trace')), [write, terms, merge, share]);
  fire(stage, 'pointerleave');
  assert.equal(host.classList.contains('op-pipe-tracing'), false);

  write.focus();
  assert.equal(fire(write, 'keydown', { key: 'ArrowRight' }).defaultPrevented, true);
  current('terms');
  fire(terms, 'keydown', { key: 'ArrowUp' });
  current('links');
  assert.equal(links.tabIndex, 0);
  fire(links, 'keydown', { key: 'ArrowDown' });
  current('terms');
  fire(terms, 'keydown', { key: 'ArrowRight' });
  current('share');
  assert.equal(document.activeElement, share);
  fire(host, 'focusout', { relatedTarget: document.body });
  assert.equal(host.classList.contains('op-pipe-tracing'), false);
  OffPrint.selection.group('flow').select('write');
  current('write');
  assert.equal(share.tabIndex, 0);
  assert.equal(fire(terms, 'click').defaultPrevented, true);
  current('terms');
});

test('nesting lifts lines to sibling groups, ranks each group on its own, and rejects links into a group from inside', () => {
  // 0 in -> 1 group{2 a -> 3 group{4 b}} -> 5 out, with a -> b crossing into the inner group.
  const parents = [-1, -1, 1, 1, 3, -1];
  const links = edges([[0, 1], [2, 4], [1, 5], [4, 1]]);
  const graph = P.nest(parents, links, none(6), none(6));
  assert.deepEqual(plain(graph.lifted.slice(0, 3)), [
    { container: -1, a: 0, b: 1 }, { container: 1, a: 2, b: 3 }, { container: -1, a: 1, b: 5 }
  ]);
  assert.equal(graph.lifted[3], null);
  assert.deepEqual([0, 1, 5].map(v => graph.rank[v]), [0, 1, 2]);
  assert.deepEqual([2, 3, 4].map(v => graph.rank[v]), [0, 1, 0]);

  // Pins inside a group count from the group's own first column.
  const pinned = P.nest([-1, 0, 0], edges([[1, 2]]), [null, null, 2], none(3));
  assert.deepEqual([1, 2].map(v => pinned.rank[v]), [1, 2]);
});

test('a mounted pipeline boxes nested groups around their members and keeps selection, tracing, keys, and steps', () => {
  let host, document;
  const nodes = {};
  const style = (el) => el.classList?.contains('op-pipe-group')
    ? { paddingTop: '10px', paddingRight: '10px', paddingBottom: '10px', paddingLeft: '10px', borderTopLeftRadius: '8px' }
    : el.classList?.contains('op-pipe-group-label') ? { marginBottom: '4px' }
      : { columnGap: '40px', rowGap: '20px', position: 'fixed' };
  const { OffPrint, warnings } = setup({
    modules: ['detail', 'diagram', 'pipeline'],
    animation: { addEventListener() {}, getComputedStyle: style },
    enhance(_op, doc) {
      document = doc;
      document.readyState = 'complete';
      const create = doc.createElement;
      doc.createElement = (tag) => {
        const el = Object.assign(create(tag), { isConnected: true });
        if (tag === 'span') Object.assign(el, { offsetWidth: 16, offsetHeight: 20 });
        return el;
      };
      function add(parent, tag, attrs, text) {
        const el = parent.appendChild(new Node(tag));
        Object.entries(attrs).forEach(([key, value]) => el.setAttribute(key, value));
        if (text) el.textContent = text;
        return el;
      }
      function item(list, id, attrs, size) {
        const el = nodes[id] = add(list, 'li', { id, ...attrs });
        Object.assign(el, size || { offsetWidth: 100, offsetHeight: 40 });
        el.focus = () => {
          document.activeElement = el;
          el.dispatchEvent(new Event('focus'));
        };
        return el;
      }
      function group(list, id, attrs, label) {
        const el = item(list, id, { class: 'op-pipe-group', ...attrs }, {});
        Object.assign(add(el, 'p', { class: 'op-pipe-group-label' }, label), { offsetWidth: 60, offsetHeight: 20 });
        return add(el, 'ol', { class: 'op-pipe-blocks' });
      }
      host = add(document.body, 'figure', { id: 'nets', class: 'op-pipeline' });
      const steps = add(host, 'ol', { 'data-op-pipeline-steps': '' });
      ['first', 'second'].forEach(key => add(steps, 'li', { [KEY]: key }));
      const list = add(host, 'ol', { class: 'op-pipe-blocks' });
      item(list, 'input', { class: 'op-pipe-block', 'data-op-to': 'enc' });
      const enc = group(list, 'enc', { 'data-op-to': 'out', 'data-op-repeat': 'N', 'data-op-line': 'dashed',
        'data-op-color': 'blue', 'data-op-reveal-step': 'second' }, 'Encoder');
      item(enc, 'attn', { class: 'op-pipe-block', 'data-op-to': 'ffn', 'data-op-reveal-step': 'first' });
      const sub = group(enc, 'sub', { 'data-op-repeat': '2' }, 'Sublayer');
      item(sub, 'ffn', { class: 'op-pipe-block' });
      item(list, 'out', { class: 'op-pipe-block' });
      const pane = add(host, 'div', { class: 'op-detail-pane' });
      ['input', 'enc', 'attn', 'sub', 'ffn', 'out'].forEach(key => add(pane, 'div', { [KEY]: key }));
    }
  });
  const { input, enc, attn, sub, ffn, out } = nodes;
  const controller = OffPrint._pipeline.get('nets');
  const rect = (el) => [el.style.left, el.style.top, el.style.width, el.style.height];
  const frames = host.querySelectorAll('.op-pipe-group-frame');
  assert.deepEqual(warnings, []);
  assert.deepEqual(host.querySelectorAll('.op-pipe-blocks').map(list => list.getAttribute('role')), ['list', 'list', 'list']);

  // Members sit inside their group's padding and header; groups take the space of one column at their level.
  assert.deepEqual(rect(sub), ['150px', '34px', '120px', '84px']);
  assert.deepEqual([ffn.style.left, ffn.style.top], ['10px', '34px']);
  assert.deepEqual([attn.style.left, attn.style.top], ['10px', '56px']);
  assert.deepEqual(rect(enc), ['172px', '32px', '280px', '128px']);
  assert.deepEqual([input.style.left, out.style.left], ['32px', '492px']);
  assert.deepEqual(frames.map(f => ['x', 'y', 'width', 'height', 'rx'].map(k => +f.getAttribute(k))),
    [[172, 32, 280, 128, 8], [322, 66, 120, 84, 8]]);
  assert.match(frames[0].getAttribute('class'), /op-pipe-line-dashed/);
  assert.equal(frames[0].getAttribute('data-op-color'), 'blue');
  assert.equal(enc.querySelector('.op-pipe-repeat').textContent, '×N');
  assert.equal(enc.getAttribute('aria-label'), 'Encoder, repeated N times');
  assert.match(input.querySelector('.op-pipe-sr').textContent, /Leads to Encoder\./);
  // Lines into and out of a group meet its box; a line into a nested member meets the member.
  const paths = host.querySelector('.op-pipe-lines').querySelectorAll('.op-pipe-path').map(p => p.getAttribute('d'));
  assert.match(paths[0], /^M132 96C.* 166 96$/);
  assert.match(paths[1], /^M452 96C/);
  assert.match(paths[2], /^M282 108C.* 326 120$/);

  // A group's members stay hidden until the group's step, even when keyed to an earlier step.
  assert.deepEqual([enc, attn, ffn, frames[0]].map(el => el.hasAttribute('data-op-pipe-hidden')), [true, true, true, true]);
  assert.equal(OffPrint.sequence.get('nets').next(), true);
  assert.deepEqual([enc, attn, ffn, frames[0]].map(el => el.hasAttribute('data-op-pipe-hidden')), [false, false, false, false]);

  const fire = (el, type, { target, ...props } = {}) => {
    const event = Object.assign(new Event(type, { cancelable: true }), { pointerType: 'mouse', ...props });
    // A real event from a member bubbles to its group with the member as target.
    if (target) Object.defineProperty(event, 'target', { value: target });
    el.dispatchEvent(event);
    return event;
  };
  const key = () => controller.snapshot().key;
  const visible = () => host.querySelector('.op-detail-pane').children.filter(child => !child.inert).map(child => child.getAttribute(KEY));

  fire(enc, 'click', { target: attn });
  assert.notEqual(key(), 'enc');
  fire(enc, 'click');
  assert.equal(key(), 'enc');
  assert.deepEqual(visible(), ['enc']);
  assert.equal(enc.getAttribute('aria-current'), 'true');

  // Tracing a nested block follows its group's lines out and keeps the enclosing frames bright.
  fire(attn, 'pointermove');
  assert.equal(key(), 'attn');
  assert.deepEqual(Object.values(nodes).filter(el => el.hasAttribute('data-op-pipe-trace')).map(el => el.id),
    ['input', 'enc', 'attn', 'sub', 'ffn', 'out']);
  assert.ok(frames.every(f => f.hasAttribute('data-op-pipe-trace')));
  fire(input, 'pointermove');
  assert.deepEqual(Object.values(nodes).filter(el => el.hasAttribute('data-op-pipe-trace')).map(el => el.id),
    ['input', 'enc', 'attn', 'sub', 'ffn', 'out']);
  fire(out, 'pointermove');
  assert.equal(attn.hasAttribute('data-op-pipe-trace'), true);
  assert.equal(input.hasAttribute('data-op-pipe-trace'), true);

  // Arrows follow lines in and out of groups; Enter goes into a group and Escape back out.
  const press = (el, name) => fire(el, 'keydown', { key: name });
  input.focus();
  press(input, 'ArrowRight');
  assert.equal(document.activeElement, enc);
  press(enc, 'Enter');
  assert.equal(document.activeElement, attn);
  press(attn, 'ArrowRight');
  assert.equal(document.activeElement, ffn);
  assert.equal(press(ffn, 'Escape').defaultPrevented, true);
  assert.equal(document.activeElement, sub);
  press(sub, 'ArrowLeft');
  assert.equal(document.activeElement, attn);
  press(ffn, 'ArrowRight');
  assert.equal(document.activeElement, out);
  assert.equal(press(input, 'Escape').defaultPrevented, false);
  assert.equal(key(), 'out');
});

test('invalid group markup is reported while the rest of the pipeline still mounts', () => {
  let host;
  const { OffPrint, warnings } = setup({
    modules: ['detail', 'diagram', 'pipeline'],
    animation: { addEventListener() {}, getComputedStyle: () => ({ position: 'fixed' }) },
    enhance(_op, doc) {
      doc.readyState = 'complete';
      const create = doc.createElement;
      doc.createElement = (tag) => Object.assign(create(tag), { isConnected: true });
      function add(parent, tag, attrs) {
        const el = parent.appendChild(new Node(tag));
        Object.entries(attrs).forEach(([key, value]) => el.setAttribute(key, value));
        return el;
      }
      host = add(doc.body, 'figure', { id: 'bad', class: 'op-pipeline' });
      const list = add(host, 'ol', { class: 'op-pipe-blocks' });
      const box = add(list, 'li', { id: 'box', class: 'op-pipe-group', 'data-op-repeat': 'two words', 'data-op-line': 'wavy',
        'data-op-width': '9rem', 'data-op-to': 'inside' });
      add(add(box, 'ol', { class: 'op-pipe-blocks' }), 'li', { id: 'inside', class: 'op-pipe-block' });
      add(list, 'li', { id: 'empty', class: 'op-pipe-group' });
    }
  });
  assert.deepEqual(warnings, [
    'A pipeline group needs a label.',
    'Invalid data-op-repeat value.',
    'Invalid data-op-line value on a pipeline group.',
    'A pipeline group ignores data-op-width.',
    'A pipeline group needs a label.',
    'A pipeline group needs a nested .op-pipe-blocks list with at least one item.',
    'A pipeline line joins a group and its own member.'
  ]);
  assert.equal(OffPrint._pipeline.get('bad').snapshot().key, 'box');
  assert.equal(host.querySelector('.op-pipe-repeat'), null);
  assert.equal(host.querySelectorAll('.op-pipe-group-frame').length, 2);
  assert.equal(host.querySelectorAll('.op-pipe-edge').length, 0);
});

test('groups read as labelled nested sections with their repeat count without script and in print', () => {
  const css = fs.readFileSync(path.join(__dirname, '../../offprint/css/pipeline.css'), 'utf8');
  const screen = css.slice(css.indexOf('@media screen'), css.indexOf('@keyframes'));
  const outside = css.replace(screen, '');
  // The count comes from the attribute, so it needs no script; only the mounted screen view swaps it for the marker.
  assert.match(outside, /\.op-pipe-group\[data-op-repeat\]::after \{\n  content: "\\00d7" attr\(data-op-repeat\);/);
  assert.match(outside, /\.op-pipe-group > \.op-pipe-blocks \{[^}]*border-inline-start:/);
  assert.match(outside, /\.op-pipe-repeat \{\n  display: none;/);
  assert.match(screen, /\.op-pipeline-ready \.op-pipe-group::after \{\n    content: none;/);
  assert.match(css.slice(css.indexOf('@media print')), /:is\(\.op-pipe-block, \.op-pipe-group, \.op-pipe-op\) \{\n    position: static;/);
});

test('glyph ports meet circles, boxes, and slanted trapezoid edges', () => {
  const at = (name, box, toward, side) => plain(P.glyphPort(P.glyph(name), box, toward, side)).map(v => Math.round(v * 100) / 100);
  assert.deepEqual(at('add', { width: 24, height: 24 }, [1, 0], 'right'), [24, 12]);
  assert.deepEqual(at('add', { width: 24, height: 24 }, [0, -1], 'top'), [12, 0]);
  assert.deepEqual(at('softmax', { width: 66, height: 24 }, [Math.SQRT1_2, Math.SQRT1_2], 'right'), [45, 24]);
  // Cross sides of a trapezoid sit halfway down its taper; flow sides keep the midpoints.
  assert.deepEqual(at('trapezoid', { width: 100, height: 50, down: false }, [0, -1], 'top'), [50, 4.5]);
  assert.deepEqual(at('trapezoid-reverse', { width: 100, height: 50, down: true }, [1, 0], 'right'), [91, 25]);
  assert.deepEqual(at('box3d', { width: 100, height: 50 }, [-1, 0], 'left'), [0, 25]);
});

test('operators, shapes, marks, and registered glyphs mount, connect, select, and report bad markup', () => {
  let host, document;
  const nodes = {};
  const { OffPrint, warnings } = setup({
    modules: ['detail', 'diagram', 'pipeline'],
    animation: { addEventListener() {}, getComputedStyle: () => ({ columnGap: '40px', rowGap: '20px', position: 'fixed' }) },
    enhance(op, doc) {
      document = doc;
      document.readyState = 'complete';
      const create = doc.createElement;
      doc.createElement = (tag) => Object.assign(create(tag), { isConnected: true });
      // Registration validates the whole spec and never replaces a taken name.
      assert.equal(op.pipeline.glyph('gate', { label: 'Gate', port: 'box', ratio: 2,
        draw: (svg, box, kit) => kit.svg('rect', { class: 'op-pipe-glyph-fill', width: box.width, height: box.height }, svg) }), true);
      assert.equal(op.pipeline.glyph('add', { draw() {} }), false);
      assert.equal(op.pipeline.glyph('Bad Name', { draw() {} }), false);
      assert.equal(op.pipeline.glyph('loose', { use: 'badge', draw() {} }), false);
      assert.equal(op.pipeline.glyph('broken', { draw() { throw new Error('no ink'); } }), true);
      function add(parent, tag, attrs, size) {
        const el = parent.appendChild(new Node(tag));
        Object.entries(attrs).forEach(([key, value]) => el.setAttribute(key, value));
        if (size) Object.assign(el, { offsetWidth: size[0], offsetHeight: size[1] });
        el.focus = () => {
          document.activeElement = el;
          el.dispatchEvent(new Event('focus'));
        };
        return el;
      }
      host = add(doc.body, 'figure', { id: 'ops', class: 'op-pipeline' });
      const list = add(host, 'ol', { class: 'op-pipe-blocks' });
      nodes.a = add(list, 'li', { id: 'a', class: 'op-pipe-block', 'data-op-to': 'sum', 'data-op-mark': 'frozen' }, [100, 40]);
      nodes.sum = add(list, 'li', { id: 'sum', class: 'op-pipe-op', 'data-op-op': 'add', 'data-op-to': 'b' }, [24, 24]);
      nodes.b = add(list, 'li', { id: 'b', class: 'op-pipe-block', 'data-op-shape': 'trapezoid', 'data-op-to': 'gate' }, [100, 40]);
      nodes.gate = add(list, 'li', { id: 'gate', class: 'op-pipe-op', 'data-op-op': 'gate', 'aria-label': 'Forget gate',
        'data-op-to': 'seq' }, [48, 24]);
      nodes.seq = add(list, 'li', { id: 'seq', class: 'op-pipe-op', 'data-op-op': 'tokens', 'data-op-count': '3' }, [84, 24]);
      add(list, 'li', { id: 'odd', class: 'op-pipe-op', 'data-op-op': 'warp', 'data-op-count': '0' }, [24, 24]);
      add(list, 'li', { id: 'bare', class: 'op-pipe-op', 'data-op-op': 'broken' }, [24, 24]);
      add(list, 'li', { id: 'c', class: 'op-pipe-block', 'data-op-shape': 'blob', 'data-op-mark': 'hot' }, [100, 40]);
      add(list, 'li', { id: 'j', class: 'op-pipe-junction', 'data-op-shape': 'box3d' });
      const pane = add(host, 'div', { class: 'op-detail-pane' });
      ['a', 'sum', 'b'].forEach(key => add(pane, 'div', { [KEY]: key }));
    }
  });
  const { a, sum, b, gate, seq } = nodes;
  assert.deepEqual(warnings, [
    'Pipeline glyph "add" was not registered: the name is taken.',
    'Pipeline glyph "Bad Name" was not registered: the name must match ^[a-z][a-z0-9-]*$.',
    'Pipeline glyph "loose" was not registered: use must be op, shape, or mark.',
    'Unknown pipeline operator "warp".',
    'Invalid data-op-count value.',
    'Unknown pipeline shape "blob".',
    'Unknown pipeline mark "hot".',
    'A pipeline junction ignores data-op-shape.',
    'Pipeline glyph "broken" failed to draw: no ink.'
  ]);
  assert.deepEqual(plain(OffPrint.pipeline.glyphs('shape')), ['trapezoid', 'trapezoid-reverse', 'box3d', 'stack']);
  assert.ok(OffPrint.pipeline.glyphs().includes('gate'));

  // Operators carry a drawn symbol and an accessible name, widened by their glyph's ratio.
  const glyph = (el) => el.children.find(child => child.classList.contains('op-pipe-glyph'));
  assert.deepEqual(glyph(sum).children.map(child => child.tag), ['circle', 'path']);
  assert.equal(glyph(sum).getAttribute('aria-hidden'), 'true');
  assert.equal(sum.getAttribute('aria-label'), 'Add');
  assert.equal(gate.getAttribute('aria-label'), 'Forget gate');
  assert.equal(document.getElementById('odd').getAttribute('aria-label'), 'Operator');
  assert.equal(gate.style.width, 'calc(var(--op-pipe-op-size) * 2)');
  assert.equal(seq.style.width, 'calc(var(--op-pipe-op-size) * 3.5)');
  assert.equal(glyph(seq).children.filter(child => child.tag === 'rect').length, 3);
  assert.match(a.querySelector('.op-pipe-sr').textContent, /^Leads to Add\.$/);
  assert.match(b.querySelector('.op-pipe-sr').textContent, /^Leads to Forget gate\.$/);

  // Shapes draw an outline behind the fields; marks add a corner glyph with hidden text.
  const outline = b.children.find(child => child.classList.contains('op-pipe-shape'));
  assert.equal(outline.children[0].tag, 'polygon');
  const mark = a.querySelector('.op-pipe-mark');
  assert.equal(mark.getAttribute('data-op-glyph'), 'frozen');
  assert.equal(mark.textContent, 'Frozen.');

  // Lines end on the operator's outline with an arrow, and leave it toward the next item.
  const paths = host.querySelector('.op-pipe-lines').querySelectorAll('.op-pipe-path').map(p => p.getAttribute('d'));
  assert.deepEqual([sum.style.left, sum.style.top], ['172px', '40px']);
  assert.match(paths[0], /^M132 52C.* 166 52$/);
  assert.match(paths[1], /^M196 52C.* 230 52$/);
  assert.equal(host.querySelector('.op-pipe-lines').querySelectorAll('.op-pipe-arrow').length, 4);

  // Operators join selection, detail panes, and keyboard navigation like blocks.
  const controller = OffPrint._pipeline.get('ops');
  sum.dispatchEvent(Object.assign(new Event('click'), { pointerType: 'mouse' }));
  assert.equal(controller.snapshot().key, 'sum');
  assert.equal(sum.getAttribute('aria-current'), 'true');
  assert.deepEqual(host.querySelector('.op-detail-pane').children.filter(child => !child.inert).map(child => child.getAttribute(KEY)), ['sum']);
  a.focus();
  a.dispatchEvent(Object.assign(new Event('keydown', { cancelable: true }), { key: 'ArrowRight' }));
  assert.equal(document.activeElement, sum);
  sum.dispatchEvent(Object.assign(new Event('keydown', { cancelable: true }), { key: 'ArrowRight' }));
  assert.equal(document.activeElement, b);
});

test('operators and marks read as names without script and in print, and glyphs only draw on screen', () => {
  const css = fs.readFileSync(path.join(__dirname, '../../offprint/css/pipeline.css'), 'utf8');
  const screen = css.slice(css.indexOf('@media screen'), css.indexOf('@keyframes'));
  const outside = css.replace(screen, '');
  assert.match(outside, /\.op-pipe-op\[data-op-op="add"\]::before \{ content: "\\2295  Add"; \}/);
  assert.match(outside, /\.op-pipe-op\[aria-label\]::before \{ content: attr\(aria-label\); \}/);
  assert.match(outside, /\.op-pipe-block\[data-op-mark\]::after \{\n  content: "\(" attr\(data-op-mark\) "\)";/);
  assert.match(outside, /:is\(\.op-pipe-glyph, \.op-pipe-shape, \.op-pipe-mark\) \{\n  display: none;/);
  assert.match(screen, /\.op-pipeline-ready \.op-pipe-op::before,\n  \.op-pipeline-ready \.op-pipe-block\[data-op-mark\]::after \{\n    content: none;/);
});

test('right-angled routes go around boxes, run down the middle of gaps, and meet halfway across narrow ones', () => {
  const A = { x: 0, y: 0, w: 100, h: 40 };
  const B = { x: 200, y: 80, w: 100, h: 40 };
  const route = (extra, spec) => plain(P.orthogonal({ start: [100, 20], startDir: [1, 0], startRect: A, end: [200, 100], endDir: [1, 0],
    endRect: B, rects: [A, B, ...extra], margin: 12, ...spec }));
  assert.deepEqual(route([]), [[100, 20], [150, 20], [150, 100], [200, 100]]);
  // A wall between the ends sends the line over it, centred in the gaps on both sides.
  assert.deepEqual(route([{ x: 130, y: 0, w: 40, h: 140 }]), [[100, 20], [115, 20], [115, -12], [185, -12], [185, 100], [200, 100]]);
  // A back edge loops under both boxes, and ends closer than two margins meet halfway.
  assert.deepEqual(route([], { start: [250, 120], startDir: [0, 1], startRect: B, end: [50, 40], endDir: [0, -1], endRect: A }),
    [[250, 120], [250, 132], [50, 132], [50, 40]]);
  const near = { x: 0, y: 60, w: 100, h: 40 };
  assert.deepEqual(route([], { start: [50, 40], startDir: [0, 1], end: [80, 60], endDir: [0, 1], endRect: near, rects: [A, near] }),
    [[50, 40], [50, 50], [80, 50], [80, 60]]);

  const segments = P.rounded([[0, 0], [50, 0], [50, 50]], 6);
  assert.equal(segments.length, 3);
  assert.deepEqual(plain(segments[1][0]), [44, 0]);
  assert.deepEqual(plain(segments[1][3]), [50, 6]);
  const hit = P.along([[0, 0], [10, 0], [10, 10]], 0.75, true);
  assert.deepEqual(plain([hit.point, hit.tangent, hit.total]), [[10, 5], [0, 1], 20]);
});

test('skip links, lines onto lines, end labels, and route overrides mount, trace, describe, and report bad markup', () => {
  let host, document;
  const nodes = {};
  const { OffPrint, warnings } = setup({
    modules: ['detail', 'diagram', 'pipeline'],
    animation: { addEventListener() {}, getComputedStyle: () => ({ columnGap: '40px', rowGap: '20px', position: 'fixed' }) },
    enhance(_op, doc) {
      document = doc;
      document.readyState = 'complete';
      const create = doc.createElement;
      doc.createElement = (tag) => Object.assign(create(tag), { isConnected: true });
      function add(parent, tag, attrs, size) {
        const el = parent.appendChild(new Node(tag));
        Object.entries(attrs).forEach(([key, value]) => el.setAttribute(key, value));
        if (size) {
          Object.assign(el, { offsetWidth: size[0], offsetHeight: size[1] });
          el.focus = () => {
            document.activeElement = el;
            el.dispatchEvent(new Event('focus'));
          };
        }
        return el;
      }
      host = add(doc.body, 'figure', { id: 'res', class: 'op-pipeline', 'data-op-route': 'orthogonal' });
      const list = add(host, 'ol', { class: 'op-pipe-blocks' });
      const x = nodes.x = add(list, 'li', { id: 'x', class: 'op-pipe-block' }, [100, 40]);
      add(x, 'a', { class: 'op-pipe-link', id: 'x-attn', href: '#attn', 'data-op-label-start': 'B×L×D', 'data-op-label-end': 'in' });
      add(x, 'a', { class: 'op-pipe-link', href: '#sum', 'data-op-skip': '' });
      add(x, 'a', { class: 'op-pipe-link', href: '#out', 'data-op-skip': 'top', 'data-op-route': 'curve', 'data-op-via': '2 2' });
      nodes.attn = add(list, 'li', { id: 'attn', class: 'op-pipe-block', 'data-op-to': 'sum' }, [100, 40]);
      nodes.sum = add(list, 'li', { id: 'sum', class: 'op-pipe-op', 'data-op-op': 'add', 'data-op-to': 'out', 'data-op-row': '1' }, [24, 24]);
      const out = nodes.out = add(list, 'li', { id: 'out', class: 'op-pipe-block' }, [100, 40]);
      add(out, 'a', { class: 'op-pipe-link', href: '#attn', 'data-op-skip': 'left', 'data-op-route': 'diagonal', 'data-op-at': '0.5' });
      const gate = nodes.gate = add(list, 'li', { id: 'gate', class: 'op-pipe-block', 'data-op-row': '3', 'data-op-col': '1', 'data-op-to': 'sum' }, [100, 40]);
      add(gate, 'a', { class: 'op-pipe-link', id: 'g-line', href: '#x-attn', 'data-op-at': '0.25', 'data-op-route': 'curve' });
      add(gate, 'a', { class: 'op-pipe-link', id: 'self', href: '#self' });
      add(gate, 'a', { class: 'op-pipe-link', href: '#g-line', 'data-op-at': '2' });
    }
  });
  const { x, attn, sum, out, gate } = nodes;
  assert.deepEqual(warnings, [
    'A pipeline line ends on itself.',
    'A pipeline skip link ignores data-op-via.',
    'Invalid data-op-route value.',
    'Invalid data-op-skip value.',
    'data-op-at applies only to lines that end on another line.',
    'Invalid data-op-at value.',
    'A pipeline line ends on line "g-line", which itself ends on a line.',
    'A pipeline skip link must point forward along the flow.'
  ]);
  const lines = host.querySelector('.op-pipe-lines');
  const paths = lines.querySelectorAll('.op-pipe-path').map(p => p.getAttribute('d'));
  // Both skips share a stem off x's top and the outer one stacks a lane above the inner one; they would bend past
  // the top edge, so everything shifts down.
  assert.deepEqual([x.style.top, attn.style.left, sum.style.left, out.style.left], ['46px', '172px', '312px', '376px']);
  assert.equal(paths[8], 'M82 34L82 46');
  assert.equal(paths[1], 'M82 34C82 30.7 82 27.3 82 24C82 20.7 84.7 18 88 18C164.7 18 241.3 18 318 18C321.3 18 324 20.7 324 24C324 32 324 40 324 48');
  assert.equal(paths[2], 'M82 34C82 8 168 8 254 8C340 8 426 8 426 40');
  // The back edge left after the bad skip loops under on right angles; the line onto x → attn meets it a quarter of the way along.
  assert.match(paths[5], /^M426 86C.* 222 92$/);
  assert.match(paths[7], /^M82 106C.* 140\.5 72$/);
  assert.equal(paths[0], 'M132 66C143.3 66 154.7 66 166 66');
  // Right-angled lines get crossing gaps like curves: gate → sum crosses the back edge's loop.
  assert.match(paths[6], /^M132 126C.* 292 72C.* 306 66$/);
  assert.deepEqual(lines.querySelectorAll('mask').map(mask => mask.getAttribute('id')), ['res-gap-6']);
  // End labels sit above the line near each end and extend away from it.
  assert.deepEqual(host.querySelectorAll('.op-pipe-label').map(l => [l.textContent, l.getAttribute('data-op-pipe-end'), l.style.left, l.style.transform]),
    [['B×L×D', 'start', '138px', 'translate(0%, -100%)'], ['in', 'end', '160px', 'translate(-100%, -100%)']]);

  assert.equal(x.querySelector('.op-pipe-sr').textContent, 'Leads to attn, Add (skip connection), out (skip connection).');
  assert.equal(gate.querySelector('.op-pipe-sr').textContent, 'Leads to Add. Joins the line from x to attn.');
  assert.equal(attn.querySelector('.op-pipe-sr').textContent, 'Leads to Add.');

  // Tracing follows a line onto a line to where that line leads.
  gate.dispatchEvent(Object.assign(new Event('pointermove'), { pointerType: 'mouse' }));
  assert.deepEqual([x, attn, sum, out, gate].filter(el => el.hasAttribute('data-op-pipe-trace')).map(el => el.id), ['attn', 'sum', 'out', 'gate']);
  const edges = lines.querySelectorAll('.op-pipe-edge');
  assert.equal(edges[7].hasAttribute('data-op-pipe-trace'), true);
  assert.equal(edges[0].hasAttribute('data-op-pipe-trace'), false);

  // Without script and in print, skip links name themselves.
  const css = fs.readFileSync(path.join(__dirname, '../../offprint/css/pipeline.css'), 'utf8');
  const screen = css.slice(css.indexOf('@media screen'), css.indexOf('@keyframes'));
  assert.match(css.replace(screen, ''), /\.op-pipe-link\[data-op-skip\]::after \{\n  content: " \(skip connection\)";/);
});

test('the paper preset only overrides pipeline tokens, with light and dark colours, and bad preset values are reported', () => {
  const css = fs.readFileSync(path.join(__dirname, '../../offprint/css/pipeline.css'), 'utf8');
  const rule = (selector) => {
    const body = css.slice(css.indexOf(selector + ' {') + selector.length + 2);
    return Object.fromEntries(body.slice(0, body.indexOf('}')).split(';').map((d) => d.trim()).filter(Boolean)
      .map((d) => [d.slice(0, d.indexOf(':')), d.slice(d.indexOf(':') + 1).trim()]));
  };
  const base = rule('.op-pipeline');
  const paper = rule('.op-pipeline[data-op-pipe-style="paper"]');
  Object.keys(paper).forEach((name) => assert.ok(name in base, name + ' overrides a default pipeline token'));
  ['--op-pipe-line', '--op-pipe-border', '--op-pipe-group-line'].forEach((name) =>
    assert.match(paper[name], /^light-dark\(.+, .+\)$/));
  assert.equal(paper['--op-pipe-accent-bar'], '0px');
  assert.equal(paper['--op-pipe-radius'], 'var(--op-radius-sm)');
  assert.ok(parseFloat(paper['--op-pipe-line-width']) < parseFloat(base['--op-pipe-line-width']));
  // Strokes come from tokens so the preset reaches lines, frames, and glyphs.
  assert.doesNotMatch(css, /stroke-width:\s*[\d.]+\s*;/);

  const hosts = {};
  const { warnings } = setup({
    modules: ['detail', 'diagram', 'pipeline'],
    animation: { addEventListener() {}, getComputedStyle: (el) => ({
      position: 'fixed', scrollMarginTop: el.classList?.contains('op-pipe-lines') ? '6px' : '' }) },
    enhance(_op, doc) {
      doc.readyState = 'complete';
      const create = doc.createElement;
      doc.createElement = (tag) => Object.assign(create(tag), { isConnected: true });
      function add(parent, tag, attrs) {
        const el = parent.appendChild(new Node(tag));
        Object.entries(attrs).forEach(([key, value]) => el.setAttribute(key, value));
        return el;
      }
      ['paper', 'glossy'].forEach((style) => {
        const host = hosts[style] = add(doc.body, 'figure', { id: style, class: 'op-pipeline', 'data-op-pipe-style': style });
        const list = add(host, 'ol', { class: 'op-pipe-blocks' });
        add(list, 'li', { id: style + '-a', class: 'op-pipe-block', 'data-op-to': style + '-b' });
        add(list, 'li', { id: style + '-b', class: 'op-pipe-block' });
      });
    }
  });
  assert.deepEqual(warnings, ['Invalid data-op-pipe-style value.']);
  // The arrow size token sets the head length.
  const [tip, a, b] = hosts.paper.querySelector('.op-pipe-arrow').getAttribute('d').match(/-?[\d.]+(e-?\d+)?/g)
    .map(Number).reduce((points, n, i) => (i % 2 ? points[points.length - 1].push(n) : points.push([n]), points), []);
  assert.ok(Math.abs(Math.hypot(tip[0] - (a[0] + b[0]) / 2, tip[1] - (a[1] + b[1]) / 2) - 6) < 1e-6);
  assert.equal(hosts.glossy.querySelectorAll('.op-pipe-edge').length, 1);
});
