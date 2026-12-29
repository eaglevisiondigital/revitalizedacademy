(() => {
  'use strict';

  const href = '/member/health-score/';
  const number = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
  const calendar = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' });
  const date = value => calendar.format(Date.parse(value));
  const valid = n => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 100;
  const delta = (after, before) => (Math.round(after * 100) - Math.round(before * 100)) / 100;
  const signed = n => (n > 0 ? '+' : '') + number.format(n);
  const next = day => new Date(Date.parse(day) + 86400000).toISOString();

  async function starting(client) {
    let result = await client.rpc('member_health_questions', { op: 'summary' });
    if (result.error?.code === 'PGRST202') result = await client.rpc('review_member_profile', { op: 'summary' });
    if (result.error || !result.data) throw Error('Starting score unavailable');
    const { starting_score: score, score_source: source } = result.data;
    if (score == null) return null;
    if (!valid(score) || !['coach', 'roadmap'].includes(source)) throw Error('Invalid starting score');
    return { score, label: source === 'coach' ? 'Coach-assigned starting score' : 'Vitality Roadmap starting score' };
  }

  async function current(client, day, review) {
    const result = await client.rpc(review?.dashboard || 'get_my_client_dashboard', { p_date: day });
    if (result.error || result.data?.date !== day) throw Error('Score unavailable');
    const value = result.data.health_score;
    if (value === null) return starting(client);
    if (!valid(value)) throw Error('Invalid score');
    return { score: value, label: 'Recorded score' };
  }

  // Mirror the dashboard's UTC cutoff and tie break. The member's contact
  // comes from my_member_dashboard after authorization, never the URL.
  async function records(client, contact, day, active) {
    const end = next(day);
    const rows = [], ids = new Set();
    let total;
    do {
      const result = await client.from('wellness_score_snapshots')
        .select('id,score,calculated_at', { count: 'exact' })
        .eq('contact_id', contact).eq('score_type', 'revitalized_health_score')
        .lt('calculated_at', end)
        .order('calculated_at', { ascending: false }).order('id', { ascending: true })
        .range(rows.length, rows.length + 499);
      if (!active()) return [];
      if (result.error || !Array.isArray(result.data) || !Number.isSafeInteger(result.count) ||
          result.count < 0 || (total !== undefined && total !== result.count)) throw Error('History unavailable');
      total = result.count;
      if (!result.data.length && rows.length < total) throw Error('Incomplete history');
      for (const row of result.data) {
        if (!row.id || ids.has(row.id) || !valid(row.score) || !(Date.parse(row.calculated_at) < Date.parse(end)) ||
            Date.parse(row.calculated_at) > Date.parse(rows.at(-1)?.at)) throw Error('Invalid history');
        ids.add(row.id);
        rows.push({ score: row.score, at: row.calculated_at });
      }
    } while (rows.length < total);
    if (rows.length !== total) throw Error('History changed');
    return rows;
  }

  function brief(client, day, active, review) {
    const card = document.createElement('section');
    card.className = 'health-brief';
    card.setAttribute('aria-label', 'Health Score');
    card.innerHTML = '<a data-score-link href="/member/health-score/"><span>Health Score</span><strong>View history</strong></a>' +
      '<details><summary>About your score</summary><p>Loading your score…</p>' +
      '<a data-score-open href="/member/health-score/">View full history and influences</a></details>';
    const explanation = card.querySelector('p');
    current(client, day, review).then(entry => {
      if (!active()) return;
      if (entry) {
        card.querySelector('strong').textContent = number.format(entry.score);
        explanation.textContent = entry.label + ' · ' + number.format(entry.score) + ' out of 100. See how your score has changed over time.';
      } else explanation.textContent = 'Your history will start when you have a score.';
    }).catch(() => {
      if (active()) explanation.textContent = 'We couldn’t load your latest score. Open your history to try again.';
    });
    return card;
  }

  window.RVAHealthScore = Object.freeze({ href, records, starting, brief, date, number, signed, delta });
})();
