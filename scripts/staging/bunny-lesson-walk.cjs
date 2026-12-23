'use strict';

// Use an authenticated, private Playwright page. No network interception,
// stored sessions, recording URLs or member identifiers in the evidence.
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const origin = 'https://deploy-preview-411--revitalizedacademy.netlify.app';
const commit = 'ba63c4ea664ece9a7d9f53b6ecc9fa8c3e696b83';
const project = 'bvooallokgfktssadsrv';
const digest = data => createHash('sha256').update(data).digest('hex');
const cases = [
  ['TGIM', 'TGIM 1 Consistency Is the Key to Winning'],
  ['Matcha Mornings', 'Matcha Mornings 001 How To Regulate Your Emotions'],
  ['Establish Her', 'Introduction To Establish Her - July 6th 2024'],
  ['Partners and spouses', 'What Do You Appreciate Most About Your Partner - Nov 5th 2025'],
  ['Additional classes', 'How To Poop Healthy - Nov 12th 2025'],
];

function expectedVideos(records) {
  const guid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
  if (!Array.isArray(records) || records.length !== cases.length ||
      new Set(records.map(r => r.guid)).size !== cases.length) throw Error('Expected five recordings');
  return cases.map(([course, title]) => {
    const row = records.find(r => r.course === course && r.title === title);
    if (!row || !guid.test(row.guid) || row.guid !== row.source_guid) throw Error('Inventory mismatch');
    return [course, title, 'https://iframe.mediadelivery.net/embed/838059/' + row.guid];
  });
}

function advancing(start, end) {
  return [start, end].every(s => !s.paused && !s.error && s.width > 0 && s.height > 0 &&
    s.ready >= 2 && Number.isFinite(s.time) && Number.isFinite(s.frames)) &&
    end.time - start.time >= 5 && end.frames > start.frames;
}

async function checkSession(page) {
  if (new URL(page.url()).origin !== origin || !await page.evaluate(async ref => {
    const env = window.RVA_ENV;
    if (env?.environment !== 'staging' || env.paymentMode !== 'synthetic' ||
        env.supabaseUrl !== 'https://' + ref + '.supabase.co' ||
        !env.allowedOrigins.includes(location.origin)) return false;
    const client = window.supabase.createClient(env.supabaseUrl, env.supabaseKey);
    const {data, error} = await client.auth.getUser();
    return !error && data?.user?.email?.endsWith('@example.invalid') &&
      (await client.rpc('member_paid_access_allowed')).data === true;
  }, project)) throw Error('Enrolled synthetic staging session required');
}

async function capture(page, course, title, expected, progress) {
  progress.stage = 'catalog';
  await page.goto(origin + '/member/courses/?view=mine', {waitUntil:'domcontentloaded'});
  await checkSession(page);
  await page.getByRole('button', {name:'Open course overview: ' + course, exact:true}).click();
  progress.stage = 'lesson';
  await page.getByRole('link', {name:title, exact:true}).click();
  await page.waitForURL(url => url.origin === origin && url.pathname === '/member/courses/lesson/');
  await page.getByRole('heading', {name:title, exact:true}).waitFor();
  await checkSession(page);
  progress.stage = 'embed';
  const iframe = page.locator('#lesson-player iframe');
  await iframe.waitFor();
  if ((await iframe.getAttribute('src')) !== expected) throw Error('Incorrect binding');
  const frame = await (await iframe.elementHandle()).contentFrame();
  const video = frame.locator('video').first();
  await video.waitFor({state:'attached'});
  progress.stage = 'play';
  const play = frame.getByRole('button', {name:/^play( video)?$/i}).first();
  if (await play.isVisible()) await play.click();
  else if (await video.evaluate(v => v.paused)) await video.click();
  await frame.waitForFunction(() => {
    const v = document.querySelector('video');
    return v && v.readyState >= 2 && v.videoWidth && !v.paused && v.currentTime > 0;
  });
  const sample = () => video.evaluate(v => ({
    width:v.videoWidth, height:v.videoHeight, ready:v.readyState, time:v.currentTime,
    frames:v.getVideoPlaybackQuality().totalVideoFrames - v.getVideoPlaybackQuality().droppedVideoFrames,
    paused:v.paused, error:v.error?.code || null,
  }));
  progress.stage = 'continuous playback';
  const start = await sample();
  await page.waitForTimeout(6200);
  const end = await sample();
  if (!advancing(start, end)) throw Error('No sustained playback');
  progress.stage = 'capture';
  const shot = await page.locator('main').screenshot({timeout:10000});
  const after = await sample();
  if (!advancing(start, after) || await page.locator('#lesson-title').textContent() !== title ||
      (await iframe.getAttribute('src')) !== expected) throw Error('Lesson changed');
  return {start, end:after, shot};
}

async function checkBuild(page) {
  const receipt = await page.request.get(origin + '/justyn-preview-build.json', {maxRedirects:0});
  const marker = await receipt.json();
  if (!receipt.ok() || marker.commit !== commit || marker.projectRef !== project) {
    throw Error('Preview build mismatch');
  }
}

async function walk(page) {
  if (new URL(page.url()).origin !== origin) throw Error('Use the staging preview');
  await checkBuild(page);
  const root = path.resolve(__dirname, '../../.staging-private');
  const videos = expectedVideos(JSON.parse(fs.readFileSync(path.join(root, 'recordings.json'), 'utf8')));
  const dir = fs.mkdtempSync(path.join(root, 'lesson-walk-'));
  const report = {origin, commit, project, capturedAt:new Date().toISOString(), cases:[]};
  page.setDefaultTimeout(25000);
  await checkSession(page);
  for (const [course, title, expected] of videos) {
    const item = {course, title, passed:false};
    report.cases.push(item);
    try {
      const {start, end, shot} = await capture(page, course, title, expected, item);
      const file = 'lesson-' + report.cases.length + '.png';
      fs.writeFileSync(path.join(dir, file), shot, {flag:'wx', mode:0o600});
      Object.assign(item, {stage:'playing', passed:true, start, end, file, sha256:digest(shot)});
    } catch {
      // Playwright errors can include signed URLs. Keep only the failed step.
    }
    fs.writeFileSync(path.join(dir, 'report.json'), JSON.stringify(report, null, 2) + '\n', {mode:0o600});
    if (report.cases.filter(c => c.passed).length === 3) return dir;
  }
  throw Error('Fewer than three verified videos. See ' + path.join(dir, 'report.json'));
}

// Interactive use on a trusted desktop. Sign in only through the member UI.
async function run() {
  const { chromium } = require('playwright');
  const browser = await chromium.launch({headless:false,
    executablePath:process.env.RVA_CHROMIUM_EXECUTABLE || undefined});
  try {
    const page = await browser.newPage({viewport:{width:1280, height:900}});
    await checkBuild(page);
    await page.goto(origin + '/member/', {waitUntil:'domcontentloaded'});
    const terminal = require('node:readline/promises').createInterface({input:process.stdin, output:process.stdout});
    try {
      await terminal.question('Sign in with the enrolled staging fixture in the browser. Press Enter here when ready. ');
    } finally {
      terminal.close();
    }
    await page.goto(origin + '/member/courses/?view=mine', {waitUntil:'domcontentloaded'});
    console.log('Verified three lessons. Private evidence in', await walk(page));
  } finally {
    await browser.close();
  }
}

if (require.main === module) run().catch(() => {
  console.error('Walk incomplete. Check preview, synthetic login and any private report in .staging-private.');
  process.exitCode = 1;
});
module.exports = {walk, advancing, expectedVideos};
