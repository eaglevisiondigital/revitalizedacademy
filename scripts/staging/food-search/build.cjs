'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const { gzipSync, gunzipSync } = require('node:zlib');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '../../..');
const branch = 'codex/rva-food-search-20261223';
const base = 'f7def1730c87eaf75c1abc9e3d0de7a0f5d76b63';
const sha = data => createHash('sha256').update(data).digest('hex');
const read = file => fs.readFileSync(path.join(__dirname, file));

function guard(env, output) {
  assert.equal(env.NETLIFY, 'true');
  assert.equal(env.CONTEXT, 'deploy-preview');
  assert([env.HEAD, env.BRANCH].some(ref => [branch, 'pull/430/head', 'refs/pull/430/head'].includes(ref)));
  assert.equal(env.SITE_ID, 'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06');
  assert.match(env.COMMIT_REF, /^[a-f0-9]{40}$/);
  assert.equal(env.REVIEW_ID, '430');
  assert.match(env.DEPLOY_ID, /^[a-f0-9]{24}$/);
  assert.equal(env.DEPLOY_PRIME_URL, 'https://deploy-preview-' + env.REVIEW_ID + '--revitalizedacademy.netlify.app');
  assert.equal(env.DEPLOY_URL, 'https://' + env.DEPLOY_ID + '--revitalizedacademy.netlify.app');
  assert.equal(path.resolve(output), path.join(root, 'dist'));
}

function baseline() {
  const names = ['index.html', 'diary.js', 'personal-foods.js', 'member-barcode-scanner.js'];
  let bytes;
  try {
    const files = names.map(name => 'member/nutrition/' + name);
    bytes = JSON.stringify(Object.fromEntries(files.map(file => [file,
      execFileSync('git', ['show', base + ':' + file], { cwd: root, encoding: 'utf8', stdio: 'pipe' })])));
  } catch {
    // Shallow PR checkouts can omit the parent. Accept only the exact same bytes.
    bytes = gunzipSync(read('f7def17.json.gz'));
  }
  assert.equal(sha(bytes), '31638fe9a57a797ab98893c2592dde2cc3175b4971e3795864f1536cbd575e0a');
  return JSON.parse(bytes);
}

