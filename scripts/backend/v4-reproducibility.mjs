// Private operator only. No route, generator, provider call, write or release.
// The operator supplies the pinned original and a dedicated TEST connection.
// The expected scores never enter the runtime or its prompts.
import {readFileSync} from 'node:fs';
import {isDeepStrictEqual} from 'node:util';
import {createHash} from 'node:crypto';
import {architecture} from './v4-openai.cjs';
import {createFounderRuntime, runtimeDigest} from './v4-founder-runtime.cjs';
import {formulaEvidence} from './v4-formula-provenance.cjs';
import {driverValue} from './v4-driver-formulas.cjs';
import {scoreNames} from './v4-test-score-names.cjs';
import {corpus, expectedModel} from './v4-test-corpus-binding.mjs';

const sql = readFileSync(new URL('./v4-reproducibility.sql', import.meta.url), 'utf8');
const slots = new Map(Object.values(formulaEvidence().slots).map(row => [row.key, row]));
const hash = x => typeof x === 'string' && /^[0-9a-f]{64}$/.test(x);
const score = x => Number.isFinite(x) && x >= 0 && x <= 100;
function check(ok) { if (!ok) throw Error('V4_COMPARISON_UNVERIFIED'); }

// An arithmetic bound for the only implemented symptom-screen case (P=0).
// It is never a prediction, an imputed concern or a score for the individual.
function boundary(key) {
  if (!slots.get(key).gaps.includes('reportedConcern')) return null;
  if (key === 'hormone_balancing') {
    const only = driverValue(key, {concern:0});
    return [only, only];
  }
  return [0,100].map(support => driverValue(key, {concern:0,support}));
}

function compareScores(standard, current) {
  check(standard && Object.keys(standard).length === slots.size && slots.size === 13);
  return Object.entries(scoreNames).map(([key,name]) => {
    check(Object.hasOwn(standard,name) && score(standard[name]));
    const reference = standard[name];
    const api = !current ? null : key === 'overall' ? current.overall.value : current.drivers[key].value;
    check(!current || score(api));
    const range = boundary(key);
    return {key,name,reference,api,delta:current ? api - reference : null,
      result:!current ? 'unscored' : api === reference ? 'match' : 'needs_explanation',
      formula:slots.get(key).formula, clearScreenBounds:range,
      outsideBounds:range ? reference < range[0] || reference > range[1] : null};
  });
}

export async function compareFounderTest(options, pin, session) {
  check(options?.mode === 'TEST' && options.project === 'ferlxtisjxdvkjkgkqiy' &&
    typeof options.pool?.query === 'function' && typeof pin?.reportId === 'string' &&
    /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(pin.reportId) &&
    [pin.documentHash,pin.sourceSha256,pin.methodSha256].every(hash));
  const params = [pin.reportId,pin.documentHash,pin.sourceSha256,pin.methodSha256,
    corpus.manifestSha256,corpus.archiveSha256,String(corpus.records)];
  let rows;
  try { ({rows} = await options.pool.query(sql,params)); }
  catch { throw Error('V4_COMPARISON_UNVERIFIED'); }
  check(Array.isArray(rows) && rows.length === 1);
  const {scores,days,reviews,sections,followups,requested,granted,staged,revision,api_hash} = rows[0];
  check([requested,granted,staged].every(v => typeof v === 'boolean') &&
    isDeepStrictEqual(days,Array.from({length:40},(_,i) => i+1)) &&
    isDeepStrictEqual(reviews,[10,20,30,40]) && sections === 12 && followups === 12);
  let saved;
  if (api_hash !== null) {
    // A normalized runtime source digest and the original export hash are
    // different commitments. Pin both from the same authenticated input.
    check(requested && hash(api_hash) && api_hash !== pin.documentHash && hash(pin.runtimeSourceDigest));
    check(hash(pin.calibrationDigest) && pin.calibrationDigest === rows[0].calibration_digest &&
      rows[0].runtime_digest === runtimeDigest());
    saved = await createFounderRuntime({mode:'TEST', pool:options.pool}).read({
      session, reportId:pin.reportId, revision, documentHash:api_hash
    });
    const {sourceDigest, generation} = saved.document;
    check(saved.document.calibrationRef.digest === pin.calibrationDigest &&
      generation?.architectureDigest === createHash('sha256').update(JSON.stringify(architecture())).digest('hex') &&
      sourceDigest === pin.runtimeSourceDigest && generation?.provider === 'openai' &&
      generation.model === expectedModel && hash(generation.responseIdDigest));
  }
  const comparison = compareScores(scores,saved?.document.scores);
  const plan = saved?.coachingPlan;
  return {
    status:!saved ? 'NO_API_DRAFT' : comparison.every(r => r.result === 'match')
      ? 'QUALITY_REVIEW_REQUIRED' : 'DIFFERENCES_REQUIRE_REVIEW',
    batch:'held', memberRelease:'held', requested, granted, staged,
    comparison, scoreParity:saved ? comparison.every(r => r.result === 'match') : null,
    plan:{referenceDays:days.length, referenceReviews:reviews,
      apiDays:plan ? plan.daily?.blocks.flatMap(b => b.days).length ?? 0 : null,
      apiReviews:plan ? plan.reviews.map(r => r.day) : null},
    narrative:{referenceSections:sections, referenceFollowups:followups,
      apiSections:saved ? Object.keys(saved.document.roadmap.drivers).length : null,
      apiFollowups:plan ? Object.keys(plan.daily?.followups ?? {}).length : null,
      review:saved ? 'founder_review_required' : 'unavailable'}
  };
}
