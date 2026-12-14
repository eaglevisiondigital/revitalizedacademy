'use strict';
const assert = require('node:assert/strict');

module.exports = async ({login, shot, base}) => {
  assert.match(base, /^https:\/\/(?:deploy-preview-\d+|[0-9a-f]{24})--revitalizedacademy\.netlify\.app$/);
  const owner = await login('owner');
  const project = 'https://ferlxtisjxdvkjkgkqiy.supabase.co';
  const name = 'Jordan QA family311208';
  const contact = '37504159-9fce-4f31-9f66-595a60cfffe5';
  const path = 'Owner → People → Directory → '+name+' → Manage Coaching → 40 Day Health Mission';
  const panel = owner.locator('#client-health-mission');
  const fields = panel.locator('textarea');
  const start = panel.locator('#client-health-mission-start');
  const status = panel.locator('#client-health-mission-status');
  const save = panel.getByRole('button',{name:'Save Health Mission',exact:true});
  const startsOn = '2030-01-10';
  const viewport = owner.viewportSize();
  await owner.setViewportSize({width:1460,height:1200});

  const assertTest = async () => {
    assert.equal(new URL(owner.url()).origin,base);
    assert(await owner.evaluate(({base,project}) => window.RVA_ENV?.supabaseUrl === project &&
      window.RVA_ENV?.environment === 'staging' && window.RVA_ENV?.paymentMode === 'synthetic' &&
      window.RVA_ENV?.appOrigin === base && window.RA_PORTAL?.currentUserId?.() &&
      document.querySelector('#staff-role')?.innerText.trim().toLowerCase() === 'owner',
      {base,project}), 'The signed-in Owner and isolated TEST runtime are required');
  };
  const rpc = op => owner.waitForResponse(r => {
    const url = new URL(r.url());
    return url.origin === project && url.pathname === '/rest/v1/rpc/'+op && r.request().method() === 'POST' &&
      r.request().postDataJSON()?.p_contact_id === contact;
  },{timeout:30000});
  const readStatuses = [];
  const open = async () => {
    await owner.locator('.ra-sidebar-nav .ra-nav-item[data-workspace="people"]').waitFor();
    await assertTest();
    await owner.locator('.ra-sidebar-nav .ra-nav-item[data-workspace="people"]').click();
    await owner.locator('.ra-sidebar-nav .ra-subnav button[data-workspace="people"][data-target=".contacts-panel"]').click();
    await owner.locator('#people-search-input').fill(name);
    const result = owner.locator('.people-directory-name').filter({has:owner.getByText(name,{exact:true})});
    await result.waitFor();
    assert(/@[^@\s]+\.invalid\b/i.test(await result.locator('span').innerText()), 'Expected the synthetic QA directory row');
    const [read] = await Promise.all([rpc('get_client_health_mission'),result.locator('strong').click()]);
    assert(read.ok(),'TEST mission read failed: HTTP '+read.status());
    readStatuses.push(read.status());
    const data = await read.json();
    assert(data?.can_manage && data?.can_edit_start && data.milestones.every(m=>m.can_edit), 'This synthetic mission cannot be edited');
    assert.equal((await owner.locator('#contact-title').innerText()).trim(), name);
    assert(/\.invalid$/i.test((await owner.locator('#contact-email').textContent()).trim()), 'Unexpected contact');
    await owner.locator('#client-manage-coaching').click();
    await panel.locator('summary').click();
    await fields.nth(19).waitFor();
    assert.equal(await fields.count(),20);
    return data;
  };
  const capture = async (label,description,position) => {
    await assertTest();
    const anchor = position === 'top' ? panel.locator('summary') : status;
    await anchor.evaluate((e,position)=>e.scrollIntoView({block:position === 'top'?'start':'end',behavior:'instant'}), position);
    // Mask only contact information behind the dialog. Leave mission UI untouched.
    const mask = owner.locator('.people-directory-name > span:visible,#staff-email:visible,#contact-email:visible,#contact-phone:visible,input[type=email]:visible');
    await shot(owner, '03-'+label, path+' → '+description, {mask:[mask]});
  };
  const copy = cue => ['establish a routine','make the routine easier to repeat','adapt the routine to busy days','review the full forty days'].map((goal,i) => ({
    day: (i+1)*10,
    target: 'By day '+(i+1)*10+', I want to '+goal+'. I will set aside a few minutes each '+cue+' to look at my calendar, choose a realistic time to walk and put a reminder beside my notebook.\nIf the weather changes, I will use my indoor route. I will bring my notes to our next meeting so we can decide what to keep.',
    habits: [
      'Prepare my shoes the night before the walk.\nFill my water bottle.\nSet both beside my keys so I can leave on time without rushing.',
      'Take the route I planned with my coach.\nIf my schedule changes, choose the shorter route.\nWrite down what worked.',
      'After the walk, sit quietly for a few minutes.\nNote my energy and the time of day.\nRecord anything that made it easier to begin.',
      'Check my calendar before dinner.\nChoose a time for tomorrow.\nTell my walking partner which route I plan to take.'
    ]
  }));
  const values = rows => rows.flatMap(m => [m.target, ...m.habits]);
  const stored = data => data.milestones.map(m=>({day:m.day,target:m.target,habits:m.habits.map(h=>h.title)}));
  await owner.goto(base+'/portal/',{waitUntil:'domcontentloaded'});
  await owner.locator('#portal-view:not(.hidden) #staff-role').waitFor();
  await owner.locator('.rva-dashboard-splash:visible').first().waitFor({state:'hidden',timeout:5500});
  const before = await open();
  const previous = stored(before);
  const rerun = previous.length > 0;
  const sameAs = cue => JSON.stringify(previous) === JSON.stringify(copy(cue));
  if (rerun) assert(before.starts_on === startsOn && (sameAs('morning') || sameAs('afternoon')),
    'Refusing to replace a mission outside this walkthrough');
  const next = copy(sameAs('morning')?'afternoon':'morning');
  const entries = values(next);
  if (rerun) for(let i=0;i<20;i++) await fields.nth(i).fill('');
  await start.fill(startsOn);
  const baseline = await fields.evaluateAll(nodes=>nodes.map(n=>n.clientHeight));
  await capture('before','Before entering the new text. All four targets and sixteen habits start with two lines.','top');
  for(let i=0;i<entries.length;i++) {
    assert(entries[i].length > (i%5===0?240:100));
    await fields.nth(i).fill(entries[i]);
  }
  const measure = async () => {
    const readback = await fields.evaluateAll(nodes=>nodes.map(n=>({value:n.value,height:n.clientHeight,
      clipped:n.scrollHeight>n.clientHeight || n.scrollWidth>n.clientWidth})));
    assert.equal(await start.inputValue(),startsOn);
    assert.deepEqual(readback.map(r=>r.value),entries);
    for(const [i,row] of readback.entries()){
      assert(!row.clipped,'Clipped mission text at field '+(i+1));
      assert(row.height>baseline[i],'Mission field '+(i+1)+' did not grow');
    }
    return readback.map(r=>r.height);
  };
  const expanded = await measure();
  const summary = 'All 20 fields expanded with no internal scrolling. Day 10 target ('+entries[0].length+' characters) grew from '+baseline[0]+' to '+expanded[0]+' px. First habit ('+entries[1].length+' characters) grew from '+baseline[1]+' to '+expanded[1]+' px.';
  await capture('expanded','Enter multiline targets and habits. '+summary,'top');
  await assertTest();
  const [write] = await Promise.all([rpc('set_client_health_mission'),save.click()]);
  assert(write.ok(),'TEST mission save failed: HTTP '+write.status());
  assert.deepEqual(stored(await write.json()),next);
  await status.filter({hasText:'Health Mission saved.'}).waitFor();
  await measure();
  await capture('saved','Save Health Mission. The returned Day 30 and 40 text and saved confirmation are visible.','bottom');
  await owner.locator('.coaching-close').click();
  await owner.locator('#contact-close').click();
  await owner.reload({waitUntil:'domcontentloaded'});
  await owner.locator('#portal-view:not(.hidden) #staff-role').waitFor();
  await owner.locator('.rva-dashboard-splash:visible').first().waitFor({state:'hidden',timeout:5000});
  const after = await open();
  assert.deepEqual(stored(after),next);
  const reopened = await measure();
  await capture('reopened','Close both dialogs, reload the portal, search again and reopen. Day 10 and Day 20 retained the exact text, including line breaks.','top');
  await capture('reopened-final','Day 30 and Day 40 after reload. A fresh TEST read and all 20 displayed values matched exactly without clipping.','bottom');
  if(viewport) await owner.setViewportSize(viewport);
  return {targetCharacters:entries.filter((_,i)=>i%5===0).map(t=>t.length),
    habitCharacters:entries.filter((_,i)=>i%5!==0).map(t=>t.length),baseline,expanded,reopened,
    all20Matched:true,clipped:0,readStatuses,writeStatus:write.status()};
};
