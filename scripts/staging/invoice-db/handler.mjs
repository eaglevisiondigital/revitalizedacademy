import {randomBytes} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
import {paymentApp} from '../../../netlify/functions/_shared/payments.mjs';

// In-process transport only. This URL is a routing constant required by the
// shared preview validator. Nothing here opens a connection to that project.
const database = 'https://ferlxtisjxdvkjkgkqiy.supabase.co';
const origin = 'https://deploy-preview-455--revitalizedacademy.netlify.app';
const denied = () => Response.json({message: 'invoice_not_available'}, {status: 403});
const disabled = () => { throw Error('No external transport in the invoice fixture'); };

const enrollment = `
  select a.id as activation_id, a.program_code, a.market_code, a.currency,
    a.plan_code, a.amount_cents, a.billing_cadence, a.agreement_status, a.payment_status,
    (pp.metadata->>'nmi_billing_interval_months')::integer as billing_interval_months,
    p.minimum_commitment_months as commitment_months, ca.status as member_access,
    exists (
      select 1 from public.program_agreement_requirements r
      join public.agreement_templates t on t.id = r.agreement_template_id
      where r.program_code = a.program_code and r.plan_code = a.plan_code
        and r.active and r.required and r.billing_choice = a.billing_cadence
        and (r.currency is null or r.currency = a.currency)
        and t.status = 'published' and t.audience = 'client' and t.document_type = 'client_contract'
    ) as agreement_mapping_ready
  from public.journey_enrollment_activations a
  join public.program_product_plans p on p.plan_code = a.plan_code and p.program_code = a.program_code
  join public.program_plan_prices pp on pp.id = a.plan_price_id and pp.plan_code = p.plan_code
  join public.staff_access s on s.user_id = $2 and s.role = 'admin' and s.status = 'active'
  left join public.client_access ca on ca.contact_id = a.contact_id
  where a.contact_id = $1 and private.staff_action_allowed(s.user_id, 'finance.manage', a.contact_id)
  order by a.created_at desc, a.id desc limit 1`;

export function session(db, actor, deploy, bearer) {
  if (!(db instanceof PGlite) || !/^[a-f0-9]{24}$/.test(deploy)) throw Error('Invalid invoice fixture');
  const serviceKey = randomBytes(32).toString('hex');
  const settings = {
    CONTEXT: 'deploy-preview', SITE_ID: 'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06',
    DEPLOY_URL: 'https://' + deploy + '--revitalizedacademy.netlify.app', DEPLOY_PRIME_URL: origin,
    RVA_PAYMENTS_ORIGIN: origin, RVA_PAYMENTS_PREVIEW_ORIGIN: origin,
    RVA_PAYMENTS_SUPABASE_URL: database, RVA_PAYMENTS_SUPABASE_ANON_KEY: 'fixture-anon',
    RVA_PAYMENTS_SUPABASE_SERVICE_ROLE_KEY: serviceKey,
    RVA_PAYMENT_GATEWAY: 'nmi', RVA_PAYMENTS_MODE: 'sandbox', RVA_PAYMENTS_ENABLED: 'true',
    RVA_NMI_SANDBOX_CAD_PROCESSOR_ID: 'fixture', RVA_NMI_SANDBOX_API_KEY: 'fixture',
    RVA_NMI_SANDBOX_TOKENIZATION_KEY: 'fixture', RVA_NMI_SANDBOX_WEBHOOK_SIGNING_KEY: 'fixture',
  };
  async function service(sql, params) {
    return db.transaction(async tx => {
      await tx.exec('set local role service_role');
      return (await tx.query(sql, params)).rows[0].result;
    });
  }
  async function fetcher(url, opts) {
    const auth = opts.headers.Authorization;
    if (url === database + '/auth/v1/user' && auth === bearer) {
      // The build issues the sole synthetic session. No email address or
      // Supabase identity is created. Recheck its verifier in this checkpoint.
      const {rows} = await db.query(`select user_id as id, fixture_created_at as email_confirmed_at
        from public.staff_access where user_id=$1 and role='admin' and status='active'
          and onboarding_status='complete' and contact_scope='assigned'
          and fixture_session_sha256=encode(sha256(convert_to($2,'UTF8')),'hex')`,[actor,bearer.slice(7)]);
      return rows.length===1 ? Response.json(rows[0]) : denied();
    }
    if (opts.method !== 'POST') return denied();
    const input = JSON.parse(opts.body);
    const rpc = database + '/rest/v1/rpc/';
    try {
      if (url === rpc + 'production_client_enrollment_state' && auth === bearer) {
        const {rows} = await db.query(enrollment, [input.p_contact_id, actor]);
        return rows.length ? Response.json(rows[0]) : denied();
      }
      if (auth !== 'Bearer '+serviceKey) return denied();
      if (url === rpc + 'staff_create_cad_enrollment_invoice' &&
          input.p_actor === actor && input.p_mode === 'sandbox') {
        return Response.json(await service(
          'select public.staff_create_cad_enrollment_invoice($1,$2,$3,$4,$5,$6) as result',
          [input.p_contact, input.p_activation, actor, input.p_nonce, input.p_token_hash, input.p_mode]));
      }
      if (url === rpc + 'payment_invoice_command' && input.p_action === 'list' && input.p_data.actor_id === actor) {
        return Response.json(await service('select public.payment_invoice_command($1,$2::jsonb) as result',
          ['list', JSON.stringify(input.p_data)]));
      }
      return denied();
    } catch (error) {
      if (error.code === '42501') return denied();
      if (error.code === 'P0001') return Response.json({message: 'invalid_invoice'}, {status: 409});
      throw Error('Invoice fixture database error');
    }
  }
  const app = paymentApp({get: name => settings[name]}, {fetcher, nmiProviderFactory: disabled});
  return async function post(action, body, auth = true) {
    if (!['staff-invoice-create', 'staff-invoice-list'].includes(action)) return denied();
    return app.handle(new Request(origin + '/api/payments/' + action, {
      method: 'POST', headers: {origin, ...(auth === true ? {Authorization: bearer} : {})},
      body: JSON.stringify(body),
    }));
  };
}
