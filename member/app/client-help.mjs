import { featureHelpArticles } from '../member-help-features.mjs';
import { deviceHelpArticles } from '../member-help-devices.mjs';

export const helpTopics = new Map([
  ['getting-started', 'Getting Started'],
  ['course', 'My Course'],
  ['nutrition', 'Nutrition'],
  ['habits', 'Habits'],
  ['workouts', 'Workouts'],
  ['files-messages', 'My Files and Messages'],
  ['devices', 'Devices and Health Apps'],
  ['account-billing', 'My Account and Billing'],
]);

export const helpArticles = [...featureHelpArticles, ...deviceHelpArticles];
const articleBySlug = new Map(helpArticles.map(article => [article.slug, article]));

const commonWords = new Set([
  'a', 'an', 'and', 'are', 'can', 'could', 'do', 'does', 'for', 'from', 'help', 'how', 'i', 'in',
  'is', 'it', 'me', 'my', 'of', 'on', 'please', 'the', 'to', 'what', 'when', 'where', 'with', 'you', 'your',
]);
const wordForms = {
  connected: 'connect', connecting: 'connect', connection: 'connect', connections: 'connect',
  paired: 'pair', pairing: 'pair', syncing: 'sync', synced: 'sync',
  logged: 'log', logging: 'log', logs: 'log', readings: 'reading',
  watches: 'watch', courses: 'course', meals: 'meal', messages: 'message', workouts: 'workout',
  devices: 'device', apps: 'app', habits: 'habit', files: 'file', recipes: 'recipe',
  payments: 'payment', invoices: 'invoice', billing: 'bill', bills: 'bill', charges: 'charge',
};

function words(value) {
  return (value.toLowerCase().normalize('NFKD').replace(/\p{Mark}/gu, '').match(/[a-z0-9]+/g) || [])
    .filter(word => !commonWords.has(word)).map(word => Object.hasOwn(wordForms, word) ? wordForms[word] : word);
}

const indexedArticles = helpArticles.map(article => {
  const title = words(article.title);
  const keywords = article.keywords.map(words);
  const weights = new Map();
  for (const [terms, weight] of [
    [words(article.steps.join(' ')), 1],
    [words(helpTopics.get(article.category)), 2],
    [keywords.flat(), 5],
    [title, 7],
  ]) {
    for (const term of terms) weights.set(term, weight);
  }
  return { article, weights, phrases: [title, ...keywords].map(phrase => phrase.join(' ')) };
});

export function searchHelp(query) {
  const queryWords = words(query);
  if (!queryWords.length) return [];
  const terms = [...new Set(queryWords)];
  const phrase = queryWords.join(' ');
  return indexedArticles.map(({ article, weights, phrases }) => {
    const matched = terms.map(term => weights.get(term) || 0);
    const coverage = matched.filter(Boolean).length / terms.length;
    const phraseScore = phrases.includes(phrase) ? 16 : 0;
    const score = (matched.reduce((sum, weight) => sum + weight, 0) + phraseScore) * coverage;
    return { article, score, coverage };
  }).filter(result => result.score > 0 && result.coverage >= .5)
    .sort((left, right) => right.score - left.score || left.article.title.localeCompare(right.article.title))
    .map(result => result.article);
}

function element(tag, content, className) {
  const node = document.createElement(tag);
  if (content) node.textContent = content;
  if (className) node.className = className;
  return node;
}

function helpLink(label, params, className) {
  const link = element('a', label, className);
  link.href = params ? `#help?${new URLSearchParams(params)}` : '#help';
  return link;
}

function rowLink(label, params) {
  const row = element('li');
  const link = helpLink(label, params, 'rva-help-row');
  const chevron = window.RVAClientShell?.icon('chevron');
  if (chevron) link.append(chevron);
  row.append(link);
  return row;
}

function articleList(articles) {
  const list = element('ul', '', 'rva-help-list');
  for (const article of articles) list.append(rowLink(article.title, { article: article.slug }));
  return list;
}

