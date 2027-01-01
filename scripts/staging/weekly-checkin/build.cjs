'use strict';

// From the repository root with RVA_R12_PREVIEW_PUBLISHABLE_KEY set:
// node scripts/staging/weekly-checkin/build.cjs "$(git rev-parse HEAD)" http://127.0.0.1:4197 dist
// python3 -m http.server 4197 --bind 127.0.0.1 --directory dist
// For an unpublished Netlify draft, supply its immutable origin or "draft" in
// place of the loopback origin. This command only builds static files.
const fs = require('node:fs');
const path = require('node:path');
const { resolve } = require('../../../js/environment.js');
const root = path.resolve(__dirname, '../../..');
const projectRef = 'ferlxtisjxdvkjkgkqiy';
const supabaseUrl = 'https://' + projectRef + '.supabase.co';
const draftOrigin = /^https:\/\/[a-f0-9]{24}--revitalizedacademy\.netlify\.app$/;
const review = 'https://deploy-preview-393--revitalizedacademy.netlify.app';
const progressReview = 'https://deploy-preview-420--revitalizedacademy.netlify.app';
const founderReview = 'https://deploy-preview-470--revitalizedacademy.netlify.app';
const loopback = /^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}$/;
const sdk = 'node_modules/@supabase/supabase-js/dist/umd/supabase.js';
const policy = `default-src 'self'; connect-src 'self' ${supabaseUrl}; img-src 'self' data: blob: ${supabaseUrl}; style-src 'self' 'unsafe-inline'; form-action 'self'; object-src 'none'; base-uri 'self'; worker-src 'none'`;

function runtimeConfig(origin, publishableKey, immutable, winsReview) {
  const reviewOrigin = [review, progressReview, founderReview].includes(origin) ||
    (winsReview && immutable && /^https:\/\/deploy-preview-[1-9]\d*--revitalizedacademy\.netlify\.app$/.test(origin));
  if (typeof origin !== 'string' || !(reviewOrigin || origin === 'draft' || draftOrigin.test(origin) || loopback.test(origin))) {
    throw Error('Use an immutable RVA draft or a loopback preview');
  }
  if (typeof publishableKey !== 'string' || !/^sb_publishable_[A-Za-z0-9_-]+$/.test(publishableKey)) {
    throw Error('A TEST publishable key is required');
  }
  const config = {
    environment: loopback.test(origin) ? 'local' : 'staging',
    supabaseUrl, supabaseKey: publishableKey, paymentMode: 'synthetic'
  };
  if (origin !== 'draft') resolve({ ...config, appOrigin: origin });
  // Leave a truthy invalid binding on mismatch to suppress legacy portal fallbacks.
  if (immutable && (!reviewOrigin || !draftOrigin.test(immutable))) throw Error('Invalid immutable origin');
  const allowed = immutable ? `${JSON.stringify([origin, immutable])}.includes(location.origin)`
    : origin === 'draft' ? `${draftOrigin}.test(location.origin)` : `location.origin === ${JSON.stringify(origin)}`;
  return `window.RVA_PUBLIC_CONFIG = {};
if (!(${allowed})) throw Error('Incorrect RVA preview origin');
window.RVA_PUBLIC_CONFIG = { ...${JSON.stringify(config)}, appOrigin: location.origin };
`;
}

function publicFiles(memberOnly) {
  const files = new Set(memberOnly ? [] : require('../../../config/public-files.json').filter(file =>
    /^portal\/(?:[\w-]+\.(?:css|js)|index\.html|affiliate-office\/shell\.css)$/.test(file)));
  if (memberOnly) {
    for (const file of ['index.html', 'intake.css', 'intake.js', 'questions.js', 'health-questions.js', 'health-guide.js']) {
      files.add('member/intake/' + file);
    }
  } else {
    files.add('portal/manifest.webmanifest');
    files.add('js/exercise-picker.js');
    for (const file of ['index.html', 'route.js', 'client-roadmap.js', 'client-roadmap.css']) {
      files.add('member/roadmap/' + file);
    }
  }
  for (const file of [
    'js/personal-wins.js', 'css/personal-wins.css',
    'js/environment.js', 'js/roadmap-copy.js', 'js/foundations-pricing.js', 'css/dashboard-splash.css', 'css/review-standard.css',
    'assets/images/revitalized-icon-approved.png', 'assets/images/revitalized-logo-dark-approved-v69.png',
    'assets/images/revitalized-logo-light-approved.png', 'assets/fonts/noto-sans/ofl.txt',
    'member/index.html', 'member/onboarding/onboarding.css', 'member/onboarding/onboarding.js',
    'member/navigation/member-dock.css', 'member/navigation/member-dock.js', 'member/navigation/local-day.js', 'member/profile-photo/profile-photo.js',
    'member/profile-preferences.js', 'member/app/index.html', 'member/progress/index.html', 'member/progress/page.js', 'member/progress/page.css',
    'member/workouts/fitness.js', 'member/workouts/fitness.css',
    'member/nutrition/bowel-logging.js', 'member/progress/progress.js', 'member/progress/progress.css',
    'member/progress/weekly-checkin.css', 'member/progress/biometrics.css'
  ]) files.add(file);
  for (const name of fs.readdirSync(path.join(root, 'member/app'))) {
    if (/^[\w-]+\.(css|js)$/.test(name)) files.add('member/app/' + name);
  }
  for (const name of fs.readdirSync(path.join(root, 'assets/fonts/noto-sans'))) {
    if (/^noto-sans-[a-z-]+\.woff2$/.test(name)) files.add('assets/fonts/noto-sans/' + name);
  }
  return files;
}

