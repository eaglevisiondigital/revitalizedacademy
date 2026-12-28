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
    if(key==='stage')form.append(n('h2','Three items for review'),n('p','Questions 92 and 123 below use the current Basecamp wording. Keep each original answer with the edition the person completed. Do not assume the same number means the same question.'));
    form.append(n('p',{
      stage:'Assign the health stage if the evidence supports it. Check the order of the three or four priorities.',
      q92:'92. Are your bowel movements consistent in quality and frequency throughout the average week?',
      q123:'123. How easy is it for you to mentally and physically relax? (1= Very hard to relax, 10=Easily relaxed)'
    }[key]));
  }
  const input=field(parent,f.label,f.value);
  input.maxLength=parent===form?2000:60000;
  if(parent!==form){input.rows=18;input.minLength=100;input.required=true;}
  return {path:f.path,input};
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
  ['END GOAL','End goal'],['COACH REVIEW','Coach review'],['P.A.T.H.S','P.A.T.H.S']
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
function savedTabs(host) {
  const bar=n('div',undefined,'v4-tabs'),tabs=[],panels={};
  bar.setAttribute('role','tablist');
  bar.setAttribute('aria-label','Saved Roadmap');
  host.append(bar);
  function select(key) {
    for(const tab of tabs) {
      const on=key===tab.dataset.v4Tab;
      tab.setAttribute('aria-selected',String(on));
      tab.tabIndex=on?0:-1;
      panels[tab.dataset.v4Tab].hidden=!on;
    }
  }
  for(const [key,name] of [['overview','Overview'],['drivers','12 Drivers'],['plan','40-day plan']]) {
    const tab=button(name,()=>select(key)),panel=n('section');
    tab.id='v4-tab-'+key;
    tab.dataset.v4Tab=key;
    panel.id='v4-panel-'+key;
    panel.dataset.v4Panel=key;
    panel.tabIndex=0;
    tab.setAttribute('role','tab');
    panel.setAttribute('role','tabpanel');
    tab.setAttribute('aria-controls',panel.id);
    panel.setAttribute('aria-labelledby',tab.id);
    tab.onkeydown=e=>{
      const index=tabs.indexOf(tab);
      const next={ArrowLeft:(index+tabs.length-1)%tabs.length,ArrowRight:(index+1)%tabs.length,Home:0,End:tabs.length-1}[e.key];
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
// MK11 runs clockwise from the top. Keep the assessment numbers even where
// the pictured order differs, and always read and open by saved Driver key.
const matrixGroups=[
  ['Energized','Cellular Hydration','#fff89a',['cellular_hydration','systemic_detoxification','electrobiology_rhythms']],
  ['Refined','Cellular Detoxification','#f5b2b5',['gastrointestinal_renovation','hormone_balancing','neural_repatterning']],
  ['Athletic','Cellular Nourishment','#9ae5f4',['the_living_diet','functional_training','holistic_recovery']],
  ['Organized','Cellular Regeneration','#dbbcdf',['momentum_regimens','mentality_realignment','wise_budgeting']]
];
// Display only. The Founder scoring workbook's proposed Driver colors do
// not assign health stages or change any saved score.
const driverColors=[
  {max:49,range:'low',label:'Low 0–49'},
  {max:79,range:'mid',label:'Mid 50–79'},
  {max:100,range:'high',label:'High 80–100'}
];
function savedRadial(host,scores,openCard) {
  const chart=n('div',undefined,'v4-chart'),wheel=n('div',undefined,'v4-wheel'),list=n('div',undefined,'v4-scores');
  chart.dataset.v4Radial='';
  function svg(tag,attrs) {
    const el=document.createElementNS('http://www.w3.org/2000/svg',tag);
    for(const [key,value] of Object.entries(attrs))el.setAttribute(key,value);
    return el;
  }
  const graphic=svg('svg',{viewBox:'-210 -210 420 420','aria-hidden':'true',focusable:'false'});
  const point=(angle,r)=>[Math.sin(angle)*r,-Math.cos(angle)*r].join(',');
  const arc=(r,end,clockwise)=>' A'+r+' '+r+' 0 0 '+clockwise+' '+point(end,r);
  const sector=(a,b,inner,outer)=>'M'+point(a,inner)+' L'+point(a,outer)+arc(outer,b,1)+' L'+point(b,inner)+arc(inner,a,0)+' Z';
  const center=n('div',undefined,'v4-center'),total=n('strong',scores[labels.overall]);
  total.dataset.v4Overall='';
  center.append(n('span','Overall health'),total,n('span','out of 100'));
  wheel.append(graphic,center);
  const legend=n('div',undefined,'v4-scale');
  for(const {range,label} of driverColors) {
    const swatch=n('span',label);
    swatch.dataset.v4Range=range;
    legend.append(swatch);
  }
  graphic.append(svg('path',{d:'M-143 -143L143 143M143 -143L-143 143',stroke:'#7cdb92','stroke-width':11}),
    svg('circle',{r:72,fill:'white',stroke:'#154734','stroke-width':1.5}));
  matrixGroups.forEach(([title,principle,tint,keys],i)=>{
    const angle=i*Math.PI/2,a=angle-.74,b=angle+.74;
    const quadrant=svg('g',{'data-v4-quadrant':title});
    // Reverse the lower arc so its text is upright.
    const pathId='v4-arc-'+title;
    const curve=i===2?'M'+point(b,191)+arc(191,a,0):'M'+point(a,177)+arc(177,b,1);
    const caption=svg('text',{'text-anchor':'middle',class:'v4-caption'});
    const text=svg('textPath',{href:'#'+pathId,startOffset:'50%'});
    text.textContent=title;
    caption.append(text);
    quadrant.append(svg('path',{d:sector(a,b,164,204),fill:tint}),
      svg('path',{id:pathId,d:curve,fill:'none'}),caption);
    graphic.append(quadrant);

    // The grouped key is also the keyboard and screen reader interface.
    const group=n('div',undefined,'v4-group'),heading=n('h4',title);
    group.setAttribute('role','group');
    group.setAttribute('aria-label',title+', '+principle);
    heading.style.backgroundColor=tint;
    heading.append(n('span',principle));
    group.append(heading);
    list.append(group);
    keys.forEach((key,j)=>{
      const name=labels[key],value=scores[name],id=String(savedDrivers.indexOf(key)+1).padStart(2,'0');
      const {range}=driverColors.find(color=>value<=color.max);
      const theta=angle+(j-1)*.49;
      const bar=r=>sector(theta-.226,theta+.226,78,r);
      const segment=svg('g',{'data-v4-segment':key,'data-v4-range':range});
      const tooltip=svg('title',{});
      tooltip.textContent=id+' · '+name+' · '+value+' / 100';
      segment.append(tooltip,svg('path',{d:bar(125),fill:'#e5eee9'}));
      if(value)segment.append(svg('path',{d:bar(78+.47*value),class:'v4-fill'}));
      // A numbered marker keeps zero visible without inventing bar length.
      const x=Math.sin(theta)*144,y=-Math.cos(theta)*144;
      const index=svg('text',{x,y:y+5,'text-anchor':'middle'});
      index.textContent=id;
      segment.append(svg('circle',{cx:x,cy:y,r:15,class:'v4-fill'}),index);
      quadrant.append(segment);
      const item=button('',()=>openCard(key));
      item.dataset.v4Score=key;
      item.dataset.v4Range=range;
      item.setAttribute('aria-label',id+' '+name+', '+value+' out of 100. Open Driver');
      item.append(n('span',id,'v4-index'),n('span',name),n('strong',value));
      const highlight=on=>{
        segment.classList.toggle('v4-highlight',on);
        item.classList.toggle('v4-highlight',on);
      };
      item.onfocus=segment.onmouseenter=item.onmouseenter=()=>highlight(true);
      item.onblur=segment.onmouseleave=item.onmouseleave=()=>highlight(false);
      segment.onclick=()=>item.click();
      group.append(item);
    });
  });
  const figure=n('div');
  figure.append(wheel,legend);
  chart.append(figure,list);
  host.append(n('h3','Scores by Driver'),n('p','Select a Driver to read its section. The numbers match the assessment.'),chart);
}
// Render saved answer rows as text, never as headings or score instructions.
function savedAnswers(key,lines,overview=false) {
  const group=n('details'),name='Source answers · '+labels[key];
  const summary=n('summary',overview?name:'Source answers');
  if(overview)group.dataset.v4Evidence=key;
  else {
    group.dataset.v4Answers=key;
    summary.setAttribute('aria-label',name);
  }
  group.append(summary);
  for(const line of lines)if(line.trim())group.append(n('p',line));
  return group;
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
    const lines=cards.get(key)||[];
    // Current V4 cards end with the questionnaire block after How we review.
    const start=lines.findIndex(line=>/^Your answers:?$/i.test(line.trim()));
    if(start>=0 && lines.slice(start+1).some(line=>line.trim())) {
      savedParagraphs(card,lines.slice(0,start),'h4');
      card.append(savedAnswers(key,lines.slice(start+1)));
    } else if(lines.some(line=>line.trim()))savedParagraphs(card,lines,'h4');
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
    const evidence=savedAnswers(key,answers,true),summary=evidence.querySelector('summary');
    evidence.append(button('Return to '+labels[key],()=>{select('drivers');openCard(key);}));
    panels.overview.append(evidence);
    const card=panels.drivers.querySelector('[data-v4-driver="'+key+'"]');
    // Earlier versions can have the answers only in Founder notes.
    let inline=card.querySelector('[data-v4-answers]');
    if(!inline && answers.some(line=>line.trim())) {
      inline=savedAnswers(key,answers);
      card.append(inline);
    }
    inline?.append(button('Open in Overview',()=>{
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
  savedPlan(panels.plan,c.document.plan);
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
function savedShortcuts(root) {
  const bar=n('nav',undefined,'v4-shortcuts'),close=dialog.querySelector('.roadmap-close');
  bar.setAttribute('aria-label','Founder review sections');
  const history=root.querySelector(':scope > details');
  history.dataset.v4History='';
  for(const [label,selector] of [
    ['Report','.roadmap-preview h2'],['Review items','[data-v4-flags] h2'],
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
 .roadmap-dialog .v4-shortcuts{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:0}
 .roadmap-dialog .v4-shortcuts button{padding:.2rem;font-size:.84rem}
 .roadmap-dialog .v4-shortcuts .roadmap-close{margin:0}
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
[data-saved-v4] .v4-viewer :is(h3,h4){font:700 1.35rem/1.3 Georgia,serif;color:var(--emerald);margin:1.4rem 0 .5rem}
[data-saved-v4] .v4-viewer h4{font:700 1rem/1.45 system-ui,sans-serif;margin:1rem 0 .25rem}
[data-saved-v4] .v4-viewer p{max-width:78ch;margin:.35rem 0 .8rem;white-space:pre-wrap}
[data-saved-v4] [role=tabpanel]{scroll-margin-top:4rem}
[data-saved-v4] .v4-viewer :focus-visible{outline:3px solid #925809;outline-offset:3px}
[data-saved-v4] .v4-chart{display:grid;grid-template-columns:42% 1fr;align-items:center;gap:1.25rem;border-block:1px solid var(--stroke);margin:1rem 0 1.6rem;padding:1rem 0;font-variant-numeric:tabular-nums}
[data-saved-v4] [data-v4-range=low]{--bar:#be1935;--ink:white}
[data-saved-v4] [data-v4-range=mid]{--bar:#efb029;--ink:#382300}
[data-saved-v4] [data-v4-range=high]{--bar:#047856;--ink:white}
[data-saved-v4] .v4-wheel{width:100%;max-width:28rem;position:relative;margin:auto}
[data-saved-v4] .v4-wheel svg{display:block;width:100%;font:700 15px system-ui,sans-serif}
[data-saved-v4] .v4-wheel .v4-caption{fill:#192e26;font-size:21px;letter-spacing:.03em}
[data-saved-v4] .v4-wheel [data-v4-segment]{cursor:pointer;fill:var(--ink)}
[data-saved-v4] .v4-wheel .v4-fill{fill:var(--bar)}
[data-saved-v4] .v4-wheel .v4-highlight path:first-of-type{stroke:#154734;stroke-width:3}
[data-saved-v4] .v4-center{position:absolute;inset:33%;display:grid;align-content:center;justify-items:center;color:var(--muted);font-size:clamp(.66rem,1.3vw,.85rem);pointer-events:none;line-height:1.2}
[data-saved-v4] .v4-center strong{font:700 clamp(1.8rem,4vw,3rem)/1.1 Georgia,serif;color:var(--emerald)}
[data-saved-v4] .v4-scale{display:flex;flex-wrap:wrap;justify-content:center;gap:.3rem 1rem;margin-top:.75rem;font-size:.85rem;font-weight:600}
[data-saved-v4] .v4-scale span{display:flex;align-items:center;gap:.3rem}
[data-saved-v4] .v4-scale span:before{content:"";width:.75rem;height:.75rem;border-radius:50%;background:var(--bar)}
[data-saved-v4] .v4-scores{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:.75rem}
[data-saved-v4] .v4-group{display:grid;grid-template-rows:auto repeat(3,1fr);border:1px solid var(--stroke);border-radius:.8rem}
[data-saved-v4] .v4-group h4{margin:0;padding:.5rem .75rem;color:#192e26;line-height:1.4;border-radius:.75rem .75rem 0 0}
[data-saved-v4] .v4-group h4 span{display:block;font-size:.82rem;font-weight:500}
[data-saved-v4] button[data-v4-score]:not(:disabled){display:grid;grid-template-columns:auto 1fr auto;gap:.45rem;align-items:center;padding:.6rem;text-align:left;line-height:1.25;border:0;border-top:1px solid var(--stroke);border-radius:0;background:white;color:var(--emerald);font-size:.9rem;font-weight:600}
[data-saved-v4] button[data-v4-score]:last-child:not(:disabled){border-radius:0 0 .75rem .75rem}
[data-saved-v4] button[data-v4-score].v4-highlight:not(:disabled){background:var(--tint);box-shadow:inset 3px 0 var(--emerald)}
[data-saved-v4] .v4-index{color:var(--muted);font-size:.78rem}
[data-saved-v4] [data-v4-score] strong{background:var(--bar);color:var(--ink);min-width:2.55rem;border-radius:.4rem;padding:.25rem .2rem;text-align:center}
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
[data-saved-v4] .v4-viewer [data-v4-answers]{background:var(--tint)}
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
 [data-saved-v4] .v4-scale{gap:.25rem .7rem;font-size:.74rem}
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
  renderCanonicalEditor(c,root,preview);
  if(!dialog)return;
  savedShortcuts(root);
  dialog.scrollTop=0;
  dialog.querySelector('.roadmap-close').focus({preventScroll:true});
}
