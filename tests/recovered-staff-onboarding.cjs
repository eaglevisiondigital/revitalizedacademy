const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { JSDOM, VirtualConsole } = require('jsdom');

const repository = path.resolve(__dirname, '..');
const configuredRecovery = process.env.RVA_RECOVERED_STATIC_DIR || process.env.RVA_LOCKED_STATIC_DIR;
const recovered = path.resolve(configuredRecovery || path.join(repository, 'recovered-production-dist'));
const useHistory = !configuredRecovery && !fs.existsSync(recovered);
const locked = require('../config/locked-deploy-6b08f18e7db6bef5873e5d1e.json');
const recoveryCommit = 'bb35770b986bfd8a01601103818adabda407f8ca';
const replacements = [
  ['Your NDA is signed. Access remains restricted until Justyn approves your role and permissions.',
    'Your NDA is signed. Workspace access is checked separately. Contact an Owner if your workspace is still unavailable.'],
  ["NDA signed. Access remains restricted pending Justyn's approval.",
    'NDA signed. Workspace access is checked separately. Contact an Owner if your workspace is still unavailable.'],
  ['Review and sign your NDA. Access remains restricted until Justyn approves your role and permissions.',
    'Review and sign your NDA. Workspace access is checked separately. Contact an Owner if your workspace is still unavailable.'],
];

// This suite consumes only three Portal assets. The recovery commit preserved
// the HTML and core verbatim and changed three phrases in the NDA controller.
// Undo just those edits in memory, then verify every byte against the archive.
function readRecovered(file) {
  let bytes;
  if (useHistory) {
    bytes = execFileSync('git', ['cat-file', 'blob', recoveryCommit + ':' + file], { cwd: repository });
    if (file === 'portal/portal-staff-onboarding.js') {
      let text = bytes.toString('utf8');
      for (const [before, after] of replacements) {
        assert.equal(text.split(after).length - 1, 1);
        text = text.replace(after, before);
      }
      bytes = Buffer.from(text);
    }
  } else {
    bytes = fs.readFileSync(path.join(recovered, file));
  }
  const entry = locked.files.find(row => row.path === file);
  assert.equal(bytes.length, entry.bytes, file);
  assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'), entry.sha256, file);
  return bytes.toString('utf8');
}

const html = readRecovered('portal/index.html');
const core = readRecovered('portal/portal.js');
const original = readRecovered('portal/portal-staff-onboarding.js');
const candidate = fs.readFileSync(path.join(repository, 'portal/portal-staff-onboarding.js'), 'utf8');
const flush = async () => {
  for (let i = 0; i < 3; i += 1) await new Promise(resolve => setImmediate(resolve));
};

function harness(t, { staff = null, agreementStatus = 'pending', deferAgreements = false } = {}) {
  const errors = [];
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('error', (...args) => errors.push(args.map(String).join(' ')));
  virtualConsole.on('jsdomError', error => {
    if (!/navigation/i.test(error.message)) errors.push(error.message);
  });
  const dom = new JSDOM(html, {
    url: 'https://revitalizedacademy.com/portal/', runScripts: 'outside-only', virtualConsole,
  });
  const w = dom.window;
  t.after(() => w.close());
  const listeners = new Set();
  const reads = new Map();
  const calls = [];
  const pendingReads = [];
  let user = 'synthetic-reviewer';
  let status = agreementStatus;
  let holdReads = deferAgreements;
  let signOuts = 0;
  const agreement = () => ({
    staff_agreement_id: 'synthetic-agreement', required: true, status,
    name: 'Synthetic required NDA', template_version: 1,
    content_text: 'Synthetic agreement text for session-guard verification.',
  });
  const session = () => user ? { access_token: 'synthetic-token', user: { id: user, user_metadata: {} } } : null;
  function emit(event, nextUser) {
    user = nextUser;
    for (const listener of [...listeners]) listener(event, session());
  }
  function dataFor(table) {
    if (table === 'my_staff_agreements') return [agreement()];
    if (table === 'staff_directory') return staff ? [{ user_id: user, ...staff }] : [];
    if (table === 'admin_dashboard_metrics') return {};
    return [];
  }
  const client = {
    from(table) {
      reads.set(table, (reads.get(table) || 0) + 1);
      const chain = {};
      for (const method of ['select', 'eq', 'in', 'order', 'limit', 'single', 'maybeSingle']) {
        chain[method] = () => chain;
      }
      chain.then = (resolve, reject) => {
        const result = { data: dataFor(table), error: null };
        if (holdReads && table === 'my_staff_agreements') {
          return new Promise(done => pendingReads.push(() => done(result))).then(resolve, reject);
        }
        return Promise.resolve(result).then(resolve, reject);
      };
      return chain;
    },
    async rpc(name) {
      calls.push({ rpc: name });
      assert.equal(name, 'get_my_staff_access');
      return { data: staff, error: null };
    },
    functions: {
      async invoke(name, options) {
        assert.equal(name, 'staff-agreement-sign');
        const body = JSON.parse(JSON.stringify(options.body));
        calls.push({ function: name, body });
        if (body.action === 'sign') status = 'signed';
        return { data: { ok: true }, error: null };
      },
    },
    auth: {
      getSession: async () => ({ data: { session: session() }, error: null }),
      getUser: async () => ({ data: { user: session()?.user || null }, error: null }),
      onAuthStateChange(listener) {
        listeners.add(listener);
        return { data: { subscription: { unsubscribe: () => listeners.delete(listener) } } };
      },
      async signOut() {
        signOuts += 1;
        emit('SIGNED_OUT', null);
        return { error: null };
      },
      stopAutoRefresh() {},
    },
  };
  // The actual recovered core supplies session guards. No live requests or Office module is loaded.
  w.fetch = async () => { throw new Error('Unexpected network request in synthetic onboarding test.'); };
  w.supabase = { createClient: () => client };
  w.eval(core);
  w.eval(candidate);
  return {
    w, errors, reads, calls, pendingReads,
    el: id => w.document.getElementById(id),
    emit,
    signOuts: () => signOuts,
    resolveReads() {
      holdReads = false;
      for (const resolve of pendingReads.splice(0)) resolve();
    },
  };
}

