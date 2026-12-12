'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { Script } = require('node:vm');

// The December 12 release has additional trial, claim, intake and dashboard
// behavior. Add the package copy to that exact flow without replacing it.
function applyPackageMemberEdits(locked) {
  const source = fs.readFileSync(path.resolve(__dirname,'../member/onboarding/onboarding.js'),'utf8');
  let output = locked;
  function insert(start, stop) {
    const a = source.indexOf(start), b = source.indexOf(stop,a);
    if(a < 0 || b <= a || source.lastIndexOf(start) !== a || output.split(stop).length !== 2)
      throw Error('Review changed member package section: ' + start);
    output = output.replace(stop, () => source.slice(a,b) + stop);
  }
  insert('  function showProgramCopy(', '  function renderEnrollment(');
  insert('      // A failed optional copy lookup', "      el('enrollments').replaceChildren();el('agreements')");
  for(const [oldLine,newLine] of [
    ['fullAccess, courseTrialReady, hasActiveFullTrial){','fullAccess, courseTrialReady, hasActiveFullTrial, packages){'],
    ["    card.append(node('h2',enrollment.program_name));","    card.append(node('h2',enrollment.program_name));\n    showProgramCopy(card,packages.get(enrollment.program_code));"],
    ['context.full_access,courseTrialReady,hasActiveFullTrial));','context.full_access,courseTrialReady,hasActiveFullTrial,packages));'],
  ]) {
    if(output.split(oldLine).length !== 2)throw Error('Review changed enrollment card: '+oldLine);
    output = output.replace(oldLine, newLine);
  }
  new Script(output, {filename:'member/onboarding/onboarding.js'});
  return output;
}
module.exports={applyPackageMemberEdits};
