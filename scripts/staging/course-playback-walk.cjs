'use strict';
// Use on the isolated Deploy Preview after TEST sign-in. No network handlers,
// local samples, service credentials or unsigned fallback. The output excludes
// identifiers, URLs containing tokens, request bodies and browser error text.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');
const api = 'https://ferlxtisjxdvkjkgkqiy.supabase.co';
const signer = '/.netlify/functions/course-playback';
const media = 'https://iframe.mediadelivery.net';
const courses = [
  ['Holistic Clarity', 'Gratitude Is A Superpower'],
  ['Holistic Clarity', 'Rehydration Targets'],
  ['Holistic Clarity', 'Drainage Targets'],
  ['Holistic Clarity', 'The Living Diet Simplified'],
  ['Holistic Clarity', 'The 4-Meal Eating Window'],
  ['Holistic Clarity', 'De-Stressed Brain Targets'],
  ['Holistic Clarity', 'Hormone Calming Targets'],
  ['Holistic Clarity', 'Movement Rehabilitation Targets'],
  ['Holistic Clarity', 'Daily Regimen Targets'],
  ['TGIM', 'TGIM 1 Consistency Is the Key to Winning'],
  ['Matcha Mornings', 'Matcha Mornings 001 How To Regulate Your Emotions'],
  ['Establish Her', 'Introduction To Establish Her - July 6th 2024'],
  ['Partners and spouses', 'What Do You Appreciate Most About Your Partner - Nov 5th 2025'],
  ['Additional classes', 'How To Poop Healthy - Nov 12th 2025'],
];

