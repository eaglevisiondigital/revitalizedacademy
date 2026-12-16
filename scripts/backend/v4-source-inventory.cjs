'use strict';

// Build a public, non-executable inventory from private, already retrieved
// Basecamp metadata. This does not approve any source or recover missing bytes.
// The private ID + version + timestamp crosswalk stays outside the repository.
const {createHash} = require('node:crypto');
const sha = value => createHash('sha256').update(value).digest('hex');
const digest = tuple => sha(JSON.stringify(tuple));
const hash = value => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);
const id = value => Number.isSafeInteger(value) && value > 0;
const date = value => typeof value === 'string' && Number.isFinite(Date.parse(value));
function requireSource(ok) {
  if (!ok) throw Error('V4_INVALID_SOURCE_INVENTORY');
}

function inventory({records, comments, baseline}, feedback) {
  requireSource(date(baseline?.reported) && id(baseline.record) && Array.isArray(records) &&
    Array.isArray(feedback) && Array.isArray(comments));
  const seen = new Set();
  function identify(row) {
    requireSource(id(row.id) && !seen.has(row.id));
    seen.add(row.id);
  }
  const ordered = list => [...list].sort((a, b) => a.id - b.id);
  const items = ordered(records).map(row => {
    identify(row);
    const {id: source, folder, type, version, created, updated, basis, sha256} = row;
    requireSource(date(created) && date(updated) && id(folder) &&
      (type === 'Document' ? version == null && basis === 'html-utf8' :
        type === 'Upload' && id(version) && basis !== 'html-utf8'));
    const complete = basis === 'upload-bytes' || basis === 'html-utf8';
    requireSource(complete ? hash(sha256) : sha256 == null &&
      ['text-truncated', 'over-10MB', 'no-binary', 'example-or-consultation-metadata-only'].includes(basis));
    // A truncated response cannot be upgraded to a content digest. Distinct
    // upload records are retained even when they contain identical bytes.
    return {
      ref: digest([source, folder, type, version ?? null, created, updated, basis, sha256 ?? null]),
      basis: complete ? basis : 'metadata',
      later: Date.parse(created) > Date.parse(baseline.reported)
    };
  });
  const notes = ordered(comments).map(row => {
    identify(row);
    requireSource(date(row.created) && hash(row.htmlSha256) && records.some(r => r.id === row.upload));
    return digest([row.id, row.upload, row.created, row.htmlSha256]);
  });
  const direction = ordered(feedback).map(row => {
    identify(row);
    requireSource(date(row.at) && ['Chat::Lines::RichText', 'Document'].includes(row.kind) &&
      typeof row.content === 'string' && row.content.trim() && row.creator === 'Justyn Oliver');
    return {date: row.at.slice(0,10), ref: digest([row.id, row.at, row.kind, row.creator, sha(row.content)])};
  });
  return {
    comparison: {reported: baseline.reported, ref: digest([baseline.record, baseline.reported])},
    knowledge: items, comments: notes, founder: direction
  };
}

module.exports = {inventory};
