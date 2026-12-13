(() => {
  'use strict';

  const svgNS = 'http://www.w3.org/2000/svg';
  const shortDate = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' });
  const longDate = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeZone: 'UTC' });
  const measurement = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });
  const metricDefinitions = [
    { label: 'Energy', keys: ['energy', 'energy_level'], icon: 'M12 2 4 18h5l1 4h4l1-4h5L12 2Zm0 19v-9m0 4-3-3m3 3 3-3' },
    { label: 'Sleep', keys: ['sleep_hours', 'sleep_duration'], icon: 'M19.7 15a8 8 0 0 1-10.7-10.7A8 8 0 1 0 19.7 15Z M16 4v5m-2.5-2.5h5' },
    { label: 'Mood', keys: ['mood', 'mood_score'], icon: 'M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19m0-14-1.5 1.5m-11 11L5 19m7-12a5 5 0 1 1 0 10 5 5 0 0 1 0-10Z' },
    { label: 'Body Fat', keys: ['body_fat', 'body_fat_percent'], icon: 'M5 20H3v-4a4 4 0 0 1 8 0v4H9m6 0h-2v-4a4 4 0 0 1 8 0v4h-2M5 7a2 2 0 1 1 4 0 2 2 0 0 1-4 0Zm10 0a2 2 0 1 1 4 0 2 2 0 0 1-4 0Z' }
  ];
  const measurementFields = new Map([
    ['weight', { label: 'Weight', unit: 'lb', min: 0.01 }],
    ['vo2_max', { label: 'VO2 Max', unit: 'mL/kg/min', min: 0.01 }],
    ['energy', { label: 'Energy', unit: '1–10', min: 1, max: 10, step: 1 }],
    ['sleep_hours', { label: 'Sleep', unit: 'hours', min: 0, max: 24 }],
    ['mood', { label: 'Mood', unit: '1–10', min: 1, max: 10, step: 1 }],
    ['body_fat', { label: 'Body Fat', unit: '%', min: 0, max: 100 }],
    ['bristol_stool_type', { label: 'Bristol Stool Chart (BMs)', unit: 'type', min: 1, max: 7, step: 1 }],
    ['muscle_mass', { label: 'Muscle Mass', unit: 'lb', min: 0.01 }],
    ['body_fat_mass', { label: 'Body Fat Mass', unit: 'lb', min: 0 }],
    ['waist', { label: 'Waist', unit: 'in', min: 0.01 }],
    ['thigh', { label: 'Thigh', unit: 'in', min: 0.01 }],
    ['arm', { label: 'Arm', unit: 'in', min: 0.01 }],
    ['neck', { label: 'Neck', unit: 'in', min: 0.01 }]
  ]);
  const additionalMeasurements = ['bristol_stool_type', 'muscle_mass', 'body_fat_mass', 'vo2_max', 'waist', 'thigh', 'arm', 'neck'];
  const bristolTypes = [
    'Separate hard lumps', 'Lumpy sausage shape', 'Sausage shape with surface cracks',
    'Smooth, soft sausage or snake', 'Soft blobs with clear edges', 'Mushy pieces with ragged edges', 'Watery with no solid pieces'
  ];
  const photoPhases = new Map([['before', 'Before'], ['after', 'After']]);
  const photoExtensions = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
  const photoAccept = 'image/jpeg,image/png,image/webp,image/heic,image/heif,.jpg,.jpeg,.png,.webp,.heic,.heif';
  const heifBrands = new Set(['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis', 'hevm', 'hevs']);
  const photoMaxBytes = 15 * 1024 * 1024;
  let instance = 0;

  function element(document, tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function svgElement(document, tag, attributes) {
    const node = document.createElementNS(svgNS, tag);
    for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
    return node;
  }

  function dateStamp(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return NaN;
    const stamp = Date.parse(value);
    return Number.isFinite(stamp) && new Date(stamp).toISOString().startsWith(value) ? stamp : NaN;
  }

  function normalizeWeight(rows) {
    return rows.map((row) => ({
      id: row?.id,
      canConfirm: row?.can_confirm === true,
      inTrend: row?.in_trend !== false,
      date: dateStamp(row?.date),
      value: row?.value,
      unit: typeof row?.unit === 'string' ? row.unit.trim() : ''
    })).filter((row) => Number.isFinite(row.date) && Number.isFinite(row.value) && row.value >= 0)
      .sort((left, right) => left.date - right.date);
  }

  function validCount(value) {
    return Number.isSafeInteger(value) && value >= 0;
  }

  function normalizeHabits(rows) {
    return rows.map((row) => ({ date: dateStamp(row?.date), completed: row?.completed, total: row?.total }))
      .filter((row) => Number.isFinite(row.date) && validCount(row.completed) && validCount(row.total) && row.total > 0 && row.completed <= row.total)
      .sort((left, right) => left.date - right.date);
  }

  function percentage(completed, total) {
    return Math.round(completed * 100 / total);
  }

  function withUnit(value, unit) {
    if (unit === '%') return `${measurement.format(value)}%`;
    if (unit === '1-10') return `${measurement.format(value)}/10`;
    return [measurement.format(value), unit].filter(Boolean).join(' ');
  }

  function appendTable(document, card, label, columns, rows) {
    const details = element(document, 'details', 'rva-progress-details');
    const summary = element(document, 'summary', '', label);
    const table = element(document, 'table', 'rva-progress-table');
    const head = table.createTHead().insertRow();
    for (const name of columns) {
      const title = element(document, 'th', '', name);
      title.scope = 'col';
      head.append(title);
    }
    const body = table.createTBody();
    for (const row of rows) {
      const tr = body.insertRow();
      for (const value of row) tr.insertCell().textContent = value;
    }
    details.append(summary, table);
    card.append(details);
    return details;
  }

  function renderChart(document, rows, ticks, { habit = false, unit = '' } = {}) {
    const chart = element(document, 'div', 'rva-progress-chart');
    chart.setAttribute('aria-hidden', 'true');
    const plot = element(document, 'div', 'rva-progress-plot');
    const axis = element(document, 'div', 'rva-progress-axis');
    const minimum = ticks[0];
    const maximum = ticks.at(-1);
    const day = 86400000;
    const first = rows[0].date;
    const last = rows.at(-1).date;
    const width = 1000;
    const height = 280;
    const bars = habit ? Math.min(width / ((last - first) / day + 2), 110) : 0;
    const inset = habit ? bars / 2 : 0;
    const x = (stamp) => last === first ? width / 2 : inset + (stamp - first) / (last - first) * (width - inset * 2);
    const y = (value) => (maximum - value) / (maximum - minimum) * height;
    const svg = svgElement(document, 'svg', { viewBox: `0 0 ${width} ${height}`, preserveAspectRatio: 'none', focusable: 'false' });

    for (const tick of ticks) {
      const line = element(document, 'span', 'rva-progress-gridline');
      const label = element(document, 'span', 'rva-progress-tick', withUnit(tick, unit));
      line.style.top = label.style.top = `${y(tick) / height * 100}%`;
      plot.append(line);
      axis.append(label);
    }

    if (habit) {
      for (const row of rows) {
        const top = y(row.value);
        svg.append(svgElement(document, 'rect', {
          class: 'rva-progress-bar', x: x(row.date) - bars * 0.34, y: Math.min(top, height - 2),
          width: bars * 0.68, height: Math.max(height - top, 2)
        }));
      }
    } else {
      const line = rows.map((row) => `${x(row.date)},${y(row.value)}`).join(' ');
      svg.append(svgElement(document, 'polygon', { points: `${x(first)},${height} ${line} ${x(last)},${height}`, class: 'rva-progress-area' }));
      svg.append(svgElement(document, 'polyline', { points: line, class: 'rva-progress-line', 'vector-effect': 'non-scaling-stroke' }));
    }
    plot.append(svg);
    if (!habit) {
      for (const row of rows) {
        const point = element(document, 'span', 'rva-progress-point');
        point.style.left = `${x(row.date) / width * 100}%`;
        point.style.top = `${y(row.value) / height * 100}%`;
        plot.append(point);
      }
    }

    const dates = element(document, 'div', 'rva-progress-dates');
    const labels = last - first >= 10 * day ? [first, first + (last - first) / 2, last] : [...new Set([first, last])];
    for (const date of labels) {
      const label = element(document, 'span', '', shortDate.format(date));
      label.style.left = `${x(date) / width * 100}%`;
      if (first !== last && date === first) label.className = 'rva-progress-date-first';
      if (first !== last && date === last) label.className = 'rva-progress-date-last';
      dates.append(label);
    }
    chart.append(axis, plot, dates);
    return chart;
  }

  function weightTicks(rows) {
    const values = rows.map((row) => row.value);
    const low = Math.min(...values);
    const high = Math.max(...values);
    const approximateStep = Math.max((high - low) / 3, 0.25);
    const scale = 10 ** Math.floor(Math.log10(approximateStep));
    const step = [1, 2, 2.5, 5, 10].map((value) => value * scale).find((value) => value >= approximateStep);
    const bottom = Math.max(0, Math.floor(low / step) - Number(low % step === 0));
    const top = Math.max(bottom + 3, Math.ceil(high / step) + Number(high % step === 0));
    return Array.from({ length: top - bottom + 1 }, (_, index) => (bottom + index) * step);
  }

  function empty(document, text) {
    return element(document, 'p', 'rva-progress-empty', text);
  }

  function cardHeading(document, card, headingTag, title, value) {
    const head = element(document, 'div', 'rva-progress-card-heading');
    head.append(element(document, headingTag, '', title));
    if (value) head.append(element(document, 'span', 'rva-progress-badge', value));
    card.append(head);
  }

  const kilogramsPerPound = 0.45359237;

  function weightUnits(document, selected) {
    const select = element(document, 'select');
    select.append(element(document, 'option', '', 'lb'), element(document, 'option', '', 'kg'));
    select.value = selected;
    return select;
  }

  function weightCard(document, rows, headingTag, overview, options) {
    const card = element(document, 'section', 'rva-progress-card rva-progress-weight');
    cardHeading(document, card, headingTag, 'Weight trend');
    if (!rows?.length) {
      card.append(empty(document, rows ? 'Recorded weights will appear here.' : 'Weight history is unavailable.'));
      return card;
    }

    const label = element(document, 'label', 'rva-progress-weight-unit', 'Display weight in ');
    const picker = weightUnits(document, options.unit);
    label.append(picker);
    const trend = element(document, 'div');
    function draw() {
      const unit = picker.value;
      const converted = rows.filter(row => row.inTrend && (row.unit === 'lb' || row.unit === 'kg')).map(row => ({
        ...row, value: row.unit === unit ? row.value
          : unit === 'lb' ? row.value / kilogramsPerPound : row.value * kilogramsPerPound
      }));
      const comparable = [...new Map(converted.map(row => [row.date, row])).values()];
      const latest = comparable.at(-1);
      if (!latest) {
        trend.replaceChildren(empty(document, 'Record a weight in pounds or kilograms to see a trend for this period.'));
        return;
      }
      const current = element(document, 'p', 'rva-progress-current');
      current.append(element(document, 'strong', '', withUnit(latest.value, unit)),
        element(document, 'span', '', `Latest · ${longDate.format(latest.date)}`));
      trend.replaceChildren(current);
      if (comparable.length > 1) trend.append(renderChart(document, comparable, weightTicks(comparable), { unit }));
    }
    picker.addEventListener('change', () => {
      options.setUnit(picker.value);
      draw();
    });
    draw();
    card.append(label, trend);
    if (!overview) {
      appendTable(document, card, 'Recorded weights', ['Date', 'Recorded weight'], rows.slice().reverse().map(row => [
        longDate.format(row.date), withUnit(row.value, row.unit)
      ]));
      const legacy = rows.filter(row => row.canConfirm && row.id);
      if (options.confirm && legacy.length) {
        const review = element(document, 'details');
        review.append(element(document, 'summary', '', 'Correct the unit on an earlier entry'));
        review.append(element(document, 'p', 'rva-progress-note',
          'Choose the unit you actually used for the recorded number. The original entry details are retained.'));
        for (const row of legacy.slice().reverse()) {
          const form = element(document, 'form', 'rva-progress-weight-review');
          const label = element(document, 'label', '', `${longDate.format(row.date)} · ${measurement.format(row.value)} · Original unit `);
          const unit = weightUnits(document, '');
          const placeholder = element(document, 'option', '', 'Choose unit');
          placeholder.value = '';
          unit.prepend(placeholder);
          unit.value = '';
          unit.required = true;
          label.append(unit);
          const save = element(document, 'button', '', 'Confirm unit');
          const message = element(document, 'p', 'rva-progress-note');
          message.setAttribute('role', 'status');
          form.append(label, save, message);
          form.addEventListener('submit', async event => {
            event.preventDefault();
            if (save.disabled || !form.reportValidity()) return;
            save.disabled = true;
            const result = await options.confirm(row.id, unit.value);
            if (form.isConnected && result !== 'saved') {
              message.textContent = 'Unit confirmation failed. Reload Progress and check the entry.';
              save.disabled = false;
            }
          });
          review.append(form);
        }
        card.append(review);
      }
    }
    if (options.confirmed) {
      const message = element(document, 'p', 'rva-progress-note', 'Weight unit confirmed.');
      message.setAttribute('role', 'status');
      card.append(message);
    }
    return card;
  }

  function labsCard(document, rows, headingTag, saveLab) {
    const card = element(document, 'section', 'rva-progress-card rva-progress-measurement');
    cardHeading(document, card, headingTag, 'Labs');
    if (rows?.length) {
      appendTable(document, card, 'Recorded lab results', ['Collected', 'Test', 'Result'], rows.map(row => [
        longDate.format(dateStamp(row.collected_on)), row.test_name, [row.result, row.unit].filter(Boolean).join(' ')
      ]));
    } else card.append(empty(document, rows ? 'Your recorded lab results will appear here.' : 'Lab results are unavailable.'));
    if (!saveLab) return card;
    const form = element(document, 'form');
    const fields = [
      ['p_test_name', 'Test name', 'text', 120],
      ['p_result', 'Result', 'text', 120],
      ['p_unit', 'Unit (optional)', 'text', 40],
      ['p_collected_on', 'Collection date', 'date', null]
    ];
    for (const [name, caption, type, limit] of fields) {
      const label = element(document, 'label', '', caption);
      const field = element(document, 'input');
      field.name = name;
      field.type = type;
      field.required = name !== 'p_unit';
      if (limit) field.maxLength = limit;
      label.append(field);
      form.append(label);
    }
    const save = element(document, 'button', '', 'Save lab result');
    const message = element(document, 'p', 'rva-progress-note');
    message.setAttribute('role', 'status');
    form.append(save, message);
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (save.disabled || !form.reportValidity()) return;
      save.disabled = true;
      const ok = await saveLab(Object.fromEntries(new FormData(form)));
      if (form.isConnected && !ok) {
        message.textContent = 'The lab result could not be saved. Check the fields and try again.';
        save.disabled = false;
      }
    });
    card.append(form);
    return card;
  }

  function habitCard(document, rows, headingTag, overview = false) {
    const card = element(document, 'section', 'rva-progress-card rva-progress-habits');
    card.classList.toggle('rva-progress-habits-overview', overview);
    cardHeading(document, card, headingTag, overview ? 'Habit check-ins' : 'Habit completion');
    if (!rows?.length) {
      card.append(empty(document, rows ? 'No habit check-ins are scheduled for this period.' : 'Habit history is unavailable.'));
    } else {
      const total = rows.reduce((sum, row) => sum + row.total, 0);
      const completed = rows.reduce((sum, row) => sum + row.completed, 0);
      const rate = percentage(completed, total);
      card.append(element(document, 'strong', 'rva-progress-stat', `${rate}%`),
        element(document, 'p', 'rva-progress-note', `${completed} of ${total} scheduled habit check-ins complete`));

      if (overview) {
        const progress = element(document, 'progress', 'rva-progress-habit-bar');
        progress.max = total;
        progress.value = completed;
        progress.setAttribute('aria-label', 'Scheduled habit check-ins completed');
        card.append(progress);
      } else {
        const points = rows.map(row => ({ date: row.date, value: percentage(row.completed, row.total) }));
        card.append(renderChart(document, points, [0, 25, 50, 75, 100], { habit: true, unit: '%' }));
        appendTable(document, card, 'Daily check-ins', ['Date', 'Completed', 'Scheduled'], rows.slice().reverse().map(row => [longDate.format(row.date), row.completed, row.total]));
      }
    }
    if (overview) {
      const tracker = element(document, 'a', 'rva-progress-habit-link', 'Open Habit Tracker');
      tracker.href = '/member/habits/';
      card.append(tracker);
    }
    return card;
  }

  function nutritionCard(document, nutrition, headingTag) {
    const card = element(document, 'section', 'rva-progress-card rva-progress-nutrition');
    cardHeading(document, card, headingTag, 'Nutrition adherence');
    const { planned, completed, days_with_plan: daysWithPlan, days_with_completion: daysWithCompletion } = nutrition || {};
    if (!validCount(planned) || !validCount(completed) || completed > planned) {
      card.append(empty(document, 'Nutrition adherence is unavailable.'));
      return card;
    }
    if (!planned) {
      card.append(empty(document, 'Meal adherence will appear when a meal plan is assigned.'));
    } else {
      const rate = percentage(completed, planned);
      const meter = element(document, 'meter', 'rva-progress-meter');
      meter.setAttribute('aria-label', 'Scheduled meal completion');
      meter.max = planned;
      meter.value = completed;
      meter.textContent = `${rate}%`;
      card.append(element(document, 'strong', 'rva-progress-stat', `${rate}%`),
        element(document, 'p', 'rva-progress-note', `${completed} of ${planned} scheduled meals complete`), meter);
    }

    const counts = [];
    if (planned && validCount(daysWithPlan) && validCount(daysWithCompletion) && daysWithCompletion <= daysWithPlan) {
      counts.push(['Days with planned meals', daysWithPlan], ['Days with a completed meal', daysWithCompletion]);
    }
    const { logged_entries: loggedEntries, average_logged_adherence: average } = nutrition;
    const hasReportedAverage = loggedEntries > 0 && Number.isFinite(average) && average >= 0 && average <= 100;
    if (validCount(loggedEntries)) counts.push(['Nutrition log entries', loggedEntries]);
    if (hasReportedAverage) counts.push(['Average self-reported adherence', withUnit(average, '%')]);
    if (counts.length) {
      const list = element(document, 'dl', 'rva-progress-nutrition-counts');
      for (const [label, value] of counts) {
        const entry = element(document, 'div');
        entry.append(element(document, 'dt', '', label), element(document, 'dd', '', value));
        list.append(entry);
      }
      card.append(list);
    }
    return card;
  }

  function metricGrid(document, rows, headingTag, showDate) {
    const grid = element(document, 'div', 'rva-progress-grid rva-progress-metrics');
    for (const [index, definition] of metricDefinitions.entries()) {
      const card = element(document, 'section', `rva-progress-card rva-progress-metric rva-progress-metric-${index}`);
      const icon = svgElement(document, 'svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' });
      icon.append(svgElement(document, 'path', { d: definition.icon }));
      const copy = element(document, 'div');
      const reading = rows?.find(row => definition.keys.includes(row.metric_key));
      const value = reading ? withUnit(reading.value_numeric, reading.unit) : rows ? 'Awaiting data' : 'Unavailable';
      cardHeading(document, copy, headingTag, definition.label);
      copy.append(element(document, 'strong', 'rva-progress-metric-value', value));
      if (reading && showDate) copy.append(element(document, 'p', 'rva-progress-note', longDate.format(reading.timestamp)));
      card.append(icon, copy);
      grid.append(card);
    }
    return grid;
  }

  async function showPhotos(card, client, contactId, isCurrent) {
    const document = card.ownerDocument;
    const status = empty(document, 'Loading progress photos…');
    status.setAttribute('role', 'status');
    card.append(status);
    try {
      const { data, error } = await client.from('my_progress_photos')
        .select('set_id,angle,captured_at,created_at,storage_path').eq('contact_id', contactId)
        .order('captured_at', { ascending: false, nullsFirst: false }).order('created_at', { ascending: false }).limit(12);
      if (error) throw error;
      if (!isCurrent() || !card.isConnected) return;
      const photos = data.filter(photo => photo.storage_path?.startsWith(`${contactId}/`));
      if (!photos.length) {
        status.textContent = 'Your progress photos will appear here.';
        return;
      }
      const captured = new Map();
      const setIds = [...new Set(photos.map(photo => photo.set_id).filter(Boolean))];
      if (setIds.length) {
        const sets = await client.from('my_progress_photo_sets').select('set_id,label,captured_on')
          .eq('contact_id', contactId).in('set_id', setIds);
        if (!isCurrent() || !card.isConnected) return;
        for (const row of sets.data || []) captured.set(row.set_id, row);
      }
      const gallery = element(document, 'div', 'rva-progress-photo-grid');
      await Promise.all(photos.map(async photo => {
        const set = captured.get(photo.set_id);
        const intakeLabel = set?.label === 'Intake - Before' ? 'Before' : set?.label === 'Intake - After' ? 'After' : null;
        const label = intakeLabel ?? ({ front: 'Front', side: 'Side', back: 'Back', other: 'Progress' }[photo.angle] || 'Progress');
        const figure = element(document, 'figure');
        const date = Date.parse(set?.captured_on || photo.captured_at || photo.created_at);
        const caption = element(document, 'figcaption', '', Number.isFinite(date) ? `${label} · ${longDate.format(date)}` : label);
        gallery.append(figure);
        try {
          const signed = await client.storage.from('progress-photos').createSignedUrl(photo.storage_path, 300);
          if (!isCurrent() || !card.isConnected) return;
          if (signed.error || !signed.data?.signedUrl) throw new Error('Photo unavailable');
          const image = element(document, 'img');
          image.alt = `${label} progress photo`;
          image.referrerPolicy = 'no-referrer';
          image.loading = 'lazy';
          image.addEventListener('error', () => image.replaceWith(empty(document, 'Photo unavailable.')), { once: true });
          image.src = signed.data.signedUrl;
          figure.append(image, caption);
        } catch {
          figure.append(empty(document, 'Photo unavailable.'), caption);
        }
      }));
      if (isCurrent() && card.isConnected) status.replaceWith(gallery);
    } catch {
      if (isCurrent() && card.isConnected) status.textContent = 'Progress photos are unavailable.';
    }
  }

  function photoType(bytes) {
    const text = (start, end) => String.fromCharCode(...bytes.subarray(start, end));
    if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
    if ([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((value, i) => bytes[i] === value)) return 'image/png';
    if (text(0, 4) === 'RIFF' && text(8, 12) === 'WEBP') return 'image/webp';
    if (text(4, 8) === 'ftyp') {
      if (heifBrands.has(text(8, 12))) return 'image/heic';
      for (let i = 16; i + 4 <= bytes.length; i += 4) {
        if (heifBrands.has(text(i, i + 4))) return 'image/heic';
      }
    }
    return null;
  }

  async function convertHeic(document, file) {
    const url = URL.createObjectURL(file.slice(0, file.size, 'image/heic'));
    try {
      const image = element(document, 'img');
      await new Promise((resolve, reject) => {
        image.onload = resolve;
        image.onerror = reject;
        image.src = url;
      });
      const scale = Math.min(1, 4096 / Math.max(image.naturalWidth, image.naturalHeight));
      const canvas = element(document, 'canvas');
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      const drawing = canvas.getContext('2d');
      if (!drawing || !image.naturalWidth || !image.naturalHeight) throw new Error();
      drawing.drawImage(image, 0, 0, canvas.width, canvas.height);
      const jpeg = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.92));
      if (!jpeg?.size || jpeg.type !== 'image/jpeg' || jpeg.size > photoMaxBytes) throw new Error();
      return jpeg;
    } catch {
      throw new Error('This browser couldn’t read the HEIC photo. Choose a JPEG, PNG or WebP version.');
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  async function prepareIntakePhoto(document, file) {
    if (!file?.size) throw new Error('Choose a photo to upload.');
    if (file.size > photoMaxBytes) throw new Error('Choose a photo that is 15 MB or smaller.');
    const type = photoType(new Uint8Array(await file.slice(0, 64).arrayBuffer()));
    if (type === 'image/heic') return convertHeic(document, file);
    if (!type) throw new Error('Choose a JPEG, PNG or WebP photo.');
    return type === file.type ? file : file.slice(0, file.size, type);
  }

  const uploadErrors = {
    400: 'The upload was rejected. Check the selected photo and captured date, then try again.',
    401: 'Your sign-in could not be verified. Sign in again before retrying.',
    403: 'Your account cannot upload progress photos. Contact ReVitalized Academy if your member access is active.',
    409: 'This upload is still being confirmed. Wait a moment, then retry with the same photo.',
    413: 'The photo is too large to upload. Choose a smaller photo and try again.',
    429: 'Too many upload attempts. Wait a moment, then retry with the same photo.',
  };

  async function sendIntakePhoto(client, isCurrent, body, requestId) {
    if (!isCurrent()) return {};
    try {
      const saved = await client.functions.invoke('progress-photo-upload', { body });
      if (!isCurrent()) return {};
      if (!saved.error && saved.data?.ok === true && saved.data.set_id === requestId) return { ok: true };
      return { message: uploadErrors[saved.error?.context?.status] };
    } catch {
      return {};
    }
  }

  function photoIntakePanel(document, headingTag, uploadPhoto, onSaved) {
    const section = element(document, 'section', 'rva-progress-photo-intake');
    section.id = 'progress-photo-intake';
    section.tabIndex = -1;
    const heading = element(document, headingTag === 'h6' ? 'h6' : `h${Number(headingTag.slice(1)) + 1}`, '', 'Before and after photos');
    heading.id = 'progress-photo-intake-heading';
    section.setAttribute('aria-labelledby', heading.id);
    const help = element(document, 'p', 'rva-progress-note', 'Photos are stored privately in Progress. Choose a JPEG, PNG or WebP up to 15 MB. HEIC works in browsers that can open it.');
    const grid = element(document, 'div', 'rva-progress-photo-intake-grid');

    for (const [phase, name] of photoPhases) {
      const form = element(document, 'form', 'rva-progress-photo-intake-form');
      const fileLabel = element(document, 'label', '', `${name} photo`);
      const file = element(document, 'input');
      file.type = 'file';
      file.accept = photoAccept;
      file.required = true;
      fileLabel.append(file);

      const dateLabel = element(document, 'label', '', `${name} photo date`);
      const date = element(document, 'input');
      date.type = 'date';
      date.required = true;
      const today = new Date();
      const localDate = [today.getFullYear(), today.getMonth() + 1, today.getDate()].map(n => String(n).padStart(2, '0')).join('-');
      date.max = today.toISOString().slice(0, 10);
      date.value = localDate <= date.max ? localDate : date.max;
      dateLabel.append(date);

      const submit = element(document, 'button', '', `Save ${phase} photo`);
      submit.type = 'submit';
      const status = element(document, 'p', 'rva-progress-note');
      status.setAttribute('role', 'status');
      status.hidden = true;
      let requestId;
      let prepared;
      function newSelection() {
        requestId = undefined;
        prepared = undefined;
        status.hidden = true;
      }
      file.addEventListener('change', newSelection);
      date.addEventListener('change', newSelection);
      for (const [input, message] of [[file, 'Choose a photo to upload.'], [date, 'Choose the date the photo was taken.']]) {
        input.addEventListener('invalid', () => {
          status.hidden = false;
          status.textContent = message;
        });
      }

      form.addEventListener('submit', async event => {
        event.preventDefault();
        if (submit.disabled || !form.reportValidity()) return;
        const selected = file.files?.[0];
        status.hidden = false;
        submit.disabled = file.disabled = date.disabled = true;
        status.textContent = `Preparing ${phase} photo…`;
        try {
          prepared ||= await prepareIntakePhoto(document, selected);
        } catch (error) {
          if (form.isConnected) {
            submit.disabled = file.disabled = date.disabled = false;
            status.textContent = error.message;
          }
          return;
        }
        if (!form.isConnected) return;

        requestId ||= crypto.randomUUID();
        const body = new FormData();
        body.append('request_id', requestId);
        body.append('captured_on', date.value);
        body.append('intake_phase', phase);
        body.append('other', prepared, `progress.${photoExtensions[prepared.type]}`);
        status.textContent = `Saving ${phase} photo…`;
        const saved = await uploadPhoto(body, requestId);
        if (!form.isConnected) return;
        submit.disabled = file.disabled = date.disabled = false;
        if (!saved.ok) {
          status.textContent = saved.message || 'Save could not be confirmed. Retry with the same photo.';
          return;
        }
        status.textContent = `${name} photo saved.`;
        file.value = '';
        requestId = undefined;
        prepared = undefined;
        onSaved();
      });
      form.append(fileLabel, dateLabel, submit, status);
      grid.append(form);
    }
    section.append(heading, help, grid);
    return section;
  }

  function measurementCard(document, recordMeasurement, measurementSaved, weightOptions) {
    const card = element(document, 'section', 'rva-progress-card rva-progress-measurement');
    const details = element(document, 'details');
    details.append(element(document, 'summary', '', 'Record a measurement'));
    const form = element(document, 'form');
    const metricLabel = element(document, 'label');
    const picker = element(document, 'select');
    for (const [key, field] of measurementFields) {
      const option = element(document, 'option', '', field.label);
      option.value = key;
      picker.append(option);
    }
    metricLabel.append(element(document, 'span', '', 'Measurement'), picker);

    const valueLabel = element(document, 'label');
    const unit = element(document, 'span');
    const value = element(document, 'input');
    value.type = 'number';
    value.inputMode = 'decimal';
    value.required = true;
    const stoolType = bristolPicker(document);
    const submit = element(document, 'button', '', 'Save measurement');
    submit.type = 'submit';
    const status = element(document, 'p', 'rva-progress-note', measurementSaved ? 'Measurement saved.' : '');
    status.setAttribute('role', 'status');
    status.tabIndex = -1;
    status.hidden = !measurementSaved;
    const weightLabel = element(document, 'label', '', 'Weight unit');
    const weightUnit = weightUnits(document, weightOptions.unit);
    weightLabel.append(weightUnit);
    form.append(metricLabel, weightLabel, valueLabel, submit);
    details.append(form);
    card.append(details, status);

    function setUnit() {
      const field = measurementFields.get(picker.value);
      const useChart = picker.value === 'bristol_stool_type';
      const isWeight = picker.value === 'weight';
      weightLabel.hidden = !isWeight;
      unit.textContent = useChart ? 'Stool type' : `Value (${isWeight ? weightUnit.value : field.unit})`;
      stoolType.disabled = !useChart;
      stoolType.required = useChart;
      valueLabel.replaceChildren(unit, useChart ? stoolType : value);
      value.min = field.min;
      value.max = field.max ?? '';
      value.step = field.step ?? 'any';
      value.value = '';
      stoolType.value = '';
    }
    picker.addEventListener('change', setUnit);
    weightUnit.addEventListener('change', () => {
      weightOptions.setUnit(weightUnit.value);
      unit.textContent = `Value (${weightUnit.value})`;
    });
    setUnit();

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const measurementValue = stoolType.disabled ? value.valueAsNumber : Number(stoolType.value);
      if (submit.disabled || !form.reportValidity() || !Number.isFinite(measurementValue)) return;
      submit.disabled = true;
      status.hidden = false;
      status.textContent = 'Saving measurement…';
      const outcome = await recordMeasurement(picker.value, measurementValue, weightUnit.value);
      if (!card.isConnected) return;
      if (outcome === 'rejected') {
        status.textContent = 'Measurement could not be saved. Check the value and try again.';
        submit.disabled = false;
      } else if (outcome === 'uncertain') {
        status.textContent = 'The save could not be confirmed. Reload Progress and check your readings.';
      }
    });
    return card;
  }

  function bristolPicker(document) {
    const select = element(document, 'select');
    const placeholder = element(document, 'option', '', 'Choose a type');
    placeholder.value = '';
    select.append(placeholder);
    bristolTypes.forEach((description, index) => {
      const type = index + 1;
      const option = element(document, 'option', '', `Type ${type} — ${description}`);
      option.value = String(type);
      select.append(option);
    });
    return select;
  }

  function additionalMeasurementsCard(document, rows, headingTag) {
    const card = element(document, 'section', 'rva-progress-card');
    cardHeading(document, card, headingTag, 'Body measurements and digestion');
    if (!rows) {
      card.append(empty(document, 'These measurements are temporarily unavailable.'));
      return card;
    }
    const byKey = new Map(rows.map(row => [row.metric_key, row]));
    const list = element(document, 'dl', 'rva-progress-reading-list');
    for (const key of additionalMeasurements) {
      const field = measurementFields.get(key);
      const reading = byKey.get(key);
      const collectedOn = Date.parse(reading?.recorded_at);
      const hasValue = typeof reading?.value_numeric === 'number' && Number.isFinite(reading.value_numeric);
      const formatted = hasValue
        ? key === 'bristol_stool_type' ? `Type ${reading.value_numeric}` : withUnit(reading.value_numeric, reading.unit || field.unit)
        : 'No reading yet';
      const item = element(document, 'div');
      const value = element(document, 'dd', '', formatted);
      if (hasValue && Number.isFinite(collectedOn)) {
        value.append(element(document, 'span', 'rva-progress-note', longDate.format(collectedOn)));
      }
      item.append(element(document, 'dt', '', field.label), value);
      list.append(item);
    }
    card.append(list);
    return card;
  }

  function weeklyCheckinCard(document, checkin, saveCheckin, isSaved) {
    const card = element(document, 'section', 'rva-progress-card rva-progress-measurement rva-progress-weekly');
    const details = element(document, 'details');
    const summary = element(document, 'summary', '', 'Weekly check-in');
    const status = element(document, 'p', 'rva-progress-note');
    status.setAttribute('role', 'status');
    details.open = isSaved;
    details.append(summary, status);
    card.append(details);
    if (!checkin || !Array.isArray(checkin.fields) || !checkin.fields.length) {
      status.textContent = 'Weekly check-in is temporarily unavailable. Reload Progress to try again.';
      return card;
    }
    const first = dateStamp(checkin.period_start);
    const last = dateStamp(checkin.period_end);
    if (Number.isFinite(first) && Number.isFinite(last)) {
      status.textContent = `${shortDate.format(first)} – ${longDate.format(last)}`;
    }
    if (['submitted', 'reviewed'].includes(checkin.status)) {
      const message = element(document, 'p', 'rva-progress-note', 'Your check-in for this week is submitted. Any measurements you entered are in Progress.');
      message.tabIndex = -1;
      message.dataset.checkinReceipt = '';
      details.append(message);
      return card;
    }

    const form = element(document, 'form');
    const inputs = new Map();
    for (const field of checkin.fields) {
      const numeric = ['number', 'rating', 'percent'].includes(field.field_type);
      const chart = field.field_key === 'bristol_stool_type';
      const unit = field.metadata?.unit;
      const label = element(document, 'label', '', field.label + (unit && !chart ? ` (${unit})` : '') + (field.required ? ' *' : ''));
      const input = chart ? bristolPicker(document) : element(document, field.field_type === 'textarea' ? 'textarea' : 'input');
      input.required = Boolean(field.required);
      if (numeric && !chart) {
        input.type = 'number';
        input.inputMode = field.field_type === 'rating' ? 'numeric' : 'decimal';
        if (field.minimum_value != null) input.min = field.minimum_value;
        if (field.maximum_value != null) input.max = field.maximum_value;
        input.step = field.metadata?.step ?? (field.field_type === 'rating' ? 1 : 'any');
      }
      if (input.tagName === 'TEXTAREA') { input.rows = 2; input.maxLength = 2000; }
      const existing = checkin.responses?.[field.field_key];
      if (typeof existing === 'number' || typeof existing === 'string') input.value = String(existing);
      label.append(input);
      if (field.help_text && !chart) label.append(element(document, 'small', 'rva-progress-note', field.help_text));
      form.append(label);
      inputs.set(field.field_key, { input, numeric: numeric || chart });
    }
    const submit = element(document, 'button', '', 'Submit weekly check-in');
    submit.type = 'submit';
    const outcome = element(document, 'p', 'rva-progress-note rva-progress-weekly-outcome');
    outcome.setAttribute('role', 'status');
    form.append(submit, outcome);
    details.append(form);
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (submit.disabled || !form.reportValidity()) return;
      const responses = Object.fromEntries([...inputs].flatMap(([key, { input, numeric }]) => {
        const value = input.value.trim();
        return value === '' ? [] : [[key, numeric ? Number(value) : value]];
      }));
      submit.disabled = true;
      outcome.textContent = 'Submitting check-in…';
      const result = await saveCheckin(responses);
      if (!card.isConnected) return;
      if (result === 'rejected') {
        outcome.textContent = 'Review the values in your check-in and try again.';
        submit.disabled = false;
      } else if (result === 'uncertain') {
        outcome.textContent = 'The submission could not be confirmed. Retry to check its status.';
        submit.disabled = false;
      }
    });
    return card;
  }

  function render(target, data, {
    headingLevel = 2, usesPageHeader = false, loadPhotos, uploadPhoto, initialPhotoView = false,
    recordMeasurement, measurementSaved = false, submitCheckin, checkinSaved = false, initialTab = 0, confirmWeight, labSave, weightConfirmed = false, weightUnit
  } = {}) {
    const document = target.ownerDocument;
    const heading = `h${headingLevel}`;
    const cardHeadingTag = `h${Math.min(6, headingLevel + 1)}`;
    const weight = Array.isArray(data?.weight) ? normalizeWeight(data.weight) : null;
    const weightOptions = { unit: weightUnit || (weight?.findLast(row => row.inTrend)?.unit === 'kg' ? 'kg' : 'lb'), confirm: confirmWeight, confirmed: weightConfirmed,
      setUnit(unit) { this.unit = unit; } };
    const habits = Array.isArray(data?.habits) ? normalizeHabits(data.habits) : null;
    const first = dateStamp(data?.start_date);
    const last = dateStamp(data?.end_date);
    const root = element(document, 'div', 'rva-progress');
    const header = element(document, 'header', 'rva-progress-header');
    const intro = element(document, 'div', 'rva-progress-intro');
    if (!usesPageHeader) intro.append(element(document, heading, '', 'Progress'));
    if (Number.isFinite(first) && Number.isFinite(last) && first <= last) {
      const range = first === last ? longDate.format(last) : `${shortDate.format(first)} – ${longDate.format(last)}`;
      intro.append(element(document, 'p', '', range));
    }
    if (intro.childElementCount && !usesPageHeader) header.append(intro);

    const tabs = element(document, 'div', 'rva-progress-tabs');
    tabs.setAttribute('role', 'tablist');
    tabs.setAttribute('aria-label', 'Progress views');
    const panel = element(document, 'div', 'rva-progress-panel');
    panel.setAttribute('role', 'tabpanel');
    panel.tabIndex = 0;
    panel.id = `rva-progress-panel-${++instance}`;
    const buttons = ['Overview', 'Metrics', 'Photos', 'Labs'].map((name, index) => {
      const button = element(document, 'button', '', name);
      button.type = 'button';
      button.id = `${panel.id}-tab-${index}`;
      button.setAttribute('role', 'tab');
      button.setAttribute('aria-controls', panel.id);
      tabs.append(button);
      return button;
    });
    const checkinCard = submitCheckin ? weeklyCheckinCard(document, data?.checkin, submitCheckin, checkinSaved) : null;

    function select(index) {
      buttons.forEach((button, position) => {
        button.tabIndex = position === index ? 0 : -1;
        button.setAttribute('aria-selected', String(position === index));
      });
      panel.setAttribute('aria-labelledby', buttons[index].id);
      panel.classList.toggle('rva-progress-panel-overview', index === 0);
      if (index === 0) {
        panel.replaceChildren(
          weightCard(document, weight, cardHeadingTag, true, weightOptions),
          habitCard(document, habits, cardHeadingTag, true),
          metricGrid(document, data?.metrics, cardHeadingTag, false)
        );
        if (recordMeasurement) panel.append(measurementCard(document, (key, value, unit) => recordMeasurement(key, value, 0, unit), measurementSaved, weightOptions));
        if (checkinCard) panel.append(checkinCard);
      } else if (index === 1) {
        const grid = element(document, 'div', 'rva-progress-grid');
        if (Number.isFinite(data?.height_cm)) {
          const height = element(document, 'section', 'rva-progress-card');
          cardHeading(document, height, cardHeadingTag, 'Height', withUnit(data.height_cm, 'cm'));
          grid.append(height);
        }
        grid.append(habitCard(document, habits, cardHeadingTag), nutritionCard(document, data?.nutrition, cardHeadingTag));
        if (Number.isSafeInteger(data?.workout_count) && data.workout_count >= 0) {
          const workouts = element(document, 'section', 'rva-progress-card');
          cardHeading(document, workouts, cardHeadingTag, 'Workouts');
          workouts.append(element(document, 'p', 'rva-progress-note',
            `${data.workout_count} completed in the last 30 days`));
          grid.append(workouts);
        }
        panel.replaceChildren(metricGrid(document, data?.metrics, cardHeadingTag, true), weightCard(document, weight, cardHeadingTag, false, weightOptions), grid);
        if (recordMeasurement) panel.append(measurementCard(document, (key, value, unit) => recordMeasurement(key, value, 1, unit), measurementSaved, weightOptions));
        if (data && Object.hasOwn(data, 'additionalMeasurements')) {
          panel.append(additionalMeasurementsCard(document, data.additionalMeasurements, cardHeadingTag));
        }
        if (checkinCard) panel.append(checkinCard);
      } else if (index === 3) {
        panel.replaceChildren(labsCard(document, data?.labs, cardHeadingTag, labSave));
      } else {
        const card = element(document, 'section', 'rva-progress-card');
        cardHeading(document, card, cardHeadingTag, 'Progress photos');
        panel.replaceChildren(card);
        const gallery = element(document, 'div');
        if (uploadPhoto) {
          card.append(photoIntakePanel(document, cardHeadingTag, uploadPhoto, () => {
            gallery.replaceChildren();
            loadPhotos?.(gallery);
          }));
        }
        card.append(gallery);
        if (loadPhotos) loadPhotos(gallery);
        else gallery.append(empty(document, 'Your progress photos will appear here.'));
      }
    }

    buttons.forEach((button, index) => {
      button.addEventListener('click', () => select(index));
      button.addEventListener('keydown', (event) => {
        const destination = {
          ArrowLeft: (index + buttons.length - 1) % buttons.length,
          ArrowRight: (index + 1) % buttons.length,
          Home: 0,
          End: buttons.length - 1
        }[event.key];
        if (destination === undefined) return;
        event.preventDefault();
        select(destination);
        buttons[destination].focus();
      });
    });
    select(initialPhotoView ? 2 : initialTab);
    header.append(tabs);
    root.append(header, panel);
    target.replaceChildren(root);
  }

  function mount({ root, client, contactId, isCurrent, usesPageHeader, initialPhotoView = false, photoIntake = false },
    { measurementSaved = false, checkinSaved = false, initialTab = 0, weightConfirmed = false, weightUnit } = {}) {
    const document = root.ownerDocument;
    const status = empty(document, 'Loading progress…');
    status.setAttribute('role', 'status');
    root.replaceChildren(status);
    const today = new Date();
    const day = [today.getFullYear(), today.getMonth() + 1, today.getDate()].map(part => String(part).padStart(2, '0')).join('-');
    const reading = async (view, keys) => {
      const { data, error } = await client.from(view).select('metric_key,unit,value_numeric,recorded_at')
        .eq('contact_id', contactId).in('metric_key', keys).not('value_numeric', 'is', null)
        .order('recorded_at', { ascending: false }).limit(1);
      if (error) throw error;
      return data.map(row => ({ ...row, timestamp: Date.parse(row.recorded_at) }))
        .filter(row => Number.isFinite(row.value_numeric) && Number.isFinite(row.timestamp));
    };
    const dates = { p_end_date: day, p_time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC' };
    const weights = client.rpc('get_my_progress_weights', dates);
    const labs = client.rpc('get_my_progress_labs');
    const snapshot = client.rpc('get_my_client_progress', { p_days: 30, ...dates });
    const workouts = client.rpc('get_my_client_workout_progress', dates);
    const bodyMeasurements = client.rpc('get_my_intake_body_measurements');
    const optionalReadings = client.rpc('get_my_progress_measurement_fields');
    const checkin = client.rpc('get_my_weekly_progress_checkin', { p_time_zone: dates.p_time_zone });
    const readings = [...metricDefinitions, { keys: ['vo2_max'] }].flatMap(({ keys }) => [reading('my_health_metric_latest', keys), reading('my_recent_progress', keys)]);
    const pageOptions = { root, client, contactId, isCurrent, usesPageHeader, photoIntake };
    async function recordMeasurement(metricKey, value, activeTab, unit) {
      if (!isCurrent() || !measurementFields.has(metricKey)) return 'inactive';
      try {
        const result = metricKey === 'weight'
          ? await client.rpc('record_my_progress_weight', { p_value: value, p_unit: unit })
          : await client.rpc('record_my_progress', { p_metric_key: metricKey, p_value_numeric: value });
        if (!isCurrent()) return 'inactive';
        if (result.error || !result.data) {
          return result.status >= 400 && result.status < 500 ? 'rejected' : 'uncertain';
        }
        mount(pageOptions, { measurementSaved: true, initialTab: activeTab, weightUnit: metricKey === 'weight' ? unit : undefined });
        return 'saved';
      } catch {
        return 'uncertain';
      }
    }
    async function submitCheckin(responses) {
      if (!isCurrent()) return 'inactive';
      try {
        const result = await client.rpc('submit_my_weekly_progress_checkin', {
          p_responses: responses, p_time_zone: dates.p_time_zone
        });
        if (!isCurrent()) return 'inactive';
        if (result.error || !['submitted', 'reviewed'].includes(result.data?.status)) {
          return result.status >= 400 && result.status < 500 ? 'rejected' : 'uncertain';
        }
        mount(pageOptions, { checkinSaved: true, initialTab: 1 });
        return 'saved';
      } catch {
        return 'uncertain';
      }
    }

    async function confirmWeight(id, unit) {
      if (!isCurrent()) return 'inactive';
      try {
        const result = await client.rpc('confirm_my_progress_weight_unit', { p_entry_id: id, p_unit: unit });
        if (!isCurrent() || result.error || result.data !== id) return 'rejected';
        mount(pageOptions, { initialTab: 1, weightConfirmed: true, weightUnit: unit });
        return 'saved';
      } catch {
        return 'rejected';
      }
    }

    async function saveLab(fields) {
      if (!isCurrent()) return false;
      try {
        const result = await client.rpc('record_my_progress_lab', fields);
        if (!isCurrent() || result.error || !result.data) return false;
        mount(pageOptions, { initialTab: 3 });
        return true;
      } catch {
        return false;
      }
    }

    Promise.allSettled([snapshot, workouts, bodyMeasurements, optionalReadings, checkin, weights, labs, ...readings])
      .then(([summary, workout, body, added, weekly, weightResults, labResults, ...results]) => {
      if (!isCurrent()) return;
      const metrics = results.some(result => result.status === 'fulfilled')
        ? results.flatMap(result => result.value || []).sort((left, right) => right.timestamp - left.timestamp) : null;
      const data = summary.value?.data;
      const workout_count = workout.status === 'fulfilled' && !workout.value?.error ? workout.value?.data : null;
      const height_cm = body.status === 'fulfilled' && !body.value?.error ? body.value?.data?.height_cm : null;
      const additionalMeasurements = added.status === 'fulfilled' && !added.value?.error && Array.isArray(added.value?.data) ? added.value.data : null;
      const checkin = weekly.status === 'fulfilled' && !weekly.value?.error ? weekly.value?.data : null;
      const loaded = result => result.status === 'fulfilled' && !result.value?.error && Array.isArray(result.value?.data)
        ? result.value.data : null;
      const vo2 = metrics?.find(row => row.metric_key === 'vo2_max');
      const extra = vo2 ? [...(additionalMeasurements || []), vo2] : additionalMeasurements;
      render(root, { ...data, weight: loaded(weightResults), labs: loaded(labResults), metrics,
        workout_count, height_cm, additionalMeasurements: extra, checkin }, {
        headingLevel: usesPageHeader ? 1 : 2, usesPageHeader, measurementSaved, recordMeasurement, submitCheckin, checkinSaved, initialTab, confirmWeight, labSave: saveLab, weightConfirmed, weightUnit,
        initialPhotoView, loadPhotos: card => showPhotos(card, client, contactId, isCurrent),
        uploadPhoto: photoIntake ? (body, requestId) => sendIntakePhoto(client, isCurrent, body, requestId) : undefined
      });
      if (measurementSaved) root.querySelector('.rva-progress-measurement [role="status"]')?.focus();
      if (checkinSaved) root.querySelector('[data-checkin-receipt]')?.focus();
      if (initialPhotoView && window.location.hash === '#progress-photo-intake') {
        root.querySelector('#progress-photo-intake')?.focus();
      }
    });
  }

  window.RVAClientProgress = Object.freeze({ render, mount });
})();
