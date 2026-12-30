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
    stage:'Health stage',q92:'Question 92',q123:'Question 123'
  }).map(([key,label])=>({path:[key],label,value:doc[key].replace(/\r\n?/g,'\n')})),
  changes(c,controls) {
    const fields={};
    for(const {path:[key],value} of controls)if(value!==c.document[key].replace(/\r\n?/g,'\n'))fields[key]=value;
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
function validTextChanges(root,controls,form) {
  if(root.sectionDirty?.()) {
    notice(form,'Save or undo the Roadmap section edit first.');
    return false;
  }
  if(!controls.some(x=>x.input.value!==x.original)) {
    notice(form,'Change a review item to save a version.');
    return false;
  }
  return true;
}
function savedField(form,f) {
  const key=f.path[0];
  if(key==='stage')form.append(n('h2','Three items for review'),n('p','Questions 92 and 123 below use the current Basecamp wording. Keep each original answer with the edition the person completed. Do not assume the same number means the same question.'));
  form.append(n('p',{
    stage:'Assign the health stage if the evidence supports it. Check the order of the three or four priorities.',
    q92:'92. Are your bowel movements consistent in quality and frequency throughout the average week?',
    q123:'123. How easy is it for you to mentally and physically relax? (1= Very hard to relax, 10=Easily relaxed)'
  }[key]));
  const input=field(form,f.label,f.value);
  input.maxLength=2000;
  return {path:f.path,input,original:f.value};
}
// Only the saved score map supplies the figures on the chart and cards.
// Recognize both saved report formats by label, never by position or score.
const savedDrivers=Object.keys(labels).filter(key=>key!=='overall');
function splitSavedReport(text) {
  const overview=[],cards=new Map(),notes=[];
  let lines=overview;
  for(const raw of text.split(/\r?\n/)) {
    const line=raw.trim();
    const [title,score]=line.split('|',2);
    const key=score&&/^\d{1,3}(?:\s*\/\s*100)?$/.test(score.trim())&&savedDrivers.find(k=>labels[k]===title.trim());
    if(key&&!cards.has(key)) {
      lines=[];
      cards.set(key,lines);
    } else {
      if(/^FOUNDER-ONLY REVIEW NOTES\b/i.test(line))lines=notes;
      lines.push(raw);
    }
  }
  return {overview,cards,notes};
}
const reportHeadings=new Map([
  ['YOUR ROADMAP','Your Roadmap'],['STRENGTHS','Strengths'],
  ['YOUR HEALTH SCORE','Your health score'],['HEALTH SPECTRUM STAGE','Health Spectrum stage'],
  ['PRIORITY DRIVERS','Priority Drivers'],['YOUR PRIMARY HEALTH DRIVERS','Your primary health Drivers'],
  ['HOW YOUR DRIVERS WORK TOGETHER','How your Drivers work together'],
  ['THE TWELVE DRIVERS','The twelve Drivers'],['FOUNDER-ONLY REVIEW NOTES','Founder-only review notes'],
  ['END GOAL','End goal'],['COACH REVIEW','Coach review']
]);
function savedParagraphs(host,lines,level='h3') {
  for(const raw of lines) {
    const line=raw.trim();
    if(!line)continue;
    const [title,...rest]=line.split('|').map(part=>part.trim());
    if(reportHeadings.has(title)) {
      host.append(n(level,reportHeadings.get(title)+(rest.length?' · '+rest.join(' | '):'')));
      continue;
    }
    // The chart replaces the display copy of the score table. Preserve any
    // qualification in the text, and the original table in the full source.
    const score=line.match(/^(.+?):\s*\d{1,3}\s*\/\s*100\b(.*)$/);
    if(score&&Object.values(labels).includes(score[1])) {
      if(score[2].trim())host.append(n('p',score[1]+' '+score[2].trim()));
      continue;
    }
    const sub=line.match(/^(Your answers|Our focus|How we review|What your answers suggest|Why this matters|Coach['’]s recommendations|Daily tracker|Review checklist)(?:$|:\s*(.*)$)/i);
    if(sub) {
      host.append(n(level,sub[1]));
      if(sub[2])host.append(n('p',sub[2]));
    } else host.append(n('p',line));
  }
}
function savedTabs(host,editor=false) {
  const bar=n('div',undefined,'v4-tabs'),tabs=[],panels={};
  const prefix=editor?'v4-edit-':'v4-';
  const entries=editor?
    [['overview','Overview'],...savedDrivers.map(key=>[key,labels[key]]),['recommendations','Recommendations']]:
    [['overview','Overview'],['drivers','12 Drivers'],['plan','40-day plan']];
  bar.setAttribute('role','tablist');
  bar.setAttribute('aria-label',editor?'Edit Roadmap sections':'Saved Roadmap');
  host.append(bar);
  function select(key) {
    for(const [i,tab] of tabs.entries()) {
      const id=entries[i][0],on=key===id;
      tab.setAttribute('aria-selected',String(on));
      tab.tabIndex=on?0:-1;
      panels[id].hidden=!on;
    }
  }
  for(const [key,name] of entries) {
    const tab=button(name,()=>select(key)),panel=n('section');
    tab.id=prefix+'tab-'+key;
    tab.dataset[editor?'v4EditTab':'v4Tab']=key;
    panel.id=prefix+'panel-'+key;
    panel.dataset[editor?'v4EditPanel':'v4Panel']=key;
    if(!editor)panel.tabIndex=0;
    tab.setAttribute('role','tab');
    panel.setAttribute('role','tabpanel');
    tab.setAttribute('aria-controls',panel.id);
    panel.setAttribute('aria-labelledby',tab.id);
    tab.onkeydown=e=>{
      const index=tabs.indexOf(tab);
      const prev=(index+tabs.length-1)%tabs.length,following=(index+1)%tabs.length;
      const next={ArrowLeft:prev,ArrowRight:following,Home:0,End:tabs.length-1,
        ...(editor?{ArrowUp:prev,ArrowDown:following}:{})}[e.key];
      if(!Number.isInteger(next))return;
      e.preventDefault();
      tabs[next].focus();
      tabs[next].click();
    };
    tabs.push(tab);
    panels[key]=panel;
    bar.append(tab);
    host.append(panel);
  }
  select('overview');
  return {panels,select};
}

// Offsets refer to the exact stored string, including the separators between
// fragments. Never reconstruct a Driver from its formatted reading view.
function driverRanges(text) {
  if(typeof text!=='string')return null;
  const heading=text.match(/^[^\r\n]+\r?\n(?:\r?\n)?/);
  if(!heading)return null;
  const start=heading[0].length;
  const before=index=>index-(text.slice(0,index).match(/(?:\r?\n){1,2}$/)?.[0].length||0);
  const source=text.search(/^Your answers\r?\nFounder review only · Submitted questionnaire/m);
  const end=source<0?text.length:before(source);
  const body=text.slice(start,end);
  if(!body.trim())return null;
  const parts={narrative:[start,end],source};
  const steps=[...body.matchAll(/^Coach['’]s recommendations\r?\n/gm)];
  if(!steps.length)return parts;
  const reviews=[...body.matchAll(/^How we review\r?\n/gm)];
  if(steps.length!==1||reviews.length!==1)return null;
  const first=start+steps[0].index,last=start+reviews[0].index;
  parts.narrative=[start,before(first)];
  parts.advice=[first+steps[0][0].length,before(last)];
  parts.review=[last+reviews[0][0].length,end];
  if([parts.narrative,parts.advice,parts.review].some(range=>!text.slice(...range).trim()))return null;
  return parts;
}
function editedSection(text,{start,end,input}) {
  // Textareas expose LF even for CRLF reports. Reuse the original endings
  // and apply the local convention to any newly inserted lines.
  const endings=text.slice(start,end).match(/\r?\n/g)||[];
  const eol=endings[0]||text.match(/\r?\n/)?.[0]||'\n';
  let i=0;
  return text.slice(0,start)+input.value.replace(/\n/g,()=>endings[i++]||eol)+text.slice(end);
}
function sectionEditor(root,c) {
  const form=n('form',undefined,'roadmap-editor');
  form.dataset.v4Editor='';
  form.append(n('h2','Edit Roadmap sections'));
  root.append(form);
  const sections=c.sections;
  const keys=['overview',...savedDrivers,'recommendations'];
  const drivers=new Map(savedDrivers.map(key=>[key,driverRanges(sections?.[key])]));
  if(keys.some(key=>typeof sections?.[key]!=='string'||!sections[key].trim())||
    savedDrivers.some(key=>!drivers.get(key))) {
    notice(form,'We couldn’t verify the sections in this Roadmap. You can still read the full text above.');
    return;
  }
  const approved=c.approvals.length>0;
  form.append(n('p',approved?'This version has an approval. Its sections are read-only.':
    'Edit one field at a time. Saving keeps the Roadmap in Founder review.'));
  const {panels,select}=savedTabs(form,true);
  const status=n('p'),save=n('button','Save section'),undo=button('Undo changes',reset);
  status.dataset.v4SectionStatus='';
  status.setAttribute('role','status');
  save.type='submit';
  undo.dataset.v4Undo='';
  const actions=n('div',undefined,'v4-edit-actions');
  actions.append(save,undo);
  form.insertBefore(status,panels.overview);
  form.append(actions);
  const fields=[],steps=n('div',undefined,'v4-edit-coaching');
  if([...drivers.values()].some(parts=>parts.advice)) {
    panels.recommendations.append(n('h3','Coach’s recommendations'),steps);
  }
  function add(key,part,name,[start,end]=[0,sections[key].length]) {
    const panel=part==='advice'?'recommendations':key;
    const input=field(part==='advice'?steps:panels[panel],name,sections[key].slice(start,end));
    if(part==='narrative') {
      const title=n('span',sections[key].slice(0,start));
      title.dataset.v4DriverHeading=key;
      input.parentNode.replaceChildren(title,input);
    }
    input.dataset.v4Part=part;
    if(part==='advice')input.dataset.v4DriverRecommendation=key;
    input.removeAttribute('maxlength');
    input.rows=14;
    input.autocomplete='off';
    input.addEventListener('input',update);
    fields.push({key,panel,name,input,start,end,original:input.value});
  }
  add('overview','overview','Overview');
  for(const [key,{narrative,source,advice,review}] of drivers) {
    const raw=sections[key],panel=panels[key];
    add(key,'narrative',labels[key],narrative);
    if(advice) {
      panel.append(n('p','You’ll find this Driver’s coaching steps on the Recommendations tab.'));
      add(key,'review','How we review',review);
      add(key,'advice',labels[key]+' recommendations',advice);
    }
    if(source>=0) {
      const answers=n('details');
      answers.dataset.v4DriverAnswers=key;
      answers.append(n('summary','View submitted answers'),n('p',raw.slice(source)));
      panel.append(answers);
    }
  }
  const plan=sections.recommendations===c.document.plan;
  const heading=plan?null:sections.recommendations.match(/^[ \t]*RECOMMENDATIONS[ \t]*\r?\n(?:\r?\n)?/);
  add('recommendations','recommendations',plan?'40-day plan':heading?.[0]||'Recommendations',
    [heading?.[0].length||0,sections.recommendations.length]);
  const changed=()=>fields.filter(f=>f.input.value!==f.original);
  root.sectionDirty=()=>changed().length>0;
  function reset(){
    for(const f of fields)f.input.value=f.original;
    update();
  }
  function update(){
    const edits=changed();
    for(const f of fields)f.input.readOnly=approved||!!edits.length&&!edits.includes(f);
    save.disabled=approved||edits.length!==1;
    undo.disabled=approved||!edits.length;
    status.textContent=edits.length===1?'Unsaved changes in '+edits[0].name+'.':'';
  }
  update();
  form.onsubmit=async event=>{
    event.preventDefault();
    const edits=changed();
    if(busy||context!==c||root.canonicalHistoricalPreview||!c.can_edit||c.approvals.length||edits.length!==1)return;
    const {key,panel,input,name}=edits[0];
    if(root.flagsDirty?.()||root.numericEditorDirty?.()) {
      status.textContent='Undo your score or review item changes before saving this section.';
      return;
    }
    select(panel);
    const text=editedSection(sections[key],edits[0]);
    if(!input.value.trim()||Array.from(text).length>60000) {
      status.textContent='Enter text and keep the whole section within 60,000 characters.';
      input.focus();
      return;
    }
    if(drivers.has(key)) {
      const parsed=driverRanges(text);
      if(!parsed||!!parsed.advice!==!!drivers.get(key).advice) {
        status.textContent='Keep the section headings in place. Edit the text under each heading.';
        input.focus();
        return;
      }
    }
    busy=true;
    clearTimeout(timer);
    const task=guard.begin(),restore=fenceCanonicalControls(root);
    status.textContent='Saving '+name+'…';
    try {
      const saved=await api('save_section',c.report_id,{...savedTarget(c),section:key,text},task);
      if(!saved)return;
      const next=await api('read',c.report_id,savedSelectors(c),task);
      if(!next)return;
      if(next.version!==c.version||next.review_revision!==c.review_revision+1||
        ['history','approvals'].some(k=>JSON.stringify(next[k])!==JSON.stringify(c[k]))||
        ['scores','stage','q92','q123'].some(k=>JSON.stringify(next.document[k])!==JSON.stringify(c.document[k]))||
        keys.some(id=>next.sections?.[id]!==(id===key?text:sections[id])))throw Error();
      context=next;
      busy=false;
      render();
      scheduleCheck();
      const tab=dialog.querySelector('[data-v4-edit-tab="'+panel+'"]');
      tab.click();
      tab.focus({preventScroll:true});
      tab.scrollIntoView({block:'nearest',inline:'nearest'});
      dialog.querySelector('[data-v4-editor] h2').scrollIntoView({block:'start'});
      dialog.querySelector('[data-v4-section-status]').textContent=name+' saved. Member release stays HELD.';
    } catch {
      if(guard.current(task))failClosed('We couldn’t confirm the save. Reopen the Roadmap to check this section.');
    } finally {
      if(context===c&&guard.current(task)){restore();busy=false;scheduleCheck();}
    }
  };
}

function savedRadial(host,scores,openCard) {
  const chart=n('div',undefined,'v4-chart'),wheel=n('div',undefined,'v4-wheel'),list=n('div',undefined,'v4-scores');
  chart.dataset.v4Radial='';
  // Equal sectors share a 0 to 100 scale. The numbered key is also the
  // keyboard interface for the chart. No color threshold implies a diagnosis.
  function svg(tag,attrs) {
    const el=document.createElementNS('http://www.w3.org/2000/svg',tag);
    for(const [key,value] of Object.entries(attrs))el.setAttribute(key,value);
    return el;
  }
  const graphic=svg('svg',{viewBox:'-180 -180 360 360','aria-hidden':'true',focusable:'false'});
  const point=(angle,r)=>[Math.sin(angle)*r,-Math.cos(angle)*r].join(',');
  const center=n('div',undefined,'v4-center'),total=n('strong',scores[labels.overall]);
  total.dataset.v4Overall='';
  center.append(n('span','Overall health'),total,n('span','out of 100'));
  wheel.append(graphic,center);
  savedDrivers.forEach((key,i)=>{
    const name=labels[key],value=scores[name],id=String(i+1).padStart(2,'0');
    const angle=i*Math.PI/6,a=angle-.238,b=angle+.238;
    const sector=r=>'M'+point(a,79)+' L'+point(a,r)+' A'+r+' '+r+' 0 0 1 '+point(b,r)+' L'+point(b,79)+' A79 79 0 0 0 '+point(a,79)+' Z';
    const segment=svg('g',{'data-v4-segment':key});
    segment.append(svg('path',{d:sector(151),fill:'#e5eee9'}));
    if(value)segment.append(svg('path',{d:sector(79+.72*value),fill:key==='wise_budgeting'?'#916628':'#247058'}));
    const index=svg('text',{x:Math.sin(angle)*166,y:-Math.cos(angle)*166+5,'text-anchor':'middle',fill:'#154734'});
    index.textContent=id;
    segment.append(index);
    graphic.append(segment);
    const item=button('',()=>openCard(key));
    item.dataset.v4Score=key;
    item.setAttribute('aria-label',name+', '+value+' out of 100. Open Driver');
    item.append(n('span',id,'v4-index'),n('span',name),n('strong',value));
    const highlight=on=>{
      segment.classList.toggle('v4-highlight',on);
      item.classList.toggle('v4-highlight',on);
    };
    item.onfocus=segment.onmouseenter=item.onmouseenter=()=>highlight(true);
    item.onblur=segment.onmouseleave=item.onmouseleave=()=>highlight(false);
    segment.onclick=()=>item.click();
    list.append(item);
  });
  chart.append(wheel,list);
  host.append(n('h3','Scores by Driver'),n('p','Choose a Driver to read its section. Scores run from 0 to 100. Wise Budgeting is a separate planning score.'),chart);
}
function savedDriverCards(host,c,cards) {
  const summaries=new Map();
  host.append(n('h3','The 12 Drivers'));
  for(const key of savedDrivers) {
    const card=n('details',undefined,'v4-card'),summary=n('summary'),score=n('strong',c.document.scores[labels[key]]);
    card.dataset.v4Driver=key;
    score.dataset.v4DriverScore='';
    summary.setAttribute('aria-label',labels[key]+', '+score.textContent+' out of 100');
    summary.append(n('span',labels[key]),score);
    card.append(summary);
    if(key==='wise_budgeting')card.append(n('p','Separate planning score.'));
    if(cards.get(key)?.some(line=>line.trim()))savedParagraphs(card,cards.get(key),'h4');
    else card.append(n('p','This heading could not be matched. Check the full Roadmap below.'));
    host.append(card);
    summaries.set(key,summary);
  }
  return key=>{
    const summary=summaries.get(key);
    summary.parentNode.open=true;
    summary.focus({preventScroll:true});
    summary.scrollIntoView({block:'start'});
  };
}
function savedPlan(host,text) {
  const intro=[],footer=[],blocks=Array.from({length:4},()=>({title:'',intro:[],days:[]}));
  let lines=intro;
  for(const line of text.split(/\r?\n/)) {
    const phase=line.match(/^DAYS\s+(1|11|21|31)\s*[–-]\s*(10|20|30|40)\s*\|\s*(.*)$/i);
    const day=line.match(/^Day (\d+):\s*(.*)$/);
    if(phase&&+phase[2]===+phase[1]+9) {
      const block=blocks[(+phase[1]-1)/10];
      block.title=phase[3];
      lines=block.intro;
    } else if(day) {
      const number=+day[1];
      lines=[day[2]];
      blocks[Math.floor((number-1)/10)].days.push({number,lines});
    } else {
      if(line.trim()==='COACH REVIEW')lines=footer;
      lines.push(line);
    }
  }
  host.append(n('h3','40-day plan'));
  savedParagraphs(host,intro);
  // Checkboxes describe the reviewer's reading progress in this view only.
  // Never put them in the correction form or persist them on the device.
  const tracker=n('fieldset',undefined,'v4-tracker'),grid=n('div'),count=n('span','0 of 40 days reviewed');
  tracker.dataset.v4Tracker='';
  count.dataset.v4Progress='';
  count.setAttribute('role','status');
  tracker.append(n('legend','Review tracker'),count,n('p','Check off days as you read. These marks clear when you leave this version. They do not record member progress.'),grid);
  host.append(tracker);
  blocks.forEach(({title,intro,days},i)=>{
    const phase=n('details',undefined,'v4-phase');
    phase.dataset.v4Phase=i+1;
    phase.open=i===0;
    phase.append(n('summary','Days '+(i*10+1)+' to '+(i*10+10)+(title?' · '+title:'')));
    savedParagraphs(phase,intro,'h4');
    for(const {number,lines} of days) {
      const row=n('details',undefined,'v4-day'),input=n('input'),label=n('label');
      row.dataset.v4Day=number;
      row.open=number===1;
      const tag=lines[0].match(/^(MILESTONE|END GOAL)\b/i);
      row.append(n('summary','Day '+number+(tag?' · '+tag[1]:'')));
      savedParagraphs(row,lines,'h4');
      phase.append(row);
      input.type='checkbox';
      input.autocomplete='off';
      input.dataset.v4Track=number;
      input.setAttribute('aria-label','Day '+number+' reviewed');
      input.onchange=()=>{
        count.textContent=grid.querySelectorAll(':checked').length+' of 40 days reviewed';
        row.classList.toggle('v4-reviewed',input.checked);
      };
      label.append(input,n('span',number));
      grid.append(label);
    }
    host.append(phase);
  });
  savedParagraphs(host,footer);
}
function savedNotes(panels,notes,select,openCard) {
  const general=[],groups=new Map();
  let current=general;
  for(const line of notes) {
    const match=line.trim().match(/^Source answers \| (.+)$/);
    const key=match&&savedDrivers.find(id=>labels[id]===match[1]);
    if(key&&!groups.has(key)) {
      current=[];
      groups.set(key,current);
    } else current.push(line);
  }
  savedParagraphs(panels.overview,general);
  for(const [key,answers] of groups) {
    const evidence=n('details'),summary=n('summary','Source answers · '+labels[key]);
    evidence.dataset.v4Evidence=key;
    evidence.append(summary);
    for(const line of answers)if(line.trim())evidence.append(n('p',line.trim()));
    evidence.append(button('Return to '+labels[key],()=>{select('drivers');openCard(key);}));
    panels.overview.append(evidence);
    const card=panels.drivers.querySelector('[data-v4-driver="'+key+'"]');
    card.append(button('View source answers',()=>{
      select('overview');
      evidence.open=true;
      summary.focus({preventScroll:true});
      summary.scrollIntoView({block:'start'});
    }));
  }
}
function savedViewer(c) {
  const viewer=n('div',undefined,'v4-viewer'),{panels,select}=savedTabs(viewer);
  viewer.dataset.v4Viewer='';
  const {overview,cards,notes}=splitSavedReport(c.document.body);
  const openCard=savedDriverCards(panels.drivers,c,cards);
  const start=overview.findIndex(line=>line.trim()==='YOUR ROADMAP');
  const next=overview.findIndex((line,i)=>i>start&&reportHeadings.has(line.split('|',1)[0].trim()));
  const split=start<0?0:next<0?overview.length:next;
  savedParagraphs(panels.overview,overview.slice(0,split));
  savedRadial(panels.overview,c.document.scores,key=>{select('drivers');openCard(key);});
  savedParagraphs(panels.overview,overview.slice(split));
  savedNotes(panels,notes,select,openCard);
  savedPlan(panels.plan,window.RVARoadmapCopy.copy(c.document.plan));
  return viewer;
}
function showSavedText(host,c) {
  host.replaceChildren(n('h2',c.title+' · Version '+c.version));
  if(c.version!==context.version) {
    notice(host,'You are reading an earlier version. Editing and approval are paused.');
    host.append(button('Return to version '+context.version,()=>{
      if(!busy)open(context.report_id,canonicalSelectors(context));
    }));
  }
  // Source text stays available even if an edited heading no longer parses.
  try { host.append(savedViewer(c)); }
  catch { notice(host,'The interactive view is unavailable. Open the full text below.'); }
  for(const [key,label] of [['body','Full Roadmap'],['plan','40-day plan']]) {
    const details=n('details'), text=n('pre',key==='plan'?window.RVARoadmapCopy.copy(c.document.plan):c.document.body,'roadmap-source');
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
function savedShortcuts(root) {
  const bar=n('nav',undefined,'v4-shortcuts'),close=dialog.querySelector('.roadmap-close');
  bar.setAttribute('aria-label','Founder review sections');
  const history=root.querySelector(':scope > details');
  history.dataset.v4History='';
  for(const [label,selector] of [
    ['Report','.roadmap-preview h2'],['Edit sections','[data-v4-editor] h2'],['Review items','[data-v4-flags] h2'],
    ['Scores','[data-numeric-editor] h2'],['Approval','[data-canonical-workflow] h2'],
    ['History','[data-v4-history] summary']
  ]) {
    bar.append(button(label,()=>{
      const target=root.querySelector(selector);
      if(!target)return;
      if(target.parentElement===history)history.open=true;
      if(target.tagName!=='SUMMARY')target.tabIndex=-1;
      target.focus({preventScroll:true});
      target.scrollIntoView({block:'start'});
    }));
  }
  bar.append(close);
  dialog.prepend(bar);
}
const viewerStyles=`
.roadmap-dialog .v4-shortcuts{position:sticky;top:0;z-index:2;display:flex;align-items:center;justify-content:center;gap:.5rem;flex-wrap:wrap;padding:.4rem;background:#154734}
.roadmap-dialog .v4-shortcuts button{position:static;min-height:44px;padding:.4rem .8rem;border-radius:.55rem;background:transparent;color:white;border:1px solid transparent;font:600 .93rem/1.2 system-ui,sans-serif;cursor:pointer}
.roadmap-dialog .v4-shortcuts .roadmap-close{background:white;color:#154734;margin-left:clamp(0px,5vw,4rem)}
.roadmap-dialog .v4-shortcuts button:hover{background:#e6f2e9;color:#154734}
.roadmap-dialog .v4-shortcuts button:focus-visible{outline:3px solid #f1c679}
[data-saved-v4] :is(h2,summary,input,textarea,button){scroll-margin-top:4rem}
@media(max-width:760px){
 .roadmap-dialog .v4-shortcuts{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:0}
 .roadmap-dialog .v4-shortcuts button{padding:.2rem;font-size:.84rem}
 .roadmap-dialog .v4-shortcuts .roadmap-close{margin:0;grid-column:span 2}
 [data-saved-v4].roadmap-workspace :is(h2,summary,input,textarea,button,[role=tabpanel]){scroll-margin-top:6.8rem}
}
@media print{.roadmap-dialog .v4-shortcuts{display:none}}
[data-saved-v4]{--stroke:#d8e4dc;--tint:#f2f7f4;--muted:#405e52}
[data-saved-v4]>h1{margin:0 0 .25rem}
[data-saved-v4]>p{margin:.3rem 0}
[data-saved-v4] .roadmap-preview>h2{margin:.3rem 0 1rem}
[data-saved-v4] .roadmap-preview>details{border-top:1px solid var(--stroke)}
[data-saved-v4] .v4-viewer{line-height:1.6;padding-bottom:1.2rem}
[data-saved-v4] .v4-tabs{display:flex;padding:.3rem;border-radius:.8rem;background:var(--tint);gap:.3rem}
[data-saved-v4] .v4-tabs button{flex:1;padding:.5rem .15rem;font-weight:650;border:0}
[data-saved-v4] .v4-tabs [aria-selected=false]:not(:disabled){background:transparent;color:var(--emerald)}
[data-saved-v4] .v4-tabs [aria-selected=false]:hover{background:#dfede4}
[data-v4-editor] h2{margin:0}
[data-v4-editor] p{margin:.5rem 0 1rem}
[data-v4-editor] .v4-tabs{display:grid;grid-template-columns:repeat(4,minmax(0,1fr))}
[data-v4-editor] .v4-tabs button{font-size:.94rem;line-height:1.25}
[data-v4-editor] .v4-tabs button:is(:first-child,:last-child){grid-column:span 2}
[data-v4-editor] textarea{font-weight:400;line-height:1.6;height:clamp(17rem,42vh,34rem);scroll-margin-bottom:5rem}
[data-v4-editor] [role=tabpanel]:has([data-v4-part=review]) [data-v4-part=narrative]{height:clamp(11rem,24vh,18rem)}
[data-v4-editor] .v4-edit-coaching{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,24rem),1fr));gap:.8rem}
[data-v4-editor] .v4-edit-coaching label{display:flex;flex-direction:column;justify-content:space-between}
[data-v4-editor] textarea:is([data-v4-part=advice],[data-v4-part=review]){height:10rem}
[data-v4-editor] [data-v4-driver-answers] p{white-space:pre-wrap;overflow-wrap:anywhere}
[data-v4-editor] [data-v4-driver-answers] summary{cursor:pointer;font-weight:600}
[data-v4-editor] [data-v4-section-status]{font-weight:600;color:var(--emerald)}
[data-v4-editor] .v4-edit-actions{display:flex;flex-wrap:wrap;gap:.5rem;position:sticky;bottom:0;background:white;padding-block:.6rem}
[data-v4-editor] button[data-v4-undo]:not(:disabled){background:white;color:var(--emerald)}
[data-v4-editor] :focus-visible{outline:3px solid #925809;outline-offset:2px}
@media(max-width:760px){
 [data-v4-editor] .v4-tabs{display:flex;overflow-x:auto;scroll-snap-type:x proximity;padding:.4rem}
 [data-v4-editor] .v4-tabs button{flex:none;padding:.5rem .8rem;scroll-snap-align:center}
}
[data-saved-v4] .v4-viewer :is(h3,h4){font:700 1.35rem/1.3 Georgia,serif;color:var(--emerald);margin:1.4rem 0 .5rem}
[data-saved-v4] .v4-viewer h4{font:700 1rem/1.45 system-ui,sans-serif;margin:1rem 0 .25rem}
[data-saved-v4] .v4-viewer p{max-width:78ch;margin:.35rem 0 .8rem;white-space:pre-wrap}
[data-saved-v4] [role=tabpanel]{scroll-margin-top:4rem}
[data-saved-v4] .v4-viewer :focus-visible{outline:3px solid #925809;outline-offset:3px}
[data-saved-v4] .v4-chart{display:grid;grid-template-columns:minmax(15rem,36%) 1fr;align-items:center;gap:1.15rem;border-block:1px solid var(--stroke);margin:1rem 0 1.6rem;padding:1rem 0}
[data-saved-v4] .v4-wheel{width:100%;max-width:23rem;position:relative;margin:auto;font-variant-numeric:tabular-nums}
[data-saved-v4] .v4-wheel svg{display:block;width:100%;font:650 14px system-ui,sans-serif}
[data-saved-v4] .v4-wheel g{cursor:pointer}
[data-saved-v4] .v4-wheel g.v4-highlight path:first-child{stroke:#9c6f27;stroke-width:3}
[data-saved-v4] .v4-center{position:absolute;inset:29%;display:grid;align-content:center;justify-items:center;color:var(--muted);font-size:clamp(.68rem,1.35vw,.9rem);pointer-events:none}
[data-saved-v4] .v4-center strong{font:700 clamp(2rem,4vw,3rem)/1.1 Georgia,serif;color:var(--emerald)}
[data-saved-v4] .v4-scores{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:.5rem}
[data-saved-v4] button[data-v4-score]:not(:disabled){display:grid;grid-template-columns:auto 1fr auto;gap:.5rem;align-items:center;padding:.55rem .6rem;text-align:left;line-height:1.25;border:1px solid var(--stroke);background:white;color:var(--emerald);font-size:.94rem;font-weight:600}
[data-saved-v4] button[data-v4-score].v4-highlight:not(:disabled){background:var(--tint);border-color:var(--emerald)}
[data-saved-v4] .v4-index{color:var(--muted);font:600 .78rem system-ui,sans-serif;font-variant-numeric:tabular-nums}
[data-saved-v4] :is([data-v4-score],[data-v4-driver]) strong{font-size:1.1rem;font-variant-numeric:tabular-nums}
[data-saved-v4] .v4-viewer details{padding:.1rem 1rem;border:1px solid var(--stroke);border-radius:.75rem;margin:.6rem 0;background:white}
[data-saved-v4] .v4-viewer details[open]{padding-bottom:.5rem;border-color:#88ac98}
[data-saved-v4] .v4-viewer summary{display:flex;align-items:center;gap:.65rem;line-height:1.35;color:var(--emerald);list-style:none}
[data-saved-v4] .v4-viewer summary::-webkit-details-marker{display:none}
[data-saved-v4] .v4-viewer summary:before{content:"";width:.5rem;height:.5rem;flex:none;border:solid currentColor;border-width:0 2px 2px 0;transform:rotate(-45deg)}
[data-saved-v4] .v4-viewer details[open]>summary:before{transform:rotate(45deg)}
[data-saved-v4] .v4-viewer details[open]>summary{border-bottom:1px solid var(--stroke);margin-bottom:.6rem}
[data-saved-v4] .v4-viewer summary:hover{color:#865718}
[data-saved-v4] [data-v4-driver-score]{margin-left:auto;background:var(--tint);padding:.15rem .6rem;border-radius:.4rem}
[data-saved-v4] .v4-viewer .v4-phase{background:var(--tint)}
[data-saved-v4] .v4-viewer .v4-reviewed{border-left:5px solid #247058}
[data-saved-v4] .v4-viewer .v4-tracker{margin:1.5rem 0;background:var(--tint);border-color:var(--stroke)}
[data-saved-v4] .v4-tracker p{font-size:.92rem;color:var(--muted)}
[data-saved-v4] .v4-tracker>div{display:grid;grid-template-columns:repeat(10,minmax(0,1fr));gap:.38rem}
[data-saved-v4] .v4-tracker label{display:flex;align-items:center;justify-content:center;gap:.35rem;margin:0;background:white;min-height:44px;border-radius:.5rem;border:1px solid var(--stroke);cursor:pointer}
[data-saved-v4] .v4-tracker input{height:1.05rem;width:1.05rem;min-height:0;padding:0;margin:0;accent-color:var(--emerald);cursor:pointer}
[data-saved-v4] .v4-tracker label:has(:checked){background:#d4e9dd;border-color:var(--emerald)}
@media(max-width:920px){
 [data-saved-v4] .v4-chart{grid-template-columns:1fr}
 [data-saved-v4] .v4-tracker>div{grid-template-columns:repeat(5,minmax(0,1fr))}
}
@media(max-width:580px){
 [data-saved-v4].roadmap-workspace{padding:.6rem}
 [data-saved-v4] .v4-scores{grid-template-columns:1fr}
 [data-saved-v4] .v4-tabs button{font-size:.88rem}
 [data-saved-v4] .v4-tracker label{flex-direction:column;gap:0;font-size:.85rem}
 [data-saved-v4] .v4-viewer :is(.v4-tracker,details){padding-inline:.6rem}
}`;
function showSavedVersion(root,c) {
  root.dataset.savedV4='';
  const style=n('style',viewerStyles+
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
  sectionEditor(root,c);
  renderCanonicalEditor(c,root,preview);
  if(!dialog)return;
  savedShortcuts(root);
  dialog.scrollTop=0;
  dialog.querySelector('.roadmap-close').focus({preventScroll:true});
}
