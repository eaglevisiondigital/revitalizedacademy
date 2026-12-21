// Display only. Never calculate a charge or select a plan from these labels.
(() => {
  'use strict';
  function isFoundations(record) {
    if (!record) return false;
    if (record.program_code) return record.program_code === 'holistic-foundations';
    if (record.plan_code) return /^holistic_foundations_/.test(record.plan_code);
    return record.program_name === 'Holistic Foundations' ||
      /^Holistic Foundations\b/i.test(record.billing_plan_name || record.name || '');
  }

  // Older member and staff responses label every recurring tier "monthly".
  // The same 3_month code was once used for a smaller monthly installment.
  // Match the actual charge, never a minimum, a deposit or a divided total.
  const periods = new Map([[9900, 1], [26700, 3], [47400, 6], [82800, 12]]);
  function tier(record) {
    if (!isFoundations(record) || !['CAD', 'USD'].includes(record.currency) ||
        record.catalog_only || record.external_payment || record.billing_choice === 'weekly' || record.billing_interval === 'weekly') return null;
    const cents = record.amount_cents ?? record.monthly_amount_cents;
    const months = periods.get(cents);
    if (!months || (months === 1 && (record.billing_choice === 'one_time' || record.plan === 'one_time'))) return null;
    const interval = record.billing_interval_months ?? record.interval_count;
    if (interval > 1 && interval !== months) return null;
    const amount = record.currency + ' ' + (cents / 100).toFixed(2);
    const name = months === 1 ? 'Monthly' : months + ' months';
    const period = months === 1 ? '/month · 3-month minimum' :
      ' for ' + name + (months === 3 ? ' paid up front' : '');
    // Advertising cannot extend a saved agreement. Keep an explicit mismatch
    // visible when rendering an enrollment, even if the charge itself matches.
    const minimum = record.commitment_months ?? record.minimum_commitment_months;
    const conflict = months === 1 && Number.isInteger(minimum) && minimum !== 3;
    const savedTerm = conflict ? minimum + (minimum === 1 ? ' month' : ' months') : null;
    const note = conflict ? ' advertised. The saved minimum is ' + savedTerm + '.' : '';
    return {months, name, label: amount + period + note, savedTerm};
  }

  function summary(record) {
    if (!isFoundations(record)) return null;
    const current = tier(record);
    if (current) return current.label;
    if (record.billing_interval === 'weekly' || record.billing_choice === 'weekly' ||
        (record.amount_cents === 8900 && ['CAD', 'USD'].includes(record.currency))) {
      return 'Review the saved billing terms.';
    }
    return null;
  }

  window.RVAFoundationsPricing = Object.freeze({isFoundations, tier, summary});
})();
