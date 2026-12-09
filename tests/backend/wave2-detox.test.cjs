'use strict';

const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { after, before, test } = require('node:test');
const { Client } = require('pg');

if (!/^rva_gate_\d+_\d+$/.test(process.env.RVA_TEST_DATABASE || '') ||
    process.env.PGDATABASE !== process.env.RVA_TEST_DATABASE || process.env.PGHOST !== '127.0.0.1') {
  throw new Error('Run against a disposable loopback database');
}

const db = new Client();
const query = (sql, params = []) => db.query(sql, params);
const first = async (sql, params) => Object.values((await query(sql, params)).rows[0])[0];

async function member(label, tagged = true) {
  const uid = randomUUID();
  await query('INSERT INTO auth.users (id,email,email_confirmed_at) VALUES($1,$2,now())', [uid, `${label}-${uid}@example.invalid`]);
  const contact = await first('SELECT contact_id FROM public.profiles WHERE user_id=$1', [uid]);
  const membership = await first(`INSERT INTO public.client_memberships (primary_contact_id,program_code,status)
    VALUES ($1,'holistic-foundations','active') RETURNING id`, [contact]);
  if (tagged) await query(`INSERT INTO public.contact_tags (contact_id,tag) VALUES($1,'client')`, [contact]);
  await query(`INSERT INTO public.client_access (contact_id,membership_id,user_id,status,needs_onboarding_claim)
    VALUES ($1,$2,$3,'active',false) ON CONFLICT (contact_id) DO UPDATE SET membership_id=excluded.membership_id,
    user_id=excluded.user_id, status=excluded.status, needs_onboarding_claim=excluded.needs_onboarding_claim`,
  [contact, membership, uid]);
  return { uid, contact };
}

async function rpc(uid, sql, params) {
  const role = uid ? 'authenticated' : 'anon';
  await query('SAVEPOINT detox_actor');
  try {
    await query('SET LOCAL ROLE ' + role);
    await query("SELECT set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claim.role',$2,true)", [uid || '', role]);
    const { rows } = await query(sql, params);
    await query('RESET ROLE');
    await query("SELECT set_config('request.jwt.claim.sub','',true),set_config('request.jwt.claim.role','',true)");
    await query('RELEASE SAVEPOINT detox_actor');
    return rows;
  } catch (error) {
    await query('ROLLBACK TO SAVEPOINT detox_actor');
    await query('RELEASE SAVEPOINT detox_actor');
    throw error;
  }
}

const save = (uid, id, at, kind, details, notes = null) =>
  rpc(uid, 'SELECT public.save_my_wave2_symptom_entry($1,$2,$3,$4,$5) AS id', [id, kind, at, JSON.stringify(details), notes]);
const history = (uid, kind = null, beforeAt = null, beforeId = null) =>
  rpc(uid, 'SELECT * FROM public.get_my_wave2_symptom_history($1,$2,$3)', [kind, beforeAt, beforeId]);

before(() => db.connect());
after(() => db.end());

test('real scoped database RPCs validate and persist all six types, with idempotent retries', async () => {
  await query('BEGIN');
  try {
    const firstMember = await member('symptom-owner');
    const otherMember = await member('symptom-other');
    const untagged = await member('symptom-untagged', false);
    const at = new Date();
    const cases = [
      ['bowel_movement', { stool_type: 0 }],
      ['urination', { appearance: 'dark_yellow' }],
      ['inflammation_sign', { name: 'Synthetic swelling', severity: 2 }],
      ['symptom', { name: 'Synthetic fatigue', severity: 3 }],
      ['hydration', { amount: 12.5, unit: 'fl_oz' }],
      ['supplement', { name: 'Synthetic supplement', amount: 2, unit: 'capsule' }],
    ];
    for (const [kind, details] of cases) {
      const id = randomUUID();
      assert.deepEqual(await save(firstMember.uid, id, at, kind, details, ' Test note '), [{ id }]);
      assert.deepEqual(await save(firstMember.uid, id, at, kind, details, 'Test note'), [{ id }]);
      await assert.rejects(save(firstMember.uid, id, at, kind, details, 'Different note'), { code: '23505' });
      const rows = await history(firstMember.uid, kind);
      assert.deepEqual(rows, [{ entry_id: id, occurred_at: at, kind, details, notes: 'Test note' }]);
    }
    assert.equal((await history(firstMember.uid)).length, 6);
    assert.deepEqual(await history(otherMember.uid), []);
    await assert.rejects(history(untagged.uid), { code: '42501' });
    await assert.rejects(history(null), { code: '42501' });
    await assert.rejects(rpc(firstMember.uid, 'SELECT * FROM private.wave2_symptom_entries'), { code: '42501' });
    await assert.rejects(save(untagged.uid, randomUUID(), at, ...cases[0]), { code: '42501' });

    const invalid = [
      ['bowel_movement', { stool_type: '1' }],
      ['urination', { appearance: 'unknown', extra: 'value' }],
      ['inflammation_sign', { name: ' ', severity: 2 }],
      ['symptom', { name: 'Fatigue', severity: null }],
      ['hydration', { amount: 0, unit: 'ml' }],
      ['hydration', { amount: 0.123, unit: 'ml' }],
      ['supplement', { name: 'Synthetic supplement', amount: 2 }],
    ];
    for (const [kind, details] of invalid) {
      await assert.rejects(save(firstMember.uid, randomUUID(), at, kind, details), { code: '22023' });
    }
    await assert.rejects(save(firstMember.uid, randomUUID(), new Date(Date.now() + 3600000), ...cases[0]), { code: '22023' });
    await assert.rejects(save(firstMember.uid, randomUUID(), at, ...cases[0], 'x'.repeat(501)), { code: '22023' });
    assert.equal((await history(firstMember.uid)).length, 6);

    await query(`UPDATE public.client_access SET status='inactive' WHERE contact_id=$1`, [firstMember.contact]);
    await assert.rejects(history(firstMember.uid), { code: '42501' });
    await assert.rejects(save(firstMember.uid, randomUUID(), at, ...cases[0]), { code: '42501' });
  } finally {
    await query('ROLLBACK');
  }
});

test('history pagination retains every same-timestamp record and excludes another client', async () => {
  await query('BEGIN');
  try {
    const owner = await member('symptom-history');
    const other = await member('symptom-history-other');
    const at = new Date();
    const expected = [];
    for (let index = 0; index < 33; index += 1) {
      const id = randomUUID();
      expected.push(id);
      assert.deepEqual(await save(owner.uid, id, at, 'hydration', { amount: 50 + index, unit: 'ml' }), [{ id }]);
    }
    await save(other.uid, randomUUID(), at, 'hydration', { amount: 900, unit: 'ml' });
    const firstPage = await history(owner.uid, 'hydration');
    assert.equal(firstPage.length, 31);
    const { occurred_at, entry_id } = firstPage[29];
    const secondPage = await history(owner.uid, 'hydration', occurred_at, entry_id);
    assert.equal(secondPage.length, 3);
    assert.deepEqual([...firstPage.slice(0, 30), ...secondPage].map(row => row.entry_id), expected.sort().reverse());
    await assert.rejects(history(owner.uid, 'hydration', at), { code: '22023' });
    await assert.rejects(history(owner.uid, 'other'), { code: '22023' });
  } finally {
    await query('ROLLBACK');
  }
});
