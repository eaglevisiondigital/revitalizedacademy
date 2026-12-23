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

  function renderScore(root, data, loading, intake) {
    const el = id => root.getElementById(id);
    const ring = el('score-ring');
    if (!ring) return;
    const profile = intake?.summary();
    const current = numeric(data?.health_score);
    const start = numeric(profile?.starting_score);
    const measured = current !== null && current <= 100;
    const score = measured ? current : start !== null && start <= 100 ? start : null;
    const label = typeof data?.health_score_caption === 'string' ? data.health_score_caption.trim() : '';
    ring.hidden = score === null;
    ring.style.setProperty('--score-end', ((score ?? 0) * 2.7) + 'deg');
    el('health-score').hidden = score === null;
    el('health-score').textContent = score === null ? '' : String(Math.round(score));
    el('health-caption').classList.remove('stat-empty');
    el('health-caption').textContent = score === null ? '' : measured ? label || 'Recorded score' : 'Starting score';
    // Today shows only the main score. Older pages also have Roadmap guidance.
    const card = el('dashboard-score');
    if (card) card.hidden = score === null;
    const guide = el('score-guidance');
    if (!guide) return;
    guide.replaceChildren();
    el('dashboard-overview').classList.toggle('score-unavailable', score === null);
    const source = profile?.score_source === 'coach' ? 'Coach-assigned' : 'Vitality Roadmap';
    if (start !== null && start <= 100) guide.append(span('score-credit', source + ' · Started at ' + start));
    if (loading || profile === undefined) {
      if (score === null) guide.textContent = 'Checking your Roadmap…';
      return;
    }
    function link(action, href) {
      const button = document.createElement('a');
      button.href = href;
      button.textContent = action;
      guide.append(button);
      return button;
    }
    if (!profile) {
      guide.append(span('', 'We couldn’t check your answers.'));
      link('Check your Roadmap', '/member/roadmap/');
      return;
    }

    // roadmap_missing describes gaps in today's question catalog. A verified
    // completion still stands, even when newer fields or intake items are blank.
    if (profile.roadmap_state === 'completed') {
      if (score === null) {
        guide.append(span('', 'Your Roadmap is complete. Your Health Score isn’t available yet.'));
        link('Message your coach', '/member/messages/');
      } else {
        link('View your Roadmap', '/member/roadmap/');
      }
      return;
    }

    if (intake?.dismissed?.()) {
      if (score === null) guide.append(span('', 'Your Health Score isn’t available yet.'));
      return;
    }

    // Pending and skipped inputs are both unanswered. Photos are uploads.
    const missing = Object.keys(profile.items).filter(key =>
      !key.startsWith('progress_') && ['pending', 'skipped'].includes(profile.items[key]));
    if (profile.roadmap_missing || profile.next_section || missing.length) {
      const destination = profile.roadmap_missing || profile.next_section
        ? '/member/intake/?health-score' : '/member/app/?health-score#member-intake';
      const cta = link('Answer the questions needed for your Health Score', destination);
      cta.dataset.healthQuestions = '';
      const metrics = { age:'age', height:'height', weight:'weight', blood_pressure:'blood pressure', resting_pulse:'resting pulse' };
      const key = missing.find(name => metrics[name]);
      if (!profile.roadmap_missing && key && score === null) {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = 'Add ' + metrics[key];
        button.addEventListener('click', () => intake.select(key));
        guide.append(button);
      }
    } else if (score === null) {
      guide.append(span('', 'Your answers are saved. Your coach can set a starting score while you wait for results.'));
      link('Message your coach', '/member/messages/');
    }
  }

  function render(root, data, loading = false, intake) {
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
    renderScore(root, data, loading, intake);

    const streak = numeric(data?.streak);
    const hasStreak = Number.isInteger(streak);
    el('streak-value').hidden = !hasStreak;
    el('streak-value').textContent = hasStreak ? streak : '';
    el('streak-unit').classList.toggle('stat-empty', !hasStreak);
    el('streak-unit').textContent = hasStreak ? (streak === 1 ? 'day' : 'days')
      : (loading ? 'Loading…' : 'Unavailable');
    const level = typeof data?.dashboard_level === 'string' ? data.dashboard_level.trim() : '';
    const levelValue = el('level-value');
    levelValue.textContent = level;
    levelValue.hidden = !level;
    levelValue.title = level ? 'One level per day with a completed habit' : '';
    el('level-status').hidden = Boolean(level);
    el('level-status').textContent = loading ? 'Loading…' : 'Unavailable';

    const verified = Array.isArray(data?.habits) && data.habits.every(habit =>
      typeof habit?.id === 'string' && habit.id.trim() && typeof habit.name === 'string' &&
      habit.name.trim() && typeof habit.completed === 'boolean');
    const habits = verified ? data.habits : [];
    const count = habits.filter(habit => habit?.completed === true).length;
    const progress = el('journey-progress');
    progress.hidden = !habits.length;
    const rounded = habits.length ? Math.round(count * 100 / habits.length) : 0;
    const rate = count < habits.length ? Math.min(99, rounded) : rounded;
    progress.textContent = habits.length ? rate + '% Complete' : '';
    progress.title = habits.length ? count + ' of ' + habits.length + ' complete' : '';
    el('journey-empty').hidden = habits.length > 0;
    el('journey-empty').textContent = loading ? 'Loading today’s journey…' : verified ? 'No habits are due today.' : 'Journey details are unavailable.';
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

  window.RVAClientDashboardView = Object.freeze({ render, renderScore, numeric, localDate });
})();
