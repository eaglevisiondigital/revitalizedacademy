// Shared by Member Home and Habit Tracker. Only an authorized foreground
// visit or a real interaction can record use. The midnight timer only reads.
(() => {
  'use strict';

  function localDay(date = new Date()) {
    return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
      .map(part => String(part).padStart(2, '0')).join('-');
  }

  const zone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

  function connect(client, onChange, onUse) {
    let current;
    let timer;

    function reset() {
      clearTimeout(timer);
      current = undefined;
    }

    function watch() {
      clearTimeout(timer);
      if (!current) return;
      const now = new Date();
      const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
      // A bounded recheck also catches device clock/zone changes and sleep.
      timer = setTimeout(watch, Math.min(midnight - now, 60000));
      const day = localDay(now);
      const timeZone = zone();
      if (current.day !== day || current.timeZone !== timeZone) {
        current = { userId: current.userId, day, timeZone };
        onChange(day);
      }
    }

    async function visit(scope) {
      try {
        const { data, error } = await client.rpc('record_my_member_day', {
          p_time_zone: scope.timeZone,
        });
        scope.recorded = !error && data === scope.day;
        return scope.recorded;
      } catch {
        // A failed receipt must not prevent reads. Retry on the next use.
        return false;
      } finally {
        scope.pending = undefined;
      }
    }

    function record() {
      if (!current || document.visibilityState !== 'visible' || current.recorded) return;
      return current.pending ||= visit(current);
    }

    async function open(userId) {
      if (current?.userId !== userId) {
        reset();
        current = { userId, day: localDay(), timeZone: zone() };
      }
      watch();
      const scope = current;
      await record();
      return current === scope && scope.day === localDay() ? scope.day : undefined;
    }

    async function interact(event) {
      if (!event.isTrusted || !current) return;
      if (current.recorded && current.day === localDay()) return;
      watch();
      const scope = current;
      if (scope.pending || scope.recorded) return;
      if (await record() && scope === current && scope.day === localDay()) onUse?.(scope.day);
    }

    window.addEventListener('focus', watch);
    window.addEventListener('pageshow', watch);
    document.addEventListener('visibilitychange', watch);
    for (const type of ['pointerdown', 'keydown', 'wheel']) {
      document.addEventListener(type, interact, { capture: true, passive: true });
    }
    return { open, reset };
  }

  window.RVAMemberDay = Object.freeze({ localDay, connect });
})();
