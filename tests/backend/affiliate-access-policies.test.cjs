'use strict';

const assert = require('node:assert/strict');
const { after, before, test } = require('node:test');
const { Client } = require('pg');

if (!/^rva_gate_\d+_\d+$/.test(process.env.RVA_TEST_DATABASE || '')) {
  throw new Error('Disposable database required');
}

const db = new Client();
before(() => db.connect());
after(() => db.end());

test('affiliate policy storage and its lookup are private', async () => {
  const { rows: [table] } = await db.query(`
    select relrowsecurity from pg_class where oid = 'private.affiliate_access_policies'::regclass
  `);
  assert.equal(table.relrowsecurity, true);

  for (const role of ['anon', 'authenticated', 'service_role']) {
    const { rows: [privileges] } = await db.query(`
      select has_table_privilege($1, 'private.affiliate_access_policies', 'SELECT, INSERT, UPDATE, DELETE') as table_access,
        has_function_privilege($1, 'private.get_advocate_invitation_policy(uuid,text,integer)', 'EXECUTE') as lookup_access
    `, [role]);
    assert.deepEqual(privileges, { table_access: false, lookup_access: false }, role);
  }
});

test('onboarding selects only an effective, approved revision for the given NDA', async () => {
  await db.query('begin');
  try {
    const hash = 'a'.repeat(64);
    const { rows: [nda, otherNda] } = await db.query(`
      insert into public.agreement_templates(agreement_key, name, version, content_text, content_hash)
      values ('synthetic-advocate-nda', 'Advocate NDA', 'v1', 'Synthetic NDA', $1),
        ('synthetic-other-nda', 'Other NDA', 'v1', 'Synthetic NDA', $1)
      returning id
    `, [hash]);
    const { rows: [approver] } = await db.query(`
      insert into auth.users(id, email) values (gen_random_uuid(), 'affiliate-policy@example.invalid') returning id
    `);

    await db.query(`
      insert into private.affiliate_access_policies (
        policy_key, revision, status, nda_template_id, nda_template_version, nda_template_hash,
        training_mode, training_reference, approved_by, approved_at, approval_reference, starts_at, expires_at
      )
      select 'synthetic-policy', revision, status, $1, 'v1', $2, training_mode,
        'training-record', $3, approved_at, 'approval-record', starts_at, expires_at
      from (values
        (1, 'approved', 'not_required', now() - interval '2 days', now() - interval '2 days', null),
        (2, 'approved', 'not_required', now() - interval '1 day', now() - interval '1 day', null),
        (3, 'approved', 'not_required', now(), now() - interval '2 days', now() - interval '1 day'),
        (4, 'approved', 'not_required', now(), now() + interval '1 day', null),
        (5, 'approved', 'required', now(), now(), null),
        (6, 'draft', 'not_required', now(), now(), null),
        (7, 'approved', 'not_required', now() + interval '1 day', now(), null)
      ) as fixture(revision, status, training_mode, approved_at, starts_at, expires_at)
    `, [nda.id, hash, approver.id]);

    const lookup = async (id, key = null, revision = null) => {
      const { rows: [policy] } = await db.query(`
        select policy_key, revision, nda_template_version, nda_template_hash
        from private.get_advocate_invitation_policy($1, $2, $3)
        where policy_key is not null
      `, [id, key, revision]);
      return policy;
    };

    assert.deepEqual(await lookup(nda.id), {
      policy_key: 'synthetic-policy', revision: 2, nda_template_version: 'v1', nda_template_hash: hash,
    });
    assert.equal((await lookup(nda.id, 'synthetic-policy', 1)).revision, 1);
    for (const revision of [3, 4, 5, 6, 7]) {
      assert.equal(await lookup(nda.id, 'synthetic-policy', revision), undefined);
    }
    assert.equal(await lookup(otherNda.id), undefined);
  } finally {
    await db.query('rollback');
  }
});
