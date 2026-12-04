const test = require('node:test');
const assert = require('node:assert/strict');
const { Node, setup } = require('../support/mounted-chart');

function markup(spec, rows, type = '') {
  const host = new Node('div');
  host.setAttribute('data-op-chart', type);
  const script = host.appendChild(new Node('script'));
  script.setAttribute('type', 'application/json');
  script.textContent = JSON.stringify(spec);
  const table = host.appendChild(new Node('table'));
  rows.forEach((values, i) => {
    const row = table.appendChild(new Node('tr'));
    values.forEach(value => {
      const cell = row.appendChild(new Node(i === 0 ? 'th' : 'td'));
      const [label, attrs] = Array.isArray(value) ? value : [value, {}];
      cell.textContent = label;
      Object.entries(attrs).forEach(([name, value]) => cell.setAttribute('data-op-' + name, value));
    });
  });
  return { host, table };
}

test('option-only charts use table values, keys and gaps with a UTC time axis', () => {
  const { chart, warnings } = setup();
  const { host, table } = markup({ x: { type: 'time' }, y: 'Latency', height: 190 }, [
    ['Reading date', ['P95', { key: 'tail', color: 'blue' }]],
    ['2024-02-28', ['1,200 ms', { value: '1200', key: 'start' }]],
    ['2024-02-29', ['Unavailable', { value: '' }]],
    [['March 1', { value: '2024-03-01' }], '350']
  ]);
  const model = chart.mount(host).model();
  assert.equal(model.x.label, 'Reading date');
  assert.equal(model.x.time, true);
  assert.equal(model.y.label, 'Latency');
  assert.equal(model.height, 190);
  assert.equal(model.series[0].key, 'tail');
  assert.equal(model.series[0].color, 'blue');
  assert.deepEqual(Array.from(model.series[0].points, p => [p.x, p.y, p.key]), [
    [Date.UTC(2024, 1, 28), 1200, 'start'], [Date.UTC(2024, 2, 1), 350, null]
  ]);
  assert.deepEqual(Array.from(model.series[0].missing), [Date.UTC(2024, 1, 29)]);
  assert.equal(host.querySelector('table'), table);
  assert.deepEqual(warnings, []);
});

test('a first-cell marker applies to its category, and a spec can override the table markers', () => {
  const { chart } = setup();
  const rows = [['Area', 'Count'], [['New name', { marked: '', value: 'New' }], '4'], ['Old', '7']];
  for (const [spec, result] of [[{ type: 'bar' }, ['New']], [{ type: 'bar', markedCategories: ['Old'] }, ['Old']]]) {
    const model = chart.mount(markup(spec, rows).host).model();
    assert.deepEqual(Array.from(model.categories), ['New', 'Old']);
    assert.deepEqual(Array.from(model.markedCategories), result);
  }
});

test('explicit data stays active and reports just the first differing table cell', () => {
  const { chart, warnings } = setup();
  const spec = { x: { type: 'time' }, series: [
    { key: 'passed', data: [['2026-01-01T00:00Z', 1200], ['2026-01-02T00:00Z', 8]] },
    { key: 'failed', data: [['2026-01-01T00:00Z', 2], ['2026-01-02T00:00Z', 4]] }
  ] };
  const rows = [['Day', ['Passes', { key: 'passed' }], ['Failures', { key: 'failed' }]],
    ['2026-01-01', ['1.2 thousand', { value: '1200' }], '2'], ['2026-01-02', '9', '10']];
  const api = chart.mount(markup(spec, rows).host);
  assert.equal(api.model().series[0].points[1].y, 8);
  assert.deepEqual(warnings, ['Chart fallback table differs from the chart data at row 3, column 2 (Passes): "9" should be 8.']);
});

test('an add-on uses its table reader with the resolved spec type and retains options', () => {
  const { chart, warnings } = setup({ modules: ['chart-heatmap', 'chart-grid'] });
  const rows = [['Day', 'AM', 'PM'], ['Monday', ['Two', { value: '2', key: 'first' }], ['Unavailable', { value: '' }]]];
  const heatmap = chart.mount(markup({ type: 'heatmap', y: 'Weekday', scale: { max: 10 } }, rows).host).model();
  assert.equal(heatmap.heatmap.rowLabel, 'Weekday');
  assert.equal(heatmap.heatmap.scale.hi, 10);
  assert.deepEqual(Array.from(heatmap.heatmap.z[0]), [2, null]);
  assert.equal(heatmap.series[0].points[0].key, 'first');
  const grid = chart.mount(markup({ totals: 'rows' }, rows, 'grid').host).model();
  assert.equal(grid.grid.totals, 'rows');
  assert.deepEqual(Array.from(grid.grid.values[0]), [2, null]);
  assert.deepEqual(warnings, []);
  chart.mount(markup({ type: 'heatmap', rows: ['Monday'], columns: ['AM', 'PM'], z: [[3, null]] }, rows).host);
  assert.deepEqual(warnings, ['Chart fallback table differs from the chart data at row 2, column 2 (AM): "2" should be 3.']);
});
