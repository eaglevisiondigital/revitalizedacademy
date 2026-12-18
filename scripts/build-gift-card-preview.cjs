const {portalPreview} = require('./staging/config.cjs');
const {build} = require('./build-site.cjs');

if (portalPreview(process.env)?.name !== 'gift-cards') {
  throw Error('Gift cards require the approved Netlify Deploy Preview');
}
console.log(build());
