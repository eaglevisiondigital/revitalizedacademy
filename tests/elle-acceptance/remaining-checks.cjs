'use strict';
// Only the appointment-free, read-only review paths from the December 26
// round. Do not create a sample enrollment, rewrite offers or assign workouts.
const uuid=id=>typeof id==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id);
const synthetic=e=>typeof e==='string'&&/^[a-z0-9._+-]+@example\.invalid$/i.test(e);
const reason=e=>e.reason||(e.name==='TimeoutError'?'CONTROL_TIMEOUT':'CHECK_STOPPED');
function need(pass,reason,mismatch=false){
  if(!pass)throw Object.assign(Error('Acceptance check stopped'),{reason,mismatch});
}
const normalize=s=>s.replace(/\s+/g,' ').trim();
const stale=s=>/(?:[$]|\bCAD|\bUSD)\s*89(?!\d|[.,]\d*[1-9])|\b89(?:[.,]00)?\s*(?:dollars?\b|CAD\b|USD\b|\$|(?:\/|per |a |each )?\s*(?:month(?:ly)?|mo|mth)\b)/i
  .test(normalize(s.normalize('NFKC')).replace(/eighty[- ]nine/gi,'89'));
const advertised=s=>!stale(s)&&/\$99 a month/i.test(s)&&/3-month minimum/i.test(s)&&
  /\$267 for the first three months up front/i.test(s);
const monthly=s=>/(CAD|USD) 99\.00\/month · 3-month minimum/i.test(s);
const prepaid=s=>/(CAD|USD) 267\.00 for 3 months paid up front/i.test(s);
// A saved agreement may be in USD. This new-enrollment walk is strictly CAD.
const cadOffers=[
  ['monthly','monthly','CAD 99.00/month · 3-month minimum'],
  ['prepaid','prepaid','CAD 267.00 for 3 months paid up front'],
  ['sixMonth','six-month','CAD 474.00 for 6 months'],
  ['annual','annual','CAD 828.00 for 12 months']
];
async function reviewCadOffers(d,options,inspect){
  const plans=options.filter(o=>o.code);
  d.retiredLabel=options.some(o=>stale(o.text));
  d.offers=plans.map(o=>({
    code:/^holistic_foundations_(?:monthly_(?:99|flex)|(?:3|6|12)_month(?:_prepaid)?|annual(?:_established)?)$/.test(o.code)?o.code:'other',
    disabled:o.disabled,retired:stale(o.text),
    ...Object.fromEntries(cadOffers.map(([key,,text])=>[key,normalize(o.text)===text]))
  }));
  // Scan every enabled choice, even if a different choice is absent or wrong.
  // Never retain free text from the program description or the contact drawer.
  for(const [index,o] of plans.entries()){
    const result=d.offers[index];
    if(o.disabled)continue;
    const match=cadOffers.find(([key])=>result[key]);
    if(plans.some(other=>other!==o&&other.code===o.code)){
      result.ambiguous=true;
      continue;
    }
    try{
      const {code,text,detail,body,images}=await inspect(o,match?.[1],index);
      result.selected=code===o.code&&normalize(text)===normalize(o.text);
      result.detail=normalize(detail)===normalize(o.text);
      result.retiredPrice=stale(text)||stale(body);
      if(images)result.images=images;
    }catch(error){result.reason=reason(error)}
  }
  for(const [key,,expected] of cadOffers){
    const found=d.offers.filter(o=>o[key]&&!o.disabled);
    const item=d[key]={expected,option:found.length===1,outcome:'FAIL'};
    if(!item.option){
      item.reason=found.length?'DUPLICATE_OFFER':'APPROVED_PLAN_NOT_OFFERED';
      continue;
    }
    const {code,selected,detail,retiredPrice,images,reason:blocked}=found[0];
    Object.assign(item,{code,selected,detail,retiredPrice,images});
    if(blocked)Object.assign(item,{outcome:'BLOCKED',reason:blocked});
    else if(selected&&detail&&!retiredPrice&&images?.length===2)item.outcome='PASS';
    else item.reason='ENROLLMENT_OFFER_MISMATCH';
  }
  d.retiredDetail=d.offers.some(o=>o.retiredPrice);
  d.detailsScanned=d.offers.filter(o=>o.retiredPrice!==undefined).length;
  need(!d.retiredLabel&&!d.retiredDetail,'RETIRED_PICKER_PRICE',true);
  need(cadOffers.every(([key])=>d[key].option),'APPROVED_PLAN_NOT_OFFERED',true);
  need(!cadOffers.some(([key])=>d[key].outcome==='FAIL'),'ENROLLMENT_OFFER_MISMATCH',true);
  need(d.detailsScanned===plans.filter(o=>!o.disabled).length,'INCOMPLETE_PICKER_SCAN');
}
const describe=s=>({monthly:monthly(s),prepaid:prepaid(s),legacyNotice:advertised(s)&&/review the saved billing terms/i.test(s),
  retiredPriceVisible:stale(s),conflictingSavedMinimum:/saved minimum is/i.test(s)});
