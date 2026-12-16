#!/usr/bin/env node
'use strict';

// Offline only. Pass the original portal/v3-founder-review/founder.js bytes.
// Hash the entire asset before parsing its literal JSON. Never execute it or
// copy the discovery identities, credentials, gateway address or report data.
const {createHash} = require('node:crypto');
const {readFileSync, realpathSync, statSync} = require('node:fs');
const {resolve} = require('node:path');

const FOUNDER_SHA256 = '34451feb53f93a221fb41a0ec39d7fcdb3f5ce367b00f7f146507da9359fa1d4';
const PINS_SHA256 = 'f2d0210f544711ccd4ff400ed22739556d023bdb32c7539a7d759dfe427aa399';
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

// Detached checks can use the receipt's original path/digest pairs. Verify
// the complete embedded map before treating any path as a local input.
function inspectSourcePins(sourcePins, {repoRoot = resolve(__dirname, '../..')} = {}) {
  const entries = Object.entries(sourcePins);
  if (sha256(JSON.stringify(Object.fromEntries(entries))) !== PINS_SHA256) {
    throw Error('V4_SOURCE_PIN_SET_MISMATCH');
  }
  let root;
  try {
    root = realpathSync(repoRoot);
    if (!statSync(root).isDirectory()) throw Error();
  } catch {
    throw Error('V4_SOURCE_ROOT_UNREADABLE');
  }
  return entries.map(([path, expectedSha256]) => {
    const file = resolve(root, path);
    let status;
    try {
      if (realpathSync(file) !== file || !statSync(file).isFile()) throw Error('V4_SOURCE_PATH_INVALID');
      status = sha256(readFileSync(file)) === expectedSha256 ? 'matched' : 'mismatch';
    } catch (error) {
      if (error.code !== 'ENOENT') throw Error('V4_SOURCE_PIN_UNREADABLE');
      status = 'missing';
    }
    return {path, expectedSha256, status};
  });
}

function verifyReviewSource(bufferOrPath, options) {
  let bytes;
  if (Buffer.isBuffer(bufferOrPath)) {
    bytes = Buffer.from(bufferOrPath);
  } else {
    try {
      if (typeof bufferOrPath !== 'string' || !statSync(bufferOrPath).isFile()) throw Error();
      bytes = readFileSync(bufferOrPath);
    } catch {
      throw Error('V4_REVIEW_SOURCE_UNREADABLE');
    }
  }
  if (sha256(bytes) !== FOUNDER_SHA256) throw Error('V4_REVIEW_SOURCE_HASH_MISMATCH');
  const lines = bytes.toString('utf8').split('\n');
  function literal(name) {
    const prefix = 'const ' + name + '=';
    const index = lines.findIndex(line => line.trimStart().startsWith(prefix));
    const raw = lines[index].trim().slice(prefix.length, -1);
    return {line: index + 1, sha256: sha256(raw), value: JSON.parse(raw)};
  }
  const policy = literal('assessmentCandidatePolicy');
  const {version, methodId, status, sourcePins} = policy.value;
  const rubrics = literal('numericalResolutionRubrics');
  const {rubricVersion} = literal('factualSchema').value;
  const drivers = rubrics.value.map(item => item.key);
  const guardLines = lines.flatMap((line, i) =>
    line.includes('rows.length>3') && line.includes('integrated-review-v1') ? [i + 1] : []);
  if (guardLines.length !== 2 || drivers.length !== 12 || new Set(drivers).size !== 12 ||
      !rubrics.value.every(item => item.status === 'PROPOSED_NOT_APPROVED') ||
      !lines.some(line => line.includes('q.calculatedDriverCount!==12||q.overallCalculated!==true')) ||
      !lines.some(line => line.includes("r.decision==='adopt'") && line.includes('.length===2'))) {
    throw Error('V4_REVIEW_SOURCE_CONTRACT_MISMATCH');
  }
  // The two caps are checks on list responses. They do not prove backend
  // capacity, active grants, a saved version, or adoption by either Founder.
  return {
    schema: 'rva-v4-review-source-v1',
    founderSha256: FOUNDER_SHA256,
    policy: {line: policy.line, sha256: policy.sha256, version, methodId, status},
    rubrics: {line: rubrics.line, sha256: rubrics.sha256, version: rubricVersion,
      status: rubrics.value[0].status, drivers},
    sourcePins: inspectSourcePins(sourcePins, options),
    integratedList: {family: 'integrated-review-v1', maxRows: 3, guardLines},
    approval: {driversRequired: 12, overallRequired: true, methodAdoptionsRequired: 2, verified: false}
  };
}

module.exports = {FOUNDER_SHA256, inspectSourcePins, verifyReviewSource};

if (require.main === module) {
  try {
    if (process.argv.length !== 3) throw Error('Usage: node scripts/backend/v4-review-source.cjs <founder.js>');
    console.log(JSON.stringify(verifyReviewSource(process.argv[2]), null, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
