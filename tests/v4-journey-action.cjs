// Exercise the actual Action Center. The staff client and the link issuer are local doubles.
const assert = require('node:assert/strict');
const { readFileSync, writeFileSync } = require('node:fs');
const { after, test } = require('node:test');
const { JSDOM } = require('jsdom');

const uuid = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const appOrigin = 'https://revitalizedacademy.com';
const url = appOrigin + '/journey/?token=' + 'a'.repeat(64);
const receipt = {journey_link_id: uuid(1), report_id: uuid(41), version: 3};
const tick = () => new Promise(resolve => setImmediate(resolve));
const file = 'portal/portal-action-center.js';
const source = readFileSync(file, 'utf8');
// Run through the same overlay that preserves deployed finance permissions.
const script = require('../scripts/release-338-portal.cjs').get(file)(source, source);

// Save the exact inserts from the two separate UI flows for the database test.
const captures = {};
function capture(channel, inserts, message) {
  assert.equal(inserts.length, 1);
  const [action] = inserts;
  assert.equal(action.action_type, channel);
  assert.equal(action.status, channel === 'email' ? 'assigned' : 'in_progress');
  assert.equal(action.template_id, channel === 'email' ? null : uuid(91));
  assert.equal(action.body, message + '\n' + url);
  assert.deepEqual(action.metadata, receipt);
  assert.equal(action.contact_id, uuid(11));
  assert.equal(action.journey_id, uuid(21));
  assert.equal(action.journey_step_id, uuid(51));
  assert.equal(action.created_by, uuid(71));
  assert.equal(action.assigned_to, uuid(71));
  captures[channel] = action;
}

after(() => {
  if (!process.env.JOURNEY_ACTION) return;
  assert.ok(captures.email && captures.sms && captures.review, 'Capture both actions before writing the fixture');
  writeFileSync(process.env.JOURNEY_ACTION, JSON.stringify(captures) + '\n', {mode:0o600});
});

async function open(t, {step = 'report_send', status = 'approved', version = 3, link, templates = []} = {}) {
  const {window} = new JSDOM(readFileSync('portal/index.html', 'utf8'), {runScripts: 'outside-only'});
  t.after(() => window.close());
  const doc = window.document, el = id => doc.getElementById(id);
  const inserts = [], updates = [], calls = [];
  const binding = {contact_id:uuid(11), journey_id:uuid(21)};
  const report = {...binding, id:uuid(41), status, journey_lead_version:version};
  const rows = {
    admin_contact_journey_summary: {...binding, current_step_key:step},
    contact_journey_steps: {id:uuid(51), journey_id:uuid(21), step_key:step, name:'Send approved report'},
    journey_action_templates: templates,
    journey_step_actions: [], vitality_reports:report,
  };
  const client = {
    functions: {async invoke(name, {body}) {
      calls.push({name, ...body});
      return {data: await (link ? link() : {url, link_id:uuid(1)})};
    }},
    from(table) {
      const filters = {};
      let insert, update;
      const result = () => ({data:structuredClone(rows[table] ?? null)});
      const q = {
        then:resolve => resolve(result()), maybeSingle:async () => result(),
        eq(key, value) { filters[key] = value; return q; },
        insert(value) { insert = structuredClone(value); return q; },
        update(value) { update = structuredClone(value); return q; },
        async single() {
          if (table === 'journey_step_actions' && insert) {
            inserts.push(insert);
            return {data:{...insert, id:uuid(61)}};
          }
          if (table === 'vitality_reports' && update) {
            updates.push({filters, update});
            if (Object.keys(filters).some(k => filters[k] !== report[k])) return {error:{code:'PGRST116'}};
            Object.assign(report, update);
            return result();
          }
          throw Error('Unexpected write');
        }
      };
      for (const method of ['select','order','limit','in']) q[method] = () => q;
      return q;
    }
  };
  window.RVA_ENV = {appOrigin};
  window.RA_PORTAL = {
    authClient:client, titleCase:text => text, currentUserId:() => uuid(71),
    staffDirectory:() => [{user_id:uuid(71), display_name:'Fictional Staff', role:'coach'}],
    logActivity:async () => {}, loadDashboard:async () => {}, openContact:async () => {},
  };
  window.eval(script);
  const show = (id = uuid(11)) => {
    const contact = {id, email:'fiction@example.invalid', phone:'5550100'};
    doc.dispatchEvent(new window.CustomEvent('ra:contact-opened', {detail:{contact, contactId:id}}));
    el('journey-action-center').click();
    return tick();
  };
  await show();
  return {el, calls, report, inserts, updates, show, window};
}

