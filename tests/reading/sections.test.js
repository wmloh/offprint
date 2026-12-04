const test = require('node:test');
const assert = require('node:assert/strict');
const { element, page } = require('../support/offline-page');

test('section lines use nested group mappings, page roles, and section role overrides', async () => {
  const site = { sectionColors: { default: 'gray', roles: { overview: 'brown' } }, pages: [{
    title: 'Reports', sectionColors: { default: 'purple', roles: { data: 'blue', procedure: 'orange' } }, pages: [{
      title: 'Experiments', sectionColors: { default: {}, roles: { procedure: 'green', data: {} } }, pages: [
        { path: 'pages/chapter.html', sectionRole: ' Data ' }, 'summary.html'
      ]
    }]
  }] };
  const p = page({ nested: true, site, config: { profile: 'none', features: { base: true, sections: false } },
    globals: { getComputedStyle: node => ({ display: 'block', getPropertyValue: name => node.style.getPropertyValue(name) }) } });
  const main = p.body.appendChild(element('main'));
  const query = p.document.querySelector.bind(p.document);
  p.document.querySelector = selector => selector === '.op-page:not(.op-bubble-body)' ? main : query(selector);
  const roles = [null, 'procedure', 'overview', 'unmapped'];
  const headings = roles.map((role, index) => {
    const heading = main.appendChild(element('h2'));
    if (role) heading.setAttribute('data-op-section-role', role);
    heading.setAttribute('data-op-color', 'red');
    heading.getBoundingClientRect = () => ({ left: 100, width: 100, top: index * 60, bottom: index * 60 + 20 });
    const block = main.appendChild(element('p'));
    block.getBoundingClientRect = () => ({ left: 100, width: 100, top: index * 60 + 20, bottom: index * 60 + 50 });
    return heading;
  });
  await p.start();
  const color = node => node.style.getPropertyValue('--op-section-color');
  const expected = ['blue', 'green', 'brown', 'blue'].map(name => `var(--op-${name})`);
  assert.equal(p.OP._site.order[1].sectionColors.default, 'purple');
  assert.equal(p.OP._boot.enabled('sections'), true);
  assert.deepEqual(headings.map(color), expected);
  const lines = main.lastChild.children;
  assert.deepEqual(lines.map(color), expected);
  assert.deepEqual(lines.map(line => line.style.height), ['50px', '50px', '50px', '50px']);
  assert.equal(main.lastChild.getAttribute('aria-hidden'), 'true');
});

test('line placement uses the gutter on either side of the numbered rail', async () => {
  const p = page();
  await p.start();
  const left = p.OP._reading.sectionLineLeft;
  assert.equal(left(100, 14, 2, null), 85);
  assert.equal(left(100, 14, 2, { left: 10, right: 82 }), 90);
  assert.equal(left(100, 14, 2, { left: 10, right: 110 }), 4);
});