function verifySaved(d,terms){
  Object.assign(d,describe(terms));
  need(!d.retiredPriceVisible,'RETIRED_PRICE_VISIBLE',true);
  need(d.monthly||d.prepaid||d.legacyNotice,'CURRENT_FOUNDATIONS_PLAN_REQUIRED');
}
const button=(loc,name)=>loc.getByRole('button',{name,exact:true});
async function portal({page,navigate,id,auth,record},view){
  const response=await navigate('/portal/#'+view);
  if(!response&&view==='programs')await page.reload({waitUntil:'domcontentloaded'});
  await page.locator('#portal-view.ra-shell-ready:not(.hidden)').waitFor();
  await page.waitForFunction(id=>{
    const p=window.RA_PORTAL;
    return p?.currentUserId?.()===id&&p.currentStaffRole()&&Object.keys(p.permissions?.()||{}).length;
  },id);
  const permissions=await page.evaluate(()=>{
    const p=window.RA_PORTAL;
    return {role:p.currentStaffRole(),programs:p.hasPermission('programs.manage'),
      crm:p.hasPermission('crm.view'),finance:p.hasPermission('finance.view'),manage:p.hasPermission('finance.manage')};
  });
  need(['owner','admin'].includes(permissions.role)&&await auth('identity'),'STAFF_SESSION_REQUIRED');
  record.permissions=permissions;
  return permissions;
}
async function staffEditor(env){
  const {page,check,shot}=env;
  await check('staff-editor','catalog-editor',async d=>{
    const rights=await portal(env,'programs');
    d.canManage=rights.programs;
    const card=page.locator('.program-catalog-card').filter({
      has:page.locator('.program-catalog-card-top strong').filter({hasText:/^Holistic Foundations$/i})
    });
    await card.waitFor();
    await shot('staff-catalog',card.locator('.program-catalog-price'));
    d.card=advertised(normalize(await card.innerText()));
    need(d.card,'WRONG_STAFF_OFFER',true);
    const edit=button(card,'Edit Program');
    d.editVisible=await edit.isVisible();
    need(d.canManage,'PROGRAMS_MANAGE_UNAVAILABLE');
    need(d.editVisible&&await edit.isEnabled(),'EDITOR_CONTROL_UNAVAILABLE',true);
    await edit.click();
    const dialog=page.getByRole('dialog',{name:'Edit Program'});
    try{
      const intro=dialog.locator('.program-content-intro');
      await intro.waitFor();
      await shot('staff-editor',intro);
      const text=normalize(await intro.innerText());
      d.editorOffer=advertised(text);
      d.savedValuesDistinguished=/fields below show saved catalog values/i.test(text);
      const save=button(dialog,'Save Program');
      d.saveVisible=await save.isVisible();
      d.saveEnabled=await save.isEnabled();
      const form=dialog.locator('#program-catalog-form');
      const field=name=>form.locator('[name="'+name+'"]');
      d.programMatched=normalize(await field('program_name').inputValue())==='Holistic Foundations';
      d.monthlyFieldPresent=await form.locator('input[type=number][name=monthly_cents]').count()===1;
      const billing=await field('billing').inputValue();
      d.fields={};
      for(const key of ['program_name','description','inclusions','commitment_months','billing',
        ...(billing==='recurring'?['weekly_cents','monthly_cents']:billing==='one_time'?['one_time_cents']:[])]){
        d.fields[key]=await field(key).isVisible()&&await field(key).isEnabled();
      }
      need(d.editorOffer&&d.savedValuesDistinguished&&d.saveVisible&&d.saveEnabled&&d.programMatched&&
        d.monthlyFieldPresent&&['recurring','one_time','coach'].includes(billing)&&Object.values(d.fields).every(Boolean),
        'EDITOR_TERMS_MISMATCH',true);
    }finally{
      if(await dialog.isVisible()){
        await button(dialog,'Cancel').click();
        await dialog.waitFor({state:'hidden'});
        d.cancelledWithoutSaving=true;
      }
    }
    need(d.cancelledWithoutSaving,'CANCEL_UNCONFIRMED');
  });
}
async function openPerson(env,person){
  const {page,test}=env;
  need(uuid(person?.id)&&synthetic(person?.email),'NO_APPROVED_CONTACT');
  const rights=await portal(env,'people');
  need(rights.crm,'CRM_VIEW_REQUIRED');
  const input=page.locator('#people-search-input');
  await input.waitFor();
  // Match the exact unique synthetic email and contact before opening the drawer.
  const [result]=await Promise.all([
    page.waitForResponse(r=>r.request().method()==='GET'&&r.url().startsWith(test+'/rest/v1/admin_people_directory?')&&
      new URL(r.url()).searchParams.has('or')),
    input.fill(person.email)
  ]);
  const rows=await result.json();
  need(result.ok()&&Array.isArray(rows)&&rows.filter(r=>r.email===person.email).length===1&&
    rows.some(r=>r.id===person.id&&r.email===person.email),'DEDICATED_CONTACT_UNAVAILABLE');
  const row=page.locator('#contacts-body .people-directory-name').filter({hasText:person.email});
  const [loaded]=await Promise.all([
    page.waitForResponse(r=>r.request().method()==='GET'&&r.url().startsWith(test+'/rest/v1/contacts?')&&
      new URL(r.url()).searchParams.get('id')==='eq.'+person.id),
    row.click()
  ]);
  need(loaded.ok(),'CONTACT_READ_FAILED');
  await page.locator('#contact-content:not(.hidden)').waitFor();
  need((await page.locator('#contact-email').textContent())===person.email,'CONTACT_CHANGED');
  return rights;
}
async function closeDrawer(page){
  for(const selector of ['#client-billing-modal button[data-client-billing-close]','#contact-close']){
    const close=page.locator(selector).first();
    if(await close.isVisible())await close.click({timeout:3500});
  }
}
async function staffPricing(env){
  const {page,f,check,shot,auth}=env;
  const part=(key,fn)=>check('private-pricing',key,fn);
  let saved;
  await part('staff-enrollment',async d=>{
    saved=await openPerson(env,f.contact);
    d.syntheticContactMatched=true;
    need(saved.manage,'FINANCE_MANAGE_REQUIRED');
    const state=page.locator('#lifecycle-state');
    await state.locator('dd').first().waitFor();
    const row=key=>state.locator('div').filter({has:page.getByText(key,{exact:true}).and(page.locator('dt'))}).first();
    const name=await row('Program').locator('dd').innerText();
    need(/holistic foundations/i.test(name),'NO_SAVED_FOUNDATIONS_ENROLLMENT');
    const label=await row('Billing').innerText();
    await shot('staff-enrollment',state);
    verifySaved(d,normalize(name+' '+label));
  });
  await part('client-overview',async d=>{
    need(saved&&await auth('identity'),'CONTACT_UNAVAILABLE');
    const section=page.locator('#client-foundation-section');
    await section.waitFor();
    const name=await section.locator('#client-program-name').innerText();
    need(/holistic[ -]foundations/i.test(name),'NO_FOUNDATIONS_MEMBERSHIP');
    await shot('client-overview',section.locator('.client-foundation-grid'));
    verifySaved(d,normalize(name+' '+await section.locator('#client-billing-summary').innerText()));
  });
  await part('manage-billing',async d=>{
    need(saved?.finance&&saved?.manage&&await auth('identity'),'FINANCE_PERMISSIONS_REQUIRED');
    const section=page.locator('#client-billing-section');
    const summary=section.locator('#client-billing-summary');
    await summary.locator('strong').first().waitFor();
    const terms=normalize(await summary.innerText());
    await shot('manage-billing-summary',summary);
    d.subscription=/Holistic Foundations/i.test(terms);
    d.noPlan=/No billing plan/.test(terms);
    await section.locator('#client-billing-manage').click();
    const modal=page.locator('#client-billing-modal');
    await modal.waitFor();
    const options=await modal.locator('#client-billing-plan option').evaluateAll(list=>
      list.filter(o=>/Holistic Foundations/i.test(o.textContent)).map(o=>({label:o.textContent,disabled:o.disabled})));
    d.planCount=options.length;
    d.allReadOnly=options.every(o=>o.disabled);
    d.retiredLabel=options.some(o=>stale(o.label));
    d.monthlyAvailable=options.some(o=>monthly(o.label));
    d.prepaidAvailable=options.some(o=>prepaid(o.label));
    d.saveDisabled=await modal.locator('button[type=submit]').isDisabled();
    await shot('manage-billing-picker',modal.locator('#client-billing-form-status').filter({hasText:/view only/i}).or(
      modal.locator('#client-billing-plan')).first());
    await button(modal,'Cancel').click();
    need(!d.retiredLabel&&d.allReadOnly,'INCORRECT_BILLING_PICKER',true);
    need(d.subscription&&d.planCount,'NO_FOUNDATIONS_SUBSCRIPTION');
    need(d.saveDisabled,'FOUNDATIONS_SAVE_ENABLED',true);
    verifySaved(d,terms);
  });
  await part('enrollment-options',async d=>{
    try{
      let rights=saved;
      if(f.picker&&(!saved||f.picker.id!==f.contact?.id)){
        await closeDrawer(page);
        rights=await openPerson(env,f.picker);
      }
      need(rights?.manage&&await auth('identity'),'FINANCE_MANAGE_REQUIRED');
      await page.locator('#lifecycle-state dd').first().waitFor();
      const choose=page.locator('#lifecycle-choose-program');
      if(await choose.isDisabled()){
        await shot('enrollment-locked',choose);
        need(false,'ENROLLMENT_LOCKED');
      }
      await choose.click();
      const country=page.locator('#lifecycle-client-country');
      if(await country.isVisible()){
        need(await country.isEnabled(),'COUNTRY_PREVIEW_DISABLED');
        await country.selectOption('CA');
        d.previewOnly='CA';
      }
      const program=page.locator('#lifecycle-program'),plan=page.locator('#lifecycle-plan');
      await program.selectOption('holistic-foundations');
      const opts=await plan.locator('option').evaluateAll(list=>list.map(o=>({
        code:o.value,text:o.label,disabled:o.disabled||o.hidden
      })));
      d.noSubmission=true;
      const choices=page.locator('#lifecycle-choices'),panel=page.locator('#lifecycle-plan-detail');
      await shot('enrollment-picker',choices);
      await reviewCadOffers(d,opts,async(opt,name,index)=>{
        await plan.selectOption({value:opt.code});
        const selected=await plan.evaluate(el=>({code:el.value,text:el.selectedOptions[0]?.label||''}));
        // The app appends the selected price after the description and inclusions.
        const heading=panel.locator(':scope > strong').last();
        const body=await panel.innerText();
        const detail=await heading.isVisible()?await heading.innerText():'';
        let images;
        if(name){
          const base='enrollment-'+name+(opts.filter(o=>normalize(o.text)===normalize(opt.text)).length>1?'-'+index:'');
          await shot(base,choices);
          if(detail){
            await shot(base+'-detail',heading);
            images=[base+'.png',base+'-detail.png'];
          }
        }
        return {...selected,detail,body,images};
      });
    }finally{await closeDrawer(page).catch(()=>{})}
  });
  await part('billing-operations',async d=>{
    const rights=await portal(env,'billing');
    need(rights.finance,'FINANCE_VIEW_REQUIRED');
    const list=page.locator('#billing-operations-list');
    await list.locator('.billing-subscription-item,.empty-state').first().waitFor();
    if(rights.manage){
      await page.locator('#billing-new-plan').click();
      const modal=page.locator('#billing-plan-modal');
      try{
        const option=modal.locator('#billing-plan-program option[value="holistic-foundations"]');
        await option.waitFor({state:'attached'});
        d.catalogFixed=await option.evaluate(o=>o.disabled&&/fixed prices/i.test(o.textContent));
        need(d.catalogFixed,'FIXED_PRICE_CONTROL_MISSING',true);
      }finally{if(await modal.isVisible())await button(modal,'Cancel').click()}
    }
    need(synthetic(f.contact?.email),'NO_APPROVED_CONTACT');
    const row=list.locator('.billing-subscription-item').filter({has:page.getByText(f.contact.email,{exact:true})});
    need(await row.count()===1,'NO_UNIQUE_SUBSCRIPTION_ROW');
    const plan=row.locator('.billing-subscription-plan').first();
    const label=normalize(await plan.innerText());
    need(/Holistic Foundations/i.test(label),'NO_FOUNDATIONS_BILLING_ROW');
    d.noPlan=/Billing plan not assigned/i.test(label);
    await shot('billing-operations',plan);
    verifySaved(d,label);
  });
}

