import assert from 'node:assert/strict';
import {test} from 'node:test';
import {invoiceDates} from '../preview/calendar.mjs';

for (const [id, first, second, third] of [
  ['R27', '2024-01-31', '2024-02-29', '2024-03-31'],
  ['R27', '2100-01-31', '2100-02-28', '2100-03-31'],
  ['R28', '2027-01-31', '2027-04-30', '2027-07-31'],
  ['R28', '2099-11-30', '2100-02-28', '2100-05-30'],
  ['R29', '2023-08-31', '2024-02-29', '2024-08-31'],
  ['R29', '2024-08-31', '2025-02-28', '2025-08-31'],
]) {
  test(id + ' restores the original day after clipping ' + first, () => {
    assert.deepEqual(invoiceDates(id, first, 3), [first, second, third]);
  });
}

test('Only R27, R28 and R29 are accepted', () => {
  for (const id of ['R26','R30','r27','R27 ','annual',12,1,['R27'],null,undefined,{},Symbol()]) {
    assert.equal(invoiceDates(id, '2024-01-01', 2), null);
  }
});

test('Count is an integer between one and twelve', () => {
  for (const count of [-1,0,1.5,13,'1',null,undefined,{},true,NaN,Infinity,2n]) {
    assert.equal(invoiceDates('R28', '2024-01-01', count), null);
  }
  for (let n = 1; n <= 12; n++) {
    const dates = invoiceDates('R28', '2024-01-01', n);
    assert.equal(dates.length, n);
    assert.ok(Object.isFrozen(dates));
    assert.throws(() => { dates[0] = '2026-01-01'; }, TypeError);
  }
});

test('Calendar dates must be real and canonical', () => {
  for (const date of ['2023-02-29','1900-02-29','2024-04-31','2024-01-32','2024-00-01','2024-13-01',
    '2024-02-00','2024-2-09','2024-01-01\n',' 2024-01-01','2024-01-01T00:00:00Z','0000-01-01',
    '9999-01-01','10000-01-01',null,[],['2024-02-29'],undefined,20240229,{},new Date(0)]) {
    assert.equal(invoiceDates('R29', date, 1), null);
  }
});

test('Four-digit output bounds and early years hold across year changes', () => {
  assert.deepEqual(invoiceDates('R27','0001-01-01',1), ['0001-01-01']);
  assert.deepEqual(invoiceDates('R27','0004-01-31',2), ['0004-01-31','0004-02-29']);
  assert.deepEqual(invoiceDates('R28','0099-12-31',2), ['0099-12-31','0100-03-31']);
  assert.deepEqual(invoiceDates('R29','9998-12-31',3), ['9998-12-31','9999-06-30','9999-12-31']);
  assert.equal(invoiceDates('R29','9998-12-31',4), null);
  assert.equal(invoiceDates('R28','9998-12-31',6), null);
});

// Independent oracle enumerates UTC days directly, including enough months after
// the last anchor for a full twelve-cycle half-year schedule.
const months = [];
for (let stamp = Date.UTC(2000,0,1); stamp < Date.UTC(2406,0,1); stamp += 86400000) {
  const day = new Date(stamp).toISOString().slice(0,10);
  if (day.endsWith('-01')) months.push([]);
  months.at(-1).push(day);
}
for (const [id, step] of [['R27',1],['R28',3],['R29',6]]) {
  test(id + ' compares 12 dates for all 146,097 anchors from 2000 through 2399', () => {
    let checks = 0;
    for (let i = 0; i < 4800; i++) {
      for (const [dayIndex, first] of months[i].entries()) {
        const actual = invoiceDates(id, first, 12);
        assert.equal(actual.length, 12);
        for (let j = 0; j < 12; j++) {
          const target = months[i + j * step];
          assert.equal(actual[j], target[dayIndex] ?? target.at(-1));
          checks++;
        }
      }
    }
    assert.equal(checks, 1753164);
  });
}
