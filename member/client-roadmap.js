(() => {
  'use strict';

  const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });
  const statusLabels = new Map([
    ['not_started', 'Not started'], ['in_progress', 'In progress'],
    ['completed', 'Completed'], ['sent', 'Sent'],
    ['active', 'Active'], ['paused', 'Paused'], ['nurture', 'In follow-up'],
    ['cancelled', 'Cancelled'], ['converted', 'Converted'], ['pending', 'Pending'],
    ['waiting_client', 'Waiting for you'], ['waiting_revit', 'Waiting for ReVitalized'],
    ['skipped', 'Skipped'], ['waived', 'Waived'], ['blocked', 'Blocked']
  ]);

  function element(document, tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function storedText(value) {
    return typeof value === 'string' ? value.trim() : '';
  }

  function recordDate(document, value) {
    if (typeof value !== 'string' || !Number.isFinite(Date.parse(value))) return null;
    const date = element(document, 'time', '', dateFormat.format(new Date(value)));
    date.dateTime = value;
    return date;
  }

  function appendDates(document, card, fields) {
    const dates = element(document, 'dl', 'roadmap-dates');
    for (const [label, value] of fields) {
      const date = recordDate(document, value);
      if (!date) continue;
      const pair = element(document, 'div');
      const detail = element(document, 'dd');
      detail.append(date);
      pair.append(element(document, 'dt', '', label), detail);
      dates.append(pair);
    }
    if (dates.childElementCount) card.append(dates);
  }

  function appendStatus(document, row, status) {
    const label = statusLabels.get(status);
    if (!label) return;
    const pill = element(document, 'span', 'roadmap-status', label);
    if (status === 'completed' || status === 'sent') pill.classList.add('roadmap-status-complete');
    row.append(pill);
  }

  function heading(document, level, title, status) {
    const row = element(document, 'div', 'roadmap-card-heading');
    row.append(element(document, level, '', title));
    appendStatus(document, row, status);
    return row;
  }

  function progress(document, value, label) {
    if (!Number.isFinite(value) || value < 0 || value > 100) return null;
    const summary = element(document, 'div', 'roadmap-progress');
    const caption = element(document, 'div', 'roadmap-progress-caption');
    const meter = element(document, 'progress', '', `${value}%`);
    meter.setAttribute('aria-label', label);
    meter.max = 100;
    meter.value = value;
    caption.append(element(document, 'span', '', label), element(document, 'strong', '', `${value}%`));
    summary.append(caption, meter);
    return summary;
  }

  function empty(document, text) {
    return element(document, 'p', 'roadmap-empty', text);
  }

  function assessmentCard(document, assessment) {
    const card = element(document, 'section', 'roadmap-card');
    card.append(heading(document, 'h2', 'Vitality Assessment', assessment?.status));
    if (!assessment) {
      card.append(empty(document, 'No Vitality Assessment is available for your account.'));
      const start = element(document, 'a', '', 'Start Vitality Assessment');
      start.href = '/consult.html';
      card.append(start);
      return card;
    }
    const meter = progress(document, assessment.completion_percent, 'Assessment completion');
    if (meter) card.append(meter);
    appendDates(document, card, [['Started', assessment.started_at], ['Completed', assessment.completed_at]]);
    return card;
  }

  function validScore(value) {
    return Number.isFinite(value) && value >= 0 && value <= 100;
  }

  function reportChart(document, chart) {
    const scores = Array.isArray(chart)
      ? chart.filter(point => storedText(point?.label) && validScore(point.score)) : [];
    if (!scores.length) return null;

    const figure = element(document, 'figure', 'roadmap-report-chart');
    figure.append(element(document, 'figcaption', '', 'Vitality score breakdown'));
    for (const { label, score } of scores) {
      const row = element(document, 'div', 'roadmap-progress');
      const caption = element(document, 'div', 'roadmap-progress-caption');
      caption.append(element(document, 'span', '', label), element(document, 'strong', '', `${score} / 100`));
      const meter = element(document, 'meter', '', `${score} out of 100`);
      meter.setAttribute('aria-label', label);
      meter.min = 0;
      meter.max = 100;
      meter.value = score;
      row.append(caption, meter);
      figure.append(row);
    }
    return figure;
  }

  function recommendations(document, records) {
    const items = Array.isArray(records) ? records.filter(record => storedText(record?.title)) : [];
    if (!items.length) return null;

    const section = element(document, 'section', 'roadmap-report-recommendations');
    section.append(element(document, 'h3', '', 'Recommendations'));
    const list = element(document, 'ol');
    for (const { title, description } of items) {
      const row = element(document, 'li');
      row.append(element(document, 'strong', '', title));
      if (storedText(description)) row.append(element(document, 'p', '', description));
      list.append(row);
    }
    section.append(list);
    return section;
  }

  function reportCard(document, report) {
    const card = element(document, 'section', 'roadmap-card');
    card.append(heading(document, 'h2', 'Vitality Report', report?.status === 'sent' ? report.status : null));
    if (report?.status !== 'sent') {
      card.append(empty(document, 'No Vitality report is available for your account.'));
      return card;
    }
    appendDates(document, card, [['Sent on', report.sent_at]]);
    const message = storedText(report.message);
    if (message) card.append(element(document, 'p', 'roadmap-report-message', message));

    const chart = reportChart(document, report.chart);
    const actions = recommendations(document, report.recommendations);
    if (validScore(report.score)) {
      const score = element(document, 'p', 'roadmap-report-score');
      score.append(element(document, 'span', '', 'Vitality score'),
        element(document, 'strong', '', `${report.score} / 100`));
      card.append(score);
    }
    if (chart) card.append(chart);
    if (actions) card.append(actions);
    if (!validScore(report.score) && !chart && !actions) {
      card.append(empty(document, 'This issued report has no structured results.'));
    }
    return card;
  }

  function stepRow(document, step) {
    const row = element(document, 'li', 'roadmap-step');
    const mark = element(document, 'span', 'roadmap-step-mark');
    mark.setAttribute('aria-hidden', 'true');
    if (step.status === 'completed') mark.classList.add('roadmap-step-mark-complete');
    const content = element(document, 'div', 'roadmap-step-content');
    const summary = element(document, 'div', 'roadmap-step-summary');
    summary.append(element(document, 'span', 'roadmap-step-name', storedText(step.name)));
    appendStatus(document, summary, step.status);
    content.append(summary);
    appendDates(document, content, [['Due', step.due_at], ['Completed', step.completed_at]]);
    row.append(mark, content);
    return row;
  }

  function journeyCard(document, journey) {
    const card = element(document, 'section', 'roadmap-card');
    card.append(heading(document, 'h3', storedText(journey.name), journey.status));
    const meter = progress(document, journey.progress_percent, 'Journey completion');
    if (meter) card.append(meter);
    const steps = Array.isArray(journey.steps) ? journey.steps.filter(step => storedText(step?.name)) : [];
    if (!steps.length) {
      card.append(empty(document, 'No client-facing steps are available for this journey.'));
      return card;
    }
    const list = element(document, 'ol', 'roadmap-step-list');
    list.setAttribute('role', 'list');
    list.append(...steps.map(step => stepRow(document, step)));
    card.append(list);
    return card;
  }

  function render(target, snapshot = {}, usesPageHeader = false) {
    const document = target.ownerDocument;
    const roadmap = element(document, 'div', 'rva-client-roadmap');
    if (!usesPageHeader) {
      const header = element(document, 'header', 'roadmap-header');
      header.append(element(document, 'h1', '', 'Vitality Roadmap'));
      roadmap.append(header);
    }

    const body = element(document, 'div', 'roadmap-body');
    const overview = element(document, 'div', 'roadmap-overview');
    overview.append(assessmentCard(document, snapshot?.assessment), reportCard(document, snapshot?.report));

    const journeys = element(document, 'section', 'roadmap-journeys');
    journeys.append(element(document, 'h2', '', 'Journey steps'));
    const records = Array.isArray(snapshot?.journeys) ? snapshot.journeys.filter(journey => storedText(journey?.name)) : [];
    if (records.length) {
      journeys.append(...records.map(journey => journeyCard(document, journey)));
    } else {
      const card = element(document, 'div', 'roadmap-card');
      card.append(empty(document, 'No Roadmap journey is recorded for your account.'));
      journeys.append(card);
    }
    body.append(overview, journeys);
    roadmap.append(body);
    target.replaceChildren(roadmap);
  }

  function mount({ root, client, isCurrent, usesPageHeader }) {
    const document = root.ownerDocument;
    let disposed = false;

    async function load() {
      if (disposed || !isCurrent()) return;
      const loading = element(document, 'p', 'roadmap-empty', 'Loading your Vitality Roadmap…');
      loading.setAttribute('role', 'status');
      root.replaceChildren(loading);
      try {
        const { data, error } = await client.rpc('get_my_client_roadmap');
        if (disposed || !isCurrent()) return;
        if (error) throw error;
        render(root, data, usesPageHeader);
      } catch {
        if (disposed || !isCurrent()) return;
        const error = element(document, 'p', 'roadmap-empty', 'Your Vitality Roadmap could not be loaded.');
        error.setAttribute('role', 'status');
        const retry = element(document, 'button', '', 'Try again');
        retry.type = 'button';
        retry.addEventListener('click', load);
        root.replaceChildren(error, retry);
      }
    }

    load();
    return () => { disposed = true; };
  }

  window.RVAClientRoadmap = { mount };
})();
