const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {spawnSync} = require('node:child_process');
const {resolve} = require('../../js/environment.js');

const previewProject = 'ferlxtisjxdvkjkgkqiy';
const supabaseOrigin = 'https://' + previewProject + '.supabase.co';
const planFile = join(__dirname, '../../docs/engineering/scheduling-round12/hosted-acceptance.md');
const previewPattern = /^https:\/\/(?:deploy-preview-[1-9]\d*|[a-f0-9]{24})--revitalizedacademy(?:-staging)?\.netlify\.app$/;
const steps = [
  'PRE-01', 'NET-01', 'NET-02', 'PRE-02', 'RLS-01', 'FOUNDER-01', 'FOUNDER-02',
  'RLS-02', 'BOOK-01', 'CAL-01', 'BOOK-02', 'BOOK-03', 'FOUNDER-03',
  'WORK-01', 'RLS-03', 'CLOSE-01',
];

function validatePlan(plan) {
  const headings = [...plan.matchAll(/^### ([A-Z]+-\d\d) · (.+)$/gm)].map(([, id, title]) => ({id, title}));
  if (headings.map(({id}) => id).join(',') !== steps.join(',')) {
    throw new Error('The checked-in acceptance sequence does not match the preflight');
  }
  for (const {id} of headings) {
    if (!plan.includes('Evidence ' + id)) throw new Error('Expected evidence is missing for ' + id);
  }
  return headings;
}

function validateArgument(origin, head) {
  if (!previewPattern.test(origin)) throw new Error('An exact RVA Netlify Deploy Preview origin is required');
  if (!/^[0-9a-f]{40}$/.test(head)) throw new Error('The candidate commit must be a complete Git SHA');
}

function verifyRuntime(source, origin) {
  const assignment = source.match(/^window\.RVA_PUBLIC_CONFIG = (\{[^\r\n]*\});\s*$/);
  if (!assignment) throw new Error('Preview runtime configuration is missing or unrecognized');
  const sourceConfig = JSON.parse(assignment[1]);
  const error = 'Preview runtime does not bind the requested host to the approved isolated project';
  let config;
  try {
    config = resolve(sourceConfig);
  } catch {
    throw new Error(error);
  }
  if (config.environment !== 'staging' || config.supabaseUrl !== supabaseOrigin ||
      sourceConfig.projectRef !== previewProject || config.paymentMode !== 'synthetic' ||
      !config.allowedOrigins.includes(origin) || !config.allowedOrigins.every((host) => previewPattern.test(host))) {
    throw new Error(error);
  }
}

function get(url) {
  const result = spawnSync('curl', [
    '--proto', '=https', '--silent', '--show-error',
    '--connect-timeout', '8', '--max-time', '12', '--max-filesize', '65536',
    '--write-out', '\n%{http_code}', url,
  ], {encoding: 'utf8', maxBuffer: 96 * 1024});
  if (result.status !== 0) {
    const status = /\b(CONNECT tunnel failed, response \d{3})\b/.exec(result.stderr || '')?.[1];
    throw new Error(`curl ${result.status ?? 'failed'}${status ? ': ' + status : ''}`);
  }
  const separator = result.stdout.lastIndexOf('\n');
  return {body: result.stdout.slice(0, separator), status: Number(result.stdout.slice(separator + 1))};
}

function run(args, {request = get, write = console.log} = {}) {
  const [mode, origin = '', head = ''] = args;
  if (!['--dry-run', '--check-preview'].includes(mode) || args.length !== 3) {
    throw new Error('Usage: node scripts/staging/r12-acceptance.cjs --dry-run|--check-preview PREVIEW_ORIGIN CANDIDATE_SHA');
  }
  validateArgument(origin, head);
  const plan = validatePlan(readFileSync(planFile, 'utf8'));
  write(`PRE-01 PASS plan=${plan.length} steps project=${previewProject} origin=${origin} candidate=${head}`);
  write(plan.map(({id, title}) => `${id} ${title}`).join('\n'));
  if (mode === '--dry-run') {
    write('NET-01 BOUNDARY first outbound request is GET /scheduling-build.json from the exact preview origin; no request or sign-in made');
    return;
  }
  let stage = 'NET-01';
  try {
    const marker = request(origin + '/scheduling-build.json');
    if (marker.status !== 200) throw new Error('preview build marker returned HTTP ' + marker.status);
    const build = JSON.parse(marker.body);
    if (build?.head !== head || build?.projectRef !== previewProject) {
      throw new Error('preview build marker does not match the requested candidate SHA and isolated project');
    }
    const runtime = request(origin + '/runtime-config.js');
    if (runtime.status !== 200) throw new Error('preview runtime returned HTTP ' + runtime.status);
    verifyRuntime(runtime.body, origin);
    write('NET-01 PASS HTTP 200; candidate SHA, staging, exact preview project, declared origin and synthetic payments verified');
    stage = 'NET-02';
    const auth = request(supabaseOrigin + '/auth/v1/health');
    if (auth.status !== 200 && auth.status !== 401) {
      throw new Error('approved Supabase Auth host returned HTTP ' + auth.status);
    }
    write(`NET-02 PASS Supabase Auth host responded HTTP ${auth.status}; continue with PRE-02 before sign-in`);
  } catch (error) {
    if (error instanceof SyntaxError) throw new Error(stage + ' BLOCKED invalid preview JSON');
    throw new Error(stage + ' BLOCKED ' + error.message);
  }
}

if (require.main === module) {
  try {
    run(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
module.exports = {run, verifyRuntime};
