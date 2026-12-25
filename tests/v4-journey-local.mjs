// Build once with node scripts/staging/v4-journey/build.mjs, then run
// node tests/v4-journey-local.mjs [proof-directory]. No credentials or deploy.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { journeyGet } from '../supabase/functions/journey-link/read.ts';
import { fixtureAdmin } from '../scripts/staging/v4-journey/store.mjs';
import { createSentStore } from './v4-journey-input.mjs';

const output = process.argv.slice(2);
assert.ok(output.length <= 1 && !output[0]?.startsWith('-'), 'Use one optional proof directory');
const dist = 'journey-preview-dist/';
const assets = new Map();
for (const [path, mime] of [
  ['/journey/', 'text/html; charset=utf-8'],
  ['/runtime-config.js', 'text/javascript'],
  ['/journey/journey107.js', 'text/javascript'],
  ['/journey/journey107.css', 'text/css'],
  ['/journey/panorama.svg', 'image/svg+xml'],
  ['/assets/images/revitalized-logo-dark-approved-v69.png', 'image/png'],
]) {
  const file = path.endsWith('/') ? path.slice(1) + 'index.html' : path.slice(1);
  assets.set(path, {mime, bytes:readFileSync(dist + file)});
}
// Reuse the isolated build's CSP and no-store policy on its static files.
const rules = readFileSync(dist + '_headers', 'utf8').trim().split('\n');
assert.equal(rules.shift(), '/*');
const headers = Object.fromEntries(rules.map(line => {
  const [, name, value] = line.match(/^  ([\w-]+): (.+)$/);
  return [name, value];
}));
assert.match(headers['Content-Security-Policy'], /connect-src 'self'/);
assert.match(headers['Cache-Control'], /no-store/);

const db = await createSentStore();
let origin;
const server = createServer(async (req, res) => {
  const missing = () => res.writeHead(404, {'Cache-Control':'no-store'}).end();
  try {
    if (req.method !== 'GET' || 'http://' + req.headers.host !== origin ||
        (req.headers.origin && req.headers.origin !== origin)) return missing();
    const url = new URL(req.url, origin);
    if (url.origin !== origin) return missing();
    if (url.pathname === '/.netlify/functions/journey-link') {
      const reply = await journeyGet(new Request(url, {headers:req.headers}), fixtureAdmin(db),
        {appOrigin:origin, onboardingUrl:origin + '/member/onboarding/'});
      const bytes = Buffer.from(await reply.arrayBuffer());
      res.writeHead(reply.status, Object.fromEntries(reply.headers)).end(bytes);
      return;
    }
    const asset = assets.get(url.pathname);
    if (!asset) return missing();
    res.writeHead(200, {...headers, 'Content-Type':asset.mime}).end(asset.bytes);
  } catch {
    res.writeHead(500, {'Cache-Control':'no-store'}).end();
  }
});

try {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  origin = 'http://127.0.0.1:' + server.address().port;
  const check = spawn('python3', ['-B', 'tests/v4_journey_hosted.py', '--local', origin, ...output],
    {stdio:'inherit', env:{...process.env, NO_PROXY:'127.0.0.1', no_proxy:'127.0.0.1'}});
  const [code] = await once(check, 'close');
  assert.equal(code, 0, 'Journey browser proof failed');
} finally {
  server.close();
  server.closeAllConnections();
  await db.close();
}
