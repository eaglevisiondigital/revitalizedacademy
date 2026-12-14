'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const {createHash} = require('node:crypto');
const {promisify} = require('node:util');
const exec = promisify(require('node:child_process').execFile);
const sleep = promisify(setTimeout);

const project = 'ferlxtisjxdvkjkgkqiy';
const origin = 'https://deploy-preview-338--revitalizedacademy.netlify.app';
const backend = 'https://' + project + '.supabase.co';
const refs = ['codex/rva-justyn-review-20261214','pull/338/head','refs/pull/338/head'];
const roles = ['owner','coach','member','member2','advocate'];
const items = {
  coaching:[5,6,10,11], calendar:[7,12,19], nutrition:[20,21,22], live:[2,3,15,16,28],
  health:[18,25,26,27], habits:[4,23,24], reports:[8,13,14], advocate:[1,9,17]
};
const lanes = Object.keys(items);
const allowed = new Set([...lanes, 'health.afterRelease', ...roles.map(role => 'login:' + role)]);
const folder = name => name === 'health.afterRelease' ? 'health-release' : name.replace(':','-');

function authorize(e) {
  assert(e.NETLIFY === 'true' && e.CONTEXT === 'deploy-preview' && e.REVIEW_ID === '338');
  assert(e.SITE_ID === 'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06' && [e.HEAD,e.BRANCH].some(r => refs.includes(r)));
  assert(e.DEPLOY_PRIME_URL === origin && /^https:\/\/[a-f0-9]{24}--revitalizedacademy\.netlify\.app$/.test(e.DEPLOY_URL));
  const commit = e.COMMIT_REF;
  assert(/^[a-f0-9]{40}$/.test(commit));
  const key = e.RVA_R12_PREVIEW_PUBLISHABLE_KEY;
  if (!/^sb_publishable_[a-zA-Z0-9_-]+$/.test(key)) {
    assert(/^[\w-]+\.[\w-]+\.[\w-]+$/.test(key));
    const payload = JSON.parse(Buffer.from(key.split('.')[1], 'base64url'));
    assert(payload.ref === project && payload.role === 'anon');
  }
  const {fixtures, token, cases = lanes, retry = false, only} = JSON.parse(e.RVA338_ACCEPTANCE);
  assert(typeof token === 'string' && /^[a-f0-9]{64}$/.test(token));
  assert(Array.isArray(cases) && cases.length && cases.length === new Set(cases).size && cases.every(c => allowed.has(c)));
  assert(typeof retry === 'boolean' && (only === undefined ||
    (Array.isArray(only) && only.length && only.every(i => Number.isInteger(i) && i >= 1 && i <= 28))));
  const accounts = {};
  for (const [role, {id, email, password}] of Object.entries(fixtures)) {
    assert(roles.includes(role) && typeof email === 'string' && typeof password === 'string' && password.length >= 8);
    assert(email.startsWith('test-justyn-' + role + '-') && /^test-justyn-[a-z0-9]+-[a-f0-9]{18}@example\.invalid$/.test(email));
    const expected = '68141214-0000-4000-8000-00000000000' + (roles.indexOf(role)+1);
    assert(!id || id === expected);
    accounts[role] = {id: expected, email, password};
  }
  assert(Object.keys(accounts).length);
  const selected = cases.filter(c => !only || c.startsWith('login:') || (items[c] || [27]).some(i => only.includes(i)));
  assert(selected.length);
  return {commit, key, accounts, token, cases:selected, only, retry};
}

async function receipt(commit, request) {
  const r = await request(origin + '/justyn-preview-build.json', {
    redirect:'error', cache:'no-store', signal:AbortSignal.timeout(8000)
  });
  assert(r.ok);
  const build = await r.json();
  assert(build.commit === commit && build.projectRef === project);
}

async function runtime(key, request) {
  const r = await request(origin + '/runtime-config.js', {
    redirect:'error', cache:'no-store', signal:AbortSignal.timeout(8000)
  });
  assert(r.ok);
  // Read only the JSON object produced by build-justyn-preview. Never execute site code in CI.
  const source = (await r.text()).trim();
  const assignment = /^window\.RVA_PUBLIC_CONFIG\s*=\s*(\{.*\})\s*;?$/.exec(source);
  assert(assignment);
  const c = JSON.parse(assignment[1]);
  assert(c.projectRef === project && c.supabaseUrl === 'https://'+project+'.supabase.co' && c.supabaseKey === key);
  assert(c.appOrigin === origin && c.environment === 'staging' && c.paymentMode === 'synthetic');
}

