const { after, before, test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { Client } = require('pg');

if (!/^rva_gate_\d+_\d+$/.test(process.env.RVA_TEST_DATABASE || '') || process.env.PGHOST !== '127.0.0.1') {
  throw new Error('Run through the disposable loopback database test runner');
}

const db = new Client();
const sql = (statement, params = []) => db.query(statement, params);

async function asUser(uid, statement, params = []) {
  await sql('savepoint client_file_actor');
  try {
    await sql('set local role authenticated');
    await sql("select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claim.role', 'authenticated', true)", [uid]);
    return await sql(statement, params);
  } finally {
    await sql('rollback to savepoint client_file_actor');
    await sql('release savepoint client_file_actor');
  }
}

async function user() {
  const id = randomUUID();
  await sql('insert into auth.users(id, email, email_confirmed_at) values($1, $2, now())', [id, `files-${id}@example.invalid`]);
  return id;
}

async function client(staff) {
  const uid = await user();
  const { rows: [{ contact_id: contact }] } = await sql('select contact_id from public.profiles where user_id = $1', [uid]);
  const { rows: [{ id: membership }] } = await sql(`insert into public.client_memberships
    (primary_contact_id, program_code, status, assigned_coach_id) values ($1, 'holistic-foundations', 'active', $2) returning id`, [contact, staff]);
  await sql(`insert into public.client_access (contact_id, user_id, membership_id, status)
    values ($1, $2, $3, 'active') on conflict (contact_id) do update
    set user_id = excluded.user_id, membership_id = excluded.membership_id, status = 'active', needs_onboarding_claim = false`,
  [contact, uid, membership]);
  await sql("insert into public.contact_tags (contact_id, tag) values ($1, 'client') on conflict do nothing", [contact]);
  return { uid, contact, membership };
}

const insertDocument = `insert into public.client_documents
  (id, contact_id, category, title, storage_path, original_filename, client_workspace, uploaded_by_user_id)
  values ($1, $2, 'general', 'Private Plan', $3, 'plan.pdf', $4, $5)`;

before(() => db.connect());
after(() => db.end());

test('private files and objects are visible to the tagged owner and active care team only', async () => {
  await sql('begin');
  try {
    const staff = await user();
    const unrelatedStaff = await user();
    await sql("insert into public.staff_access(user_id, role, contact_scope) values ($1,'owner','all'), ($2,'owner','all')", [staff, unrelatedStaff]);
    await sql(`insert into public.staff_permission_catalog(permission_key, label, category)
      values ('crm.view', 'View CRM', 'People'), ('crm.manage', 'Manage CRM', 'People') on conflict do nothing`);
    await sql(`insert into public.staff_role_permission_defaults(role,permission_key,allowed)
      values ('owner','crm.view',true), ('owner','crm.manage',true) on conflict do nothing`);
    const owner = await client(staff);
    const other = await client(unrelatedStaff);
    const file = randomUUID();
    const legacy = randomUUID();
    const path = `${owner.contact}/${file}/plan.pdf`;
    const legacyPath = `${owner.contact}/${legacy}/plan.pdf`;
    const documents = 'select id from public.client_documents where id = $1';
    const objects = "select name from storage.objects where bucket_id = 'client-documents' and name = $1";

    await sql(insertDocument, [file, owner.contact, path, true, owner.uid]);
    await sql(insertDocument, [legacy, owner.contact, legacyPath, false, staff]);
    await sql("insert into storage.objects (id, bucket_id, name) values (gen_random_uuid(), 'client-documents', $1)", [path]);
    assert.deepEqual((await asUser(owner.uid, 'select id from public.my_client_files')).rows, [{ id: file }]);
    const scope = "select public.get_my_client_migration_access()->>'contact_id' as contact_id";
    assert.equal((await asUser(owner.uid, scope)).rows[0].contact_id, owner.contact);
    assert.equal((await asUser(owner.uid, objects, [path])).rowCount, 1);
    assert.equal((await asUser(owner.uid, documents, [legacy])).rowCount, 0);
    assert.equal((await asUser(other.uid, 'select id from public.my_client_files')).rowCount, 0);
    for (const uid of [other.uid, unrelatedStaff]) {
      assert.equal((await asUser(uid, documents, [file])).rowCount, 0);
      assert.equal((await asUser(uid, objects, [path])).rowCount, 0);
    }
    assert.equal((await asUser(staff, 'select id from public.admin_client_documents where id = $1', [file])).rowCount, 1);
    assert.equal((await asUser(staff, objects, [path])).rowCount, 1);
    assert.equal((await asUser(unrelatedStaff, documents, [legacy])).rowCount, 1);

    const direct = randomUUID();
    const directPath = `${owner.contact}/${direct}/plan.pdf`;
    await assert.rejects(asUser(owner.uid, insertDocument, [direct, owner.contact, directPath, true, owner.uid]), { code: '42501' });
    await assert.rejects(asUser(unrelatedStaff, insertDocument, [direct, owner.contact, directPath, true, unrelatedStaff]), { code: '42501' });
    assert.equal((await asUser(staff, insertDocument, [direct, owner.contact, directPath, true, staff])).rowCount, 1);
    await assert.rejects(asUser(staff, 'update public.client_documents set client_workspace = false where id = $1', [file]), { code: '23514' });

    await sql('update public.client_memberships set assigned_coach_id = null where id = $1', [owner.membership]);
    assert.equal((await asUser(staff, documents, [file])).rowCount, 0);
    assert.equal((await asUser(staff, objects, [path])).rowCount, 0);
    await sql("delete from public.contact_tags where contact_id = $1 and tag = 'client'", [owner.contact]);
    assert.equal((await asUser(owner.uid, scope)).rows[0].contact_id, null);
    assert.equal((await asUser(owner.uid, objects, [path])).rowCount, 0);
  } finally {
    await sql('rollback');
  }
});
