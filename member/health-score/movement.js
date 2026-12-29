(() => {
  'use strict';

  // get_my_wave2_score_movement returns an estimate for this member. It never
  // replaces a recorded Health Score. Only the server assigns factor points.
  const number = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
  const date = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' });
  const score = n => Number.isFinite(n) && n >= 0 && n <= 100;
  const cents = n => Math.round(n * 100);
  const validDate = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
    && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().startsWith(value);

  function valid(data) {
    if (data?.status !== 'ready' || !Array.isArray(data.factors)
      || ![data.score, data.previous_score, data.baseline_score].every(score)
      || ![data.moved, data.adjustment].every(Number.isFinite)
      || !validDate(data.as_of) || !validDate(data.baseline_date) || data.baseline_date > data.as_of
      || typeof data.placeholder !== 'boolean' || typeof data.recalibrated !== 'boolean'
      || typeof data.configuration_changed !== 'boolean') return false;
    const keys = new Set();
    let change = cents(data.adjustment);
    for (const row of data.factors) {
      if (typeof row?.key !== 'string' || !/^[a-z0-9_]{2,70}$/.test(row.key) || keys.has(row.key)
        || !['included', 'disabled', 'missing'].includes(row.status)
        || !Number.isFinite(row.points) || !Number.isFinite(row.change_points)) return false;
      if (row.status === 'included') {
        if (typeof row.label !== 'string' || !row.label.trim() || typeof row.unit !== 'string'
          || ![row.baseline, row.current].every(Number.isFinite)) return false;
      } else if (row.points !== 0) return false;
      keys.add(row.key);
      change += cents(row.change_points);
    }
    // A cap, a reassessment or a weight change can move the total independently.
    return change === cents(data.moved) && change === cents(data.score) - cents(data.previous_score);
  }

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function points(n, key) {
    const sign = n > 0 ? '+' : '';
    const node = element('strong', 'movement-value', sign + number.format(n) + (Math.abs(n) === 1 ? ' pt' : ' pts'));
    node.dataset[key] = String(n);
    node.dataset.direction = n > 0 ? 'up' : n < 0 ? 'down' : 'flat';
    return node;
  }

  function contribution(row, reset) {
    const card = element('article', 'movement-card');
    card.dataset.factor = row.key;
    const header = element('div', 'movement-line');
    header.append(element('h3', '', row.label), points(row.points, 'points'));
    const unit = row.unit === '%' ? '%' : row.unit ? ' ' + row.unit : '';
    const reading = value => number.format(value) + unit;
    const readings = element('p', 'movement-note', reading(row.baseline) + ' at the start · ' + reading(row.current) + ' now');
    card.append(header, readings);
    if (!reset) {
      const change = element('p', 'movement-line movement-change');
      change.append('Change in points ', points(row.change_points, 'change'));
      card.append(change);
    }
    return card;
  }

  function render(root, data) {
    root.replaceChildren();
    root.classList.add('score-movement');
    if (!valid(data)) {
      const waiting = data?.status === 'awaiting_assessment';
      root.dataset.movement = waiting ? 'awaiting_assessment' : 'unavailable';
      root.append(element('p', 'movement-note', waiting
        ? 'Your lifestyle estimate starts when your coach shares your Vitality Roadmap.'
        : 'We can’t show a breakdown of your estimate right now.'));
      return;
    }
    root.dataset.movement = 'ready';
    const summary = element('div', 'movement-summary');
    const header = element('div', 'movement-line');
    const value = element('strong', 'movement-total', number.format(data.score));
    value.dataset.estimate = String(data.score);
    header.append(element('h2', '', 'Lifestyle estimate'), value);
    const change = element('p', 'movement-line');
    change.append(date.format(Date.parse(data.as_of)) + ' (UTC) · From ' + number.format(data.previous_score) + ' ', points(data.moved, 'moved'));
    summary.append(header, change, element('p', 'movement-note',
      (data.placeholder ? 'This preview uses temporary weights. ' : '') + 'Your recorded Health Score stays the same.'));

    const cards = element('div', 'movement-cards');
    const baseline = element('article', 'movement-card movement-baseline');
    baseline.dataset.baseline = String(data.baseline_score);
    const start = element('div', 'movement-line');
    start.append(element('h3', '', 'Vitality Roadmap'), element('strong', '', number.format(data.baseline_score)));
    baseline.append(start, element('p', 'movement-note', 'Starting score · ' + date.format(Date.parse(data.baseline_date))));
    cards.append(baseline);

    const reset = data.recalibrated || data.configuration_changed;
    const included = data.factors.filter(row => row.status === 'included');
    const notes = [];
    if (data.recalibrated) notes.push('Your latest assessment set a new starting score.');
    if (data.configuration_changed) notes.push('The scoring rules changed since the last estimate.');
    if (included.length) {
      notes.push('Each card shows the points added to or taken from your starting score before limits apply.');
      if (!reset) notes.push('Change compares those points with the previous estimate or your first score.');
      for (const row of included) cards.append(contribution(row, reset));
    } else {
      notes.push('We don’t have enough comparable entries to show individual effects yet.');
    }
    root.append(summary, element('p', 'movement-note', notes.join(' ')), cards);

    // Missing observations can remove yesterday’s contribution. Show the
    // resulting change together, without a card suggesting a new observation.
    const omitted = data.factors.reduce((total, row) =>
      row.status === 'included' ? total : total + cents(row.change_points), 0);
    if (omitted) {
      const prior = element('p', 'movement-line movement-note');
      prior.append('Change from factors no longer included ', points(omitted / 100, 'omitted'));
      root.append(prior);
    }
    if (data.adjustment) {
      const adjustment = element('p', 'movement-line movement-note');
      const reason = data.recalibrated ? 'New assessment' : data.configuration_changed ? 'New scoring rules' : 'Score limits';
      adjustment.append(reason + ' · Change from ' + number.format(data.previous_score) + ' ', points(data.adjustment, 'adjustment'));
      root.append(adjustment);
    }
  }

  window.RVAHealthMovement = Object.freeze({ render });
})();
