'use strict';
// Optional browser integration against the backend gate's disposable database.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {execFileSync}=require('node:child_process');
const {readFileSync}=require('node:fs');
const {Client}=require('pg');
const {chromium}=require(process.env.RVA_PLAYWRIGHT_PATH || 'playwright');
if (!/^rva_gate_\d+_\d+$/.test(process.env.RVA_TEST_DATABASE || '') ||
    process.env.PGHOST !== '127.0.0.1' || process.env.PGDATABASE !== process.env.RVA_TEST_DATABASE) {
  throw Error('Disposable loopback database required');
}

const staff=[
  {user_id:randomUUID(),display_name:'Alex Testgarden',role:'owner'},
  {user_id:randomUUID(),display_name:'Morgan Testgarden',role:'coach'}
];
const [actor,recipient]=staff.map(row=>row.user_id);
const contact=randomUUID();
const read=file=>readFileSync(file,'utf8');
const proof=process.env.RVA_WORK_DESK_PROOF;

async function prepare(db){
  await db.query(`
    begin;
    insert into public.staff_permission_catalog(permission_key,label,category)
      values('crm.view','Read','coaching'), ('crm.manage','Manage','coaching') on conflict do nothing;
    insert into public.staff_role_permission_defaults(role,permission_key,allowed)
      select role,key,true from unnest(array['owner','coach']) role
      cross join unnest(array['crm.view','crm.manage']) key on conflict do nothing;
  `);
  for(const user of staff){
    await db.query("insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())",[user.user_id,user.user_id+'@example.invalid']);
    await db.query(`insert into public.staff_access(user_id,role,display_name,contact_scope,onboarding_status)
      values($1,$2,$3,'all','complete')`,[user.user_id,user.role,user.display_name]);
  }
  await db.query("update public.staff_access set onboarding_status='complete' where user_id=$1",[recipient]);
  await db.query(`insert into public.contacts(id,first_name,last_name,assigned_to)
    values($1,'Rowan','Testgarden',$2)`,[contact,actor]);
  await db.query('set local role authenticated');
  await db.query("select set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claim.role','authenticated',true)",[actor]);
  await db.query("select public.create_work_desk_task('Review event reminders','general',null,'normal',null)");
}

// The test replaces the transport and identity provider only. Every operation
// executes as the synthetic authenticated staff user.
async function workQuery(db,operation,args){
  const rows=async (sql,values)=>(await db.query(sql,values)).rows;
  switch(operation){
    case 'admin_work_desk':
      return rows('select * from public.admin_work_desk where status=$1 order by due_at',[args.status]);
    case 'admin_work_desk_assignments':
      return rows('select * from public.admin_work_desk_assignments');
    case 'follow_up_tasks':
      return (await rows('select instructions from public.follow_up_tasks where id=$1',[args.id]))[0] ?? null;
    case 'save_work_desk_task':
      return (await rows('select public.save_work_desk_task($1,$2,$3,$4,$5,$6) ok',[
        args.p_task,args.p_expected_assignee,args.p_expected_due_at,args.p_assignee,args.p_due_at,args.p_complete
      ]))[0].ok;
    case 'work_desk_assignees':
      return rows('select * from public.work_desk_assignees($1)',[args.p_task]);
    case 'create_weekly_work_desk_task':
      assert.equal(args.p_type,'staff');
      assert.equal(args.p_recipient,actor);
      return (await rows('select public.create_weekly_work_desk_task($1,$2,$3,$4,$5,$6,$7) id',
        [args.p_title,args.p_type,args.p_recipient,args.p_priority,args.p_due_at,args.p_weekday,args.p_timezone]))[0].id;
    case 'assign_work_desk_task':
      return (await rows('select public.assign_work_desk_task($1,$2,$3) ok',
        [args.p_task,args.p_assignee,args.p_expected_assignee]))[0].ok;
    case 'finish_work_desk_task':
      return (await rows('select public.finish_work_desk_task($1) ok',[args.p_task]))[0].ok;
    default: throw Error('Unexpected request '+operation);
  }
}

