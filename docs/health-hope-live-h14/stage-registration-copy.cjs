const { createHash } = require('node:crypto');
const { readFileSync, writeFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { TextDecoder } = require('node:util');

const before = 'Choose an upcoming session.';
const after = 'Register for the next Thursday session.';

function digest(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

function stageRegistrationCopy(input, expectedDigest, output) {
  if (resolve(input) === resolve(output)) {
    throw new Error('Use a new output path to keep the baseline intact.');
  }
  const baseline = readFileSync(input);
  const baselineDigest = digest(baseline);
  if (baselineDigest !== expectedDigest) {
    throw new Error('Input SHA-256 differs from the reviewed deploy baseline.');
  }
  const html = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(baseline);
  const index = html.indexOf(before);
  if (index < 0 || html.indexOf(before, index + before.length) !== -1) {
    throw new Error('Expected one occurrence of the exact item 4 intro sentence.');
  }
  const staged = Buffer.from(html.slice(0, index) + after + html.slice(index + before.length));
  writeFileSync(output, staged, { flag: 'wx' });
  return { before, after, baselineSha256: baselineDigest, candidateSha256: digest(staged) };
}

if (require.main === module) {
  const [input, expectedDigest, output] = process.argv.slice(2);
  if (!input || !/^[a-f0-9]{64}$/.test(expectedDigest ?? '') || !output) {
    process.stderr.write('Usage: node stage-registration-copy.cjs <input-html> <baseline-sha256> <new-output-html>\n');
    process.exitCode = 1;
  } else {
    try {
      console.log(JSON.stringify(stageRegistrationCopy(input, expectedDigest, output), null, 2));
    } catch (error) {
      process.stderr.write(error.message + '\n');
      process.exitCode = 1;
    }
  }
}

module.exports = { stageRegistrationCopy };
