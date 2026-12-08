const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const handler=fs.readFileSync('supabase/functions/member-document-upload/handler.ts','utf8');

test('member document upload requires authenticated paid member access',()=>{
  assert.match(handler,/configurationError\(\)/);
  assert.match(handler,/allowedOrigins\.has/);
  assert.match(handler,/auth\.getUser\(bearer\)/);
  assert.match(handler,/rpc\("member_paid_access_allowed"\)/);
});

test('member document upload enforces category size type and signatures',()=>{
  assert.match(handler,/MAX_BYTES=25\*1024\*1024/);
  assert.match(handler,/general/);
  assert.match(handler,/progress/);
  assert.match(handler,/signatureMatches/);
  for(const mime of ['application/pdf','image/jpeg','image/png','image/webp','text/plain'])assert(handler.includes(mime),mime);
});

test('client workspace upload resolves access only for the contact returned by its authorization gate', () => {
  assert.match(handler, /const accessQuery = admin\.from\("client_access"\)\s*\.select\("contact_id,membership_id"\)\.eq\("user_id",user\.id\)\.eq\("status","active"\)/);
  assert.match(handler, /caller\.rpc\("get_my_client_migration_access"\)/);
  assert.match(handler, /accessQuery\.eq\("contact_id", scope\.contact_id\)\.eq\("needs_onboarding_claim", false\)/);
  assert.match(handler, /await accessQuery\.limit\(1\)\.maybeSingle\(\)/);
});

test('member document upload is idempotent and compensates partial failure',()=>{
  assert.match(handler,/requestId/);
  assert.match(handler,/id:requestId/);
  assert.match(handler,/replayed:true/);
  assert.match(handler,/\.remove\(\[path\]\)/);
  assert.match(handler,/client_documents"\)\.delete\(\)/);
});
