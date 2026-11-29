import { PGlite } from './pglite/index.js';
import { deliverNext, syntheticResend } from './delivery.mjs';
import { foundationDocument } from './documents.mjs';

const contact = '00000000-0000-4000-8000-000000000001';
const manager = '00000000-0000-4000-8000-000000000002';
const viewer = '00000000-0000-4000-8000-000000000003';
const pendingCoach = '00000000-0000-4000-8000-000000000004';
const actors = { manager, viewer, pendingCoach };
const outbox = syntheticResend();
const el = id => document.getElementById(id);
const workbench = el('workbench');
const form = el('invoice-form');
const filters = el('filters');
const role = el('staff-role');
const message = el('status');
const rows = el('invoice-rows');
let db;
let busy = false;

async function fetchText(path) {
  const response = await fetch(path);
  if (!response.ok) throw new Error('Could not load preview fixtures');
  return response.text();
}

async function staff(statement, params) {
  return db.transaction(async tx => {
    await tx.exec('set local role authenticated');
    await tx.query("select set_config('request.jwt.claim.sub', $1, true)", [actors[role.value]]);
    return (await tx.query(statement, params)).rows;
  });
}

function button(label, action) {
  const control = document.createElement('button');
  control.type = 'button';
  control.textContent = label;
  control.addEventListener('click', action);
  return control;
}

function download(invoice, kind) {
  const { documentNumber, content } = foundationDocument(invoice, kind);
  const file = new Blob([content], { type: 'application/pdf' });
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.download = documentNumber + '.pdf';
  link.href = url;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function render(invoices) {
  rows.replaceChildren();
  for (const invoice of invoices) {
    const row = rows.insertRow();
    const code = 'RVA-I-' + String(invoice.number).padStart(6, '0');
    row.insertCell().textContent = code;
    row.insertCell().textContent = invoice.country + ' · ' + invoice.region;
    row.insertCell().textContent = invoice.currency + ' ' + (invoice.amount_cents / 100).toFixed(2);
    row.insertCell().textContent = invoice.mid_tag;
    row.insertCell().textContent = invoice.status;
    const actions = row.insertCell();
    actions.className = 'row-actions';
    actions.append(button('Invoice PDF', () => download(invoice, 'invoice')));
    if (invoice.receipt_number) actions.append(button('Receipt PDF', () => download(invoice, 'receipt')));
    if (role.value === 'manager') {
      actions.append(button('Queue invoice', () => action(invoice, 'send', 'Invoice queued in the test outbox.')));
      if (invoice.source === 'staff' && invoice.status === 'pending') {
        actions.append(button('Record payment', () => action(invoice, 'mark-paid', 'Fictional payment recorded and receipt queued.')));
      }
    }
  }
  el('empty').hidden = invoices.length > 0;
}

async function refresh() {
  const values = [...filters.querySelectorAll('select')].map(control => control.value || null);
  const invoices = await staff('select * from foundation_preview.staff_reconcile($1,$2,$3,$4,$5,$6)',
    [contact, ...values, null]);
  render(invoices);
}

async function run(operation, success = '') {
  if (!db || busy) return;
  busy = true;
  workbench.disabled = true;
  message.textContent = 'Updating preview…';
  try {
    await operation();
    message.textContent = typeof success === 'function' ? success() : success;
  } catch (error) {
    message.textContent = ({
      finance_access_required: 'This fictional staff role cannot access Finance.',
      country_or_region_unavailable: 'This market or region is unavailable.',
      billing_reference_conflict: 'This invoice reference was already used with different details.'
    })[error.message] || 'The preview could not complete this operation.';
  } finally {
    workbench.disabled = false;
    busy = false;
  }
}

function action(invoice, operation, response) {
  return run(async () => {
    await staff('select * from foundation_preview.staff_action($1,$2)', [invoice.id, operation]);
    await refresh();
  }, response);
}

async function boot() {
  const [platform, schema] = await Promise.all([fetchText('platform.sql'), fetchText('schema.sql')]);
  const base = await PGlite.create('memory://');
  await base.exec('create database rva_foundation_preview');
  const loadDataDir = await base.dumpDataDir('none');
  await base.close();

  db = await PGlite.create({ loadDataDir, database: 'rva_foundation_preview' });
  await db.exec(platform);
  await db.exec(schema);
  await db.query('insert into public.contacts values ($1)', [contact]);
  await db.query(`insert into public.staff_access values
    ($1,'active','admin','complete'), ($2,'active','admin','complete'), ($3,'active','coach','pending')`,
    [manager, viewer, pendingCoach]);
  await db.query(`insert into private.preview_permissions values
    ($1,'finance.manage',$4), ($1,'finance.view',$4), ($2,'finance.view',$4),
    ($3,'finance.manage',$4), ($3,'finance.view',$4)`, [manager, viewer, pendingCoach, contact]);

  for (const [country, region, currency, status] of [['US', 'NY', 'USD', 'pending'], ['CA', 'ON', 'CAD', 'settled']]) {
    await db.query('select * from foundation_preview.synthetic_event($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)',
      [contact, crypto.randomUUID(), country, region, 'sample-' + country.toLowerCase() + '@example.invalid',
        'example-' + country, 'txn-' + country, status, currency, 8900, 'SYNTHETIC-' + country]);
  }
  await refresh();
  workbench.disabled = false;
  message.textContent = 'Ready. Refreshing the page resets the fictional records.';
}

form.addEventListener('submit', event => {
  event.preventDefault();
  const market = el('market').value;
  const recipient = el('recipient').value;
  const [country, region] = market.split('-');
  const reference = crypto.randomUUID();
  run(async () => {
    const [invoice] = await staff('select * from foundation_preview.staff_create($1,$2,$3,$4,$5)',
      [contact, reference, country, region, recipient]);
    el('last-invoice').textContent = 'RVA-I-' + String(invoice.number).padStart(6, '0');
    await refresh();
  }, 'Fictional invoice created.');
});

filters.addEventListener('change', () => run(refresh));
role.addEventListener('change', () => run(async () => {
  form.hidden = role.value !== 'manager';
  el('outbox').hidden = role.value !== 'manager';
  rows.replaceChildren();
  el('empty').hidden = true;
  await refresh();
}));
el('outbox').addEventListener('click', () => run(async () => {
  while (await deliverNext(db, outbox)) { /* Drain the browser-only outbox. */ }
  el('outbox-count').textContent = String(outbox.messages.size);
}, () => outbox.messages.size + ' fictional PDF deliveries captured in this tab.'));

boot().catch(error => {
  console.error(error);
  message.textContent = 'The browser could not start the synthetic invoice database.';
});
