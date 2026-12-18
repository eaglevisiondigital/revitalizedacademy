'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const release = require('../config/release-338-public-files.json');
const web = require('../config/release-343-web.json');
const root = path.resolve(__dirname, '..');
const digest = (bytes, algorithm = 'sha256') => createHash(algorithm).update(bytes).digest('hex');
const origin = id => 'https://' + id + '--revitalizedacademy.netlify.app';

async function download(base, file) {
  const response = await fetch(base + '/' + file, { signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw Error('Locked asset unavailable: ' + file + ' HTTP ' + response.status);
  return Buffer.from(await response.arrayBuffer());
}

// Netlify rewrites links and form tags, and redirects the old webinar URLs.
// Only the original bytes matching the release inventory can pass the packager.
function originalHtml(file, bytes) {
  const tags = file === 'privacy.html' || file === 'terms.html' ? web.legal : web.tags;
  return Buffer.from(bytes.toString().replace(/<(?:a|form) [^>]*>/g, tag => tags[tag] ?? tag));
}

async function restore({ source, baseline, paths }) {
  const cached = new Map();
  const reviewed = new Set(paths);
  const base = process.env.NETLIFY ? origin(web.deploy_id) : 'https://revitalizedacademy.com';
  const reuse = !process.env.NETLIFY &&
    digest(fs.readFileSync(require.resolve('./release-338-portal.cjs'))) === web.reconciler_sha256;
  fs.mkdirSync(source, { mode: 0o700 });
  async function copy([file, { size, hash }]) {
    if (reviewed.has(file) && !Object.hasOwn(release.preserve, file)) return;
    const local = path.resolve(root, file);
    const bytes = fs.existsSync(local) && fs.realpathSync(local) === local ? fs.readFileSync(local) : null;
    const matches = data => data.length === size && digest(data, 'sha1') === hash;
    let locked;
    if (bytes && matches(bytes)) {
      locked = bytes;
    } else if (file === 'index.html') {
      // The live homepage can change. Restore its original links from the pinned web snapshot.
      locked = await download(origin(web.deploy_id), file);
      if (!matches(locked)) locked = originalHtml(file, locked);
    } else if (reviewed.has(file)) {
      // Local builds can reuse #343 only for an exact input/output hash pair.
      // Edited modules must pass the original preserve and reconciliation checks.
      const pin = web.reconciled[file];
      if (reuse && bytes && pin && digest(bytes) === pin.source) {
        const result = await download(base, file);
        if (digest(result) === pin.output) {
          cached.set(file, result);
          return;
        }
      }
      locked = await download(origin(release.deploy_id), file);
    } else if (file === 'webinar.html' || file === 'webinar-priority.html') {
      locked = Buffer.from(web.redirect);
    } else {
      locked = await download(base, file);
      if (!matches(locked) && file.endsWith('.html')) locked = originalHtml(file, locked);
    }
    if (!matches(locked)) throw Error('Locked asset mismatch: ' + file);
    const target = path.join(source, file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, locked, { flag: 'wx' });
  }
  const files = [...baseline];
  for (let i = 0; i < files.length; i += 8) {
    const batch = await Promise.allSettled(files.slice(i, i + 8).map(copy));
    const failure = batch.find(result => result.status === 'rejected');
    if (failure) throw failure.reason;
  }
  return cached;
}

module.exports = { restore };
