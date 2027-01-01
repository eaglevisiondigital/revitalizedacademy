const {Client}=require('pg');
const {test}=require('node:test');
const {randomUUID}=require('node:crypto');
const assert=require('node:assert/strict');
const {plans,setup,hash}=require('./foundations-fixture.cjs');

test('Foundations calendar periods and verified enrollment on PostgreSQL',async t=>{
  const db=new Client();
  await db.connect();
  try{
    const {q,value,actor,service,issuer}=await setup(db);
    for(const currency of ['CAD','USD'])for(const [suffix,cents,months] of plans){
      await t.test(currency+' '+suffix+' sign, collect once, activate, renew at the agreed interval',async()=>{
        await q('SAVEPOINT example');
        try{
          const country=currency==='CAD'?'CA':'US';
          const code='holistic_foundations_'+suffix;
          const payer=randomUUID(),email=payer+'@example.invalid';
          await q('INSERT INTO auth.users(id,email,email_confirmed_at) VALUES($1,$2,now())',[payer,email]);
          const contact=await value(`UPDATE public.contacts SET first_name='Local',last_name='Payer',country=$2,state=$3
            WHERE email=$1 RETURNING id`,[email,country,country==='CA'?'ON':'NY']);
          const enrollment=await actor(issuer,'SELECT public.save_production_client_plan_intent($1,$2)',[contact,code]);
          const id=enrollment.activation_id;
          // The restore omits approved agreement texts. Render a test-only
          // copy for the normal signer and activation triggers.
          const agreement=await value(`UPDATE public.client_agreements SET status='sent',rendered_content_text='Local test',
             rendered_content_hash=encode(sha256(convert_to('Local test','UTF8')),'hex'),
             company_approved_by=$2,company_approved_at=now() WHERE activation_id=$1 RETURNING id`,[id,issuer]);
          await q('SELECT private.bind_assigned_enrollment($1)',[agreement]);
          const token=hash();
          const issue=()=>service("SELECT public.foundations_checkout($1,$2,$3,'sandbox',$4)",[payer,id,token,[currency]]);
          await assert.rejects(issue(),/plan_not_available/);
          await actor(payer,"SELECT public.sign_client_agreement_atomic($1,$2,$3)",[agreement,
            JSON.stringify([{signer_name:'Local Payer',signer_role:'primary_client'}]),
            await value('SELECT rendered_content_hash FROM public.client_agreements WHERE id=$1',[agreement])]);
          assert.equal(await actor(payer,'SELECT public.member_paid_access_allowed()'),false);
          const request=await issue();
          assert.equal(request.amount_cents,cents);
          assert.equal(request.currency,currency);
          const input={actor_id:payer,actor_email:email,token_hash:token,provider_mode:'sandbox',consent_version:'payments-v1',recurring_consent:true};
          const summary=()=>service("SELECT public.payment_service_command('summary',$1)",[input]);
          assert.equal((await summary()).billing_interval_months,months);
          const claim=()=>service("SELECT public.nmi_checkout_command('claim',$1)",[input]);
          const first=await claim();
          assert.equal(first.amount_cents,cents);
          await assert.rejects(claim(),/payment_processing/);
          const outcome=(attempt,transaction)=>service("SELECT public.nmi_payment_command('outcome',$1)",[{
            provider_mode:'sandbox',reference:attempt.reference,provider_transaction_id:transaction,status:'paid',
            amount_cents:cents,currency,...(attempt.id===first.attempt.id?{vault_id:'synthetic'}:{})}]);
          await outcome(first.attempt,'123456');
          await outcome(first.attempt,'123456');
          assert.equal(await value('SELECT count(*)::int FROM private.nmi_payment_ledger'),1);
          assert.equal((await summary()).paid_cents,cents);
          assert.equal(await actor(payer,'SELECT public.member_paid_access_allowed()'),true);
          const dueIn=async n=>assert.equal(await value(`SELECT r.next_subscription_due_at=date_add(
            b.billing_anchor_at, make_interval(months=>$1), 'UTC') AND r.next_subscription_due_at=i.due_at
            FROM private.payment_requests r JOIN private.nmi_enrollment_billing b ON b.payment_request_id=r.id
            JOIN private.payment_installments i ON i.request_id=r.id AND i.status='pending' WHERE r.activation_id=$2`,[n,id]),true);
          await dueIn(months);
          const renewal=()=>service("SELECT public.nmi_enrollment_recurring_command('due_claim',$1)",
            [{provider_mode:'sandbox',currencies:[currency],sandbox_recipients:[email]}]);
          assert.equal(await renewal(),null);
          await q(`UPDATE private.payment_installments SET due_at=now() WHERE number=2;
            UPDATE private.payment_requests SET next_subscription_due_at=now();`);
          const next=await renewal();
          assert.equal(next.attempt.amount_cents,cents);
          assert.equal(await renewal(),null);
          await outcome(next.attempt,'123457');
          await dueIn(2*months);
          assert.equal(await actor(payer,'SELECT public.member_paid_access_allowed()'),true);
        }finally{await q('ROLLBACK TO SAVEPOINT example');}
      });
    }
  }finally{await db.query('ROLLBACK');await db.end();}
});
