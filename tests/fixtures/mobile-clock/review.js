// Simulate a device one second before midnight. The deployed local-day
// timer runs normally. This harness never sends the application's day event.
(() => {
  'use strict';
  const Native = window.Date;
  const start = new Native(2026, 11, 15, 23, 59, 59).getTime();
  let begin;
  window.Date = class extends Native {
    static now() {
      return start + (begin === undefined ? 0 : Math.min(1000, Math.floor(performance.now() - begin)));
    }
    constructor(...args) { super(...(args.length ? args : [window.Date.now()])); }
  };
  window.addEventListener('DOMContentLoaded', () => {
    const bar = document.querySelector('#clock-review');
    for (const item of document.body.children) {
      if (item !== bar) item.inert = true;
    }
    const action = bar.querySelector('button');
    const stamp = bar.querySelector('output');
    const show = () => {
      const mission = document.querySelector('#health-mission');
      if (mission) mission.scrollIntoView({block:'center'});
    };
    bar.querySelector('select').addEventListener('change', event => {
      const option = event.target.selectedOptions[0];
      const dest = new URL(option.value,location.href);
      if (dest.origin === location.origin && dest.pathname.startsWith('/previews/local-day/')) location.assign(dest.href);
    });
    action.onclick = () => {
      if (begin !== undefined) return location.reload();
      action.disabled = true;
      action.textContent = 'Running…';
      begin = performance.now();
    };
    window.addEventListener('rva:local-day', event => {
      if (begin === undefined || event.detail.date !== '2026-12-16') return;
      stamp.textContent = 'Dec 16 · 00:00:00';
      action.textContent = 'Restart';
      action.disabled = false;
      setTimeout(show,100);
    });
    setTimeout(show,150);
  });
})();
