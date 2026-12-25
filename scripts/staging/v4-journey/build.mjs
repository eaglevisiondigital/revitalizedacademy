// The standalone preview has no Supabase binding, contacts or member endpoints.
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import assert from 'node:assert/strict';

if (process.env.CONTEXT) {
  assert.ok(['deploy-preview','branch-deploy'].includes(process.env.CONTEXT));
  assert.equal(process.env.HEAD,'codex/v4-lead-path-20261224');
}
const commit = process.env.COMMIT_REF || 'local';
assert.match(commit,/^(local|[a-f0-9]{40})$/);
const dir = 'journey-preview-dist';
const runtime = `window.RVA_ENV = Object.freeze({edgeBaseUrl:location.origin+'/.netlify/functions',supabaseKey:'synthetic'});\n`;
const integrity = data => 'sha256-' + createHash('sha256').update(data).digest('base64');
const paths = ['journey/journey107.js','journey/journey107.css','journey/panorama.svg',
  'assets/images/revitalized-logo-dark-approved-v69.png'];
const assets = new Map(paths.map(p=>[p,readFileSync(p)]));
const script = assets.get(paths[0]);
const policy = `default-src 'none'; script-src '${integrity(runtime)}' '${integrity(script)}'; img-src 'self'; style-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; worker-src 'none'`;
const html = readFileSync('journey/index.html','utf8')
  .replace('<span>YOUR REVITALIZED JOURNEY</span>', '<span>FICTIONAL NON-CLIENT PREVIEW</span>')
  .replace('<head>', `<head>\n  <meta name="preview-commit" content="${commit}">\n  <meta http-equiv="Content-Security-Policy" content="${policy}">`)
  .replace('<script src="journey107.js?', `<script integrity="${integrity(runtime)}" src="/runtime-config.js"></script>\n  <script integrity="${integrity(script)}" src="journey107.js?`);
assert.equal((html.match(/<script integrity=/g)||[]).length,2);
assets.set('journey/index.html',html);
assets.set('runtime-config.js',runtime);
assets.set('_headers', `/*
  X-Robots-Tag: noindex, nofollow, noarchive
  Content-Security-Policy: ${policy}; frame-ancestors 'none'
  Referrer-Policy: no-referrer
  Cache-Control: private, no-store
  X-Content-Type-Options: nosniff
`);
mkdirSync(dir);
for(const [rel, bytes] of assets){
  const file=join(dir,rel);
  mkdirSync(dirname(file),{recursive:true});
  writeFileSync(file,bytes);
  console.log(createHash('sha256').update(bytes).digest('hex'), rel);
}
