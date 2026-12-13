'use strict';

const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { JSDOM } = require('jsdom');

test('Progress sends pound and kilogram units, displays recorded pounds and opens Labs', async t => {
  const dom = new JSDOM('<main></main>', { runScripts: 'outside-only' });
  t.after(() => dom.window.close());
  const root = dom.window.document.querySelector('main');
  dom.window.eval(readFileSync('member/progress/progress.js', 'utf8'));
  const writes = [];
  let enteredWeight = null;
  const client = {
    from() {
      const query = { select: () => query, eq: () => query, in: () => query,
        not: () => query, order: () => query, limit: async () => ({ data: [] }) };
      return query;
    },
    async rpc(name, payload) {
      if (name === 'get_my_progress_weights') {
        return { data: enteredWeight ? [{ date: '2026-12-11', value: enteredWeight.p_value, unit: enteredWeight.p_unit }] : [] };
      }
      if (name === 'record_my_progress_weight') {
        enteredWeight = payload;
        writes.push({ ...payload });
        return { data: 'weight-id' };
      }
      if (name === 'get_my_progress_labs') {
        return { data: [{ collected_on: '2026-12-11', test_name: 'Synthetic lab', result: 'Negative', unit: null }] };
      }
      return { data: [] };
    }
  };
  const flush = () => new Promise(resolve => setImmediate(resolve));
  dom.window.RVAClientProgress.mount({ root, client, isCurrent: () => true });
  await flush();

  const form = () => root.querySelector('.rva-progress-measurement form');
  form().querySelector('input[type=number]').value = '175';
  form().requestSubmit();
  await flush();
  assert.deepEqual(writes, [{ p_value: 175, p_unit: 'lb' }]);
  assert.match(root.querySelector('.rva-progress-current').textContent, /175 lb/);
  const display = root.querySelector('.rva-progress-weight-unit select');
  display.value = 'kg';
  display.dispatchEvent(new dom.window.Event('change'));
  assert.match(root.querySelector('.rva-progress-current').textContent, /79\.38 kg/);

  const weightUnit = form().querySelectorAll('select')[1];
  weightUnit.value = 'kg';
  weightUnit.dispatchEvent(new dom.window.Event('change'));
  form().querySelector('input[type=number]').value = '75';
  form().requestSubmit();
  await flush();
  assert.deepEqual(writes[1], { p_value: 75, p_unit: 'kg' });
  assert.match(root.querySelector('.rva-progress-current').textContent, /75 kg/);
  assert.ok(Array.from(form().querySelectorAll('option')).some(option => option.textContent === 'VO2 Max'));
  Array.from(root.querySelectorAll('[role=tab]')).find(tab => tab.textContent === 'Labs').click();
  assert.match(root.querySelector('[role=tabpanel]').textContent, /Synthetic labNegative/);
});
