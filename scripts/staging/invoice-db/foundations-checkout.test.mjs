// In-memory Postgres, synthetic records only. Nothing is sent or collected.
import '../managed-setup/offline.cjs';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {PGlite} from '@electric-sql/pglite';
import {plans} from './check.mjs';
import {seed} from './fixture.mjs';

const sql = file => readFileSync(new URL(file, import.meta.url),'utf8');
const fixture = `
  CREATE SCHEMA auth;
  CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,email_confirmed_at timestamptz,
    is_anonymous boolean DEFAULT false, deleted_at timestamptz, banned_until timestamptz);
  INSERT INTO auth.users(id,email,email_confirmed_at) SELECT gen_random_uuid(),email,now() FROM public.contacts;
  ALTER TABLE private.payment_requests DROP CONSTRAINT payment_requests_created_by_fkey,
    ADD FOREIGN KEY(created_by) REFERENCES auth.users(id),
    ADD consent_at timestamptz, ADD consent_version text, ADD recurring_state text DEFAULT 'not_started';
  ALTER TABLE private.payment_configuration ADD canadian_currency_verified boolean DEFAULT false;
  ALTER TABLE public.payment_records ADD activation_id uuid;
  CREATE TABLE private.external_enrollment_deposits(activation_id uuid);
  CREATE TABLE private.nmi_enrollment_billing(payment_request_id uuid);
  ALTER TABLE public.program_plan_prices ADD effective_from timestamptz DEFAULT now(), ADD effective_until timestamptz;
  INSERT INTO public.payment_merchant_routes (route_key) VALUES ('CA_AUTHORIZE_NET');
  UPDATE public.program_plan_prices SET merchant_route='CA_AUTHORIZE_NET';
  DELETE FROM public.payment_merchant_routes WHERE route_key='CA_NMI';
  ALTER TABLE public.program_agreement_requirements ADD billing_interval_months smallint;
  UPDATE public.program_agreement_requirements r SET billing_interval_months=(p.metadata->>'nmi_billing_interval_months')::smallint
    FROM public.program_plan_prices p WHERE p.plan_code=r.plan_code;
  ALTER TABLE public.agreement_templates ADD requires_signature boolean DEFAULT true, ADD content_hash text;
  UPDATE public.agreement_templates SET version='MK7-MONTHLY-99-CAD',merge_schema='{}' WHERE version='fixture-455-monthly';
  UPDATE public.agreement_templates SET content_hash=encode(sha256(convert_to(version,'UTF8')),'hex');
  ALTER TABLE public.journey_enrollment_activations
    ADD agreement_signed_at timestamptz DEFAULT now(), ADD paid_at timestamptz, ADD payment_waived_at timestamptz,
    ADD billing_choice text DEFAULT 'monthly', ADD provider_payment_id text, ADD provider_subscription_id text,
    ADD access_status text DEFAULT 'pending', ADD payment_url text, ADD metadata jsonb DEFAULT '{}',
    ADD commitment_months integer, ADD minimum_contract_amount_cents integer, ADD post_commitment_behavior text;
  UPDATE public.journey_enrollment_activations a SET commitment_months=p.minimum_commitment_months,
    minimum_contract_amount_cents=p.minimum_contract_amount_cents,post_commitment_behavior=p.post_commitment_behavior
    FROM public.program_product_plans p WHERE p.plan_code=a.plan_code;
  ALTER TABLE public.client_memberships ADD plan_code text, ADD plan_price_id uuid, ADD amount_cents integer,
    ADD currency text, ADD market_code text, ADD commitment_months integer, ADD minimum_contract_amount_cents integer,
    ADD billing_choice text;
  UPDATE public.client_memberships m SET status='pending', plan_code=a.plan_code,plan_price_id=a.plan_price_id,
    amount_cents=a.amount_cents,currency=a.currency,market_code=a.market_code,commitment_months=a.commitment_months,
    minimum_contract_amount_cents=a.minimum_contract_amount_cents,billing_choice=a.billing_choice
    FROM public.journey_enrollment_activations a WHERE a.id=m.activation_id;
  ALTER TABLE public.client_access ADD needs_onboarding_claim boolean DEFAULT false, ADD user_id uuid;
  UPDATE public.client_access ca SET user_id=u.id,status='ready' FROM public.contacts c
    JOIN auth.users u ON u.email=c.email WHERE ca.contact_id=c.id;
  CREATE TABLE public.client_agreements AS SELECT gen_random_uuid() id, m.id membership_id,
    a.contact_id,a.id activation_id,t.id agreement_template_id,t.version template_version,t.content_hash,
    'signed'::text status, now() signed_at, 'synthetic-'||t.version rendered_content_text,
    encode(sha256(convert_to('synthetic-'||t.version,'UTF8')),'hex') rendered_content_hash
    FROM public.client_memberships m JOIN public.journey_enrollment_activations a ON a.id=m.activation_id
    JOIN public.program_agreement_requirements req ON req.plan_code=a.plan_code
    JOIN public.agreement_templates t ON t.id=req.agreement_template_id;
  CREATE TABLE public.agreement_acceptances AS SELECT g.id client_agreement_id,g.contact_id,
    'primary_client'::text signer_role, ca.user_id signed_by_user_id, true accepted_terms, now() signed_at,
    g.rendered_content_hash content_hash FROM public.client_agreements g JOIN public.client_access ca USING(contact_id);
  -- The old invoice fixture has no publication, signature or balance helpers.
  -- Stand-ins expose their decisions as isolated inputs. The request issuer,
  -- price check, activation and installment writes use the checked-in routines.
  CREATE TABLE private.gates(released boolean, satisfied boolean, paid bigint, signatures boolean, payer boolean);
  INSERT INTO private.gates VALUES(true,false,0,true,true);
  CREATE FUNCTION private.production_client_agreement_publication_released() RETURNS boolean
    LANGUAGE sql AS $$ SELECT released FROM private.gates $$;
  CREATE FUNCTION private.enrollment_payment_satisfied(public.journey_enrollment_activations) RETURNS boolean
    LANGUAGE sql AS $$ SELECT satisfied FROM private.gates $$;
  CREATE FUNCTION private.enrollment_initial_net_paid(public.journey_enrollment_activations) RETURNS bigint
    LANGUAGE sql AS $$ SELECT paid FROM private.gates $$;
  CREATE FUNCTION private.agreement_signatures_satisfied(public.client_agreements) RETURNS boolean
    LANGUAGE sql AS $$ SELECT signatures FROM private.gates $$;
  CREATE FUNCTION private.nmi_enrollment_payer(r private.payment_requests, actor uuid) RETURNS boolean
    LANGUAGE sql AS $$ SELECT payer AND EXISTS (SELECT FROM auth.users WHERE id=actor AND email=r.payer_email) FROM private.gates $$;
  CREATE FUNCTION private.agreement_requirement_matches_price(req public.program_agreement_requirements,price uuid)
    RETURNS boolean LANGUAGE sql AS $$ SELECT req.billing_interval_months=(metadata->>'nmi_billing_interval_months')::smallint
      FROM public.program_plan_prices WHERE id=price $$;
`;

