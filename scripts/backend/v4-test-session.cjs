'use strict';

// Direct verification against the isolated TEST Auth service only.
// The decoded claims route the token and exclude unrelated issuers. They
// never grant access. A fresh authenticated response and a separate named
// grant in the private store are both required.
const project = 'ferlxtisjxdvkjkgkqiy';
const issuer = 'https://' + project + '.supabase.co/auth/v1';
function claims(token) {
  if (typeof token !== 'string' || token.length > 8192 || !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(token)) return null;
  return JSON.parse(Buffer.from(token.split('.')[1],'base64url'));
}
function isTestPublishableKey(key) {
  if (typeof key !== 'string' || !key) return false;
  if (/^sb_publishable_[a-zA-Z0-9_-]+$/.test(key)) return true;
  try {
    const anon = claims(key);
    return anon?.ref === project && anon.role === 'anon';
  } catch { return false; }
}

async function verifyTestSession(token, key = process.env.RVA_R12_PREVIEW_PUBLISHABLE_KEY) {
  try {
    if (!isTestPublishableKey(key)) return null;
    const payload = claims(token);
    if (payload?.iss !== issuer || payload.aud !== 'authenticated' || payload.role !== 'authenticated' ||
        !Number.isSafeInteger(payload.exp) || payload.exp <= Date.now()/1000 || !payload.sub ||
        payload.is_anonymous === true) return null;
    const response = await fetch(issuer + '/user',{method:'GET',cache:'no-store',redirect:'error',
      signal:AbortSignal.timeout(8000), headers:{apikey:key,Authorization:'Bearer ' + token}});
    if (!response.ok) return null;
    const user = await response.json();
    if (user?.id !== payload.sub || user.role !== 'authenticated' || user.aud !== 'authenticated' ||
        user.is_anonymous !== false) return null;
    return user.id;
  } catch { return null; }
}

module.exports = {isTestPublishableKey, verifyTestSession};
