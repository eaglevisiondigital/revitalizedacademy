(() => {
  'use strict';

  const number = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });
  const date = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

  function element(document, tag, text) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function table(document, summaryLabel, columns, rows) {
    const details = element(document, 'details');
    details.className = 'rva-progress-details';
    const grid = element(document, 'table');
    grid.className = 'rva-progress-table';
    const header = grid.createTHead().insertRow();
    for (const column of columns) {
      const cell = element(document, 'th', column);
      cell.scope = 'col';
      header.append(cell);
    }
    const body = grid.createTBody();
    for (const row of rows) {
      const cells = body.insertRow();
      for (const value of row) cells.insertCell().textContent = value;
    }
    details.append(element(document, 'summary', summaryLabel), grid);
    return details;
  }

  function labeledInput(document, parent, label, attributes) {
    const field = element(document, 'label', label);
    const input = element(document, 'input');
    Object.assign(input, attributes, { required: true });
    field.append(input);
    parent.append(field);
    return input;
  }

  function localMinute(value) {
    return new Date(value.getTime() - value.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  }

  function mount(root, { client, isCurrent, headingTag = 'h3' }) {
    const document = root.ownerDocument;
    const current = () => root.isConnected && isCurrent();
    const heading = element(document, headingTag, 'Workout heart-rate zones');
    const results = element(document, 'div');
    const message = element(document, 'p');
    message.setAttribute('role', 'status');

    const add = element(document, 'details');
    add.className = 'rva-progress-details';
    const pulseForm = element(document, 'form');
    pulseForm.className = 'rva-progress-zone-form';
    const pulse = labeledInput(document, pulseForm, 'Workout pulse (bpm)', { type: 'number', min: 1, max: 300, step: 'any' });
    const time = labeledInput(document, pulseForm, 'Recorded date and time', { type: 'datetime-local', value: localMinute(new Date()) });
    const savePulse = element(document, 'button', 'Save reading');
    savePulse.type = 'submit';
    pulseForm.append(savePulse);
    add.append(element(document, 'summary', 'Enter a workout pulse reading'), pulseForm);

    const settings = element(document, 'details');
    settings.className = 'rva-progress-details';
    const cutoffForm = element(document, 'form');
    cutoffForm.className = 'rva-progress-zone-form';
    const inputs = [2, 3, 4, 5].map(zone => labeledInput(document, cutoffForm, `Zone ${zone} starts at (bpm)`, {
      type: 'number', min: 2, max: 300, step: 1,
    }));
    const saveCutoffs = element(document, 'button', 'Save cutoffs');
    saveCutoffs.type = 'submit';
    const clearCutoffs = element(document, 'button', 'Clear cutoffs');
    clearCutoffs.type = 'button';
    clearCutoffs.hidden = true;
    cutoffForm.append(saveCutoffs, clearCutoffs);
    settings.append(element(document, 'summary', 'Set personal zone cutoffs'),
      element(document, 'p', 'Use the bpm cutoffs from your training plan or device settings.'), cutoffForm);

    root.append(heading, element(document, 'p', 'Recorded workout readings from the past 30 days. Totals count recorded samples in each zone.'),
      results, add, settings, message);

    function setBusy(busy) {
      for (const control of root.querySelectorAll('input, button')) control.disabled = busy;
    }

    function render(data) {
      results.replaceChildren();
      const cutoffs = data.cutoffs || [];
      inputs.forEach((input, index) => { input.value = cutoffs[index] ?? ''; });
      clearCutoffs.hidden = cutoffs.length === 0;
      if (cutoffs.length === 0) {
        results.append(element(document, 'p', 'Set your personal cutoffs to see zones. You can still save and view pulse readings.'));
      } else if (data.counts.length) {
        const counts = new Map(data.counts.map(row => [row.zone, row]));
        const ranges = [`Below ${cutoffs[0]}`, ...cutoffs.slice(0, 3).map((start, index) => `${start} to <${cutoffs[index + 1]}`), `${cutoffs[3]} and above`];
        const rows = ranges.map((range, index) => {
          const zone = index + 1;
          return [`Zone ${zone}`, range, counts.get(zone)?.entered ?? 0, counts.get(zone)?.device ?? 0];
        });
        const totals = table(document, 'Zone totals (readings)', ['Zone', 'bpm', 'Entered', 'Device'], rows);
        totals.open = true;
        results.append(totals);
      }
      if (data.readings.length === 0) {
        results.append(element(document, 'p', 'No timed workout pulse readings yet. Enter one below or sync from your device.'));
      } else {
        const rows = data.readings.map(reading => [date.format(new Date(reading.recorded_at)), number.format(reading.bpm),
          reading.zone ? `Zone ${reading.zone}` : '—', reading.source === 'entered' ? 'Entered' : 'Device']);
        results.append(table(document, 'Recent timed readings', ['Recorded', 'bpm', 'Zone', 'Source'], rows));
      }
    }

    async function refresh(success = '') {
      try {
        const { data, error } = await client.rpc('get_my_wave2_workout_zones');
        if (error || !data) throw error || new Error('Empty workout zone response');
        if (!current()) return;
        render(data);
        message.textContent = success;
      } catch {
        if (current()) message.textContent = `${success ? `${success} ` : ''}Workout readings could not be refreshed. Reopen Metrics to try again.`;
      } finally {
        if (current()) setBusy(false);
      }
    }

    async function save(operation, args, feedback, afterSave = () => {}) {
      setBusy(true);
      message.textContent = 'Saving…';
      try {
        const { error } = await client.rpc(operation, args);
        if (error) throw error;
      } catch {
        if (current()) {
          message.textContent = 'Could not save. Check your entries and try again.';
          setBusy(false);
        }
        return;
      }
      if (!current()) return;
      afterSave();
      await refresh(feedback);
    }

    pulseForm.addEventListener('submit', event => {
      event.preventDefault();
      const bpm = pulse.valueAsNumber;
      const recorded = new Date(time.value);
      if (!Number.isFinite(bpm) || bpm < 1 || bpm > 300 || !Number.isFinite(recorded.getTime()) ||
          localMinute(recorded) !== time.value || recorded > new Date() || Date.now() - recorded.getTime() > 30 * 86400000) {
        message.textContent = 'Enter a pulse from 1 to 300 bpm and a time in the past 30 days.';
        return;
      }
      void save('save_my_wave2_workout_pulse', { p_bpm: bpm, p_recorded_at: recorded.toISOString() }, 'Workout pulse saved.',
        () => { pulse.value = ''; });
    });

    cutoffForm.addEventListener('submit', event => {
      event.preventDefault();
      const cutoffs = inputs.map(input => input.valueAsNumber);
      if (!cutoffs.every((value, index) => Number.isInteger(value) && value >= 2 && value <= 300 &&
          (index === 0 || value > cutoffs[index - 1]))) {
        message.textContent = 'Enter four increasing whole-number cutoffs from 2 to 300 bpm.';
        return;
      }
      void save('set_my_wave2_workout_zones', { p_cutoffs: cutoffs }, 'Personal cutoffs saved.');
    });
    clearCutoffs.addEventListener('click', () => {
      void save('set_my_wave2_workout_zones', { p_cutoffs: null }, 'Personal cutoffs cleared.');
    });

    setBusy(true);
    message.textContent = 'Loading workout readings…';
    void refresh();
  }

  window.RVAWorkoutZones = Object.freeze({ mount });
})();
