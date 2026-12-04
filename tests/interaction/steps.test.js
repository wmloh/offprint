const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { parseHTML } = require('../../offprint/tools/refresh-assets');
const { stagePage } = require('../support/stage-page');

const core = fs.readFileSync(path.join(__dirname, '../../offprint/js/core.js'), 'utf8');
const detail = fs.readFileSync(path.join(__dirname, '../../offprint/js/detail.js'), 'utf8');
const source = fs.readFileSync(path.join(__dirname, '../../offprint/js/steps.js'), 'utf8');

function element(attrs = {}, parentElement = null) {
  const attributes = new Map(Object.entries(attrs));
  const classList = new Set();
  classList.toggle = (name, on) => on ? classList.add(name) : classList.delete(name);
  const el = Object.assign(new EventTarget(), {
    parentElement, nodeType: 1,
    querySelector: () => null,
    appendChild: (child) => el.append(child),
    classList,
    childNodes: [],
    style: {},
    offsetLeft: 0,
    offsetTop: 0,
    offsetHeight: 32,
    hasAttribute: (name) => attributes.has(name),
    getAttribute: (name) => attributes.get(name) ?? null,
    setAttribute: (name, value) => attributes.set(name, value),
    removeAttribute: (name) => attributes.delete(name),
    append: (...nodes) => nodes.forEach((node) => {
      const from = node.parentNode?.childNodes;
      if (from) from.splice(from.indexOf(node), 1);
      node.parentNode = el;
      el.childNodes.push(node);
    }),
    insertBefore: (node) => el.childNodes.unshift(node),
    cloneNode: () => Object.assign(element(Object.fromEntries(attributes)), { childNodes: [...el.childNodes] }),
    querySelectorAll: () => []
  });
  return el;
}

const fakeDocument = (ids = {}) => ({
  readyState: 'interactive',
  getElementById: (id) => ids[id] ?? null,
  createElement: () => element()
});

function harness(document, all, report, globals = {}) {
  const boot = { canInitialize: () => true, report: (_, feature, host, message) => report(message),
    moduleFailed: (_, error) => { throw error; } };
  const OffPrint = { _boot: boot };
  const context = vm.createContext({ OffPrint, document, CustomEvent, ...globals });
  vm.runInContext(core, context);
  OffPrint._all = all;
  vm.runInContext(detail, context);
  return { context, OffPrint, boot };
}

function scrollport(attrs = {}) {
  return Object.assign(element(attrs), {
    clientWidth: 192, offsetWidth: 200, clientHeight: 80, scrollHeight: 120, clientLeft: 0,
    getBoundingClientRect: () => ({ left: 20, right: 220 })
  });
}

function setup({ list = false, headed = false, late = false, descriptions = false } = {}) {
  const figure = Object.assign(element(), { id: 'example' });
  const panel = scrollport();
  const cardList = headed ? scrollport() : panel;
  panel.querySelector = (selector) => selector === ':scope > .op-step-list' && headed ? cardList : null;
  const details = descriptions ? ['first', 'second', 'third'].map((id) => Object.assign(scrollport(), { id })) : [];
  const buttons = ['start', 'middle', 'end'].map((key, index) => element({
    'data-op-key': key,
    ...(details[index] ? { 'data-op-detail': details[index].id } : {})
  }, list ? element() : cardList));
  const children = {
    ':scope > figure': figure,
    ':scope > .op-step-panel': panel,
    ':scope > .op-step-details': descriptions ? { children: details } : null
  };
  const box = Object.assign(element(), { id: 'wrapper', querySelector: (selector) => children[selector] });
  const go = [];
  const visited = [];
  box.addEventListener('op:step', (event) => visited.push([event.detail.index, event.detail.key]));

  const view = new EventTarget();
  const { context, OffPrint, boot } = harness(
    fakeDocument({ [box.id]: box }),
    (selector, scope) => scope === cardList ? buttons : selector === '.op-figure-steps' ? [box] : [],
    assert.fail,
    { getComputedStyle: () => ({ direction: 'ltr' }), addEventListener: view.addEventListener.bind(view) }
  );
  function mountAnimation() {
    const keys = ['start', 'middle', 'end'];
    OffPrint._sequence.define(figure, {
      keys: () => keys, read: () => ({ index: 0 }), apply: (key) => { go.push(key); }
    });
  }
  if (!late) mountAnimation();
  vm.runInContext(source, context);
  boot.initialize();

  function loadAnimation() {
    mountAnimation();
    view.dispatchEvent(new Event('load'));
  }

  return { box, panel, cardList, buttons, details, go, visited, loadAnimation, get: OffPrint.sequence.get };
}

