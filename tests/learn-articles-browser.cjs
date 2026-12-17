// Reproduce the F4 comparisons without hosted sessions or writes. See docs/engineering/founder-f4.
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes, randomUUID, createHmac } = require('node:crypto');
const { readFileSync, mkdirSync, readdirSync } = require('node:fs');
const { join } = require('node:path');
const { execFileSync, spawn } = require('node:child_process');
const { setTimeout: wait } = require('node:timers/promises');
const { chromium } = require('playwright');
const { Client } = require('pg');
const { createServer } = require('node:net');
const { once } = require('node:events');
const { installBetaFixture } = require('./helpers/beta-core-fixture.cjs');

const output = process.env.RVA_F4_PROOF;
const baseline = '48d0a0d3059b3a5a099b7fbee091875a9bbc12aa';
const origin = 'https://rva-founder-f4.test';
const site = process.env.RVA_F4_SITE || '.';

async function preview(t) {
  const host = '127.0.0.1';
  const port = Number(process.env.RVA_TEST_PGPORT || 55439);
  const settings = { host, port, user:'postgres' };
  const admin = new Client({ ...settings, database:'postgres' });
  await admin.connect();
  const database = 'rva_articles_' + process.pid + '_' + Date.now();
  let rest, db, created = false;
  t.after(async () => {
    rest?.kill();
    await db?.end();
    if (created) await admin.query('drop database "' + database + '" with (force)');
    await admin.end();
  });
  // An optional local gate template saves a full restore during repeated captures.
  const template = process.env.RVA_F4_TEMPLATE;
  if (template && !/^rva_gate_\d+_\d+$/.test(template)) throw Error('Invalid local template');
  await admin.query('create database "' + database + '"' + (template ? ' template "' + template + '"' : ''));
  created = true;
  if (!template) {
    const files = ['-X','-v','ON_ERROR_STOP=1','-f','tests/backend/platform.sql','-f','supabase/baselines/2026-09-26/schema.sql'];
    for (const file of readdirSync('supabase/migrations').filter(name=>name.endsWith('.sql')).sort()) {
      if (file.endsWith('_production_client_lifecycle_v1.sql')) files.push('-c',
        "insert into program_catalog(program_code,name,program_type,default_commitment_months) values ('holistic-foundations','Synthetic','membership',6) on conflict do nothing");
      files.push('-f','supabase/migrations/'+file);
    }
    execFileSync('psql', ['-h',host,'-p',String(port),'-U','postgres','-d',database,...files], {stdio:['ignore','ignore','inherit']});
  }
  db = new Client({ ...settings, database });
  await db.connect();
  const uid = randomUUID(), member = randomUUID();
  await db.query(`
    -- The baseline platform.sql maps auth.uid() to individual test settings.
    create function public.fixture_claims() returns void language plpgsql as $$
    begin
      perform set_config('request.jwt.claim.sub',auth.jwt()->>'sub',true);
      perform set_config('request.jwt.claim.role',auth.jwt()->>'role',true);
    end $$;
    insert into staff_permission_catalog(permission_key,label,category)
      values ('learning.manage','Manage content','Content') on conflict do nothing;
    insert into staff_role_permission_defaults(role,permission_key,allowed)
      values ('owner','learning.manage',true) on conflict do nothing;
    insert into auth.users(id,email,email_confirmed_at) values ('${uid}','walk@example.invalid',now());
    insert into staff_access(user_id,role) values ('${uid}','owner');
    insert into auth.users(id,email,email_confirmed_at) values ('${member}','reader@example.invalid',now());
    -- Isolate article authorization from payment setup in this disposable database.
    create or replace function public.member_paid_access_allowed()
      returns boolean language sql stable security invoker set search_path='' as $$
        select auth.uid()='${member}'::uuid
      $$;
    insert into learning_articles(title,description,body,status,published_at,created_by,updated_by) values
      ('Make room for a small habit','Start with a cue you already notice every morning.',
       'Choose a familiar moment in your morning routine.', 'published',now()-interval '3 days','${uid}','${uid}'),
      ('How to read a food label','Compare serving sizes before comparing ingredients.',
       'Start with serving sizes and portions.', 'published',now()-interval '7 days','${uid}','${uid}');
  `);
  const secret = randomBytes(32).toString('hex');
  const encode = obj => Buffer.from(JSON.stringify(obj)).toString('base64url');
  function sign(uid) {
    const message = encode({alg:'HS256',typ:'JWT'})+'.'+encode({sub:uid,role:'authenticated',exp:Math.floor(Date.now()/1000)+900});
    return message+'.'+createHmac('sha256',secret).update(message).digest('base64url');
  }
  const token = sign(uid);
  const slot = createServer();
  slot.listen(0,host); await once(slot,'listening');
  const httpPort = slot.address().port;
  slot.close();
  const api = 'http://'+host+':'+httpPort;
  rest = spawn(process.env.RVA_POSTGREST || 'postgrest', [], {stdio:['ignore','ignore','inherit'], env:{
    PATH:process.env.PATH, LD_LIBRARY_PATH:process.env.LD_LIBRARY_PATH, PGRST_DB_URI:'postgresql://postgres@'+host+':'+port+'/'+database,
    PGRST_DB_SCHEMAS:'public', PGRST_DB_PRE_REQUEST:'public.fixture_claims', PGRST_JWT_SECRET:secret,
    PGRST_SERVER_HOST:host, PGRST_SERVER_PORT:String(httpPort), PGRST_LOG_LEVEL:'warn'
  }});
  await once(rest,'spawn');
  for (let i=0;i<200;i++) {
    const response = await fetch(api+'/learning_articles?select=id&limit=0',{headers:{Authorization:'Bearer '+token}}).catch(()=>null);
    if (response?.ok) return {db,uid,member,api,token,reader:sign(member)};
    if (response && response.status !== 503) throw Error('PostgREST fixture failed: '+response.status+' '+await response.text());
    await wait(100);
  }
  throw Error('PostgREST unavailable');
}

