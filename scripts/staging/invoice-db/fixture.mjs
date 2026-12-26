import {randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';

// An empty offline database owns these records. No identity, template or
// billing configuration is copied from a hosted environment.
export async function seed(db, plans, digest) {
  const labels = new Set(['monthly', 'three', 'six', 'annual']);
  if (!(db instanceof PGlite) || !Array.isArray(plans) || plans.length !== labels.size ||
      !plans.every(plan => labels.delete(plan.label))) {
    throw Error('Expected an isolated PGlite database and four invoice fixtures.');
  }

  return db.transaction(async tx => {
    const actor = randomUUID();
    const enrollments = [];
    await tx.query(`INSERT INTO public.staff_access
      (user_id, role, status, onboarding_status, contact_scope, fixture_session_sha256)
      VALUES ($1, 'admin', 'active', 'complete', 'assigned', $2)`, [actor,digest]);
    await tx.exec(`
      INSERT INTO public.staff_role_permission_defaults (role, permission_key, allowed)
      VALUES ('admin', 'crm.view', true), ('admin', 'finance.view', true), ('admin', 'finance.manage', true);
      INSERT INTO private.payment_configuration (enabled, provider_mode) VALUES (true, 'sandbox');
      INSERT INTO public.payment_merchant_routes (route_key, configuration_state)
      VALUES ('CA_NMI', 'sandbox_ready');
    `);

    for (const {code, cents, months, label} of plans) {
      const contact_id = randomUUID();
      const activation_id = randomUUID();
      const membership = randomUUID();
      const price = randomUUID();
      const template = randomUUID();
      const minimum = months === 1 ? 3 : months;
      const title = months === 1 ? 'Monthly' : months + ' months';
      await tx.query(`INSERT INTO public.contacts (id, first_name, last_name, email, country, state, assigned_to)
        VALUES ($1, 'Synthetic', $2, $3, 'CA', 'ON', $4)`,
      [contact_id, label, label + '@invoice455.invalid', actor]);
      await tx.query(`INSERT INTO public.program_product_plans
        (plan_code, program_code, display_name, billing_cadence, minimum_commitment_months,
         minimum_contract_amount_cents, post_commitment_behavior, active, metadata)
        VALUES ($1, 'holistic-foundations', $2, 'monthly', $3, $4, 'continues_month_to_month', true, $5)`,
      [code, 'Holistic Foundations · ' + title, minimum, cents * minimum / months,
        {enrollment_offer: {billing_amount_cents: cents, billing_interval_months: months}}]);
      await tx.query(`INSERT INTO public.program_plan_prices
        (id, plan_code, market_code, country_code, currency, amount_cents, merchant_route, checkout_state, metadata)
        VALUES ($1, $2, 'CA', 'CA', 'CAD', $3, 'CA_NMI', 'sandbox_ready', $4)`,
      [price, code, cents, {nmi_billing_interval_months: months}]);
      await tx.query(`INSERT INTO public.agreement_templates
        (id, status, audience, document_type, version, merge_schema)
        VALUES ($1, 'published', 'client', 'client_contract', $2, '{"required":["billing_interval_months"]}')`,
      [template, 'fixture-455-' + label]);
      await tx.query(`INSERT INTO public.program_agreement_requirements
        (program_code, plan_code, agreement_template_id, billing_choice, currency, active, required)
        VALUES ('holistic-foundations', $1, $2, 'monthly', 'CAD', true, true)`, [code, template]);

      // 'signed' is an input state for the invoice test only. There are no
      // signature events, signer identities, acceptance rows or signed dates.
      await tx.query(`INSERT INTO public.journey_enrollment_activations
        (id, contact_id, plan_code, plan_price_id, program_code, market_code, amount_cents, currency,
         billing_cadence, agreement_status, payment_status)
        VALUES ($1, $2, $3, $4, 'holistic-foundations', 'CA', $5, 'CAD', 'monthly', 'signed', 'pending')`,
      [activation_id, contact_id, code, price, cents]);
      await tx.query(`INSERT INTO public.client_memberships
        (id, activation_id, primary_contact_id, program_code, status, metadata)
        VALUES ($1, $2, $3, 'holistic-foundations', 'active', '{"synthetic":true}')`,
      [membership, activation_id, contact_id]);
      await tx.query(`INSERT INTO public.client_access (contact_id, membership_id, status)
        VALUES ($1, $2, 'active')`, [contact_id, membership]);
      enrollments.push({contact_id, activation_id, plan_code: code});
    }
    return {actor, enrollments};
  });
}
