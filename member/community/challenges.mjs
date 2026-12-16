import { element, notice } from '../walkthrough-display/page.mjs';
import { loadSampleChallenge, sampleChallengeCard } from './sample-challenge.mjs';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const statuses = new Map([['active', 'Active'], ['paused', 'Paused'], ['completed', 'Completed']]);
const dates = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeZone: 'UTC' });
const numbers = new Intl.NumberFormat(undefined, { maximumFractionDigits: 10 });

function enrollments(client) {
  return client.rpc('member_challenges', {
    p_enrollment: null, p_time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  });
}

function challengeSpaces(client) {
  return client.from('my_community_spaces').select('space_id,challenge_id,name,description').eq('space_type', 'challenge');
}

function fromEnrollment(row) {
  return { ...row, name: row.title, destination: { enrollment: row.enrollment_id } };
}

function fromSpace(row) {
  return { ...row, destination: { space: row.space_id } };
}

export async function loadChallengeCards(client) {
  const sample = loadSampleChallenge(client);
  try {
    const [assigned, spaces] = await Promise.all([
      enrollments(client),
      challengeSpaces(client).order('name').limit(50),
    ]);
    const visibleEnrollments = new Map();
    for (const row of assigned.data ?? []) {
      if (uuid.test(row.enrollment_id) && row.title) visibleEnrollments.set(row.enrollment_id, fromEnrollment(row));
    }
    const enrolledChallenges = new Set([...visibleEnrollments.values()].map(row => row.challenge_id).filter(Boolean));
    const separateSpaces = (spaces.data ?? []).filter(row => uuid.test(row.space_id) && row.name && !enrolledChallenges.has(row.challenge_id));
    return { rows: [...visibleEnrollments.values(), ...separateSpaces.map(fromSpace)], incomplete: !!(assigned.error || spaces.error), sample: await sample };
  } catch {
    return { rows: [], incomplete: true, sample: await sample };
  }
}

export async function loadChallengeDetail(client, selection) {
  const keys = ['enrollment', 'space'].filter(key => selection.has(key));
  if (!keys.length) return undefined;
  const [key] = keys;
  const values = selection.getAll(key);
  if (keys.length !== 1 || values.length !== 1 || !uuid.test(values[0])) return null;
  const [id] = values;
  if (key === 'enrollment') {
    const { data, error } = await client.rpc('member_challenges', {
      p_enrollment: id, p_time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    });
    if (error) throw error;
    return data?.[0] ? fromEnrollment(data[0]) : null;
  }
  const { data, error } = await challengeSpaces(client).eq('space_id', id).maybeSingle();
  if (error) throw error;
  return data ? fromSpace(data) : null;
}

function formatDate(value) {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : dates.format(date);
}

function dateRange(row) {
  const start = formatDate(row.starts_on);
  const end = formatDate(row.ends_on);
  if (start && end) return start === end ? start : `${start} – ${end}`;
  if (start) return `Starts ${start}`;
  return end ? `Ends ${end}` : '';
}

function addMetric(metrics, label, value, unit) {
  if (!Number.isFinite(value)) return;
  const metric = element('div');
  const display = [numbers.format(value), unit].filter(Boolean).join(' ');
  metric.append(element('dt', label), element('dd', display));
  metrics.append(metric);
}

function progress(row) {
  const percent = row.completion_percent;
  if (!Number.isFinite(percent) || percent < 0 || percent > 100) return null;
  const container = element('div', '', 'member-challenge-progress');
  const meter = element('progress');
  meter.max = 100;
  meter.value = percent;
  meter.setAttribute('aria-label', `${row.name} completion`);
  container.append(element('span', `${numbers.format(percent)}% complete`), meter);
  return container;
}

export function challengeCard(row, detail = false) {
  const card = element('article', '', 'walk-card member-challenge-card');
  const heading = element('header', '', 'member-challenge-heading');
  heading.append(element('h2', row.name));
  const status = statuses.get(row.enrollment_status);
  if (status) heading.append(element('span', status, 'member-challenge-status'));
  card.append(heading);
  const schedule = dateRange(row);
  if (schedule) card.append(element('p', schedule, 'member-challenge-dates'));
  if (row.description) card.append(element('p', row.description, 'member-challenge-description'));
  if (detail) {
    const metrics = element('dl', '', 'member-challenge-metrics');
    addMetric(metrics, 'Current', row.current_value, row.unit);
    addMetric(metrics, 'Goal', row.target_value, row.unit);
    if (metrics.childElementCount) card.append(metrics);
  }
  const completion = progress(row);
  if (completion) card.append(completion);
  if (!detail) {
    const link = element('a', 'View challenge details', 'member-challenge-action');
    link.href = `/member/challenges/?${new URLSearchParams(row.destination)}`;
    link.setAttribute('aria-label', `View challenge details for ${row.name}`);
    card.append(link);
  }
  return card;
}

export function showChallengeCards(body, result, query = '') {
  const cards = result.rows.filter(row => !query || [row.name, row.description]
    .some(value => typeof value === 'string' && value.toLocaleLowerCase().includes(query))).map(row => challengeCard(row));
  const sample = result.sample;
  if (sample && (!query || [sample.title, sample.description, 'Sample challenge']
    .some(value => typeof value === 'string' && value.toLocaleLowerCase().includes(query)))) {
    cards.push(sampleChallengeCard(sample));
  }
  if (result.incomplete) cards.push(notice('Challenges could not be loaded', 'Reload the page to try again.'));
  else if (!cards.length) cards.push(query ? notice('No matching challenges', 'Try another search.')
    : notice('Your challenges', 'You haven’t joined any challenges yet.'));
  body.replaceChildren(...cards);
}