function html(file, source, files) {
  let page = source.replace(/https:\/\/cdn\.jsdelivr\.net\/npm\/@supabase\/supabase-js@2\.57\.4\/dist\/umd\/supabase(?:\.min)?\.js/g, '/js/supabase.min.js');
  if (file === 'member/intake/index.html') {
    page = page.replace('/portal/vitality-question-catalog.js', '/js/vitality-question-catalog.js')
      .replace('</head>', '<link rel="icon" href="/assets/images/revitalized-icon-approved.png">\n</head>');
  }
  // The full portal references archive-only owner tooling and external upload libraries.
  if (file === 'portal/index.html') {
    page = page.replace(/<(?:script [^>]*src|link [^>]*href)="([^"?]+)(?:\?[^"]*)?"[^>]*>(?:<\/script>)?/g, (tag, url) => {
      const asset = path.posix.resolve('/portal', url).slice(1);
      return files.has(asset) || ['runtime-config.js', 'js/supabase.min.js'].includes(asset) ? tag : '';
    });
  }
  if (!page.includes('/js/supabase.min.js') || !page.includes('/runtime-config.js') || !page.includes('/js/environment.js')) {
    throw Error('Missing TEST runtime dependencies in ' + file);
  }
  return page.replace('<head>', `<head>\n<meta http-equiv="Content-Security-Policy" content="${policy}">`);
}

function build({ commit, publishableKey, origin, immutable }, out, winsReview = false) {
  if (typeof commit !== 'string' || !/^[a-f0-9]{40}$/.test(commit)) throw Error('Expected a full commit SHA');
  const runtime = runtimeConfig(origin, publishableKey, immutable, winsReview);
  const memberOnly = origin === progressReview;
  const files = publicFiles(memberOnly);
  if (winsReview) {
    for (const asset of [
      'coaching/index.html', 'coaching/coaching.css', 'coaching/coaching.js', 'messages/links.js',
      'community/index.html', 'community/board.css', 'community/page.mjs', 'community/feed-groups.mjs',
      'community/actions.mjs', 'community/challenges.css', 'community/challenges.mjs', 'community/sample-challenge.mjs',
      'walkthrough-display/page.mjs', 'walkthrough-display/page.css', 'walkthrough-display/art/back.png',
    ]) files.add('member/' + asset);
  }
  const queue = 'portal/v3-founder-review/';
  if (origin === founderReview) {
    for (const name of ['workspace.css','vitality-roadmap-view.js','v3-numeric-review.js','founder.js']) {
      files.add(queue + name);
    }
  }
  const target = path.resolve(out);
  if (fs.existsSync(target)) throw Error('Build into a fresh output directory');
  fs.mkdirSync(target);
  function write(file, data) {
    const dest = path.join(target, file);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, data, { flag: 'wx' });
  }
  function read(file) {
    const src = path.join(root, file);
    if (fs.realpathSync(src) !== src || !fs.lstatSync(src).isFile()) throw Error('Unsafe preview source ' + file);
    return fs.readFileSync(src);
  }
  for (const file of files) {
    const source = file === queue + 'founder.js'
      ? require('../../founder-queue.cjs').compose(read('scripts/staging/founder-queue/founder.source').toString(), { preview:true })
      : read(file);
    write(file, file.endsWith('.html') ? html(file, source.toString(), files) : source);
  }
  // Intake shares a public question catalog. Keep the staff portal out of the member preview.
  if (memberOnly) write('js/vitality-question-catalog.js', read('portal/vitality-question-catalog.js'));
  write('js/supabase.min.js', read(sdk));
  write('runtime-config.js', runtime);
  const title = winsReview ? 'RVA personal wins · TEST' : memberOnly ? 'RVA member progress · TEST' : 'RVA weekly check-in · TEST';
  write('index.html', html('index.html', `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow,noarchive"><meta name="referrer" content="no-referrer">
<title>${title}</title>
<script src="/runtime-config.js"></script><script src="/js/environment.js"></script>
<script src="/js/supabase.min.js"></script>
<style>body{margin:4rem auto;padding:0 1rem;max-width:38rem;color:#073d27;font:1rem/1.6 system-ui}a{display:block;padding:.6rem 0;color:inherit}</style>
</head><body><main><h1>${title}</h1>
<a href="/member/">Member sign-in</a><a href="/member/app/">Member Home</a>
${winsReview ? '<a href="/member/coaching/">Your Coaching Journey</a><a href="/member/community/?tab=wins">Wins feed</a>' : ''}
${memberOnly ? '<a href="/member/progress/?section=program">My Program progress</a>'
    : '<a href="/member/roadmap/">Vitality Roadmap</a><a href="/member/progress/">Biometrics</a><a href="/member/progress/?section=program">My Program progress</a><a href="/portal/">Coach portal</a>'}
</main></body></html>\n`, files));
  write('_headers', `/*\n  Content-Security-Policy: ${policy}; frame-ancestors 'none'\n  X-Robots-Tag: noindex, nofollow, noarchive\n  Cache-Control: no-store\n`);
  const receipt = { commit, projectRef };
  write('weekly-build.json', JSON.stringify(receipt) + '\n');
  return receipt;
}