test('Assign Action captures the exact issued link and version for a fictional lead', async t => {
  const {el, calls, inserts} = await open(t);
  assert.deepEqual(calls, [{name:'journey-link', action:'create_link', contact_id:uuid(11), journey_id:uuid(21)}]);
  assert.match(el('report-file-state').textContent, /V4 next steps, version 3/);
  assert.equal(el('action-center-type').value, 'email');
  assert.equal(el('action-center-body').value, 'Your next steps\n' + url);
  el('action-center-assign').click();
  await tick();
  capture('email', inserts, 'Your next steps');
});

test('Do Now opens only the local text composer with the saved link. Metadata has no bearer token', async t => {
  const templates = [{id:uuid(91), action_type:'sms', name:'Steps', body:'Open your next steps\n{{journey_link}}'}];
  const {el, calls, inserts, window} = await open(t, {templates});
  assert.deepEqual(calls, [{name:'journey-link', action:'create_link', contact_id:uuid(11), journey_id:uuid(21)}]);
  assert.equal(el('action-center-type').value, 'sms');
  assert.equal(el('action-center-body').value, 'Open your next steps\n' + url);
  let draft;
  window.document.addEventListener('ra:open-text-composer', event => { draft = event.detail; });
  el('action-center-do-now').click();
  await tick();
  assert.deepEqual(structuredClone(draft), {body:'Open your next steps\n' + url,
    step_key:'report_send', journey_id:uuid(21), journey_action_id:uuid(61)});
  capture('sms', inserts, 'Open your next steps');
});

test('Removed, edited, duplicated or embedded links never reach the send workflow', async t => {
  const {el, inserts} = await open(t);
  for (const changed of ['', url + 'a', url + '&includePlan=true', 'prefix' + url, url + '\n' + url,
    url + ' ' + url.replace(/a{64}/, 'b'.repeat(64))]) {
    el('action-center-body').value = changed;
    el('action-center-assign').click();
    await tick();
    assert.match(el('action-center-status').textContent, /exact secure Journey link/);
    assert.equal(inserts.length, 0);
  }
});

for (const step of ['report_review', 'report_send']) {
  test(step + ' requires version-specific staff approval and no PDF for V4', async t => {
    const {el, updates, calls} = await open(t, {step, status:'in_review'});
    assert.equal(el('report-file').disabled, true);
    assert.equal(el('report-preview').disabled, true);
    assert.equal(el('report-status').querySelector('[value="sent"]').disabled, true);
    assert.equal(calls.length, 0);
    if (step === 'report_send') assert.equal(el('action-center-assign').disabled, true);
    el('report-approve').click();
    await tick();
    assert.deepEqual(updates[0].filters, {id:uuid(41), journey_lead_version:3});
    assert.equal(updates[0].update.status, 'approved');
    assert.equal(updates[0].update.approved_by, uuid(71));
    if (step === 'report_review') captures.review = updates[0];
  });
}

test('A newer version arriving before staff approval prevents the stale write', async t => {
  const {el, report} = await open(t, {step:'report_review', status:'in_review'});
  report.journey_lead_version++;
  el('report-approve').click();
  await tick();
  assert.equal(report.status, 'in_review');
  assert.match(el('report-status-message').textContent, /report changed/);
});

test('A late issued link cannot replace a new link after the contact is reopened', async t => {
  const pending = Promise.withResolvers();
  let first = true;
  const link = () => {
    if (first) { first = false; return pending.promise; }
    return {url, link_id:uuid(1)};
  };
  const {el, show, inserts} = await open(t, {link});
  assert.equal(el('action-center-assign').disabled, true);
  await show();
  pending.resolve({url:url.replace(/a{64}/, 'b'.repeat(64)), link_id:uuid(2)});
  await tick();
  assert.equal(el('action-center-link').value, url);
  el('action-center-assign').click();
  await tick();
  assert.deepEqual(inserts[0].metadata, receipt);
  await show(uuid(12));
  assert.equal(el('action-center-link').value, '');
  assert.equal(el('action-center-assign').disabled, true);
});

test('An untrusted issuer response fails closed', async t => {
  const {el, inserts} = await open(t, {link:() => ({url:url.replace(appOrigin, 'https://example.invalid'), link_id:uuid(1)})});
  assert.match(el('action-center-status').textContent, /invalid/);
  assert.equal(el('action-center-assign').disabled, true);
  assert.equal(el('action-center-do-now').disabled, true);
  assert.equal(inserts.length, 0);
});

test('Legacy approval still requires its uploaded PDF', async t => {
  const {el, updates} = await open(t, {step:'report_review', status:'in_review', version:null});
  assert.equal(el('report-file').disabled, false);
  el('report-approve').click();
  await tick();
  assert.match(el('report-status-message').textContent, /Upload the final report PDF/);
  assert.equal(updates.length, 0);
});
