// TEST display data only. Current managed intervals match main 6b6f97d.
// R6 and R10 preserve historical labels outside the current four-tier catalog.
export const catalog = Object.freeze([
  { id: 'R5',  cents: 9900,  months: 1,  legacy: false, name: 'Managed monthly' },
  { id: 'R6',  cents: 10000, months: 1,  legacy: true,  name: 'Flex monthly' },
  { id: 'R7',  cents: 26700, months: 3,  legacy: false, name: 'Managed quarterly' },
  { id: 'R8',  cents: 47400, months: 6,  legacy: false, name: 'Managed semiannual' },
  { id: 'R9',  cents: 82800, months: 12, legacy: false, name: 'Managed annual' },
  { id: 'R10', cents: 94800, months: 12, legacy: true,  name: 'Established annual' },
].map(Object.freeze));

const cad = cents => 'CA$' + (cents / 100).toFixed(2);

export function planTerms(id) {
  const plan = catalog.find(row => row.id === id);
  if (!plan) return null;
  const period = plan.months === 1 ? 'month' : plan.months + ' months';
  const label = plan.legacy ? 'TEST · Historical only' : 'TEST';
  const display = `${label} · ${plan.name} · ${cad(plan.cents)} per ${period}`;
  return Object.freeze({ ...plan, display });
}

// #350 6e80e2f enrollment terms. The prepaid election is a separate first
// amount, not the managed quarterly cadence or three monthly installments.
export function enrollmentTerms(id) {
  if (id !== 'R1' && id !== 'R3' && id !== 'R4') return null;
  const prepaid = id === 'R4';
  const firstCents = prepaid ? 26700 : 9900;
  const monthlyCents = 9900;
  const nextMonths = prepaid ? 3 : 1;
  const minimumMonths = 3;
  const creditCents = 9900;
  const coverage = prepaid ? 'the first three months' : 'the first month';
  const delay = prepaid ? 'three calendar months' : 'one calendar month';
  const display = `TEST · Three-month minimum. ${cad(firstCents)} covers ${coverage}. ` +
    `The ${cad(creditCents)} Good Faith deposit counts once toward the first payment. ` +
    `There is no separate deposit charge. The next ${cad(monthlyCents)} payment is due ` +
    `${delay} after the first payment, then monthly.`;
  return Object.freeze({ id, firstCents, monthlyCents, nextMonths, minimumMonths, creditCents, display });
}
