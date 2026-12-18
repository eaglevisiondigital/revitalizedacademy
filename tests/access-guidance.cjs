const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {JSDOM} = require('jsdom');
const {member,coach} = require('../scripts/prepare-access-guidance.cjs');
const original = process.env.RVA_ACCESS_INPUT;
const root = process.env.RVA_ACCESS_OUTPUT || path.resolve(__dirname,'..');

for (const file of ['member/index.html','member/onboarding/index.html']) test(file+' has neutral confirmation guidance and a working support destination',t=>{
  const html = fs.readFileSync(path.join(root,file),'utf8');
  const {window} = new JSDOM(html);
  t.after(()=>window.close());
  const d=window.document;
  assert.match(d.querySelector('#recovery-confirmation').textContent,/If that email belongs to an eligible member account/);
  const guidance=d.querySelector('#recovery-confirmation').textContent;
  // Released, invited trials can receive a reset before email confirmation.
  assert.match(guidance,/Most accounts need a confirmed email/);
  assert.match(guidance,/Use the newest reset email/);
  assert.doesNotMatch(guidance,/Password resets require a confirmed email/);
  assert.equal(d.querySelector('footer a').getAttribute('href'),'mailto:contact@revitalizedacademy.com');
  assert.equal(d.querySelectorAll('#recovery-form input').length,1);
  assert.equal(d.querySelector('#recovery-confirmation').hidden,true);
  assert.throws(()=>member(html));
  if (original) assert.equal(member(fs.readFileSync(path.join(original,file),'utf8')),html);
});
test('ambiguous failures avoid an incorrect access diagnosis and duplicate saves',()=>{
  const before='You do not have coaching access to this client. Coaching access to this client is unavailable.';
  assert.match(coach(before),/check your assignment/);
  assert.match(coach(before),/before retrying/);
  assert.throws(()=>coach(before+before));
});
for (const [code,message,expected] of [['42501','internal detail',/Sign in again/],['22023','The client has no active workout access',/no active workout access/],['other','internal detail',/Could not load/]]) {
  test('locked coach UI handles '+code,{skip:!original},async t=>{
    const {window:w}=new JSDOM('<div id="panel"></div>',{runScripts:'outside-only'});
    t.after(()=>w.close());
    const panel=w.document.querySelector('#panel');
    const calls=[];
    w.RA_PORTAL={hasPermission:()=>true,captureStaffSession:()=>1,isStaffSessionCurrent:()=>true,
      authClient:{rpc:async name=>{calls.push(name);return {error:{code,message}};}}};
    w.eval(fs.readFileSync(path.join(root,'portal/portal-coach-programs.js'),'utf8'));
    w.document.dispatchEvent(new w.CustomEvent('ra:coach-programming-open',{detail:{action:'workouts',contactId:'fixture',panel,signal:new w.AbortController().signal}}));
    await new Promise(resolve=>setImmediate(resolve));
    assert.deepEqual(calls,['get_coach_activity_programming']);
    assert.match(panel.textContent,expected);
    assert.doesNotMatch(panel.textContent,/internal detail/);
    assert.equal(panel.querySelector('form'),null);
  });
}
