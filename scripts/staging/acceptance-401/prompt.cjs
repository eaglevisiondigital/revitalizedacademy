'use strict';
const assert = require('node:assert/strict');
const {isDeepStrictEqual} = require('node:util');
const path = require('node:path');
const login = require('./login.cjs');
const backend = 'https://ferlxtisjxdvkjkgkqiy.supabase.co';
const member = '68141214-0000-4000-8000-000000000004';
const preference = 'rva_profile_prompt_dismissed_v1';

const photo = 'rva_photo_prompt_dismissed_v1';

module.exports = async (page, base, out) => {
  assert.equal(base,'https://deploy-preview-402--revitalizedacademy.netlify.app');
  const home = base + '/member/app/';
  const viewport = {width:1080,height:1000};
  await page.setViewportSize(viewport);
  await page.goto(base + '/member/');
  await login(page, 4);
  const {apikey, tokens} = await page.evaluate(async () => {
    const {supabaseUrl,supabaseKey} = window.RVA_PUBLIC_CONFIG;
    const client = window.supabase.createClient(supabaseUrl,supabaseKey,{auth:{autoRefreshToken:false,detectSessionInUrl:false}});
    const {access_token,refresh_token} = (await client.auth.getSession()).data.session;
    return {apikey:supabaseKey,tokens:{access_token,refresh_token}};
  });
  // Keep raw TEST answers and credentials in memory only.
  const request = async (endpoint,method='GET',body) => {
    const r = await fetch(backend + endpoint,{method,redirect:'error',cache:'no-store',
      headers:{apikey,Authorization:'Bearer '+tokens.access_token,'Content-Type':'application/json'},
      body:body && JSON.stringify(body), signal:AbortSignal.timeout(15000)});
    assert(r.ok,'TEST '+endpoint+' returned '+r.status);
    return r.json();
  };
  const pref = async (key=preference) => {
    const user = await request('/auth/v1/user');
    assert(user.id === member);
    return user.user_metadata[key];
  };
  const answers = () => Promise.all(['summary','read'].map(op=>request('/rest/v1/rpc/member_health_questions','POST',{op})));
  const original = await pref();
  const originalPhoto = await pref(photo);
  assert(originalPhoto === undefined || typeof originalPhoto === 'boolean');
  assert(original === undefined || typeof original === 'boolean');
  const before = await answers();
  assert(before[0].standalone && before[0].items.height === 'pending');
  const context = await request('/rest/v1/rpc/my_onboarding_context','POST',{}).catch(() => null);
  const guided = before[0].roadmap_state !== 'completed';
  console.log('Member TEST eligibility', {fullAccess:context?.full_access ?? 'unavailable',guided});
  const unchanged = async () => assert(isDeepStrictEqual(await answers(),before),'TEST profile or score changed');
  const shot = async (target,name) => {
    await target.evaluate(async () => { await document.fonts.ready; window.scrollTo(0,0); });
    const control = target.locator(name==='intake'?'#profile-skip':['prompt','resumed'].includes(name)?'#profile-dismiss':'#profile-resume');
    await control.scrollIntoViewIfNeeded();
    assert(await control.isVisible());
    await target.screenshot({path:path.join(out,'3-'+name+'.png'),animations:'disabled'});
  };
  async function inspect(target,hidden) {
    await target.waitForURL(home);
    await target.locator(hidden?'#profile-resume':'#profile-dismiss').waitFor();
    await target.locator(hidden?'#member-intake':'#profile-resume').waitFor({state:'hidden'});
    await target.locator('.rva-dashboard-splash').waitFor({state:'hidden'});
    await target.waitForLoadState('networkidle',{timeout:5000}).catch(()=>{});
    if (await target.locator('#profile-photo-skip').isVisible()) await checkPhoto(target,false);
    if (!hidden) await target.locator('#member-intake input[name=height]').waitFor();
    assert.equal(await pref() === true,hidden);
  }
  let photoTested = false;
  async function checkPhoto(target,reopen) {
    const dialog = target.locator('#profile-photo-dialog');
    if (!await dialog.isVisible()) await target.locator('#profile-photo-add').click();
    const control = dialog.getByRole('button',{name:reopen?'Close':'Skip for now',exact:true});
    await control.waitFor();
    await dialog.getByText('Loading…',{exact:true}).waitFor({state:'hidden'});
    await target.waitForLoadState('networkidle',{timeout:5000}).catch(()=>{});
    await target.screenshot({path:path.join(out,reopen?'3-photo-reopened.png':'3-photo.png'),animations:'disabled'});
    await control.click();
    await dialog.waitFor({state:'hidden'});
    assert.equal(await pref(photo),true);
    assert.equal(await pref()===true,false);
    photoTested=true;
  }
  const forbidden = [];
  const guard = async route => {
    const req = route.request();
    const url = new URL(req.url());
    if (![base,backend].includes(url.origin)) return route.abort();
    if (url.origin === backend && req.method() === 'PUT' && url.pathname === '/auth/v1/user') {
      const body = req.postDataJSON();
      if (Object.keys(body).some(k => k !== 'data' && (!['code_challenge','code_challenge_method'].includes(k) || body[k] !== null)) || !body.data || Object.keys(body.data).length !== 1 ||
          !([true,null].includes(body.data[preference]) || body.data[photo]===true)) {
        forbidden.push('unexpected user update');
        return route.abort();
      }
    }
    if (url.origin === backend && req.method() === 'POST' && url.pathname.startsWith('/rest/v1/rpc/')) {
      const rpc = url.pathname.split('/').pop();
      const op = req.postData() ? req.postDataJSON()?.op : undefined;
      if ((['member_health_questions','review_member_profile'].includes(rpc) && !['read','summary'].includes(op)) ||
          /^(save_|member_intake_(save|skip))/.test(rpc)) {
        forbidden.push(rpc);
        return route.abort();
      }
    }
    return route.fallback();
  };
  await page.route('**/*',guard);
  async function freshCheck(name) {
    const ctx = await page.context().browser().newContext({viewport,reducedMotion:'reduce',serviceWorkers:'block'});
    try {
      await ctx.route('**/*',guard);
      const fresh = await ctx.newPage();
      fresh.setDefaultTimeout(16000);
      await fresh.goto(base+'/member/');
      // No storage state transfer. setSession obtains the current user from TEST.
      const ok = await fresh.evaluate(async ({tokens,backend,member}) => {
        const env = window.RVA_PUBLIC_CONFIG;
        if (env.supabaseUrl!==backend || env.appOrigin!==location.origin || env.paymentMode!=='synthetic') return false;
        const client = window.supabase.createClient(backend,env.supabaseKey,{auth:{autoRefreshToken:false,detectSessionInUrl:false}});
        const result = await client.auth.setSession(tokens);
        return !result.error && (await client.auth.getUser()).data.user?.id === member;
      },{tokens,backend,member});
      assert(ok,'Isolated TEST session failed');
      await fresh.goto(home);
      if(name==='photo') {
        await inspect(fresh,false);
        assert(!await fresh.locator('#profile-photo-dialog').isVisible());
        await checkPhoto(fresh,true);
      } else {
        await inspect(fresh,true);
        await shot(fresh,name);
      }
    } finally { await ctx.close(); }
  }
  try {
    await page.goto(home);
    await inspect(page,original===true);
    if (original===true) {
      await page.locator('#profile-resume').click();
      await inspect(page,false);
    }
    if (!photoTested && originalPhoto!==true && await page.locator('#profile-photo-add').isVisible()) {
      await checkPhoto(page,false);
    }
    if(photoTested) await freshCheck('photo');
    await unchanged();
    await shot(page,'prompt');
    await page.locator('#profile-dismiss').click();
    await inspect(page,true);
    await shot(page,'dismissed');
    await page.reload();
    await inspect(page,true);
    await freshCheck('fresh-browser');
    await unchanged();
    await page.locator('#profile-resume').click();
    await inspect(page,false);
    await shot(page,'resumed');
    await page.locator('#profile-editor').click();
    await page.waitForURL(base+'/member/intake/');
    await page.locator('#profile form').first().waitFor();
    const skip = page.locator('#profile-skip');
    await skip.click({trial:true});
    await shot(page,'intake');
    await skip.click();
    await inspect(page,true);
    await shot(page,'intake-return');
    await freshCheck('intake-persisted');
    await unchanged();
    if (context?.full_access && !['inactive','suspended'].includes(context.access_state)) {
      await page.locator('#profile-resume').click();
      await inspect(page,false);
      await page.goto(base+'/member/onboarding/');
      const reminder=page.locator('#enrollments article').filter({has:page.locator('a[href="/member/intake/"]')});
      await reminder.waitFor();
      const dismiss=reminder.getByRole('button',{name:'Dismiss',exact:true});
      if(await dismiss.isVisible()) {
        await reminder.screenshot({path:path.join(out,'3-onboarding.png')});
        await dismiss.click();
        await page.getByText('Profile reminder dismissed.',{exact:true}).waitFor();
        assert.equal(await pref(),true);
        await freshCheck('onboarding-persisted');
      }
    }
    if (guided) {
      await page.goto(home);
      if(await pref()===true){
        await page.locator('#profile-resume').click();
        await inspect(page,false);
      }
      await page.goto(base+'/member/intake/?health-score');
      const control = page.locator('#profile-skip');
      await control.waitFor();
      await control.scrollIntoViewIfNeeded();
      await page.screenshot({path:path.join(out,'3-guided.png'),animations:'disabled'});
      await control.click();
      await inspect(page,true);
      await freshCheck('guided-persisted');
    }
    await unchanged();
    console.log('TEST manual photo request',photoTested?'verified':'unavailable');
    assert.deepEqual(forbidden,[]);
  } finally {
    const data={};
    if(await pref()!==original) data[preference]=original??null;
    if(await pref(photo)!==originalPhoto) data[photo]=originalPhoto??null;
    if(Object.keys(data).length) await request('/auth/v1/user','PUT',{data});
    assert.equal(await pref(),original,'TEST preference restoration failed');
    assert.equal(await pref(photo),originalPhoto,'TEST photo preference restoration failed');
    await unchanged();
  }
  return 'Dismissed from Home and intake, verified in clean browser contexts, resumed explicitly, TEST answers and score unchanged, original preference restored.';
};
