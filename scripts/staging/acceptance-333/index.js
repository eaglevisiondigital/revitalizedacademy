'use strict';
// Post-deploy acceptance only. No credentials, test fixtures or reports enter the publish directory.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const exec = require('node:util').promisify(require('node:child_process').execFile);
const project = 'ferlxtisjxdvkjkgkqiy';
const backend = 'https://' + project + '.supabase.co';
const sourceCommit = '0b0b79980db77d263e5a55da6e29e3f190c296ce';
const branch = 'codex/acceptance-333-runner-20261213';
const suffix = '--revitalizedacademy.netlify.app';
const workflowCases = ['Probe','Grove','Willow','Birch','Lake'];
// The evidence sink already accepts Grove/. Keep the control under that prefix.
const evidencePath = (name, file) => name === 'Lake' ? 'Grove/lake-' + file : name + '/' + file;
const shots = {
  Probe: '',
  Public: 'plans choices',
  Grove: '01-people 01-empty 02-first-picker 03-first-saved 05-foundations-agreement-saved 03-switch-saved 05-intensive-agreement-saved 08-before-deposit 06-payment-preview 09-stale 10-login 12-signed 13-intake 14-locked',
  Willow: '06-payment-preview 10-login 12-phase-one-signed 12-direct-intake receipt-1 receipt-2 12-signed 13-intake',
  Birch: '06-payment-preview 07-recorded-external',
  Cedar: '06-payment-preview 07-recorded-external',
  Catalog: '01-program-edit 02-program-card 03-program-reopened',
  Maple: '06-payment-preview',
  Linden: '06-payment-preview',
};

function authorize(e) {
  assert(e.NETLIFY === 'true' && e.CONTEXT === 'deploy-preview' && /^[1-9][0-9]{2,8}$/.test(e.REVIEW_ID));
  assert(Number(e.REVIEW_ID) > 333 && e.SITE_ID === 'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06');
  assert(e.DEPLOY_PRIME_URL === 'https://deploy-preview-' + e.REVIEW_ID + suffix);
  assert(/^https:\/\/[0-9a-f]{24}--revitalizedacademy\.netlify\.app$/.test(e.DEPLOY_URL));
  assert(/^[0-9a-f]{40}$/.test(e.COMMIT_REF));
  const key = e.RVA_R12_PREVIEW_PUBLISHABLE_KEY;
  if (!/^sb_publishable_[a-zA-Z0-9_-]+$/.test(key)) {
    const payload = JSON.parse(Buffer.from(key.split('.')[1], 'base64url'));
    assert(payload.ref === project && payload.role === 'anon');
  }
  const {fixtures, token, targetDeployId, runnerReview, trialOfferId, workflowProof = false, cases = Object.keys(shots), retry = false} = JSON.parse(e.RVA333_ACCEPTANCE);
  assert(typeof targetDeployId === 'string' && /^[a-f0-9]{24}$/.test(targetDeployId));
  const origin = 'https://' + targetDeployId + suffix;
  assert(origin !== e.DEPLOY_URL);
  const refs = [e.HEAD, e.BRANCH];
  if (runnerReview !== undefined) assert(String(runnerReview) === e.REVIEW_ID);
  assert(refs.includes(branch) || (String(runnerReview) === e.REVIEW_ID &&
    refs.some(ref => ref === 'pull/' + e.REVIEW_ID + '/head' || ref === 'refs/pull/' + e.REVIEW_ID + '/head')));
  assert(/^[a-f0-9]{64}$/.test(token) && /^[a-f0-9]{24}$/.test(fixtures.run_id));
  assert(Array.isArray(cases) && cases[0] === 'Probe' && cases.length === new Set(cases).size);
  assert(typeof workflowProof === 'boolean' && typeof retry === 'boolean');
  if (workflowProof) {
    assert(!retry && trialOfferId === undefined);
    assert(cases.length === workflowCases.length && cases.every((name,i) => name === workflowCases[i]));
  } else assert(cases.every(c => typeof c === 'string' && Object.hasOwn(shots, c)));
  const accounts = {Owner: fixtures.owner, ...fixtures.clients};
  for (const [name, account] of Object.entries(accounts)) {
    assert(account.email === 'test-329-' + name.toLowerCase() + '-' + fixtures.run_id + '@example.invalid');
  }
  assert(fixtures.program === 'TEST 329 Program' && typeof fixtures.owner.password === 'string' && fixtures.owner.password.length > 10);
  assert(/^[0-9a-f-]{36}$/.test(fixtures.owner.id));
  if (trialOfferId !== undefined) {
    assert(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(trialOfferId));
    assert(cases.length === 1 && cases[0] === 'Probe' && !retry);
  }
  return {key, fixtures, token, targetDeployId, origin, cases, retry, trialOfferId, workflowProof, commit: e.COMMIT_REF};
}