function renderTopics(content) {
  const list = element('ul', '', 'rva-help-topics');
  for (const [id, title] of helpTopics) list.append(rowLink(title, { topic: id }));
  const title = element('h2', 'Browse by topic');
  content.replaceChildren(title, list);
  return title;
}

function renderCategory(content, topic) {
  const title = element('h2', helpTopics.get(topic));
  const articles = helpArticles.filter(article => article.category === topic);
  content.replaceChildren(title, articles.length ? articleList(articles) : element('p', 'Guides for this topic aren’t available yet.'));
  return title;
}

function renderArticle(content, article) {
  const title = element('h2', article.title);
  const card = element('article', '', 'rva-help-article');
  card.append(helpLink(helpTopics.get(article.category), { topic: article.category }, 'rva-help-category'), title);
  if (article.summary) card.append(element('p', article.summary, 'rva-help-summary'));

  const steps = element('ol', '', 'rva-help-steps');
  for (const step of article.steps) steps.append(element('li', step));
  card.append(steps);
  content.replaceChildren(card);

  const related = (article.related || []).map(slug => articleBySlug.get(slug)).filter(Boolean);
  if (related.length) content.append(element('h3', 'Related guides'), articleList(related));
  return title;
}

export function mountHelp({ root, routeParams, search, focus }) {
  const panel = element('div', '', 'rva-help');
  const tools = element('div', '', 'rva-help-tools');
  const form = element('form', '', 'rva-help-search');
  form.setAttribute('role', 'search');
  const label = element('label', 'Search help', 'rva-client-visually-hidden');
  label.htmlFor = 'rva-help-query';
  const field = element('input');
  field.id = label.htmlFor;
  field.type = 'search';
  field.maxLength = 200;
  field.autocomplete = 'off';
  field.placeholder = 'Ask a question or search help';
  const submit = element('button', 'Search');
  submit.type = 'submit';
  form.append(label, field, submit);

  const browse = helpLink('Browse topics', null, 'rva-help-browse');
  const status = element('p', '', 'rva-client-visually-hidden');
  status.setAttribute('role', 'status');
  const content = element('section', '', 'rva-help-content');

  function renderLocation() {
    const slug = routeParams.get('article');
    const article = articleBySlug.get(slug);
    const topic = routeParams.get('topic');
    if (article) return renderArticle(content, article);
    if (slug) {
      const title = element('h2', 'Article unavailable');
      content.replaceChildren(title, element('p', 'Search Help Center or browse topics to find another guide.'));
      return title;
    }
    if (helpTopics.has(topic)) return renderCategory(content, topic);
    return renderTopics(content);
  }

  function showResults() {
    if (!field.value.trim()) {
      status.textContent = '';
      renderLocation();
      return [];
    }
    const results = searchHelp(field.value);
    const count = results.length;
    status.textContent = `${count} ${count === 1 ? 'article' : 'articles'} found.`;
    content.replaceChildren(element('h2', 'Search results'), count
      ? articleList(results) : element('p', 'No articles match. Try a different search or browse topics.'));
    return results;
  }

  field.addEventListener('input', showResults);
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (!field.value.trim()) {
      field.focus();
      return;
    }
    const first = showResults()[0];
    if (!first) return;
    const params = new URLSearchParams({ article: first.slug });
    if (location.hash === `#help?${params}`) {
      returnToArticle();
    } else location.hash = `help?${params}`;
  });

  function returnToArticle() {
    field.value = '';
    status.textContent = '';
    focusTitle(renderLocation());
  }

  panel.addEventListener('click', event => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    if (event.target.closest('a')?.hash !== location.hash) return;
    event.preventDefault();
    returnToArticle();
  });

  tools.append(form, browse);
  panel.append(tools, status, content);
  root.replaceChildren(panel);
  const title = renderLocation();
  if (search) field.focus();
  else if (focus) focusTitle(title);
}

function focusTitle(title) {
  title.tabIndex = -1;
  title.focus();
}
