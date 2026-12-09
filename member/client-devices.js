(() => {
  'use strict';

  const fields = [
    { key: 'steps', column: 'steps', label: 'Steps', max: 100000, step: 1 },
    { key: 'sleep_duration', column: 'sleep_hours', label: 'Sleep duration', inputLabel: 'Sleep duration (hours)', max: 24, step: 'any' },
    { key: 'active_minutes', column: 'active_minutes', label: 'Active minutes', max: 1440, step: 1 },
  ];
  const extraMetrics = new Map([['resting_heart_rate', 'Resting heart rate'], ['active_energy', 'Active energy']]);
  const providers = [
    ['apple_health', 'Apple Health', 'Requires an iPhone app with HealthKit access.'],
    ['health_connect', 'Android Health Connect', 'Samsung Health can share supported readings through an Android app with Health Connect access.'],
    ['fitbit', 'Fitbit', 'Account sync requires Fitbit authorization.'],
    ['garmin', 'Garmin', 'Account sync requires Garmin Health API access.'],
    ['oura', 'Oura', 'Account sync requires Oura authorization.'],
  ];
  const csvHeader = ['date', ...fields.map(field => field.column)].join(',');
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

  function readingsForDay(day, values, limits) {
    const date = new Date(day + 'T12:00:00Z');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(date.getTime()) ||
        !date.toISOString().startsWith(day) || day < limits.start || day > limits.end) {
      throw new Error('Enter a date from the past 90 days, including today.');
    }
    const readings = fields.flatMap((field, index) => {
      const input = values[index]?.trim() ?? '';
      if (!input) return [];
      const value = Number(input);
      if (!/^(?:\d+(?:\.\d+)?|\.\d+)$/.test(input) || !Number.isFinite(value) || value < 0 || value > field.max ||
          (field.step === 1 && !Number.isInteger(value))) {
        throw new Error(`${field.label} must be between 0 and ${formatter.format(field.max)}${field.step === 1 ? ' as a whole number' : ''}.`);
      }
      return [{ metric_key: field.key, day, value }];
    });
    if (!readings.length) throw new Error('Add at least one reading.');
    return readings;
  }

  function parseDailyCSV(text, limits) {
    const [header, ...rows] = text.replace(/^\uFEFF/, '').trim().split(/\r?\n/);
    if (header?.trim() !== csvHeader) throw new Error(`Use the CSV headers ${csvHeader}.`);
    if (!rows.length || rows.length > 90) throw new Error('The CSV must contain 1 to 90 daily rows.');
    const days = new Set();
    return rows.flatMap((row, index) => {
      const [day, ...values] = row.split(',').map(value => value.trim());
      if (values.length !== fields.length) throw new Error(`Row ${index + 2} must have four columns.`);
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
    if (reading.source === 'csv') return 'CSV import';
    if (reading.source === 'manual') return 'Manual entry';
    if (reading.source === 'sync') return reading.provider || 'Device sync';
    return 'Profile entry';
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
    form.append(dateLabel);
    const inputs = fields.map(field => {
      const label = node(document, 'label', field.inputLabel ?? field.label);
      const input = node(document, 'input');
      input.name = field.column;
      input.type = 'number';
      input.min = 0;
      input.max = field.max;
      input.step = field.step;
      label.append(input);
      form.append(label);
      return input;
    });
    const save = node(document, 'button', 'Save reading');
    save.type = 'submit';
    const manualStatus = status(document, '');
    form.append(save, manualStatus);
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
    connections.append(connectionStatus, connectionList);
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
      historyStatus.textContent = rows.length ? 'Recent readings' : 'Saved and synchronized readings will appear here.';
      if (!rows.length) return;
      const table = node(document, 'table');
      const header = table.createTHead().insertRow();
      for (const label of ['Date', 'Metric', 'Value', 'Source']) {
        const heading = node(document, 'th', label);
        heading.scope = 'col';
        header.append(heading);
      }
      const body = table.createTBody();
      for (const row of rows) {
        const date = new Date(row.recorded_at);
        const label = fields.find(field => field.key === row.metric_key)?.label ?? extraMetrics.get(row.metric_key);
        if (!label || !Number.isFinite(date.getTime()) || !Number.isFinite(Number(row.value))) continue;
        const tr = body.insertRow();
        const displayDate = row.source === 'manual' || row.source === 'csv' ? utcDate.format(date) : localDate.format(date);
        for (const value of [displayDate, label, [formatter.format(row.value), row.unit].filter(Boolean).join(' '), describeSource(row)]) {
          tr.insertCell().textContent = value;
        }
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
      let values;
      try { values = readingsForDay(day.value, inputs.map(input => input.value), limits); }
      catch (error) { manualStatus.textContent = error.message; return; }
      const inputSnapshot = inputs.map(input => input.value);
      save.disabled = true;
      const saved = await store('manual', values, manualStatus);
      if (!current()) return;
      if (saved) inputs.forEach((input, index) => { if (input.value === inputSnapshot[index]) input.value = ''; });
      save.disabled = false;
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
