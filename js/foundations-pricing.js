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

  // Published descriptions and benefit lists can outlive an offer. Keep the
  // page's own price and fall back to approved copy for any affected field.
  // Never edit a saved catalog record, an invoice or agreement text.
  function stalePrice(text) {
    if (typeof text !== 'string') return false;
    const normalized = text.normalize('NFKC').replace(/&(?:dollar|#0*36|#x0*24);/gi, '$')
      .replace(/&nbsp;|\s+/gi, ' ').replace(/eighty[- ]nine/gi, '89');
    return /(?:\$|\bCAD|\bUSD)\s*89(?!\d|[.,]\d*[1-9])/i.test(normalized) ||
      /\b89(?:[.,]00)?\s*(?:dollars?\b|CAD\b|USD\b|\$|(?:\/|per |a |each )?\s*(?:month(?:ly)?|mo|mth)\b)/i.test(normalized);
  }

  function catalogCopy(row) {
    if (!isFoundations(row) && (row?.program_code || row?.plan_code ||
        !/^Holistic Foundations\b/i.test(row?.program_name || ''))) return row;
    const copy = {...row};
    if (stalePrice(row.name)) copy.name = 'Holistic Foundations';
    if (stalePrice(row.program_name)) copy.program_name = 'Holistic Foundations';
    if (stalePrice(row.billing_plan_name)) copy.billing_plan_name = 'Holistic Foundations';
    if (stalePrice(row.description)) copy.description = null;
    if (Array.isArray(row.inclusions) && row.inclusions.some(stalePrice)) {
      const retained = row.inclusions.filter(item => !stalePrice(item));
      copy.inclusions = retained.length ? retained : null;
    }
    return copy;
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
    if ((record.amount_cents ?? record.monthly_amount_cents) === 8900 && ['CAD', 'USD'].includes(record.currency)) {
      return 'Review the saved billing terms. New memberships cost $99 a month with a 3-month minimum, or $267 for the first three months up front.';
    }
    if (record.billing_interval === 'weekly' || record.billing_choice === 'weekly') return 'Review the saved billing terms.';
    return null;
  }

  window.RVAFoundationsPricing = Object.freeze({isFoundations, tier, summary, catalogCopy});
})();
