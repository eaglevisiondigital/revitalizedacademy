'use strict';
// Overlay only the reviewed enrollment assets on locked deploy 6b20113bcec25c0ef05dfee8.
// The live onboarding bundle has additional trial, payment and supersession logic.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {Script}=require('node:vm');
const {applyDashboardSplash}=require('./dashboard-splash-edits.cjs');
const {applyEnrollmentPricing}=require('./enrollment-pricing-edits.cjs');
const root=path.resolve(__dirname,'..');
const source=file=>fs.readFileSync(path.join(root,file),'utf8');
const pinned={
  'member/index.html':'b9c6751e79fd50872b75c7f8b1b98e987a097147db2abf49c4b25724b36a17ae',
  'member/onboarding/index.html':'b9c6751e79fd50872b75c7f8b1b98e987a097147db2abf49c4b25724b36a17ae',
  'member/onboarding/onboarding.css':'b1127c54d2522c1a47262697a4c8b67d2d7bbf5ca95e7e22d989c44ee1a12cbe',
  'member/app/index.html':'974bc87eddc9f4734a1102b840bc1b8e2f3e614e61ea7afab57e74452f924112',
  'portal/index.html':'8964b14306dc3f7ea1802fdfd4529a4c0381798bfa37ab5da88300f3e3d3590b',
};
function memberFlow(text, updated){
  function section(s,from,to){
    const a=s.indexOf(from),b=to?s.indexOf(to,a+1):s.length;
    if(a<0||a!==s.lastIndexOf(from)||b<=a)throw Error('Review member section '+from);
    return s.slice(a,b);
  }
  // Leave the production needsSignature and trial-specific ordering intact.
  for(const [from,to] of [
    ['  const params=', '  function needsSignature('],
    ['  function renderAgreement(', '  function presentAgreements('],
    ["    if(pending.length)list.querySelector", '  function showExternalPayment('],
    ['  async function load(', '      presentAgreements(context.'],
    ["  el('login-form').addEventListener(", null],
  ])text=text.replace(section(text,from,to),()=>section(updated,from,to));
  text=text.replace('Unable to load your enrollment. Reopen the original invitation.', 'Unable to load your enrollment. Please try again.');
  text=text.replace(/^      if\(!context\.enrollments\?\.length&&!context\.agreements\?\.length\).*\n/m,'');
  if(/reopen (the |your )?original/i.test(text))throw Error('Stale enrollment instructions');
  new Script(text);
  return text;
}
function build(locked,output){
  const files={'css/dashboard-splash.css':source('css/dashboard-splash.css')};
  for(const [file,hash] of Object.entries(pinned)){
    const bytes=fs.readFileSync(path.join(locked,file));
    if(crypto.createHash('sha256').update(bytes).digest('hex')!==hash)throw Error('Unexpected baseline '+file);
    files[file]=['member/app/index.html','portal/index.html'].includes(file)?applyDashboardSplash(bytes.toString()):source(file);
  }
  for(const file of ['member/onboarding/onboarding.js','pay/payment.js','pay/index.html']){
    const text=applyEnrollmentPricing(file,fs.readFileSync(path.join(locked,file),'utf8'));
    files[file]=file.startsWith('member/')?memberFlow(text,source(file)):text;
  }
  for(const [file,text] of Object.entries(files)){
    const dest=path.join(output,file);
    fs.mkdirSync(path.dirname(dest),{recursive:true});
    fs.writeFileSync(dest,text);
  }
}
if(require.main===module)build(process.argv[2],process.argv[3]);
module.exports={build};