test('service-only Foundations checkout',async t => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(sql('schema.sql'));
  await db.exec(sql('routines.sql'));
  const {enrollments} = await seed(db,plans,'0'.repeat(64));
  await db.exec(fixture);
  await db.exec(sql('../../billing/foundations-cad-agreement.sql'));
  // Exercise the exact previous signed-payer check and a narrow fixture
  // of the route constraint. Isolation proves the added monthly tuple.
  const prior = sql('../../billing/ca-enrollment-terms.sql');
  await db.exec(`
    CREATE TABLE public.profiles(user_id uuid,contact_id uuid);
    ALTER TABLE private.payment_requests ADD CONSTRAINT payment_requests_market_route CHECK(
      merchant_route IN ('CA_NMI','US_NMI') AND (
        (plan_code='holistic_foundations_monthly_99' AND billing_interval_months=1 AND minimum_commitment_months=1)
        OR (plan_code IN ('holistic_foundations_3_month','holistic_foundations_6_month','holistic_foundations_annual')
          AND billing_interval_months=minimum_commitment_months)));
    ${prior.slice(prior.indexOf('CREATE OR REPLACE FUNCTION private.nmi_checkout_link_command'),prior.indexOf('END\n$release$;'))}
  `);
  await db.exec(sql('../../billing/foundations-markets.sql'));
  await db.exec(sql('../../billing/foundations-checkout.sql'));
  const query = async (s,p=[]) => (await db.query(s,p)).rows;
  const actors = await Promise.all(enrollments.map(async e =>
    (await query('SELECT user_id FROM public.client_access WHERE contact_id=$1',[e.contact_id]))[0].user_id));
  async function isolated(name,fn) {
    await t.test(name,async () => {
      await db.exec('BEGIN');
      try { await fn(); } finally { await db.exec('ROLLBACK'); }
    });
  }
  async function issue(i=0,digest='1'.repeat(64),actor=actors[i],mode='sandbox',currencies=['CAD','USD']) {
    await db.exec('SET LOCAL ROLE service_role');
    const [result] = await query('SELECT public.foundations_checkout($1,$2,$3,$4,$5) AS summary',
      [actor,enrollments[i].activation_id,digest,mode,currencies]);
    await db.exec('RESET ROLE');
    return result.summary;
  }
  for (const role of ['anon','authenticated']) {
    await isolated(role+' has no execute privilege',async () => {
      await db.exec('SET LOCAL ROLE '+role);
      await assert.rejects(query('SELECT public.foundations_checkout(null,null,null,null)'),/permission denied/);
    });
  }
  const toUS = `
    UPDATE public.contacts SET country='US',state='NY';
    UPDATE public.program_plan_prices SET currency='USD',market_code='US',country_code='US';
    UPDATE public.program_agreement_requirements SET currency='USD';
    UPDATE public.journey_enrollment_activations SET currency='USD',market_code='US';
    UPDATE public.client_memberships SET currency='USD',market_code='US';
    UPDATE public.agreement_templates SET version='MK7-MONTHLY-99' WHERE version='MK7-MONTHLY-99-CAD';
    UPDATE public.client_agreements g SET template_version=t.version FROM public.agreement_templates t
      WHERE t.id=g.agreement_template_id;
  `;
  const reject = /plan_not_available|payments_unavailable|enrollment_payment_request_exists/;
  for (const currency of ['CAD','USD']) for (const [i,p] of plans.entries()) {
    await isolated(currency+' '+p.code+' creates and resumes exactly one request',async () => {
      if(currency==='USD')await db.exec(toUS);
      const expected={activation_id:enrollments[i].activation_id,plan_code:p.code,
        amount_cents:p.cents,merchant_route:currency==='CAD'?'CA_NMI':'US_NMI',currency,provider_mode:'sandbox'};
      assert.deepEqual(await issue(i),expected);
      const [{id}] = await query('SELECT id FROM private.payment_requests');
      assert.deepEqual(await issue(i,'2'.repeat(64)),expected);
      assert.deepEqual(await query(`SELECT r.id, r.created_by,r.token_hash,i.amount_cents,i.status,r.billing_interval_months
        FROM private.payment_requests r JOIN private.payment_installments i ON i.request_id=r.id`),
        [{id,created_by:actors[i],token_hash:'2'.repeat(64),amount_cents:p.cents,status:'pending',billing_interval_months:p.months}]);
    });
  }
  await isolated('USD unavailable, no cross-market fallback',async()=>{
    await db.exec(toUS);
    await assert.rejects(issue(0,undefined,undefined,'sandbox',['CAD']),reject);
  });
  await isolated('USD rechecks verified payer and exact signed contract at payment time',async()=>{
    await db.exec(toUS+`
      UPDATE public.program_plan_prices SET checkout_state='live_ready';
      UPDATE private.payment_configuration SET provider_mode='live';
    `);
    await issue(0,undefined,undefined,'live');
    const input={token_hash:'1'.repeat(64),provider_mode:'live',actor_id:actors[0],actor_email:'monthly@invoice455.invalid'};
    const open=async data=>query("SELECT private.nmi_checkout_link_command('context',$1) context",[data]);
    const [{context}]=await open(input);
    assert.equal(context.amount_cents,9900);
    assert.equal(context.currency,'USD');
    await db.exec('SAVEPOINT signed');
    await assert.rejects(open({...input,actor_id:null}),/verified_sign_in_required/);
    await db.exec('ROLLBACK TO signed; UPDATE private.gates SET signatures=false');
    await assert.rejects(open(input),reject);
  });
  await isolated('USD rejects outdated price',async()=>{
    await db.exec(toUS+`
      UPDATE public.program_plan_prices SET amount_cents=8900;
      UPDATE public.journey_enrollment_activations SET amount_cents=8900;
      UPDATE public.client_memberships SET amount_cents=8900;
    `);
    await assert.rejects(issue(),reject);
  });
  await isolated('USD rejects CAD-only agreement',async()=>{
    await db.exec(toUS+"UPDATE public.program_agreement_requirements SET currency='CAD'");
    await assert.rejects(issue(),reject);
  });
  await isolated('CAD verification hold persists',async()=>{
    await db.exec("UPDATE public.program_plan_prices SET checkout_state='live_ready'; UPDATE private.payment_configuration SET provider_mode='live'");
    await assert.rejects(issue(0,undefined,undefined,'live'),reject);
  });
  await isolated('wrong payer',()=>assert.rejects(issue(0,undefined,actors[1]),reject));
  await isolated('bad digest',()=>assert.rejects(issue(0,'oops'),reject));
  await isolated('live mode on sandbox',()=>assert.rejects(issue(0,undefined,undefined,'live'),reject));
  const changes = {
    'unconfirmed':'UPDATE auth.users SET email_confirmed_at=null',
    'anonymous':'UPDATE auth.users SET is_anonymous=true',
    'banned':"UPDATE auth.users SET banned_until=now()+interval '1 day'",
    'unclaimed':'UPDATE public.client_access SET needs_onboarding_claim=true',
    'suspended':"UPDATE public.client_access SET status='suspended'",
    'no access':'DELETE FROM public.client_access',
    'wrong signed person':'UPDATE public.agreement_acceptances SET signed_by_user_id=gen_random_uuid()',
    'no signature date':'UPDATE public.agreement_acceptances SET signed_at=null',
    'missing second signature':'UPDATE private.gates SET signatures=false',
    'stale contract':"UPDATE public.agreement_templates SET version='superseded'",
    'changed content':"UPDATE public.client_agreements SET rendered_content_text='other'",
    'acceptance does not match':"UPDATE public.agreement_acceptances SET content_hash='other'",
    'expired price':"UPDATE public.program_plan_prices SET effective_until=now()",
    'invalid amount':'UPDATE public.journey_enrollment_activations SET amount_cents=100',
    'held configuration':'UPDATE private.payment_configuration SET enabled=false',
    'held publication':'UPDATE private.gates SET released=false',
    'paid':'UPDATE private.gates SET satisfied=true',
    'prior credit':'UPDATE private.gates SET paid=100',
    'external deposit':'INSERT INTO private.external_enrollment_deposits SELECT id FROM public.journey_enrollment_activations',
    'payer mismatch causes rollback':'UPDATE private.gates SET payer=false',
    'inactive requirement':'UPDATE public.program_agreement_requirements SET active=false',
    'wrong interval':'UPDATE public.program_agreement_requirements SET billing_interval_months=8',
    'waived enrollment':"UPDATE public.journey_enrollment_activations SET agreement_status='waived'",
    'region hold':"UPDATE public.contacts SET state='QC'",
    'stale enrollment':'INSERT INTO public.journey_enrollment_activations(contact_id,plan_code,plan_price_id,program_code,market_code,amount_cents,currency,billing_cadence,created_at) SELECT contact_id,plan_code,plan_price_id,program_code,market_code,amount_cents,currency,billing_cadence,now() FROM public.journey_enrollment_activations',
  };
  for (const [name,change] of Object.entries(changes)) {
    await isolated(name,async () => {await db.exec(change);await assert.rejects(issue(),reject);});
  }
  const existing = {
    'staff link':"UPDATE private.payment_requests SET internal_reference='staff'",
    'already attempted':"INSERT INTO private.nmi_payment_attempts(payment_request_id,installment_id,status) SELECT request_id,id,'failed' FROM private.payment_installments",
    'consented':'UPDATE private.payment_requests SET consent_at=now()',
    'different actor':'UPDATE private.payment_requests SET created_by=(SELECT id FROM auth.users WHERE id<>created_by LIMIT 1)',
    'already processing':"UPDATE private.payment_installments SET status='processing'",
    'recurring on hold':'INSERT INTO private.nmi_enrollment_billing SELECT id FROM private.payment_requests',
  };
  for (const [name,change] of Object.entries(existing)) {
    await isolated(name,async () => {await issue();await db.exec(change);await assert.rejects(issue(0,'2'.repeat(64)),reject);});
  }
  await t.test('offline flags and financial counts',async () => {
    assert.deepEqual(await query(`SELECT payment_enabled,canadian_currency_verified,
      (SELECT count(*)::int FROM private.payment_requests) AS requests,
      (SELECT count(*)::int FROM private.nmi_payment_attempts) AS attempts
      FROM public.payment_merchant_routes CROSS JOIN private.payment_configuration`),
      [{payment_enabled:false,canadian_currency_verified:false,requests:0,attempts:0}]);
  });
});