function pointer(target, type, pointerType, clientX) {
  target.dispatchEvent(Object.assign(new Event(type), { pointerType, clientX }));
}

test('hover selects a listed step and leaves the selected marker and figure in sync', () => {
  const { panel, buttons, go, visited, box, get } = setup({ list: true });
  assert.equal(buttons[0].getAttribute('aria-current'), 'step');
  assert.equal(buttons[2].getAttribute('aria-controls'), 'example');

  pointer(buttons[2].parentElement, 'pointerenter', 'mouse');
  panel.dispatchEvent(new Event('scroll'));
  assert.deepEqual(go, ['start']);

  pointer(buttons[2].parentElement, 'pointermove', 'mouse');
  pointer(buttons[2].parentElement, 'pointermove', 'mouse');
  pointer(buttons[2].parentElement, 'pointerleave', 'mouse');
  assert.equal(buttons[0].getAttribute('aria-current'), null);
  assert.equal(buttons[2].getAttribute('aria-current'), 'step');
  assert.equal(get(box).snapshot().key, 'end');
  assert.deepEqual(go, ['start', 'end']);
  assert.deepEqual(visited, [[0, 'start'], [2, 'end']]);
});

test('keyboard focus and tap select cards while swiping leaves the current step alone', () => {
  const { buttons, go } = setup();
  buttons[1].dispatchEvent(new Event('focus'));
  buttons[1].dispatchEvent(new Event('blur'));
  pointer(buttons[2], 'pointermove', 'touch');
  assert.equal(buttons[1].getAttribute('aria-current'), 'step');
  assert.deepEqual(go, ['start', 'middle']);

  buttons[2].dispatchEvent(new Event('click'));
  pointer(buttons[0], 'pointermove', 'pen');
  assert.deepEqual(go, ['start', 'middle', 'end', 'start']);
});

test('an animation available only at page load shows the latest selection', () => {
  const { buttons, go, visited, loadAnimation } = setup({ late: true });
  buttons[2].dispatchEvent(new Event('click'));
  assert.deepEqual(go, []);
  loadAnimation();
  assert.deepEqual(go, ['end']);
  assert.deepEqual(visited, [[0, 'start'], [2, 'end']]);
});

test('a custom visualization can select a step by figure or id and share its selected detail', () => {
  const { box, buttons, details, go, visited, get } = setup({ descriptions: true });
  const inert = () => details.map((detail) => detail.inert);
  assert.deepEqual(inert(), [false, true, true]);
  assert.equal(buttons[2].getAttribute('aria-describedby'), 'third');

  box.addEventListener('op:step', (event) => get(box).select(event.detail.key));
  assert.equal(get('wrapper').select('end'), true);
  assert.deepEqual(inert(), [true, true, false]);
  assert.equal(buttons[2].getAttribute('aria-current'), 'step');
  assert.equal(get(box).snapshot().key, 'end');
  assert.equal(get('missing'), null);
  assert.equal(get(box).select('unknown'), false);
  assert.deepEqual(visited, [[0, 'start'], [2, 'end']]);

  buttons[1].dispatchEvent(new Event('focus'));
  assert.deepEqual(inert(), [true, false, true]);
  assert.deepEqual(go, ['start', 'end', 'middle']);
});

test('an overflowing panel reveals its scrollbar at the track and hides it outside that area', () => {
  const { panel } = setup();
  const visible = () => panel.classList.has('op-scrollbar-hover');
  pointer(panel, 'pointermove', 'mouse', 150);
  assert.equal(visible(), false);
  pointer(panel, 'pointermove', 'mouse', 215);
  assert.equal(visible(), true);
  pointer(panel, 'pointerleave', 'mouse');
  assert.equal(visible(), false);
  pointer(panel, 'pointermove', 'touch', 215);
  assert.equal(visible(), false);
  panel.scrollHeight = panel.clientHeight;
  pointer(panel, 'pointermove', 'mouse', 215);
  assert.equal(visible(), false);
});