const activeStaff = {
  status: 'active', display_name: 'Synthetic Coach', role: 'coach',
  contact_scope: 'assigned', onboarding_status: 'pending',
};

function assertNeutral(text) {
  assert.match(text, /Workspace access is checked separately\./);
  assert.match(text, /Contact an Owner if your workspace is still unavailable\./);
  assert.doesNotMatch(text, /Justyn|until .*approves|pending .*approval/i);
}

test('the legacy NDA-only controller preserves its reviewed approval copy and behavior', t => {
  t.diagnostic('Verified all three Portal inputs against the locked manifest using ' +
    (useHistory ? 'pinned Git history' : 'the supplied snapshot'));
  assert.equal(crypto.createHash('sha256').update(original).digest('hex'),
    'd4eb740611e2ca00abd4f20edd811f6bdf22156e43874db8cda70d5a4d08181e');
  let expected = original;
  for (const [before, after] of replacements) {
    assert.equal(expected.split(before).length - 1, 1);
    expected = expected.replace(before, after);
  }
  const legacyController = '\n(() => {';
  const expectedStart = expected.indexOf(legacyController, 1);
  const candidateStart = candidate.indexOf(legacyController, 1);
  assert(expectedStart > 0 && candidateStart > 0);
  assert.equal(candidate.slice(candidateStart), expected.slice(expectedStart));
});

test('signed NDA with no staff row shows truthful pending-card copy without granting staff access', async t => {
  const h = harness(t, { agreementStatus: 'signed' });
  await flush();
  const note = h.el('pending-card').querySelector('[data-nda-only-state]');
  assert.ok(note, 'The recovered pending-account controller must run.');
  assert.match(note.textContent, /^Your NDA is signed\./);
  assertNeutral(note.textContent);
  assert.equal(h.el('pending-card').classList.contains('hidden'), false);
  assert.equal(h.el('staff-onboarding-modal').getAttribute('aria-hidden'), 'true');
  assert.equal(h.el('portal-view').classList.contains('hidden'), true);
  assert.equal(h.w.RA_PORTAL.captureStaffSession(), null);
  assert.equal(h.calls.filter(call => call.function).length, 0);
  assert.deepEqual(h.errors, []);
});

