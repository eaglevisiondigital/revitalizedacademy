'use strict';
// Start with Member A already signed in. This walk never submits a check-in
// and never selects an existing diary entry for deletion.
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const origin = 'https://deploy-preview-426--revitalizedacademy.netlify.app';
const project = 'https://ferlxtisjxdvkjkgkqiy.supabase.co';

module.exports = async function acceptance({page,commit,proof}) {
  const response = await page.request.get(origin+'/round-b.json');
  assert(response.ok());
  assert.deepEqual(await response.json(),{commit,projectRef:'ferlxtisjxdvkjkgkqiy'});
  async function visit(route) {
    const result = await page.goto(origin+'/member/progress/'+route);
    assert(result.ok() && new URL(page.url()).origin===origin);
    assert(await page.evaluate(async project=>{
      const config=window.RVA_ENV;
      if(config?.environment!=='staging'||config.supabaseUrl!==project||config.paymentMode!=='synthetic')return false;
      const client=window.supabase.createClient(project,config.supabaseKey,{auth:{autoRefreshToken:false,detectSessionInUrl:false}});
      const {data:{user}}=await client.auth.getUser();
      return user?.id==='d58fdba5-0a06-4aa8-b18d-c5e217f3942c' && user.email.endsWith('@example.invalid');
    },project));
  }
  const question='How healthy did you feel this week?';
  for(const route of ['', '?section=program']){
    await visit(route);
    await page.locator('.rva-progress-weekly summary').click();
    const input=page.locator('input[name="felt_healthy"]');
    await input.waitFor();
    assert.equal(await page.locator('.rva-checkin-prompt').nth(9).textContent(),question);
    assert.equal(await page.locator('#'+await input.getAttribute('aria-describedby')).textContent(),'1–10');
    await proof(route?'program-question':'biometrics-question',input.locator('xpath=ancestor::label'));
    await page.getByRole('tab',{name:'Metrics',exact:true}).click();
    const history=page.locator('.rva-progress-health-history');
    assert.equal(await history.locator('.rva-progress-card-heading').textContent(),question);
    await proof(route?'program-history':'biometrics-history',history);
  }
  const marker='Round B TEST '+randomUUID();
  const field=(key,root=page)=>root.locator('[data-bowel="'+key+'"]');
  const row=field('list').locator('article').filter({hasText:marker});
  const open=async()=>{
    await visit('?section=program&action=bowel');
    await field('details').waitFor();
    return field('counts').innerText();
  };
  const before=await open();
  const rpc=name=>page.waitForResponse(r=>r.url()===project+'/rest/v1/rpc/'+name && r.request().method()==='POST');
  await field('details').click();
  await field('note').fill(marker);
  const [saved]=await Promise.all([rpc('save_my_bowel_entry'),field('save').click()]);
  assert(saved.ok());
  const id=await saved.json();
  assert.match(id,/^[0-9a-f-]{36}$/i);
  await row.waitFor();
  await field('delete',row).click();
  await proof('cancel',row);
  await field('keep',row).click();
  const added=await open();
  assert.notEqual(added,before);
  assert.equal(await row.count(),1);
  await field('delete',row).click();
  const [deleted]=await Promise.all([rpc('delete_my_bowel_entry'),field('remove',row).click()]);
  assert.equal(deleted.request().postDataJSON().p_id,id);
  assert(deleted.ok() && await deleted.json()===true);
  await row.waitFor({state:'detached'});
  const after=await open();
  assert.equal(after,before);
  assert.equal(await row.count(),0);
  await proof('after-reload',field('counts'));
  return {commit,before,added,after,request:deleted.headers()['sb-request-id'],time:new Date().toISOString()};
};