// The upload policy requires a verified TEST owner and the short-lived capability.
// This session is private to the uploader. Chromium authenticates independently.
async function session(key, fixtures) {
  const {email, password, id} = fixtures.owner;
  const response = await fetch(backend + '/auth/v1/token?grant_type=password', {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(15000),
    headers: {apikey: key, 'Content-Type': 'application/json'},
    body: JSON.stringify({email, password}),
  });
  assert(response.ok);
  const {user, access_token: jwt} = await response.json();
  assert(user.id === id && user.email === email && user.email_confirmed_at);
  assert(user.app_metadata?.rva329_test_run === fixtures.run_id);
  assert(typeof jwt === 'string' && jwt.split('.').length === 3);
  return jwt;
}

async function install(root, env, run, stage) {
  // The installer processes receive a clean environment and finish before secrets are written.
  stage('playwright');
  await run('python3', ['-m', 'pip', 'install', '--disable-pip-version-check', '--only-binary=:all:', '--target', env.PYTHONPATH, 'playwright==1.56.0']);
  stage('chromium');
  await run('npm', ['install', '--prefix', root, '--ignore-scripts', '--no-save', '--no-audit', '--no-fund', '@sparticuz/chromium@141.0.0']);
  stage('unpack');
  const {stdout} = await run(process.execPath, ['--input-type=module', '-e',
    'import chromium from "@sparticuz/chromium"; console.log(await chromium.executablePath())']);
  env.CHROMIUM_EXECUTABLE = stdout.trim();
  assert(path.isAbsolute(env.CHROMIUM_EXECUTABLE) && path.basename(env.CHROMIUM_EXECUTABLE) === 'chromium');
  stage('launch');
  await run(env.CHROMIUM_EXECUTABLE, ['--version']);
}