test('Article drafts, publication, Learn feed, permalink, edits and archive', async t => {
  const {db,uid,member,api,token,reader} = await preview(t);
  const browser = await chromium.launch({executablePath:process.env.RVA_CHROMIUM_EXECUTABLE});
  t.after(()=>browser.close());
  if(output) mkdirSync(output,{recursive:true});
  const errors=[];
  const title='A weekly reset in ten minutes';
  const summary='Use three questions to look back on your week and choose one thing to practice next.';
  const body='What worked well this week?\nWrite down one moment you want to repeat. Notice where you were and what made it easier.\n\nWhat got in the way?\nName one obstacle you could make smaller.\n\nWhat will you try next?\nPick a time and a place for that first step. Add it to your calendar.';
  async function shot(page,label,selector) {
    if(!output)return;
    for(const width of [390,1440]) {
      await page.setViewportSize({width,height:width===390?844:960});
      await page.evaluate(()=>document.fonts.ready);
      if(selector)await page.locator(selector).evaluate(el=>el.scrollIntoView({block:'center'}));
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),label+' overflow '+width);
      await page.screenshot({path:output+'/'+label+'-'+width+'.png',animations:'disabled'});
    }
  }
  for (const before of [true,false]) {
    if(before&&!output)continue;
    const file=name=>before?execFileSync('git',['show',baseline+':'+name],{encoding:'utf8'}):readFileSync(join(site,name),'utf8');
    // Preserve the page's own entry points, including the versions and order it ships.
    const scripts=new Set(['/portal/portal-shell.js','/portal/portal-programs.js','/member/navigation/member-dock.js','/member/courses/catalog.js']);
    const html=route=>file(route+'/index.html').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,tag=>{
      const src=tag.match(/\bsrc=["']([^"']+)["']/)?.[1];
      return src && scripts.has(new URL(src,origin+'/'+route+'/').pathname) ? tag : '';
    });
    const pages={staff:html('portal'),member:html('member/courses')};
    async function open(staff, path=staff?'/portal/#content-library':'/member/courses/') {
      const page=await browser.newPage({viewport:{width:1440,height:960},locale:'en-US'});
      page.setDefaultTimeout(90000);
      page.on('pageerror',err=>errors.push(err.message));
      await page.route('**/*',async route=>{
        const req=route.request(), url=new URL(req.url());
        if(url.origin!==origin)return route.abort();
        if(url.pathname==='/portal/' || url.pathname==='/member/courses/') {
          return route.fulfill({contentType:'text/html',body:pages[staff?'staff':'member']});
        }
        if(scripts.has(url.pathname))return route.fulfill({contentType:'application/javascript',body:file(url.pathname.slice(1))});
        if(/^\/rest\/v1\/(learning_articles|rpc\/member_paid_access_allowed)$/.test(url.pathname)){
          const response=await route.fetch({url:api+url.pathname.slice(8)+url.search,
            headers:{...req.headers(),authorization:'Bearer '+(staff?token:reader)}});
          if(!response.ok()){
            const message=response.status()+' '+await response.text();
            console.error(message); errors.push(message);
          }
          return route.fulfill({response});
        }
        if(url.pathname==='/member/courses/catalog.css')return route.fulfill({contentType:'text/css',body:file('member/courses/catalog.css')});
        if(/^\/(?:member|portal|css|assets)\/[\w./-]+\.(?:css|png|svg|woff2|webp)$/.test(url.pathname)) {
          return route.fulfill({path:join(site,url.pathname.slice(1))}).catch(()=>route.abort());
        }
        return route.abort();
      });
      await page.addInitScript({path:'node_modules/@supabase/supabase-js/dist/umd/supabase.js'});
      await page.addInitScript({content:'window.setupFixture='+installBetaFixture.toString()});
      await page.addInitScript(({uid,member,staff})=>{
        document.addEventListener('readystatechange',()=>{
          if(document.readyState!=='interactive')return;
          const live=window.supabase.createClient(location.origin,'local-only',{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
          const {client}=window.setupFixture(window);
          const from=client.from;
          client.from=name=>name==='learning_articles'?live.from(name):from(name);
          if(staff){
            document.getElementById('auth-view').classList.add('hidden');
            document.getElementById('portal-view').classList.remove('hidden');
            window.RA_PORTAL.currentUserId=()=>uid;
            // The release reconciler retains the authenticated task guards.
            const session={userId:uid};
            window.RA_PORTAL.captureStaffSession=()=>session;
            window.RA_PORTAL.isStaffSessionCurrent=value=>value===session;
            window.RA_PORTAL.createAuthenticatedTaskGuard=()=>{
              let epoch=0;
              return {begin:()=>++epoch,current:task=>task===epoch,cancel:()=>epoch++};
            };
          } else {
            window.RVA_ENV={};
            window.supabase={createClient:()=>client};
            client.auth.getUser=async()=>({data:{user:{id:member}}});
            const courses=[{course_id:'1',enrollment_id:'1',title:'Building healthy routines',description:'A practical introduction to everyday habits.',progress_percent:30}];
            client.rpc=name=>name==='member_paid_access_allowed'?live.rpc(name)
              :Promise.resolve({data:name==='get_my_course_catalog'?{enrolled:courses,available:[]}
                :name==='get_my_migration_courses'?courses:[]});
          }
        });
      },{uid,member,staff});
      await page.goto(origin+path);
      return page;
    }
    const staff=await open(true);
    const mode=before?'before':'after';
    await staff.locator('[data-program-content="courses"]').waitFor();
    const panel=staff.locator('#program-content-panel');
    const editor=staff.locator('#program-content-form');
    const row=staff.locator('#program-content-list article').filter({hasText:title});
    if(!before){
      await panel.getByRole('button',{name:'Articles'}).click();
      await panel.getByText('New Content',{exact:true}).click();
      assert.equal(await editor.locator('select').first().inputValue(),'articles');
      await editor.locator('#program-content-title-input').fill(title);
      await editor.locator('#program-content-description').fill(summary);
      await editor.locator('#content-body').fill(body);
      await shot(staff,'editor');
      await editor.getByText('Save Draft').click();
      await row.locator('.draft').waitFor();
      assert.equal((await db.query('select count(*) from learning_articles where status=\'draft\'')).rows[0].count,'1');
      const link=panel.getByRole('link',{name:/Open Learn articles/});
      const path=await link.getAttribute('href');
      assert.equal(path,'/member/courses/?view=articles');
      const feed=await open(false,path);
      const cards=feed.locator('.rva-article-card a');
      await cards.first().waitFor();
      assert.equal(await cards.count(),2);
      assert.ok(!(await cards.allTextContents()).includes(title));
      await row.getByText('Publish',{exact:true}).click();
      await row.locator('.published').waitFor();
      await feed.bringToFront();
      await feed.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
      await cards.filter({hasText:title}).waitFor();
      assert.equal(await cards.first().textContent(),title);
      await feed.close();
    }
    await shot(staff,'staff-'+mode,'#program-content-panel .program-content-tabs');
    console.log('Library',mode);
    const learn=await open(false);
    await learn.locator('.rva-course-featured').waitFor();
    if(before) {
      assert.equal(await learn.getByRole('button',{name:'Articles'}).count(),0);
      await shot(learn,'learn-before');
    } else {
      await learn.getByRole('button',{name:'Articles'}).click();
      const first=learn.locator('.rva-article-card a').first();
      await first.waitFor();
      assert.equal(await first.textContent(),title);
      assert.equal(await learn.locator('.rva-article-card').count(),3);
      await shot(learn,'learn-after');
      await first.click();
      const text=learn.locator('.rva-article-text');
      assert.equal(await text.textContent(),body);
      await shot(learn,'reader');
      await row.getByText('Edit',{exact:true}).click();
      await editor.getByText('Save Changes',{exact:true}).waitFor();
      const revised=body+'\n\n<em>Keep this note.</em>';
      await editor.locator('#content-body').fill(revised);
      await editor.getByText('Save Changes',{exact:true}).click();
      await editor.waitFor({state:'hidden'});
      await learn.reload();
      assert.equal(await text.textContent(),revised);
      assert.equal(await text.locator('em').count(),0);
      await row.getByText('Archive',{exact:true}).click();
      await row.locator('.archived').waitFor();
      await learn.reload();
      await learn.getByText('This article is unavailable.').waitFor();
      console.log('Article read, reload, edited text and archive verified');
    }
    await learn.close();
    await staff.close();
  }
  assert.deepEqual(errors,[]);
});
