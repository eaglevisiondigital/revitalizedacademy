'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { setImmediate } = require('node:timers/promises');
const { test } = require('node:test');
const { JSDOM } = require('jsdom');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const script = read('member/client-detox.js');
const epoch = '2026-12-08T12:00:00.000Z';
const asRow = ({ p_entry_id, p_kind, p_occurred_at, p_details, p_notes }) => ({
  entry_id: p_entry_id, kind: p_kind, occurred_at: p_occurred_at, details: p_details, notes: p_notes,
});

function fixture(t, { initial = [], beforeWrite, beforeRead } = {}) {
  const { window } = new JSDOM('<main></main>', { url: 'https://preview.example.invalid/', runScripts: 'outside-only' });
  t.after(() => window.close());
  const { document } = window;
  const root = document.querySelector('main');
  const stored = [...initial];
  const writes = [];
  const reads = [];
  let active = true;
  const client = {
    async rpc(name, input) {
      if (name === 'get_my_wave2_symptom_history') {
        reads.push(input);
        const override = beforeRead?.(input);
        if (override) return override;
        const rows = stored.filter(row => !input.p_kind || row.kind === input.p_kind);
        const start = input.p_before_id ? rows.findIndex(row => row.entry_id === input.p_before_id) + 1 : 0;
        return { data: rows.slice(start, start + 31) };
      }
      assert.equal(name, 'save_my_wave2_symptom_entry');
      writes.push(input);
      if (!stored.some(row => row.entry_id === input.p_entry_id)) stored.unshift(asRow(input));
      const override = beforeWrite?.(input, writes.length);
      return override || { data: input.p_entry_id };
    },
  };
  window.eval(script);
  const dispose = window.RVAClientDetox.mount({ root, client, isCurrent: () => active, usesPageHeader: true });
  const form = document.querySelector('form');
  const field = name => root.querySelector(`[name="${name}"]`);
  const change = (name, value) => {
    field(name).value = value;
    field(name).dispatchEvent(new window.Event('change', { bubbles: true }));
  };
  const submit = () => {
    form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
    return setImmediate();
  };
  return { root, field, change, submit, stored, writes, reads, end: () => { active = false; dispose(); } };
}

test('the client Progress path loads the private Detox & Symptoms module', () => {
  const index = read('member/app/index.html');
  const navigation = read('member/app/client-home.js');
  const progress = read('member/client-progress.js');
  const manifest = JSON.parse(read('config/public-files.json'));
  assert.match(index, /href="\/member\/client-detox\.css"/);
  assert.match(index, /src="\/member\/client-detox\.js"/);
  assert.match(navigation, /detox: window\.RVAClientDetox/);
  assert.match(progress, /detox\.href = '\/member\/app\/#detox'/);
  assert.ok(manifest.includes('member/client-detox.js') && manifest.includes('member/client-detox.css'));
});

