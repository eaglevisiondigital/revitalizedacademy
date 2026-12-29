(() => {
  'use strict';

  // Treat diary keys as calendar dates, including across DST and month ends.
  const monthLabel = new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const dayLabel = new Intl.DateTimeFormat(undefined, { dateStyle: 'long', timeZone: 'UTC' });
  const dateKey = date => date.toISOString().slice(0, 10);

  function open({ document, client, contactId, today, isCurrent, hideCycle }) {
    const card = document.createElement('section');
    card.className = 'rva-progress-card rva-cycle';
    card.innerHTML = `
      <h2>Period and ovulation</h2>
      <p>Only you can see your entries. Choose a day to record what you noticed.</p>
      <div class="rva-cycle-month">
        <button type="button" data-cycle="previous" aria-label="Previous month">‹</button>
        <h3 aria-live="polite"></h3>
        <button type="button" data-cycle="next" aria-label="Next month">›</button>
        <button type="button" data-cycle="today">Today</button>
      </div>
      <div class="rva-cycle-grid" role="group" aria-label="Choose a day"></div>
      <fieldset hidden>
        <legend></legend>
        <label><input type="checkbox" data-cycle="period"><span class="rva-cycle-period"></span>Period</label>
        <label><input type="checkbox" data-cycle="ovulation"><span class="rva-cycle-ovulation"></span>Ovulation</label>
        <button type="button" data-cycle="save">Save day</button>
      </fieldset>
      <p role="status"></p>
      <button type="button" data-cycle="retry" hidden>Try again</button>`;
    const control = name => card.querySelector(`[data-cycle="${name}"]`);
    const grid = card.querySelector('.rva-cycle-grid');
    const editor = card.querySelector('fieldset');
    const status = card.querySelector('[role="status"]');
    const period = control('period');
    const ovulation = control('ovulation');
    const save = control('save');
    const active = () => isCurrent() && card.isConnected;
    const entries = new Map();
    let selected = today;
    let month;
    let busy = false;

    function updateSave() {
      const saved = entries.get(selected);
      save.textContent = saved && !period.checked && !ovulation.checked ? 'Remove entry' : 'Save day';
      save.disabled = busy || (Boolean(saved?.period) === period.checked && Boolean(saved?.ovulation) === ovulation.checked);
    }

    function choose(day) {
      selected = day;
      for (const button of grid.querySelectorAll('button')) {
        const current = button.dataset.day === day;
        button.tabIndex = current ? 0 : -1;
        button.setAttribute('aria-pressed', String(current));
      }
      editor.querySelector('legend').textContent = dayLabel.format(Date.parse(day));
      const saved = entries.get(day);
      period.checked = saved?.period === true;
      ovulation.checked = saved?.ovulation === true;
      status.textContent = '';
      updateSave();
    }

    function renderDays() {
      grid.replaceChildren();
      for (const name of ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa']) {
        const heading = document.createElement('span');
        heading.textContent = name;
        grid.append(heading);
      }
      const date = new Date(month);
      const start = date.getUTCMonth();
      while (date.getUTCMonth() === start) {
        const day = dateKey(date);
        const number = date.getUTCDate();
        const button = document.createElement('button');
        button.type = 'button';
        button.dataset.day = day;
        button.textContent = number;
        if (number === 1) button.style.gridColumnStart = date.getUTCDay() + 1;
        if (day === today) button.setAttribute('aria-current', 'date');
        const label = [dayLabel.format(date)];
        const marks = document.createElement('span');
        for (const key of ['period', 'ovulation']) {
          if (!entries.get(day)?.[key]) continue;
          label.push(key);
          const mark = document.createElement('span');
          mark.className = 'rva-cycle-' + key;
          marks.append(mark);
        }
        button.setAttribute('aria-label', label.join(', '));
        button.append(marks);
        button.addEventListener('click', () => choose(day));
        button.addEventListener('keydown', event => {
          const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key];
          if (!step) return;
          event.preventDefault();
          const next = grid.querySelectorAll('button')[number - 1 + step];
          if (next) { choose(next.dataset.day); next.focus(); }
        });
        grid.append(button);
        date.setUTCDate(number + 1);
      }
      choose(selected);
    }

    function lock(value) {
      busy = value;
      card.setAttribute('aria-busy', String(value));
      for (const button of card.querySelectorAll('button')) button.disabled = value;
      editor.disabled = value;
      updateSave();
    }

    async function request(name, args) {
      try {
        const { data, error, status } = await client.rpc(name, { p_expected_contact_id: contactId, ...args });
        if (!active()) return;
        if (error?.code === '42501' || status === 401 || status === 403) hideCycle();
        else if (!error) return data;
      } catch { /* Keep failed reads distinct from empty months. */ }
    }

    async function load(day) {
      if (busy || !isCurrent()) return;
      selected = day;
      month = day.slice(0, 7) + '-01';
      card.querySelector('h3').textContent = monthLabel.format(Date.parse(month));
      editor.hidden = control('retry').hidden = true;
      grid.replaceChildren();
      entries.clear();
      lock(true);
      status.textContent = 'Loading entries…';
      const rows = await request('get_my_cycle_month', { p_month: month });
      if (!active()) return;
      lock(false);
      const valid = row => typeof row?.period === 'boolean' && typeof row.ovulation === 'boolean' &&
        (row.period || row.ovulation) && typeof row.day === 'string' && row.day.startsWith(month.slice(0, 8)) &&
        Number.isFinite(Date.parse(row.day)) && dateKey(new Date(row.day)) === row.day;
      if (!Array.isArray(rows) || !rows.every(valid)) {
        status.textContent = 'We couldn’t load this month.';
        control('retry').hidden = false;
        return;
      }
      for (const row of rows) entries.set(row.day, row);
      editor.hidden = false;
      renderDays();
    }

    save.addEventListener('click', async () => {
      if (busy || !active() || editor.hidden) return;
      const entry = { period: period.checked, ovulation: ovulation.checked };
      const removing = !entry.period && !entry.ovulation;
      lock(true);
      status.textContent = 'Saving…';
      const ok = await request('set_my_cycle_day', {
        p_day: selected, p_period: entry.period, p_ovulation: entry.ovulation
      });
      if (!active()) return;
      lock(false);
      if (ok !== true) {
        status.textContent = 'We couldn’t confirm the change. Try saving again.';
        return;
      }
      if (removing) entries.delete(selected);
      else entries.set(selected, entry);
      renderDays();
      status.textContent = removing ? 'Entry removed.' : 'Entry saved.';
    });
    for (const input of [period, ovulation]) {
      input.addEventListener('change', () => { status.textContent = ''; updateSave(); });
    }
    for (const [name, offset] of [['previous', -1], ['next', 1]]) {
      control(name).addEventListener('click', () => {
        const date = new Date(month);
        date.setUTCMonth(date.getUTCMonth() + offset);
        if (date.getUTCFullYear() > 0 && date.getUTCFullYear() <= 9999) void load(dateKey(date));
      });
    }
    control('today').addEventListener('click', () => load(today));
    control('retry').addEventListener('click', () => load(selected));
    void load(today);
    return card;
  }

  window.RVAMemberCycle = Object.freeze({ open });
})();
