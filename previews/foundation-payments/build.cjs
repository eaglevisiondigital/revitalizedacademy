const { cpSync, mkdirSync, readdirSync, rmSync, writeFileSync } = require('node:fs');
const { resolve } = require('node:path');

const root = resolve(__dirname, '../..');
const output = resolve(root, 'dist');
const { NETLIFY, CONTEXT, SITE_ID, REVIEW_ID, DEPLOY_PRIME_URL, COMMIT_REF } = process.env;
const expectedPreview = 'https://deploy-preview-' + REVIEW_ID + '--revitalizedacademy.netlify.app';

if (NETLIFY && (
  CONTEXT !== 'deploy-preview' ||
  !/^[1-9][0-9]*$/.test(REVIEW_ID || '') ||
  DEPLOY_PRIME_URL !== expectedPreview ||
  SITE_ID !== 'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06'
)) {
  throw new Error('Only a ReVitalized Academy Deploy Preview can publish this synthetic build');
}

rmSync(output, { recursive: true, force: true });
const sqlRuntime = resolve(output, 'pglite');
mkdirSync(sqlRuntime, { recursive: true });
for (const file of ['index.html', 'preview.css', 'preview.mjs', 'delivery.mjs', 'documents.mjs', 'platform.sql', 'schema.sql']) {
  cpSync(resolve(__dirname, file), resolve(output, file));
}
cpSync(resolve(root, 'revitalized-shield.png'), resolve(output, 'revitalized-shield.png'));

const npmPackage = resolve(root, 'node_modules/@electric-sql/pglite');
const distribution = resolve(npmPackage, 'dist');
const runtimeFiles = ['index.js', 'pglite.js', 'pglite.wasm', 'pglite.data',
  ...readdirSync(distribution).filter(file => /^chunk-[\w]+\.js$/.test(file))];
for (const file of runtimeFiles) cpSync(resolve(distribution, file), resolve(sqlRuntime, file));
cpSync(resolve(npmPackage, 'LICENSE'), resolve(sqlRuntime, 'LICENSE.txt'));

writeFileSync(resolve(output, '_headers'), [
  '/*',
  '  X-Robots-Tag: noindex, nofollow, noarchive',
  "  Content-Security-Policy: default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'; object-src 'none'; frame-ancestors 'none'",
  '/*.mjs',
  '  Content-Type: application/javascript',
  ''
].join('\n'));
if (/^[0-9a-f]{40}$/.test(COMMIT_REF || '')) writeFileSync(resolve(output, 'preview-revision.txt'), COMMIT_REF + '\n');
