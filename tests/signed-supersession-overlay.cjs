const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const { compose } = require('../scripts/prepare-signed-supersession.cjs');

const portal = 'portal/index.html';
const lifecycle = 'portal/portal-client-lifecycle.js';
const payments = 'portal/portal-payment-requests.js';
const member = 'member/onboarding/onboarding.js';
const pages = ['member/index.html', 'member/onboarding/index.html'];
const version = data => createHash('sha256').update(data).digest('hex').slice(0, 16);

// Distinct sentinel behavior on each side of the edited sections. No private
// release files or environmental configuration are needed for these tests.
function fixture() {
  const entry = '<script src="/member/onboarding/onboarding.js?v=old"></script>';
  return {
    [portal]: '<script src="portal-client-lifecycle.js?v=old"></script><script src="portal-payment-requests.js?v=old"></script>',
    [lifecycle]: 'oldLifecycle()',
    [payments]: ` function linkRecovery(){ preserveRecovery(); }
 async function product(){
   if(approved){
   current=selected;
   preserveRegionalCheck();
   }
 }
 document.addEventListener('ra:lifecycle-payment-requested',oldListener);
 document.addEventListener('ra:contact-opened',preserveSession);`,
    [member]: `  function preserveSignature(){}
  function showExternalPayment(){ oldSchedule(); }
  function trialExpiry(){ preserveTrial(); }
  function renderEnrollment(){ preserveComplimentaryAndIntake(); }
  for(const enrollment of enrollments)el('enrollments').append(renderEnrollment(enrollment,context.full_access,courseTrialReady,hasActiveFullTrial,packages));`,
    [pages[0]]: entry, [pages[1]]: entry,
  };
}

test('Overlay preserves deployed recovery, payment checks, session, trial, complimentary and intake logic', () => {
  const input = fixture();
  const output = compose(input);
  assert.deepEqual(input, fixture());
  assert.deepEqual(output, compose(input));
  assert.deepEqual(Object.keys(output), Object.keys(input));
  assert.match(output[payments], /preserveRecovery\(\)[\s\S]*showExternalPaymentLink\(selected,user\)[\s\S]*preserveRegionalCheck\(\)/);
  assert.match(output[payments], /issue_enrollment_payment_link/);
  assert.match(output[payments], /ra:lifecycle-enrollment-saved[\s\S]*preserveSession/);
  assert.match(output[member], /preserveSignature[\s\S]*due_today_cents[\s\S]*preserveTrial[\s\S]*preserveComplimentaryAndIntake/);
  assert.match(output[member], /showEnrollments\(context,serial,enrollment=>renderEnrollment\(enrollment,context.full_access,courseTrialReady,hasActiveFullTrial,packages\)\)/);
  assert.throws(() => compose({...input, [member]:input[member].replace('hasActiveFullTrial','changed')}), /Expected exactly one/);
  assert.doesNotMatch(output[member], /oldSchedule/);
  assert.match(output[lifecycle], /preview_signed_enrollment_supersession/);
  assert.match(output[lifecycle], /supersede_signed_enrollment/);
});

test('The two portal script references and both member entry points use hashes of the assembled bytes', () => {
  const input = fixture();
  const output = compose(input);
  assert.equal(output[portal], input[portal].replace('old', version(output[lifecycle])).replace('old', version(output[payments])));
  for (const page of pages) assert.equal(output[page], input[page].replace('old', version(output[member])));
});

test('Overlay refuses missing, duplicated or malformed sections and script tags', () => {
  const input = fixture();
  for (const name of [payments, member, portal, ...pages]) {
    for (const value of ['', input[name].repeat(2)]) {
      assert.throws(() => compose({...input, [name]: value}), /Expected exactly one/);
    }
  }
  assert.throws(() => compose({...input, [portal]: input[portal].replace('?v=old', '?v=')}), /Invalid version/);
  assert.throws(() => compose({...input, [member]: input[member] + '\n('}), SyntaxError);
});

test('Command rejects a changed baseline, symlink, nested destination or existing output before writing', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'supersession-overlay-'));
  t.after(() => fs.rmSync(dir, {recursive: true, force: true}));
  const source = path.join(dir, 'baseline'), output = path.join(dir, 'candidate');
  const run = dest => {
    const result = spawnSync(process.execPath, [require.resolve('../scripts/prepare-signed-supersession.cjs'), source, dest], {encoding: 'utf8'});
    assert.equal(result.status, 1);
    return result.stderr;
  };
  fs.mkdirSync(path.join(source, 'portal'), {recursive: true});
  fs.writeFileSync(path.join(source, portal), 'changed');
  assert.match(run(output), /Review changed release input portal\/index\.html/);
  assert.match(run(path.join(source, 'nested')), /Choose a new, separate overlay directory/);
  assert.match(run(dir), /Choose a new, separate overlay directory/);
  fs.renameSync(path.join(source, portal), path.join(dir, 'elsewhere'));
  fs.symlinkSync(path.join(dir, 'elsewhere'), path.join(source, portal));
  assert.match(run(output), /Unsafe file portal\/index\.html/);
  assert.equal(fs.existsSync(output), false);
  assert.equal(fs.existsSync(path.join(source, 'nested')), false);
});