function scrubber({token, accounts, key}) {
  const restricted = [token,key,...Object.values(accounts).flatMap(a => [a.email,a.password])]
    .flatMap(s => [s, encodeURIComponent(s), JSON.stringify(s).slice(1,-1)]);
  return text => {
    for (const secret of restricted) text = text.replaceAll(secret,'[redacted]');
    return text.replace(/\x1b\[[0-9;]*m/g,'').replace(/[\w.+-]+@[\w.-]+\.[a-z]+/ig,'[email]')
      .replace(/\b(?:eyJ[\w-]{12,}|sb_(?:publishable|secret)_)[\w.-]*/gi,'[redacted]')
      .replace(/\b(?:bearer|authorization|api[_-]?key|password|(?:access|refresh)?_?token|secret)["'\s:=,]+[^\n]+/ig,'[redacted]')
      .replace(/https?:\/\/[^\s"'<>]+\?[^\s"'<>]+/ig,s => s.endsWith('?workspace=affiliate') ? s : '[URL]');
  };
}

function uploader(options, request) {
  const scrub = scrubber(options);
  let bearer;
  return async function upload(file, content) {
    if (!bearer) {
      const {id,email,password}=options.accounts.owner;
      const login=await request(backend+'/auth/v1/token?grant_type=password',{
        method:'POST',redirect:'error',signal:AbortSignal.timeout(12000),
        headers:{apikey:options.key,'Content-Type':'application/json'},body:JSON.stringify({email,password})
      });
      assert(login.ok);
      const session=await login.json();
      assert(session.user.id===id && session.access_token);
      bearer=session.access_token;
    }
    const png = file.endsWith('.png');
    assert(/^[A-Za-z0-9-]+\/(?:(?:state|ledger|results)\.json|\d{1,2}-[\w-]+\.png)$/.test(file));
    const data = png ? content : Buffer.from(JSON.stringify(content, (_,v) => typeof v === 'string' ? scrub(v) : v));
    if (png) assert(data.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex')));
    assert(data.length && data.length <= 1500000);
    const endpoint=backend+'/storage/v1/object/review-338-private/'+options.commit+'/'+file;
    for (let attempt = 0; attempt < 3; attempt++) {
      const r = await request(endpoint,{method:'POST',redirect:'error',signal:AbortSignal.timeout(12000),
        headers:{apikey:options.key,Authorization:'Bearer '+bearer,'Content-Type':png?'image/png':'application/json'},body:data}).catch(() => null);
      await r?.body?.cancel().catch(() => {});
      if (r?.ok) return;
      if (r && r.status !== 429 && r.status < 500) break;
      if (attempt < 2) await sleep(450*(attempt+1));
    }
    throw Error('TEST evidence upload unavailable');
  };
}

async function install(root, run, stage) {
  stage('install');
  await run('npm', ['install','--prefix',root,'--ignore-scripts','--no-save','--no-audit','--no-fund',
    'playwright-core@1.56.1','@sparticuz/chromium@141.0.0'], 65000);
  stage('unpack');
  const result = await run(process.execPath, ['--input-type=module','-e',
    'import chromium from "@sparticuz/chromium"; console.log(await chromium.executablePath())'], 20000);
  const executable = result.stdout.trim();
  assert(path.isAbsolute(executable) && path.basename(executable) === 'chromium');
  await run(executable, ['--version'], 10000);
  return executable;
}

async function evidence(dir, name, upload) {
  const proof = path.join(dir,'proof');
  const read = file => fs.readFile(path.join(proof,file),'utf8').then(JSON.parse);
  const results = await read('results.json');
  const result = results[name];
  assert(result?.lane === name && result.base === origin);
  const ledger = await read('ledger.json').catch(() => []);
  const missing = [];
  const save = async (file, data) => {
    try { await upload(folder(name)+'/'+file,data); } catch { missing.push(file); }
  };
  const seen = new Set();
  for (const row of ledger) {
    assert(row.runId === result.runId && row.lane === name && roles.includes(row.role) && row.base === origin);
    assert(/^(?:0?[1-9]|1\d|2[0-8])-[\w-]+$/.test(row.name) && row.file === row.name + '.png');
    assert(new URL(row.url).origin === origin && new URL(row.entry).origin === origin);
    assert(result.logins.some(login => login.role === row.role && login.entry === row.entry));
    const bytes = await fs.readFile(path.join(proof,row.file));
    assert(createHash('sha256').update(bytes).digest('hex') === row.sha256);
    await save(row.file,bytes);
    seen.add(row.name);
  }
  let debug;
  if (result.debug && /^debug\/[\w.-]+\.json$/.test(result.debug)) debug = await read(result.debug).catch(() => null);
  await save('ledger.json',ledger);
  await save('results.json',results);
  const complete = result.shots.every(s => seen.has(s)) && (name.startsWith('login:') || seen.size > 0);
  return {passed: result.state === 'passed' && result.logins.length > 0 && complete && missing.length === 0,
    missing, shots: seen.size, debug};
}

async function accept(root, options, {request = fetch, execute = exec} = {}) {
  const {cases, commit, accounts, retry, only} = options;
  const upload = uploader(options, request);
  const scrub = scrubber(options);
  const env = {HOME:root,TMPDIR:root,PATH:process.env.PATH,CI:'true',LANG:'C.UTF-8',TZ:'UTC'};
  const run = (cmd,args,timeout) => execute(cmd,args,{cwd:root,env:{...env},timeout,maxBuffer:1024*1024});
  const report = (name,fields) => upload(name+'/state.json',{at:new Date(),commit,origin,projectRef:project,retry,...fields});
  const results = {};
  let phase = 'receipt';
  let logTail = '';
  const deadline = Date.now()+560000;
  try {
    await receipt(commit,request);
    phase = 'runtime';
    phase='runtime';
    await runtime(options.key,request);
    phase='boot';
    phase = 'boot';
    await report('Boot',{cases,only});
    env.CHROMIUM_EXECUTABLE = await install(root,run,p => {phase=p;});
    Object.assign(env,{BASE:origin, PW_TIMEOUT:'14000', RVA338_RETRY:String(retry)});
    // Installers have exited. Only the browser gets the narrow TEST login file.
    for (const [index,name] of cases.entries()) {
      phase = folder(name);
      const dir = path.join(root,phase);
      const args = [path.join(dir,'runner.cjs'),name];
      if (only) args.push('--only='+only.join(','));
      let exit = -1, details = {}, stage = 'receipt';
      logTail = '';
      results[name] = 'FAIL';
      try {
        await receipt(commit,request);
        stage = 'staging';
        await fs.mkdir(dir,{mode:0o700});
        const files = ['runner.cjs'];
        if (!name.startsWith('login:')) files.push(name.split('.')[0]+'.cjs');
        for (const file of files) await fs.copyFile(path.join(__dirname,'cases',file),path.join(dir,file));
        await fs.writeFile(path.join(dir,'accounts.json'),JSON.stringify(accounts),{mode:0o600,flag:'wx'});
        stage = 'browser';
        const available = deadline-Date.now()-(cases.length-index-1)*30000;
        assert(available > 0);
        const child = await run(process.execPath,args,Math.min(115000,available))
          .then(res => ({...res,code:0}),err => err);
        exit = Number.isInteger(child.code) ? child.code : -1;
        logTail = scrub((child.stdout||'')+'\n'+(child.stderr||'')).trim().slice(-3500);
        await fs.unlink(path.join(dir,'accounts.json'));
        stage = 'commit-check';
        await receipt(commit,request);
        stage = 'evidence';
        details = await evidence(dir,name,upload);
        if (exit === 0 && details.passed) results[name] = 'PASS';
        stage = 'finished';
      } catch {
        // Never print child exceptions or response bodies, including assertion values.
      } finally {
        await fs.rm(dir,{recursive:true,force:true});
        await report(phase,{exit,result:results[name],stage,...details,logTail}).catch(() => {results[name]='FAIL';});
        console.log('PR #338 hosted walkthrough',name,results[name],stage);
      }
    }
    phase = 'finished';
    return results;
  } catch (error) {
    logTail = scrub((error.stdout||'')+'\n'+(error.stderr||'')).trim().slice(-1500);
    throw Error('Hosted acceptance incomplete');
  } finally {
    if(phase!=='receipt'&&phase!=='runtime')await report('Finish',{phase,results,logTail});
  }
}
module.exports = {authorize, accept};
