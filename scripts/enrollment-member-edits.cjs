'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { Script } = require('node:vm');

// Patch the hash-checked #327 Signature Center, retaining the deployed course
// and full trial gates, dashboard route, intake and recovery behavior.
function applyMemberAgreementEdits(locked) {
  const source = fs.readFileSync(path.join(__dirname, '../member/onboarding/onboarding.js'), 'utf8');
  function section(text, start, end) {
    const a = text.indexOf(start), b = text.indexOf(end, a);
    if (a < 0 || a !== text.lastIndexOf(start) || b <= a || b !== text.lastIndexOf(end))
      throw Error('Review changed Signature Center section: ' + start);
    return text.slice(a, b);
  }
  function replace(original, replacement) {
    if (!original || locked.split(original).length !== 2)
      throw Error('Review changed Signature Center: ' + original.slice(0, 60));
    locked = locked.replace(original, () => replacement);
  }
  const packages = '  function renderEnrollment(';
  replace(section(locked, '  function renderAgreement(', '  function trialExpiry('),
    section(source, '  function needsSignature(', '  function showProgramCopy('));
  replace(section(locked, '  function showProgramCopy(', packages),
    section(source, '  function showProgramCopy(', packages));
  replace('    if(complimentary){',
    section(source, '    if(enrollment.external_payment){', 'if(enrollment.amount_cents!=null') + 'if(complimentary){');
  replace('Review the agreement status below', 'Review the agreement status');
  replace(section(locked, '      if(enrollment){await rpc(', '      const enrollments=context.enrollments'),
    section(source, '      // Expired links', '      if(!context.enrollments?.length'));
  replace(section(locked, '      for(const a of context.agreements', '    }catch(error){if(currentEpoch'), '');
  new Script(locked, {filename:'member/onboarding/onboarding.js'});
  return locked;
}
module.exports = {applyMemberAgreementEdits};
