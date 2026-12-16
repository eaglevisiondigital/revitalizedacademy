'use strict';
const {randomUUID} = require('node:crypto');
const {Client} = require('pg');

// Isolate article policies from billing. Give one synthetic identity the
// positive paid-access predicate only inside this rollback.
module.exports = async function articleStore() {
  const {PGHOST,PGDATABASE,RVA_TEST_DATABASE}=process.env;
  if (PGHOST!=='127.0.0.1' || !/^rva_gate_\d+_\d+$/.test(PGDATABASE) || PGDATABASE!==RVA_TEST_DATABASE) {
    throw Error('Disposable loopback database required');
  }
  const db=new Client();
  await db.connect();
  const owner=randomUUID(), member=randomUUID(), other=randomUUID(), inactive=randomUUID();
  async function close() {
    try { await db.query('rollback'); } finally { await db.end(); }
  }
  try {
    await db.query('begin');
    await db.query(`
      insert into public.staff_permission_catalog(permission_key,label,category)
        values('learning.manage','Manage content','Learning') on conflict do nothing;
      insert into public.staff_role_permission_defaults(role,permission_key,allowed)
        values ('owner','learning.manage',true),('support','learning.manage',false)
        on conflict(role,permission_key) do update set allowed=excluded.allowed;
    `);
    for(const user of [owner,member,other,inactive]){
      await db.query('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())',[user,user+'@example.invalid']);
    }
    await db.query(`insert into public.staff_access(user_id,role,status,onboarding_status,contact_scope)
      values($1,'owner','active','complete','all'),($2,'support','active','complete','all'),($3,'owner','inactive','complete','all')`,
      [owner,other,inactive]);
    await db.query(`create or replace function public.member_paid_access_allowed()
      returns boolean language sql stable security invoker set search_path='' as $$
        select auth.uid()='${member}'::uuid and current_setting('test.article_access',true)='yes'
      $$`);
    await db.query("set local test.article_access='yes'");
  } catch (error) { await close(); throw error; }

  async function as(user,sql,params=[],role='authenticated') {
    await db.query('savepoint author');
    try {
      await db.query(role==='authenticated'?'set local role authenticated':'set local role anon');
      await db.query("select set_config('request.jwt.claim.sub',$1,true)",[user]);
      const result = await db.query(sql,params);
      await db.query('reset role');
      return result.rows;
    } catch(error) {
      await db.query('rollback to author');
      throw error;
    } finally { await db.query('release author'); }
  }
  return {owner,member,other,inactive,as,db,close};
};