test('a headed selector and its active detail have separate scrollports', () => {
  const { panel, cardList, details, buttons } = setup({ headed: true, descriptions: true });
  const visible = (el) => el.classList.has('op-scrollbar-hover');
  assert.equal(panel.classList.has('op-scrollport'), false);
  assert.equal(details[0].getAttribute('tabindex'), '0');

  pointer(cardList, 'pointermove', 'mouse', 215);
  assert.equal(visible(cardList), true);
  assert.equal(visible(details[0]), false);
  pointer(cardList, 'pointerleave', 'mouse');
  pointer(details[0], 'pointermove', 'mouse', 215);
  assert.equal(visible(cardList), false);
  assert.equal(visible(details[0]), true);

  buttons[1].dispatchEvent(new Event('focus'));
  assert.equal(buttons[1].getAttribute('aria-current'), 'step');
  assert.equal(details[1].inert, false);
  assert.equal(details[0].inert, true);
  assert.equal(visible(details[1]), false);
});

function cardPanel(id, hostAttrs = {}) {
  const details = ['one', 'two', 'three'].map((name) => Object.assign(scrollport(), { id: `${id}-${name}` }));
  const list = scrollport({ 'aria-labelledby': `${id}-heading` });
  const buttons = details.map((detail) => element({ 'data-op-key': detail.id, 'data-op-detail': detail.id }, list));
  const panel = Object.assign(element(), { querySelector: (selector) => selector === ':scope > .op-step-list' ? list : null });
  panel.insertBefore = (node) => panel.childNodes.unshift(node);
  const children = {
    ':scope > .op-step-panel': panel,
    ':scope > .op-step-details': { children: details }
  };
  const box = Object.assign(element(hostAttrs), { querySelector: (selector) => children[selector] });
  return { box, panel, list, buttons, details, groups: [], tags: new Map() };
}

function setupCards(panels, tabSets = []) {
  let focused;
  function focus(button) {
    if (focused === button) return;
    focused?.dispatchEvent(Object.assign(new Event('blur'), { relatedTarget: button }));
    focused = button;
    focused?.dispatchEvent(new Event('focus'));
  }

  panels.flatMap((panel) => panel.buttons).forEach((button) => { button.focus = () => focus(button); });
  const warnings = [];
  const document = Object.assign(fakeDocument(), {
    createElement: () => {
      const children = [];
      return Object.assign(element(), { children, appendChild: (child) => children.push(child) });
    }
  });
  Object.defineProperty(document, 'activeElement', { get: () => focused });
  const { context, boot } = harness(document, (selector, scope) => {
    if (selector === '.op-card-panel') return panels.map((panel) => panel.box);
    if (selector === '.op-tabs, [data-op-tabs]') return tabSets;
    if (selector === ':scope > [data-op-tab]') return scope.children.slice();
    if (selector === ':scope > .op-step-group') return panels.find((panel) => panel.list === scope)?.groups ?? [];
    if (selector === ':scope > .op-tag') return panels.map((panel) => panel.tags.get(scope)).find(Boolean) ?? [];
    return panels.find((panel) => panel.list === scope)?.buttons ?? [];
  }, (message) => warnings.push(message));
  vm.runInContext(source, context);
  if (tabSets.length) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../../offprint/js/tabs.js'), 'utf8'), context);
  }
  boot.initialize();
  return { focus, warnings, focused: () => focused };
}

function keydown(button, key) {
  const event = Object.assign(new Event('keydown', { cancelable: true }), { key });
  button.dispatchEvent(event);
  return event.defaultPrevented;
}