async function walk({page,output,cases=courses,loopbackDenial=false}) {
  const site = new URL(page.url()).origin;
  if (loopbackDenial) assert.match(site,/^http:\/\/127\.0\.0\.1:\d+$/);
  else assert.match(site,/^https:\/\/(deploy-preview-[1-9]\d*|[a-f0-9]{24})--revitalizedacademy\.netlify\.app$/);
  assert(await page.evaluate(async ({api,mode}) => {
    if (window.RVA_ENV?.supabaseUrl!==api || window.RVA_ENV.environment!==mode ||
        window.RVA_ENV.paymentMode!=='synthetic' || !window.RVA_ENV.allowedOrigins.includes(location.origin)) return false;
    const client = window.supabase.createClient(api,window.RVA_ENV.supabaseKey);
    const {data,error}=await client.auth.getUser();
    return !error && data?.user?.email?.endsWith('@example.invalid');
  },{api,mode:loopbackDenial?'local':'staging'}),'Signed-in synthetic TEST member required');
  const report = {
    mode:loopbackDenial?'Loopback, simulated Netlify context, real TEST RPC, absent signing key':'Hosted Netlify preview',
    date:new Date().toISOString(), site, backend:api, account:'Enrolled synthetic TEST member',
    viewport:page.viewportSize(), cases:[],
  };
  fs.mkdirSync(output,{recursive:true});
  page.setDefaultTimeout(15000);
  const rpc = name => r=>r.url()===api+'/rest/v1/rpc/'+name && r.request().method()==='POST';
  const play = async (video,frame) => {
    const playButton = frame.getByRole('button',{name:/^play( video)?$/i}).first();
    if (await playButton.isVisible()) await playButton.click();
    else await video.click();
    await frame.waitForFunction(()=>[...document.querySelectorAll('video')].some(v=>
      !v.paused && v.videoWidth && v.readyState>=2 && v.currentTime>0));
  };
  for (const [course,lesson] of cases) {
    const check = {course,lesson,stage:'catalog',playbackProven:false};
    const observe = r=>{
      const url=new URL(r.url());
      if (url.origin===media && url.pathname.startsWith('/embed/838059/')) check.embedHTTP=r.status();
      if (rpc('save_my_member_course_lesson_work')(r) && r.status()===204) {
        check.saved=r.request().postDataJSON()?.p_playback_seconds;
      }
    };
    report.cases.push(check);
    page.on('response',observe);
    try {
      await page.goto(site+'/member/courses/?view=mine',{waitUntil:'domcontentloaded'});
      await page.getByRole('button',{name:'Open course overview: '+course,exact:true}).click();
      check.stage='lesson';
      const [lessonRead,signature] = await Promise.all([
        page.waitForResponse(rpc('get_my_member_course_lesson')),
        page.waitForResponse(r=>r.url()===site+signer && r.request().method()==='POST'),
        page.getByRole('link',{name:lesson,exact:true}).click(),
      ]);
      check.lessonHTTP=lessonRead.status();
      check.signerHTTP=signature.status();
      check.stage='signature';
      if (loopbackDenial) {
        assert(lessonRead.ok() && signature.status()===503);
        await page.locator('.rva-course-teaching h3').waitFor();
        await page.getByText('The recording is temporarily unavailable. Reload the lesson to try again.', {exact:true}).waitFor();
        assert.equal(await page.locator('.rva-course-media iframe,.rva-course-media a').count(),0);
        check.stage='missing key, no iframe or unsigned link';
        check.denialVerified=true;
        continue;
      }
      assert(lessonRead.ok() && signature.ok());
      const data=await lessonRead.json();
      const signed=new URL((await signature.json()).url);
      assert(signed.origin===media && signed.pathname==='/embed/838059/'+data.media_url &&
        /^[a-f0-9]{64}$/.test(signed.searchParams.get('token')) && Number(signed.searchParams.get('expires'))>Date.now()/1000);
      assert(/no-store/.test(signature.headers()['cache-control']));
      check.signedForThisLesson=true;
      check.stage='embed';
      const iframe=page.locator('.rva-course-media iframe');
      await iframe.waitFor();
      const frame=await (await iframe.elementHandle()).contentFrame();
      const video=frame.locator('video').first();
      await video.waitFor({state:'attached'});
      check.stage='play';
      await play(video,frame);
      await video.evaluate(v=>{
        window.stalls=0;
        v.addEventListener('waiting',()=>window.stalls++);
      });
      const reading=()=>video.evaluate(v=>({
        time:v.currentTime, width:v.videoWidth, height:v.videoHeight, frames:v.getVideoPlaybackQuality().totalVideoFrames,
        error:v.error?.code||null, stalled:window.stalls,
      }));
      check.start=await reading();
      const teaching=page.locator('.rva-course-teaching');
      const bounds=await iframe.boundingBox();
      await teaching.focus();
      await page.keyboard.press('End');
      await page.waitForTimeout(6500);
      check.scrolled=await teaching.evaluate(el=>el.scrollTop);
      check.fixed=JSON.stringify(bounds)===JSON.stringify(await iframe.boundingBox());
      check.end=await reading();
      check.stage='continuous playback';
      assert(!check.end.error && check.end.stalled===0 && check.end.frames>check.start.frames &&
        check.end.time-check.start.time>=5 && check.fixed);
      const name='lesson-'+String(report.cases.length).padStart(2,'0')+'.png';
      const bytes=await page.screenshot({path:path.join(output,name),mask:[page.locator('textarea')]});
      check.shot={name,sha256:createHash('sha256').update(bytes).digest('hex')};
      check.stage='pause';
      await video.evaluate(v=>v.pause());
      await page.waitForTimeout(1500);
      assert(check.saved>0);
      check.stage='resume';
      const [reload]=await Promise.all([
        page.waitForResponse(rpc('get_my_member_course_lesson')),page.reload({waitUntil:'domcontentloaded'}),
      ]);
      check.reloaded=(await reload.json()).playback_seconds;
      assert(check.saved===check.reloaded);
      await iframe.waitFor();
      const resumed=await (await iframe.elementHandle()).contentFrame();
      await resumed.waitForFunction(secs=>[...document.querySelectorAll('video')].some(v=>
        v.readyState>=2 && Math.abs(v.currentTime-secs)<2),check.reloaded);
      check.stage='resumed';
      check.playbackProven=true;
    } catch {
      // Preserve the failed stage, never a provider URL or auth payload.
    } finally {
      page.off('response',observe);
      fs.writeFileSync(path.join(output,loopbackDenial?'missing-key.json':'playback.json'),JSON.stringify(report,null,2)+'\n');
    }
  }
  return report;
}
module.exports={walk,courses};
