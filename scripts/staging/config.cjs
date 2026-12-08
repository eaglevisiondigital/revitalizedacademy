const {resolve}=require('../../js/environment.js');
const enrollmentPaymentPreview = require('../../config/enrollment-payment-preview.json');
const previewSites = new Map([
 ['071b252e-a922-4846-a784-8dca1edad377', 'revitalizedacademy-staging.netlify.app'],
 ['ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06', 'revitalizedacademy.netlify.app'],
]);
const stagingOrigin = 'https://beta.revitalizedacademy.com';
const habitPreviewBranch = 'codex/rva-habit-tracking-20261202';
const linkedSiteId = 'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06';
const isolatedPreviewProject = 'ferlxtisjxdvkjkgkqiy';
const portalPreviews = [
 { review: '274', branch: 'codex/rva-content-library-tab-20261202', name: 'content-library' },
 { review: '276', branch: 'rva-elle-part-b-preview', name: 'elle-part-b' },
 { review: '277', branch: 'codex/rva-client-migration-surface-20261204', name: 'client-migration' },
