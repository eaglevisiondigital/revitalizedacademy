#!/usr/bin/env node
'use strict';

const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { buildPreview } = require('./build-office-preview.cjs');

const root = path.resolve(__dirname, '..');
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();

try {
  if (process.env.CONTEXT && process.env.CONTEXT !== 'deploy-preview') {
    throw Error('Contact assignment output is for an unpublished deploy preview');
  }
  const projectRef = process.env.RVA_CONTACT_ASSIGNMENT_PREVIEW_PROJECT_REF;
  if (!/^[a-z]{20}$/.test(projectRef || '')) throw Error('A dedicated preview project ref is required');
  if (git('status', '--porcelain', '--untracked-files=no')) throw Error('Commit tracked changes before building the hosted preview');
  const sourceCommit = git('rev-parse', 'HEAD');
  const evidence = buildPreview({
    repositorySource: true,
    contactAssignments: true,
    useBuildBindings: true,
    sourceCommit,
    outputDir: process.env.RVA_CONTACT_ASSIGNMENT_PREVIEW_OUTPUT_DIR,
    previewOrigin: process.env.RVA_CONTACT_ASSIGNMENT_PREVIEW_ORIGIN,
    previewPullRequestNumber: Number(process.env.RVA_CONTACT_ASSIGNMENT_PREVIEW_PR),
    previewSupabaseUrl: `https://${projectRef}.supabase.co`,
    previewPublicKey: process.env.RVA_CONTACT_ASSIGNMENT_PREVIEW_PUBLIC_KEY,
  });
  console.log(JSON.stringify({ status: 'built', source_commit: sourceCommit, preview_origin: evidence.preview_origin,
    file_count: evidence.files.length, hosted_acceptance: false }));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
