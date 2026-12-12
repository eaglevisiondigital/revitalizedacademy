// Produce only the six intake overlay files. Never publish this directory as a site.
'use strict';
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const [source,output]=process.argv.slice(2);
if(!source || !output || fs.existsSync(output)) throw Error('Supply the locked static root and a new output directory');
const root=path.resolve(__dirname,'..');
const overlay=new Map();
function patch(file,hash,marker,addition){
  const original=fs.readFileSync(path.join(source,file),'utf8');
  if(crypto.createHash('sha256').update(original).digest('hex')!==hash ||
     original.split(marker).length!==2 || original.includes('/member/intake/')) throw Error('Review changed member source: '+file);
  overlay.set(file,original.replace(marker,addition+marker));
}
const onboarding=fs.readFileSync(path.join(root,'member/onboarding/onboarding.js'),'utf8');
const block=onboarding.match(/^      if\(context\.full_access===true\)\{[^]*?^      \}\n/m);
if(!block || !block[0].includes('/member/intake/')) throw Error('Missing onboarding entry');
patch('member/onboarding/onboarding.js','4316e907943b8ee3775a1a18d9275ad0b0ab55b6c1ff52122e4255faf7aaf2e4',
  '      for(const enrollment of enrollments)',block[0]);
patch('member/app/index.html','08c05653d44ef7dd108f0a9c09550de708ad6bb93d6ed368b5103748d7df1e1c',
  '      <section class="member-intake"', '      <p><a href="/member/intake/">Complete your profile</a> · Update answers or download your coaching plan</p>\n');
for(const file of require('../config/public-files.json').filter(f=>f.startsWith('member/intake/'))){
  if(fs.existsSync(path.join(source,file))) throw Error('Intake path already in use: '+file);
  overlay.set(file,fs.readFileSync(path.join(root,file)));
}
if(overlay.size!==6) throw Error('Unexpected asset count');
fs.mkdirSync(output);
for(const [file,data] of overlay){
  const dest=path.join(output,file);
  fs.mkdirSync(path.dirname(dest),{recursive:true});
  fs.writeFileSync(dest,data,{flag:'wx'});
  console.log(crypto.createHash('sha256').update(data).digest('hex'),file);
}
