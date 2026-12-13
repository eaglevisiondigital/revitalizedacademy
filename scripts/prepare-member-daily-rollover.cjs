#!/usr/bin/env node
'use strict';

// The member routes are served from locked Netlify deploy 6b1dbe70b4c82cfb6f28643c.
// Only emit an overlay. Never deploy this folder on its own.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const { Script } = require('node:vm');

const root = path.resolve(__dirname, '..');
const hashes = {
  'member/app/index.html': '974bc87eddc9f4734a1102b840bc1b8e2f3e614e61ea7afab57e74452f924112',
  'member/app/client-shell.js': '5efab5d98042b45e11932713106de5a83ef35487f7791a5f15747053ec3c9553',
  'member/app/health-mission.js': '07cf2b68cab068821a4bc94e861952f94f8dd29204d30cb097f68c0065941e25',
  'member/habits/index.html': 'de272f0d0533214ddde232f423d0870929f62b4a5af1c3fc7f59e3f9ccdfb80f',
  'member/habits/habits.js': 'e9f23fa7793df36fa59a443d5207d0babb4aaefd3928bf4d961afacdd7ae5c62',
};
const sha = data => createHash('sha256').update(data).digest('hex');
function prepare(input, output) {
  input = fs.realpathSync(input);
  output = path.resolve(output);
  if (fs.existsSync(output) || output.startsWith(input + path.sep) ||
      fs.realpathSync(path.dirname(output)) !== path.dirname(output)) {
    throw Error('Choose a new overlay directory outside the locked source');
  }
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'member-rollover-'));
  try {
    for (const [file, hash] of Object.entries(hashes)) {
      const src = path.join(input, file);
      if (fs.realpathSync(src) !== src || !fs.statSync(src).isFile() || sha(fs.readFileSync(src)) !== hash) {
        throw Error('Reconcile changed serving file before applying rollover to ' + file);
      }
      fs.mkdirSync(path.join(temp, path.dirname(file)), { recursive: true });
      fs.copyFileSync(src, path.join(temp, file));
    }
    execFileSync('git', ['apply', '--no-index', '--whitespace=error',
      path.join(root, 'config/member-daily-rollover/serving.patch')], { cwd: temp });
    const day = fs.readFileSync(path.join(root, 'member/member-day.js'), 'utf8');
    for (const file of Object.keys(hashes).filter(name => name.endsWith('.js'))) {
      const script = path.join(temp, file);
      const html = path.join(path.dirname(script), 'index.html');
      let source = fs.readFileSync(script, 'utf8');
      if (!file.endsWith('health-mission.js')) source = day + '\n' + source;
      new Script(source, { filename: file });
      fs.writeFileSync(script, source);
      const page = fs.readFileSync(html, 'utf8');
      const refs = page.match(/src="[^"]+\.js(?:\?v=[^"]+)?"/g)?.filter(ref => ref.split(/[?"]/)[1] === '/' + file);
      if (refs?.length !== 1) throw Error('Expected one script reference for ' + file);
      fs.writeFileSync(html, page.replace(refs[0], 'src="/' + file + '?v=' + sha(source).slice(0, 16) + '"'));
    }
    const results = {};
    for (const file of Object.keys(hashes)) {
      const digest = sha(fs.readFileSync(path.join(temp, file)));
      if (digest === hashes[file]) throw Error('Missing change for ' + file);
      results[file] = digest;
    }
    fs.mkdirSync(output);
    for (const file of Object.keys(hashes)) {
      fs.mkdirSync(path.join(output, path.dirname(file)), { recursive: true });
      fs.copyFileSync(path.join(temp, file), path.join(output, file));
    }
    return results;
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
}
if (require.main === module) {
  if (process.argv.length !== 4) throw Error('Expected locked static directory and new overlay directory');
  console.log(JSON.stringify(prepare(process.argv[2], process.argv[3]), null, 2));
}
module.exports = { prepare };
