'use strict';

// This queue is part of the locked office deployment, outside the staging manifest.
// Keep its form handlers, auth guard, history and old transports in place.
// The preview uses only the same queue and editor blocks, without the live transports,
// identity hints, cohort management, assessment policies or legacy report renderers.
const fs = require('node:fs');
const { createHash } = require('node:crypto');
const { Script } = require('node:vm');
const digest = text => createHash('sha256').update(text).digest('hex');
const original = '34451feb53f93a221fb41a0ec39d7fcdb3f5ce367b00f7f146507da9359fa1d4';
const ranges = [[2,16],[52,62],[141,185],[187,188],[201,226],[305,306],[312,326],
  [463,467],[476,482],[504,506],[557,559]];
function extract(source) {
  if (digest(source) !== original) throw Error('Check the deployed Founder queue before updating its adapter');
  const lines = source.split('\n');
  return ranges.map(([start,end]) => lines.slice(start-1,end).join('\n')).join('\n')+'\n';
}
function compose(source, { preview = false } = {}) {
  const snapshot = fs.readFileSync(__dirname+'/staging/founder-queue/founder.source','utf8');
  if (digest(snapshot) !== 'fad05a983349acd4f25ec722210c912242d2adb5c7809b71f086865af6e46cc9' || (preview ? source : extract(source)) !== snapshot) {
    throw Error('The review controls must match the pinned Founder queue');
  }
  const lines = source.split('\n');
  // Key edits to the verified source lines, even in the reduced preview.
  const index = new Map();
  let position = 0;
  for (const [a,b] of ranges) for (let n=a;n<=b;n++) index.set(n,preview?position++:n-1);
  const at = n => lines[index.get(n)];
  function set(n, text) { lines[index.get(n)] = text; }
  function replace(n, find, value) {
    const parts = at(n).split(find);
    if (parts.length !== 2) throw Error('Check Founder queue line '+n);
    set(n, parts.join(value));
  }
  if (preview) {
    // The staff shell can refresh permissions while the reviewer is opening
    // the queue. Authorization must not supersede a list, read or save.
    set(6,at(6)+'\n const launchGuard=portal.createAuthenticatedTaskGuard();');
    replace(13,'function reset(){close();','function reset(){launchGuard.cancel();initTask=null;close();');
    set(144,`  if(initTask&&launchGuard.current(initTask))return;
  const task=launchGuard.begin();
  if(!task)return;
  initTask=task;
  try{
    const r=await api('authorize',null,{},task,launchGuard);
    if(launchGuard.current(task))launch.hidden=!r?.authorized;
  }catch{
    if(launchGuard.current(task))launch.hidden=true;
  }`);
    set(4, " if(!env || !['staging','local'].includes(env.environment) || env.projectRef!=='ferlxtisjxdvkjkgkqiy' || !env.allowedOrigins.includes(location.origin) || !portal?.authClient || !view)return;");
  } else {
    lines[16] = lines[16].replace('function api(', 'function previousApi(');
  }
  const adapter = fs.readFileSync(__dirname+'/../portal/v3-founder-review/saved-case.js','utf8');
  set(10,at(10)+'\n'+(preview ? require('./staging/founder-queue/preview.cjs')(adapter) : adapter));
  replace(159,'if(c.registry_fingerprint', 'if(!savedV4(c) && (c.registry_fingerprint');
  replace(159,"'version_label_only')throw", "'version_label_only'))throw");
  replace(187,'canonicalSelectors(c){', "canonicalSelectors(c){if(savedV4(c))return savedSelectors(c);");
  set(188,at(188)+'\n  if(savedV4(c))return showSavedText(host,c);');
  set(506,at(506)+'\n  if(savedV4(c))return showSavedVersion(root,c);');

  // V4 supplies the full text and three resolutions as its editable fields.
  replace(204,'window.RVA_B4_CANONICAL_EDIT.create({enabled:true})','savedV4(c)?savedContract:window.RVA_B4_CANONICAL_EDIT.create({enabled:true})');
  set(205,"  if(savedV4(c))form.dataset.v4Flags='';else "+at(205));
  replace(206,'const input=field(form,label,f.value);','if(savedV4(c))return savedField(form,f);const input=field(form,label,f.value);');
  set(207,at(207)+"if(savedV4(c))stateLabel.hidden=true;");
  replace(212,'if(busy||!c.can_edit', 'if(savedV4(c)&&!validTextChanges(c,controls,form))return;if(busy||!c.can_edit');
  replace(225,'if(saved.version!==c.version){', "if(saved.version!==c.version){if(savedV4(c)){for(const part of root.children)if(part!==preview)fenceCanonicalControls(part);preview.scrollIntoView();}");

  // Preserve the existing numerical correction form and its save handler.
  set(306,at(306).replace('const model=window.RVA_NUMERIC_REVIEW','const model=savedV4(c)?savedNumbers:window.RVA_NUMERIC_REVIEW')+
    '\n  const driverName=key=>savedV4(c)?labels[key]:previousName(key);');
  if (!preview) {
    lines[307]=lines[307].replace('const driverName=', 'const previousName=');
    lines[308]='  if(!savedV4(c)){'+lines[308];
    lines[310]+='}';
  }
  replace(312,"panel.append(n('h2'", "if(savedV4(c))panel.append(n('h2','Scores'),n('p','Enter a score from 0 to 100 and a reason for each change. Wise Budgeting stays separate.'));else panel.append(n('h2'");
  replace(314,"box.append(n('legend'", "if(savedV4(c))box.append(n('legend',driverName(key)));else box.append(n('legend'");
  set(315,'   if(!savedV4(c)){'+at(315)+'}');
  replace(316,"input.step='any';","input.step=savedV4(c)?'1':'any';input.required=savedV4(c);");
  replace(318,'adopt.hidden=!!c.document.numeric_review','adopt.hidden=savedV4(c)||!!c.document.numeric_review');
  replace(320,'if(busy||!form.reportValidity()', "if(savedV4(c)&&priorDirty?.()){notice(panel,'Save or undo the text changes first.');return;}if(busy||!form.reportValidity()");
  replace(321,'reason:adopting?', "reason:savedV4(c)?'Score correction':adopting?");

  // The three saved resolutions are the V4 review items. V3 keeps its
  // existing per-Driver and methodology decisions on its own transport.
  replace(464,'window.RVA_B4_CANONICAL_EDIT.create({enabled:true})','savedV4(c)?savedContract:window.RVA_B4_CANONICAL_EDIT.create({enabled:true})');
  if (!preview) {
    lines[467]='  if(!savedV4(c)){'+lines[467];
    lines[474]+='}';
  }
  set(476,"  if(savedV4(c))showApprovals(section,c);"+at(476));
  set(479,"  if(savedV4(c)){approve.disabled=!savedReady(c)||c.current_actor_approved;lock.remove();}else{"+at(479));
  set(480,at(480)+'}');
  const output = lines.join('\n');
  new Script(output,{filename:'portal/v3-founder-review/founder.js'});
  return output;
}
module.exports = { extract,compose };
