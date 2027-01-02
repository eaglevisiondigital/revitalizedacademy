// The independent signup change must be safe to apply before checkout,
// renewals and contract rendering have shipped. Use the actual public
// entry point in the restored schema, with no replacement billing functions.
const assert=require('node:assert/strict');
const {installSignup}=require('./foundations-approval-fixture.cjs');

module.exports=async function verifyHeld(t,db,browser){
  assert.equal(process.env.PGHOST,'127.0.0.1');
  assert.equal(process.env.PGDATABASE,process.env.RVA_TEST_DATABASE);
  assert.match(process.env.PGDATABASE,/^rva_gate_\d+_\d+$/);
  const q=(text,args)=>db.query(text,args);
  await q('BEGIN');
  await installSignup(q);
  const actor=async(payer,sql,args)=>{
    await q('SAVEPOINT as_payer');
    try{
      await q('SET LOCAL ROLE authenticated');
      await q("SELECT set_config('request.jwt.claim.sub',$1,true)",[payer]);
      const {rows}=await q(sql,args);
      await q('RESET ROLE');
      return Object.values(rows[0])[0];
    }catch(error){await q('ROLLBACK TO as_payer');throw error;}
    finally{await q('RELEASE as_payer');}
  };
  await t.test('no implicit approvals or anonymous, member-write or service grants',async()=>{
    const {rows}=await q(`SELECT role,
        has_function_privilege(role,'public.start_my_foundations(text,text,text,text,boolean)','EXECUTE') AS enroll,
        has_table_privilege(role,'private.foundations_offer_approvals','INSERT,UPDATE,DELETE') AS can_approve
      FROM (VALUES ('anon'),('authenticated'),('service_role')) roles(role)`);
    for(const row of rows){
      assert.equal(row.enroll,row.role==='authenticated');
      assert.equal(row.can_approve,false);
    }
    assert.equal((await q('SELECT FROM private.foundations_offer_approvals')).rowCount,0);
  });
  for(const country of ['CA','US'])for(const suffix of ['monthly_99','3_month','6_month','annual']){
    const code='holistic_foundations_'+suffix;
    await t.test(country+' '+suffix+' verifies the account but issues no agreement, charge, access or welcome',async t=>{
      await q('SAVEPOINT held');
      try{
        const service=()=>assert.fail('No checkout RPC before billing release');
        const {payer,email,close}=await browser({q,actor,service,code,country,expectUnavailable:true});
        t.after(close);
        assert.equal((await q('SELECT FROM auth.users WHERE id=$1 AND email=$2 AND email_confirmed_at IS NOT NULL',
          [payer,email])).rowCount,1);
        assert.equal(await actor(payer,'SELECT public.member_paid_access_allowed()'),false);
        for(const table of ['public.journey_enrollment_activations','public.client_memberships','public.client_access',
          'public.client_agreements','private.payment_requests','public.notification_delivery_jobs']){
          assert.equal((await q('SELECT FROM '+table)).rowCount,0,table);
        }
      }finally{await q('ROLLBACK TO held');}
    });
  }
};
