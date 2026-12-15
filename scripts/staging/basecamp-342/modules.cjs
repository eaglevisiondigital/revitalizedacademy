const assert = require('node:assert/strict');
module.exports = async ({login, shot, base}) => {
  const course = 'Longevity Matrix · TEST';
  const owner = await login('owner');
  const member = await login('member');
  const openCourse = async () => {
    await member.goto(base+'/member/courses/?view=mine');
    await member.getByRole('button',{name:'Open course overview: '+course,exact:true}).click();
    await member.locator('.rva-course-module').nth(1).waitFor();
  };
  const openBuilder = async () => {
    await owner.goto(base+'/portal/#content-library');
    await owner.locator('[data-program-content="courses"]').click();
    const article = owner.locator('#program-content-list article').filter({hasText:course});
    await article.getByRole('button',{name:'Build Course'}).click();
    await owner.locator('.course-builder-module').nth(1).waitFor();
  };
  const prefix = 'Owner → Content Library → Courses → '+course+' → Build Course';
  await openBuilder();
  const initial = (await owner.locator('.course-builder-module-head strong').allTextContents());
  const first = initial.includes('1. Daily routine');
  const old = first?'Daily routine':'Evening routine';
  const title = first?'Evening routine':'Daily routine';
  const description = first?'Plan one small change for the evening.':'Map your current routine.';
  const order = first?'3':'1';
  await openCourse();
  assert.deepEqual(await member.locator('.rva-course-module h3').allTextContents(),
    first?[old,'Weekly plan']:['Weekly plan',old]);
  await shot(member,'01-before-member','Rowan Testgarden → My Courses → '+course+'. Before the edit, “'+old+'” contains Small steps.');
  const moduleCard = owner.locator('.course-builder-module').filter({hasText:'Small steps'});
  assert.match(await moduleCard.locator('.course-builder-status').innerText(),/published/i);
  await moduleCard.getByRole('button',{name:'Edit module: '+old,exact:true}).click();
  const form=owner.locator('#course-module-editor');
  assert.equal(await form.locator('[name="moduleTitle"]').inputValue(),old);
  await shot(owner,'01-edit',prefix+' → Edit Module. Existing module fields and published lessons.');
  await form.locator('[name="moduleTitle"]').fill(title);
  await form.locator('[name="moduleDescription"]').fill(description);
  await form.locator('[name="moduleOrder"]').fill(order);
  await form.getByRole('button',{name:'Save module'}).click();
  await form.locator('[role=status]').filter({hasText:'Module saved'}).waitFor();
  await shot(owner,'01-saved',prefix+' → Save module. Updated title, description and order with the same published lesson.');
  await owner.locator('.course-builder-close').click();
  await owner.reload({waitUntil:'domcontentloaded'});
  await owner.locator('#portal-view:not(.hidden) #staff-role').waitFor();
  await openBuilder();
  assert.equal(await moduleCard.locator('.course-builder-module-head strong').innerText(),order+'. '+title);
  assert.equal(await moduleCard.locator('.course-builder-module-head span').innerText(),description);
  assert.match(await moduleCard.locator('.course-builder-status').innerText(),/published/i);
  await shot(owner,'01-reopened',prefix+' after reloading. “'+title+'” now occupies position '+order+'.');
  await openCourse();
  assert.deepEqual(await member.locator('.rva-course-module h3').allTextContents(),
    first?['Weekly plan',title]:[title,'Weekly plan']);
  assert.equal(await member.locator('.rva-course-module').filter({hasText:'Small steps'}).locator('h3').innerText(),title);
  await shot(member,'01-member','Rowan Testgarden → My Courses → '+course+'. Updated title and order with Small steps still under the same module.');
};
