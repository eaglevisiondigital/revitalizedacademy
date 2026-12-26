'use strict';

// Supply signed-in Playwright pages in separate contexts from the TEST runner.
// No account setup, password injection, sign-in bypass, stubs or service keys.
const assert = require('node:assert/strict');
const project = 'https://ferlxtisjxdvkjkgkqiy.supabase.co';
const uuid = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/;
const instant = () => new Date().toISOString();

module.exports = async function walk({ base, login, fixture, save, item }) {
  assert.match(base,/^https:\/\/(?:deploy-preview-[1-9]\d*|[a-f\d]{24})--revitalizedacademy\.netlify\.app$/);
  assert([1,2,5].includes(item));
  const { member, coach, delegate, appointment } = fixture;
  assert.match(member.email,/@[\w.-]+\.invalid$/i);
  assert.match(member.contact,uuid);
  assert(member.name);
  assert.match(coach.id,uuid);
  const receipt = {item,base,started:instant(),actions:[]};
  const contexts = new Set();
  let delegatePage;
  assert.match(appointment.id,uuid);
  async function open(key) {
    const expected=fixture[key];
    assert.match(expected.email,/@[\w.-]+\.invalid$/i);
    assert.match(expected.id,uuid);
    const page = await login(key);
    assert(!contexts.has(page.context()),'Each TEST seat needs a fresh browser context');
    contexts.add(page.context());
    await page.goto(base+'/portal/#calendar',{waitUntil:'domcontentloaded'});
    // The header hides its role badge on phones. Wait for the signed-in shell
    // and check the role supplied by get_my_staff_access at every width.
    await page.locator('#portal-view.ra-shell-ready:not(.hidden)').waitFor();
    assert.equal(new URL(page.url()).origin,base);
    assert(await page.evaluate(({base,project,id})=>{
      const env=window.RVA_ENV;
      return env?.environment==='staging' && env.supabaseUrl===project &&
        env.paymentMode==='synthetic' && (env.appOrigin===base || env.allowedOrigins?.includes(base)) &&
        window.RA_PORTAL?.currentUserId()===id;
    },{base,project,id:expected.id}),'Wrong TEST runtime or identity');
    const role=(await page.locator('#staff-role').textContent()).trim().toLowerCase();
    assert.equal(role,key==='owner'?'owner':'coach');
    await page.locator('#team-calendar-panel').waitFor();
    receipt.actions.push({seat:key,role,time:instant()});
    return page;
  }
  async function capture(locator,name){
    // A dashboard refresh can replace the calendar card during capture.
    // Re-resolve that locator without repeating any action or saving twice.
    let png;
    for(let attempt=0; !png; attempt++){
      assert.equal(new URL(locator.page().url()).origin,base);
      try { png=await locator.screenshot({animations:'disabled'}); }
      catch(error){
        if(attempt>=2 || !/not attached to the DOM/i.test(error.message))throw error;
      }
    }
    await save(name,png);
    receipt.actions.push({name,time:instant()});
  }
  async function rpc(page,name,action) {
    const [result]=await Promise.all([
      page.waitForResponse(r=>r.url()===project+'/rest/v1/rpc/'+name && r.request().method()==='POST'),
      action()
    ]);
    assert(result.ok(),name+' failed with HTTP '+result.status());
    receipt.actions.push({name,status:result.status(),request:result.headers()['sb-request-id']||null,time:instant()});
    return result.json();
  }
  function card(page) {
    return page.locator('#team-calendar-list .team-calendar-item').filter({
      has:page.getByRole('button',{name:'Open client: '+member.name,exact:true})
    });
  }
  async function selectDate(page,date) {
    // A refresh is explicit if the chosen date is already on screen.
    await page.locator('#team-calendar-panel').waitFor();
    await page.fill('#calendar-date',date);
    await page.waitForLoadState('networkidle');
    const [result]=await Promise.all([
      page.waitForResponse(r=>r.request().method()==='GET' && r.url().startsWith(project+'/rest/v1/admin_team_calendar?')),
      page.locator('#calendar-refresh').click()
    ]);
    assert(result.ok());
    if(page!==delegatePage){
      const rows=await result.json();
      assert(rows.some(row=>row.item_id===appointment.id && row.contact_id===member.contact &&
        row.email===member.email && row.staff_user_id===coach.id && row.status==='scheduled'),
        'The selected TEST appointment must belong to the named synthetic client and coach');
    }
  }
  async function client(page) {
    await card(page).locator('.team-calendar-person button').click();
    await page.locator('#contact-content:not(.hidden)').waitFor();
    assert.equal((await page.innerText('#contact-title')).trim(),member.name);
    assert.equal((await page.innerText('#contact-email')).trim(),member.email);
  }
  async function appointments(page) {
    assert.match(appointment.id,uuid);
    assert.match(appointment.start,/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
    assert.match(appointment.next,/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
    assert.notEqual(appointment.start,appointment.next);
    await selectDate(page,appointment.start.slice(0,10));
    const button=card(page).getByRole('button',{name:'Edit or reschedule',exact:true});
    async function edit(time){
      await button.click();
      assert.equal(await page.inputValue('#calendar-contact'),member.contact);
      assert.equal(await page.inputValue('#calendar-staff'),coach.id);
      assert.equal(await page.inputValue('#calendar-start'),time);
    }
    async function submit(){
      const saved=await rpc(page,'edit_calendar_appointment',()=>page.click('#calendar-book'));
      assert.equal(saved,appointment.id);
      await page.locator('#calendar-booking').waitFor({state:'hidden'});
    }
    await edit(appointment.start);
    assert.equal(await page.inputValue('#calendar-format'),'Phone');
    await page.selectOption('#calendar-format','In person');
    await submit();
    await card(page).locator('.team-calendar-staff').getByText('In Person',{exact:false}).waitFor();
    await capture(card(page),'01-edited');
    await edit(appointment.start);
    await page.fill('#calendar-start',appointment.next);
    await submit();
    await page.reload({waitUntil:'domcontentloaded'});
    await selectDate(page,appointment.next.slice(0,10));
    await edit(appointment.next);
    assert.equal(await page.inputValue('#calendar-format'),'In person');
    await capture(page.locator('#calendar-booking'),'01-rescheduled');
    await page.click('#calendar-close');
    await client(page);
    await capture(page.locator('#contact-title'),'01-client');
  }
  async function mission(page){
    await selectDate(page,appointment.start.slice(0,10));
    const data=await rpc(page,'get_client_health_mission',()=>client(page));
    assert.equal(data.state,'active');
    const prior=data.milestones.find(m=>m.status==='active');
    assert(prior?.can_revise && data.revision && data.id===fixture.mission);
    await page.click('#client-manage-coaching');
    await page.click('#client-health-mission summary');
    const stage=page.locator('#client-health-mission fieldset').filter({hasText:'Current milestone.'});
    const values=['Go outside for a short walk','Daily movement','Choose a quiet route.'];
    const labels=['Non-negotiable habit 1','Focus areas','Recommendations'];
    for (const [i,label] of labels.entries()){
      const field=stage.getByLabel(label);
      assert.notEqual(await field.inputValue(),values[i]);
      await field.fill(values[i]);
    }
    const saved=await rpc(page,'set_client_health_mission',()=>page.click('#client-health-mission button[type=submit]'));
    assert.equal(saved.id,fixture.mission);
    assert.equal(saved.starts_on,data.starts_on);
    assert.notEqual(saved.revision,data.revision);
    await page.getByText('Health Mission saved.',{exact:true}).waitFor();
    await page.reload({waitUntil:'domcontentloaded'});
    await selectDate(page,appointment.start.slice(0,10));
    const reloaded=await rpc(page,'get_client_health_mission',()=>client(page));
    const after=reloaded.milestones.find(m=>m.day===prior.day);
    assert.equal(after.habits[0].id,prior.habits[0].id);
    assert.equal(after.habits[0].completed_days,prior.habits[0].completed_days);
    await page.click('#client-manage-coaching');
    await page.click('#client-health-mission summary');
    for(const [i,label] of labels.entries())assert.equal(await stage.getByLabel(label).inputValue(),values[i]);
    await capture(stage,'05-active-mission');
  }
  async function teams(){
    const owner=await open('owner'),staff=await open('delegate');
    delegatePage=staff;
    assert.notEqual(coach.id,delegate.id);
    const when=appointment.start.slice(0,10);
    for(const page of [owner,staff])await selectDate(page,when);
    const show=page=>rpc(page,'shared_coach_teams',()=>page.click('#calendar-shared summary'));
    const before=await show(owner);
    assert(before.manager && !before.grants.some(g=>g.coach_id===coach.id&&g.staff_id===delegate.id));
    const confirm=()=>owner.once('dialog',dialog=>dialog.type()==='confirm'?dialog.accept():dialog.dismiss());
    await owner.selectOption('#calendar-share-coach',coach.id);
    await owner.selectOption('#calendar-share-staff',delegate.id);
    confirm();
    await rpc(owner,'set_coach_team_share',()=>owner.click('#calendar-share-form button'));
    const grant=owner.locator('#calendar-grants p').filter({hasText:delegate.name}).filter({hasText:coach.name});
    try {
      await capture(grant,'02-grant');
      const shared=await show(staff);
      const team=shared.teams.find(t=>t.coach===coach.name);
      assert(team?.roster?.includes(member.name));
      assert(team.appointments?.some(a=>a.name===member.name));
      await capture(staff.locator('#calendar-rosters section').filter({hasText:coach.name}),'02-delegated-team');
    } finally {
      confirm();
      await rpc(owner,'set_coach_team_share',()=>grant.locator('button').click());
    }
    const revoked=await rpc(staff,'shared_coach_teams',()=>staff.click('#calendar-refresh'));
    assert(!revoked.teams.some(t=>t.coach===coach.name));
    await client(owner);
    for(const [from,to,step] of [[coach,delegate,'02-switch'],[delegate,coach,'02-restore']]){
      await owner.click('#client-manage-coaching');
      assert.equal(await owner.inputValue('#coaching-primary-coach'),from.id);
      await owner.selectOption('#coaching-primary-coach',to.id);
      confirm();
      assert.equal(await rpc(owner,'switch_primary_coach',()=>owner.click('#coaching-save-coach')),to.id);
      await owner.locator('#client-assigned-coach').filter({hasText:to.name}).waitFor();
      await capture(owner.locator('#client-assigned-coach'),step);
    }
  }
  if(item===2)await teams();
  else if(item===5)await mission(await open('coach'));
  else await appointments(await open('coach'));
  return {...receipt,ended:instant()};
};
