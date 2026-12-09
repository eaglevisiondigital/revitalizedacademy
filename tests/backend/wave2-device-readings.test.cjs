const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { Client } = require('pg');

if (!/^rva_gate_\d+_\d+$/.test(process.env.RVA_TEST_DATABASE || '') ||
    process.env.RVA_TEST_DATABASE !== process.env.PGDATABASE || process.env.PGHOST !== '127.0.0.1') {
  throw new Error('Disposable loopback database required');
}

const db = new Client();
const q = (sql, args = []) => db.query(sql, args);
const scalar = async (sql, args) => Object.values((await q(sql, args)).rows[0])[0];

async function act(actor, sql, args) {
  await q('SAVEPOINT device_actor');
  try {
    await q(actor ? 'SET LOCAL ROLE authenticated' : 'SET LOCAL ROLE anon');
    await q("SELECT set_config('request.jwt.claim.sub', $1, true)", [actor || '']);
    const result = await scalar(sql, args);
    await q('RESET ROLE');
    await q("SELECT set_config('request.jwt.claim.sub', '', true)");
    await q('RELEASE SAVEPOINT device_actor');
    return result;
  } catch (error) {
    await q('ROLLBACK TO SAVEPOINT device_actor');
    await q('RELEASE SAVEPOINT device_actor');
    throw error;
  }
}

async function client(tagged) {
  const id = randomUUID();
  await q('INSERT INTO auth.users (id, email, email_confirmed_at) VALUES ($1, $2, now())', [id, `${id}@example.invalid`]);
  const contact = await scalar('SELECT contact_id FROM public.profiles WHERE user_id = $1', [id]);
  const membership = await scalar(`INSERT INTO public.client_memberships (primary_contact_id, program_code, status)
    VALUES ($1, 'holistic-foundations', 'active') RETURNING id`, [contact]);
  await q(`INSERT INTO public.client_access (contact_id, membership_id, user_id, status, needs_onboarding_claim)
    VALUES ($1, $2, $3, 'active', false) ON CONFLICT (contact_id) DO UPDATE
    SET membership_id = excluded.membership_id, user_id = excluded.user_id, status = 'active', needs_onboarding_claim = false`,
  [contact, membership, id]);
  if (tagged) await q("INSERT INTO public.contact_tags (contact_id, tag) VALUES ($1, 'client')", [contact]);
  return { id, contact, membership };
}

const read = actor => act(actor, 'SELECT public.get_my_wave2_device_profile()');
const write = (actor, source, readings) => act(actor, 'SELECT public.save_my_wave2_device_readings($1,$2)',
  [source, JSON.stringify(readings)]);

before(() => db.connect());
after(() => db.end());

test('daily logging and prepared device files share the client profile with distinct, idempotent provenance', async () => {
  await q('BEGIN');
  try {
    await q(`INSERT INTO public.program_catalog(program_code, name, program_type)
      VALUES ('holistic-foundations', 'Holistic Foundations', 'membership') ON CONFLICT DO NOTHING`);
    const member = await client(true);
    const other = await client(true);
    const untagged = await client(false);
    const today = await scalar('SELECT current_date::text');
    const reading = { metric_key: 'steps', day: today, value: 0 };

    await assert.rejects(read(null), { code: '42501' });
    await assert.rejects(read(untagged.id), { code: '42501' });
    await assert.rejects(write(untagged.id, 'manual', [reading]), { code: '42501' });
    await assert.rejects(write(member.id, 'apple_health', [reading]), { code: '22023' });
    await assert.rejects(write(member.id, 'manual', [{ ...reading, value: 3.5 }]), { code: '22023' });
    await assert.rejects(write(member.id, 'csv', [reading, reading]), { code: '22023' });
    await assert.rejects(write(member.id, 'csv', [reading, { ...reading, metric_key: 'weight' }]), { code: '22023' });
    assert.deepEqual((await read(member.id)).readings, []);

    assert.equal(await write(member.id, 'manual', [reading]), 1);
    assert.equal(await write(member.id, 'manual', [reading]), 1);
    assert.equal(await write(member.id, 'manual', [{ ...reading, value: 5600 }]), 1);
    assert.equal(await write(member.id, 'csv', [{ ...reading, value: 6090 }, { ...reading, metric_key: 'sleep_duration', value: 7.25 }]), 2);
    assert.deepEqual((await read(other.id)).readings, []);
    const readings = (await read(member.id)).readings;
    assert.equal(readings.length, 3);
    assert.deepEqual(readings.filter(row => row.metric_key === 'steps').map(({ value, source }) => ({ value, source }))
      .sort((a, b) => a.value - b.value), [{ value: 5600, source: 'manual' }, { value: 6090, source: 'csv' }]);
    assert.equal(readings.find(row => row.metric_key === 'sleep_duration').value, 7.25);
    assert.equal(await scalar('SELECT count(*)::int FROM public.progress_entries WHERE contact_id = $1 AND membership_id = $2',
      [member.contact, member.membership]), 3);

    await q(`INSERT INTO public.health_metric_catalog (metric_key, label, category, unit)
      VALUES ('steps', 'Steps', 'activity', 'steps') ON CONFLICT DO NOTHING`);
    await q(`INSERT INTO public.health_integration_providers (provider_key, name, provider_type, connection_mode, supported_metrics)
      VALUES ('apple_health', 'Apple Health', 'device_platform', 'mobile_bridge', '["steps"]') ON CONFLICT DO NOTHING`);
    const connection = await scalar(`INSERT INTO public.health_integration_connections
      (contact_id, membership_id, user_id, provider_key, status, last_successful_sync_at)
      VALUES ($1, $2, $3, 'apple_health', 'connected', now()) RETURNING id`, [member.contact, member.membership, member.id]);
    await q(`INSERT INTO public.health_observations
      (contact_id, membership_id, connection_id, provider_key, metric_key, value_numeric, observed_at)
      VALUES ($1, $2, $3, 'apple_health', 'steps', 6300, now())`, [member.contact, member.membership, connection]);
    const profile = await read(member.id);
    assert.deepEqual(profile.readings.filter(row => row.source === 'sync').map(({ value, provider, unit }) => [value, provider, unit]),
      [[6300, 'Apple Health', 'steps']]);
    assert.deepEqual(profile.connections.map(row => [row.provider_key, row.status]), [['apple_health', 'connected']]);
    assert.deepEqual(await read(other.id), { readings: [], connections: [] });

    await q("DELETE FROM public.contact_tags WHERE contact_id = $1 AND tag = 'client'", [member.contact]);
    await assert.rejects(read(member.id), { code: '42501' });
  } finally {
    await q('ROLLBACK');
  }
});
