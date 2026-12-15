const assert = require('node:assert/strict');
module.exports = async ({login, shot, base, retry}) => {
  const title = 'TEST · Habit assignment 6814';
  const prefix = 'Owner → Content Library → Habits';
  const owner = await login('owner');
  await owner.goto(base+'/portal/#content-library');
  const o = sel => owner.locator(sel);
  const center = el => el.evaluate(node => node.scrollIntoView({block:'center'}));
  await o('[data-program-content="habits"]').click();
  await o('#program-content-summary').getByText('Habits',{exact:true}).waitFor();
  const entry = o('#program-content-list article').filter({hasText:title});
  // The summary appears before the library request completes. On a return
  // visit, wait for the existing row so the walkthrough never resubmits it.
  if (retry) await entry.waitFor();
  if (!retry && !await entry.count()) {
    await o('#program-content-new').click();
    await o('#program-content-title-input').fill(title);
    await o('#content-habit-frequency').selectOption('weekly');
    await o('#content-habit-target').fill('1');
    await o('#content-habit-unit').fill('time');
    await o('#content-habit-instructions').fill('Synthetic check-in for the signed-in preview test.');
    await shot(owner,'24-create',prefix+' → New Content → Habit → '+title+' → weekly target 1 → Member instructions.');
    await o('#program-content-form [type="submit"]').click();
    await entry.waitFor();
  }
  await center(entry);
  await shot(owner,'24-library',prefix+' → Save habit → '+title+' (one reusable standard).');
  await entry.getByRole('button',{name:'Assign habit'}).click();
  await o('#habit-assign-scope:enabled').waitFor();
  const doAssign = async (mode, match, required=true) => {
    await o('#habit-assign-scope').selectOption(mode);
    const opts = o('#habit-assign-target option:not([value=""])');
    const labels = await opts.allTextContents();
    const label = labels.find(l=>match.test(l));
    if(!label && !required) { console.log('No '+mode+' for test roster'); return; }
    assert.ok(label, 'Missing eligible test '+mode);
    await o('#habit-assign-target').selectOption({label});
    const roster = await o('#habit-assign-roster').innerText();
    assert.match(roster,/^(Rowan|Morgan) Testgarden(, (Rowan|Morgan) Testgarden)?$/);
    const action = await o('#habit-assign-submit').innerText();
    await o('#habit-assign-submit').click();
    await o('#habit-assign-status').filter({hasText:/Assigned to/}).waitFor();
    await shot(owner,'24-'+mode,prefix+' → '+title+' → Assign habit → '+mode+' → '+label+' → '+action+'. '+(await o('#habit-assign-status').innerText()));
  };
  if(retry) {
    await doAssign('plan',/RVA synthetic progress and habit QA · whole program/);
    await o('#habit-assign-close').click();
    return;
  }
  await doAssign('member',/Rowan Testgarden/);
  await doAssign('phase',/Phase 6814/);
  await doAssign('plan',/.+/,false);
  await doAssign('program',/.+/);
  await o('#habit-assign-close').click();

  const coach = await login('owner');
  const c = sel => coach.locator(sel);
  await coach.goto(base+'/portal/#people');
  const coachPath='Owner (assigned coach) → People → Directory → search Rowan Testgarden → Rowan Testgarden → Manage Coaching → Habits → '+title;
  await c('#people-search-input').fill('Rowan Testgarden');
  await c('#contacts-body .people-directory-name strong').filter({hasText:'Rowan Testgarden'}).click();
  await c('#client-manage-coaching').click();
  const row=c('#coaching-habit-list .coaching-item').filter({hasText:title});
  await row.getByRole('button',{name:'Edit habit'}).click();
  const old = await c('#coaching-habit-frequency').inputValue();
  await c('#coaching-habit-frequency').selectOption('daily');
  await c('#coaching-habit-target').fill('3');
  await c('#coaching-habit-unit').fill('times');
  await center(c('#coaching-habit-form'));
  await shot(coach,'23-edit',coachPath+' → Edit habit → '+old+' to Daily → Target per day 3 → Unit times.');
  await c('#coaching-add-habit').click();
  await c('#coaching-habit-status').filter({hasText:/Habit updated/}).waitFor();
  await row.filter({hasText:/Target 3 times/}).waitFor();
  await center(row);
  await shot(coach,'23-saved',coachPath+' → Save changes → assignment displays Daily, Target 3 times.');
  const member=await login('member');
  const m=sel=>member.locator(sel);
  if(!member.url().startsWith(base+'/member/app/')) await member.goto(base+'/member/app/');
  await m('#level-value:visible').waitFor();
  const before=Number(await m('#level-value').innerText());
  const beforeStreak=Number(await m('#streak-value').innerText());
  await center(m('#dashboard-overview'));
  await shot(member,'04-before','Member Rowan Testgarden → Home → Streak '+beforeStreak+', Level '+before+'.');
  await member.getByRole('button',{name:'More',exact:true}).first().click();
  await m('a[href="/member/habits/"]:visible').first().click();
  const due=m('#habit-list .habit-row').filter({hasText:title});
  await due.waitFor();
  assert.match(await due.innerText(),/3 times daily/);
  await shot(member,'23-member','Member Rowan Testgarden → Home → More → Habit Tracker → '+title+' → 3 times daily.');
  const already = await due.evaluate(n=>n.classList.contains('habit-done'));
  if(!already) await due.click();
  await m('#habit-list .habit-done').filter({hasText:title}).waitFor();
  await shot(member,'04-checkin','Member Rowan Testgarden → Home → More → Habit Tracker → '+title+' → saved check-in.');
  await m('.habit-back').click();
  await m('#level-value:visible').waitFor();
  const level=Number(await m('#level-value').innerText());
  const streak=Number(await m('#streak-value').innerText());
  assert.ok(streak>=1 && level>=1);
  if(!already && !before) assert.equal(level,1);
  await center(m('#dashboard-overview'));
  await shot(member,'04-after','Member Rowan Testgarden → Habit Tracker → Back to Member Home → Streak '+streak+', Level '+level+'.');
  await member.reload();
  await m('#level-value:visible').waitFor();
  assert.equal(Number(await m('#level-value').innerText()),level);
  assert.equal(Number(await m('#streak-value').innerText()),streak);
};
