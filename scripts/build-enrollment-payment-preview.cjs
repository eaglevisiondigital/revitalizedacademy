const {portalPreview}=require('./staging/config.cjs');
const {build}=require('./build-site.cjs');

if (!['enrollment-payments', 'commerce-catalog', 'backoffice-enrollment'].includes(portalPreview(process.env)?.name)) {
 throw Error('Enrollment payments require the approved Netlify Deploy Preview');
}

console.log(build());
