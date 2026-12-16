'use strict';
const assert = require('node:assert/strict');

module.exports = async ({login, shot}) => {
  const page = await login('owner');
  const title = 'Tuesday check-in · TEST '+String(Date.now()).slice(-6);
  const actor = 'Alex Testgarden';
  // Preverified synthetic staff on the isolated TEST project.
  const first = {id:'59418d01-8441-47cd-b1a1-d1aa4403849f',name:'Fictional Preview Owner'};
  const second = {id:'d8544884-56e1-42f6-9d54-f0e1c0026ae2',name:'Synthetic RVA Preview 301 Owner'};
  const desk = 'Owner → Coaching → Coach Work Desk → ';
  const zone = 'America/Chicago';
  const today = new Date(new Date().toLocaleDateString('en-CA',{timeZone:zone})+'T00:00:00Z');
  const tuesday = new Date(today.getTime()+((2-today.getUTCDay()+7)%7)*86400000);
  const next = new Date(tuesday.getTime()+7*86400000);
  const iso = date => date.toISOString().slice(0,10);
  const due = date => date.toLocaleDateString('en-US',{month:'short',day:'numeric',timeZone:'UTC'});
  const rows = page.locator('#work-desk-list .work-item').filter({hasText:title});
  const open = async date => {
    await page.locator('#work-tab-team[aria-selected=true]').waitFor();
    await rows.locator('.work-due strong').filter({hasText:due(date)}).waitFor();
    assert.equal(await rows.count(),1);
    assert.match(await rows.locator('.work-due strong').innerText(),/9:00\s*AM/i);
    assert.equal(await rows.locator('.work-repeat').innerText(),'Weekly on Tuesday · '+zone);
    await rows.locator('.take + .assign').waitFor();
  };
  // Keep the signed-in header and selected tab in frame, ending at the
  // relevant form or occurrence instead of showing unrelated contact work.
  const capture = async (name, description, last=rows.last()) => {
    const viewport = page.viewportSize();
    const {top,height} = await last.evaluate(el=>{
      const header = document.querySelector('.office-topbar').offsetHeight;
      const start = el.closest('.work-desk-panel').getBoundingClientRect().top-header-10;
      const end = el.getBoundingClientRect().bottom+6;
      return {top:Math.max(start,end-1340)+scrollY,height:Math.min(1340,Math.ceil(end-start))};
    });
    try {
      await page.setViewportSize({width:viewport.width,height});
      await page.evaluate(top=>window.scrollTo({top,behavior:'instant'}),top);
      await shot(page,name,desk+description);
    } finally {
      await page.setViewportSize(viewport);
    }
  };
  // Wait for dashboard reads to settle before starting the next action.
  // Keep the portal's 15-second write deadline intact.
  const settled = () => page.waitForLoadState('networkidle',{timeout:35000});
  const reload = async tab => {
    await settled();
    await page.reload({waitUntil:'domcontentloaded'});
    await page.locator('#work-tab-'+tab).click();
    await settled();
  };
  await settled();
  await page.locator('button.ra-nav-item[data-workspace="coaching"]').first().click();
  await page.locator('#work-tab-team').click();
  await settled();
  assert.equal((await page.locator('#staff-name').textContent()).trim(),actor);
  await page.locator('#work-create').click();
  await page.locator('#work-new-title').fill(title);
  await page.locator('#work-new-type').selectOption('general');
  await page.locator('#work-new-repeat').selectOption('weekly');
  await page.locator('#work-new-weekday').selectOption('2');
  await page.locator('#work-new-due').fill(iso(tuesday)+'T09:00');
  await page.locator('#work-repeat-hint').filter({hasText:'First due Tuesday'}).waitFor();
  await capture('04-create','Create Task → Weekly → Tuesday at 9 AM Central.',page.locator('#work-create-form'));
  const started=Date.now();
  await page.locator('#work-save').click();
  await open(tuesday);
  const firstVisibleMs=Date.now()-started;
  await page.locator('#work-category-filter').selectOption('Follow-Up');
  await capture('04-first','Team Work → '+title+'. First due '+iso(tuesday)+'.');
  await rows.getByRole('button',{name:'Complete',exact:true}).click();
  await open(next);
  await reload('team');
  await open(next);
  await page.locator('#work-category-filter').selectOption('Follow-Up');
  await capture('04-next','Complete the first occurrence → reload Team Work. One open occurrence is due '+iso(next)+' at the same time. Take It and Assign appear together.');

  const assign = async (recipient, step) => {
    await settled();
    await rows.locator('.assign').click();
    await page.locator('#work-assignee').selectOption(recipient.id);
    const choice = await page.locator('#work-assignee option:checked').textContent();
    assert(choice.startsWith(recipient.name+' · '),'Unexpected TEST recipient');
    await shot(page,'05-'+step+'-choice',desk+'Team Work → Assign → '+recipient.name+'.',{selector:'#work-assign-dialog'});
    await page.locator('#work-assign-save').click();
    await rows.locator('.work-meta').getByText('Assigned to '+recipient.name,{exact:true}).waitFor();
    await open(next);
    await capture('05-'+step,'Assign task. The open occurrence now shows '+recipient.name+' without a reload.');
  };
  await assign(first,'assigned');
  await assign(second,'reassigned');
  await reload('team');
  await open(next);
  await rows.locator('.work-meta').getByText('Assigned to '+second.name,{exact:true}).waitFor();
  await page.locator('#work-tab-history').click();
  const history = rows.filter({hasText:'Assigned by '+actor});
  await history.filter({hasText:'Assigned to '+first.name}).waitFor();
  await history.filter({hasText:'Assigned to '+second.name}).filter({hasText:'Previously '+first.name}).waitFor();
  await rows.filter({hasText:'Completed by '+actor}).waitFor();
  assert.equal(await rows.count(),3);
  await capture('05-history','Reload → Team Work → Task History. Both assignment events and the completion credit '+actor+'.');
  return {title,firstVisibleMs,firstDue:iso(tuesday),nextDue:iso(next),localTime:'09:00',zone,openAfterReload:1,
    assignedBy:actor,assignedTo:first.name,reassignedTo:second.name,historyEvents:3};
};
