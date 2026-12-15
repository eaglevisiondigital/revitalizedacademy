// Reproduce the B4 comparisons without hosted sessions or writes. See docs/engineering/founder-b4.
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes, randomUUID, createHmac } = require('node:crypto');
const { readFileSync, mkdirSync, readdirSync } = require('node:fs');
const { execFileSync, spawn } = require('node:child_process');
const { setTimeout: wait } = require('node:timers/promises');
const { chromium } = require('playwright');
const { Client } = require('pg');
const { createServer } = require('node:net');
const { once } = require('node:events');
const { installBetaFixture } = require('./helpers/beta-core-fixture.cjs');

const output = process.env.RVA_B4_PROOF;
const baseline = '48d0a0d3059b3a5a099b7fbee091875a9bbc12aa';
const origin = 'https://rva-founder-b4.test';

async function preview(t) {
  const host = '127.0.0.1';
  const port = Number(process.env.RVA_TEST_PGPORT || 55439);
  const settings = { host, port, user:'postgres' };
  const admin = new Client({ ...settings, database:'postgres' });
  await admin.connect();
  const database = 'rva_owner_' + process.pid + '_' + Date.now();
  let rest, db, created = false;
  t.after(async () => {
    rest?.kill();
    await db?.end();
    if (created) await admin.query('drop database "' + database + '" with (force)');
    await admin.end();
  });
  // An optional local gate template saves a full restore during repeated captures.
  const template = process.env.RVA_B4_TEMPLATE;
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
  const uid = randomUUID();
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
  `);
  const secret = randomBytes(32).toString('hex');
  const encode = obj => Buffer.from(JSON.stringify(obj)).toString('base64url');
  const message = encode({alg:'HS256',typ:'JWT'})+'.'+encode({sub:uid,role:'authenticated',exp:Math.floor(Date.now()/1000)+900});
  const token = message+'.'+createHmac('sha256',secret).update(message).digest('base64url');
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
    const response = await fetch(api+'/wellness_challenges?limit=0',{headers:{Authorization:'Bearer '+token}}).catch(()=>null);
    if (response?.ok) return {db,uid,api,token};
    if (response && response.status !== 503) throw Error('PostgREST fixture failed: '+response.status+' '+await response.text());
    await wait(100);
  }
  throw Error('PostgREST unavailable');
}

test('staff owner saves and corrects daily progress, then edits and reloads the shared goal', async t => {
  const {db,uid,api,token} = await preview(t);
  const browser = await chromium.launch({executablePath:process.env.RVA_CHROMIUM_EXECUTABLE});
  t.after(()=>browser.close());
  if (output) mkdirSync(output,{recursive:true});
  const errors = [];
  const supabase = readFileSync('node_modules/@supabase/supabase-js/dist/umd/supabase.js','utf8');
  for (const width of [390,1440]) {
    const {rows:[challenge]} = await db.query(`insert into wellness_challenges
      (challenge_key,title,description,goal_type,unit,target_value,starts_on,ends_on,status,created_by)
      values ($1,'December walking challenge','Take a walk each day and log your steps.','custom','steps',10000,
              current_date-2,current_date+5,'published',$2) returning id`, ['walk-'+width,uid]);
    for (const before of [true,false]) {
      const page = await browser.newPage({viewport:{width,height:width===390?844:1000},locale:'en-US'});
      page.setDefaultTimeout(30000);
      page.on('pageerror',error=>errors.push(error.message));
      const file = name=>before ? execFileSync('git',['show',baseline+':'+name],{encoding:'utf8'}) : readFileSync(name,'utf8');
      const html = file('portal/index.html').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'');
      await page.route('**/*',async route=>{
        const req = route.request(), url = new URL(req.url());
        if (url.origin!==origin) return route.abort();
        if (url.pathname==='/portal/') return route.fulfill({contentType:'text/html',body:html});
        if (/^\/rest\/v1\/(wellness_challenges|rpc\/challenge_owner_progress)$/.test(url.pathname)) {
          const result = await route.fetch({url:api+url.pathname.slice('/rest/v1'.length)+url.search,
            headers:{...req.headers(),authorization:'Bearer '+token}});
          if (!result.ok()) errors.push(String(result.status())+' '+await result.text());
          return route.fulfill({response:result});
        }
        if (/^\/(?:portal|css|assets)\/[\w./-]+\.(?:css|png|svg|woff2|webp)$/.test(url.pathname)) {
          const asset = url.pathname.slice(1);
          if (asset==='portal/portal-programs.css') return route.fulfill({contentType:'text/css',body:file(asset)});
          return route.fulfill({path:asset}).catch(()=>route.abort());
        }
        return route.abort();
      });
      const screenshot = async state=>{
        assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'no document overflow');
        if (output) await page.screenshot({path:output+'/'+state+'-'+width+'.png',animations:'disabled'});
      };
      async function open() {
        await page.goto(origin+'/portal/#content-library');
        await page.addScriptTag({content:supabase});
        await page.addScriptTag({content:`window.fixture=(${installBetaFixture.toString()})(window)`});
        await page.evaluate(uid=>{
          document.getElementById('auth-view').classList.add('hidden');
          document.getElementById('portal-view').classList.remove('hidden');
          const {client} = window.fixture;
          const live = window.supabase.createClient(location.origin,'local-test-only',{
            auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}
          });
          const from = client.from.bind(client), rpc = client.rpc.bind(client);
          client.from = table=>table==='wellness_challenges'?live.from(table):from(table);
          client.rpc = (name,args)=>name==='challenge_owner_progress'?live.rpc(name,args):rpc(name,args);
          window.RA_PORTAL.currentUserId = ()=>uid;
        },uid);
        for (const name of ['portal-shell.js','portal-challenges.js','portal-programs.js']) {
          await page.addScriptTag({content:file('portal/'+name)});
        }
        await page.locator('[data-program-content="challenges"]').click();
        await page.locator('#program-content-list .program-content-row').waitFor();
        await page.locator('#program-content-list').evaluate(el=>el.scrollIntoView({block:'center'}));
      }
      await open();
      const list = page.locator('#program-content-list');
      const mine = list.getByRole('button',{name:'My progress'});
      const dialog = page.locator('.challenge-owner');
      const amount = dialog.locator('input');
      if (before) {
        assert.equal(await mine.count(),0);
        await screenshot('before');
      } else {
        await screenshot('after');
        await mine.click();
        await amount.fill('2500');
        await dialog.getByText('Add progress').click();
        await dialog.getByText('Progress saved.').waitFor();
        assert.match(await dialog.innerText(),/25%/);
        await amount.fill('4000');
        await dialog.getByText('Update progress').click();
        await dialog.getByText(/40%/).waitFor();
        await screenshot('saved');
        await page.keyboard.press('Escape');
        await list.getByRole('button',{name:'Edit',exact:true}).click();
        await page.getByText('Save Changes',{exact:true}).first().waitFor();
        await page.locator('#program-content-title-input').fill('Daily walks');
        await page.locator('#content-target-value').fill('8000');
        await page.locator('#program-content-form button[type=submit]').click();
        await list.getByText('Daily walks').waitFor();
        await open();
        await mine.click();
        await dialog.getByText(/50%/).waitFor();
        assert.equal(await amount.inputValue(),'4000');
        assert.equal(await dialog.locator('h2').innerText(),'Daily walks');
        await screenshot('reopened');
        await page.evaluate(()=>document.dispatchEvent(new CustomEvent('ra:staff-access-reset')));
        assert.equal(await dialog.count(),0);
      }
      await page.close();
    }
    assert.equal((await db.query('select * from private.challenge_owner_entries where challenge_id=$1',[challenge.id])).rowCount,1);
    await db.query('delete from wellness_challenges where id=$1',[challenge.id]);
  }
  assert.deepEqual(errors,[]);
});
