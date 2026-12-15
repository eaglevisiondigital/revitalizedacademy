'use strict';
// Only the editor and library sections come from this checkout. Preserve the
// deployed complimentary-offer handling, cadence, session and waiver dialogs.
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { Script } = require('node:vm');
const root = path.resolve(__dirname,'..');
const sha = text => createHash('sha256').update(text).digest('hex');

function segment(text,start,end) {
  const a=text.indexOf(start),b=text.indexOf(end,a+start.length);
  if(a<0||a!==text.lastIndexOf(start)||b<a)throw Error('Review the editor boundary '+start);
  return text.slice(a,b);
}

function overlay(page,js) {
  if(sha(page)!=='ad6b2809388153637cf602fad338bb4dfd70c4e032993c3457ae52692b2e0fce'||
     sha(js)!=='3344af8959bc5c3bc1f93bb55fb6b6c7d7be3df74468c059fea6916e7a647320'){
    throw Error('Review the changed portal and agreement script before integrating.');
  }
  const source=fs.readFileSync(path.join(root,'portal/portal-agreements.js'),'utf8');
  const html=fs.readFileSync(path.join(root,'portal/index.html'),'utf8');
  const start='<div id="agreement-template-modal"',end='<div id="client-agreement-assign-modal"';
  page=page.replace(segment(page,start,end),()=>segment(html,start,end));
  js=js.replace(segment(js,'  function closeTemplateModal()','  function closeClientModal()'),
    ()=>segment(source,'  let editor=null;','  function closeClientModal()'));
  js=js.replace(segment(js,'  function renderLibrary()','  // These two contracts'),
    ()=>segment(source,'  function renderLibrary(','  async function loadClientAgreements('));
  js=js.replace('addEventListener("click",openTemplateModal);','addEventListener("click",()=>openTemplateModal());');
  new Script(js);
  page=page.replace('portal-agreements.js?v=3344af8959bc5c3b','portal-agreements.js?v='+sha(js).slice(0,16));
  return {'portal/index.html':page,'portal/portal-agreements.js':js};
}

if(require.main===module){
  if(process.argv.length!==4)throw Error('Expected LOCKED_STATIC_ROOT NEW_OVERLAY_DIR');
  const source=path.resolve(process.argv[2]),out=path.resolve(process.argv[3]);
  if(fs.existsSync(out)||out.startsWith(source+path.sep)||fs.realpathSync(path.dirname(out))!==path.dirname(out)){
    throw Error('Choose a new, separate overlay directory');
  }
  const files=overlay(fs.readFileSync(path.join(source,'portal/index.html'),'utf8'),
    fs.readFileSync(path.join(source,'portal/portal-agreements.js'),'utf8'));
  fs.mkdirSync(out);fs.mkdirSync(path.join(out,'portal'));
  for(const [name,text] of Object.entries(files)){
    fs.writeFileSync(path.join(out,name),text,{flag:'wx'});
    console.log(sha(text),name);
  }
}
module.exports={overlay};