async function build(env, output) {
  guard(env, output);
  let stage = 'dependency';
  const dir = fs.mkdtempSync(path.join(root, '.staging-private-338-food-'));
  try {
    for (const file of ['package.json', 'package-lock.json']) fs.writeFileSync(path.join(dir, file), read(file));
    execFileSync('npm', ['ci', '--ignore-scripts', '--no-audit', '--no-fund'], {
      cwd: dir, stdio: 'inherit', env: { ...process.env, npm_config_cache: path.join(dir, "cache") }
    });
    stage = 'catalog';
    const pkg = path.join(dir, 'node_modules/@electric-sql/pglite');
    const out = path.join(dir, 'dist');
    const files = {};
    function put(file, data) {
      const dest = path.join(out, file);
      assert(dest.startsWith(out + '/'));
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, data, { flag: 'wx' });
      files[file] = { bytes: Buffer.byteLength(data), sha256: sha(data) };
    }
    const engine = JSON.parse(fs.readFileSync(path.join(pkg, 'package.json'))).version;
    assert.equal(engine, '0.6.3');
    const data = gunzipSync(read('usda.json.gz'));
    const foods = JSON.parse(data);
    assert.equal(sha(data), '461583ad8cb443c3dd8d0cddb956f18d058a34ed28378ada0ec26712327b0006');
    const beforeSQL = fs.readFileSync(path.join(root, 'supabase/migrations/20261216001235_usda_reference_foods.sql'));
    const afterSQL = fs.readFileSync(path.join(root, 'supabase/migrations/20261223105545_member_food_search.sql'));
    assert.equal(sha(beforeSQL), '71aa843410d0a63f8cbcc385fc941235deba82c7c87ae68101c5f7de42034603');
    const manifest = {
      mode: 'food-search-sample', environment: 'staging', readOnly: true,
      catalog: 'USDA FoodData Central subset', rows: foods.length, subsetSha256: sha(data),
      sourceSha256: '7b121d3b1cbb7a2adfe718b4730ae95f27a9e733f85f49ed281a3fcaafe51b94',
      engine: 'PGlite ' + engine, base, commit: env.COMMIT_REF, review: env.REVIEW_ID,
      beforeSQL: sha(beforeSQL), afterSQL: sha(afterSQL), files
    };
    stage = 'database';
    const { PGlite } = require(path.join(pkg, 'dist/index.cjs'));
    await dbFiles({ PGlite, foods, beforeSQL, afterSQL, manifest, put });
    stage = 'assets';
    staticFiles(pkg, put);
    stage = 'manifest';
    put('preview.json', JSON.stringify(manifest, null, 2) + '\n');
    if (fs.existsSync(output)) {
      assert.equal(fs.realpathSync(output), output);
      if (fs.readdirSync(output).length) {
        assert.equal(JSON.parse(fs.readFileSync(path.join(output, 'preview.json'))).mode, manifest.mode);
      }
      fs.renameSync(output, path.join(dir, 'previous'));
    }
    fs.renameSync(out, output);
    return { files: Object.keys(files).length, rows: foods.length, environment: 'staging' };
  } catch (error) {
    // The isolated PR runner checks this public, non-sensitive failure receipt.
    if (process.env.NETLIFY !== 'true' || fs.existsSync(output)) throw error;
    const code = /^[A-Z0-9_]{2,30}$/.test(error.code || '') ? error.code : 'FAILED';
    const line = error.stack?.match(/food-search\/build\.cjs:(\d+)/)?.[1];
    const failed = { stage, line, code, status: error.status, commit: env.COMMIT_REF };
    fs.mkdirSync(output);
    fs.writeFileSync(path.join(output, 'preview.json'), JSON.stringify(failed));
    fs.writeFileSync(path.join(output, 'index.html'), '<meta name="robots" content="noindex">Search preview unavailable.');
    console.error(error);
    return failed;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

async function dbFiles({ PGlite, foods, beforeSQL, afterSQL, manifest, put }) {
  const db = await PGlite.create();
  try {
    await db.exec(`
      CREATE SCHEMA private; CREATE SCHEMA auth;
      CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
        SELECT '10000000-0000-4000-a000-000000000001'::uuid $$;
      CREATE FUNCTION private.client_nutrition_membership() RETURNS uuid LANGUAGE sql STABLE AS $$
        SELECT '10000000-0000-4000-a000-000000000002'::uuid $$;
    `);
    await db.exec(beforeSQL.toString());
    let imported=0;
    await db.transaction(async tx=>{
      for(let i=0;i<foods.length;i+=100) {
        const result=await tx.query('select public.import_usda_foods($1::jsonb) as n',[JSON.stringify(foods.slice(i,i+100))]);
        imported+=result.rows[0].n;
      }
    });
    assert.equal(imported,foods.length);
    manifest.counts=Object.fromEntries((await db.query('select source_data_type, count(*)::int n from private.usda_foods group by 1 order by 1')).rows.map(r=>[r.source_data_type,r.n]));
    await db.exec('ANALYZE private.usda_foods');
    const unique = new Map(), chunks = [], indexes={};
    const block = 4096;
    for(const version of ['before','after']){
      if(version==='after') await db.exec(afterSQL.toString());
      await db.exec('SET ROLE authenticated');
      const result=await db.query('select public.search_my_usda_foods($1,false) as hits',['apple']);
      assert(result.rows[0].hits.length);
      await db.exec('RESET ROLE');
      const raw = Buffer.from(await (await db.dumpDataDir('none')).arrayBuffer());
      // Store identical PostgreSQL pages once, including the shared imported catalog.
      indexes[version] = {length:raw.length,sha256:sha(raw),pages:[]};
      for(let i=0;i<raw.length;i+=block){
        const chunk=raw.subarray(i,i+block), key=sha(chunk);
        if(!unique.has(key)){
          const page=Buffer.alloc(block);
          chunk.copy(page);
          unique.set(key,chunks.length);
          chunks.push(page);
        }
        indexes[version].pages.push(unique.get(key));
      }
    }
    put('db/pages.bin',gzipSync(Buffer.concat(chunks),{level:5}));
    put('db/index.bin',gzipSync(Buffer.from(JSON.stringify({block,indexes})),{level:5}));
  }finally{await db.close()}
}
function staticFiles(pkg, put) {
  const old = baseline();
  const get = (file, before = false) => {
    if (before) return old[file];
    const src = path.join(root, file);
    assert.equal(fs.realpathSync(src), src);
    return fs.readFileSync(src);
  };
  for(const file of ['css/review-standard.css','member/nutrition/diary.css','member/nutrition/meal-plans.css',
    'member/navigation/local-day.js','member/navigation/member-dock.js','member/navigation/member-dock.css',
    'member/recipe-photography.js','member/client-meal-photo.js','member/nutrition/bowel-logging.js','member/nutrition/nutrition.js',
    'assets/images/revitalized-logo-dark-approved-v69.png','assets/images/revitalized-icon-approved.png',
    'assets/fonts/noto-sans/ofl.txt',...fs.readdirSync(root+'/assets/fonts/noto-sans').filter(f=>/^noto-sans-[a-z-]+\.woff2$/.test(f)).map(f=>'assets/fonts/noto-sans/'+f)]){
    put(file,get(file));
  }
  const d=path.join(pkg,'dist');
  for(const file of fs.readdirSync(d).filter(f=>/^(index|chunk-[A-Z0-9]+|initdb)\.js$/.test(f))) put('pg/'+file,fs.readFileSync(path.join(d,file)));
  for(const file of ['pglite.wasm','pglite.data','initdb.wasm']) put('pg/'+file+'.bin',gzipSync(fs.readFileSync(path.join(d,file)),{level:9}));
  put('pg/LICENSE.txt',fs.readFileSync(path.join(pkg,'LICENSE')));
  put('sample-member.js','(function () { const loadAsset = window.fetch.bind(window);\n'+get('scripts/staging/navigation-shell/sample-member.js')+'\n('+read('sample.js')+')(loadAsset); })();\n');
  for(const before of [true,false]){
    const loc=before?'before/':'member/nutrition/';
    for(const file of ['diary.js','personal-foods.js','member-barcode-scanner.js']) put(loc+file,get('member/nutrition/'+file,before));
    let page=get('member/nutrition/index.html',before).toString();
    page=page.replace('<html lang="en">','<html lang="en" data-navigation-sample data-version="'+(before?'before':'after')+'">')
      .replace('<script src="/runtime-config.js"></script>', '<script src="/sample-member.js"></script>')
      .replace(/<script [^>]*src="(?:\/js\/environment\.js|https:\/\/cdn\.jsdelivr\.net\/[^"]+)"[^>]*><\/script>/g,'')
      .replace('</head>','<link rel="icon" href="/assets/images/revitalized-icon-approved.png"><link rel="stylesheet" href="/sample.css"></head>')
      .replace('<header class="rvan-masthead">','<aside id="sample-bar"><div><strong>Staging · Sample member</strong><span id="sample-state" role="status">Loading USDA foods…</span></div><a href="/before/" '+(before?'aria-current="page"':'')+'>Before</a><a href="/member/nutrition/" '+(before?'':'aria-current="page"')+'>After</a></aside>\n  <header class="rvan-masthead">');
    if(before) page=page.replaceAll('/member/nutrition/diary.js','/before/diary.js').replaceAll('/member/nutrition/personal-foods.js','/before/personal-foods.js');
    assert(!/runtime-config|<script [^>]*src="https?:/i.test(page));
    put(loc+'index.html',page);
  }
  put('sample.css', read('sample.css'));
  put('_headers',`/*
  Content-Security-Policy: default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; form-action 'none'; worker-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'
  X-Robots-Tag: noindex, nofollow, noarchive
  Referrer-Policy: no-referrer
  Permissions-Policy: microphone=(), camera=(), geolocation=()
  Cache-Control: no-store
`);
  put('_redirects','/ /member/nutrition/ 302\n');
  put('index.html','<!doctype html><html lang="en"><meta name="robots" content="noindex,nofollow"><meta http-equiv="refresh" content="0;url=/member/nutrition/"><title>Staging food search</title><a href="/member/nutrition/">Open the sample nutrition diary</a></html>');
}

module.exports = { build, guard };
