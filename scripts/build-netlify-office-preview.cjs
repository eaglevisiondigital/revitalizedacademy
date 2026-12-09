#!/usr/bin/env node
'use strict';

const path = require('node:path');
const { buildPreview, PREVIEW_SUPABASE_URL, HHL_STAFF_PREVIEW_ORIGIN } = require('./build-office-preview.cjs');

const previewOrigin = process.env.DEPLOY_PRIME_URL;
const checkoutRefs = [process.env.HEAD, process.env.BRANCH];
const isRvaPreview = /^https:\/\/deploy-preview-[1-9]\d*--revitalizedacademy\.netlify\.app$/.test(previewOrigin || '');
const switcherRefs = ['codex/rva-portal-dashboard-switcher', 'pull/261/head'];
const isOfficePreview = checkoutRefs.includes('codex/rva-advocate-office-20261202') && isRvaPreview;
const isSwitcherPreview = switcherRefs.some(ref => checkoutRefs.includes(ref)) &&
  previewOrigin === 'https://deploy-preview-261--revitalizedacademy.netlify.app';
const workspaceRefs = ['codex/rva-advocate-shell-health-hope-20261203', 'pull/268/head'];
const workspaceFixture = workspaceRefs.some(ref => checkoutRefs.includes(ref)) &&
  previewOrigin === 'https://deploy-preview-268--revitalizedacademy.netlify.app';
const hhlStaffRefs = ['codex/rva-round-b-hhl-lists-20261203', 'pull/275/head'];
const hhlStaffPreview = hhlStaffRefs.some(ref => checkoutRefs.includes(ref)) &&
  previewOrigin === HHL_STAFF_PREVIEW_ORIGIN;

if (process.env.CONTEXT !== 'deploy-preview' || (!isOfficePreview && !isSwitcherPreview && !workspaceFixture && !hhlStaffPreview)) {
  throw new Error('This build requires an approved ReVitalized Academy Netlify pull request preview');
}

const evidence = buildPreview({
  repositorySource: true,
  useBuildBindings: !workspaceFixture && !hhlStaffPreview,
  workspaceFixture,
  hhlStaffPreview,
  outputDir: path.resolve(__dirname, '../office-preview'),
  previewOrigin,
  previewSupabaseUrl: PREVIEW_SUPABASE_URL,
  previewPublicKey: workspaceFixture ? 'sb_publishable_workspace_fixture_only' : process.env.RVA_R12_PREVIEW_PUBLISHABLE_KEY,
});

console.log(`Built ${evidence.files.length} files for ${evidence.preview_origin}`);
