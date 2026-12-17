(() => {
  'use strict';
  if (window.RVALocalDay) return;

  // Date-only values belong to the device calendar. A local day can last
  // 23 or 25 hours, and midnight itself can be skipped in some time zones.
  function current(now = new Date()) {
    const pad = n => String(n).padStart(2, '0');
    const date = [now.getFullYear(), pad(now.getMonth() + 1), pad(now.getDate())].join('-');
    return { date, zone: Intl.DateTimeFormat().resolvedOptions().timeZone };
  }

  let previous = current();
  let timer;
  function pause() {
    window.clearTimeout(timer);
  }
  function check() {
    pause();
    if (document.visibilityState === 'hidden') return;
    const now = new Date();
    const next = new Date(now);
    next.setHours(24, 0, 0, 0);
    // A foreground system clock or time-zone adjustment may not fire a
    // visibility event. This recheck performs no network requests by itself.
    timer = window.setTimeout(check, Math.max(1, Math.min(60000, next - now)));
    const before = previous;
    previous = current(now);
    if (previous.date !== before.date || previous.zone !== before.zone) {
      window.dispatchEvent(new CustomEvent('rva:local-day', {
        detail: { previousDate: before.date, ...previous },
      }));
    }
  }

  window.RVALocalDay = Object.freeze({ current });
  window.addEventListener('pagehide', pause);
  window.addEventListener('pageshow', check);
  window.addEventListener('focus', check);
  document.addEventListener('visibilitychange', check);
  check();
})();
