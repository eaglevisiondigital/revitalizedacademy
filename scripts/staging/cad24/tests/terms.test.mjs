import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as terms from '../preview/terms.mjs';

const { catalog, planTerms, enrollmentTerms } = terms;
const expected = [
  ['R5', 9900, 1, false, 'Managed monthly', 'CA$99.00 per month'],
  ['R6', 10000, 1, true, 'Flex monthly', 'CA$100.00 per month'],
  ['R7', 26700, 3, false, 'Managed quarterly', 'CA$267.00 per 3 months'],
  ['R8', 47400, 6, false, 'Managed semiannual', 'CA$474.00 per 6 months'],
  ['R9', 82800, 12, false, 'Managed annual', 'CA$828.00 per 12 months'],
  ['R10', 94800, 12, true, 'Established annual', 'CA$948.00 per 12 months'],
];

test('Only the three display exports are public', () => {
  assert.deepEqual(Object.keys(terms).sort(), ['catalog', 'enrollmentTerms', 'planTerms']);
});

test('H1 · exactly four current plans and two historical originals, fixed order', () => {
  assert.deepEqual(catalog.map(p => p.id), ['R5', 'R6', 'R7', 'R8', 'R9', 'R10']);
  assert.deepEqual(catalog.filter(p => !p.legacy).map(p => p.id), ['R5', 'R7', 'R8', 'R9']);
  assert.ok(Object.isFrozen(catalog));
  assert.throws(() => catalog.pop(), TypeError);
});

for (const [id, cents, months, legacy, name, amount] of expected) {
  test(id + ' · catalog amount, cadence and historical status', () => {
    const row = catalog.find(p => p.id === id);
    assert.deepEqual(row, {id, cents, months, legacy, name});
    assert.ok(Object.isFrozen(row));
    assert.throws(() => { row.cents = 1; }, TypeError);
    const offer = planTerms(id);
    assert.ok(Object.isFrozen(offer));
    assert.deepEqual(offer, {...row, display: ['TEST', ...(legacy ? ['Historical only'] : []), name, amount].join(' · ')});
    assert.equal(enrollmentTerms(id), null);
  });
}

for (const [id, firstCents, nextMonths, amount, delay] of [
  ['R1', 9900, 1, 'CA$99.00 covers the first month.', 'one calendar month'],
  ['R3', 9900, 1, 'CA$99.00 covers the first month.', 'one calendar month'],
  ['R4', 26700, 3, 'CA$267.00 covers the first three months.', 'three calendar months'],
]) {
  test(id + ' · correct first amount and CA$99 monthly after covered period', () => {
    const result = enrollmentTerms(id);
    assert.ok(Object.isFrozen(result));
    assert.deepEqual(result, {
      id, firstCents, monthlyCents: 9900, nextMonths, minimumMonths: 3, creditCents: 9900,
      display: result.display,
    });
    assert.ok(result.display.startsWith('TEST · Three-month minimum. ' + amount));
    assert.ok(result.display.endsWith('The next CA$99.00 payment is due ' + delay + ' after the first payment, then monthly.'));
    assert.equal(planTerms(id), null);
  });
  test(id + ' · Good Faith counts once, no second charge or deduction', () => {
    const result = enrollmentTerms(id);
    assert.equal(result.display.split('Good Faith').length, 2);
    assert.ok(result.display.includes('CA$99.00 Good Faith deposit counts once toward the first payment. There is no separate deposit charge.'));
    assert.doesNotMatch(result.display, /CA\$(?:0|89|168|198|297|366)\.00/);
    assert.throws(() => { result.creditCents = 0; }, TypeError);
  });
}

test('R4 and R7 share an initial amount but never a renewal cadence', () => {
  const prepaid = enrollmentTerms('R4'), managed = planTerms('R7');
  assert.equal(prepaid.firstCents, managed.cents);
  assert.notEqual(prepaid.monthlyCents, managed.cents);
  assert.doesNotMatch(prepaid.display, /quarterly|per 3 months/i);
  assert.doesNotMatch(managed.display, /monthly|Good Faith/i);
});

test('Only exact in-scope string IDs resolve, without coercion or defaults', () => {
  for (const invalid of [undefined, null, 4, 7, false, [], ['R4'], new String('R5'),
    {toString() { throw Error('unwanted conversion'); }}, Symbol('R5'),
    '', 'R2', 'R11', 'R30', 'R04', 'r4', ' R4', 'R7 ', 'R1\n', '__proto__', 'constructor']) {
    assert.equal(planTerms(invalid), null);
    assert.equal(enrollmentTerms(invalid), null);
  }
});
