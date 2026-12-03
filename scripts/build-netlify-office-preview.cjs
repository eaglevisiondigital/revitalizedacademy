#!/usr/bin/env node
'use strict';

const path = require('node:path');
const { buildPreview, PREVIEW_SUPABASE_URL } = require('./build-office-preview.cjs');

const previewOrigin = process.env.DEPLOY_PRIME_URL;
const checkoutRefs = [process.env.HEAD, process.env.BRANCH];
const switcherRefs = ['codex/rva-portal-dashboard-switcher', 'pull/261/head'];
const isOfficePreview = checkoutRefs.includes('codex/rva-advocate-office-20261202') &&
  /^https:\/\/deploy-preview-[1-9]\d*--revitalizedacademy\.netlify\.app$/.test(previewOrigin || '');
const isSwitcherPreview = switcherRefs.some(ref => checkoutRefs.includes(ref)) &&
  previewOrigin === 'https://deploy-preview-261--revitalizedacademy.netlify.app';

if (process.env.CONTEXT !== 'deploy-preview' || (!isOfficePreview && !isSwitcherPreview)) {
  throw new Error('This build requires an approved ReVitalized Academy Netlify pull request preview');
}

const evidence = buildPreview({
  repositorySource: true,
  useBuildBindings: true,
  outputDir: path.resolve(__dirname, '../office-preview'),
  previewOrigin,
  previewSupabaseUrl: PREVIEW_SUPABASE_URL,
  previewPublicKey: process.env.RVA_R12_PREVIEW_PUBLISHABLE_KEY,
});

console.log(`Built ${evidence.files.length} files for ${evidence.preview_origin}`);
