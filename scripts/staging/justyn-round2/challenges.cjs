'use strict';
const assert = require('node:assert/strict');

module.exports = async ({login, shot, base}) => {
  const owner = await login('owner');
  const rowan = '221e7fdb-3054-4b2f-83df-d54ac7be19c6';
  const run = ' · TEST '+String(Date.now()).slice(-6);
  const now = Date.now();
  const day = offset => new Date(now+offset*86400000).toLocaleDateString('en-CA',{timeZone:'America/Chicago'});
  const before = {title:'Walking challenge'+run,type:'metric',goal:5000,start:day(-2),end:day(5)};
  const after = {title:'10k Steps Challenge'+run,type:'custom',goal:10000,start:day(0),end:day(7)};
  const path = 'Owner → Content Library → Challenges → ';
  const dialog = {selector:'#program-content-modal .program-content-dialog'};
  const row = values => owner.locator('#program-content-list article').filter({hasText:values.title});
  const submit = owner.locator('#program-content-form [type=submit]');
  const fields = {
    title:'#program-content-title-input',type:'#content-goal-type',goal:'#content-target-value',
    start:'#content-starts-on',end:'#content-ends-on'
  };
  const edit = async values => {
    await row(values).locator('.program-content-status.published').waitFor();
    await row(values).getByRole('button',{name:'Edit',exact:true}).click();
    await owner.locator('#program-content-modal-title').filter({hasText:values.title}).waitFor();
    for (const [key,selector] of Object.entries(fields)) {
      const value = await owner.locator(selector).inputValue();
      assert.equal(key==='goal'?Number(value):value,values[key]);
    }
  };
  const set = async values => {
    await owner.locator(fields.type).selectOption(values.type);
    if (values.type==='metric') await owner.locator('#content-target-key').fill('steps');
    for (const key of ['title','start','end','goal']) await owner.locator(fields[key]).fill(String(values[key]));
    await owner.locator('#content-unit').fill('Steps');
  };
  const challenges = owner.locator('[data-program-content="challenges"]');
  await owner.goto(base+'/portal/#content-library',{waitUntil:'domcontentloaded'});
  await owner.reload({waitUntil:'domcontentloaded'});
  await challenges.click();
  await owner.locator('#program-content-new').click();
  await owner.locator('#content-scope').selectOption('individual');
  await owner.locator('#program-content-description').fill('Record each day’s step total and check your progress toward the weekly goal.');
  await set(before);
  await submit.click();
  await row(before).getByRole('button',{name:'Publish',exact:true}).click();
  await edit(before);
  await shot(owner,'02-before',path+'Create and publish “'+before.title+'” in TEST, then open Edit. The original goal is 5,000 steps.',dialog);
  await set(after);
  await shot(owner,'02-edit',path+'Change title, start, end, target and goal type. Set a custom 10,000-step goal.',dialog);
  await submit.click();
  await row(after).waitFor();
  await owner.reload({waitUntil:'domcontentloaded'});
  await challenges.click();
  await edit(after);
  await shot(owner,'02-reopened',path+'Reload → reopen the published challenge. All five edited fields match.',dialog);
  await owner.locator('#program-content-close').click();

  await owner.goto(base+'/portal/?contact='+rowan,{waitUntil:'domcontentloaded'});
  await owner.locator('#client-manage-challenges').waitFor();
  assert.equal((await owner.locator('#contact-title').textContent()).trim(),'Rowan Testgarden');
  assert.match((await owner.locator('#contact-email').textContent()).trim(),/@example\.invalid$/i);
  const available = owner.locator('#challenges-available-list .challenges-item').filter({hasText:after.title});
  await owner.locator('#client-manage-challenges').click();
  await available.getByRole('button',{name:'Enroll Individual',exact:true}).click();
  await owner.locator('#challenges-current-list .challenges-item').filter({hasText:after.title}).waitFor();
  await owner.locator('.challenges-close').click();
  await owner.locator('#contact-close').click();

  const member = await login('member');
  const progress = member.locator('#challenge-progress-value');
  const detail = 'Rowan Testgarden → Challenges → '+after.title+' → Challenge Detail. ';
  await member.goto(base+'/member/challenges/',{waitUntil:'domcontentloaded'});
  await member.getByRole('link',{name:'View challenge details for '+after.title,exact:true}).click();
  const verify = async count => {
    await progress.waitFor();
    await member.locator('.member-challenge-progress').filter({hasText:count/100+'% complete'}).waitFor();
    assert.equal(await member.locator('.member-challenge-heading h2').textContent(),after.title);
    const metrics = await member.locator('.member-challenge-metrics dd').allTextContents();
    assert.deepEqual(metrics,[count.toLocaleString('en-US')+' Steps','10,000 Steps']);
  };
  await verify(0);
  await shot(member,'02-detail',detail+'The active enrollment starts at zero with progress entry available.');
  for (const count of [2500,4000]) {
    await progress.fill(String(count));
    await member.locator('#challenge-progress-form [type=submit]').click();
    await member.locator('#challenge-progress-status').filter({hasText:'Progress saved'}).waitFor();
    await verify(count);
    await shot(member,count===2500?'02-added':'02-updated',detail+
      (count===2500?'Add 2,500 steps for 25% completion.':'Correct the same day to 4,000 steps for 40% completion.'));
  }
  await member.reload({waitUntil:'domcontentloaded'});
  await verify(4000);
  assert.equal(Number(await progress.inputValue()),4000);
  await shot(member,'02-refreshed',detail+'Reload. The corrected 4,000 steps and 40% persist, with no duplicate entry.');
  return {before,after,remainedPublished:true,values:[0,2500,4000],percentAfterReload:40};
};
