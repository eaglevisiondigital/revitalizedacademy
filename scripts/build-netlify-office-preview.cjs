#!/usr/bin/env node
'use strict';

const path = require('node:path');
const { buildPreview, PREVIEW_SUPABASE_URL } = require('./build-office-preview.cjs');

const previewBranch = 'codex/rva-advocate-office-20261202';
const previewOrigin = process.env.DEPLOY_PRIME_URL;
const previewBranches = [process.env.HEAD, process.env.BRANCH];

if (process.env.CONTEXT !== 'deploy-preview' || !previewBranches.includes(previewBranch) ||
    !/^https:\/\/deploy-preview-[1-9]\d*--revitalizedacademy\.netlify\.app$/.test(previewOrigin || '')) {
  throw new Error('This build requires the Advocate Office Netlify pull request preview');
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
