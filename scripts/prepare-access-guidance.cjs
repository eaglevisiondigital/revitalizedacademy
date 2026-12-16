'use strict';
// Build a review overlay without overwriting the locked login and coaching flows.
const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');
const hash = value => createHash('sha256').update(value).digest('hex');
const memberPaths = ['member/index.html','member/onboarding/index.html'];
const memberDigest = 'dab9e6bc8b26fb29934aeaf07a4ba2e8f527ff31a70d6aec56b75ff907caef44';
const coachPath = 'portal/portal-coach-programs.js';
const coachDigest = 'b5ef4bca40f14cb6a139a330ab2ff5a3975f24b38e91ecd860103757149e28d2';
function once(text, from, to) {
  if (text.split(from).length !== 2) throw Error('Review changed access screen before proceeding.');
  return text.replace(from, () => to);
}
function member(page) {
  const help = 'mailto:contact@revitalizedacademy.com';
  const guidance = 'Most accounts need a confirmed email for password resets. If you don’t receive a reset link, check your original confirmation email. If that email is missing or expired, contact the Academy for help with your invitation.';
  return once(once(page, 'href="/contact.html"', 'href="'+help+'"'),
    '<p>Use the newest email to choose your password, then sign in normally.</p>',
    '<p>'+guidance+'</p><p>Use the newest reset email to choose your password, then sign in normally.</p>');
}
function coach(script) {
  const message = 'The program could not be opened with this session. Sign in again. If this continues, ask an owner to check your assignment and the client’s program access.';
  return once(once(script, 'You do not have coaching access to this client.', message),
    'Coaching access to this client is unavailable.', 'The save could not be confirmed. Reopen the program and check the list before retrying.');
}
function prepare(source, output) {
  const root = fs.realpathSync(source);
  function read(name, digest) {
    const file = path.join(root,name);
    if (fs.realpathSync(file) !== file || !fs.lstatSync(file).isFile()) throw Error('Expected a regular input file');
    const text = fs.readFileSync(file, 'utf8');
    if (digest && hash(text) !== digest) throw Error('Review changed input '+name);
    return text;
  }
  const updated = memberPaths.map(name => [name,member(read(name,memberDigest))]);
  const programs = coach(read(coachPath,coachDigest));
  const shell = once(read('portal/index.html'), '/portal/portal-coach-programs.js?v=1"', '/portal/portal-coach-programs.js?v='+hash(programs).slice(0,16)+'"');
  updated.push([coachPath,programs], ['portal/index.html',shell]);
  const dest = path.join(fs.realpathSync(path.dirname(output)),path.basename(output));
  if (dest===root || dest.startsWith(root+path.sep)) throw Error('Use a separate output tree');
  fs.mkdirSync(dest);
  for (const [name,bytes] of updated) {
    fs.mkdirSync(path.dirname(path.join(dest,name)),{recursive:true});
    fs.writeFileSync(path.join(dest,name),bytes,{flag:'wx'});
  }
}
if (require.main===module) prepare(...process.argv.slice(2));
module.exports = {member,coach,prepare};
