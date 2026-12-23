// Included inside the pinned Founder queue closure. Use its current staff task,
// existing dialog, version editor, numerical corrections, approvals and history.
panel.style.scrollMarginTop="8rem";
const savedV4 = c => c?.backend_family === 'saved-v4';
const labels = Object.freeze({
  overall:'Overall Health Score', cellular_hydration:'Cellular Hydration',
  systemic_detoxification:'Systemic Detoxification', electrobiology_rhythms:'Electrobiology Regulation',
  the_living_diet:'The Living Diet', functional_training:'Functional Training',
  holistic_recovery:'Holistic Recovery', gastrointestinal_renovation:'G.I. Renovation',
  hormone_balancing:'Hormonal Balancing', neural_repatterning:'Neural Repatterning',
  momentum_regimens:'Momentum Regimens', mentality_realignment:'Mentality Realignment',
  wise_budgeting:'Wise Budgeting'
});
const savedSelectors = c => ({
  backend_family:'saved-v4',base_document_hash:c.canonical_binding.base_document_hash
});
const savedReady = c => ['stage','q92','q123'].every(key=>c.document[key].trim());
const savedTarget = c => ({
  ...savedSelectors(c),expected_version:c.version,expected_review_revision:c.review_revision
});
function savedContext(row,report,hash) {
  if(row?.member_release!=='held'||row.report_id!==report||row.document_hash!==hash||
    !Number.isSafeInteger(row.version)||!Number.isSafeInteger(row.review_revision)||
    !(Date.parse(row.expires_at)>Date.now())||(env.environment==='production'&&row.proof)) {
    throw Error('Reopen this Roadmap from the current list.');
  }
  const binding = {backend_family:'saved-v4',base_document_hash:hash,expires_at:row.expires_at,
    scopes:['score-correction','narrative-text','action-text'],permissions:['review','approve'],
    editor_version_id:row.version};
  const c = {...row,canonical_binding:binding,canonical_edit:'saved-v4',backend_family:'saved-v4',
    cohort_sequence:row.review_revision,can_edit:true,locked:false};
  if (!row.document) return c; // The periodic access check has no private text.
  const scores=row.document.scores;
  if(Object.keys(scores).length!==13 || !Object.values(labels).every(name=>
    Number.isInteger(scores[name]) && scores[name]>=0 && scores[name]<=100) ||
    !validPlan(row.document.plan)) throw Error('Incomplete saved Roadmap. Review is held.');
  c.approval=row.approvals.length===2;
  c.current_actor_approved=row.approvals.includes(row.seat);
  c.state=c.approval?'approved':'under_review';
  c.history=row.history.map(entry=>({...entry,state:entry.seat+' · '+({
    original:'Original',save:'Saved corrections',numeric_save:'Saved scores',approve:'Approved'
  })[entry.state]}));
  return c;
}

async function api(action,report=null,payload={},task,taskGuard=guard,controllerSet=controllers) {
  if (!taskGuard.current(task)) return null;
  const prior = typeof previousApi==='function' && env.environment==='production';
  const discover = report===null && ['authorize','list'].includes(action);
  if (!discover && !savedV4(payload)) {
    if (!prior) throw Error('Review unavailable.');
    return previousApi(action,report,payload,task,taskGuard,controllerSet);
  }
  const controller = new AbortController();
  controllerSet.add(controller);
  async function read() {
    const {data,error}=await portal.authClient.rpc('roadmap_saved_case',{
      p_action:action,p_report:report,p_payload:payload
    }).abortSignal(AbortSignal.any([controller.signal,AbortSignal.timeout(12000)]));
    if (error) throw Error(error.code==='40001'?'The saved version changed. Open it again.':'This review could not be verified. Reopen the saved version.');
    return data;
  }
  try {
    if (discover) {
      // The legacy and integrated quotas and bindings still apply separately.
      const [existing,added]=await Promise.allSettled([
        prior?previousApi(action,null,{},task,taskGuard,controllerSet):null,read()
      ]);
      if(!taskGuard.current(task))return null;
      if(action==='authorize')return existing.value?.authorized||added.value?.authorized?{authorized:true}:null;
      if(!Array.isArray(existing.value)&&!Array.isArray(added.value))throw Error('Queue unavailable.');
      return [...(existing.value||[]),...(added.value||[])];
    }
    const result=await read();
    if(!taskGuard.current(task))return null;
    if(['read','version','check'].includes(action))return savedContext(result,report,payload.base_document_hash);
    if(result?.saved!==true||result.member_release!=='held')throw Error('Save unconfirmed.');
    return result;
  } finally { controllerSet.delete(controller); }
}

