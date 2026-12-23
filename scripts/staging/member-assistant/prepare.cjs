'use strict';

// Run locally. Put original UTF-8 HTML files in .staging-private/member-assistant/.
// The only output is a private file containing the compressed, ordered excerpts.
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { gzipSync } = require('node:zlib');
const { JSDOM } = require('jsdom');

const privateDir = path.resolve(__dirname, '../../../.staging-private');
const sha256 = value => createHash('sha256').update(value).digest('hex');

function normalizeHtml(bytes) {
  // No script execution or network access. Preserve inline words and separate blocks.
  const fragment = JSDOM.fragment(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  for (const node of fragment.querySelectorAll('script,style,template,noscript,[hidden]')) node.remove();
  for (const node of fragment.querySelectorAll('p,div,h1,h2,h3,h4,h5,h6,li,br')) node.after(' ');
  return fragment.textContent.replace(/\s+/g, ' ').trim();
}

function prepare(sources, inputDir) {
  const texts = sources.flatMap(({ id, sha256: expected, passages }) => {
    if (!/^KB-\d{3}$/.test(id)) throw new Error('Invalid source ID');
    const bytes = fs.readFileSync(path.join(inputDir, id + '.html'));
    if (sha256(bytes) !== expected) throw new Error('Source mismatch for ' + id);
    const body = normalizeHtml(bytes);
    return passages.map(({ start, end, textSha256 }) => {
      // Offsets use JS UTF-16 code units, with an exclusive end.
      if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end <= start || end > body.length) {
        throw new Error('Invalid passage range for ' + id);
      }
      const text = body.slice(start, end);
      if (sha256(text) !== textSha256) throw new Error('Excerpt mismatch for ' + id);
      return text;
    });
  });
  if (!texts.length) throw new Error('Empty member assistant index');
  return gzipSync(JSON.stringify(texts), { level: 9 }).toString('base64');
}

function writePrivateFile(output, encoded) {
  // Keep even explicitly named outputs out of tracked or served directories.
  if (fs.realpathSync(path.dirname(output)) !== privateDir) throw new Error('Private output directory required');
  fs.writeFileSync(output, encoded, { mode: 0o600, flag: 'wx' });
}

if (require.main === module) {
  try {
    if (process.argv.length > 3) throw new Error('Expected at most one destination');
    const output = process.argv[2] || path.join(privateDir, 'member-assistant.b64');
    const index = require('../../../config/member-assistant.json');
    writePrivateFile(output, prepare(index, path.join(privateDir, 'member-assistant')));
  } catch {
    console.error('Could not prepare member excerpts. Check the original HTML, index hashes and unused output filename in .staging-private/.');
    process.exitCode = 1;
  }
}

module.exports = { normalizeHtml, prepare, writePrivateFile };
