'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {config, deploymentGuard,portalPreview,roundTwoDraft}=require('./staging/config.cjs');
const root=path.resolve(__dirname,'..');
function build(env=process.env,out=path.join(root,'dist')) {
  const review = portalPreview(env);
  const groups = review?.name === 'group-programming';
  const acceptance = review?.review === '402';
  const founderRound = acceptance || review?.review === '397';
  const bundle = acceptance || review?.name === 'basecamp';
  if (!groups && !bundle && review?.name!=='justyn') throw Error('Requires the isolated Justyn preview');
  const c=config(env);
  deploymentGuard(c,env);
  if (c.appOrigin!==(roundTwoDraft(env)?env.DEPLOY_URL:'https://deploy-preview-'+review.review+'--revitalizedacademy.netlify.app')||
      c.supabaseUrl!=='https://ferlxtisjxdvkjkgkqiy.supabase.co'||c.paymentMode!=='synthetic') throw Error('TEST only');
  const files=new Set(require('../config/public-files.json').filter(file=>
    /^(?:portal\/(?:[^/]+\.(?:css|js)|index\.html|manifest\.webmanifest|affiliate-office\/.*\.(css|mjs))|member\/(?:index\.html|onboarding\/onboarding\.(?:css|js))|(?:js|css)\/[^/]+\.(?:css|js)|assets\/images\/revitalized-[\w-]+\.png)$/.test(file)));
  if (groups) files.delete('js/revitalized-data.js');
  files.add('member/profile-preferences.js');
  if (acceptance) {
    files.add('member/onboarding/index.html');
  }
  if (founderRound || groups) {
    files.add('portal/portal-contact-details.js');
    files.add('portal/portal-starting-score.js');
  }
  if (bundle) {
    for (const asset of ['disclaimer.html','member/member-recipes.js','member/member-recipes.css']) files.add(asset);
  }
  const extraFolders=bundle ? ['courses','recipes'] : [];
  if (founderRound || review.review === '343') {
    extraFolders.push('challenges','community','walkthrough-display');
    files.add('member/walkthrough-display/art/back.png');
  }
  for (const folder of groups ? ['app','events','navigation','profile-photo'] : [...extraFolders,'app','intake','events','habits','navigation','nutrition','files','messages','profile-photo','roadmap']) {
    for(const file of fs.readdirSync(path.join(root,'member',folder),{recursive:true})) {
      if(/^[\w./-]+\.(?:css|html|m?js)$/.test(file))files.add('member/'+folder+'/'+file);
    }
  }
  for (const file of ['assets/fonts/noto-sans/noto-sans-latin-wght-normal.woff2','assets/fonts/noto-sans/ofl.txt',
    'health-hope-live.html','js/health-hope-live.js','css/health-hope-live.css','assets/images/justyn-elle-approved-untouched.png',
    'css/review-standard.css','css/dashboard-splash.css','portal/portal-starting-score.js','portal/health-hope-live.html',
    'portal/health-hope-live.css','portal/health-hope-live.js','portal/portal-dashboard-switcher.js','portal/portal-dashboard-switcher.css',
    'portal/affiliate-office/referral-qr.mjs','member/recipe-photography.js','member/share-graphics/health-hope-live-real-photo.png',
    'assets/images/justyn-elle-professional-approved-102.png','portal/manifest.webmanifest','assets/social-share/website.png','assets/social-share/vitality-roadmap.png']) files.add(file);
  if (path.resolve(out)===root) throw Error('Build into a new directory');
  // Some Netlify checkouts retain the prior generated publish folder.
  // Only replace a previous TEST build under this project's default dist path.
  if(fs.existsSync(out)){
    const marker=path.join(out,'justyn-preview-build.json');
    if(out!==path.join(root,'dist')||fs.realpathSync(out)!==out||
        !fs.lstatSync(marker).isFile()||JSON.parse(fs.readFileSync(marker,'utf8')).projectRef!==c.projectRef)
      throw Error('Build into a new directory');
    fs.renameSync(out,fs.mkdtempSync(path.join(root,'.staging-private-338-'))+'/previous');
  }
  function write(file,data) {
    const dest=path.join(out,file);
    fs.mkdirSync(path.dirname(dest),{recursive:true});
    fs.writeFileSync(dest,data);
  }
  for(const file of files){
    const src=path.join(root,file);
    if((file!=='health-hope-live.html'&&file!=='disclaimer.html'&&!/^(assets|css|js|member|portal)\//.test(file))||file.includes('..')||fs.realpathSync(src)!==src) throw Error('Unsafe preview path');
    let data=fs.readFileSync(src);
    if (acceptance && file==='member/onboarding/onboarding.js') {
      data=require(path.join(root,'scripts/profile-reminder.cjs'))(data.toString());
    }
    if(file.endsWith('.html')) data=data.toString()
      .replace(/https:\/\/cdn\.jsdelivr\.net\/npm\/@supabase\/supabase-js@2\.57\.4\/dist\/umd\/supabase(?:\.min)?\.js/g,'/js/supabase.min.js')
      .replace(/<script [^>]*src="https:\/\/cdn\.jsdelivr\.net\/npm\/tus-js-client[^"]+"><\/script>/g,'');
    if(file==='health-hope-live.html') data=data
      .replace('data-hhl-registration="enabled"', 'data-hhl-registration="preview"')
      .replace(/<img src="https:\/\/img\.youtube\.com[^>]+>/g,'');
    // The release archive includes unrelated owner-only Roadmap utilities that
    // are absent from main. Omit missing optional scripts in this preview.
    if(file==='portal/index.html') data=data
      .replace('portal-programs.js?v=182',review.review==='343'?'portal-programs.js?v=round2-20261214':bundle?'portal-programs.js?v=basecamp-342':'portal-programs.js?v=review-20261214')
      .replace('portal-programs.css?v=review-20261214',bundle?'portal-programs.css?v=basecamp-342':'portal-programs.css?v=review-20261214')
      .replace('portal-people-directory.js?v=146','portal-people-directory.js?v=review-20261214')
      .replace(/<(?:script [^>]*src|link [^>]*href)="([^"?]+)(?:\?[^"]*)?"[^>]*>(?:<\/script>)?/g,(tag,url)=>{
      const asset=path.posix.resolve('/portal',url).slice(1);
      return files.has(asset)||['runtime-config.js','js/supabase.min.js'].includes(asset)?tag:'';
    });
    if(file==='portal/affiliate-office/affiliate-api-transport.mjs')data=data.toString().replace("PRODUCTION_ORIGIN = 'https://revitalizedacademy.com'",'PRODUCTION_ORIGIN = '+JSON.stringify(c.appOrigin));
    // These two migrated TEST members have no paid activation. Resolve only the
    // listed membership-specific reads and habit writes against their scoped RPCs.
    if (!groups && founderRound && file === 'member/events/events.js') {
      // Paid TEST users must go through the normal roster and eligibility checks.
      // Preserve the two older walkthrough accounts on their isolated projection.
      data = data.toString()
        .replace("const access = await client.rpc('member_paid_access_allowed');",
          "const paid = await client.rpc('member_paid_access_allowed'); if (paid.error) throw paid.error; const access = paid.data === true ? paid : await client.rpc('justyn_test_member_access');")
        .replace("client.rpc('my_member_events')", "client.rpc(paid.data === true ? 'my_member_events' : 'hhl_test_member_events')");
    } else if(!groups && ['member/walkthrough-display/page.mjs','member/app/client-shell.js','member/courses/catalog.js','member/habits/habits.js','member/events/events.js'].includes(file))data=data.toString()
      .replaceAll("'member_paid_access_allowed'","'justyn_test_member_access'")
      .replaceAll("'get_my_client_dashboard'","'justyn_test_member_dashboard'")
      .replaceAll("'sync_my_habit_checkin'","'review_sync_my_habit_checkin'")
      .replaceAll("'my_member_events'","'hhl_test_member_events'");
    if (groups) {
      // Only accept the preview runtime, including on portal sign-in.
      if (file==='portal/portal.js') data=data.toString().replace(
        /  const productionOrigins = [\s\S]*?    } : null;/,
        '  const binding = environment?.allowedOrigins?.includes(window.location.origin) ? environment : null;');
      if (file==='portal/portal-mfa.js') data=data.toString().replace(
        /  const productionOrigins=[\s\S]*?  const projectUrl=.*?;/,
        '  if (!environment) return;\n  const projectUrl=environment.supabaseUrl;');
      if (data.includes('voalfpxiyznnqfcqcymd.supabase.co')) throw Error('Unexpected production host in '+file);
    }
    write(file,data);
  }
  write('js/supabase.min.js',fs.readFileSync(path.join(root,'node_modules/@supabase/supabase-js/dist/umd/supabase.js')));
  write('runtime-config.js','window.RVA_PUBLIC_CONFIG='+JSON.stringify({...c,...(founderRound || groups ? {hhlClassGroupsPreview:true} : {}),affiliateOfficeEnabled:true,affiliateReferralsEnabled:true})+';\n');
  write('_headers',`/*\n  Content-Security-Policy: connect-src 'self' ${c.supabaseUrl}; form-action 'self'; object-src 'none'; base-uri 'self'; worker-src 'none'\n  X-Robots-Tag: noindex, nofollow, noarchive\n`);
  write('_redirects','/ /portal/ 302\n/login /portal/ 302\n'+
    (acceptance ? '/api/* /.netlify/functions/api/:splat 200\n' : ''));
  write('justyn-preview-build.json',JSON.stringify({commit:env.COMMIT_REF,projectRef:c.projectRef}));
  // The group preview calls the normal authenticated RPCs directly.
  if (groups) return {publicFiles:files.size,project:c.projectRef};
  if (acceptance) {
    const keyFile=path.join(root,'netlify/acceptance-preview-functions/public-key.json');
    fs.writeFileSync(keyFile,`${JSON.stringify(c.supabaseKey)}\n`);
    return {publicFiles:files.size,project:c.projectRef};
  }
  const binding=path.join(root,'netlify/justyn-preview-functions/_shared/binding.mjs');
  fs.mkdirSync(path.dirname(binding),{recursive:true});
  fs.writeFileSync(binding,`export const origin=${JSON.stringify(c.appOrigin)}, project=${JSON.stringify(c.supabaseUrl)}, key=${JSON.stringify(c.supabaseKey)};\n`);
  return {publicFiles:files.size,project:c.projectRef};
}
module.exports={build};
if (require.main === module) {
  const acceptance = process.argv[2] === '--acceptance-corrections';
  if (!acceptance && process.argv[2] !== '--founder-round') console.log(build());
  else {
    const expected = acceptance ? '402' : '397';
    if (portalPreview(process.env)?.review !== expected) throw Error('Requires PR '+expected);
    // The shared dist directory may contain a cached build from another PR.
    const scratch = fs.mkdtempSync(path.join(root, '.staging-private-338-round-'));
    const candidate = path.join(scratch, 'candidate');
    const result = build(process.env, candidate);
    const output = path.join(root, acceptance ? 'acceptance-review-dist' : 'founder-review-dist');
    if (fs.existsSync(output)) {
      if (fs.realpathSync(output) !== output ||
          JSON.parse(fs.readFileSync(path.join(output, 'justyn-preview-build.json'))).projectRef !== result.project)
        throw Error('Unexpected previous review directory');
      fs.renameSync(output, path.join(scratch, 'previous'));
    }
    fs.renameSync(candidate, output);
    console.log(result);
  }
}
