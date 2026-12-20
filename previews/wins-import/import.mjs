// This module has no storage or transport. The CSV controls only the text,
// source key and permission flag. The caller supplies a fixed destination.
export const maxBytes = 1024 * 1024;
export const attribution = 'Shared from Mighty Networks with the author’s permission.';
export const sample = `post_id,body,permission
104,"I took the stairs all week, even on Friday!",yes
107,"I finished my first three-mile walk.
Next week I'm bringing a friend.",yes
104,"I took the stairs all week, even on Friday!",yes
108,Pending permission,no`;

function parseCSV(text) {
  if (new TextEncoder().encode(text).length > maxBytes) throw Error('Choose a CSV of 1 MB or less.');
  text = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const out = [];
  let row = [], field = '', quoted = false, closed = false;
  const invalid = () => { throw Error('Check the quotes and three columns in record ' + (out.length + 1) + '.'); };
  for (let i = 0; i <= text.length; i++) {
    const c = text[i] ?? '\n';
    if (quoted) {
      if (c !== '"') field += c;
      else if (text[i + 1] === '"') { field += '"'; i++; }
      else { quoted = false; closed = true; }
    } else if (c === ',' || c === '\n') {
      if (c === '\n' && !field && !closed && !row.length) continue;
      row.push(field);
      field = '';
      closed = false;
      if (c === '\n') {
        if (row.length !== 3) invalid();
        out.push(row);
        if (out.length > 101) throw Error('Split the file into batches of up to 100 posts.');
        row = [];
      } else if (row.length > 2) invalid();
    } else if (closed) invalid();
    else if (c === '"') {
      if (field) invalid();
      quoted = true;
    } else field += c;
  }
  if (quoted) invalid();
  if (out.shift()?.join(',') !== 'post_id,body,permission') throw Error('Use the header post_id,body,permission in that order.');
  if (!out.length) throw Error('Add at least one post under the header.');
  return out;
}

// UUIDv8. Deliberately omit destination and body so a changed export cannot
// silently move or overwrite a previously reviewed post in another group.
async function sourceKey(key) {
  const data = new TextEncoder().encode('RVA:MightyNetworks:win:' + key);
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', data)).slice(0, 16);
  bytes[6] = (bytes[6] & 15) | 128;
  bytes[8] = (bytes[8] & 63) | 128;
  return Array.from(bytes, (b, i) => ([4,6,8,10].includes(i) ? '-' : '') + b.toString(16).padStart(2,'0')).join('');
}

const canonical = text => text.normalize('NFKC').replace(/\s+/g,' ').trim().toLowerCase();

export async function review(csv, {actor, group}, existing = []) {
  if (!actor || !group?.space_id || group.space_type === 'challenge' || group.membership_status !== 'active' ||
      (!['members','staff_and_members'].includes(group.posting_mode) && !['moderator','owner'].includes(group.membership_role))) {
    throw Error('You need posting access to the destination group.');
  }
  const input = parseCSV(csv);
  const sources = new Map(), conflicts = new Set();
  for (const [id, body, consent] of input) {
    const signature = JSON.stringify([body.trim(), consent]);
    if (sources.has(id) && sources.get(id) !== signature) conflicts.add(id);
    sources.set(id, signature);
  }
  const saved = new Map(existing.map(p => [p.id, p]));
  const seen = new Set(), copies = new Set(existing.map(p => canonical(p.body)));
  const rows = [];
  for (const [id, raw, consent] of input) {
    const number = rows.length + 1;
    const hold = reason => rows.push({ number, reason });
    if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,95}$/.test(id)) { hold('Invalid post ID'); continue; }
    if (conflicts.has(id)) { hold('Conflicting copies of this ID'); continue; }
    if (consent !== 'yes') { hold('Permission missing'); continue; }
    if (seen.has(id)) { hold('Duplicate ID'); continue; }
    seen.add(id);
    const text = raw.trim();
    const body = attribution + '\n\n' + text;
    if (!text || body.length > 12000) { hold('Empty or too long'); continue; }
    if (/[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(raw) ||
        /^\s*[=+@-]/mu.test(raw.normalize('NFKC')) || /[<>]|(?:https?:\/\/|www\.)|\S+@\S+\.\S+/i.test(text)) {
      hold('Review unsafe text, markup or links'); continue;
    }
    const key = await sourceKey(id);
    const previous = saved.get(key);
    if (previous) {
      hold(previous.body === body && previous.space_id === group.space_id && previous.author_user_id === actor ?
        'Already imported' : 'Existing ID has different content or destination');
      continue;
    }
    if (copies.has(canonical(body))) { hold('Duplicate text'); continue; }
    copies.add(canonical(body));
    rows.push({ number, source: id, entry: Object.freeze({
      id: key, space_id: group.space_id, author_user_id: actor, post_type: 'win',
      status: 'published', pinned: false, body,
    }) });
  }
  return rows;
}

export function selectedPosts(rows, numbers, permissionConfirmed) {
  const wanted = new Set(numbers);
  const posts = rows.filter(row => wanted.has(row.number) && row.entry).map(row => row.entry);
  if (permissionConfirmed !== true || !posts.length || posts.length !== wanted.size) {
    throw Error('Choose eligible posts and confirm permission.');
  }
  return posts;
}
