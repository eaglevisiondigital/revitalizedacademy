'use strict';

// Server only. Commitments to the imported items and the source media are
// separate. An extract, pointer or normalized title cannot verify an original.
const {createHash} = require('node:crypto');
const {readFileSync} = require('node:fs');
const sha = data => createHash('sha256').update(data).digest('hex');
const digest = value => sha(JSON.stringify(value));
const check = ok => { if (!ok) throw Error('V4_MIGRATION_INCOMPLETE'); };
const hash = value => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);
const pin = '661e0895666258664f7b943f691e9387bd8e509ead898235d18afd4e25647ff6';

function mediaIndex(videos) {
  const sizes = new Map(), ids = new Set();
  const tuples = Array.from(videos, ({id, title, folder, modified_time, size, sha}) => {
    check([id, title, folder, modified_time].every(s => typeof s === 'string' && s.trim()));
    check(!ids.has(id) && hash(sha) && /^[1-9][0-9]*$/.test(size) && Number.isSafeInteger(+size));
    check(!sizes.has(sha) || sizes.get(sha) === size);
    ids.add(id);
    sizes.set(sha, size);
    return [id,title,folder,modified_time,size,sha];
  }).sort(([a],[b]) => a < b ? -1 : a > b ? 1 : 0);
  return {files:tuples.length, distinct:sizes.size, bytes:tuples.reduce((n,t) => n+Number(t[4]),0),
    digest:digest(tuples), bodies:digest([...sizes.keys()].sort())};
}

function snapshot() {
  const raw = readFileSync(require.resolve('../../config/roadmap-v4-migration-inventory.json'));
  check(sha(raw) === pin);
  return JSON.parse(raw);
}

// Private import data is checked independently of the older 167-source
// inventory. Both copies of a mirrored item retain their original identities.
function verifySnapshot({videos,sources,lessons,catalog}) {
  const {media,imports} = snapshot();
  check(digest(mediaIndex(videos)) === digest(media));
  const bodyHashes = new Set();
  for (const [rows,size,expected] of [[sources,imports.records,imports.sourceDigest],
      [lessons,imports.lessons,imports.lessonDigest],[catalog,imports.courses + imports.modules + imports.testResource,imports.catalogDigest]]) {
    check(Array.isArray(rows) && rows.length === size);
    const refs = Array.from(rows, row => row.ref);
    check(refs.every(hash) && new Set(refs).size === size && digest(refs) === expected);
  }
  const actual = Array.from(sources, row => {
    check(Buffer.isBuffer(row.bytes) && row.bytes.length > 0);
    const body = sha(row.bytes);
    bodyHashes.add(body);
    return [row.ref,body];
  });
  check(digest(actual) === imports.sourceBodyDigest && bodyHashes.size === imports.distinctExtracts);
  return bodyHashes;
}

// The custodian still has to authenticate the migration inventory, rulings
// and revision history. A Drive checksum is insufficient without the file.
// Use streamed hashing so full videos never enter memory or the writer.
async function verifyMigration(extended) {
  try {
    const {media} = snapshot();
    const data = extended.migration;
    const extracts = verifySnapshot(data);
    const originals = new Set(extended.entries.map(row => sha(row.bytes)));
    check([...extracts].every(h => originals.has(h)));
    const verified = new Set();
    for (const video of data.videos) {
      if (verified.has(video.sha)) continue;
      const hash = createHash('sha256');
      let size = 0;
      for await (const part of await data.readVideo(video.id)) {
        check(part instanceof Uint8Array);
        size += part.byteLength;
        check(size <= Number(video.size));
        hash.update(part);
      }
      check(size === Number(video.size) && hash.digest('hex') === video.sha);
      verified.add(video.sha);
    }
    check(digest([...verified].sort()) === media.bodies);
    return true;
  } catch { throw Error('V4_MIGRATION_INCOMPLETE'); }
}
module.exports = {mediaIndex,snapshot,verifySnapshot,verifyMigration};
