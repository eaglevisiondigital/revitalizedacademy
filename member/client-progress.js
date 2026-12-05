(() => {
  'use strict';

  const svgNS = 'http://www.w3.org/2000/svg';
  const shortDate = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' });
  const longDate = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeZone: 'UTC' });
  const measurement = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });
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
    return rows.map((row) => ({ date: dateStamp(row?.date), completed: row?.completed, total: row?.total }))
      .filter((row) => Number.isFinite(row.date) && validCount(row.completed) && validCount(row.total) && row.total > 0 && row.completed <= row.total)
      .sort((left, right) => left.date - right.date);
  }

  function percentage(completed, total) {
    return Math.round(completed * 100 / total);
  }

  function withUnit(value, unit) {
    if (unit === '%') return `${measurement.format(value)}%`;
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

  function weightCard(document, rows, headingTag) {
    const card = element(document, 'section', 'rva-progress-card rva-progress-weight');
    const latest = rows?.at(-1);
    if (!latest) {
      cardHeading(document, card, headingTag, 'Weight trend');
      card.append(empty(document, rows ? 'Recorded weights will appear here.' : 'Weight history is unavailable.'));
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
    card.append(current);
    if (hasTrend) card.append(renderChart(document, comparable, weightTicks(comparable), { unit: latest.unit }));
    else card.append(empty(document, 'A trend appears after two readings in the same unit.'));
    if (comparable.length < rows.length) card.append(element(document, 'p', 'rva-progress-note', 'The trend uses the unit of the latest reading. All recorded units are listed below.'));
    appendTable(document, card, 'Recorded weights', ['Date', 'Weight'], rows.slice().reverse().map((row) => [longDate.format(row.date), withUnit(row.value, row.unit)]));
    return card;
  }

  function habitCard(document, rows, headingTag, overview) {
    const card = element(document, 'section', 'rva-progress-card rva-progress-habits');
    cardHeading(document, card, headingTag, overview ? 'Habits' : 'Habit completion');
    if (!rows?.length) {
      card.append(empty(document, rows ? 'Habit history will appear when habits are scheduled.' : 'Habit history is unavailable.'));
      return card;
    }

    const total = rows.reduce((sum, row) => sum + row.total, 0);
    const completed = rows.reduce((sum, row) => sum + row.completed, 0);
    const rate = percentage(completed, total);
    const label = overview ? 'check-ins' : 'scheduled habit check-ins';
    card.append(element(document, 'strong', 'rva-progress-stat', `${rate}%`),
      element(document, 'p', 'rva-progress-note', `${completed} of ${total} ${label} complete`));

    if (overview) {
      const bars = element(document, 'div', 'rva-progress-spark');
      bars.setAttribute('aria-hidden', 'true');
      for (const row of rows.slice(-7)) {
        const track = element(document, 'span', 'rva-progress-spark-track');
        const bar = element(document, 'i');
        bar.style.height = `${percentage(row.completed, row.total)}%`;
        track.append(bar);
        bars.append(track);
      }
      card.append(bars, element(document, 'p', 'rva-progress-note', 'Recent scheduled days'));
    } else {
      const points = rows.map((row) => ({ date: row.date, value: percentage(row.completed, row.total) }));
      card.append(renderChart(document, points, [0, 25, 50, 75, 100], { habit: true, unit: '%' }));
      appendTable(document, card, 'Daily check-ins', ['Date', 'Completed', 'Scheduled'], rows.slice().reverse().map((row) => [longDate.format(row.date), row.completed, row.total]));
    }
    return card;
  }

  function nutritionCard(document, nutrition, headingTag, overview) {
    const card = element(document, 'section', 'rva-progress-card rva-progress-nutrition');
    cardHeading(document, card, headingTag, overview ? 'Nutrition' : 'Nutrition adherence');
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
      if (overview) card.append(element(document, 'p', 'rva-progress-note', `${daysWithPlan} planned ${daysWithPlan === 1 ? 'day' : 'days'}`));
      else counts.push(['Days with planned meals', daysWithPlan], ['Days with a completed meal', daysWithCompletion]);
    }
    const { logged_entries: loggedEntries, average_logged_adherence: average } = nutrition;
    const hasReportedAverage = loggedEntries > 0 && Number.isFinite(average) && average >= 0 && average <= 100;
    if (!overview && validCount(loggedEntries)) counts.push(['Nutrition log entries', loggedEntries]);
    if (hasReportedAverage) {
      const display = withUnit(average, '%');
      if (overview) card.append(element(document, 'p', 'rva-progress-note', `${display} average self-reported adherence`));
      else counts.push(['Average self-reported adherence', display]);
    }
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

  function render(target, data, { headingLevel = 2 } = {}) {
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
    intro.append(element(document, heading, '', 'Progress'));
    if (Number.isFinite(first) && Number.isFinite(last) && first <= last) {
      const range = first === last ? longDate.format(last) : `${shortDate.format(first)} – ${longDate.format(last)}`;
      intro.append(element(document, 'p', '', range));
    }
    header.append(intro);

    const tabs = element(document, 'div', 'rva-progress-tabs');
    tabs.setAttribute('role', 'tablist');
    tabs.setAttribute('aria-label', 'Progress views');
    const panel = element(document, 'div', 'rva-progress-panel');
    panel.setAttribute('role', 'tabpanel');
    panel.tabIndex = 0;
    panel.id = `rva-progress-panel-${++instance}`;
    const buttons = ['Overview', 'Habits', 'Nutrition'].map((name, index) => {
      const button = element(document, 'button', '', name);
      button.type = 'button';
      button.id = `${panel.id}-tab-${index}`;
      button.setAttribute('role', 'tab');
      button.setAttribute('aria-controls', panel.id);
      tabs.append(button);
      return button;
    });

    function select(index) {
      buttons.forEach((button, position) => {
        button.tabIndex = position === index ? 0 : -1;
        button.setAttribute('aria-selected', String(position === index));
      });
      panel.setAttribute('aria-labelledby', buttons[index].id);
      if (index === 0) {
        const grid = element(document, 'div', 'rva-progress-grid');
        grid.append(habitCard(document, habits, cardHeadingTag, true), nutritionCard(document, data?.nutrition, cardHeadingTag, true));
        if (validCount(data?.workout_count)) {
          const workout = element(document, 'section', 'rva-progress-card');
          cardHeading(document, workout, cardHeadingTag, 'Workouts');
          workout.append(element(document, 'p', 'rva-progress-note',
            `${data.workout_count} completed in the last 30 days`));
          grid.append(workout);
        }
        panel.replaceChildren(weightCard(document, weight, cardHeadingTag), grid);
      } else if (index === 1) panel.replaceChildren(habitCard(document, habits, cardHeadingTag, false));
      else panel.replaceChildren(nutritionCard(document, data?.nutrition, cardHeadingTag, false));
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
    select(0);
    header.append(tabs);
    root.append(header, panel);
    target.replaceChildren(root);
  }

  window.RVAClientProgress = Object.freeze({ render });
})();
