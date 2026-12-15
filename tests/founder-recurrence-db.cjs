'use strict';
// Use the same isolated HHL contracts and roles as health-hope-review-db.
const {db,id,first,role,staff,setup} = require('./health-hope-review-db.cjs');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');

async function install() {
  const read = file => readFileSync(join(__dirname,'../supabase',file),'utf8');
  await db.exec(setup);
  await db.exec(read('migrations/20261215015537_restore_hhl_registrants_and_roadmap_results.sql'));
  for (const file of [
    '20261214173518_hhl_guest_sessions.sql',
    '20261215170240_hhl_member_class_registration.sql',
    '20261215170727_hhl_class_recurrence.sql',
  ]) await db.exec(read('environment-migrations/hhl-preview/'+file));
  await db.exec("set time zone 'UTC';set role authenticated");
  await role(1);
}
const register = row=>first('public.register_my_group_class($1,$2)',[row.id,row.starts_at]);
const zoom = row=>first('public.my_class_zoom($1,$2)',[row.id,row.starts_at]);
const events = ()=>first('public.my_member_events()');
const link = 'https://us02web.zoom.us/j/12345678901?pwd=fixture';
const plan = {title:'Team check-in',repeat:'custom',weekdays:[1,3,6],minutes:40,status:'published',
  eastern_start:'2026-01-05T09:00',zoom_url:link};
async function run() {
  await install();
  const save = fields=>staff('class-save',{...plan,...fields});
  const {id:classId} = await save({});
  for (const [week,title] of ['Movement','Balance','Strength','Stretch'].entries()) {
    await save({title,repeat:'monthly_weekday',eastern_start:'2026-01-'+String(6+week*7).padStart(2,'0')+'T16:00',zoom_url:''});
  }
  await save({title:'Monthly Q&A',repeat:'monthly'});
  await assert.rejects(save({weekdays:[2,5]}), {code:'23514'});
  await assert.rejects(save({weekdays:[]}), {code:'23514'});
  await assert.rejects(save({weekdays:[1,8]}), {code:'23514'});
  await assert.rejects(save({until_date:'2025-01-01'}), {code:'23514'});
  await assert.rejects(save({id:classId,revision:0}), {code:'40001'});
  for (const url of ['http://zoom.us/j/123456789','https://zoom.us.evil.test/j/123456789','javascript:alert(1)']) {
    await assert.rejects(save({zoom_url:url}),{code:'23514'});
  }
  assert.equal((await staff('overview')).classes.find(c=>c.id===classId).zoom_url,link);
  await role(2);
  await assert.rejects(save({}),{code:'42501'});
  await assert.rejects(first("private.hhl_operations_legacy('overview','{}')"),{code:'42501'});
  const rows=await events();
  assert.doesNotMatch(JSON.stringify(rows),/zoom\.us|fixture/);
  const parts = new Intl.DateTimeFormat('en-US',{weekday:'short',day:'numeric',hour:'numeric',timeZone:'America/New_York'});
  const stamp = row=>Object.fromEntries(parts.formatToParts(new Date(row.starts_at)).map(p=>[p.type,p.value]));
  const custom = rows.filter(row=>row.id===classId);
  assert.ok(custom.length>=23 && custom.length<=25);
  assert.ok(custom.every(row=>['Mon','Wed','Sat'].includes(stamp(row).weekday) && stamp(row).hour==='9'));
  assert.equal(new Set(custom.map(row=>row.starts_at)).size,custom.length);
  const rotation = rows.filter(row=>row.frequency==='monthly_weekday');
  assert.equal(new Set(rotation.map(row=>row.title)).size,4);
  for(const row of rotation) {
    assert.equal(stamp(row).weekday,'Tue');
    assert.equal(row.title,['Movement','Balance','Strength','Stretch'][Math.floor((+stamp(row).day-1)/7)]);
  }
  assert.ok(rows.some(row=>row.title==='Monthly Q&A' && stamp(row).day==='5'));
  const row = custom.find(item=>Date.parse(item.starts_at)>Date.now());
  assert.equal(await zoom(row), null);
  await register(row);
  assert.equal(await zoom(row), link);
  assert.equal(await zoom(custom.at(-1)), null);
  await role(1);
  await save({id:classId,revision:1,status:'cancelled'});
  await role(2);
  assert.equal(await zoom(row),null);
  await db.exec('reset role');
  assert.equal(await first("private.hhl_occurs('2026-01-31','monthly','{}','2026-02-28')"),false);
  assert.equal(await first("private.hhl_occurs('2026-01-31','monthly','{}','2026-03-31')"),true);
  assert.equal(await first("private.hhl_occurs('2026-01-27','monthly_weekday','{}','2026-03-31')"),false);
  await db.exec('set role anon');
  await assert.rejects(zoom(row),{code:'42501'});
  console.log('Four Tuesday slots, monthly dates, custom weekdays, permissions and Zoom access passed.');
}
module.exports={install,db,id,first,role,staff,register,zoom,events,plan};
if (require.main === module) run().catch(error=>{console.error(error.message,error.where,error.stack);process.exitCode=1;}).finally(()=>db.close());
