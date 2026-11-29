const { readFileSync } = require('node:fs');
const { isDeepStrictEqual } = require('node:util');
const frozen = require('../docs/r5-4-frozen-netlify-metadata.json');

const paths = ['portal/index.html', 'portal/portal.js'];
const inputNames = ['live-deploy.json', 'candidate-deploy.json', 'frozen-files.json', 'candidate-files.json', 'frozen-rules.json', 'candidate-rules.json'];
const read = file => JSON.parse(readFileSync(file, 'utf8'));
const byName = (a, b) => a.name.localeCompare(b.name);
const failures = [];
function compare(label, expected, actual) {
  if (!isDeepStrictEqual(expected, actual)) {
    failures.push({ label, expected, actual });
  }
}
function compareByKey(label, expected, actual) {
  for (const key of [...new Set([...Object.keys(expected), ...Object.keys(actual)])].sort()) {
    compare(label + ':' + key, expected[key] ?? null, actual[key] ?? null);
  }
}
function functions(deploy) {
  return Object.fromEntries(deploy.available_functions.map(({ n, d, ro, r, rg, mo }) => [
    n, { digest: d, routes: ro ?? [], runtime: r, region: rg, memory: mo }
  ]));
}
function files(inventory) {
  if (!inventory || Array.isArray(inventory) || typeof inventory !== 'object' ||
      !paths.every(path => Object.hasOwn(inventory, path)) ||
      !Object.values(inventory).every(digest => /^[a-f0-9]{64}$/.test(digest))) {
    throw Error('File inventory must contain SHA-256 hashes for every deployed path, including both Switch files.');
  }
  return inventory;
}
function checkRules(rules) {
  if (!Array.isArray(rules?.redirects) || !Array.isArray(rules?.headers) || !Array.isArray(rules?.edge)) {
    throw Error('Effective rule inventory must contain ordered redirects, headers and edge arrays.');
  }
}

try {
  const args = process.argv.slice(2);
  if (args.length !== inputNames.length) {
    throw Error('Usage: node scripts/verify-r5-4-switch-release.cjs ' + inputNames.join(' '));
  }
  const [live, candidate, baseFileInput, candidateFileInput, baseRules, candidateRules] = args.map(read);
  const baselineFiles = files(baseFileInput);
  const candidateFiles = files(candidateFileInput);
  checkRules(baseRules);
  checkRules(candidateRules);
  compare('live deploy ID', frozen.id, live.id);
  compare('live project ID', frozen.site_id, live.site_id);
  compare('live context', 'production', live.context);
  compare('live state', 'ready', live.state);
  compare('live deploy lock', frozen.locked, live.locked);
  compare('live published timestamp', frozen.published_at, live.published_at);
  compare('candidate project ID', frozen.site_id, candidate.site_id);
  compare('candidate state', 'ready', candidate.state);
  if (!candidate.id || candidate.id === live.id ||
      (candidate.published_at && candidate.context === 'production')) {
    throw Error('Expected a distinct, unpublished candidate deploy.');
  }
  compareByKey('function', functions(frozen), functions(candidate));
  if (!Array.isArray(candidate.function_schedules) || !Object.hasOwn(candidate, 'edge_functions_present')) {
    throw Error('Candidate deploy metadata lacks schedule or edge inventory.');
  }
  compare('function schedules', [...frozen.function_schedules].sort(byName), [...candidate.function_schedules].sort(byName));
  compare('edge functions flag', frozen.edge_functions_present, candidate.edge_functions_present);
  // The frozen Netlify deploy summary independently reports these rule counts.
  compare('frozen redirect rule count', 7, baseRules.redirects.length);
  compare('frozen header rule count', 23, baseRules.headers.length);
  compare('frozen edge rule count', 0, baseRules.edge.length);
  compareByKey('effective rules', baseRules, candidateRules);

  const allFiles = [...new Set([...Object.keys(baselineFiles), ...Object.keys(candidateFiles)])];
  const changed = allFiles.filter(path => baselineFiles[path] !== candidateFiles[path]).sort();
  compare('changed public paths', paths, changed);
  for (const path of changed.filter(path => !paths.includes(path))) {
    compare('disallowed public change:' + path, baselineFiles[path] ?? null, candidateFiles[path] ?? null);
  }
  console.log(JSON.stringify({
    result: failures.length ? 'FAIL' : 'PASS',
    frozenDeploy: frozen.id,
    candidateDeploy: candidate.id,
    rollbackDeploy: live.id,
    publicFileCounts: [Object.keys(baselineFiles).length, Object.keys(candidateFiles).length],
    changed,
    failures
  }, null, 2));
  if (failures.length) process.exitCode = 1;
} catch (error) {
  console.error('FAIL ' + error.message);
  process.exitCode = 1;
}
