'use strict';
const {createHash} = require('node:crypto');
const {readFileSync} = require('node:fs');

// Never accept a URL, space or production key as a command line argument.
const ref = 'ferlxtisjxdvkjkgkqiy';
const base = 'https://' + ref + '.supabase.co/rest/v1/';
const checksum = '968fd2d255a327004f862a1d9cdd4cfe3f8364b5d61b6b6ff6ab86938abe5c1c';

async function checkTarget(key) {
  // The claim check catches mistakes locally. Supabase verifies the signature.
  let claims;
  try {
    claims = JSON.parse(Buffer.from(key.split('.')[1], 'base64url'));
  } catch {
    throw Error('Missing or invalid preview key');
  }
  if (claims?.ref !== ref || claims?.role !== 'service_role') throw Error('Wrong project or role');
  const headers = {apikey:key, Authorization:'Bearer ' + key};
  const response = await fetch(base, {headers, redirect:'error', signal:AbortSignal.timeout(20000)});
  if (!response.ok || response.headers.get('sb-project-ref') !== ref) throw Error('TEST target check failed');
  const schema = await response.json();
  if (!schema.paths?.['/rpc/import_mighty_wins']?.post) throw Error('TEST import unavailable');
  return headers;
}

async function main(args) {
  const [file, flag] = args;
  if (!file || args.length > 2 || (flag && flag !== '--apply-test')) {
    throw Error('Usage: node scripts/import-mighty-wins.cjs CAPTURE.md [--apply-test]');
  }
  const capture = readFileSync(file);
  if (createHash('sha256').update(capture).digest('hex') !== checksum) throw Error('Unexpected capture');
  const headers = await checkTarget(process.env.RVA_PR277_PREVIEW_SERVICE_ROLE_KEY);
  console.log('Verified capture and TEST project ' + ref);
  if (flag !== '--apply-test') return;
  const result = await fetch(base + 'rpc/import_mighty_wins', {
    method:'POST', redirect:'error', signal:AbortSignal.timeout(60000),
    headers:{...headers, 'Content-Type':'application/json'},
    body:JSON.stringify({p_capture:capture.toString('utf8')}),
  });
  // Never log raw RPC responses. Errors can include part of the input.
  if (!result.ok) throw Error('TEST import returned HTTP ' + result.status);
  const inserted = await result.json();
  if (!Number.isInteger(inserted) || inserted < 0 || inserted > 129) throw Error('Unexpected import result');
  console.log('Inserted ' + inserted + ' Wins');
}

if (require.main === module) main(process.argv.slice(2)).catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
module.exports = {checkTarget};