function buildReview(env, out) {
  const progress = env.REVIEW_ID === '420';
  const founder = env.REVIEW_ID === '470';
  const winsBranch = 'codex/personal-wins-coaching';
  const wins = [env.HEAD, env.BRANCH].includes(winsBranch);
  const fixed = ['393', '420', '470'].includes(env.REVIEW_ID);
  const validReview = wins ? !fixed && /^[1-9]\d*$/.test(env.REVIEW_ID) && /^[a-f0-9]{24}$/.test(env.DEPLOY_ID) : fixed;
  const origin = wins ? 'https://deploy-preview-' + env.REVIEW_ID + '--revitalizedacademy.netlify.app'
    : founder ? founderReview : progress ? progressReview : review;
  const refs = wins ? [winsBranch] : founder ? ['codex/rva-founder-items-20261228', 'pull/470/head', 'refs/pull/470/head']
    : progress ? ['codex/rva-bowel-history-20261221', 'pull/420/head', 'refs/pull/420/head']
    : ['codex/rva-weekly-checkin-20261217', 'pull/393/head', 'refs/pull/393/head'];
  if (env.NETLIFY !== 'true' || env.CONTEXT !== 'deploy-preview' || !validReview ||
      env.SITE_ID !== 'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06' || env.DEPLOY_PRIME_URL !== origin ||
      ![env.HEAD, env.BRANCH].some(ref => refs.includes(ref)) || !draftOrigin.test(env.DEPLOY_URL) ||
      (env.DEPLOY_ID && env.DEPLOY_URL !== 'https://' + env.DEPLOY_ID + '--revitalizedacademy.netlify.app')) {
    throw Error('Requires the isolated RVA Progress deploy preview');
  }
  return build({ commit: env.COMMIT_REF, publishableKey: env.RVA_R12_PREVIEW_PUBLISHABLE_KEY,
    origin, immutable: env.DEPLOY_URL }, out, wins);
}

module.exports = { build, buildReview };
if (require.main === module) {
  if (process.argv[2] === '--review') {
    // Never publish a reused checkout's dist or mix in an earlier snapshot.
    const fresh = fs.mkdtempSync(path.join(root, '.staging-private-338-weekly-'));
    const output = path.join(root, 'weekly-review-dist');
    const receipt = buildReview(process.env, path.join(fresh, 'dist'));
    if (fs.existsSync(output)) {
      if (fs.realpathSync(output) !== output ||
          JSON.parse(fs.readFileSync(path.join(output, 'weekly-build.json'), 'utf8')).projectRef !== projectRef) {
        throw Error('Unexpected previous preview directory');
      }
      fs.renameSync(output, path.join(fresh, 'previous'));
    }
    fs.renameSync(path.join(fresh, 'dist'), output);
    console.log(receipt);
    return;
  }
  const [, , commit, origin, out] = process.argv;
  if (!out) throw Error('Usage: node scripts/staging/weekly-checkin/build.cjs COMMIT ORIGIN FRESH_DIRECTORY');
  console.log(build({ commit, origin, publishableKey: process.env.RVA_R12_PREVIEW_PUBLISHABLE_KEY }, out));
}
