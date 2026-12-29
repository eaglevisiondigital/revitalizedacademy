// Older saved plans can still contain a retired section. Filter only the
// displayed copy, leaving versions, source answers and check-in data intact.
(() => {
  'use strict';
  const plain = value => String(value ?? '').normalize('NFKC').replace(/\p{Cf}/gu, '').trim();
  const labels = ['prayers?', 'affirmations?', 'training', 'healthy[\\s_-]*foods?', 'supplements?', 'sleep'];
  const initial = new RegExp('\\b(?:' + labels.map(label => label[0] + '\\s*\\|\\s*' + label).join('|') + ')\\s*:', 'i');
  const topics = labels.map(label => new RegExp('\\b' + label + '\\b', 'i'));
  function marked(value) {
    const text = plain(value);
    return /\bPATHS\b/.test(text) || /\b(?!paths\b)p[\W_]*a[\W_]*t[\W_]*h[\W_]*s\b/i.test(text)
      || /\bpaths[\s_-]+(?:steps?|framework|daily regimen|regimen|checklist|plan)\b/i.test(text)
      || initial.test(text);
  }

  function grouped(text) {
    return topics.every(topic => topic.test(text));
  }

  // The old formatter wrote a heading and six paragraphs, then the tracker.
  // Keep the next section even if an editor changed or wrapped the steps.
  function copy(value) {
    if (typeof value !== 'string') return '';
    if (!marked(value) && !grouped(plain(value))) return value;
    const kept = [];
    let skipping = false;
    for (const line of value.split(/\r?\n/)) {
      const text = plain(line);
      if (/^(?:Daily tracker\b|Days? \d+\b|END GOAL\b|COACH REVIEW\b|Review checklist\b)/i.test(text)) skipping = false;
      if (marked(text)) skipping = true;
      if (!skipping) kept.push(line);
    }
    const result = kept.join('\n').trim();
    return grouped(plain(result)) ? '' : result;
  }

  function steps(rows) {
    if (!Array.isArray(rows)) return [];
    const names = rows.map(row => plain(row?.name));
    const isGroup = grouped(names.filter(name => !marked(name)).join('\n'));
    return rows.filter((row, index) => names[index] && !marked(names[index]) &&
      !(isGroup && topics.some(topic => topic.test(names[index]))));
  }

  window.RVARoadmapCopy = Object.freeze({ copy, steps });
})();