test('all six kinds save structured entries and render their history as text', async t => {
  const { root, field, change, submit, writes } = fixture(t);
  await setImmediate();
  assert.match(root.textContent, /No entries in this view/);
  const cases = [
    ['bowel_movement', { stool_type: '0' }, { stool_type: 0 }, 'Unsure'],
    ['urination', { appearance: 'pale_yellow' }, { appearance: 'pale_yellow' }, 'Pale yellow'],
    ['inflammation_sign', { name: 'Right knee swelling', severity: '2' }, { name: 'Right knee swelling', severity: 2 }, 'Right knee swelling · Severity 2/5'],
    ['symptom', { name: '<img src=x> Headache', severity: '3' }, { name: '<img src=x> Headache', severity: 3 }, '<img src=x> Headache · Severity 3/5'],
    ['hydration', { amount: '12.5', unit: 'fl_oz' }, { amount: 12.5, unit: 'fl_oz' }, '12.5 fl oz'],
    ['supplement', { name: 'Synthetic supplement', amount: '1.5', unit: 'scoop' }, { name: 'Synthetic supplement', amount: 1.5, unit: 'scoop' }, 'Synthetic supplement · 1.5 scoops'],
  ];
  for (const [kind, values, expected, display] of cases) {
    change('kind', kind);
    for (const [name, value] of Object.entries(values)) field(name).value = value;
    field('occurred_at').value = '2026-12-08T12:00';
    field('notes').value = '  <script>private note</script>  ';
    await submit();
    assert.equal(writes.at(-1).p_kind, kind);
    assert.deepEqual(JSON.parse(JSON.stringify(writes.at(-1).p_details)), expected);
    assert.equal(writes.at(-1).p_occurred_at, new Date('2026-12-08T12:00').toISOString());
    assert.equal(writes.at(-1).p_notes, '<script>private note</script>');
    assert.ok(root.querySelector('.rva-detox-entries li')?.textContent.includes(display));
    assert.match(root.textContent, /Entry saved/);
    assert.equal(field('notes').value, '');
  }
  assert.equal(root.querySelectorAll('.rva-detox-entries li').length, 6);
  assert.equal(root.querySelector('img, script'), null);
  change('history_kind', 'hydration');
  await setImmediate();
  assert.equal(root.querySelectorAll('.rva-detox-entries li').length, 1);
  assert.match(root.querySelector('.rva-detox-entries').textContent, /12\.5 fl oz/);
});

test('supports unmeasured supplements and rejects a half-entered dose', async t => {
  const { root, field, change, submit, writes } = fixture(t);
  change('kind', 'supplement');
  field('name').value = 'Synthetic supplement';
  field('amount').value = '20';
  await submit();
  assert.equal(writes.length, 0);
  assert.match(root.querySelector('form [role=status]').textContent, /both the dose amount and its unit/);
  field('amount').value = '';
  await submit();
  assert.equal(writes.length, 1);
  assert.equal(JSON.stringify(writes[0].p_details), '{"name":"Synthetic supplement"}');
});

test('reuses the entry identifier after an uncertain save and confirms one history row', async t => {
  const { root, field, change, submit, writes, stored } = fixture(t, {
    beforeWrite: (_input, attempt) => attempt === 1 ? { error: { status: 503 } } : undefined,
  });
  change('kind', 'hydration');
  field('amount').value = '250';
  await submit();
  assert.match(root.textContent, /could not be confirmed/);
  assert.equal(field('amount').value, '250');
  await submit();
  assert.equal(writes[0].p_entry_id, writes[1].p_entry_id);
  assert.equal(stored.length, 1);
  assert.equal(root.querySelectorAll('.rva-detox-entries li').length, 1);
});

test('history paginates by both cursor fields and changing category resets pagination', async t => {
  const initial = Array.from({ length: 33 }, (_, index) => ({
    entry_id: String(index), kind: 'hydration', occurred_at: epoch, details: { amount: 250, unit: 'ml' },
  }));
  const { root, change, reads } = fixture(t, { initial });
  await setImmediate();
  const older = root.querySelector('.rva-detox-secondary');
  assert.equal(root.querySelectorAll('li').length, 30);
  older.click();
  await setImmediate();
  assert.equal(reads.at(-1).p_before_at, epoch);
  assert.equal(reads.at(-1).p_before_id, '29');
  assert.equal(root.querySelectorAll('li').length, 33);
  assert.equal(older.hidden, true);
  change('history_kind', 'symptom');
  await setImmediate();
  assert.equal(reads.at(-1).p_before_id, null);
  assert.equal(root.querySelectorAll('li').length, 0);
});

test('a disposed module ignores a response after a route or account change', async t => {
  let resolve;
  const { root, end } = fixture(t, { beforeRead: () => new Promise(respond => { resolve = respond; }) });
  end();
  resolve({ data: [{ entry_id: '1', kind: 'symptom', occurred_at: epoch, details: { name: 'Private symptom', severity: 2 } }] });
  await setImmediate();
  assert.equal(root.textContent, '');
});
