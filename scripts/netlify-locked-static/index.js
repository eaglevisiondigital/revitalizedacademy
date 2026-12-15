'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { verifyInventory } = require('../prepare-release-338.cjs');
const { deploy_id } = require('../../config/release-338-public-files.json');
const root = path.resolve(__dirname, '../..');
let temporary;

exports.onPreBuild = async ({ utils }) => {
  if (process.env.RVA_LOCKED_STATIC_DIR) return;
  const rows = require('../../config/release-338-inventory.json');
  const inventory = verifyInventory(rows.map(([file, size, sha]) => ({ path: '/' + file, size, sha })));
  const origin = 'https://' + deploy_id + '--revitalizedacademy.netlify.app';
  temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'rva-locked-'));
  const failures = [];
  async function restore([file, { size, hash }]) {
    const matches = bytes => bytes.length === size && createHash('sha1').update(bytes).digest('hex') === hash;
    const source = path.join(root, file);
    let bytes = fs.existsSync(source) && fs.realpathSync(source) === source && fs.statSync(source).size === size
      ? fs.readFileSync(source) : null;
    if (!bytes || !matches(bytes)) {
      const response = await fetch(origin + '/' + file, { signal: AbortSignal.timeout(30000) });
      bytes = Buffer.from(await response.arrayBuffer());
      if (!response.ok || !matches(bytes)) {
        failures.push(file + ' ' + response.status + ' ' + (bytes.length-size));
        return;
      }
    }
    const target = path.join(temporary, file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, bytes, { flag: 'wx' });
  }
  const files = [...inventory];
  for (let i = 0; i < files.length; i += 8) {
    await Promise.all(files.slice(i, i + 8).map(restore));
  }
  if (failures.length) throw Error(failures.length + ' pinned input mismatches: ' + failures.join(', '));
  const summary = `Verified ${inventory.size} static inputs from deploy ${deploy_id}`;
  console.log(summary);
  utils.status.show({ summary });
  process.env.RVA_LOCKED_STATIC_DIR = temporary;
};

exports.onEnd = () => {
  if (temporary) fs.rmSync(temporary, { recursive: true, force: true });
};
