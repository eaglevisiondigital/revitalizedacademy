'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {execFileSync} = require('node:child_process');
const {createHash} = require('node:crypto');
const {config, deploymentGuard} = require('./config.cjs');
const root = path.resolve(__dirname, '../..');
const branch = 'codex/rva-audit-followon-20261220';
const project = 'bvooallokgfktssadsrv';
const hash = (bytes, algorithm = 'sha256', format = 'hex') => createHash(algorithm).update(bytes).digest(format);

// Unmodified browser-only review from 7b63404c42ca3ff0c71d8027e6458f17a3e250ac (#387).
const wins = {
  'import.mjs':'4284123df4c31870dc2e8b6a50d8b4b175ace4a61a2a0e160927cb9fd1e21bb4',
  'index.html':'b79e290b3373f198bed84e0c2b014027ab6ff417812f16c270dda7b528dada83',
  'preview.css':'c6e74d01d2c65feee1659804e7a4aacf5352670539a7791d9c87919171ddd92d',
  'preview.mjs':'cd77eb8736fe8718cd21195b3d44ee93443e062a8ea23179e23520a77b6de386'
};

// Use #390's exact lockfile integrity and script / notice checks. Extract only two
// files to memory at build time. No install hooks, app startup or external CDN.
function isolatedSdk(write,source) {
  const archive = execFileSync('curl', ['-qfsS', '--max-time', '30', '--retry', '2',
    'https://registry.npmjs.org/@supabase/supabase-js/-/supabase-js-2.120.1.tgz'], {maxBuffer:8*1024*1024});
  assert.equal(hash(archive,'sha512','base64'), 'l1a9R/CWyEzjoxhEiYOr80RnX2znPHOZBJetxDjOV/CqJx+O0KPLXY9plsahFL7rs0OgNYQB4gOfijDAL7x9QQ==');
  const read = name => execFileSync('tar',['-xzOf','-','package/'+name],{input:archive});
  const script = read('dist/umd/supabase.js'), license = read('LICENSE');
  const integrity = 'sha384-FwcSWLQVADltHPNUvAcFYVAWQOxfo21+ooyn1d4/w2k41CctUzs4Fn9o3nO11RE7';
  assert.equal('sha384-'+hash(script,'sha384','base64'),integrity);
  assert.equal(hash(license),'334dd6820e2eaeab2064e7c59001b810566728a28a41a7c1dbf69bbee17d0936');
  const base = 'member/navigation/supabase-2.120.1';
  write(base+'.js',script);
  write(base+'.LICENSE.txt',license);
  // Reproduce the exact HTML used by #390's isolated founder test.
  // The test page CSP permits only its integrity-pinned SDK. No RPCs.
  const page = source('member/roadmap/index.html').toString()
    .replace('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.57.4/dist/umd/supabase.min.js"',
      '/'+base+'.js" integrity="'+integrity+'"')
    .replace('  <script defer src="/member/app/pending-agreement.js"></script>\n','');
  assert.equal(hash(page),'b9d409c7772a4ee024df4fb63afb4c862c3a289ac49caa46a6039f1f926376c2');
  write('previews/isolated-sdk/index.html',page);
  write('member/roadmap/client-roadmap.css',source('member/roadmap/client-roadmap.css'));
  return integrity;
}