async function open(page,before){
  const source=file=>before?execFileSync('git',['show','48d0a0d:'+file],{encoding:'utf8'}):read(file);
  const content=source('portal/index.html');
  const start=content.indexOf('<section class="panel work-desk-panel"');
  const panel=content.slice(start,content.indexOf('</section>',start)+10);
  const styles=['portal/portal.css','portal/portal-work-desk.css','portal/portal-shell.css',
    'portal/portal-polish.css','css/review-standard.css'].map(file=>'<style>'+read(file)+'</style>').join('');
  await page.goto('about:blank');
  await page.setContent('<!doctype html><html lang="en"><meta charset="utf-8">'+styles+'<body>'+panel+'</body></html>');
  await page.evaluate(staff=>{
    const actor=staff[0].user_id;
    const ask=async (name,args)=>({data:await window.workQuery(name,args)});
    window.RA_PORTAL={
      authClient:{
        rpc:ask,
        from(table){
          const args={};
          return {
            select(){return this;},eq(k,v){args[k]=v;return this;},order(){return this;},
            range(){return ask(table,args);},maybeSingle(){return ask(table,args);}
          };
        }
      },
      currentUserId:()=>actor,hasPermission:()=>true,staffDirectory:()=>staff,
      captureStaffSession:()=>({userId:actor}),isStaffSessionCurrent:s=>s.userId===actor,
      createAuthenticatedTaskGuard(){let r=0;return {begin:()=>++r,current:i=>i===r,cancel:()=>r++};},
      titleCase:s=>s.charAt(0).toUpperCase()+s.slice(1),
      formatDate:v=>new Date(v).toLocaleString('en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}),
      showStatus:(node,msg)=>node.textContent=msg,loadDashboard:async()=>{}
    };
  },staff);
  await page.addScriptTag({content:source('portal/portal-work-desk.js')});
  await page.locator('#work-tab-team').click();
  await page.locator('.work-item').filter({hasText:'Review event reminders'}).locator('.take').waitFor();
}

async function checkTaskDetails(page,db,shot){
  const title='Call about intake';
  const instructions='Confirm the preferred call time.';
  const {rows:[{id}]}=await db.query(`insert into public.follow_up_tasks(contact_id,title,assigned_to,due_at,instructions)
    values($1,$2,$3,'2035-03-13 14:00Z',$4) returning id`,[contact,title,actor,instructions]);
  const saved=async()=>(await db.query(`select assigned_to,due_at,status,completed_by
    from public.follow_up_tasks where id=$1`,[id])).rows[0];
  const card=page.locator('.work-item').filter({hasText:title});
  const field=name=>page.locator('#work-detail-'+name);
  const dialog=field('dialog');
  await open(page,false);
  await card.locator('.work-person').click();
  await field('notes').filter({hasText:instructions}).waitFor();
  assert.equal(await field('title').innerText(),title);
  assert.match(await field('contact').innerText(),/Rowan Testgarden/);
  assert.match(await field('state').innerText(),/open/i);
  assert.match(await field('assignee').locator('option:checked').innerText(),/Alex Testgarden/);
  assert.equal(await field('due').inputValue(),'2035-03-13T09:00');
  assert.ok(await dialog.evaluate(node=>node.scrollWidth<=node.clientWidth+1),'Task detail overflow');
  await shot('detail');
  await field('assignee').selectOption(recipient);
  await field('due').fill('2035-03-14T15:30');
  await field('save').click();
  await dialog.waitFor({state:'hidden'});
  await card.filter({hasText:'Assigned to Morgan Testgarden'}).waitFor();
  const edited={assigned_to:recipient,due_at:new Date('2035-03-14T20:30:00Z'),status:'open',completed_by:null};
  assert.deepEqual(await saved(),edited);

  // Rebuild the page after each write to exclude stale or optimistic UI state.
  await open(page,false);
  await card.filter({hasText:'Assigned to Morgan Testgarden'}).waitFor();
  await card.locator('.work-task button.work-open').press('Enter');
  await field('notes').filter({hasText:instructions}).waitFor();
  assert.match(await field('assignee').locator('option:checked').innerText(),/Morgan Testgarden/);
  assert.equal(await field('due').inputValue(),'2035-03-14T15:30');
  await shot('detail-saved');
  await field('complete').click();
  await dialog.waitFor({state:'hidden'});
  await card.waitFor({state:'detached'});
  assert.deepEqual(await saved(),{...edited,status:'completed',completed_by:actor});
  await open(page,false);
  assert.equal(await card.count(),0);
  await page.locator('#work-tab-history').click();
  await card.filter({hasText:'Completed by Alex Testgarden'}).waitFor();
  await card.filter({hasText:'Assigned to Morgan Testgarden'}).waitFor();
  await shot('detail-history');
}

test('Team Work saves and completes weekly reminders and linked follow-ups across reloads',async()=>{
  const db=new Client();
  const browser=await chromium.launch({executablePath:process.env.RVA_CHROMIUM_EXECUTABLE});
  const errors=[];
  try{
    await db.connect();
    await prepare(db);
    const page=await browser.newPage({timezoneId:'America/Chicago'});
    page.setDefaultTimeout(45000);
    await page.route('**/*',route=>route.abort());
    page.on('pageerror',err=>errors.push(err.message));
    await page.exposeFunction('workQuery',(op,args)=>workQuery(db,op,args).catch(err=>{errors.push(err.message);throw err;}));
    const el=id=>page.locator('#'+id);
    const weekly=page.locator('.work-item').filter({hasText:'Weekly client check-in'});
    for(const width of [390,1440]){
      await db.query('savepoint scenario');
      await page.setViewportSize({width,height:width===390?844:960});
      const shot=async name=>{
        assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Horizontal overflow at '+width);
        if(proof)await page.screenshot({path:proof+'/'+width+'-'+name+'.png',fullPage:await page.locator('dialog[open]').count()===0});
      };
      if(proof){
        await open(page,true);
        await el('work-create').click();
        await shot('before');
      }
      await open(page,false);
      await shot('shortcut');
      await el('work-check-in').click();
      assert.equal(await el('work-new-target').inputValue(),actor);
      await el('work-new-weekday').selectOption('2');
      await el('work-new-due').fill('2035-03-12T09:00');
      await el('work-repeat-hint').filter({hasText:'First due Tuesday'}).waitFor();
      await shot('after');
      await el('work-save').click();
      await weekly.filter({hasText:'Mar 13'}).waitFor();
      await weekly.locator('.assign').click();
      await el('work-assignee').selectOption(recipient);
      await shot('assign');
      await el('work-assign-save').click();
      await weekly.filter({hasText:'Assigned to Morgan Testgarden'}).waitFor();
      await weekly.locator('button.primary').click();
      await weekly.filter({hasText:'Mar 20'}).waitFor();
      await open(page,false);
      await weekly.filter({hasText:'Mar 20'}).waitFor();
      assert.equal(await weekly.count(),1);
      assert.match(await weekly.innerText(),/Assigned to Morgan Testgarden/);
      await shot('next');
      await el('work-tab-history').click();
      await page.locator('.work-assignment').filter({hasText:'Assigned to Morgan Testgarden'}).waitFor();
      const {rows}=await db.query(`select assigned_to, due_at, recurrence_weekday from public.admin_work_desk
        where title='Weekly client check-in' and status='open'`);
      assert.equal(rows.length,1);
      assert.equal(rows[0].assigned_to,recipient);
      assert.equal(rows[0].due_at.toISOString(),'2035-03-20T14:00:00.000Z');
      assert.equal(rows[0].recurrence_weekday,2);
      await checkTaskDetails(page,db,shot);
      assert.deepEqual(errors,[]);
      await db.query('rollback to savepoint scenario');
      console.log('Passed at',width,'px');
    }
  }finally{
    await browser.close();
    await db.query('rollback');
    await db.end();
  }
});
