const {portalPreview}=require('./staging/config.cjs');
const {build}=require('./build-site.cjs');

if (portalPreview(process.env)?.name !== 'enrollment-payments') {
 throw Error('Enrollment payments require the approved Netlify Deploy Preview');
}

console.log(build());