function build(env, output) {
  assert.equal(env.NETLIFY,'true');
  assert.equal(env.CONTEXT,'deploy-preview');
  assert([env.HEAD,env.BRANCH].includes(branch));
  assert.match(env.COMMIT_REF,/^[a-f0-9]{40}$/);
  assert.match(env.REVIEW_ID,/^[1-9]\d*$/);
  assert.equal(env.DEPLOY_PRIME_URL,'https://deploy-preview-'+env.REVIEW_ID+'--revitalizedacademy.netlify.app');
  const c = config(env);
  deploymentGuard(c,env);
  assert.equal(c.projectRef,project);
  assert.equal(c.environment,'staging');
  assert.deepEqual(c.fallbackOrigins,[env.DEPLOY_PRIME_URL]);
  const files = new Set(require('../../config/public-files.json').filter(f =>
    /^portal\/(?:[\w-]+\.(?:css|js)|index\.html|affiliate-office\/[\w-]+\.(?:css|mjs))$/.test(f) &&
    !/billing|invoices|payment|roadmap/i.test(f)));
  for (const file of [
    'js/environment.js','css/dashboard-splash.css','css/review-standard.css','portal/manifest.webmanifest',
    'assets/fonts/noto-sans/noto-sans-latin-wght-normal.woff2','assets/fonts/noto-sans/ofl.txt',
    'assets/images/revitalized-icon-approved.png','assets/images/revitalized-logo-dark-approved-v69.png',
    'enrollment-thank-you.html','member/index.html','member/profile-photo/profile-photo.js','member/profile-preferences.js',
    'member/manifest.webmanifest'
  ]) files.add(file);
  const member = {
    app:'index.html client-home.css health-mission.css member-profile-age.css member-intake.css client-shell.js dashboard-view.js health-mission.js home-profile-photo.js member-intake.js pending-agreement.js',
    intake:'index.html health-guide.js health-questions.js intake.css intake.js questions.js',
    onboarding:'index.html onboarding.css onboarding.js',
    navigation:'member-dock.css member-dock.js',
    courses:'index.html catalog.css catalog.js',
    progress:'index.html page.css page.js progress.css progress.js weekly-checkin.css',
    'program-library':'index.html client-program-library.css route.js'
  };
  for (const [dir,names] of Object.entries(member)) {
    for (const name of names.split(' ')) files.add('member/'+dir+'/'+name);
  }
  for (const name of ['index.html','lesson.css','lesson.js','lesson.mjs']) {
    const file = 'member/courses/lesson/'+name;
    if (fs.existsSync(path.join(root,file))) files.add(file);
  }
  if (fs.existsSync(output)) {
    assert.equal(output,path.join(root,'dist'));
    assert.equal(fs.realpathSync(output),output);
    const receipt = path.join(output,'justyn-preview-build.json');
    assert(fs.lstatSync(receipt).isFile());
    assert.equal(JSON.parse(fs.readFileSync(receipt,'utf8')).projectRef,project);
    fs.renameSync(output,path.join(fs.mkdtempSync(path.join(root,'.staging-private-338-')),'previous'));
  }
  function write(file,bytes) {
    const dest = path.join(output,file);
    fs.mkdirSync(path.dirname(dest),{recursive:true});
    fs.writeFileSync(dest,bytes,{flag:'wx'});
  }
  function read(file) {
    const src = path.join(root,file);
    assert.equal(fs.realpathSync(src),src);
    return fs.readFileSync(src);
  }
  for (const file of files) {
    let data = read(file);
    if (file==='member/program-library/index.html') {
      // Rebuild #388's target before applying preview-only asset paths.
      const program=data.toString().replaceAll('Program Library','My Program')
        .replace('data-rva-dock="more"','data-rva-dock="book"');
      assert.equal(hash(program),'44fd19e5f1c760bc435e2e3d9b5d15419af1321a26ab9bc01e5979acc458406a');
      data=program.replaceAll('"/member/navigation/member-dock.', '"/previews/navigation-388/member/navigation/member-dock.')
        .replace('"/member/app/client-home.css','"/previews/navigation-388/member/app/client-home.css');
    }
    if (file.endsWith('.html')) data = data.toString()
      .replace(/https:\/\/cdn\.jsdelivr\.net\/npm\/@supabase\/supabase-js@2\.57\.4\/dist\/umd\/supabase(?:\.min)?\.js/g,'/js/supabase.min.js');
    if (file==='portal/index.html') data = data.replace(
      /<(?:script [^>]*src|link [^>]*href)="([^"?]+)(?:\?[^"]*)?"[^>]*>(?:<\/script>)?/g,(tag,url)=>{
        const asset = path.posix.resolve('/portal',url).slice(1);
        return files.has(asset)||['runtime-config.js','js/supabase.min.js'].includes(asset)?tag:'';
      });
    write(file,data);
  }
  for (const [name,digest] of Object.entries(wins)) {
    const file='previews/wins-import/'+name, data=read(file);
    assert.equal(hash(data),digest);
    write(file,data);
  }
  require('./audit-navigation.cjs')(write,read);
  const sdkIntegrity=isolatedSdk(write,read);
  write('js/supabase.min.js',read('node_modules/@supabase/supabase-js/dist/umd/supabase.js'));
  write('runtime-config.js','window.RVA_PUBLIC_CONFIG='+JSON.stringify(c)+';\n');
  write('_redirects','/ /portal/ 302\n/login /portal/ 302\n');
  write('_headers',"/*\n  Content-Security-Policy: connect-src 'self' "+c.supabaseUrl+" wss://"+project+".supabase.co; form-action 'self'; object-src 'none'; base-uri 'self'; worker-src 'none'\n  X-Robots-Tag: noindex, nofollow, noarchive\n"+
    "/previews/isolated-sdk/*\n  Content-Security-Policy: default-src 'none'; script-src '"+sdkIntegrity+"'; style-src 'self'; img-src 'self'; font-src 'self'; connect-src 'none'\n");
  write('justyn-preview-build.json',JSON.stringify({commit:env.COMMIT_REF,projectRef:project}));
  return {environment:c.environment,projectRef:project,commit:env.COMMIT_REF};
}
module.exports={build};