test('pending NDA remains reviewable and signs once through the original function contract', async t => {
  const h = harness(t);
  await flush();
  const modal = h.el('staff-onboarding-modal');
  assert.equal(modal.getAttribute('aria-hidden'), 'false');
  assert.equal(modal.parentNode, h.w.document.body);
  assertNeutral(modal.querySelector('.staff-onboarding-intro').textContent);
  h.el('staff-onboarding-list').querySelector('button').click();
  await flush();
  assert.match(h.el('staff-onboarding-document-content').textContent, /Synthetic agreement text/);
  assert.equal(h.el('staff-onboarding-document').classList.contains('hidden'), false);
  assert.deepEqual(h.calls.filter(call => call.function).map(call => call.body), [
    { action: 'view', staff_agreement_id: 'synthetic-agreement' },
  ]);
  h.el('staff-onboarding-signer-name').value = '  Synthetic Reviewer  ';
  h.el('staff-onboarding-accept').checked = true;
  const form = h.el('staff-onboarding-sign-form');
  form.dispatchEvent(new h.w.Event('submit', { bubbles: true, cancelable: true }));
  form.dispatchEvent(new h.w.Event('submit', { bubbles: true, cancelable: true }));
  await flush();
  assert.deepEqual(h.calls.filter(call => call.body?.action === 'sign').map(call => call.body), [{
    action: 'sign', staff_agreement_id: 'synthetic-agreement',
    signer_name: 'Synthetic Reviewer', accepted_terms: true,
  }]);
  assertNeutral(h.el('staff-onboarding-status').textContent);
  assertNeutral(h.el('pending-card').querySelector('[data-nda-only-state]').textContent);
  assert.equal(modal.getAttribute('aria-hidden'), 'true');
  assert.equal(h.w.RA_PORTAL.captureStaffSession(), null);
  assert.deepEqual(h.errors, []);
});

test('active staff retain their original guarded agreement review and signer', async t => {
  const h = harness(t, { staff: activeStaff });
  await flush();
  assert.ok(h.w.RA_PORTAL.captureStaffSession());
  assert.equal(h.el('pending-card').classList.contains('hidden'), true);
  assert.equal(h.el('staff-onboarding-modal').getAttribute('aria-hidden'), 'false');
  h.el('staff-onboarding-list').querySelector('button').click();
  await flush();
  h.el('staff-onboarding-signer-name').value = 'Synthetic Coach';
  h.el('staff-onboarding-accept').checked = true;
  h.el('staff-onboarding-sign-form').dispatchEvent(new h.w.Event('submit', { bubbles: true, cancelable: true }));
  await flush();
  assert.deepEqual(h.calls.filter(call => call.body?.action === 'sign').map(call => call.body), [{
    action: 'sign', staff_agreement_id: 'synthetic-agreement',
    signer_name: 'Synthetic Coach', accepted_terms: true,
  }]);
  assert.match(h.el('staff-onboarding-status').textContent, /Agreement signed\. Activating your staff access/);
  assert.deepEqual(h.errors, []);
});

test('revoked staff access cannot open the pending-account signer or read agreements', async t => {
  const h = harness(t, { staff: { ...activeStaff, status: 'inactive' } });
  await flush();
  // Include the deployed controller's delayed startup to verify it remains inert.
  await new Promise(resolve => setTimeout(resolve, 480));
  assert.equal(h.w.RA_PORTAL.captureStaffSession(), null);
  assert.equal(h.reads.get('my_staff_agreements') || 0, 0);
  assert.equal(h.calls.filter(call => call.function).length, 0);
  assert.ok(h.signOuts() > 0);
  assert.equal(h.el('staff-onboarding-modal')?.getAttribute('aria-hidden') || 'true', 'true');
  assert.deepEqual(h.errors, []);
});

test('late active-staff agreement responses cannot repaint after session revocation', async t => {
  const h = harness(t, { staff: activeStaff, deferAgreements: true });
  await flush();
  assert.ok(h.pendingReads.length > 0);
  h.emit('SIGNED_OUT', null);
  h.resolveReads();
  await flush();
  assert.equal(h.w.RA_PORTAL.captureStaffSession(), null);
  assert.equal(h.calls.filter(call => call.function).length, 0);
  assert.doesNotMatch(h.w.document.body.textContent, /Synthetic required NDA|Synthetic agreement text/);
  assert.deepEqual(h.errors, []);
});

test('late pending-account agreement responses cannot repaint after sign-out', async t => {
  const h = harness(t, { deferAgreements: true });
  await flush();
  assert.ok(h.pendingReads.length > 0);
  h.emit('SIGNED_OUT', null);
  h.resolveReads();
  await flush();
  assert.equal(h.w.RA_PORTAL.captureStaffSession(), null);
  assert.equal(h.calls.filter(call => call.function).length, 0);
  assert.doesNotMatch(h.w.document.body.textContent, /Synthetic required NDA|Synthetic agreement text/);
  assert.equal(h.w.document.querySelector('[data-nda-only-state]'), null);
  assert.deepEqual(h.errors, []);
});
