'use strict';

// Only the signed-in member application uses this browser build. Preserve
// existing clients for staff, enrollment, activation, recovery and checkout.
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const asset = 'member/navigation/supabase-2.120.1.js';
const license = 'member/navigation/supabase-2.120.1.LICENSE.txt';
const integrity = 'sha384-FwcSWLQVADltHPNUvAcFYVAWQOxfo21+ooyn1d4/w2k41CctUzs4Fn9o3nO11RE7';
const tag = `src="/${asset}" integrity="${integrity}"`;
const previous = /src="https:\/\/cdn\.jsdelivr\.net\/npm\/@supabase\/supabase-js@2\.57\.4\/dist\/umd\/supabase(?:\.min)?\.js"/g;
const pages = new Set([
  'ai-coach', 'ambassador', 'ambassador/tasks', 'app', 'challenges', 'coaching',
  'community', 'courses', 'courses/lesson', 'events', 'family', 'files', 'habits',
  'help', 'intake', 'messages', 'nutrition', 'nutrition/summary', 'program-library',
  'progress', 'recipes', 'recipes/detail', 'refuel', 'roadmap', 'share-graphics', 'workouts',
].map(name => 'member/' + name + '/index.html'));

function bundle(write) {
  const root = path.join(__dirname, '../node_modules/@rva/member-sdk');
  const bytes = fs.readFileSync(path.join(root, 'dist/umd/supabase.js'));
  if ('sha384-' + createHash('sha384').update(bytes).digest('base64') !== integrity) {
    throw Error('Unexpected member browser SDK bytes');
  }
  const notice = fs.readFileSync(path.join(root, 'LICENSE'));
  if (createHash('sha256').update(notice).digest('hex') !== '334dd6820e2eaeab2064e7c59001b810566728a28a41a7c1dbf69bbee17d0936') {
    throw Error('Unexpected member SDK license');
  }
  write(asset, bytes);
  write(license, notice);
}

// Some member screens are supplied only by the locked snapshot. Change
// just the legacy SDK URL on those pages after the inventory has matched.
function updatePage(file, bytes) {
  if (!pages.has(file)) return bytes;
  const html = bytes.toString('utf8');
  const sdk = html.match(previous) || [];
  if (sdk.length + html.split(tag).length - 1 > 1) throw Error('Duplicate member SDK in ' + file);
  if (sdk.length) return Buffer.from(html.replace(previous, tag));
  if (/supabase-js@|\/supabase(?:\.min)?\.js"/.test(html) || (html.includes(asset) && !html.includes(tag))) {
    throw Error('Unexpected member SDK reference in ' + file);
  }
  return bytes;
}

module.exports = { asset, license, pages, tag, bundle, updatePage };