const savedNumbers = {
  KEYS: window.RVA_NUMERIC_REVIEW.KEYS,
  inspect(c) {
    const values={},items={};
    for(const key of this.KEYS) {
      values[key]=c.document.scores[labels[key]];
      items[key]={value:values[key]};
    }
    return {values,bundle:{items},events:[]};
  },
  request(c,edits) {
    if(!edits.length || edits.some(e=>!Number.isInteger(e.value)||e.value<0||e.value>100||e.reason.length<3)) {
      throw Error('Check changed scores and reasons.');
    }
    return {...savedTarget(c),edits:edits.map(({key,value,reason})=>({key:labels[key],value,reason}))};
  }
};
const savedContract = {
  checkSaved:c=>c.canonical_binding,
  fields:doc=>Object.entries({
    stage:'Health stage',q92:'Question 92',q123:'Question 123',body:'Roadmap text',plan:'40-day plan'
  }).map(([key,label])=>({path:[key],label,value:doc[key]})),
  changes(c,controls) {
    const fields={};
    for(const {path:[key],value} of controls)if(value!==c.document[key])fields[key]=value;
    return {...savedTarget(c),fields};
  },
  approvalRequest(c,action,rationale) {
    if(action!=='approve'||!savedReady(c)||c.current_actor_approved||rationale.trim().length<3)throw Error();
    return {...savedTarget(c),reason:rationale.trim()};
  }
};
function validPlan(plan) {
  const days=Array.from(plan.matchAll(/^Day (\d+):/gm),m=>Number(m[1]));
  return days.length===40&&days.every((d,i)=>d===i+1);
}
function validTextChanges(c,controls,form) {
  if(!controls.some(x=>x.input.value!==c.document[x.path[0]])) {
    notice(form,'Change a review item, report or plan to save a version.');
    return false;
  }
  if(!validPlan(controls.find(x=>x.path[0]==='plan').input.value)) {
    notice(form,'Keep the headings for days 1 through 40 in order.');
    return false;
  }
  return true;
}
function savedField(form,f) {
  const key=f.path[0];
  let parent=form;
  if(key==='body'||key==='plan') {
    parent=n('details');
    parent.append(n('summary','Edit '+f.label));
    form.append(parent);
  } else {
    if(key==='stage')form.append(n('h2','Three items for review'));
    form.append(n('p',{
      stage:'Assign the health stage if the evidence supports it. Check the order of the four priorities.',
      q92:'Confirm which sleep consistency question and edition apply.',
      q123:'Confirm which version of the question about changing one thing applies.'
    }[key]));
  }
  const input=field(parent,f.label,f.value);
  input.maxLength=parent===form?2000:60000;
  if(parent!==form){input.rows=18;input.minLength=100;input.required=true;}
  return {path:f.path,input};
}
function showSavedText(host,c) {
  host.replaceChildren(n('h2',c.title+' · Version '+c.version));
  for(const [key,label] of [['body','Full Roadmap'],['plan','40-day plan']]) {
    const details=n('details'), text=n('pre',c.document[key],'roadmap-source');
    text.setAttribute('data-v4-'+key,'');
    details.append(n('summary',label),text);
    host.append(details);
  }
  const scores=n('details');
  scores.append(n('summary','Saved scores and review items'));
  for(const label of Object.values(labels))scores.append(n('p',label+' · '+c.document.scores[label]));
  for(const f of savedContract.fields(c.document).slice(0,3))scores.append(n('p',f.label+' · '+(f.value||'Open')));
  host.append(scores);
}
function showApprovals(section,c) {
  const seats=c.proof?['Test founder 1','Test founder 2']:['Justyn Oliver','Elle Sherwood'];
  for(const name of seats)section.append(n('p',name+' · '+(c.approvals.includes(name)?'Approved':'Pending')));
  if(!savedReady(c))notice(section,'Save a decision for the health stage, question 92 and question 123 before approval.');
  section.append(n('p','Member release stays HELD.'));
}
function showSavedVersion(root,c) {
  root.dataset.savedV4='';
  const style=n('style',
    '[data-saved-v4] .roadmap-source{font:inherit;line-height:1.65;max-width:78ch}'+
    '[data-saved-v4] [data-numeric-editor] form{display:grid;gap:.75rem;grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr))}'+
    '[data-saved-v4] fieldset{margin:0}[data-saved-v4] legend{font-weight:700}'+
    '[data-saved-v4] [data-numeric-editor] textarea{min-height:3.5rem;height:3.5rem}'+
    '[data-saved-v4] [data-numeric-editor] button{grid-column:1/-1}'+
    '[data-saved-v4]>details,[data-saved-v4]>section,[data-saved-v4]>form{background:white;border-radius:12px;margin:1rem 0;padding:1rem}'+
    '[data-saved-v4] button:not(:disabled){background:#154734;color:white}'+
    '[data-saved-v4] summary{padding:.65rem 0} [data-saved-v4] .roadmap-notice{background:#fffefa}');
  root.append(style);
  notice(root,c.seat+' · Member release HELD'+(c.proof?' · Test copy. These decisions do not count for Justyn Oliver or Elle Sherwood.':''));
  const preview=n('section',undefined,'roadmap-preview');
  root.append(preview);
  renderSavedDocument(preview,c);
  renderCanonicalEditor(c,root,preview);
  dialog.scrollTop=0;
  dialog.querySelector('.roadmap-close').focus({preventScroll:true});
}