test('standalone cards move focus separately from selection and leave activation to the button', () => {
  const panel = cardPanel('recipe');
  const { list, buttons: [first, second, third], details } = panel;
  const { focus, focused, warnings } = setupCards([panel]);
  assert.deepEqual(warnings, []);
  assert.equal(list.getAttribute('role'), 'tablist');
  assert.equal(list.getAttribute('aria-orientation'), 'vertical');
  assert.equal(first.getAttribute('role'), 'tab');
  assert.equal(first.getAttribute('aria-controls'), details[0].id);
  assert.equal(details[0].getAttribute('role'), 'tabpanel');
  assert.equal(details[0].getAttribute('aria-labelledby'), first.id);
  assert.equal(details[0].getAttribute('tabindex'), '0');
  assert.deepEqual(details.map((detail) => detail.inert), [false, true, true]);

  first.focus();
  pointer(second, 'pointermove', 'mouse');
  assert.equal(focused(), first);
  assert.equal(second.getAttribute('aria-selected'), 'true');
  assert.deepEqual(panel.buttons.map((button) => button.tabIndex), [0, -1, -1]);
  pointer(third, 'pointermove', 'touch');
  assert.equal(second.getAttribute('aria-selected'), 'true');
  pointer(first, 'pointermove', 'pen');
  assert.equal(first.getAttribute('aria-selected'), 'true');
  assert.equal(keydown(first, 'ArrowUp'), true);
  assert.equal(focused(), third);
  assert.equal(keydown(third, 'ArrowDown'), true);
  assert.equal(focused(), first);
  assert.equal(keydown(first, 'End'), true);
  assert.equal(focused(), third);
  assert.equal(keydown(third, 'Home'), true);
  assert.equal(focused(), first);
  keydown(first, 'ArrowDown');
  assert.equal(focused(), second);
  assert.deepEqual(panel.buttons.map((button) => button.tabIndex), [-1, 0, -1]);
  assert.equal(first.getAttribute('aria-selected'), 'true');
  assert.equal(second.getAttribute('aria-selected'), 'false');
  focus(details[0]);
  assert.deepEqual(panel.buttons.map((button) => button.tabIndex), [0, -1, -1]);

  second.focus();
  assert.equal(keydown(second, 'Enter'), false);
  assert.equal(keydown(second, ' '), false);
  second.dispatchEvent(new Event('click'));
  assert.equal(first.getAttribute('aria-selected'), 'false');
  assert.equal(second.getAttribute('aria-selected'), 'true');
  assert.deepEqual(details.map((detail) => detail.inert), [true, false, true]);
});

test('switching cards preserves nested selection and isolates other card panels', () => {
  const outer = cardPanel('outer');
  const inner = cardPanel('inner');
  const other = cardPanel('other');
  outer.details[0].children = [inner.box];
  const input = { value: 'reader setting' };
  inner.details[1].children = [input];
  setupCards([outer, inner, other]);

  inner.buttons[1].dispatchEvent(new Event('click'));
  other.buttons[2].dispatchEvent(new Event('click'));
  outer.buttons[1].dispatchEvent(new Event('click'));
  assert.equal(outer.details[0].inert, true);
  outer.buttons[0].dispatchEvent(new Event('click'));
  assert.equal(outer.details[0].inert, false);
  assert.equal(outer.details[0].children[0], inner.box);
  assert.equal(inner.buttons[1].getAttribute('aria-selected'), 'true');
  assert.equal(inner.details[1].children[0], input);
  assert.equal(other.buttons[2].getAttribute('aria-selected'), 'true');
});

test('returning to a card retains the language chosen with the tabs module', () => {
  const panel = cardPanel('recipe');
  const python = element({ 'data-op-tab': 'Python', 'data-op-key': 'python', 'data-op-initial': '' });
  const javascript = element({ 'data-op-tab': 'JavaScript', 'data-op-key': 'js' });
  const children = [python, javascript];
  const tabs = Object.assign(element(), { children, insertBefore: (list) => children.unshift(list), getBoundingClientRect: () => ({ top: 0 }) });
  panel.details[0].children = [tabs];
  setupCards([panel], [tabs]);

  const [pythonTab, javascriptTab] = children[0].children;
  assert.equal(pythonTab.getAttribute('aria-selected'), 'true');
  javascriptTab.dispatchEvent(new Event('click'));
  panel.buttons[1].dispatchEvent(new Event('click'));
  panel.buttons[0].dispatchEvent(new Event('click'));
  assert.equal(javascriptTab.getAttribute('aria-selected'), 'true');
  assert.equal(javascript.hidden, false);
  assert.equal(python.hidden, true);
  assert.equal(panel.details[0].inert, false);
});

