'use strict';

// Exercise the hosted asset path in a private temporary directory. Only dist
// is published by this preview. Record counts and the digest, never assets.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { preparePublic } = require('../prepare-release-338.cjs');
const sha = value => createHash('sha256').update(value).digest('hex');

exports.onPreBuild = async ({ utils }) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rva-verify-'));
  try {
    await require('../prepare-repdb.cjs').prepare();
    const output = path.join(tmp, 'proof');
    const receipt = await preparePublic({ source: path.join(tmp, 'locked'), output });
    const dir = path.join(output, 'public');
    const rows = fs.readdirSync(dir, {recursive:true}).sort().filter(f=>fs.statSync(path.join(dir,f)).isFile()).map(f=>{
      const bytes=fs.readFileSync(path.join(dir,f));
      return [f, bytes.length, sha(bytes)];
    });
    const hash=sha(JSON.stringify(rows));
    const summary = `Hosted static build: ${receipt.candidate_files} files, ${receipt.packaged.length} reviewed. Inventory SHA256 ${hash}`;
    if (hash !== '346edbb813a15feecb2e7b9063483e2d1393ce10da664a192a65f15ee706f73c') throw Error(summary);
    console.log(summary);
    utils.status.show({summary});
  } finally {
    fs.rmSync(tmp, {recursive:true, force:true});
  }
};
