(() => {
  'use strict';
  function numeric(value) {
    if (typeof value !== 'number' && (typeof value !== 'string' || !value.trim())) return null;
    return Number.isFinite(Number(value)) && Number(value) >= 0 ? Number(value) : null;
  }

  function localDate() {
    const now = new Date();
    const pad = value => String(value).padStart(2, '0');
    return [now.getFullYear(), pad(now.getMonth() + 1), pad(now.getDate())].join('-');
  }

  function span(className, text) {
    const node = document.createElement('span');
    if (className) node.className = className;
    node.textContent = text;
    return node;
  }

  function render(root, data, loading = false) {
    const el = id => root.getElementById(id);
    const firstName = typeof data?.first_name === 'string' ? data.first_name.trim() : '';
    const hour = new Date().getHours();
    const greeting = hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening';
    el('greeting-line').textContent = firstName ? 'Good ' + greeting + ',' : 'Welcome back!';
    const name = el('member-name');
    name.replaceChildren();
    if (firstName) {
      const wave = span('greeting-wave', '👋');
      wave.setAttribute('aria-hidden', 'true');
      name.append(document.createTextNode(firstName + '!'), wave);
    }
    const measuredScore = numeric(data?.health_score);
    const healthScore = measuredScore !== null && measuredScore <= 100 ? measuredScore : null;
    const hasScore = healthScore !== null;
    el('dashboard-overview').classList.toggle('score-unavailable', !hasScore);
    const ring = el('score-ring');
    ring.style.setProperty('--score-end', ((healthScore ?? 0) * 2.7) + 'deg');
    el('health-score').hidden = !hasScore;
    el('health-score').textContent = hasScore ? Math.round(healthScore) : '';
    const recordedCaption = typeof data?.health_score_caption === 'string' ? data.health_score_caption.trim() : '';
    el('health-caption').classList.toggle('stat-empty', !hasScore);
    el('health-caption').textContent = !hasScore
      ? (loading ? 'Loading…' : data ? 'No score yet' : 'Unavailable')
      : (recordedCaption || 'Recorded score');

    const streak = numeric(data?.streak);
    const hasStreak = Number.isInteger(streak);
    el('streak-value').hidden = !hasStreak;
    el('streak-value').textContent = hasStreak ? (streak === 30 ? '30+' : streak) : '';
    el('streak-unit').classList.toggle('stat-empty', !hasStreak);
    el('streak-unit').textContent = hasStreak ? (streak === 1 ? 'day' : 'days')
      : (loading ? 'Loading…' : data ? 'No streak yet' : 'Unavailable');
    const level = typeof data?.dashboard_level === 'string' ? data.dashboard_level.trim() : '';
    const levelValue = el('level-value');
    levelValue.textContent = level;
    levelValue.hidden = !level;
    levelValue.classList.toggle('is-gold', level.toLowerCase() === 'gold');
    el('level-status').hidden = Boolean(level);
    el('level-status').textContent = loading ? 'Loading…' : data ? 'No level yet' : 'Unavailable';

    const habits = Array.isArray(data?.habits) ? data.habits.filter(habit =>
      typeof habit?.id === 'string' && habit.id.trim() && typeof habit.name === 'string' && habit.name.trim()) : [];
    const count = habits.filter(habit => habit?.completed === true).length;
    const progress = el('journey-progress');
    progress.hidden = !habits.length;
    progress.textContent = habits.length ? Math.round(count * 100 / habits.length) + '% Complete' : '';
    progress.title = habits.length ? count + ' of ' + habits.length + ' complete' : '';
    el('journey-empty').hidden = habits.length > 0;
    el('journey-empty').textContent = loading ? 'Loading today’s journey…' : data ? 'No habits are due today.' : 'Journey details are unavailable.';
    const rows = habits.map(habit => {
      const row = document.createElement('li');
      const complete = habit?.completed === true;
      row.classList.toggle('complete', complete);
      const mark = span('check', '✓');
      mark.setAttribute('aria-hidden', 'true');
      const label = span('habit-name', habit.name.trim());
      const end = span('result', complete ? '✓' : '');
      end.setAttribute('aria-hidden', 'true');
      row.append(mark, label, end, span('visually-hidden', complete ? 'Complete' : 'Due'));
      return row;
    });
    el('journey-habits').replaceChildren(...rows);
  }

  window.RVAClientDashboardView = Object.freeze({ render, numeric, localDate });
})();
