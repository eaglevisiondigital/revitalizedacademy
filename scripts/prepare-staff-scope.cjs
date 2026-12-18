'use strict';

// Compose the invitation fix onto an existing review tree without replacing
// its portal shell or publishing the result. The output is an overlay only.
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const script = 'portal-staff-access.js';
const previous = 'bfb01c73c551d182fbe0313ef7664e4f65a7eef876bb04e89292db50f19ad6fa';

function prepare(source, output) {
  const root = fs.realpathSync(source);
  const destination = path.resolve(output);
  if (destination.startsWith(root + path.sep)) throw Error('Keep the overlay outside the input tree');
  function read(file) {
    const target = path.join(root, 'portal', file);
    if (fs.realpathSync(target) !== target || !fs.lstatSync(target).isFile()) throw Error('Expected a regular file');
    return fs.readFileSync(target);
  }
  if (digest(read(script)) !== previous) throw Error('Review changes to staff access before applying the overlay');
  const page = read('index.html').toString('utf8');
  const marker = 'src="portal-staff-access.js?v=183-advocate-onboarding-20261202"';
  if (page.split(marker).length !== 2) throw Error('Expected one reviewed staff access script');
  const bytes = fs.readFileSync(path.join(__dirname, '..', 'portal', script));
  const version = digest(bytes).slice(0, 16);
  const updated = page.replace(marker, 'src="portal-staff-access.js?v=' + version + '"');
  fs.mkdirSync(destination);
  fs.mkdirSync(path.join(destination, 'portal'));
  fs.writeFileSync(path.join(destination, 'portal', script), bytes, { flag: 'wx' });
  fs.writeFileSync(path.join(destination, 'portal', 'index.html'), updated, { flag: 'wx' });
}

if (require.main === module) prepare(...process.argv.slice(2));
module.exports = { prepare };