async function accept(root, options) {
  const {key, token, fixtures, cases, retry, commit, targetDeployId, origin} = options;
  const jwt = await session(key, fixtures);
  const restricted = [key, jwt, token, fixtures.owner.password, ...Object.values(fixtures.clients).map(c => c.password)].filter(Boolean);
  const dir = path.join(root, 'hosted-proof');
  const env = {PATH: process.env.PATH, HOME: root, TMPDIR: root, CI: 'true', LANG: 'C.UTF-8',
    PYTHONPATH: path.join(root, 'lib'), APPROVED_PREVIEW_TARGET: project, APPROVED_PREVIEW_COMMIT: sourceCommit, RVA333_DEPLOY_ID: targetDeployId};
  if (options.trialOfferId) env.RVA333_TRIAL_OFFER = options.trialOfferId;
  const run = (cmd, args) => exec(cmd, args, {cwd: root, env, timeout: 150000, maxBuffer: 1024 * 1024});

  async function upload(file, data) {
    assert(data.length > 0 && data.length <= 1000000);
    if (file.endsWith('.png')) assert(data.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')));
    else {
      const text = data.toString('utf8');
      assert(!restricted.some(secret => text.includes(secret)));
      assert(!/eyJ[\w-]{30,}|sb_(?:publishable|secret)_|Bearer\s+|access_token|refresh_token|(?:api[_-]?key|secret|password)\s*[=:]/i.test(text));
      assert([...text.matchAll(/@([a-zA-Z0-9.-]+)/g)].every(m => m[1] === 'example.invalid'));
    }
    const response = await fetch(backend + '/rest/v1/rpc/rva333_ci_evidence', {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(15000),
      headers: {apikey: key, Authorization: 'Bearer ' + jwt, 'Content-Type': 'application/json'},
      body: JSON.stringify({p_token: token, p_commit: commit, p_path: file, p_base64: data.toString('base64')}),
    });
    assert(response.ok);
    await response.body?.cancel();
  }
  const report = (name, fields) => upload(evidencePath(name, 'state.json'), Buffer.from(JSON.stringify({at: new Date(), commit, sourceCommit, origin, ...fields})));
  let phase = 'install';
  const results = {};
  let disconnected = 0;
  await report('Boot', {cases, workflowProof: options.workflowProof});
  try {
    await install(root, env, run, step => { phase = step; });
    phase = 'fixtures';
    await fs.mkdir(dir);
    for (const name of ['namespace.py', 'hosted.py']) await fs.copyFile(path.join(__dirname, name), path.join(dir, name));
    await fs.mkdir(path.join(root, 'schema-seed329'));
    await fs.writeFile(path.join(root, 'schema-seed329', 'access.json'), JSON.stringify(fixtures), {mode: 0o600, flag: 'wx'});
    for (const name of cases) {
      phase = name;
      const folder = path.join(dir, 'evidence-hosted', name);
      const args = [path.join(dir, 'hosted.py'), name];
      if (options.workflowProof) args.push('workflow');
      if (options.trialOfferId) args.push('trial');
      if (retry && !['Probe', 'Public'].includes(name)) args.push('retry');
      const exit = await run('python3', args).then(() => 0, err => Number.isInteger(err.code) ? err.code : -1);
      const images = options.workflowProof && name !== 'Probe' ? '01-people 02-workflow' : shots[name];
      const files = ['browser.json', 'rpc.jsonl', ...images.split(' ').filter(Boolean).map(id => id + '.png')];
      if (options.trialOfferId) files.push('trial-login.png', 'trial-signed.png');
      if (exit !== 0) files.unshift('diagnostics.jsonl');
      const missing = [];
      let receipt;
      for (const file of files) {
        try {
          const data = await fs.readFile(path.join(folder, file));
          await upload(evidencePath(name, file), data);
          if (file === 'browser.json') receipt = JSON.parse(data);
        } catch { missing.push(file); }
      }
      const ok = exit === 0 && receipt?.result === 'PASS' && receipt.deployment?.commit === sourceCommit && receipt.deployment.sourceCommit === sourceCommit &&
        (!options.workflowProof || name === 'Probe' || receipt.workflow?.record === name && receipt.workflow.readOnly === true) &&
        receipt.deployment.origin === origin && receipt.deployment.project === project &&
        receipt.deployment.application_scope === 'hosted' && receipt.deployment.api_prefix === 'rva333_' && (missing.length === 0 || retry && missing.every(f => f.endsWith('.png')));
      results[name] = ok ? 'PASS' : 'FAIL';
      await report(name, {exit, result: results[name], missing});
      console.log('PR 333 acceptance', name, results[name]);
      disconnected = ok || receipt?.['staff login'] ? 0 : disconnected + 1;
      if ((name === 'Probe' && !ok) || disconnected >= 2) break;
    }
    phase = 'finished';
    return results;
  } finally {
    await report('Finish', {phase, results});
  }
}

exports.onSuccess = async ({utils}) => {
  if (!process.env.RVA333_ACCEPTANCE) return;
  let root;
  try {
    const options = authorize(process.env);
    root = await fs.mkdtemp(path.join(os.tmpdir(), 'rva333-'));
    const results = await accept(root, options);
    const summary = Object.entries(results).map(([name, result]) => name + ' ' + result).join(', ');
    utils.status.show({title: 'PR #333 hosted acceptance', summary});
    if (options.cases.some(name => results[name] !== 'PASS')) throw Error('Check failed');
  } catch {
    utils.build.failPlugin('Hosted acceptance could not complete. Check the isolated TEST receipts.');
  } finally {
    if (root) await fs.rm(root, {recursive: true, force: true});
  }
};
