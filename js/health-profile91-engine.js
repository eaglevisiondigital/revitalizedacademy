/* Build 95 Step 2 Health Profile engine — no Free Vitality Assessment question bank. */
(() => {
  'use strict';
  // Keep the source catalog and answer IDs intact. Lead questions belong to
  // the Roadmap, not the post-enrollment profile. Never drop earlier answers.
  // Existing drafts without a version keep the prompts they were given.
  const saved = window.RA_HEALTH_PROFILE_JOURNEY?.savedAnswers || {};
  const v1 = 'platform-build-checklist-mk4-step2-v1';
  const v2 = 'platform-build-checklist-mk4-step2-v2';
  const version = saved.health_profile_question_set ??
    (Object.keys(saved).some(key=>/^(basic|diagnostic|discovery)_/.test(key)) ? v1 : v2);
  const revised = {
    discovery_62:'How confident are you that ReVitalized Academy will help you achieve your goals? (1= Almost zero confidence, 10=I KNOW ReVitalized Academy will help me!)',
    diagnostic_092:'Are your bowel movements consistent in quality and frequency throughout the average week?',
    diagnostic_098:'On average, how many times do you pee per day?',
    diagnostic_123:'How easy is it for you to mentally and physically relax? (1= Very hard to relax, 10=Easily relaxed)'
  };
  const catalog = (window.RVAHealthProfile91Sections || []).map(section=>{
    if(version!==v2)return section;
    const items=section.items.map(q=>revised[q.id]?{...q,label:revised[q.id]}:q);
    const i=items.findIndex(q=>q.id==='diagnostic_096');
    if(i>=0 && items[i+1]?.id==='diagnostic_097') [items[i],items[i+1]]=[items[i+1],items[i]];
    return {...section,items};
  });
  const SECTIONS = ['basic','diagnostic','discovery'].flatMap((group,part) =>
    catalog.filter(section => section.items[0].id.startsWith(group+'_'))
      .map(section => ({...section, kicker:section.kicker.replace(/^Part [12]/, 'Part '+part)}))
  );
  const navCss=document.createElement('link');
  navCss.rel='stylesheet';
  navCss.href='css/health-profile95-nav.css?v=95';
  document.head.appendChild(navCss);

  const form = document.querySelector('[data-health91-form]');
  const stage = document.querySelector('[data-health91-stage]');
  const back = document.querySelector('[data-health91-back]');
  const next = document.querySelector('[data-health91-next]');
  const label = document.querySelector('[data-health91-section-label]');
  const counter = document.querySelector('[data-health91-counter]');
  const bar = document.querySelector('[data-health91-bar]');
  const status = document.querySelector('[data-health91-status]');
  const personPill = document.querySelector('[data-health91-person-pill]');
  const contextNote = document.querySelector('[data-health91-context-note]');
  const recovery = document.querySelector('[data-health91-recovery]');
  const complete = document.querySelector('[data-health91-complete]');
  const jsonField = document.querySelector('[name="health_profile_json"]');
  const versionField = document.querySelector('[name="health_profile_question_set"]');
  if (!form || !stage) return;

  const secureJourney = window.RA_HEALTH_PROFILE_JOURNEY || null;
  let context = null;
  try { const raw = sessionStorage.getItem('ra_enrollment_context_v2'); if (raw) context = JSON.parse(raw); } catch (_) {}
  const unknownVersion = version !== v1 && version !== v2;
  if (unknownVersion || secureJourney?.loadError || !context || !context.full_name || !context.email || !context.enrollment_for) {
    form.hidden = true;
    if (recovery) {
      recovery.hidden = false;
      const heading = recovery.querySelector('h2');
      const copy = recovery.querySelector('p');
      if (unknownVersion) {
        if (heading) heading.textContent='This form cannot open your saved answers.';
        if (copy) copy.textContent='Ask your coach for the correct version of this form.';
      } else if (secureJourney?.loadError) {
        if (heading) heading.textContent='This onboarding link is not available.';
        if (copy) copy.textContent=secureJourney.loadError;
      }
    }
    return;
  }

  if (secureJourney?.completed) {
    form.hidden = true;
    if (complete) {
      complete.hidden = false;
      const heading = complete.querySelector('h2');
      const copy = complete.querySelector('p');
      const link = complete.querySelector('a');
      if (heading) heading.textContent='Your onboarding questionnaire is complete.';
      if (copy) copy.textContent='Your New Client Enrollment Health Questionnaire is already saved with ReVitalized Academy.';
      if (link && secureJourney.journeyUrl) {
        link.href=secureJourney.journeyUrl;
        link.textContent='Return to Your ReVitalized Journey →';
      }
    }
    return;
  }

  const esc = (v) => String(v ?? '').replace(/[&<>\"]/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[ch]));
  const gender = String(context.gender || '').toLowerCase();
  const visibleFor = (item) => !item.condition || item.condition === gender;
  const renderScale = (item, min, max) => `<div class="health91-scale" role="group" aria-label="${esc(item.label)}">${Array.from({length:max-min+1},(_,i)=>{const n=min+i;return `<label><input type="radio" name="${esc(item.id)}" value="${n}"><span>${n}</span></label>`}).join('')}</div>`;
  const renderItem = (item, ordinal) => {
    if (!visibleFor(item)) return '';
    let control='';
    if (item.type === 'date') control=`<input class="health91-input" type="date" name="${esc(item.id)}">`;
    else if (item.type === 'scale10') control=renderScale(item,1,10);
    else if (String(item.type).startsWith('scale:')) {const [,a,b]=item.type.split(':');control=renderScale(item,Number(a),Number(b));}
    else control=`<textarea class="health91-textarea" name="${esc(item.id)}" rows="4" placeholder="Type your answer here..."></textarea>`;
    return `<div class="health91-question" data-question-id="${esc(item.id)}"><div class="health91-question-number">${ordinal}</div><div class="health91-question-main"><label>${esc(item.label)}</label>${item.help?`<p class="health91-help">${esc(item.help)}</p>`:''}${control}</div></div>`;
  };

  // The Journey service upserts by key. Leave prior lead answers in place
  // without copying them into later enrollment submissions.
  const answers=Object.fromEntries(Object.entries(secureJourney?.savedAnswers||{})
    .filter(([key])=>!key.startsWith('lead_')));
  if(version===v2) answers.health_profile_question_set=v2;
  // Legacy drafts have numeric section markers. Even an optional blank was
  // saved as an empty string, so a missing key indicates an unvisited field.
  const resume = SECTIONS.findIndex(section=>section.items[0].id===secureJourney?.resumeKey);
  const unvisited = SECTIONS.findIndex(section=>section.items.some(item=>visibleFor(item) && !Object.hasOwn(answers,item.id)));
  const nextUnseen = unvisited>=0 ? unvisited : SECTIONS.length-1;
  let current = resume>=0 ? Math.min(resume,nextUnseen) : nextUnseen;
  const saveCurrent = () => {
    const section=SECTIONS[current];
    section.items.filter(visibleFor).forEach(item=>{
      const els=[...form.querySelectorAll(`[name="${CSS.escape(item.id)}"]`)];
      if(!els.length)return;
      const value=els[0].type==='radio' ? els.find(x=>x.checked)?.value||'' : els[0].value||'';
      // A restored numeric rating must not turn into a string on the next save.
      if(!Object.hasOwn(answers,item.id) || String(answers[item.id]??'')!==value) answers[item.id]=value;
    });
  };
  const restoreCurrent = () => {
    const section=SECTIONS[current];
    section.items.filter(visibleFor).forEach(item=>{
      const value=answers[item.id]; if(value==null||value==='')return;
      const els=[...form.querySelectorAll(`[name="${CSS.escape(item.id)}"]`)];
      if(!els.length)return;
      if(els[0].type==='radio'){const chosen=els.find(x=>x.value===String(value)); if(chosen) chosen.checked=true;}
      else els[0].value=value;
    });
  };
  const render = () => {
    const section=SECTIONS[current];
    // Reorder the displayed ratings only. The original first ID is the saved resume key.
    let items=section.items.filter(visibleFor);
    if (items[0]?.id === 'diagnostic_01a') {
      const [a,b,c,d,e,f,...rest] = items;
      items = [b,a,d,e,c,f,...rest];
    }
    const number = (item,index) => /^(?:diagnostic|discovery)_/.test(item.id)
      ? item.id.split('_')[1].replace(/^0+/, '') : index+1;
    const description = section.description?.split('\n').map(line=>`<p>${esc(line)}</p>`).join('') || '';
    stage.innerHTML=`<header class="health91-section-head"><span>${esc(section.kicker)}</span><h2>${esc(section.title)}</h2>${description}</header><div class="health91-questions">${items.map((q,i)=>renderItem(q,esc(number(q,i)))).join('')}</div>`;
    if (label) label.textContent=section.title;
    if (counter) counter.textContent=`${current+1} of ${SECTIONS.length}`;
    if (bar) bar.style.width=`${Math.round(((current+1)/SECTIONS.length)*100)}%`;
    if (back) back.disabled=current===0;
    if (next) next.innerHTML=current===SECTIONS.length-1?'Submit Health Profile <span aria-hidden="true">→</span>':'Continue <span aria-hidden="true">→</span>';
    restoreCurrent();
    if (status) {status.textContent='';status.className='health91-status';}
    window.scrollTo({top:Math.max(0,stage.getBoundingClientRect().top+window.scrollY-160),behavior:'smooth'});
  };

  const collect = () => { saveCurrent(); return {...answers}; };

  const saveSecureProgress = async (destination) => {
    if (!secureJourney?.saveProgress) return;
    const percent=Math.round(((current+1)/SECTIONS.length)*100);
    if (status){status.textContent='Saving your progress…';status.className='health91-status is-working';}
    await secureJourney.saveProgress({
      answers:{...answers},
      sectionKey:SECTIONS[destination].items[0].id,
      completionPercent:Math.min(99,percent)
    });
    if (status){status.textContent='Progress saved.';status.className='health91-status';}
  };

  const hydrateContext = () => {
    const fields={enrollment_session_id:context.enrollment_session_id||'',enrollment_for:context.enrollment_for||'',full_name:context.full_name||'',email:context.email||'',phone:context.phone||'',age:context.age||'',gender:context.gender||'',program_interest:context.program_interest||'',selected_plan_code:context.selected_plan_code||'',start_timeline:context.start_timeline||'',completed_by_name:context.completed_by_name||''};
    Object.entries(fields).forEach(([name,value])=>{const el=form.elements.namedItem(name);if(el)el.value=value;});
    if(versionField)versionField.value=version;
    if(personPill)personPill.textContent=`Health profile for ${context.full_name}`;
    if(contextNote){
      if(context.enrollment_for==='spouse') contextNote.innerHTML=`<strong>Continuing ${esc(context.full_name)}’s profile.</strong> The adult being enrolled should answer these questions personally whenever possible. If they need help navigating the form, you may assist with their permission.`;
      else if(context.enrollment_for==='child') contextNote.innerHTML=`<strong>Continuing ${esc(context.full_name)}’s profile.</strong> A parent or guardian may assist. Answer based on the person being enrolled; where a question does not apply, you may leave it blank.`;
      else contextNote.innerHTML=`<strong>Step 1 is saved.</strong> We have your enrollment contact details. Your answers here help your coach prepare for your first session.`;
    }
  };

  back?.addEventListener('click',async()=>{
    if(current>0){
      saveCurrent();
      try{await saveSecureProgress(current-1);}catch(_){}
      current--;
      render();
    }
  });
  next?.addEventListener('click',async()=>{
    if(current<SECTIONS.length-1){
      saveCurrent();
      try{await saveSecureProgress(current+1);}catch(e){
        if(status){status.textContent='We could not save your progress just now. Please check your connection and try again.';status.className='health91-status is-error';}
        return;
      }
      current++;
      render();
      return;
    }
    if(jsonField)jsonField.value=JSON.stringify({question_set:version,source:'RVA Platform Build Checklist MK4(1)',answers:collect()});
    if(next) next.disabled=true;
    if(status){status.textContent='Submitting your health profile…';status.className='health91-status is-working';}
    try{
      const finalAnswers=collect();
      const body=new URLSearchParams(new FormData(form)).toString();
      const response=await fetch('/',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body});
      if(!response.ok)throw new Error('submit failed');
      if(secureJourney?.complete) await secureJourney.complete({answers:finalAnswers});
      try {
        sessionStorage.setItem('ra_health_profile_complete_v1', JSON.stringify({completed:true,enrollment_session_id:context.enrollment_session_id||'',completed_at:new Date().toISOString()}));
      } catch (_) {}
      form.hidden=true;
      if(complete){
        complete.hidden=false;
        const link=complete.querySelector('a');
        if(link && secureJourney?.journeyUrl){
          link.href=secureJourney.journeyUrl;
          link.textContent='Return to Your ReVitalized Journey →';
        }
      }
      window.scrollTo({top:0,behavior:'smooth'});
    }catch(e){
      if(next)next.disabled=false;
      if(status){status.textContent='We could not submit that just now. Your answers are still on this page and your saved sections remain in ReVitalized; please try again.';status.className='health91-status is-error';}
    }
  });

  hydrateContext();
  render();
})();
