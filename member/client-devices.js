(() => {
  'use strict';

  const csvFields = [
    { key: 'steps', column: 'steps', label: 'Steps', max: 100000, step: 1 },
    { key: 'sleep_duration', column: 'sleep_hours', label: 'Sleep duration', inputLabel: 'Sleep duration (hours)', max: 24, step: 'any' },
    { key: 'active_minutes', column: 'active_minutes', label: 'Active minutes', max: 1440, step: 1 },
  ];
  const manualGroups = [
    { key: 'activity', label: 'Steps and activity', fields: [csvFields[0], { ...csvFields[2], step: 'any' },
      { key: 'workouts', label: 'Workouts completed', max: 50, step: 1 },
    ] },
    { key: 'sleep', label: 'Sleep', text: 'Enter your sleep duration. Add stage times if you have them.', fields: [
      csvFields[1],
      { key: 'sleep_light_minutes', label: 'Light sleep', inputLabel: 'Light sleep (minutes)', max: 1440, step: 'any' },
      { key: 'sleep_deep_minutes', label: 'Deep sleep', inputLabel: 'Deep sleep (minutes)', max: 1440, step: 'any' },
      { key: 'sleep_rem_minutes', label: 'REM sleep', inputLabel: 'REM sleep (minutes)', max: 1440, step: 'any' },
      { key: 'sleep_awake_minutes', label: 'Awake during sleep', inputLabel: 'Awake during sleep (minutes)', max: 1440, step: 'any' },
      { key: 'sleep_unclassified_minutes', label: 'Sleep stage unknown', inputLabel: 'Sleep stage unknown (minutes)', max: 1440, step: 'any' },
    ] },
    { key: 'heart', label: 'Pulse and heart-rate variability', text: 'Copy your measured value. Enter HRV only when you know the measurement method.', fields: [
      { key: 'resting_heart_rate', label: 'Resting pulse', inputLabel: 'Resting pulse (bpm)', min: 1, max: 300, step: 'any' },
      { key: 'heart_rate', label: 'Pulse', inputLabel: 'Pulse (bpm)', min: 1, max: 300, step: 'any' },
      { key: 'heart_rate_variability_sdnn', label: 'HRV (SDNN)', inputLabel: 'HRV SDNN (ms)', max: 1000, step: 'any' },
      { key: 'heart_rate_variability_rmssd', label: 'HRV (RMSSD)', inputLabel: 'HRV RMSSD (ms)', max: 1000, step: 'any' },
    ] },
    { key: 'workout', label: 'Workout heart rate', fields: [
      { key: 'workout_heart_rate', label: 'Workout heart rate', inputLabel: 'Average workout pulse (bpm)', min: 1, max: 300, step: 'any' },
    ] },
    { key: 'breathing', label: 'Blood oxygen and breathing', text: 'Copy your measured blood oxygen or breathing rate.', fields: [
      { key: 'oxygen_saturation', label: 'Blood oxygen', inputLabel: 'Blood oxygen (SpO₂ %)', max: 100, step: 'any' },
      { key: 'respiratory_rate', label: 'Respiratory rate', inputLabel: 'Respiratory rate (breaths/min)', min: 1, max: 150, step: 'any' },
    ] },
    { key: 'bp', label: 'Blood pressure', text: 'Use a blood pressure cuff. A compatible connected cuff can sync through Apple Health or Android Health Connect. You can also type both numbers from your cuff here.', fields: [
      { key: 'blood_pressure_systolic', label: 'Systolic blood pressure', inputLabel: 'Systolic (top number, mmHg)', min: 1, max: 400, step: 'any' },
      { key: 'blood_pressure_diastolic', label: 'Diastolic blood pressure', inputLabel: 'Diastolic (bottom number, mmHg)', min: 1, max: 400, step: 'any' },
    ] },
    { key: 'weight', label: 'Check-in weight', fields: [
      { key: 'weight', label: 'Weight', min: 50, max: 1000, step: 'any' },
      { key: 'bmi', label: 'BMI', inputLabel: 'Measured BMI', min: 5, max: 150, step: 'any' },
    ] },
    { key: 'temperature', label: 'Skin temperature', text: 'Copy the measured skin temperature or the deviation from your own baseline.', fields: [
      { key: 'skin_temperature_c', label: 'Skin temperature', inputLabel: 'Skin temperature (°C)', min: 15, max: 50, step: 'any' },
      { key: 'skin_temperature_delta_c', label: 'Skin temperature deviation', inputLabel: 'Skin temperature deviation (°C)', min: -20, max: 20, step: 'any' },
    ] },
  ];
  const metricLabels = new Map(manualGroups.flatMap(group => group.fields.map(field => [field.key, field.label])));
  metricLabels.set('heart_rate_variability', 'Heart-rate variability');
  metricLabels.set('active_energy', 'Active energy');
  const poundsPerKilogram = 2.20462262185;
  const providers = [
    ['apple_health', 'Apple Health', 'Requires an iPhone app with HealthKit access.'],
    ['health_connect', 'Android Health Connect', 'Samsung Health can share supported readings through an Android app with Health Connect access.'],
  ];
  const csvHeader = ['date', ...csvFields.map(field => field.column)].join(',');
  const formatter = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });
  const utcDate = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeZone: 'UTC' });
  const localDate = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

  function dayKey(date) {
    return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map(value => String(value).padStart(2, '0')).join('-');
  }

  function dateLimits() {
    const today = new Date();
    const start = new Date(today);
    start.setDate(start.getDate() - 89);
    return { start: dayKey(start), end: dayKey(today) };
  }

  function readingsForDay(day, values, limits, fields = csvFields) {
    const date = new Date(day + 'T12:00:00Z');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(date.getTime()) ||
        !date.toISOString().startsWith(day) || day < limits.start || day > limits.end) {
      throw new Error('Enter a date from the past 90 days, including today.');
    }
    const readings = fields.flatMap((field, index) => {
      const input = values[index]?.trim() ?? '';
      if (!input) return [];
      const value = Number(input);
      const minimum = field.min ?? 0;
      const syntax = minimum < 0 ? /^-?(?:\d+(?:\.\d+)?|\.\d+)$/ : /^(?:\d+(?:\.\d+)?|\.\d+)$/;
      if (!syntax.test(input) || !Number.isFinite(value) || value < minimum || value > field.max ||
          (field.step === 1 && !Number.isInteger(value))) {
        throw new Error(`${field.label} must be between ${formatter.format(minimum)} and ${formatter.format(field.max)}${field.step === 1 ? ' as a whole number' : ''}.`);
      }
      return [{ metric_key: field.key, day, value }];
    });
    if (!readings.length) throw new Error('Add at least one reading.');
    return readings;
  }

  function manualReadings(day, group, values, limits, weightUnit) {
    if (group.key === 'bp' && values.some(value => !value.trim())) throw new Error('Enter both blood pressure numbers from your cuff.');
    const kilograms = group.key === 'weight' && weightUnit === 'kg';
    const fields = kilograms ? group.fields.map(field => field.key === 'weight' ? { ...field, min: 22.68, max: 453.59 } : field) : group.fields;
    const readings = readingsForDay(day, values, limits, fields);
    if (group.key === 'bp' && readings[0].value <= readings[1].value) {
      throw new Error('The top number must be greater than the bottom number. Check both values on your cuff.');
    }
    if (group.key === 'sleep' && readings.reduce((sum, reading) => sum + (reading.metric_key === 'sleep_duration' ? 0 : reading.value), 0) > 1440) {
      throw new Error('Sleep stages and awake time can total up to 1,440 minutes for one day.');
    }
    const weight = kilograms && readings.find(reading => reading.metric_key === 'weight');
    if (weight) weight.value = Math.round(weight.value * poundsPerKilogram * 100) / 100;
    return readings;
  }

  function parseDailyCSV(text, limits) {
    const [header, ...rows] = text.replace(/^\uFEFF/, '').trim().split(/\r?\n/);
    if (header?.trim() !== csvHeader) throw new Error(`Use the CSV headers ${csvHeader}.`);
    if (!rows.length || rows.length > 90) throw new Error('The CSV must contain 1 to 90 daily rows.');
    const days = new Set();
    return rows.flatMap((row, index) => {
      const [day, ...values] = row.split(',').map(value => value.trim());
      if (values.length !== csvFields.length) throw new Error(`Row ${index + 2} must have four columns.`);
      if (days.has(day)) throw new Error(`Row ${index + 2} repeats an earlier date.`);
      days.add(day);
      return readingsForDay(day, values, limits);
    });
  }

  function node(document, tag, text) {
    const el = document.createElement(tag);
    if (text !== undefined) el.textContent = text;
    return el;
  }

  function section(document, title) {
    const card = node(document, 'section');
    card.className = 'rva-devices-card';
    card.append(node(document, 'h2', title));
    return card;
  }

  function status(document, text) {
    const message = node(document, 'p', text);
    message.setAttribute('role', 'status');
    return message;
  }

  function describeSource(reading) {
    if (reading.metric_key.startsWith('blood_pressure_')) {
      if (reading.source === 'manual') return 'Entered from cuff';
      if (reading.source === 'sync' && reading.source_kind === 'cuff') {
        const store = providers.find(([key]) => key === reading.provider_key)?.[1];
        return store ? `Connected cuff · ${store}` : 'Connected cuff';
      }
      return null;
    }
    if (reading.source === 'csv') return 'CSV import';
    if (reading.source === 'manual') return 'Entered';
    if (reading.source === 'sync') return reading.provider ? `Device · ${reading.provider}` : 'Device';
    return 'Profile entry';
  }

  function selectOption(document, select, value, label) {
    const option = node(document, 'option', label);
    option.value = value;
    select.append(option);
  }

  function manualForm(document, limits) {
    const form = node(document, 'form');
    const day = node(document, 'input');
    day.name = 'reading-date';
    day.type = 'date';
    day.min = limits.start;
    day.max = limits.end;
    day.value = limits.end;
    day.required = true;
    const dateLabel = node(document, 'label', 'Date');
    dateLabel.append(day);

    const kindLabel = node(document, 'label', 'Reading type');
    const kind = node(document, 'select');
    kind.name = 'reading-type';
    kindLabel.append(kind);
    form.append(kindLabel, dateLabel);

    const groups = manualGroups.map(group => {
      selectOption(document, kind, group.key, group.label);
      const fieldset = node(document, 'fieldset');
      fieldset.setAttribute('aria-label', group.label);
      if (group.text) fieldset.append(node(document, 'p', group.text));
      if (group.key === 'bp') {
        const link = node(document, 'a', 'Manage health app connections');
        link.href = '/member/account/#wearables';
        fieldset.append(link);
      }
      const inputs = group.fields.map(field => {
        const label = node(document, 'label', field.inputLabel ?? field.label);
        const input = node(document, 'input');
        input.name = field.column || field.key;
        input.type = 'number';
        input.min = field.min ?? 0;
        input.max = field.max;
        input.step = field.step;
        input.required = group.key === 'bp';
        label.append(input);
        fieldset.append(label);
        return input;
      });
      form.append(fieldset);
      return { group, fieldset, inputs };
    });

    const weight = groups.find(({ group }) => group.key === 'weight');
    const units = node(document, 'select');
    units.name = 'weight-unit';
    selectOption(document, units, 'lb', 'Pounds (lb)');
    selectOption(document, units, 'kg', 'Kilograms (kg)');
    const unitLabel = node(document, 'label', 'Unit');
    unitLabel.append(units);
    weight.inputs[0].parentElement.after(unitLabel);
    units.addEventListener('change', () => {
      const pounds = units.value === 'lb';
      const [input] = weight.inputs;
      input.min = pounds ? 50 : 22.68;
      input.max = pounds ? 1000 : 453.59;
    });

    const selectGroup = () => groups.forEach(({ group, fieldset }) => {
      fieldset.hidden = group.key !== kind.value;
      fieldset.disabled = fieldset.hidden;
    });
    kind.addEventListener('change', selectGroup);
    selectGroup();
    return { form, day, kind, units, activeGroup: () => groups.find(({ group }) => group.key === kind.value) };
  }

  function mount({ root, client, isCurrent = () => true }) {
    const document = root.ownerDocument;
    const limits = dateLimits();
    let active = true;
    const current = () => active && isCurrent();
    let importRun = 0;
    let pendingCSV = [];
    let loading = 0;

    const view = node(document, 'div');
    view.className = 'rva-devices';
    const manual = section(document, 'Log a reading');
    manual.append(node(document, 'p', 'You can enter readings without connecting a device.'));
    const { form, day, kind, units, activeGroup } = manualForm(document, limits);
    const save = node(document, 'button', 'Save reading');
    save.type = 'submit';
    const manualStatus = status(document, '');
    form.append(save, manualStatus);
    kind.addEventListener('change', () => { manualStatus.textContent = ''; });
    manual.append(form);

    const importCard = section(document, 'Import device readings');
    const example = node(document, 'a', 'Download CSV template');
    example.download = 'rva-device-readings.csv';
    example.href = 'data:text/csv;charset=utf-8,' + encodeURIComponent(`${csvHeader}\n${limits.end},6500,7.5,30\n`);
    importCard.append(node(document, 'p', 'Use the template to transfer daily totals from a watch, ring, or health app. Keep only the readings you want to save.'), example);
    const file = node(document, 'input');
    file.type = 'file';
    file.accept = '.csv,text/csv';
    const fileLabel = node(document, 'label', 'Daily readings CSV');
    fileLabel.append(file);
    const importButton = node(document, 'button', 'Save imported readings');
    importButton.type = 'button';
    importButton.disabled = true;
    const importStatus = status(document, '');
    importCard.append(fileLabel, importButton, importStatus);

    const readings = section(document, 'Reading history');
    const historyStatus = status(document, 'Loading readings…');
    const history = node(document, 'div');
    history.className = 'rva-devices-history';
    readings.append(historyStatus, history);
    const connections = section(document, 'Health app connections');
    const connectionStatus = status(document, 'Loading connection history…');
    const connectionList = node(document, 'dl');
    const manageConnections = node(document, 'a', 'Open wearable settings');
    manageConnections.href = '/member/account/#wearables';
    connections.append(connectionStatus, connectionList, manageConnections);
    view.append(manual, importCard, readings, connections);
    root.replaceChildren(view);

    function renderConnections(rows) {
      connectionList.replaceChildren();
      for (const [key, label, details] of providers) {
        const record = rows.find(connection => connection.provider_key === key);
        const last = new Date(record?.last_successful_sync_at || NaN);
        const synced = record?.status === 'connected' && Number.isFinite(last.getTime());
        const detail = synced ? `Last sync ${localDate.format(last)}` : details;
        connectionList.append(node(document, 'dt', label), node(document, 'dd', detail));
      }
    }

    function renderReadings(rows) {
      history.replaceChildren();
      const visible = rows.flatMap(row => {
        const date = new Date(row.recorded_at);
        const label = metricLabels.get(row.metric_key);
        const source = label && describeSource(row);
        if (!source || !Number.isFinite(date.getTime()) || row.value == null || !Number.isFinite(Number(row.value))) return [];
        const displayDate = row.source === 'manual' || row.source === 'csv' ? utcDate.format(date) : localDate.format(date);
        return [{ displayDate, label, value: [formatter.format(row.value), row.unit].filter(Boolean).join(' '), source }];
      });
      historyStatus.textContent = visible.length ? 'Recent readings' : 'Saved and synchronized readings will appear here.';
      if (!visible.length) return;
      const table = node(document, 'table');
      const header = table.createTHead().insertRow();
      for (const label of ['Date', 'Metric', 'Value', 'Source']) {
        const heading = node(document, 'th', label);
        heading.scope = 'col';
        header.append(heading);
      }
      const body = table.createTBody();
      for (const reading of visible) {
        const tr = body.insertRow();
        for (const value of [reading.displayDate, reading.label, reading.value]) {
          tr.insertCell().textContent = value;
        }
        const badge = node(document, 'span', reading.source);
        badge.className = 'rva-devices-source';
        tr.insertCell().append(badge);
      }
      history.append(table);
    }

    async function refresh() {
      const run = ++loading;
      try {
        const { data, error } = await client.rpc('get_my_wave2_device_profile');
        if (!current() || run !== loading) return;
        if (error || !Array.isArray(data?.readings) || !Array.isArray(data?.connections)) throw error || new Error();
        renderReadings(data.readings);
        renderConnections(data.connections);
        connectionStatus.textContent = 'Use manual entry or a CSV for devices without an active connection.';
      } catch {
        if (!current() || run !== loading) return;
        history.replaceChildren();
        historyStatus.textContent = 'Reading history could not be loaded.';
        connectionStatus.textContent = 'Connection history could not be loaded.';
        const retry = node(document, 'button', 'Retry');
        retry.type = 'button';
        retry.addEventListener('click', refresh, { once: true });
        history.replaceChildren(retry);
      }
    }

    async function store(source, values, feedback) {
      feedback.textContent = 'Saving readings…';
      try {
        const { data, error } = await client.rpc('save_my_wave2_device_readings', { p_source: source, p_readings: values });
        if (!current()) return false;
        if (error || data !== values.length) throw error || new Error();
        feedback.textContent = data === 1 ? 'Reading saved.' : `${data} readings saved.`;
        await refresh();
        return true;
      } catch {
        if (current()) feedback.textContent = 'Readings could not be saved. Try again.';
        return false;
      }
    }

    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (!current() || save.disabled) return;
      const { group, fieldset, inputs } = activeGroup();
      const inputSnapshot = inputs.map(input => input.value);
      let values;
      try { values = manualReadings(day.value, group, inputSnapshot, limits, units.value); }
      catch (error) { manualStatus.textContent = error.message; return; }
      save.disabled = true;
      kind.disabled = true;
      day.disabled = true;
      fieldset.disabled = true;
      const saved = await store('manual', values, manualStatus);
      if (!current()) return;
      if (saved) inputs.forEach((input, index) => { if (input.value === inputSnapshot[index]) input.value = ''; });
      save.disabled = false;
      kind.disabled = false;
      day.disabled = false;
      fieldset.disabled = false;
    });

    file.addEventListener('change', async () => {
      const run = ++importRun;
      const selected = file.files[0];
      pendingCSV = [];
      importButton.disabled = true;
      importStatus.textContent = '';
      if (!selected) return;
      if (selected.size > 32 * 1024) {
        importStatus.textContent = 'Choose a daily readings CSV under 32 KB.';
        return;
      }
      try {
        const data = parseDailyCSV(await selected.text(), limits);
        if (!current() || run !== importRun) return;
        pendingCSV = data;
        importStatus.textContent = `${data.length} ${data.length === 1 ? 'reading' : 'readings'} ready to save.`;
        importButton.disabled = false;
      } catch (error) {
        if (current() && run === importRun) importStatus.textContent = error.message;
      }
    });

    importButton.addEventListener('click', async () => {
      if (!current() || importButton.disabled || !pendingCSV.length) return;
      importButton.disabled = true;
      file.disabled = true;
      const saved = await store('csv', pendingCSV, importStatus);
      if (!current()) return;
      if (saved) {
        pendingCSV = [];
        file.value = '';
      }
      importButton.disabled = saved;
      file.disabled = false;
    });
    refresh();
    return () => { active = false; };
  }

  window.RVAClientDevices = Object.freeze({ mount, parseDailyCSV });
})();
