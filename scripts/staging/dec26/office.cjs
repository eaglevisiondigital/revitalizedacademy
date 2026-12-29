'use strict';

// Only the private December 26 preview build calls this helper. Keep the
// function and its two dependencies outside the static publish directory.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { validateConfig, PREVIEW_SUPABASE_URL } = require('../../build-office-preview.cjs');
const production = require('../../../config/production.json');

const root = path.resolve(__dirname, '../../..');
const origin = 'https://deploy-preview-459--revitalizedacademy.netlify.app';

function prepare(config, outputDir = path.join(root, 'office-preview/dec26')) {
  assert.equal(config.environment, 'staging');
  assert.equal(config.paymentMode, 'synthetic');
  assert.equal(config.appOrigin, origin);
  assert.equal(config.supabaseUrl, PREVIEW_SUPABASE_URL);
  assert.notEqual(config.affiliateReferralsEnabled, true);
  assert(/^sb_publishable_[A-Za-z0-9_-]{16,160}$/.test(config.supabaseKey), 'TEST publishable key required');
  validateConfig({ repositorySource: true, previewOrigin: origin,
    previewSupabaseUrl: config.supabaseUrl, previewPublicKey: config.supabaseKey, outputDir });

  // Use the existing candidate as a library. Only the three dashboard reads
  // declared in office-dashboard.mjs are registered as preview routes.
  const bindings = { origin, project: PREVIEW_SUPABASE_URL, publicKey: config.supabaseKey, useBuildBindings: true };
  const parent = path.dirname(outputDir);
  fs.mkdirSync(parent, { recursive: true });
  assert.equal(fs.realpathSync(parent), parent);
  fs.mkdirSync(outputDir);
  const lib = path.join(outputDir, 'lib');
  const functions = path.join(outputDir, 'functions');
  fs.mkdirSync(lib);
  fs.mkdirSync(functions);
  fs.copyFileSync(path.join(root, 'netlify/functions/affiliate-friday-office.mjs'), path.join(lib, 'affiliate-office-core.mjs'));
  fs.copyFileSync(path.join(root, 'scripts/office-preview-handler.mjs'), path.join(lib, 'office-preview-handler.mjs'));
  fs.writeFileSync(path.join(lib, 'binding.mjs'), 'export default ' + JSON.stringify(bindings) + ';\n', { flag: 'wx' });
  fs.copyFileSync(path.join(__dirname, 'office-dashboard.mjs'), path.join(functions, 'office-dashboard.mjs'));

  return function asset(file, data) {
    if (file === 'portal/portal.js') {
      // Owner setup is a separate direct RPC. Leave existing account checks
      // intact but never offer an agreement or an activation in this preview.
      const text = data.toString();
      const start = text.indexOf('ownerOfficeSetup:async(action,signature={})=>{');
      const end = text.indexOf('onAccessLost:()=>{', start);
      assert(start >= 0 && end > start && text.slice(start,end).includes('advocate_owner_office_setup'));
      const result = text.slice(0,start) + text.slice(end);
      assert(!result.includes('advocate_owner_office_setup'));
      return result;
    }
    if (!file.startsWith('portal/affiliate-office/') || !file.endsWith('.mjs')) return data;
    let text = data.toString().replaceAll(production.appOrigin, origin);
    if (file.endsWith('/affiliate-api-transport.mjs')) {
      assert(text.includes("export const PRODUCTION_ORIGIN = '" + origin + "';"));
      const request = 'async function request(method, route, body, options = {}) {';
      assert(text.includes(request));
      text = text.replace(request, request +
        "\n    if (method !== 'GET' || !['/session', '/contacts', '/tasks'].includes(route.split('?')[0])) fail('preview_read_only', 405);");
    }
    return text;
  };
}

module.exports = { prepare };