test('a card that targets a nested or missing detail leaves every authored detail available', () => {
  const outer = cardPanel('outer');
  const inner = cardPanel('inner');
  outer.details[1].children = [inner.box];
  outer.buttons[1].setAttribute('data-op-detail', inner.details[0].id);
  const { warnings } = setupCards([outer, inner]);
  assert.deepEqual(warnings, ['A step links to a missing or ambiguous detail.']);
  assert.equal(outer.box.classList.has('op-card-panel-ready'), false);
  assert.ok(outer.details.every((detail) => !detail.inert));
  assert.equal(inner.box.classList.has('op-card-panel-ready'), true);
});

test('compact cards keep their headed content and build a numbered, searchable selector', () => {
  const markup = `<main class="op-page">
    <div class="op-card-panel" id="cards" data-op-numbered data-op-search>
      <h2>Run notes</h2>
      <section data-op-card><h3>Overview</h3><p>Summary of the run.</p></section>
      <div data-op-card-group>
        <header><h3>Details</h3></header>
        <section data-op-card data-op-number="5" data-op-initial>
          <header><h4>Résumé <span id="motion-tag" class="op-tag" data-op-tip="Vector graphics">SVG</span></h4></header>
          <p>Trace of the run.</p>
        </section>
        <section data-op-card><h4>Last frame</h4><p>The run ends here.</p></section>
      </div>
    </div>
  </main>`;
  const authored = parseHTML(markup);
  const authoredCards = Array.from(authored.querySelectorAll('section[data-op-card]'));
  assert.deepEqual(authoredCards.map(card => card.querySelector('h3, h4').textContent), ['Overview', 'Résumé SVG', 'Last frame']);
  assert.ok(authoredCards.every(card => !card.hasAttribute('hidden') && !card.hasAttribute('inert')));
  assert.equal(authored.querySelector('button'), null);

  const { document, OP, diagnostics } = stagePage(markup, 'file:///site/cards.html', {}, {
    reading: true, modules: ['tooltip', 'detail', 'steps'],
    site: { tags: { classes: { format: { shape: 'square' } }, labels: { svg: 'format' }, glossary: {} } }
  });
  assert.deepEqual(diagnostics, []);
  const box = document.getElementById('cards');
  const list = box.querySelector('.op-step-list');
  const cards = Array.from(box.querySelectorAll('section[data-op-card]'));
  const buttons = Array.from(list.querySelectorAll('button'));
  const group = list.querySelector('.op-step-group');
  const input = box.querySelector('input');
  assert.equal(document.getElementById(list.getAttribute('aria-labelledby')).textContent, 'Run notes');
  assert.equal(document.getElementById(buttons[1].getAttribute('aria-describedby')).textContent, 'Details');
  assert.deepEqual(buttons.map(button => button.getAttribute('data-op-key')), ['overview', 'resume', 'last-frame']);
  assert.deepEqual(buttons.map(button => button.querySelector('.op-step-number').textContent), ['1', '5', '6']);
  assert.equal(buttons[1].querySelector('.op-step-tags').textContent, 'SVG');
  assert.equal(box.querySelectorAll('[id="motion-tag"]').length, 1);
  const tag = buttons[1].querySelector('.op-tag');
  const tagTip = OP._tooltips.snapshot(tag, { importNode: node => node.cloneNode(true) });
  assert.equal(tagTip[0].querySelector('.op-tooltip-body').textContent, 'Vector graphics');
  assert.equal(tag.hasAttribute('tabindex'), false);
  assert.ok(cards.every((card, i) => card.id && buttons[i].getAttribute('aria-controls') === card.id && !card.hidden));
  assert.deepEqual(cards.map(card => card.inert), [true, false, true]);
  assert.ok(cards[1].parentElement.hasAttribute('data-op-card-group'));

  input.value = 'overview';
  input.dispatchEvent(new Event('input'));
  assert.equal(group.classList.contains('op-step-filtered'), true);
  assert.equal(OP._cards.get(box).snapshot().key, 'resume');
  input.value = 'svg';
  input.dispatchEvent(new Event('input'));
  assert.deepEqual(buttons.map(button => button.classList.contains('op-step-filtered')), [true, false, true]);
});

