'use strict';
// Supply a loopback preview page signed in to an enrolled TEST fixture.
// This is a Player.js protocol simulation. Never use as evidence of Bunny delivery.
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

module.exports = async function exercise({ page, origin, output }) {
  assert.match(origin, /^http:\/\/127\.0\.0\.1:\d+$/);
  assert.equal(new URL(page.url()).origin, origin);
  const allowed = await page.evaluate(async () => {
    const env = window.RVA_ENV;
    if (env.projectRef !== 'ferlxtisjxdvkjkgkqiy' || env.paymentMode !== 'synthetic') return false;
    const client = window.supabase.createClient(env.supabaseUrl, env.supabaseKey);
    const {data} = await client.auth.getUser();
    return data.user?.email?.endsWith('@example.invalid');
  });
  assert.equal(allowed, true);
  const clip = execFileSync('ffmpeg', ['-loglevel','error','-f','lavfi','-i',
    'testsrc2=size=320x180:rate=10:duration=20','-c:v','libvpx','-b:v','100k','-f','webm','pipe:1']);
  const receipt = {
    test: 'Real local WebM media and simulated Player.js transport, no Bunny delivery',
    date: new Date().toISOString(), account: 'Enrolled synthetic member', backend: 'ferlxtisjxdvkjkgkqiy',
    screenshots: [],
  };
  async function capture(name) {
    const bytes = await page.screenshot({path:path.join(output,name+'.png')});
    receipt.screenshots.push({file:name+'.png',sha256:createHash('sha256').update(bytes).digest('hex')});
  }
  await page.route('https://iframe.mediadelivery.net/embed/838059/*', route => {
    if (!route.request().isNavigationRequest() || !route.request().frame().parentFrame()) return route.abort();
    return route.fulfill({contentType:'text/html; charset=utf-8',body:`<!doctype html>
      <style>body{margin:0;background:#132822;color:white;font:14px system-ui}
      video{width:100%;height:100vh}aside{position:absolute;left:0;right:0;top:0;text-align:center;background:#123}
      button{color:white;background:#143;padding:8px}</style>
      <video muted playsinline src="data:video/webm;base64,${clip.toString('base64')}"></video>
      <aside>Local clip | Simulated player <button>Play</button></aside>
      <script>
      const origin=${JSON.stringify(origin)}, v=document.querySelector('video'), b=document.querySelector('button');
      b.onclick=()=>v.paused?v.play():v.pause();
      const emit=(event,value)=>parent.postMessage(JSON.stringify({context:'player.js',event,value}),origin);
      addEventListener('message',message=>{
        if(message.origin!==origin || message.source!==parent)return;
        const {method,value}=JSON.parse(message.data);
        if(method==='setCurrentTime')v.currentTime=value;
        if(method==='addEventListener')v.addEventListener(value,()=>{
          b.textContent=v.paused?'Play':'Pause';
          emit(value,{seconds:v.currentTime,duration:v.duration});
        });
      });
      v.onloadedmetadata=()=>emit('ready');
      </script>`});
  });
  await page.goto(origin+'/member/courses/');
  await page.locator('article').filter({hasText:'Holistic Clarity'}).first().locator('button').click();
  const lesson = () => page.waitForResponse(r=>r.url().endsWith('/rpc/get_my_member_course_lesson'));
  const original = lesson();
  await page.getByRole('link',{name:'Gratitude Is A Superpower'}).click();
  const before = await (await original).json();
  assert.equal(before.playback_seconds,0,'Use an untouched synthetic TEST player position');
  const frame = page.frameLocator('iframe');
  const saved = page.waitForResponse(r=>r.url().endsWith('/rpc/save_my_member_course_lesson_work'));
  await frame.getByRole('button',{name:'Play'}).click();
  await frame.getByRole('button',{name:'Pause'}).waitFor();
  const teaching = page.locator('.rva-course-teaching');
  const media = page.locator('iframe');
  const sample = frame.locator('video');
  const beforeScroll = await media.boundingBox();
  const startsAt = await sample.evaluate(v=>v.currentTime);
  await capture('sample-playing');
  await teaching.focus();
  await page.keyboard.press('End');
  await page.waitForTimeout(650);
  const afterScroll = await media.boundingBox();
  const scrolled = await teaching.evaluate(t=>t.scrollTop);
  const endsAt = await sample.evaluate(v=>v.currentTime);
  assert.ok(scrolled > 0 && endsAt > startsAt);
  assert.deepEqual(beforeScroll, afterScroll);
  receipt.teaching = {beforeScroll,afterScroll,scrolled,startsAt,endsAt};
  await capture('sample-scrolled');
  const first = await saved;
  assert.equal(first.status(),204);
  receipt.periodic = first.request().postDataJSON().p_playback_seconds;
  assert.ok(receipt.periodic>0);
  const paused = page.waitForResponse(r=>r.url().endsWith('/rpc/save_my_member_course_lesson_work'));
  await page.waitForTimeout(1300);
  await frame.getByRole('button',{name:'Pause'}).click();
  const last = await paused;
  assert.equal(last.status(),204);
  receipt.pause = last.request().postDataJSON().p_playback_seconds;
  assert.ok(receipt.pause > receipt.periodic);
  await capture('sample-paused');
  const reopened = lesson();
  await page.reload();
  receipt.loaded = (await (await reopened).json()).playback_seconds;
  assert.equal(receipt.loaded,receipt.pause);
  await page.getByText('Saved position 0:'+String(receipt.loaded).padStart(2,'0')).waitFor();
  await frame.locator('video').evaluate(v=>v.readyState>=2?true:new Promise(resolve=>v.onloadeddata=()=>resolve(true)));
  await page.waitForTimeout(500);
  receipt.actualSampleTime = await frame.locator('video').evaluate(v=>v.currentTime);
  assert.equal(receipt.actualSampleTime,receipt.loaded);
  await capture('sample-resumed');
  // Restore only our TEST fixture's initial playback value.
  receipt.reset = await page.evaluate(async()=>{
    const url=new URL(location.href), env=window.RVA_ENV;
    const client=window.supabase.createClient(env.supabaseUrl,env.supabaseKey);
    const {error}=await client.rpc('save_my_member_course_lesson_work',{
      p_enrollment_id:url.searchParams.get('enrollment'), p_lesson_id:url.searchParams.get('lesson'),
      p_playback_seconds:0
    });
    return !error;
  });
  assert.equal(receipt.reset,true);
  const final = lesson();
  await page.reload();
  assert.equal((await (await final).json()).playback_seconds,0);
  fs.writeFileSync(path.join(output,'sample.json'),JSON.stringify(receipt,null,2)+'\n');
  return receipt;
};
