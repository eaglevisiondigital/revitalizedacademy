// Restore the audited schema into a disposable PostgreSQL database on loopback.
const { execFileSync, spawnSync } = require('node:child_process');
const { readdirSync, readFileSync } = require('node:fs');
const path = require('node:path');
const { Client } = require('pg');

const root = path.resolve(__dirname, '..');
const source = '018c7441e318b6bde72d8001b796c7d587de7b61';
const connection = {
  host: '127.0.0.1',
  port: Number(process.env.RVA_LOCAL_PGPORT || 55473),
  user: 'postgres',
  ssl: false,
};
const database = `rva_gate_${process.pid}_${Date.now()}`;
const fixtureFiles = ['tests/backend/platform.sql', 'supabase/baselines/2026-09-26/schema.sql'];
const migrationsDir = path.join(root, 'supabase/migrations');
const defaultTests = [
  'tests/backend/payments-v1.test.cjs',
  'tests/backend/enrollment-creation-guard.test.cjs',
  'tests/backend/enrollment-finance.test.cjs',
  'tests/backend/enrollment-order.test.cjs',
  'tests/backend/enrollment-adjustments-ui.test.cjs',
  'tests/backend/intensive-signing.test.cjs',
  'tests/backend/coaching-membership.test.cjs',
  'tests/backend/nmi-sandbox.test.mjs',
];
// These two unrelated migrations require a separately released Affiliate Office schema.
const affiliateMigrations = new Set([
  '20261202155250_advocate_owner_onboarding.sql',
  '20261202230427_advocate_owner_office_setup.sql',
]);

function fixture(file) {
  if (process.env.RVA_PAYMENT_TEST_FIXTURES) {
    return readFileSync(path.join(process.env.RVA_PAYMENT_TEST_FIXTURES, path.basename(file)), 'utf8');
  }
  try {
    return execFileSync('git', ['show', `${source}:${file}`], { cwd: root, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 });
  } catch {
    throw new Error(`Missing audited schema fixture ${file}. Fetch Git commit ${source} or set RVA_PAYMENT_TEST_FIXTURES to a directory containing platform.sql and schema.sql from that commit.`);
  }
}