test('authored cards and figure steps pair by key and label their lists without authored IDs', () => {
  const { document, OP, diagnostics } = stagePage(`<main class="op-page">
    <div class="op-card-panel" id="cards">
      <div class="op-step-panel"><div class="op-step-list"><button>Local copy</button></div></div>
      <div class="op-step-details"><div data-op-key="local-copy">Copy details.</div></div>
    </div>
    <div class="op-figure-steps" id="steps">
      <figure id="trace"></figure>
      <div class="op-step-panel">
        <h2>Trace</h2><div class="op-step-list"><button>Start</button><button>Peak</button></div>
      </div>
      <div class="op-step-details"><div data-op-key="peak">Peak details.</div></div>
    </div>
  </main>`, 'file:///site/trace.html', {}, { reading: true, modules: ['detail', 'steps'] });
  assert.deepEqual(diagnostics, []);
  const cards = document.getElementById('cards');
  const card = cards.querySelector('button');
  assert.equal(cards.querySelector('.op-step-list').getAttribute('aria-label'), 'Cards');
  assert.equal(OP._cards.get(cards).snapshot().key, 'local-copy');
  assert.equal(document.getElementById(card.getAttribute('aria-controls')).textContent, 'Copy details.');

  const steps = document.getElementById('steps');
  assert.equal(document.getElementById(steps.querySelector('.op-step-list').getAttribute('aria-labelledby')).textContent, 'Trace');
  const { buttons, notes } = OP._figureSteps.reader(steps);
  assert.equal(buttons[1].getAttribute('aria-describedby'), notes[1].id);
  assert.equal(notes[1].inert, true);
  buttons[1].click();
  assert.equal(notes[1].inert, false);
});

test('grouped tabs warn about derived keys, and duplicate effective keys prevent setup', () => {
  const { document, OP, diagnostics } = stagePage(`<main class="op-page">
    <div class="op-tabs" id="linked" data-op-selection-group="views">
      <div data-op-tab="Short view"></div><div data-op-tab></div>
    </div>
    <div class="op-tabs" id="duplicate">
      <div data-op-tab="Same key"></div><div data-op-tab="Another label" data-op-key="same-key"></div>
    </div>
  </main>`, 'file:///site/tabs.html', {}, { reading: true, modules: ['highlight', 'tabs'] });
  assert.equal(OP._tabs.get('linked').snapshot().key, 'short-view');
  assert.equal(document.getElementById('linked').querySelectorAll('button')[1].textContent, 'Tab 2');
  assert.equal(OP._tabs.get('linked').select('tab-2'), true);
  assert.equal(OP._tabs.get('duplicate'), null);
  assert.ok(diagnostics.some(issue => issue.target.id === 'linked' && issue.message.includes('derived from its label')));
  assert.ok(diagnostics.some(issue => issue.target.id === 'duplicate' && issue.message.includes('unique nonempty key')));
});

test('grouped cards keep one tab list, take their group title as a description, and slide one highlight', () => {
  const panel = cardPanel('runs');
  const [first, second, third] = panel.buttons;
  const heading = element();
  const group = Object.assign(element({}, panel.list), {
    querySelector: (selector) => selector === ':scope > .op-step-group-heading' ? heading : null
  });
  second.parentElement = third.parentElement = group;
  panel.buttons.forEach((button, i) => { button.offsetTop = i * 40; button.childNodes = [{ text: `Card ${i}`, parentNode: button }]; });
  setupCards([panel]);

  assert.equal(group.getAttribute('role'), 'none');
  assert.equal(heading.id, 'runs-heading-group');
  assert.equal(heading.getAttribute('aria-hidden'), 'true');
  assert.equal(first.getAttribute('aria-describedby'), null);
  assert.equal(third.getAttribute('aria-describedby'), heading.id);
  assert.equal(third.getAttribute('aria-controls'), panel.details[2].id);

  const [label, bold] = third.childNodes;
  assert.equal(label.className, 'op-step-label');
  assert.equal(third.childNodes.length, 2);
  assert.deepEqual(label.childNodes.map((node) => node.text), ['Card 2']);
  assert.equal(bold.className, 'op-step-label-bold');
  assert.equal(bold.getAttribute('aria-hidden'), 'true');

  const marker = panel.list.childNodes[0];
  assert.equal(marker.className, 'op-step-indicator');
  assert.equal(marker.style.transform, 'translate(0px, 0px)');
  assert.equal(marker.classList.has('op-step-indicator-glide'), false);
  third.dispatchEvent(new Event('click'));
  assert.equal(marker.style.transform, 'translate(0px, 80px)');
  assert.equal(marker.style.height, '32px');
  assert.equal(marker.classList.has('op-step-indicator-glide'), true);
});

