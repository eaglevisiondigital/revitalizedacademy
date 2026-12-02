// All database fixtures are disposable and local.
const { Client } = require('pg');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '../..');
const productionDirectory = 'supabase/migrations';
const previewDirectory = 'supabase/environment-migrations/habit-preview';
const betaDirectory = 'supabase/environment-migrations/beta';
const platformFiles = ['tests/backend/platform.sql', 'supabase/baselines/2026-09-26/schema.sql'];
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
const syncTest = 'content-sync.test.cjs';
const lifecycleMigration = '20261007224150_production_client_lifecycle_v1.sql';
const sharedPreviewMigrations = [
  '20261005110245_vitality_assessment_secure_resume.sql',
  '20261128070000_recipe_import_review_queue.sql',
  '20261128070500_recipe_import_source_dedupe.sql',
  '20261202124000_scoped_habit_tracking.sql',
];

function migrations(directory) {
  return fs.readdirSync(path.join(root, directory)).filter(file => file.endsWith('.sql')).sort();
}

function restore(files, env) {
  const args = ['-X', '-v', 'ON_ERROR_STOP=1'];
  for (const file of [...platformFiles, ...files]) {
    // The observed production baseline schema does not contain this catalog row.
    if (path.basename(file) === lifecycleMigration) {
      args.push('-c', "INSERT INTO public.program_catalog(program_code,name,program_type,default_commitment_months) VALUES ('holistic-foundations','Holistic Foundations','membership',6) ON CONFLICT DO NOTHING");
    }
    args.push('-f', file);
  }
  const result = spawnSync('psql', args, { cwd: root, env, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
  if (result.error) throw result.error;
  if (result.status !== 0) throw Error(result.stderr || result.stdout || 'PostgreSQL restore failed');
}

function runTests(files, env) {
  const result = spawnSync(process.execPath, ['--test', '--test-concurrency=1', ...files.map(file => 'tests/backend/' + file)], {
    cwd: root,
    env,
    stdio: 'inherit',
  });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exitCode = result.status || 1;
}

async function main() {
  const host = process.env.RVA_TEST_PGHOST || '127.0.0.1';
  if (!['127.0.0.1', 'localhost', '/private/tmp', '/tmp'].includes(host)) throw Error('Local database host required');
  const port = Number(process.env.RVA_TEST_PGPORT || 55439);
  const user = process.env.RVA_TEST_PGUSER || 'postgres';
  const selected = fs.readdirSync(path.join(root, 'tests/backend')).filter(file =>
    file.endsWith('.test.cjs') && (!process.env.RVA_TEST_FILE || file === process.env.RVA_TEST_FILE));
  if (!selected.length) throw Error('No matching backend tests');

  if (selected.includes('repdb-exercise.test.cjs') || selected.includes(syncTest)) {
    await require('../prepare-repdb.cjs').prepare();
  }

  const admin = new Client({ host, port, user, database: 'postgres' });
  const databases = [];
  let sequence = Date.now();
  await admin.connect();

  async function createDatabase(name, files) {
    await admin.query(`CREATE DATABASE "${name}"`);
    databases.push(name);
    const env = { ...process.env, PGHOST: host, PGPORT: String(port), PGUSER: user, PGDATABASE: name, RVA_TEST_DATABASE: name };
    restore(files, env);
    return env;
  }

  try {
    const preview = selected.filter(file => previewTests.has(file));
    if (preview.length) {
      const files = [...migrations(previewDirectory), ...sharedPreviewMigrations].sort().map(file =>
        path.join(sharedPreviewMigrations.includes(file) ? productionDirectory : previewDirectory, file));
      const env = await createDatabase(`rva_gate_${process.pid}_${sequence++}`, files);
      console.log('Restored the isolated historical habit-preview lineage.');
      runTests(preview, env);
    }

    const production = selected.filter(file => !previewTests.has(file) && file !== syncTest);
    const productionFiles = migrations(productionDirectory).map(file => path.join(productionDirectory, file));
    if (production.length) {
      const template = `rva_gate_${process.pid}_${sequence++}`;
      const env = await createDatabase(template, productionFiles);
      console.log('Restored the production migration order and forward changes.');
      // Some files commit across connections. Start each from the same restored schema and fixtures.
      for (const file of production) {
        const name = `rva_gate_${process.pid}_${sequence++}`;
        await admin.query(`CREATE DATABASE "${name}" TEMPLATE "${template}"`);
        databases.push(name);
        try {
          runTests([file], { ...env, PGDATABASE: name, RVA_TEST_DATABASE: name });
        } finally {
          await admin.query(`DROP DATABASE "${name}" WITH (FORCE)`);
          databases.pop();
        }
      }
    }

    if (selected.includes(syncTest)) {
      const productionDb = `rva_sync_production_${process.pid}`;
      const betaDb = `rva_sync_beta_${process.pid}`;
      const betaSources = [
        '20261006164158_production_durable_content.sql',
        '20261007050706_fooddata_central_recipe_nutrition.sql',
        '20261007072413_food_source_unchanged_refresh_audit.sql',
      ].map(file => path.join(productionDirectory, file));
      // The RepDB receiver migration replaces the initial content receiver.
      const betaMigrations = [
        '20261007073534_reusable_content_sync_receive.sql',
        '20261007201539_repdb_exercise_library.sql',
      ].map(file => path.join(betaDirectory, file));
      const env = await createDatabase(productionDb, productionFiles);
      await createDatabase(betaDb, [...betaSources, ...betaMigrations]);
      runTests([syncTest], { ...env, RVA_SYNC_PGPORT: String(port), RVA_SYNC_PRODUCTION_DB: productionDb, RVA_SYNC_BETA_DB: betaDb });
    }
  } finally {
    for (const database of databases) {
      await admin.query(`DROP DATABASE "${database}" WITH (FORCE)`);
    }
    await admin.end();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
