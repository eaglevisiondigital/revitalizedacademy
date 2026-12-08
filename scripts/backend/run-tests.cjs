'use strict';

const { spawnSync } = require('node:child_process');
const { readdirSync } = require('node:fs');
const path = require('node:path');
const { Client } = require('pg');
const { prepare } = require('../prepare-repdb.cjs');

const root = path.resolve(__dirname, '../..');
const fixtureRoot = path.resolve(process.env.RVA_BACKEND_FIXTURE_ROOT || root);
const migrationsDirectory = 'supabase/migrations';
const previewDirectory = 'supabase/environment-migrations/habit-preview';
const staffRecoveryMigration = '20261208083230_backoffice_preview_staff_password_recovery.sql';
const backofficeMigrations = [
  '20261208040509_backoffice_preview_payable_enrollment_invoices.sql',
  '20261208040920_backoffice_preview_agreement_delivery_status.sql',
  staffRecoveryMigration,
].map(migration => path.join(root, 'supabase/environment-migrations/backoffice-preview', migration));
const platformFiles = [
  path.join(fixtureRoot, 'tests/backend/platform.sql'),
  path.join(fixtureRoot, 'supabase/baselines/2026-09-26/schema.sql'),
];
const lifecycleMigration = '20261007224150_production_client_lifecycle_v1.sql';
const syncTest = 'content-sync.test.cjs';
const previewTests = new Set([
  'authorization.test.cjs',
  'beta-core.test.cjs',
  'habit-tracking.test.cjs',
  'lifecycle.test.cjs',
  'member-health-progress.test.cjs',
  'membership-entitlement-origin.test.cjs',
  'nutrition-diary.test.cjs',
  'nutrition-targets-trends.test.cjs',
]);
const sharedPreviewMigrations = new Set([
  '20261005110245_vitality_assessment_secure_resume.sql',
  '20261128070000_recipe_import_review_queue.sql',
  '20261128070500_recipe_import_source_dedupe.sql',
  '20261202124000_scoped_habit_tracking.sql',
]);

function migrationNames(directory) {
  return readdirSync(path.join(root, directory)).filter(file => file.endsWith('.sql')).sort();
}

function applyMigrations(files, env) {
  const args = ['-X', '-v', 'ON_ERROR_STOP=1'];
  for (const file of files) {
    if (path.basename(file) === lifecycleMigration) {
      // The recovered schema has no program data. Later migrations expect this catalog row.
      args.push('-c', `
        insert into public.program_catalog(program_code, name, program_type, default_commitment_months)
        values ('holistic-foundations', 'Holistic Foundations', 'membership', 6)
        on conflict do nothing
      `);
    }
    if (path.basename(file) === staffRecoveryMigration) {
      // The pinned Auth fixture predates these managed columns.
      args.push('-c', `alter table auth.users
        add column if not exists banned_until timestamptz,
        add column if not exists deleted_at timestamptz`);
    }
    args.push('-f', file);
  }
  const result = spawnSync('psql', args, { cwd: root, env, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(result.stderr || result.stdout || 'PostgreSQL restore failed');
}

function restore(files, env) {
  applyMigrations([...platformFiles, ...files], env);
}

function runTest(file, env) {
  const result = spawnSync(process.execPath, ['--test', `tests/backend/${file}`], {
    cwd: root,
    env,
    stdio: 'inherit',
  });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exitCode = 1;
}

async function main() {
  const port = Number(process.env.RVA_TEST_PGPORT || 55439);
  const connection = { host: '127.0.0.1', port, user: 'postgres' };
  const admin = new Client({ ...connection, database: 'postgres' });
  const databases = [];
  let sequence = Date.now();

  await prepare();
  await admin.connect();

  async function createDatabase(name, template) {
    const templateClause = template ? ` TEMPLATE "${template}"` : '';
    await admin.query(`CREATE DATABASE "${name}"${templateClause}`);
    databases.push(name);
    return {
      ...process.env,
      PGHOST: connection.host,
      PGPORT: String(connection.port),
      PGUSER: connection.user,
      PGDATABASE: name,
      RVA_TEST_DATABASE: name,
    };
  }

  try {
    // Preview tests exercise enrollment and member features from the isolated preview lineage.
    const previewFiles = [...migrationNames(previewDirectory), ...sharedPreviewMigrations].sort()
      .map(file => path.join(root, sharedPreviewMigrations.has(file) ? migrationsDirectory : previewDirectory, file));
    const previewTemplate = `rva_gate_${process.pid}_${sequence++}`;
    restore(previewFiles, await createDatabase(previewTemplate));
    console.log(`Restored the isolated habit-preview schema and ${previewFiles.length} migrations.`);

    const productionFiles = migrationNames(migrationsDirectory)
      .map(file => path.join(migrationsDirectory, file));
    const productionTemplate = `rva_gate_${process.pid}_${sequence++}`;
    restore(productionFiles, await createDatabase(productionTemplate));
    console.log(`Restored the recovered schema and ${productionFiles.length} production migrations.`);

    const tests = readdirSync(path.join(root, 'tests/backend'))
      .filter(file => file.endsWith('.test.cjs') && file !== syncTest).sort();
    for (const file of tests) {
      // Some tests commit across sessions, so each file starts from the same fixture.
      const name = `rva_gate_${process.pid}_${sequence++}`;
      const template = previewTests.has(file) ? previewTemplate : productionTemplate;
      const testEnv = await createDatabase(name, template);
      if (file === 'payments-v1.test.cjs') applyMigrations(backofficeMigrations, testEnv);
      runTest(file, testEnv);
    }

    const productionDb = `rva_sync_production_${process.pid}`;
    const betaDb = `rva_sync_beta_${process.pid}`;
    const betaFiles = [
      `${migrationsDirectory}/20261006164158_production_durable_content.sql`,
      `${migrationsDirectory}/20261007050706_fooddata_central_recipe_nutrition.sql`,
      `${migrationsDirectory}/20261007072413_food_source_unchanged_refresh_audit.sql`,
      'supabase/environment-migrations/beta/20261007073534_reusable_content_sync_receive.sql',
      'supabase/environment-migrations/beta/20261007201539_repdb_exercise_library.sql',
    ];
    const productionEnv = await createDatabase(productionDb, productionTemplate);
    restore(betaFiles, await createDatabase(betaDb));
    runTest(syncTest, {
      ...productionEnv,
      RVA_SYNC_PGPORT: String(port),
      RVA_SYNC_PRODUCTION_DB: productionDb,
      RVA_SYNC_BETA_DB: betaDb,
    });
  } finally {
    try {
      for (const database of databases.reverse()) {
        await admin.query(`DROP DATABASE "${database}" WITH (FORCE)`);
      }
    } finally {
      await admin.end();
    }
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
