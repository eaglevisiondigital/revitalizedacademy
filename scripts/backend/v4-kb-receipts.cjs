'use strict';

// Offline receipt only. An exporter's digest checks transport, not adoption,
// consent, or the source of a score. No member, network or database access.
const {createHash} = require('node:crypto');
const {openSync, fstatSync, closeSync, readFileSync, realpathSync, constants} = require('node:fs');
const {resolve, join, sep, isAbsolute} = require('node:path');
const root = resolve(__dirname, '../..');
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const bind = tuple => sha(JSON.stringify(tuple));
const hash = v => typeof v === 'string' && /^[a-f0-9]{64}$/.test(v);
const positive = v => Number.isSafeInteger(v) && v > 0;
function check(ok) {
  if (!ok) throw Error('V4_KB_RECEIPT_MISMATCH');
}

function pinned(name, expected) {
  const bytes = readFileSync(join(root, 'config', name));
  check(sha(bytes) === expected);
  return JSON.parse(bytes);
}
const {knowledge} = pinned('roadmap-v4-inventory.json',
  '2f3f596faae9f4205bf26f13afbff0448440c9493d9c6de02e684bc1ab33770b');
const pins = pinned('roadmap-v4-kb-receipts.json',
  '2f0a66399f237aa6ffa00a128c27d912ea9d8834dc030b1213b232fe1547d066');
const gaps = knowledge.filter(row => row.basis === 'metadata');
check(gaps.length === pins.length && pins.every(({ref, metadataRef, byteRef}, i) =>
  ref === gaps[i].ref && hash(metadataRef) && (byteRef === null || hash(byteRef))));
const receipts = new Map(pins.map(pin => [pin.ref, pin]));

function summary() {
  const recovered = pins.filter(pin => pin.byteRef !== null).length;
  const remaining = pins.length - recovered;
  return {records: knowledge.length, recovered, remaining, contentHashes: knowledge.length - remaining};
}

// Check the source tuple before opening an upload. The original ref binds the
// version but omitted name and size. The new commitment pins those as well.
function verifyUpload(record, pin, readBytes) {
  const {id, folder, type, version, created, updated, basis, filename, byte_size, sha256} = record ?? {};
  check(type === 'Upload' && [id, folder, version, byte_size].every(positive) &&
    [created, updated, basis, filename].every(v => typeof v === 'string' && v.length) && hash(sha256));
  const source = [id, folder, type, version, created, updated];
  const ref = bind([...source, basis, null]);
  check(ref === pin?.ref && pin.metadataRef === bind([ref, id, filename, byte_size]));
  const bytes = readBytes();
  check(Buffer.isBuffer(bytes) && bytes.length === byte_size && sha(bytes) === sha256);
  const byteRef = bind([...source, 'upload-bytes', sha256]);
  check(pin.byteRef === null || pin.byteRef === byteRef);
  return {ref, byteRef};
}

function inspect(records, readBytes) {
  check(Array.isArray(records) && records.length > 0 && records.length <= pins.length);
  const seen = new Set(), candidates = [];
  for (const [i, record] of records.entries()) {
    const n = record?.n;
    check(positive(n) && !seen.has(n));
    seen.add(n);
    const pin = receipts.get(knowledge[n - 1]?.ref);
    check(pin);
    const receipt = verifyUpload(record, pin, () => readBytes(record, i));
    if (pin.byteRef === null) candidates.push(receipt);
  }
  return {checked: seen.size, confirmed: seen.size - candidates.length, candidates};
}

function verifyRecoveredBytes(entries) {
  check(Array.isArray(entries) && entries.length === summary().recovered);
  const result = inspect(entries.map(entry => entry?.record), (_, i) => entries[i].bytes);
  check(result.confirmed === entries.length);
  return summary();
}

// Neither a filename nor an arbitrary path from the manifest is opened.
function readLocal(path, expectedSize) {
  const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const stat = fstatSync(fd);
    check(stat.isFile() && (expectedSize === undefined ? stat.size <= 65536 : stat.size === expectedSize));
    return readFileSync(fd);
  } finally {
    closeSync(fd);
  }
}

function inspectExport(dir) {
  try {
    check(typeof dir === 'string' && isAbsolute(dir));
    const base = realpathSync(dir);
    check(base !== root && !base.startsWith(root + sep));
    const raw = readLocal(join(base, 'manifest.json'));
    const records = JSON.parse(new TextDecoder('utf-8', {fatal: true}).decode(raw));
    return inspect(records, row => readLocal(join(base, row.n + '.raw'), row.byte_size));
  } catch {
    throw Error('V4_KB_RECEIPT_MISMATCH');
  }
}

module.exports = {summary, verifyUpload, verifyRecoveredBytes, inspectExport};
if (require.main === module) {
  try {
    const args = process.argv.slice(2);
    check(args.length <= 1);
    const result = {pinned: summary()};
    if (args.length) result.intake = inspectExport(args[0]);
    console.log(JSON.stringify(result, null, 2));
  } catch {
    console.error('V4 KB receipt verification failed.');
    process.exitCode = 1;
  }
}
