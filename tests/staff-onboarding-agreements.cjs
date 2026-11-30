const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { JSDOM } = require('jsdom');

const repository = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(repository, 'portal/index.html'), 'utf8');
const onboarding = fs.readFileSync(path.join(repository, 'portal/portal-staff-onboarding.js'), 'utf8');

async function renderOnboarding(t, status) {
  const dom = new JSDOM(html, { url: 'https://preview.example.invalid/portal/', runScripts: 'outside-only' });
  t.after(() => dom.window.close());
  const { window } = dom;
  const { document } = window;
  const modal = document.getElementById('staff-onboarding-modal');
  if (status === 'signed') {
    modal.classList.remove('hidden');
    modal.setAttribute('aria-hidden', 'false');
  }
  let reads = 0;
  window.RA_PORTAL = {
    authClient: {
      auth: {
        getUser: async () => ({ data: { user: null }, error: null }),
        onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
      },
      from(table) {
        assert.equal(table, 'my_staff_agreements');
        return {
          async select() {
            reads += 1;
            return { data: [{ required: true, status, name: 'Synthetic required NDA', template_version: 1 }] };
          },
        };
      },
    },
    createAuthenticatedTaskGuard: () => ({ begin: () => ({}), current: () => true }),
    captureStaffSession: () => ({}),
    titleCase: (text) => text,
  };
  window.eval(onboarding);
  document.dispatchEvent(new window.CustomEvent('ra:staff-session-ready', { detail: { ndaRequired: true } }));
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(reads, 1);
  return modal;
}

test('a signed staff agreement leaves the onboarding modal hidden', async (t) => {
  const modal = await renderOnboarding(t, 'signed');
  assert.equal(modal.getAttribute('aria-hidden'), 'true');
  assert.equal(modal.classList.contains('hidden'), true);
});

test('a pending required staff agreement still opens the review prompt', async (t) => {
  const modal = await renderOnboarding(t, 'pending');
  assert.equal(modal.getAttribute('aria-hidden'), 'false');
  assert.match(modal.textContent, /Synthetic required NDA/);
  assert.match(modal.textContent, /Review & Sign/);
});