async function restore(db, admin, [platform, baseline], migrations) {
  // The platform fixture installs the managed roles if the local server is empty.
  await admin.query('select pg_advisory_lock(12030817)');
  try { await db.query(platform); }
  finally { await admin.query('select pg_advisory_unlock(12030817)'); }
  await db.query(baseline);
  // The later lifecycle migration reads this managed Auth column.
  await db.query('alter table auth.users add column if not exists email_confirmed_at timestamptz');
  for (const name of migrations) {
    try {
      // This is a historical business seed excluded from the schema-only snapshot.
      if (name === '20261007224150_production_client_lifecycle_v1.sql') {
        await db.query(`insert into public.program_catalog(program_code,name,program_type,default_commitment_months)
          values('holistic-foundations','Holistic Foundations','membership',6) on conflict do nothing`);
      }
      if (name === '20261231160042_intensive_annual_catalog.sql') {
        for (const file of ['intensive-local-prerequisites.sql', 'intensive-catalog-seed.sql']) {
          await db.query(readFileSync(path.join(root, 'tests/backend', file), 'utf8'));
        }
      }
      const sql = readFileSync(path.join(migrationsDir, name), 'utf8');
      if (name.endsWith('_paid_enrollment_creation_guard.sql')) {
        // Construct the historical signers before installing the guard.
        // Exercise the upgrade without preserving any fixture or skipping a trigger.
        await db.query('BEGIN');
        try {
          await db.query(readFileSync(path.join(root, 'tests/backend/intensive-provision.sql'), 'utf8'));
          for (const file of ['legacy','fixtures','signing']) {
            await db.query(readFileSync(path.join(root, 'supabase/tests/intensive', file + '.sql'), 'utf8'));
          }
          await db.query(`CREATE TEMP TABLE historical AS SELECT n,
            pg_temp.signed_enrollment('catalog:total-wellness-12:one_time','US',true) f
            FROM generate_series(1,3) n`);
          await db.query('SET CONSTRAINTS ALL IMMEDIATE');
          await db.query(sql);
          const {rows} = await db.query(`SELECT n, CASE n WHEN 1 THEN pg_temp.prove_signing(f)
            ELSE pg_temp.prove_terminal(f) END AS result FROM historical WHERE n<=2 ORDER BY n`);
          if (rows[0].result.copies !== 2 || !rows[1].result.duplicate_rejected) throw Error('Historical upgrade failed');
          console.log('Signed two-copy legacy enrollment passed both collection routes across the creation guard upgrade');
          // Test the later staff credit path against a third legacy enrollment.
          // Use the same rollback boundary for both migrations and all three signers.
          await db.query(readFileSync(path.join(migrationsDir, '20261231181001_staff_signature_evidence.sql'), 'utf8'));
          const finance = readFileSync(path.join(migrationsDir, '20261231181501_enrollment_finance_actions.sql'), 'utf8');
          const body = finance.replace(/^begin;\s*$/im, '').replace(/^commit;\s*$/im, '');
          if (/^\s*(?:begin|commit|rollback)\s*;/im.test(body)) throw Error('Unexpected finance transaction boundary');
          await db.query(body);
          await db.query(readFileSync(path.join(root, 'supabase/tests/intensive/finance.sql'), 'utf8'));
          const credit = await db.query('SELECT pg_temp.prove_finance_credit(f) result FROM historical WHERE n=3');
          if (credit.rows[0].result.suspended_after_reversal !== 'PASS') throw Error('Historical credit reversal failed');
          console.log('Legacy signing credit unlocked member access and reversal suspended it without changing either copy');
        } catch (error) {
          error.message += ' ' + (error.where || '');
          throw error;
        } finally { await db.query('ROLLBACK'); }
      }
      await db.query(sql);
    } catch (error) {
      throw new Error(`${name}: ${error.message}`, { cause: error });
    }
  }
}

async function run() {
  const fixtures = fixtureFiles.map(fixture);
  const migrations = readdirSync(migrationsDir)
    .filter(name => name.endsWith('.sql') && !affiliateMigrations.has(name)).sort();
  const admin = new Client({ ...connection, database: 'postgres' });
  await admin.connect();
  let created = false;
  try {
    const { server_version_num: version } = (await admin.query('show server_version_num')).rows[0];
    if (Number(version) < 170000 || Number(version) >= 180000) throw new Error('PostgreSQL 17 is required');
    await admin.query(`create database "${database}"`);
    created = true;
    const db = new Client({ ...connection, database });
    await db.connect();
    try {
      await restore(db, admin, fixtures, migrations);
      const vector = (await db.query("select extversion from pg_extension where extname='vector'")).rows[0]?.extversion;
      console.log(`Restored the audited schema and ${migrations.length} migrations on isolated PostgreSQL 17${vector ? ` (pgvector ${vector})` : ''}`);
    } finally {
      await db.end();
    }
    const tests = process.argv.length > 2 ? process.argv.slice(2) : defaultTests;
    const result = spawnSync(process.execPath, ['--test', '--test-concurrency=1', ...tests], {
      cwd: root,
      stdio: 'inherit',
      env: {
        ...process.env,
        PGHOST: connection.host,
        PGPORT: String(connection.port),
        PGUSER: connection.user,
        PGDATABASE: database,
        PGSSLMODE: 'disable',
        RVA_TEST_DATABASE: database,
      },
    });
    if (result.error) throw result.error;
    process.exitCode = result.status ?? 1;
  } finally {
    if (created) await admin.query(`drop database "${database}" with (force)`);
    await admin.end();
  }
}

run().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
