const {test} = require('node:test');
const assert = require('node:assert/strict');
const {randomUUID} = require('node:crypto');
const {Client} = require('pg');

if (!/^rva_gate_\d+_\d+$/.test(process.env.RVA_TEST_DATABASE || '') ||
    process.env.PGHOST !== '127.0.0.1' || process.env.PGDATABASE !== process.env.RVA_TEST_DATABASE) {
  throw Error('Disposable loopback database required');
}

test('simultaneous handoffs and completions commit one assignment and one weekly successor', async () => {
  const db = new Client();
  const workers = [new Client(), new Client()];
  const staff = workers.map(() => randomUUID());
  await Promise.all([db,...workers].map(c => c.connect()));
  try {
    // The runner gives this test an isolated database. Match TEST's direct-write restrictions.
    await db.query(`
      INSERT INTO public.staff_permission_catalog(permission_key,label,category)
        VALUES('crm.view','Read','coaching'), ('crm.manage','Manage','coaching') ON CONFLICT DO NOTHING;
      INSERT INTO public.staff_role_permission_defaults(role,permission_key,allowed)
        VALUES('owner','crm.view',true), ('owner','crm.manage',true) ON CONFLICT DO NOTHING;
      REVOKE UPDATE,INSERT ON public.follow_up_tasks,public.contact_activity,public.contacts FROM authenticated;
    `);
    for (const [i, user] of staff.entries()) {
      await db.query("INSERT INTO auth.users(id,email,email_confirmed_at) VALUES ($1,$2,now())", [user,user+'@example.invalid']);
      await db.query("INSERT INTO staff_access(user_id,role,display_name,contact_scope,onboarding_status) VALUES ($1,'owner',$2,'all','complete')", [user,'Staff '+i]);
      await workers[i].query("SET ROLE authenticated");
      await workers[i].query("SELECT set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claim.role','authenticated',false)",[user]);
    }
    const id = (await workers[0].query(`SELECT public.create_weekly_work_desk_task(
      'Shared task','general',null,'normal','2099-03-03 09:00Z',2,'UTC') AS id`)).rows[0].id;
    // Hold the task lock until both authenticated sessions are blocked on it.
    async function race(sql) {
      await db.query('BEGIN');
      await db.query('SELECT id FROM public.follow_up_tasks WHERE id=$1 FOR UPDATE',[id]);
      const operations = Promise.allSettled(workers.map(c=>c.query(sql,[id])));
      let waiting;
      try {
        for (let i=0; i<100; i++) {
          waiting = (await db.query('SELECT count(*)::int AS n FROM unnest($1::int[]) pid WHERE cardinality(pg_blocking_pids(pid))>0',
            [workers.map(c=>c.processID)])).rows[0].n;
          if (waiting===2) break;
          await new Promise(resolve=>setTimeout(resolve,15));
        }
      } finally {
        await db.query('COMMIT');
      }
      const results = (await operations).map(result => {
        if (result.status==='rejected') throw result.reason;
        return result.value;
      });
      assert.equal(waiting,2);
      assert.equal(results.filter(r=>r.rows[0].ok).length,1);
    }
    await race('SELECT public.assign_work_desk_task($1,auth.uid(),null) AS ok');
    await race('SELECT public.finish_work_desk_task($1) AS ok');
    const events = (await workers[0].query('SELECT * FROM public.admin_work_desk_assignments WHERE task_id=$1',[id])).rows;
    const tasks = (await workers[0].query("SELECT * FROM public.admin_work_desk WHERE title='Shared task'")).rows;
    assert.equal(events.length,1);
    assert.equal(tasks.length,2);
    assert.equal(tasks.find(row=>row.status==='completed').task_id, id);
    assert.equal(tasks.find(row=>row.status==='open').assigned_name, events[0].assigned_name);
  } finally {
    await Promise.allSettled([db,...workers].map(c=>c.end()));
  }
});
