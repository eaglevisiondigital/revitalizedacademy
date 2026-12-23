'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { gunzipSync } = require('node:zlib');
const { resolve } = require('../../../js/environment.js');
const index = require('../../../config/member-assistant.json');

const root = path.resolve(__dirname, '../../..');
const branch = 'codex/rva-member-assistant-20261223';
const projectRef = 'ferlxtisjxdvkjkgkqiy';
const suffix = '--revitalizedacademy.netlify.app';
const sdk = 'node_modules/@supabase/supabase-js';
const fonts = ['latin', 'latin-ext', 'cyrillic', 'cyrillic-ext', 'greek', 'greek-ext', 'devanagari', 'vietnamese'];
const files = [
  'member/ai-coach/index.html', 'member/ai-coach/ai-coach.css', 'member/ai-coach/member-assistant.js',
  'js/environment.js', 'member/navigation/member-dock.css', 'assets/images/revitalized-logo-dark-approved-v69.png',
  'assets/fonts/noto-sans/ofl.txt', ...fonts.map(font => 'assets/fonts/noto-sans/noto-sans-' + font + '-wght-normal.woff2'),
];

function previewConfig(env) {
  assert(env.NETLIFY === 'true' && env.CONTEXT === 'deploy-preview' && env.REVIEW_ID === '429');
  assert.equal(env.SITE_ID, 'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06');
  assert([env.HEAD, env.BRANCH].some(ref => [branch, 'pull/429/head', 'refs/pull/429/head'].includes(ref)));
  assert.match(env.COMMIT_REF, /^[0-9a-f]{40}$/);
  assert.match(env.DEPLOY_ID, /^[0-9a-f]{24}$/);
  assert.equal(env.DEPLOY_PRIME_URL, 'https://deploy-preview-429' + suffix);
  assert.equal(env.DEPLOY_URL, 'https://' + env.DEPLOY_ID + suffix);
  assert(/^sb_publishable_[\w-]+$/.test(env.RVA_R12_PREVIEW_PUBLISHABLE_KEY || ''));
  return resolve({
    environment: 'staging', paymentMode: 'synthetic', appOrigin: env.DEPLOY_PRIME_URL,
    fallbackOrigins: [env.DEPLOY_URL], supabaseUrl: 'https://' + projectRef + '.supabase.co',
    supabaseKey: env.RVA_R12_PREVIEW_PUBLISHABLE_KEY,
  });
}

async function build(env, output, base = root) {
  const config = previewConfig(env);
  assert(['dist', 'assistant-preview-dist'].some(name => path.resolve(output) === path.join(base, name)));
  const { createKnowledge } = await import('../../../netlify/lib/member-assistant.mjs');
  // A missing or changed private package must never result in a partial preview.
  const packed = env.RVA_429_MEMBER_EXCERPTS_CDCA67D7E37032CC;
  if (!packed) throw Error('Private member excerpts required');
  const extracts = JSON.parse(gunzipSync(Buffer.from(packed, 'base64'), { maxOutputLength: 65536 }));
  createKnowledge(index, extracts);
  const { allowedOrigins, supabaseKey, supabaseUrl } = config;
  const binding = { allowedOrigins, supabaseKey, supabaseUrl };
  const privateDir = path.join(base, 'netlify/member-assistant-preview-functions/_shared');
  fs.mkdirSync(privateDir, { recursive: true });
  assert.equal(fs.realpathSync(privateDir), privateDir);
  const keyFile = path.join(privateDir, 'binding.mjs');
  if (fs.existsSync(keyFile)) {
    assert(fs.lstatSync(keyFile).isFile());
    fs.renameSync(keyFile, path.join(fs.mkdtempSync(path.join(base, '.staging-private-338-binding-')), 'previous'));
  }
  fs.writeFileSync(keyFile,
    'export const binding = ' + JSON.stringify(binding) + ';\nexport const extracts = ' + JSON.stringify(extracts) + ';\n',
    { mode: 0o600, flag: 'wx' });

  // Start with an empty publish directory. No portal, Founder route, score
  // screens, archive, static answers or production functions are included.
  if (fs.existsSync(output)) {
    assert.equal(fs.realpathSync(output), output);
    // Netlify can restore the previous publish directory between builds.
    fs.renameSync(output, path.join(fs.mkdtempSync(path.join(base, '.staging-private-338-advisor-')), 'previous'));
  }
  fs.mkdirSync(output);
  function read(file) {
    const source = path.join(root, file);
    assert.equal(fs.realpathSync(source), source);
    return fs.readFileSync(source);
  }
  function write(file, bytes) {
    const dest = path.join(output, file);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, bytes, { flag: 'wx' });
  }
  for (const file of files) write(file, read(file));
  assert.equal(JSON.parse(read(sdk + '/package.json')).version, '2.57.4');
  write('vendor/supabase.min.js', read(sdk + '/dist/umd/supabase.js'));
  write('runtime-config.js', 'window.RVA_PUBLIC_CONFIG = ' + JSON.stringify(config) + ';\n');
  const receipt = { commit: env.COMMIT_REF, projectRef };
  write('assistant-build.json', JSON.stringify(receipt) + '\n');
  write('_redirects', '/ /member/ai-coach/ 302\n/member/ /member/ai-coach/ 302\n');
  write('_headers', '/*\n  X-Robots-Tag: noindex, nofollow, noarchive\n  Referrer-Policy: no-referrer\n' +
    '  Cache-Control: no-store\n  X-Content-Type-Options: nosniff\n' +
    "  Content-Security-Policy: default-src 'self'; connect-src 'self' " + supabaseUrl +
    "; form-action 'self'; object-src 'none'; base-uri 'none'; worker-src 'none'; frame-ancestors 'none'\n");
  return receipt;
}

module.exports = { previewConfig, build };
if (require.main === module) build(process.env, path.join(root, 'assistant-preview-dist')).then(console.log);
