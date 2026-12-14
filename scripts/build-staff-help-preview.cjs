'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { build } = require('./build-site.cjs');
const { config, portalPreview } = require('./staging/config.cjs');

const env = process.env;
if (portalPreview(env)?.name !== 'staff-help') {
  throw Error('Staff Help requires its isolated Netlify Deploy Preview');
}
const settings = config(env);
const receipt = build(env);

// Netlify exposes the publishable key to the build, with no Functions-scope binding.
const bindingPath = path.resolve(__dirname, '../netlify/staff-help-preview-functions/_shared/binding.mjs');
fs.mkdirSync(path.dirname(bindingPath), { recursive: true });
const binding = {
  siteId: env.SITE_ID,
  appOrigin: settings.appOrigin,
  immutableOrigin: settings.fallbackOrigins[0],
  supabaseUrl: settings.supabaseUrl,
  publicKey: settings.supabaseKey,
};
fs.writeFileSync(bindingPath, `export const binding = Object.freeze(${JSON.stringify(binding)});\n`);
console.log(receipt);
