// Preview only. The schedule is a list of date strings with no persistence or payment action.
function daysInMonth(year, month) {
  if (month === 2) {
    const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
    return leap ? 29 : 28;
  }
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

/** Return 1–12 frozen draft due dates, including the first, or null on invalid input. */
export function invoiceDates(id, firstDueDate, count) {
  const step = id === 'R27' ? 1 : id === 'R28' ? 3 : id === 'R29' ? 6 : 0;
  if (!step || !Number.isInteger(count) || count < 1 || count > 12) return null;
  if (typeof firstDueDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(firstDueDate)) return null;
  const [year, month, day] = firstDueDate.split('-').map(Number);
  // Same first-date bounds as the invoice series command in #350.
  if (year < 1 || year > 9998 || month < 1 || month > 12 ||
      day < 1 || day > daysInMonth(year, month)) return null;

  const dates = [];
  for (let i = 0; i < count; i++) {
    // Always retain the original day. A short month clips just that cycle.
    const offset = month - 1 + i * step;
    const y = year + Math.floor(offset / 12);
    if (y > 9999) return null;
    const m = offset % 12 + 1;
    const d = Math.min(day, daysInMonth(y, m));
    dates.push([String(y).padStart(4, '0'), String(m).padStart(2, '0'), String(d).padStart(2, '0')].join('-'));
  }
  return Object.freeze(dates);
}
