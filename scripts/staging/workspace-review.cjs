'use strict';

// Only the fixture's public subtree is served. No functions, credentials or network calls.
const path = require('node:path');
const fs = require('node:fs');
const { buildPreview, PREVIEW_SUPABASE_URL } = require('../build-office-preview.cjs');
const { NETLIFY, CONTEXT, SITE_ID, HEAD, BRANCH, REVIEW_ID, DEPLOY_PRIME_URL, COMMIT_REF } = process.env;

if (NETLIFY !== 'true' || CONTEXT !== 'deploy-preview' || SITE_ID !== 'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06' ||
    ![HEAD, BRANCH].some(ref => ['codex/rva-portal-controls-20261218', 'pull/398/head', 'refs/pull/398/head'].includes(ref)) ||
    REVIEW_ID !== '398' ||
    DEPLOY_PRIME_URL !== 'https://deploy-preview-' + REVIEW_ID + '--revitalizedacademy.netlify.app' ||
    !/^[a-f0-9]{40}$/.test(COMMIT_REF)) throw Error('Expected the isolated workspace review');

const outputDir = path.resolve('office-preview');
buildPreview({
  outputDir, repositorySource: true, workspaceFixture: true,
  previewOrigin: DEPLOY_PRIME_URL, previewSupabaseUrl: PREVIEW_SUPABASE_URL,
  previewPublicKey: 'sb_publishable_synthetic_preview_no_network',
});
// Netlify injects a review drawer. Its frame is blocked by the read-only CSP
// and would otherwise cover the mobile controls with an empty rectangle.
for (const page of ['portal/index.html', 'portal/health-hope-live.html']) {
  const file = path.join(outputDir, 'public', page);
  const style = '<style>[data-netlify-deploy-id][data-netlify-site-id]{display:none!important}</style>';
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('</head>', style + '</head>'));
}
fs.writeFileSync(path.join(outputDir, 'public/preview.json'), JSON.stringify({ commit: COMMIT_REF }));
