const fs = require('node:fs');
const path = require('node:path');
const { config, deploymentGuard, schedulingAcceptanceBranch } = require('./staging/config.cjs');

const root = path.resolve(__dirname, '..');
const projectRef = 'ferlxtisjxdvkjkgkqiy';
const pages = new Set(['index.html', 'portal/index.html', 'portal/scheduling.html']);
const landingAssets = [
  'assets/data/social-proof-mini.json',
  'assets/images/vitality-roadmap-results-sample-v2.svg',
  'css/social-proof-mini.css',
  'css/vitality-report-preview.css',
  'js/social-proof-mini.js',
  'js/vitality-report-preview.js',
];

function build(env = process.env, output = path.join(root, 'preview-dist')) {
  const head = env.HEAD || env.BRANCH;
  const round12Preview = head === 'codex/rva-r12-6' && env.REVIEW_ID === '160';
  const acceptancePreview = head === schedulingAcceptanceBranch && env.REVIEW_ID !== '160' &&
    /^[1-9]\d*$/.test(env.REVIEW_ID || '');
  if (!env.NETLIFY || env.CONTEXT !== 'deploy-preview' || (!round12Preview && !acceptancePreview) ||
      !env.DEPLOY_URL || !/^[a-f0-9]{40}$/.test(env.COMMIT_REF || '')) {
    throw Error('Scheduling previews require the approved Round 12 or CL-20 Deploy Preview context and immutable URL');
  }
  const runtime = config(env);
  deploymentGuard(runtime, env);
  if (runtime.projectRef !== projectRef || runtime.paymentMode !== 'synthetic') {
    throw Error('Scheduling preview requires the isolated preview project and synthetic payments');
  }
  if (path.resolve(output) === root) throw Error('Cannot publish the repository root');

  const manifest = require('../config/production-public-files.json');
  const files = new Set([...landingAssets, ...manifest.filter(file => pages.has(file) ||
    (/^(assets|css|js|portal)\//.test(file) && !file.endsWith('.html')))]);
  const policy = `connect-src 'self' ${runtime.supabaseUrl} wss://${projectRef}.supabase.co; form-action 'self'; object-src 'none'; base-uri 'self'; worker-src 'none'`;
  const runtimeScripts = [
    '<script src="/runtime-config.js"></script>',
    '<script src="/js/environment.js"></script>',
  ];
  const headContent = [
    `<meta http-equiv="Content-Security-Policy" content="${policy}">`,
    ...runtimeScripts,
  ].join('\n');

  fs.rmSync(output, { recursive: true, force: true });
  fs.mkdirSync(output, { recursive: true });
  for (const file of files) {
    if (file.includes('..') || !/^[a-zA-Z0-9._/-]+$/.test(file)) throw Error(`Unsafe public path: ${file}`);
    const source = path.join(root, file);
    if (!fs.lstatSync(source).isFile()) throw Error(`Invalid public source: ${file}`);
    const target = path.join(output, file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    if (pages.has(file)) {
      let html = fs.readFileSync(source, 'utf8');
      for (const script of runtimeScripts) html = html.replace(script + '\n', '');
      html = html.replace(/<head([^>]*)>/i, `<head$1>\n${headContent}`);
      if (file === 'index.html') {
        html = html.replace('</header>', `</header>
 <nav aria-label="Scheduling preview" style="padding: 12px 28px; text-align: center">
  <a class="btn btn-primary" href="/portal/scheduling.html">Scheduling sign in</a>
 </nav>`);
      }
      fs.writeFileSync(target, html);
    } else {
      fs.copyFileSync(source, target);
    }
  }
  fs.writeFileSync(path.join(output, '_headers'), `/*\n  Content-Security-Policy: ${policy}\n  X-Robots-Tag: noindex, nofollow, noarchive\n`);
  fs.writeFileSync(path.join(output, 'runtime-config.js'), `window.RVA_PUBLIC_CONFIG = ${JSON.stringify(runtime)};\n`);
  fs.writeFileSync(path.join(output, 'scheduling-build.json'), JSON.stringify({ head: env.COMMIT_REF, projectRef }) + '\n');
  return { files: files.size + 3, projectRef };
}

if (require.main === module) console.log(build());
module.exports = { build };
