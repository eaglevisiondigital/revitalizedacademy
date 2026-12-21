const {portalPreview}=require('./staging/config.cjs');
const {build}=require('./build-site.cjs');

if (portalPreview(process.env)?.name !== 'nmi-billing') {
 throw Error('NMI billing requires the approved Netlify Deploy Preview');
}

// Run the capture-only sender contract on the acceptance branch with no
// inherited service credentials. Its fixtures never initiate a payment.
if (process.env.REVIEW_ID === require('../config/nmi-billing-preview.json').acceptance.review) {
 const {execFileSync} = require('node:child_process');
 execFileSync(process.execPath, [require.resolve('../tests/billing-managed-receipts.cjs')], {
  env: {}, stdio: 'inherit',
 });
}

console.log(build());
