const fs = require('fs');
const assert = require('assert');

const plans = fs.readFileSync('plans.html', 'utf8');
const enroll = fs.readFileSync('enroll.html', 'utf8');
const thankYou = fs.readFileSync('enrollment-thank-you.html', 'utf8');
const css = fs.readFileSync('css/enrollment82.css', 'utf8');
const js = fs.readFileSync('js/enrollment82.js', 'utf8');
const programPicker = fs.readFileSync('js/enrollment88-family.js', 'utf8');

const approvedPrograms = [
  {
    code: 'holistic-foundations',
    label: 'Holistic Foundations',
    value: 'Holistic Foundations',
    terms: ['$89 per month', '$267 three-month minimum', 'Price and term depend on the plan you choose.']
  },
  {
    code: 'vitality-accelerator',
    label: 'Vitality Accelerator',
    value: 'Vitality Accelerator',
    terms: ['$2,000', 'one time']
  },
  {
    code: 'total-wellness-6',
    label: '6-Month Intensive',
    value: 'Total Wellness Intensive — 6 Month',
    terms: ['Personalized investment']
  },
  {
    code: 'total-wellness-12',
    label: '12-Month Intensive',
    value: 'Total Wellness Intensive — 12 Month',
    terms: ['Personalized investment']
  }
];
for (const { code, label, terms } of approvedPrograms) {
  const card = plans.match(new RegExp(`<article\\b[^>]*\\bid="${code}"[^>]*>([\\s\\S]*?)<\\/article>`));
  assert(card && card[1].includes(label), `Missing plan: ${label}`);
  assert(card[1].includes(`href="enroll.html?plan=${code}"`), `Missing enrollment link for ${label}`);
  for (const term of terms) {
    assert(card[1].includes(term), `Missing term for ${label}: ${term}`);
  }
}

assert(enroll.includes('id="commerce-enrollment-plans"'), 'Enrollment membership catalog missing');
assert(programPicker.includes('RVA_COMMERCE_CATALOG'), 'Program comparison does not use the membership catalog');
assert(plans.includes('id="commerce-membership-plans"'), 'Public membership catalog missing');
const foundationsSummary = '$89/month by default. Or pay $267 at signup for the first three months, then $89/month. Both options have a $267 three-month minimum.';
assert(/<label[^>]*data-commerce-legacy>[^\n]*data-plan="holistic-foundations"/.test(enroll), 'Catalog must replace the legacy enrollment choice');
assert(enroll.includes(foundationsSummary), 'Enrollment Foundations billing summary missing');
assert(programPicker.includes(foundationsSummary), 'Program picker Foundations billing summary missing');
assert(plans.includes('<b data-commerce-legacy>$89/month (default) or $267 for the first three months, then $89/month</b>'), 'Fixed comparison terms must appear only in the legacy pricing view');
assert(enroll.includes('$2,000 · 40-day private + group'), 'Enrollment Accelerator billing summary missing');
assert(!plans.includes('Vitality Accelerator Cohort'), 'Retired cohort appears on the public programs page');
['$7,500', '$30,000', '$1,250', '$2,500', '$3,750', '$10,000', '$20,000'].forEach((amount) => {
  assert(!plans.includes(amount), `Private/high-tier amount leaked on public programs page: ${amount}`);
  assert(!enroll.includes(amount), `Private/high-tier amount leaked on enrollment page: ${amount}`);
});

assert(enroll.includes('name="enrollment"'), 'Netlify enrollment form name changed');
assert(enroll.includes('data-netlify="true"'), 'Netlify form detection missing');
assert(enroll.includes('action="enrollment-thank-you.html"'), 'Confirmation route missing');
assert(enroll.includes('name="enrollment_stage" value="initial-lead-capture"'), 'Lead-capture stage marker missing');

const expectedChoices = [
  ...approvedPrograms.map(({ value, code }) => [value, code]),
  ["I'm not sure yet", 'not-sure']
];
const planChoices = [...enroll.matchAll(/name="program_interest"\s+value="([^"]+)"\s+data-plan="([^"]+)"/g)]
  .map(([, value, code]) => [value, code]);
assert.deepStrictEqual(planChoices, expectedChoices, 'Enrollment choices differ from the approved plans and undecided option');

const requiredLeadFields = ['full_name', 'email', 'phone', 'age', 'sex', 'biggest_goals', 'program_interest', 'start_timeline'];
requiredLeadFields.forEach((name) => assert(enroll.includes(`name="${name}"`), `Missing Step 1 field: ${name}`));
assert(enroll.includes('name="referral_source"'), 'Optional referral source missing');
assert(enroll.includes('name="application_contact_consent"'), 'Application follow-up consent missing');

assert(/Application received/i.test(thankYou), 'Enrollment confirmation missing');
assert(css.includes('--ra-forest:#154734'), 'Approved emerald styling missing');
assert(css.includes('--ra-cream:#fcf5ee'), 'Approved cream styling missing');
assert(css.includes('--ra-gold:#b18845'), 'Approved gold styling missing');
assert(enroll.includes('css/enrollment82-program-picker.css?v=82.1'), 'Premium program picker stylesheet missing');
assert(enroll.includes('Which path feels closest to where you want to begin?'), 'Premium program picker heading missing');
assert(fs.existsSync('css/enrollment82-program-picker.css'), 'Program picker refinement CSS missing');
const planAllowlist = js.match(/const allowedPlans\s*=\s*new Set\(\[([\s\S]*?)\]\);/);
assert(planAllowlist && js.includes('allowedPlans.has(requestedPlan)'), 'Plan preselection logic missing');
const allowedCodes = [...planAllowlist[1].matchAll(/'([^']+)'/g)].map(([, code]) => code);
assert.deepStrictEqual(allowedCodes, expectedChoices.map(([, code]) => code), 'Plan preselection differs from the enrollment choices');
assert(js.includes("utm_source"), 'Attribution capture missing');

const protectedFiles = ['consult.html','js/vitality55.js','css/vitality55.css','disclaimer.html','tests/assessment-person.cjs','.github/workflows/assessment-regression.yml','BUILD71-ASSESSMENT-RESTORE.md'];
protectedFiles.forEach((path) => assert(fs.existsSync(path), `Protected assessment file missing: ${path}`));

console.log('Enrollment Build 82 static checks passed.');
