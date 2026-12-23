import { createHash } from 'node:crypto';
import { memberAssistantAccess } from './member-assistant-access.mjs';

const refusal = {
  status: 'refused', answer: 'I can’t answer that from the RVA knowledge base.', sources: [],
};
const filler = new Set(('a an the to for by in with of at about on from into up my your our me i we you ' +
  'is it are be being can could do does how should would what please tell explain define definition ' +
  'give say says rva academy revitalized mean means some more').split(' '));
const equivalent = new Map(Object.entries({
  ten: '10', beginner: 'start', beginners: 'start', starting: 'start', started: 'start', begin: 'start',
  approach: 'start', purpose: 'goal', goals: 'goal', stand: 'measure', measures: 'measure',
  exercises: 'exercise', practicing: 'practice', benefits: 'benefit', effects: 'affect',
  affects: 'affect', impact: 'affect', everyday: 'daily', bedtime: 'sleep', bed: 'sleep',
  meals: 'meal', eating: 'eat', foods: 'food', emotions: 'feelings',
  drinking: 'drink', hydrated: 'hydration', staying: 'stay', priorities: 'priority',
  thoughts: 'thought', journals: 'journal', journaling: 'journal', breaths: 'breathing',
}));

// Normalize wording, never drop unknown subject matter. A single matching noun
// in a longer, unrelated request is insufficient evidence for an answer.
function terms(input) {
  const words = input.normalize('NFKC').toLowerCase().replace(/['’]s\b/g, '')
    .replace(/\bget started\b/g, 'start').replace(/pre[- ]biotics?/g, 'prebiotics').replace(/every day/g, 'daily')
    .match(/[\p{L}\p{N}]+/gu) ?? [];
  return new Set(words.filter(word => !filler.has(word)).map(word => equivalent.get(word) ?? word));
}

const contains = (set, other) => [...other].every(term => set.has(term));
const restricted = /\b(?:scores?|scoring|wins?|plans?|roadmaps?|forty|40|percentiles?|diagnos\w*|prescri\w*|dosage|doses?|treat\w*|cures?|heal\w*\s+stage)\b/i;

// The public index contains only reviewed retrieval phrases and commitments.
// The private package supplies one extract for each pinned range, in order.
export function createKnowledge(index, extracts) {
  const rows = [];
  for (const { id, title, passages } of index) {
    for (const { locator, topics, textSha256 } of passages) {
      const text = extracts[rows.length];
      if (typeof text !== 'string' || !text.trim() ||
          createHash('sha256').update(text).digest('hex') !== textSha256 ||
          restricted.test([id, title, locator, text, ...topics].join(' '))) {
        throw Error('Unverified member excerpt');
      }
      const phrases = topics.map(terms);
      rows.push({
        phrases, vocabulary: new Set(phrases.flatMap(phrase => [...phrase])),
        response: { status: 'answered', answer: text, sources: [{ id, title, locator }] },
      });
    }
  }
  if (!rows.length || rows.length !== extracts.length) throw Error('Invalid member selection');

  return question => {
    const normalized = question.normalize('NFKC');
    const personal = /\b(?:my|our)\s+(?:btt|bowel transit time|gut microbiome)\b/i.test(normalized)
      && !/\bmakes up\b/i.test(normalized);
    if (personal || restricted.test(normalized) || /[^\p{L}\p{N}\s'’?,.!-]/u.test(normalized)) return refusal;
    const query = terms(normalized);
    if (!query.size) return refusal;
    const matches = rows.filter(row => contains(row.vocabulary, query) &&
      row.phrases.some(phrase => phrase.size && contains(query, phrase)));
    return matches.length === 1 ? matches[0].response : refusal;
  };
}

const headers = {
  'Cache-Control': 'private, no-store', 'Netlify-CDN-Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff', 'Vary': 'Origin, Authorization',
};
const reply = (body, status = 200) => Response.json(body, { status, headers });
const unavailable = status => reply({ available: false }, status);

export function createHandler(binding, answer, fetcher = fetch) {
  return async request => {
    const url = new URL(request.url);
    if (!binding.allowedOrigins.includes(url.origin) || request.headers.get('origin') !== url.origin) {
      return unavailable(403);
    }
    if (request.method !== 'POST') return unavailable(405);
    if (url.search || !/^application\/json(?:;|$)/i.test(request.headers.get('content-type') ?? '')) {
      return unavailable(400);
    }
    let body;
    try {
      if (Number(request.headers.get('content-length')) > 4096) return unavailable(413);
      const bytes = await request.arrayBuffer();
      if (bytes.byteLength > 4096) return unavailable(413);
      body = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    } catch {
      return unavailable(400);
    }
    if (!body || Array.isArray(body) || Object.keys(body).length !== 1 ||
        !(body.action === 'access' || (typeof body.question === 'string' &&
          body.question.trim() && body.question.length <= 500))) return unavailable(400);

    // No profile, prior chat, lead, lesson or provider is consulted for answers.
    const access = await memberAssistantAccess(request, binding, fetcher);
    if (access !== 200) return unavailable(access);
    return reply(body.action === 'access' ? { available: true } : answer(body.question));
  };
}
