'use strict';

// CSS overlay for archive 6b1caeb7dbc033ccddb7f46e, following
// prepare-program-assignment.cjs. Never publish this directory by itself.
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');

const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const styles = [
  ['member/navigation/member-dock.css', '33c0b1b5e952663d183b375e1d9bfe2a976baf4c864567877b085abb994ffc38', 'shell.css', 'sections.css'],
  ['member/intake/intake.css', '67cb07ca5afd2250f2078326f3bc38f7fb0a22055ed40cda50c2f4cb31e5f87b', 'profile.css'],
];
function standard(name) {
  return fs.readFileSync(path.join(__dirname, '../member/standard', name), 'utf8');
}

function prepare(source, output) {
  source = fs.realpathSync(source);
  output = path.resolve(output);
  if (fs.existsSync(output) || output.startsWith(source + path.sep) ||
      fs.realpathSync(path.dirname(output)) !== path.dirname(output)) {
    throw Error('Choose a new directory outside the source tree');
  }
  const logo = path.join(source, 'assets/images/revitalized-logo-dark-approved-v69.png');
  if (fs.realpathSync(logo) !== logo ||
      digest(fs.readFileSync(logo)) !== '697a3a619acf70c55b48d078c1273562848519176cddf466e1b2330e36e68710') {
    throw Error('Expected the approved 945 × 285 dark header logo');
  }
  const field = standard('field.css');
  const candidate = styles.map(([file, expected, ...parts]) => {
    const input = path.join(source, file);
    if (fs.realpathSync(input) !== input || !fs.statSync(input).isFile()) throw Error('Invalid input ' + file);
    const original = fs.readFileSync(input);
    if (digest(original) !== expected) throw Error('Reconcile changed member stylesheet ' + file);
    return [file, [original, field, ...parts.map(standard)].join('\n')];
  });
  fs.mkdirSync(output);
  return Object.fromEntries(candidate.map(([file, css]) => {
    const target = path.join(output, file);
    fs.mkdirSync(path.dirname(target), {recursive: true});
    fs.writeFileSync(target, css, {flag: 'wx'});
    const hash = digest(css);
    if (digest(fs.readFileSync(target)) !== hash) throw Error('Output mismatch ' + file);
    return [file, hash];
  }));
}

if (require.main === module) {
  if (process.argv.length !== 4) throw Error('Usage: node scripts/prepare-member-standard.cjs STATIC_SOURCE NEW_OVERLAY');
  console.log(JSON.stringify(prepare(...process.argv.slice(2)), null, 2));
}
module.exports = { prepare };
