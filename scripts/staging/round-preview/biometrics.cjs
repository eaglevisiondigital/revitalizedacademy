'use strict';

const assert = require('node:assert/strict');

// The two migrated #338 TEST members have no paid activation. Their scoped RPC
// verifies the authenticated identity, active migrated membership and contact.
// Keep this adapter out of production, other previews and the Program tab.
function biometricsPage(source) {
  const gate = "if (paid.data !== true) {";
  const lookup = "client.from('my_member_dashboard')";
  for (const anchor of [gate, lookup]) {
    assert.equal(source.split(anchor).length, 2, 'Unexpected progress page structure');
  }
  return source.replace(gate, `let migrated = false;
      if (paid.data === false && !program && !initialPhotoView &&
          config.environment === 'staging' && config.paymentMode === 'synthetic' &&
          config.supabaseUrl === 'https://ferlxtisjxdvkjkgkqiy.supabase.co' &&
          location.origin === 'https://deploy-preview-427--revitalizedacademy.netlify.app' &&
          config.appOrigin === location.origin) {
        const access = await client.rpc('justyn_test_member_access');
        if (run !== attempt) return;
        if (access.error) throw access.error;
        migrated = access.data === true;
      }
      if (paid.data !== true && !migrated) {`)
    .replace(lookup, "client.from(migrated ? 'profiles' : 'my_member_dashboard')");
}

module.exports = {biometricsPage};
