(() => {
  'use strict';

  const svgNS = 'http://www.w3.org/2000/svg';
  const shortDate = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' });
  const longDate = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeZone: 'UTC' });
  const measurement = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });
  const metricDefinitions = [
    { label: 'Energy', keys: ['energy', 'energy_level'], icon: 'M12 2 4 18h5l1 4h4l1-4h5L12 2Zm0 19v-9m0 4-3-3m3 3 3-3' },
    { label: 'Cognitive clarity', keys: ['cognitive_clarity'], icon: 'M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0M12 1v5m0 12v5M1 12h5m12 0h5M9 12l2 2 4-4' },
    { label: 'Stress', keys: ['stress'], icon: 'M2 12h4l3-9 5 18 3-9h5' },
    { label: 'Sleep', keys: ['sleep_hours', 'sleep_duration'], icon: 'M19.7 15a8 8 0 0 1-10.7-10.7A8 8 0 1 0 19.7 15Z M16 4v5m-2.5-2.5h5' },
    { label: 'Mood', keys: ['mood', 'mood_score'], icon: 'M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19m0-14-1.5 1.5m-11 11L5 19m7-12a5 5 0 1 1 0 10 5 5 0 0 1 0-10Z' },
    { label: 'Body Fat', keys: ['body_fat', 'body_fat_percent'], icon: 'M5 20H3v-4a4 4 0 0 1 8 0v4H9m6 0h-2v-4a4 4 0 0 1 8 0v4h-2M5 7a2 2 0 1 1 4 0 2 2 0 0 1-4 0Zm10 0a2 2 0 1 1 4 0 2 2 0 0 1-4 0Z' }
  ];
  const measurementFields = new Map([
    ['weight', { label: 'Weight', unit: 'lb', min: 0.01 }],
    ['energy', { label: 'Energy', unit: '1–10', min: 1, max: 10, step: 1 }],
    ['cognitive_clarity', { label: 'Cognitive clarity', unit: '1–10', min: 1, max: 10, step: 1 }],
    ['stress', { label: 'Stress', unit: '1–10', min: 1, max: 10, step: 1 }],
    ['sleep_hours', { label: 'Sleep', unit: 'hours', min: 0, max: 24 }],
    ['mood', { label: 'Mood', unit: '1–10', min: 1, max: 10, step: 1 }],
    ['body_fat', { label: 'Body Fat', unit: '%', min: 0, max: 100 }],
    ['muscle_mass', { label: 'Muscle Mass', unit: 'lb', min: 0.01 }],
    ['body_fat_mass', { label: 'Body Fat Mass', unit: 'lb', min: 0 }],
    ['waist', { label: 'Waist', unit: 'in', min: 0.01 }],
    ['thigh', { label: 'Thigh', unit: 'in', min: 0.01 }],
    ['arm', { label: 'Arm', unit: 'in', min: 0.01 }],
    ['neck', { label: 'Neck', unit: 'in', min: 0.01 }]
  ]);
  const additionalMeasurements = ['bristol_stool_type', 'muscle_mass', 'body_fat_mass', 'waist', 'thigh', 'arm', 'neck'];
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
    // Silently dropping a bad day changes the denominator for the whole period.
    const history = rows.map(row => ({ date: dateStamp(row?.date), completed: row?.completed, total: row?.total }));
    if (history.some(row => !Number.isFinite(row.date) || !validCount(row.completed) ||
        !validCount(row.total) || row.completed > row.total)) return null;
    return history.filter(row => row.total > 0).sort((left, right) => left.date - right.date);
  }

  function percentage(completed, total) {
    return completed === total ? 100 : Math.min(99, Math.round(completed * 100 / total));
  }

  function withUnit(value, unit) {
    if (unit === '%') return `${measurement.format(value)}%`;
    if (unit === '1-10' || unit === '1–10') return `${measurement.format(value)}/10`;
    return [measurement.format(value), unit].filter(Boolean).join(' ');
  }

  function appendRows(body, rows) {
    for (const row of rows) {
      const tr = body.insertRow();
      for (const value of row) tr.insertCell().textContent = value;
    }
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
    appendRows(table.createTBody(), rows);
    details.append(summary, table);
    card.append(details);
    return details;
  }

  // The chart covers a week or a month. Read the member's individual entries
  // separately, including earlier dates and multiple readings on the same day.
  const historyPage = 25;
  async function historyRows(client, contactId, kind, offset) {
    const weight = kind === 'weight';
    const query = weight
      ? client.from('my_health_metric_timeline').select('contact_id,metric_key,recorded_at,value_numeric,unit')
        .eq('metric_key', 'weight').not('value_numeric', 'is', null)
        .order('recorded_at', { ascending: false }).order('value_numeric').order('unit')
      : client.from('habit_checkins').select('contact_id,checkin_date,value,client_habits(title,unit)')
        .order('checkin_date', { ascending: false }).order('id');
    const { data, error } = await query.eq('contact_id', contactId).range(offset, offset + historyPage);
    if (error || !Array.isArray(data)) throw Error('History unavailable');
    // A weight timestamp is an instant. A habit date is already a local day.
    const dateLabel = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });
    return data.map(row => {
      if (row?.contact_id !== contactId) throw Error('Member mismatch');
      if (weight) {
        const stamp = Date.parse(row.recorded_at);
        if (row.metric_key !== 'weight' || !Number.isFinite(stamp) || !Number.isFinite(row.value_numeric)) throw Error('Invalid weight');
        return [dateLabel.format(stamp), withUnit(row.value_numeric, row.unit)];
      }
      const day = dateStamp(row.checkin_date);
      if (!Number.isFinite(day) || !Number.isFinite(row.value) || !row.client_habits?.title) throw Error('Invalid check-in');
      return [longDate.format(day), `${row.client_habits.title} · ${withUnit(row.value, row.client_habits.unit)}`];
    });
  }

  function appendHistory(document, card, kind, load) {
    const weight = kind === 'weight';
    const details = appendTable(document, card, weight ? 'Weight history' : 'Habit history',
      weight ? ['Date', 'Weight'] : ['Date', 'Habit'], []);
    const table = details.querySelector('table');
    // Long habit names must leave room for dates on the narrow Metrics cards.
    if (!weight) table.style.tableLayout = 'fixed';
    const status = element(document, 'p', 'rva-progress-note');
    status.setAttribute('role', 'status');
    const more = element(document, 'button', 'rva-progress-habit-link');
    more.type = 'button';
    table.hidden = more.hidden = true;
    details.append(status, more);
    let started = false;
    async function next() {
      if (more.disabled) return;
      started = true;
      more.disabled = true;
      status.textContent = 'Loading entries…';
      const body = table.tBodies[0];
      try {
        const rows = await load(kind, body.rows.length);
        if (!rows || !details.isConnected) return;
        appendRows(body, rows.slice(0, historyPage));
        table.hidden = !body.rows.length;
        status.textContent = table.hidden ? (weight ? 'No weights recorded yet.' : 'No habit check-ins yet.') : '';
        more.hidden = rows.length <= historyPage;
        more.textContent = 'Show older entries';
      } catch {
        status.textContent = 'Couldn’t load these entries.';
        more.hidden = false;
        more.textContent = 'Try again';
      } finally {
        more.disabled = false;
      }
    }
    details.addEventListener('toggle', () => { if (details.open && !started) void next(); });
    more.addEventListener('click', next);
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

  function weightCard(document, rows, headingTag, overview = false, loadHistory) {
    const card = element(document, 'section', 'rva-progress-card rva-progress-weight');
    const latest = rows?.at(-1);
    if (!latest) {
      cardHeading(document, card, headingTag, 'Weight trend');
      card.append(empty(document, rows ? 'No weights recorded for this period.' : 'The weight trend is unavailable.'));
      if (loadHistory) appendHistory(document, card, 'weight', loadHistory);
      return card;
    }

    const comparable = rows.filter((row) => row.unit === latest.unit);
    const delta = latest.value - comparable[0].value;
    const hasTrend = comparable.length > 1;
    const change = Math.round(Math.abs(delta) * 100) / 100;
    let changeLabel;
    if (hasTrend) changeLabel = change ? `${delta > 0 ? 'Up' : 'Down'} ${withUnit(change, latest.unit)}` : 'No change';
    cardHeading(document, card, headingTag, 'Weight trend', changeLabel);
    const current = element(document, 'p', 'rva-progress-current');
    current.append(element(document, 'strong', '', withUnit(latest.value, latest.unit)),
      element(document, 'span', '', `Latest · ${longDate.format(latest.date)}`));
    const chartFirst = overview && hasTrend;
    if (!chartFirst) card.append(current);
    if (hasTrend) card.append(renderChart(document, comparable, weightTicks(comparable), { unit: latest.unit }));
    else card.append(empty(document, 'A trend appears after two readings in the same unit.'));
    const unitNote = comparable.length < rows.length
      ? element(document, 'p', 'rva-progress-note', 'The trend uses the unit of the latest reading. All recorded units are listed below.') : null;
    if (unitNote && !chartFirst) card.append(unitNote);
    if (loadHistory) appendHistory(document, card, 'weight', loadHistory);
    else if (!overview) {
      appendTable(document, card, 'Recorded weights', ['Date', 'Weight'], rows.slice().reverse().map((row) => [
        longDate.format(row.date), withUnit(row.value, row.unit),
      ]));
    }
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

  // Diary dates are local calendar days. Fetch only counts and Bristol types,
  // never notes. A coach may also have a member account, so filter both IDs.
  async function detoxHistory(client, contactId, userId, start, end, isCurrent) {
    const first = dateStamp(start);
    const last = dateStamp(end);
    if (!(first <= last) || last - first > 29 * 86400000) return null;
    const days = new Map();
    let total = 0;
    while (isCurrent()) {
      const { data, error, count } = await client.from('bowel_entries')
        .select('contact_id,created_by,log_date,bristol_type', { count: 'exact' })
        .eq('contact_id', contactId).eq('created_by', userId).gte('log_date', start).lte('log_date', end)
        .order('log_date', { ascending: false }).order('log_time').order('id').range(total, total + 199);
      if (error || !Array.isArray(data) || !validCount(count)) return null;
      for (const row of data) {
        const date = dateStamp(row?.log_date);
        const type = row?.bristol_type;
        if (row?.contact_id !== contactId || row?.created_by !== userId || !(date >= first && date <= last) ||
            !(type === null || (Number.isInteger(type) && type >= 1 && type <= 7))) return null;
        if (!days.has(date)) days.set(date, { count: 0, types: [] });
        const day = days.get(date);
        day.count++;
        if (type !== null) day.types.push(type);
      }
      total += data.length;
      if (total === count) return { total, days };
      if (!data.length || total > count) return null;
    }
  }

  function diaryCards(document, nutrition, headingTag, loadDetox, isCurrent) {
    const meal = nutritionCard(document, nutrition, headingTag);
    if (!loadDetox) return meal;
    const pair = element(document, 'div', 'rva-progress-grid rva-progress-diary');
    const card = element(document, 'section', 'rva-progress-card rva-progress-detox');
    cardHeading(document, card, headingTag, 'Detox history');
    const status = element(document, 'p', 'rva-progress-note', 'Loading your bowel log…');
    status.setAttribute('role', 'status');
    card.append(status);
    pair.append(meal, card);
    loadDetox().catch(() => null).then(history => {
      if (!isCurrent() || !card.isConnected) return;
      if (!history || !history.total) {
        status.textContent = history ? 'No bowel movements logged for this period.' : 'Couldn’t load your bowel log.';
        return;
      }
      const { total, days } = history;
      status.before(element(document, 'strong', 'rva-progress-stat', total));
      status.textContent = `Bowel ${total === 1 ? 'movement' : 'movements'} logged on ${days.size} ${days.size === 1 ? 'day' : 'days'}`;
      const list = element(document, 'dl', 'rva-progress-nutrition-counts');
      for (const [date, { count, types }] of days) {
        const entry = element(document, 'div');
        const value = element(document, 'dd', '', count === 1 ? '1 entry' : `${count} entries`);
        if (types.length) value.append(element(document, 'span', '', `Bristol ${types.length === 1 ? 'type' : 'types'} ${types.join(', ')}`));
        entry.append(element(document, 'dt', '', shortDate.format(date)), value);
        list.append(entry);
      }
      card.append(list);
      if (days.size > 3) {
        const details = element(document, 'details', 'rva-progress-details');
        const more = element(document, 'dl', 'rva-progress-nutrition-counts');
        more.append(...Array.from(list.children).slice(3));
        details.append(element(document, 'summary', '', 'Earlier days'), more);
        card.append(details);
      }
    });
    return pair;
  }

  // The adult Roadmap's 12 driver names, in assessment order. The issued
  // chart may contain just a subset. Never match by its array position.
  const driverNames = [
    'Cellular Hydration', 'Systemic Detoxification', 'Electrobiology Rhythms',
    'The Living Diet', 'Functional Training', 'Holistic Recovery',
    'G.I. Renovation', 'Hormone Balancing', 'Neural Repatterning',
    'Momentum Regimens', 'Mentality Realignment', 'Wise Budgeting'
  ];
  function driverKey(label) {
    const key = label.trim().toLowerCase().replaceAll(' ', '_');
    // Founder V4 uses these display labels alongside the stable driver IDs.
    if (key === 'g.i._renovation') return 'gastrointestinal_renovation';
    if (key === 'electrobiology_regulation') return 'electrobiology_rhythms';
    if (key === 'hormonal_balancing') return 'hormone_balancing';
    return key;
  }

  function mainScore(value) {
    if (typeof value === 'string' && value.trim()) value = Number(value);
    return Number.isFinite(value) && value >= 0 && value <= 100 ? Math.round(value) : null;
  }

  async function biometrics(client, date, isCurrent) {
    // Same current score and starting-score fallback as Today. Only an
    // absent RPC permits the older profile read, never a permissions error.
    async function profile() {
      let result = await client.rpc('member_health_questions', { op: 'summary' });
      if (result.error?.code === 'PGRST202' && isCurrent()) {
        result = await client.rpc('review_member_profile', { op: 'summary' });
      }
      return !result.error && result.data?.items ? result.data : null;
    }
    const [dashboard, summary] = await Promise.all([
      read(client.rpc('get_my_client_dashboard', { p_date: date })), profile().catch(() => null)
    ]);
    const current = mainScore(dashboard?.health_score);
    const overall = current ?? mainScore(summary?.starting_score);
    const scores = new Map();
    if (Array.isArray(summary?.calibrated_driver_scores)) {
      for (const entry of summary.calibrated_driver_scores) {
        if (typeof entry?.label !== 'string') continue;
        const key = driverKey(entry.label);
        // Treat conflicting or invalid driver results as missing, including
        // numeric strings. Zero is a valid issued score.
        const valid = !scores.has(key) && Number.isFinite(entry.score) && entry.score >= 0 && entry.score <= 100;
        scores.set(key, valid ? entry.score : null);
      }
    }
    return { overall, starting: current === null && overall !== null, scores };
  }

  function driversCard(document, values, headingTag) {
    const card = element(document, 'section', 'rva-progress-card rva-progress-drivers');
    const ring = element(document, 'div', 'rva-driver-ring');
    const svg = svgElement(document, 'svg', { viewBox: '0 0 240 240', 'aria-hidden': 'true' });
    const info = element(document, 'div');
    cardHeading(document, info, headingTag, '12 drivers of health');
    const results = element(document, 'dl', 'rva-progress-nutrition-counts');
    for (const [index, label] of driverNames.entries()) {
      const angle = index * 30;
      const score = values?.scores.get(driverKey(label));
      const segment = svgElement(document, 'circle', {
        cx: 120, cy: 120, r: 95, fill: 'none', 'stroke-width': 40,
        pathLength: 360, 'stroke-dasharray': '27 333', transform: `rotate(${angle - 88.5} 120 120)`,
        'data-driver': driverKey(label)
      });
      svg.append(segment);
      if (!Number.isFinite(score)) continue;
      segment.setAttribute('class', 'rva-driver-scored');
      const radians = (angle + 15) * Math.PI / 180;
      const number = svgElement(document, 'text', {
        x: 120 + 95 * Math.sin(radians), y: 120 - 95 * Math.cos(radians),
        'text-anchor': 'middle', 'dominant-baseline': 'central', 'font-size': Math.min(17, 57 / String(score).length)
      });
      number.textContent = score;
      svg.append(number);
      const item = element(document, 'div');
      item.append(element(document, 'dt', '', label), element(document, 'dd', '', score));
      results.append(item);
    }
    const center = element(document, 'div');
    center.append(element(document, 'span', '', 'Health Score'));
    if (values?.overall != null) {
      center.append(element(document, 'strong', '', values.overall));
      if (values.starting) center.append(element(document, 'small', '', 'Starting score'));
    } else center.append(element(document, 'small', '', 'Unavailable'));
    ring.append(svg, center);
    if (results.childElementCount) info.append(results);
    else info.append(element(document, 'p', 'rva-progress-note', 'Each segment fills in when your Roadmap includes a score for that driver.'));
    card.append(ring, info);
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

  function measurementCard(document, recordMeasurement, measurementSaved) {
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
    valueLabel.append(unit, value);
    const submit = element(document, 'button', '', 'Save measurement');
    submit.type = 'submit';
    const status = element(document, 'p', 'rva-progress-note', measurementSaved ? 'Measurement saved.' : '');
    status.setAttribute('role', 'status');
    status.tabIndex = -1;
    status.hidden = !measurementSaved;
    form.append(metricLabel, valueLabel, submit);
    details.append(form);
    card.append(details, status);

    function setUnit() {
      const field = measurementFields.get(picker.value);
      unit.textContent = `Value (${field.unit})`;
      value.min = field.min;
      value.max = field.max ?? '';
      value.step = field.step ?? 'any';
      value.value = '';
    }
    picker.addEventListener('change', setUnit);
    setUnit();

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const measurementValue = value.valueAsNumber;
      if (submit.disabled || !form.reportValidity() || !Number.isFinite(measurementValue)) return;
      submit.disabled = true;
      status.hidden = false;
      status.textContent = 'Saving measurement…';
      const outcome = await recordMeasurement(picker.value, measurementValue);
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

  function localDate(now = new Date()) {
    return [now.getFullYear(), now.getMonth() + 1, now.getDate()].map(part => String(part).padStart(2, '0')).join('-');
  }

  function bowelLog(document, client, isCurrent, day, receipt, resumeDay) {
    const card = element(document, 'section', 'rva-progress-card rva-progress-measurement rva-bowel-log');
    card.setAttribute('aria-label', 'Bowel log');
    if (!window.RVABowelLogging) {
      card.append(empty(document, 'The bowel log is unavailable. Reload Progress to try again.'));
      return { card };
    }

    const calendar = element(document, 'div', 'rva-bowel-calendar');
    const picker = element(document, 'input');
    picker.type = 'date';
    picker.dataset.bowel = 'day';
    picker.setAttribute('aria-label', 'Bowel log date');
    picker.min = '0001-01-01';
    picker.max = '9999-12-31';
    const root = element(document, 'div');
    let writing = false;
    const available = () => isCurrent() && card.isConnected && !writing;
    const log = window.RVABowelLogging.mount({
      root, date: () => day, dateKey: localDate, navigate, active: isCurrent, available, resumeDay,
      setWriting(value) {
        writing = value;
        card.inert = value;
      },
      async rpc(name, params) {
        if (!isCurrent()) throw Error('Inactive session');
        const { data, error } = await client.rpc(name, params);
        if (error) throw error;
        return data;
      },
    });

    function navigate(date, message) {
      day = picker.value = date;
      prev.disabled = day === picker.min;
      next.disabled = day === picker.max;
      void log.refresh(message);
    }
    function dayButton(name, text, label, offset) {
      const button = element(document, 'button', '', text);
      button.type = 'button';
      button.dataset.bowel = name;
      button.setAttribute('aria-label', label);
      button.addEventListener('click', () => {
        if (!available() || log.editing()) return;
        // Calendar arithmetic on a date-only value, independent of daylight saving.
        navigate(offset ? new Date(dateStamp(day) + offset * 86400000).toISOString().slice(0, 10) : localDate());
      });
      return button;
    }
    const prev = dayButton('prev', '‹', 'Previous day', -1);
    const next = dayButton('next', '›', 'Next day', 1);
    picker.addEventListener('change', () => {
      if (available() && !log.editing() && picker.value && picker.validity.valid) navigate(picker.value);
      else picker.value = day;
    });
    calendar.append(prev, picker, next, dayButton('today', 'Today', 'Today', 0));
    card.append(calendar, root);
    navigate(day, receipt);
    return {
      card, clear: log.clear, refresh: log.refresh,
      get busy() { return writing || log.editing(); },
      get date() { return day; },
    };
  }

  function additionalMeasurementsCard(document, rows, headingTag) {
    const card = element(document, 'section', 'rva-progress-card');
    cardHeading(document, card, headingTag, 'Body measurements');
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
      // Keep the last reading from the old measurement form separate from the diary.
      if (key === 'bristol_stool_type' && !hasValue) continue;
      const formatted = hasValue
        ? key === 'bristol_stool_type' ? `Type ${reading.value_numeric}` : withUnit(reading.value_numeric, reading.unit || field.unit)
        : 'No reading yet';
      const item = element(document, 'div');
      const value = element(document, 'dd', '', formatted);
      if (hasValue && Number.isFinite(collectedOn)) {
        value.append(element(document, 'span', 'rva-progress-note', longDate.format(collectedOn)));
      }
      item.append(element(document, 'dt', '', key === 'bristol_stool_type' ? 'Earlier Bristol reading' : field.label), value);
      list.append(item);
    }
    card.append(list);
    return card;
  }

  const healthQuestion = 'How healthy did you feel this week?';

  function healthHistoryCard(document, history, headingTag) {
    const card = element(document, 'section', 'rva-progress-card rva-progress-health-history');
    const rows = Array.isArray(history) ? history.map(item => ({
      date: dateStamp(item?.period_start), value: item?.value
    })).sort((a, b) => a.date - b.date) : null;
    cardHeading(document, card, headingTag, healthQuestion);
    if (!rows || rows.some(row => !Number.isFinite(row.date) || !Number.isInteger(row.value) || row.value < 1 || row.value > 10)) {
      card.append(empty(document, 'Weekly rating history is unavailable.'));
      return card;
    }
    if (!rows.length) {
      card.append(empty(document, 'Your answers to question 10 will appear here after your first weekly check-in.'));
      return card;
    }

    const latest = rows.at(-1);
    const current = element(document, 'p', 'rva-progress-current');
    current.append(element(document, 'strong', '', withUnit(latest.value, '1-10')),
      element(document, 'span', '', `Weekly check-in · Question 10 · Week of ${longDate.format(latest.date)}`));
    card.append(current);
    if (rows.length > 1) card.append(renderChart(document, rows, [1, 4, 7, 10]));
    const table = appendTable(document, card, 'Weekly ratings', ['Week of', 'Rating'],
      rows.slice().reverse().map(row => [longDate.format(row.date), withUnit(row.value, '1-10')]));
    table.open = rows.length <= 4;
    return card;
  }

  // Explicit order also prevents a stale template from presenting the retired form.
  const weeklyQuestions = ['best_health', 'could_improve', 'mood', 'roadblocks', 'goal_clarity', 'energy',
    'athletic', 'refined', 'organized', 'felt_healthy', 'symptoms', 'coach_support'];
  const closingMetrics = ['sleep_hours', 'cognitive_clarity', 'stress', 'weight'];
  const optionalBody = ['waist', 'thigh', 'arm', 'neck'];

  function weeklyCheckinCard(document, checkin, saveCheckin, isSaved) {
    const card = element(document, 'section', 'rva-progress-card rva-progress-measurement rva-progress-weekly');
    const details = element(document, 'details');
    const summary = element(document, 'summary', '', 'Weekly check-in');
    const status = element(document, 'p', 'rva-progress-note');
    status.setAttribute('role', 'status');
    details.open = isSaved;
    details.append(summary, status);
    card.append(details);
    const first = dateStamp(checkin?.period_start);
    const last = dateStamp(checkin?.period_end);
    if (checkin?.version !== 'rva-weekly-v2' || !Number.isFinite(first) || !Number.isFinite(last)) {
      status.textContent = 'Weekly check-in is temporarily unavailable. Reload Progress to try again.';
      return card;
    }
    status.textContent = `${shortDate.format(first)} – ${longDate.format(last)}`;
    if (['submitted', 'reviewed'].includes(checkin.status)) {
      const message = element(document, 'p', 'rva-progress-note', 'Your check-in for this week is submitted. See your measurements and question 10 history in Metrics.');
      message.tabIndex = -1;
      message.dataset.checkinReceipt = '';
      details.append(message);
      return card;
    }

    const fields = new Map(Array.isArray(checkin.fields) ? checkin.fields.map(field => [field?.field_key, field]) : []);
    const closing = checkin.smart_sleep === true ? closingMetrics.slice(1) : closingMetrics;
    if (![...weeklyQuestions, ...closing, ...optionalBody].every(key => fields.get(key)?.label)) {
      status.textContent = 'Weekly check-in is temporarily unavailable. Reload Progress to try again.';
      return card;
    }
    const form = element(document, 'form');
    form.autocomplete = 'off';
    const inputs = new Map();

    function section(title, keys, note) {
      const group = element(document, 'fieldset');
      group.append(element(document, 'legend', '', title));
      if (note) group.append(element(document, 'p', 'rva-progress-note', note));
      keys.forEach((key, index) => {
        const field = fields.get(key);
        const written = field.field_type === 'textarea' || field.field_type === 'text';
        const rating = field.field_type === 'rating';
        const label = element(document, 'label', written ? 'rva-checkin-written' : '');
        const prompt = element(document, 'span', 'rva-checkin-prompt', key === 'felt_healthy' ? healthQuestion : field.label);
        prompt.id = `rva-checkin-${instance}-${key}`;
        if (keys === weeklyQuestions) {
          const number = element(document, 'span', 'rva-checkin-number', String(index + 1));
          number.setAttribute('aria-hidden', 'true');
          label.append(number);
        }
        label.append(prompt);

        const input = element(document, written ? 'textarea' : 'input');
        input.name = key;
        input.required = keys !== optionalBody;
        input.setAttribute('aria-labelledby', prompt.id);
        if (written) {
          input.rows = 2;
          input.maxLength = 2000;
          input.addEventListener('input', () => input.setCustomValidity(''));
        } else {
          input.type = 'number';
          input.inputMode = rating ? 'numeric' : 'decimal';
          input.min = field.minimum_value ?? (rating ? 1 : measurementFields.get(key)?.min);
          input.max = field.maximum_value ?? (rating ? 10 : measurementFields.get(key)?.max ?? '');
          input.step = rating ? 1 : 0.01;
          const unit = rating ? (key === 'mood' || key === 'felt_healthy' ? '1–10' : '') : measurementFields.get(key)?.unit;
          if (unit) {
            const hint = element(document, 'span', 'rva-checkin-unit', unit);
            hint.id = prompt.id + '-unit';
            input.setAttribute('aria-describedby', hint.id);
            label.append(hint);
          }
        }
        const existing = checkin.responses?.[key];
        if (typeof existing === 'number' || typeof existing === 'string') input.value = String(existing);
        label.append(input);
        group.append(label);
        inputs.set(key, input);
      });
      form.append(group);
    }

    const syncedSleep = 'Average Sleep comes from your synced device this week.';
    section('This week', weeklyQuestions, 'Answer all 12 questions. Use whole numbers from 1 to 10 for ratings.');
    section('Closing metric updates', closing, checkin.smart_sleep === true ? syncedSleep : '');
    section('Optional body measurements', optionalBody);

    const submit = element(document, 'button', '', 'Submit weekly check-in');
    submit.type = 'submit';
    const outcome = element(document, 'p', 'rva-progress-note rva-progress-weekly-outcome');
    outcome.setAttribute('role', 'status');
    form.append(submit, outcome);
    details.append(form);
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (submit.disabled) return;
      const responses = {};
      for (const [key, input] of inputs) {
        const value = input.value.trim();
        if (input.type === 'textarea') input.setCustomValidity(value ? '' : 'Please enter an answer.');
        if (value) responses[key] = input.type === 'number' ? input.valueAsNumber : value;
      }
      if (!form.reportValidity()) return;
      submit.disabled = true;
      outcome.textContent = 'Submitting check-in…';
      const result = await saveCheckin(responses);
      if (result === 'conflict') {
        outcome.textContent = 'This week’s check-in was already submitted with different answers. Reload Progress to see your submission.';
      } else if (result === 'sleep-synced' && inputs.has('sleep_hours')) {
        // A device may finish syncing while the member is answering. Keep the
        // other answers in the form and ask before resubmitting without hours.
        inputs.get('sleep_hours').closest('label').replaceWith(element(document, 'p', 'rva-progress-note', syncedSleep));
        inputs.delete('sleep_hours');
        outcome.textContent = 'Sleep just synced. Submit again to use your device data and keep your other answers.';
        submit.disabled = false;
      } else if (result === 'rejected') {
        outcome.textContent = 'Review the values in your check-in and try again.';
        submit.disabled = false;
      } else if (result === 'uncertain') {
        outcome.textContent = 'The submission could not be confirmed. Retry to check its status.';
        submit.disabled = false;
      }
    });
    return card;
  }

  function quickTrack(document) {
    const nav = element(document, 'nav', 'rva-quick-track');
    nav.setAttribute('aria-label', 'Quick track');
    nav.append(element(document, 'h2', '', 'Quick track'));
    const actions = [
      ['Water', 'nutrition/?action=water', 'M12 2C9 7 5 11 5 15a7 7 0 0 0 14 0c0-4-4-8-7-13ZM8 15a4 4 0 0 0 4 4'],
      ['Meal', 'nutrition/?action=meal', 'M3 3v5a3 3 0 0 0 6 0V3M6 3v18m9-18c-2 3-3 6-3 9h5m0-9v18'],
      ['Workout', 'workouts/?action=start', 'M3 9v6m3-8v10m12-10v10m3-8v6M6 12h12'],
      ['Bowel movement', 'progress/?section=program&action=bowel', 'M7 4h10v3H7zM7 6H4v15h16V6h-3m-9 7 3 3 5-6'],
    ];
    for (const [name, route, path] of actions) {
      const link = element(document, 'a', 'rva-progress-card');
      link.href = '/member/' + route;
      const icon = svgElement(document, 'svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' });
      icon.append(svgElement(document, 'path', { d: path }));
      link.append(icon, element(document, 'span', '', name));
      nav.append(link);
    }
    return nav;
  }

  function programWeek(document, habits, nutrition, first, last, loadDetox, isCurrent) {
    const week = element(document, 'section', 'rva-program-week');
    const title = element(document, 'h2', '', 'Last 7 days');
    if (Number.isFinite(first) && Number.isFinite(last) && first <= last) {
      title.append(element(document, 'span', '', shortDate.formatRange(first, last)));
    }
    const summary = habitCard(document, habits, 'h3', true);
    if (habits?.length > 1) {
      const complete = habits.filter(row => row.completed === row.total).length;
      summary.querySelector('a').before(element(document, 'p', 'rva-progress-note',
        `You finished all your habits on ${complete} of ${habits.length} scheduled days.`));
    }
    week.append(title, summary, diaryCards(document, nutrition, 'h3', loadDetox, isCurrent));
    return week;
  }

  function render(target, data, {
    headingLevel = 2, usesPageHeader = false, loadPhotos, uploadPhoto, initialPhotoView = false,
    recordMeasurement, measurementSaved = false, submitCheckin, checkinSaved = false, initialTab = 0,
    program = false, initialBowelView = false, openBowelLog, onTabsChanged, loadHeight, loadHistory, loadDetox, pending, isCurrent
  } = {}) {
    const document = target.ownerDocument;
    const heading = `h${headingLevel}`;
    const cardHeadingTag = `h${Math.min(6, headingLevel + 1)}`;
    const weight = Array.isArray(data?.weight) ? normalizeWeight(data.weight) : null;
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
    tabs.setAttribute('aria-label', usesPageHeader && !program ? 'Biometrics views' : 'Progress views');
    const panel = element(document, 'div', 'rva-progress-panel');
    panel.setAttribute('role', 'tabpanel');
    panel.tabIndex = 0;
    panel.id = `rva-progress-panel-${++instance}`;
    const buttons = [];
    function addTab(name) {
      const index = buttons.length;
      const button = element(document, 'button', '', name);
      button.type = 'button';
      button.id = `${panel.id}-tab-${index}`;
      button.setAttribute('role', 'tab');
      button.setAttribute('aria-controls', panel.id);
      button.tabIndex = -1;
      button.setAttribute('aria-selected', 'false');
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
      buttons.push(button);
      tabs.append(button);
      return button;
    }
    ['Overview', 'Metrics', 'Photos'].forEach(addTab);
    if (openBowelLog) addTab('Bowel log');
    let openCycle;
    // Each extra read fills its own slot. The summary, tabs and measurement
    // form stay usable while it loads, including when a member switches tabs.
    for (const [key, request] of Object.entries(pending || {})) {
      request.then(value => {
        if (!isCurrent()) return;
        data[key] = value;
        delete pending[key];
      });
    }
    function whenReady(key, build) {
      if (!pending?.[key]) return build(data?.[key]);
      const slot = document.createComment(key);
      pending[key].then(value => {
        if (!isCurrent() || !panel.contains(slot) || !root.isConnected) return;
        slot.replaceWith(build(value));
      });
      return slot;
    }
    let checkinCard;
    function checkin(entry) {
      return checkinCard ||= weeklyCheckinCard(document, entry, submitCheckin, checkinSaved);
    }

    function select(index) {
      if (!buttons[index]) return;
      buttons.forEach((button, position) => {
        button.tabIndex = position === index ? 0 : -1;
        button.setAttribute('aria-selected', String(position === index));
      });
      panel.setAttribute('aria-labelledby', buttons[index].id);
      panel.classList.toggle('rva-progress-panel-overview', index === 0);
      if (index === 0) {
        const weightTrend = weightCard(document, weight, cardHeadingTag, true, loadHistory);
        if (program) {
          panel.replaceChildren(quickTrack(document), programWeek(document, habits, data?.nutrition, first, last, loadDetox, isCurrent), weightTrend);
        } else {
          panel.replaceChildren(weightTrend, habitCard(document, habits, cardHeadingTag, true));
          if (usesPageHeader) panel.prepend(whenReady('biometrics', value => driversCard(document, value, cardHeadingTag)));
        }
        panel.append(whenReady('metrics', rows => metricGrid(document, rows, cardHeadingTag, false)));
        if (recordMeasurement) panel.append(measurementCard(document, (key, value) => recordMeasurement(key, value, 0), measurementSaved));
        if (submitCheckin) panel.append(whenReady('checkin', checkin));
      } else if (index === 1) {
        const grid = element(document, 'div', 'rva-progress-grid');
        function showHeight(value) {
          if (!Number.isFinite(value)) return;
          const height = element(document, 'section', 'rva-progress-card');
          cardHeading(document, height, cardHeadingTag, 'Height', withUnit(value, 'cm'));
          grid.prepend(height);
        }
        if (loadHeight) loadHeight().then(value => { if (grid.isConnected) showHeight(value); });
        else showHeight(data?.height_cm);
        grid.append(habitCard(document, habits, cardHeadingTag),
          diaryCards(document, data?.nutrition, cardHeadingTag, loadDetox, isCurrent));
        grid.append(whenReady('workout_count', value => {
          if (!Number.isSafeInteger(value) || value < 0) return document.createDocumentFragment();
          const workouts = element(document, 'section', 'rva-progress-card');
          cardHeading(document, workouts, cardHeadingTag, 'Workouts');
          workouts.append(element(document, 'p', 'rva-progress-note',
            `${value} completed in the last 30 days`));
          return workouts;
        }));
        panel.replaceChildren(whenReady('metrics', rows => metricGrid(document, rows, cardHeadingTag, true)));
        if (submitCheckin) panel.append(whenReady('checkin', entry => healthHistoryCard(document, entry?.history, cardHeadingTag)));
        panel.append(weightCard(document, weight, cardHeadingTag, false, loadHistory), grid);
        if (recordMeasurement) panel.append(measurementCard(document, (key, value) => recordMeasurement(key, value, 1), measurementSaved));
        if (pending?.additionalMeasurements || (data && Object.hasOwn(data, 'additionalMeasurements'))) {
          panel.append(whenReady('additionalMeasurements', rows => additionalMeasurementsCard(document, rows, cardHeadingTag)));
        }
        if (submitCheckin) panel.append(whenReady('checkin', checkin));
      } else if (index === 4 && openCycle) {
        panel.replaceChildren(openCycle());
      } else if (index === 3) {
        panel.replaceChildren(openBowelLog());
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
      if (index < 2 && loadHistory) appendHistory(document, panel.querySelector('.rva-progress-habits'), 'habit', loadHistory);
    }

    select(initialPhotoView ? 2 : initialBowelView ? 3 : buttons[initialTab] ? initialTab : 0);
    header.append(tabs);
    root.append(header, panel);
    target.replaceChildren(root);
    if (initialBowelView) buttons[3].focus();

    // A failed or pending access check leaves no tab or search result.
    return function setCycle(open) {
      if (Boolean(open) === Boolean(openCycle)) return;
      openCycle = open;
      if (open) {
        addTab('Cycle').dataset.cycleTab = '';
      } else {
        const tab = buttons.pop();
        tab.remove();
        if (tab.getAttribute('aria-selected') === 'true') select(0);
      }
      onTabsChanged?.();
    };
  }

  // The pinned release supplies this route's HTML. Optional loading keeps
  // historical Progress usable if the clock asset cannot be fetched.
  if (!window.RVALocalDay && document.currentScript?.src) {
    void import('/member/navigation/local-day.js').catch(() => {});
  }
  let currentProgress;
  function unmount() {
    currentProgress?.clear();
    currentProgress = undefined;
  }
  window.addEventListener('rva:local-day', () => currentProgress?.refresh());
  window.addEventListener('pagehide', unmount);

  function read(request) {
    return Promise.resolve(request).then(result => result?.error ? null : result?.data ?? null, () => null);
  }

  function summary(client, program) {
    const dates = { p_end_date: localDate(), p_time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC' };
    return { dates, snapshot: read(client.rpc('get_my_client_progress', { p_days: program ? 7 : 30, ...dates })) };
  }

  function mount({ root, client, contactId, userId, isCurrent: sessionCurrent, usesPageHeader, initialPhotoView = false, photoIntake = false,
    program = false, initialBowelView = false, onTabsChanged, overview = summary(client, program) },
    { measurementSaved = false, checkinSaved = false, initialTab = 0, bowelDay, bowelReceipt } = {}) {
    unmount();
    const document = root.ownerDocument;
    const status = empty(document, 'Loading progress…');
    status.setAttribute('role', 'status');
    root.replaceChildren(status);
    const { dates, snapshot } = overview;
    const day = dates.p_end_date;
    let bowel;
    const metricKeys = metricDefinitions.flatMap(({ keys }) => keys);
    const reading = async view => {
      const { data, error } = await client.from(view).select('metric_key,unit,value_numeric,recorded_at')
        .eq('contact_id', contactId).in('metric_key', metricKeys).not('value_numeric', 'is', null)
        .order('recorded_at', { ascending: false }).limit(100);
      if (error) throw error;
      return data.map(row => ({ ...row, timestamp: Date.parse(row.recorded_at) }))
        .filter(row => Number.isFinite(row.value_numeric) && Number.isFinite(row.timestamp));
    };
    // my_recent_progress already caps its rows at 100. Fetch it once and
    // combine it with the latest reading per key from the second view.
    const metrics = Promise.allSettled([reading('my_health_metric_latest'), reading('my_recent_progress')])
      .then(results => results.some(result => result.status === 'fulfilled')
        ? results.flatMap(result => result.value || []).sort((left, right) => right.timestamp - left.timestamp) : null);
    // Older TEST schemas expose the same member-scoped latest readings but
    // lack the dedicated measurements RPC. Never fall back on an access denial.
    const optionalReadings = Promise.resolve(client.rpc('get_my_progress_measurement_fields')).then(result => {
      if (result.error?.code !== 'PGRST202' || !isCurrent()) return result;
      return client.from('my_health_metric_latest').select('metric_key,unit,value_numeric,recorded_at')
        .eq('contact_id', contactId).in('metric_key', additionalMeasurements).not('value_numeric', 'is', null);
    });
    const pending = {
      metrics,
      workout_count: read(client.rpc('get_my_client_workout_progress', dates)),
      additionalMeasurements: read(optionalReadings).then(rows => Array.isArray(rows) ? rows : null),
      checkin: read(client.rpc('get_my_weekly_progress_checkin', { p_time_zone: dates.p_time_zone }))
    };
    const pageOptions = { root, client, contactId, userId, isCurrent: sessionCurrent, usesPageHeader, photoIntake, program, onTabsChanged };
    const isCurrent = () => currentProgress?.refresh === refresh && sessionCurrent();
    if (usesPageHeader && !program) pending.biometrics = biometrics(client, day, isCurrent).catch(() => null);
    // Intake is optional on TEST. Only Metrics uses height, once per member view.
    let heightRequest;
    async function loadHeight() {
      if (!isCurrent()) return;
      try {
        heightRequest ??= Promise.resolve(client.rpc('get_my_intake_body_measurements'));
        const { data, error } = await heightRequest;
        if (isCurrent() && !error) return data?.height_cm;
      } catch {
        return null;
      }
    }
    let draft = false;
    let dayChangePending = false;
    function refresh(message) {
      if (!isCurrent() || !root.isConnected) return false;
      // Never move a draft or in-flight write to another day.
      if (bowel?.busy) {
        dayChangePending = true;
        return false;
      }
      if (draft || root.querySelector('input[type=file]')?.files?.length) return false;
      const selected = [...root.querySelectorAll('[role=tab]')].findIndex(button => button.getAttribute('aria-selected') === 'true');
      mount(pageOptions, {
        initialTab: selected < 0 ? initialTab : selected,
        bowelDay: bowel?.date === day ? undefined : bowel?.date, bowelReceipt: message,
      });
      return true;
    }
    let setCycle;
    let cycleCheck = 0;
    function hideCycle() {
      cycleCheck++;
      setCycle?.(null);
    }
    async function checkCycle() {
      if (!usesPageHeader || !window.RVAMemberCycle || !setCycle || !isCurrent()) return;
      const check = ++cycleCheck;
      const allowed = await read(client.rpc('my_cycle_available', { p_expected_contact_id: contactId }));
      if (!isCurrent() || check !== cycleCheck) return;
      if (allowed !== true) return hideCycle();
      setCycle(() => window.RVAMemberCycle.open({ document, client, contactId, today: day, isCurrent, hideCycle }));
    }
    currentProgress = { refresh, checkCycle, hideCycle, clear: () => bowel?.clear?.() };
    async function recordMeasurement(metricKey, value, activeTab) {
      if (!isCurrent() || !measurementFields.has(metricKey)) return 'inactive';
      try {
        const result = await client.rpc('record_my_progress', { p_metric_key: metricKey, p_value_numeric: value });
        if (!isCurrent()) return 'inactive';
        if (result.error || !result.data) {
          return result.status >= 400 && result.status < 500 ? 'rejected' : 'uncertain';
        }
        mount(pageOptions, { measurementSaved: true, initialTab: activeTab });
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
        if (result.error?.code === '23505') return 'conflict';
        if (result.error?.code === '22023' && result.error.message?.startsWith('Sleep has synced.')) return 'sleep-synced';
        if (result.error || !['submitted', 'reviewed'].includes(result.data?.status)) {
          return result.status >= 400 && result.status < 500 ? 'rejected' : 'uncertain';
        }
        mount(pageOptions, { checkinSaved: true, initialTab: 1 });
        return 'saved';
      } catch {
        return 'uncertain';
      }
    }

    async function loadHistory(kind, offset) {
      if (!isCurrent()) return null;
      const rows = await historyRows(client, contactId, kind, offset);
      return isCurrent() ? rows : null;
    }

    snapshot.then(data => {
      if (!isCurrent()) return;
      setCycle = render(root, { ...data }, {
        pending, isCurrent, loadHistory, onTabsChanged,
        loadDetox: userId ? () => detoxHistory(client, contactId, userId, data?.start_date, data?.end_date, isCurrent) : undefined,
        headingLevel: usesPageHeader ? 1 : 2, usesPageHeader, measurementSaved, recordMeasurement, submitCheckin, checkinSaved, initialTab,
        initialPhotoView, program, initialBowelView, loadHeight,
        openBowelLog() {
          if (!bowel) {
            bowel = bowelLog(document, client, isCurrent, bowelDay ?? day, bowelReceipt,
              message => dayChangePending && refresh(message));
          } else if (!bowel.busy && !bowel.card.isConnected) {
            void bowel.refresh?.();
          }
          return bowel.card;
        },
        loadPhotos: card => showPhotos(card, client, contactId, isCurrent),
        uploadPhoto: photoIntake ? (body, requestId) => sendIntakePhoto(client, isCurrent, body, requestId) : undefined
      });
      void checkCycle();
      root.querySelector('.rva-progress')?.addEventListener('input', event => {
        if (!bowel?.card.contains(event.target) && event.target.closest('form') && event.target.type !== 'file') draft = true;
      });
      if (measurementSaved) root.querySelector('.rva-progress-measurement [role="status"]')?.focus();
      if (checkinSaved) pending.checkin.then(() => {
        if (isCurrent()) root.querySelector('[data-checkin-receipt]')?.focus();
      });
      if (initialPhotoView && window.location.hash === '#progress-photo-intake') {
        root.querySelector('#progress-photo-intake')?.focus();
      }
    });
  }

  window.RVAClientProgress = Object.freeze({
    render, mount, unmount, summary,
    checkCycle: () => currentProgress?.checkCycle(),
    hideCycle: () => currentProgress?.hideCycle()
  });
})();
