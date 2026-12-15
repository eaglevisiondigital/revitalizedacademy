'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { verifyInventory } = require('../prepare-release-338.cjs');
const { deploy_id } = require('../../config/release-338-public-files.json');
const root = path.resolve(__dirname, '../..');
let temporary;

exports.onPreBuild = async ({ constants, utils }) => {
  if (process.env.RVA_LOCKED_STATIC_DIR) return;
  const token = constants.NETLIFY_API_TOKEN;
  if (!token) throw Error('A Netlify build token or RVA_LOCKED_STATIC_DIR is required');

  // Read only the pinned deploy. Do not expose the build token to the site.
  async function get(file) {
    const url = 'https://api.netlify.com/api/v1/deploys/' + deploy_id + '/files';
    const headers = { Authorization: 'Bearer ' + token };
    if (file) headers['Content-Type'] = 'application/vnd.bitballoon.v1.raw';
    const suffix = file ? '/' + file.split('/').map(encodeURIComponent).join('/') : '';
    const response = await fetch(url + suffix, { headers, redirect: 'error', signal: AbortSignal.timeout(30000) });
    if (!response.ok) throw Error(`Pinned deploy ${deploy_id} / ${file || 'inventory'} returned HTTP ${response.status}`);
    return file ? Buffer.from(await response.arrayBuffer()) : response.json();
  }

  // Verify the full path/size/hash pin before using any path from the API.
  const inventory = verifyInventory(await get());
  temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'rva-locked-'));
  async function restore([file, { size, hash }]) {
    const matches = bytes => bytes.length === size && createHash('sha1').update(bytes).digest('hex') === hash;
    const source = path.join(root, file);
    const local = fs.existsSync(source) && fs.realpathSync(source) === source && fs.statSync(source).size === size
      ? fs.readFileSync(source) : null;
    const bytes = local && matches(local) ? local : await get(file);
    if (!matches(bytes)) throw Error('Pinned deploy file mismatch: ' + file);
    const target = path.join(temporary, file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, bytes, { flag: 'wx' });
  }
  const files = [...inventory];
  for (let i = 0; i < files.length; i += 6) {
    await Promise.all(files.slice(i, i + 6).map(restore));
  }
  const summary = `Verified ${inventory.size} static inputs from deploy ${deploy_id}`;
  console.log(summary);
  utils.status.show({ summary });
  process.env.RVA_LOCKED_STATIC_DIR = temporary;
};

exports.onEnd = () => {
  if (temporary) fs.rmSync(temporary, { recursive: true, force: true });
};