test('numbered cards move tags right and filter by label or tag without changing the selection', () => {
  const panel = cardPanel('notes', { 'data-op-numbered': '', 'data-op-search': 'Find a note' });
  const [first, second, third] = panel.buttons;
  const group = Object.assign(element({}, panel.list), { querySelector: () => null });
  panel.groups = [group];
  third.parentElement = group;
  second.setAttribute('data-op-number', '5');
  [['Outline', 'Navigation'], ['Search', 'Navigation'], ['Theme', 'Display']].forEach(([label, tagText], i) => {
    const button = panel.buttons[i];
    const tag = Object.assign(element(), { text: tagText, parentNode: button });
    button.childNodes = [{ text: label, parentNode: button }, tag];
    button.textContent = `${label} ${tagText}`;
    panel.tags.set(button, [tag]);
  });
  const { focus, focused } = setupCards([panel]);

  const parts = (button) => button.childNodes.map((node) => node.className);
  assert.deepEqual(parts(first), ['op-step-number', 'op-step-label', 'op-step-label-bold', 'op-step-tags']);
  assert.deepEqual(panel.buttons.map((button) => button.childNodes[0].textContent), ['1', '5', '6']);
  assert.equal(first.childNodes[0].getAttribute('aria-hidden'), 'true');
  assert.deepEqual(first.childNodes[1].childNodes.map((node) => node.text), ['Outline']);
  assert.deepEqual(first.childNodes[3].childNodes.map((node) => node.text), ['Navigation']);

  const [search] = panel.panel.childNodes;
  const [input] = search.childNodes;
  const empty = panel.panel.childNodes.at(-1);
  input.focus = () => focus(input);
  assert.equal(input.placeholder, 'Find a note');
  assert.equal(input.getAttribute('aria-label'), 'Find a note');
  const type = (value) => { input.value = value; input.dispatchEvent(new Event('input')); };
  const filtered = () => panel.buttons.map((button) => button.classList.has('op-step-filtered'));
  const marker = panel.list.childNodes[0];

  second.dispatchEvent(new Event('click'));
  type('display');
  assert.deepEqual(filtered(), [true, true, false]);
  assert.equal(group.classList.has('op-step-filtered'), false);
  assert.equal(second.getAttribute('aria-selected'), 'true');
  assert.equal(marker.style.visibility, 'hidden');
  assert.deepEqual(panel.buttons.map((button) => button.tabIndex), [-1, -1, 0]);

  type('nav sea');
  assert.deepEqual(filtered(), [true, false, true]);
  assert.equal(group.classList.has('op-step-filtered'), true);
  assert.equal(marker.style.visibility, '');
  type('missing');
  assert.equal(empty.textContent, 'No matching cards');

  type('navigation');
  assert.equal(empty.textContent, '');
  assert.equal(keydown(input, 'ArrowDown'), true);
  assert.equal(focused(), first);
  keydown(first, 'ArrowDown');
  assert.equal(focused(), second);
  keydown(second, 'ArrowDown');
  assert.equal(focused(), first);
  keydown(first, 'ArrowUp');
  assert.equal(focused(), input);
  assert.equal(keydown(input, 'Escape'), true);
  assert.deepEqual(filtered(), [false, false, false]);
});
