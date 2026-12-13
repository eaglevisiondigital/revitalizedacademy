'use strict';
const assert = require('node:assert/strict')
const fs = require('node:fs')
const e = process.env
const branch = 'codex/acceptance-333-runner-20261213'
assert(e.CONTEXT === 'deploy-preview' && e.NETLIFY === 'true' && e.SITE_ID === 'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06')
assert(/^[1-9][0-9]{2,8}$/.test(e.REVIEW_ID) && Number(e.REVIEW_ID) > 333)
assert(e.DEPLOY_PRIME_URL === 'https://deploy-preview-'+e.REVIEW_ID+'--revitalizedacademy.netlify.app')
assert([e.HEAD, e.BRANCH].some(s => [branch, 'pull/'+e.REVIEW_ID+'/head','refs/pull/'+e.REVIEW_ID+'/head'].includes(s)))
assert(e.RVA333_ACCEPTANCE && e.RVA_R12_PREVIEW_PUBLISHABLE_KEY)
fs.mkdirSync('proof-runner-dist')
fs.writeFileSync('proof-runner-dist/index.html','<!doctype html><meta name="robots" content="noindex,nofollow"><title>TEST</title><p>Internal browser checks for PR 333</p>',{flag:'wx'})