async function memberPricing({page,f,auth,check,shot,ready,navigate,test}){
  await check('private-pricing','member-onboarding',async d=>{
    need(f.onboardingReady===true,'PRELINKED_MEMBER_REQUIRED');
    need(await auth('identity'),'SYNTHETIC_MEMBER_REQUIRED');
    const pageResponse=await navigate('/member/onboarding/');
    d.pageHTTP=pageResponse?.status();
    need(pageResponse?.ok(),'NO_ONBOARDING_ROUTE');
    await page.waitForFunction(()=>location.pathname==='/member/app/'||
      document.querySelector('#enrollments > *')||document.querySelector('#status.error'));
    d.returnedHome=new URL(page.url()).pathname==='/member/app/';
    need(!d.returnedHome,'COMPLETED_MEMBER_REDIRECT');
    const card=page.locator('#enrollments article').filter({has:page.getByRole('heading',{name:/holistic foundations/i})}).first();
    need(await card.isVisible(),'NO_FOUNDATIONS_ONBOARDING_CARD');
    need(await auth('identity'),'SYNTHETIC_MEMBER_REQUIRED');
    const terms=normalize(await card.innerText());
    await shot('member-onboarding',card);
    verifySaved(d,terms);
  });
  await check('private-pricing','member-account',async d=>{
    // Distinguish a hosted Account view from a supporting API response.
    // A successful API result alone cannot close this browser check.
    if(new URL(page.url()).pathname!=='/member/workouts/'){
      await navigate('/member/workouts/');
      await ready();
    }
    need(await auth('identity'),'SYNTHETIC_MEMBER_REQUIRED');
    d.billingRead=await page.evaluate(async()=>{
      const c=window.RVA_ENV;
      const sdk=window.supabase.createClient(c.supabaseUrl,c.supabaseKey,{auth:{autoRefreshToken:false,detectSessionInUrl:false}});
      const r=await sdk.rpc('get_my_member_billing');
      return {status:r.status,planPresent:Boolean(r.data?.plan),
        foundations:r.data?.plan?.program_code==='holistic-foundations'||/^Holistic Foundations/i.test(r.data?.plan?.name||'')};
    });
    const response=await navigate('/member/account/#billing');
    d.pageHTTP=response?.status();
    d.netlify=response?.headers()['x-nf-request-id'];
    need(response?.ok(),'ACCOUNT_SHELL_UNAVAILABLE');
    need(new URL(page.url()).pathname==='/member/account/','ACCOUNT_REDIRECT');
    const card=page.locator('.member-billing-card').filter({has:page.getByRole('heading',{name:'Current plan'})});
    await card.waitFor();
    need(await auth('identity'),'SYNTHETIC_MEMBER_REQUIRED');
    const terms=normalize(await card.innerText());
    if(!d.billingRead.planPresent)await shot('member-no-plan',card);
    need(/Holistic Foundations/i.test(terms),'NO_SAVED_FOUNDATIONS_PLAN');
    await shot('member-billing',card);
    verifySaved(d,terms);
  });
}
const movements=['Bodyweight Squat','Pull-Up','Push-Up','Bodyweight Calf Raise'];
const rpe=/\bRPE\s*6\s*[-–]\s*7\b/i;
function exerciseResult(exercise,labels,cues){
  const prescription=labels.filter(s=>/\b(?:sets?|reps?)\b/i.test(s));
  const stored=Number(exercise.sets)===5&&/^15(?:\s+reps?)?$/i.test(String(exercise.reps).trim());
  const rendered=prescription.length===1&&/^5 sets of 15 reps$/i.test(prescription[0]);
  const storedNote=['instructions','notes','coaching_cues','restriction_notes'].some(k=>rpe.test(exercise[k]||''));
  const separateNote=cues.some(t=>rpe.test(t))&&!labels.some(t=>rpe.test(t));
  return {stored,rendered,storedNote,separateNote,
    target:prescription.filter(t=>/^[\d -]+ sets? of [\d -]+ reps?$/i.test(t)).slice(0,2),
    mismatch:(stored&&!rendered)||(storedNote&&!separateNote)||(!stored&&rendered)};
}
async function workouts({page,check,f,navigate,ready,auth,shot,test}){
  await check('workouts','prescriptions',async d=>{
    d.readOnly=true;
    const listResponse=page.waitForResponse(r=>r.url()===test+'/rest/v1/rpc/get_my_client_workouts'&&
      r.request().method()==='POST').catch(()=>null);
    if(new URL(page.url()).pathname==='/member/workouts/')await page.reload({waitUntil:'domcontentloaded'});
    else await navigate('/member/workouts/');
    await ready();
    need(await auth('identity'),'SYNTHETIC_MEMBER_REQUIRED');
    const response=await listResponse;
    need(response?.ok(),'NO_MEMBER_WORKOUT_RESPONSE');
    const view=await response.json();
    const rows=(view.workouts||[]).filter(row=>row.status!=='cancelled'&&uuid(row.id));
    d.access=view.available===true;
    d.availableCount=rows.length;
    need(d.access,'WORKOUT_ACCESS_REQUIRED');
    const library=page.getByRole('tab',{name:'Library',exact:true});
    await library.click();
    const selected=f.workoutIds?.length?rows.filter(row=>f.workoutIds.includes(row.id)):
      rows.filter(row=>/Round A TEST 5x15/i.test(row.title));
    d.selectedCount=selected.length;
    d.observed={};
    d.missing=movements.slice();
    if(!selected.length)await shot('workout-library',page.locator('.client-workouts-section-header').first());
    need(selected.length,'TARGET_ASSIGNMENT_UNAVAILABLE');
    for(const [index,row] of selected.entries()){
      if(index)await library.click();
      const target=page.locator('[data-workout-id="'+row.id+'"]:visible').first();
      await target.waitFor();
      const [detail]=await Promise.all([page.waitForResponse(r=>r.url()===test+'/rest/v1/rpc/get_my_client_workout_detail'&&
        r.request().method()==='POST'&&r.request().postDataJSON().p_assignment_id===row.id),target.click()]);
      need(detail.ok(),'WORKOUT_DETAIL_UNAVAILABLE');
      const exercises=(await detail.json())?.exercises;
      need(Array.isArray(exercises),'NO_ASSIGNED_EXERCISES');
      const stage=page.locator('.client-workouts-stage');
      await stage.waitFor();
      for(const name of movements){
        const pos=exercises.findIndex(e=>e.name===name);
        if(pos<0)continue;
        if(exercises.length>1){
          const choice=page.locator('.client-workouts-choice').nth(pos);
          need((await choice.locator('strong').textContent())===name,'WORKOUT_LIST_MISMATCH',true);
          await choice.click();
        }
        need((await stage.locator('h3').innerText())===name,'WRONG_WORKOUT_RENDERED',true);
        const labels=await stage.locator('.client-workouts-targets span').allInnerTexts();
        const cues=await stage.locator('.client-workouts-cue').allInnerTexts();
        const v=exerciseResult(exercises[pos],labels,cues);
        (d.observed[name]??=[]).push({...v,assignment:index+1,request:detail.headers()['sb-request-id']});
        await shot('workout-'+(index+1)+'-'+name.toLowerCase().replaceAll(' ','-'),stage);
      }
      d.missing=movements.filter(n=>!d.observed[n]?.length);
    }
    const found=Object.values(d.observed).flat();
    need(!found.some(e=>e.mismatch),'WORKOUT_DISPLAY_MISMATCH',true);
    need(!d.missing.length,'INCOMPLETE_TEST_ASSIGNMENT');
    need(movements.every(n=>d.observed[n].some(e=>e.stored&&e.rendered)),'CORRECTED_TEST_ASSIGNMENT_REQUIRED');
    d.fourRendered=true;
    d.separateRpe=movements.every(n=>d.observed[n].some(e=>e.stored&&e.separateNote));
  });
}
module.exports={staffEditor,staffPricing,memberPricing,workouts,reason,uuid,synthetic,need,
  guard:{advertised,monthly,prepaid,stale,exerciseResult,reviewCadOffers}};
