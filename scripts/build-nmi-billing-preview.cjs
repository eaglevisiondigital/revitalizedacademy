const {portalPreview}=require('./staging/config.cjs');
const {build}=require('./build-site.cjs');

if (portalPreview(process.env)?.name !== 'nmi-billing') {
 throw Error('NMI billing requires the approved Netlify Deploy Preview');
}

console.log(build());
