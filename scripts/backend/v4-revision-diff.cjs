'use strict';

// Private, offline comparison of an ALREADY authenticated export. The caller
// verifies custody, event MACs, authors, timestamps and full document hashes.
// original/latest and parentDocumentHash are normalized export metadata,
// not additional fields claimed to be returned by the Portal.
const {createHash} = require('node:crypto');
const {isDeepStrictEqual} = require('node:util');
const drivers = [...require('../../config/roadmap-v4-review-source.json').rubrics.drivers];
const slots = ['overall', ...drivers];
const canonical = 'rva-v3-stage2-canonical-20261106-v1';
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const hash = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
function check(condition) {
  if (!condition) throw Error('V4_REVISION_INTEGRITY');
}
function checkDrivers(values) {
  check(values && Object.keys(values).length === 12 && drivers.every(k => Object.hasOwn(values, k)));
}

// portal/v3-founder-review/b4-canonical-edit-contract.js:6, SHA-256
// e4c3bbf6353a24d173608d9986f7f8ccc118d7f86fa5c362c3833c0a7caec885.
// Array lengths come from the original case. Never pad a short export.
function editableFields(doc) {
  check(doc.version === canonical);
  const r = doc.roadmap;
  checkDrivers(r.drivers);
  const fields = [];
  function add(value, ...path) {
    check(typeof value === 'string');
    fields.push({path: ['roadmap', ...path.map(String)], sha256: digest(value)});
  }
  function entries(values) {
    check(Array.isArray(values));
    return values.entries();
  }
  add(r.summary, 'summary');
  for (const key of drivers) {
    const sections = r.drivers[key].sections;
    const base = ['drivers', key, 'sections'];
    for (const field of ['whatYourAnswersSuggest', 'whyThisMatters']) {
      add(sections[field], ...base, field);
    }
    for (const [i, step] of entries(sections.recommendedNextSteps)) {
      add(step, ...base, 'recommendedNextSteps', i);
    }
  }
  for (const name of ['strengths', 'priorities', 'opportunities', 'actions']) {
    for (const [i, item] of entries(r[name] ?? [])) {
      if (name === 'actions') add(item.summary, name, i, 'summary');
      add(item.reason, name, i, 'reason');
    }
  }
  for (const [i, phase] of entries(r.phases ?? [])) {
    add(phase.instruction, 'phases', i, 'instruction');
    for (const [j, item] of entries(phase.focus ?? [])) {
      add(item.action, 'phases', i, 'focus', j, 'action');
    }
  }
  return fields;
}

// founder.js:359–362,418–424,437. A proposal's evidence and reason can
// change independently of its number. Absence is distinct from a zero.
function projection(working) {
  const fields = editableFields(working.document);
  check(Array.isArray(working.scoreProposals));
  const proposed = new Map();
  for (const {key, value, reason, citations} of working.scoreProposals) {
    check(slots.includes(key) && !proposed.has(key) && Number.isFinite(value) && value >= 0 && value <= 100);
    check(typeof reason === 'string' && Array.isArray(citations) && citations.length > 0 &&
      citations.every(c => typeof c === 'string'));
    proposed.set(key, digest({value, reason, citations}));
  }
  for (const key of slots) {
    fields.push({path: ['scoreProposals', key], sha256: proposed.get(key) ?? null});
  }
  return fields;
}

// Adjacent comparisons preserve reversions. The output is private even
// though it excludes identifiers, scores, text, citation values and authors.
function diffV3Revisions({original, latest, revisions, expectedTextFields = 95} = {}) {
  try {
    check(Array.isArray(revisions) && revisions.length > 0);
    const first = revisions[0].saved;
    check(typeof first.report_id === 'string' && first.report_id.length > 0 && hash(first.source_fingerprint));
    check(original.documentHash === first.canonical_binding.document_hash);
    check(Number.isSafeInteger(original.version) && original.version >= 0);
    check(Number.isSafeInteger(expectedTextFields) && expectedTextFields > 0);
    const base = first.canonical_binding;
    check(hash(base.base_document_hash) && typeof base.base_version_id === 'string' && base.base_version_id.length);
    const immutable = first.document.assessment_founder_candidate.original;
    checkDrivers(immutable.scoreModel.assessmentCandidate.drivers);
    const diffs = [];
    let previous, parent = null;
    for (const [i, {saved, parentDocumentHash}] of revisions.entries()) {
      const binding = saved.canonical_binding;
      const candidate = saved.document.assessment_founder_candidate;
      check(parentDocumentHash === parent && hash(binding.document_hash));
      check(Number.isSafeInteger(saved.version) && saved.version === original.version + i);
      check(binding.base_version_id === base.base_version_id && binding.base_document_hash === base.base_document_hash);
      check(saved.report_id === first.report_id && saved.source_fingerprint === first.source_fingerprint);
      check(saved.document.version === canonical && candidate.version === 'rva-b4-assessment-attachment-20261117-v1');
      check(candidate.sourceBinding.reportId === first.report_id &&
        candidate.sourceBinding.retainedFingerprint === first.source_fingerprint &&
        isDeepStrictEqual(candidate.original, immutable));
      const current = projection(candidate.working);
      check(current.length === expectedTextFields + slots.length);
      if (previous) {
        const changes = [];
        for (const [index, {path, sha256}] of current.entries()) {
          const before = previous[index];
          check(isDeepStrictEqual(path, before.path));
          if (before.sha256 !== sha256) {
            changes.push({path, beforeSha256: before.sha256, afterSha256: sha256});
          }
        }
        check(!changes.length || binding.document_hash !== parent);
        diffs.push(changes);
      }
      previous = current;
      parent = binding.document_hash;
    }
    check(parent === latest.documentHash && latest.version === revisions.at(-1).saved.version);
    return diffs;
  } catch {
    throw Error('V4_REVISION_INTEGRITY');
  }
}

module.exports = {diffV3Revisions};
