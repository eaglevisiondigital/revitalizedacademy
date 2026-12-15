import { element } from '../walkthrough-display/page.mjs';

export const sampleChallengeSlug = '30-day-energy-challenge';
const href = `/member/challenges/?sample=${sampleChallengeSlug}`;
const sampleLabel = 'Sample challenge';
const numbers = new Intl.NumberFormat();

export async function loadSampleChallenge(client) {
  try {
    const { data, error } = await client.rpc('get_my_sample_energy_challenge');
    if (!error && data?.sample === true && data.slug === sampleChallengeSlug && data.title) return data;
  } catch {
    // The regular challenge list remains available if the optional sample cannot load.
  }
  return null;
}

function sampleHeading(row) {
  const head = element('header', '', 'sample-challenge-heading');
  const labels = element('div', '', 'sample-challenge-labels');
  labels.append(element('span', sampleLabel, 'member-challenge-status'));
  if (row.challenge_type) labels.append(element('span', row.challenge_type));
  head.append(labels, element('h2', row.title));
  return head;
}

export function sampleChallengeCard(row) {
  const card = element('article', '', 'walk-card member-challenge-card sample-challenge-list-card');
  card.append(sampleHeading(row), element('p', row.description, 'member-challenge-description'));
  const link = element('a', 'View sample challenge', 'member-challenge-action');
  link.href = href;
  card.append(link);
  return card;
}

function sampleMetric(label, value) {
  const metric = element('div');
  metric.append(element('dt', label), element('dd', value));
  return metric;
}

function progressRing(percent) {
  if (!Number.isFinite(percent) || percent < 0 || percent > 100) return null;
  const ring = element('div', '', 'sample-progress-ring');
  ring.setAttribute('role', 'progressbar');
  ring.setAttribute('aria-label', 'Challenge completion');
  ring.setAttribute('aria-valuemin', '0');
  ring.setAttribute('aria-valuemax', '100');
  ring.setAttribute('aria-valuenow', String(percent));
  ring.style.setProperty('--sample-percent', `${percent}%`);
  const center = element('div', '', 'sample-progress-center');
  center.append(element('strong', `${numbers.format(percent)}%`), element('span', 'Complete'));
  ring.append(center);
  return ring;
}

function checklist(items) {
  const section = element('section', '', 'walk-card sample-challenge-section');
  const title = element('header', '', 'sample-section-heading');
  const completed = items.filter(item => item.completed === true).length;
  title.append(element('h3', 'Daily habits'), element('span', `${completed} of ${items.length} complete`));
  const list = element('ul', '', 'walk-list sample-habits');
  for (const item of items) {
    const checked = item.completed === true;
    const line = element('li');
    const marker = element('span', checked ? '✓' : '', `sample-habit-marker${checked ? ' sample-habit-done' : ''}`);
    marker.setAttribute('aria-hidden', 'true');
    const state = element('span', checked ? 'Complete' : 'Open', 'sample-habit-state');
    line.append(marker, element('span', item.label), state);
    list.append(line);
  }
  section.append(title, list);
  return section;
}

function leaderboard(items) {
  const section = element('section', '', 'walk-card sample-challenge-section');
  const title = element('header', '', 'sample-section-heading');
  title.append(element('h3', 'Top 5'), element('span', 'Sample leaderboard'));
  const list = element('ol', '', 'walk-list sample-leaders');
  for (const item of items) {
    const line = element('li');
    const rank = element('span', String(item.rank), 'sample-leader-rank');
    rank.setAttribute('aria-hidden', 'true');
    line.append(rank, element('span', item.display_name));
    if (Number.isFinite(item.completion_percent)) line.append(element('strong', `${numbers.format(item.completion_percent)}%`));
    list.append(line);
  }
  section.append(title, list);
  return section;
}

export function sampleChallengeDetail(row) {
  const detail = element('article', '', 'sample-challenge-detail');
  const hero = element('section', '', 'sample-challenge-hero');
  hero.append(sampleHeading(row));
  if (row.tagline) hero.append(element('p', row.tagline, 'sample-challenge-tagline'));
  if (row.description) hero.append(element('p', row.description));
  const overview = element('section', '', 'walk-card sample-challenge-overview');
  const ring = progressRing(row.completion_percent);
  if (ring) overview.append(ring);
  const copy = element('div', '', 'sample-challenge-overview-copy');
  const statusLine = element('div', '', 'sample-section-heading');
  statusLine.append(element('h3', `Day ${row.day_number} of ${row.day_count}`));
  if (row.joined === true) statusLine.append(element('span', 'Joined', 'member-challenge-status'));
  const metrics = element('dl', '', 'sample-challenge-metrics');
  if (row.goal) metrics.append(sampleMetric('Goal', row.goal));
  if (Number.isInteger(row.participant_count)) metrics.append(sampleMetric('Sample participants', numbers.format(row.participant_count)));
  copy.append(statusLine, metrics);
  overview.append(copy);
  detail.append(hero, overview);
  if (Array.isArray(row.checklist) && row.checklist.length) detail.append(checklist(row.checklist));
  if (Array.isArray(row.leaderboard) && row.leaderboard.length) detail.append(leaderboard(row.leaderboard));
  return detail;
}
