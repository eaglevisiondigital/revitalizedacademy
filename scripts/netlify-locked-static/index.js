'use strict';

// Compare the ten reconciled outputs from the original release inputs to #343.
// Keep all inputs and the overlay proof outside the preview.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { verifyInventory, prepare } = require('../prepare-release-338.cjs');
const { deploy_id, preserve } = require('../../config/release-338-public-files.json');
const rows = require('../../config/release-338-inventory.json');
exports.onPreBuild = async ({ utils }) => {
  const files = rows.map(([file, size, sha]) => ({ path: '/' + file, size, sha }));
  verifyInventory(files);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rva-verify-'));
  try {
    const source = path.join(tmp, 'source');
    const output = path.join(tmp, 'proof');
    const inventoryFile = path.join(tmp, 'inventory.json');
    fs.writeFileSync(inventoryFile, JSON.stringify(files));
    for (const file of Object.keys(preserve)) {
      const r = await fetch('https://' + deploy_id + '--revitalizedacademy.netlify.app/' + file);
      const bytes = Buffer.from(await r.arrayBuffer());
      if (createHash('sha256').update(bytes).digest('hex') !== preserve[file]) throw Error('Mismatch: ' + file);
      fs.mkdirSync(path.join(source,path.dirname(file)),{recursive:true});
      fs.writeFileSync(path.join(source,file),bytes);
    }
    const receipt = prepare({ source, output, inventoryFile });
    const reconciled = receipt.packaged.filter(item => Object.hasOwn(preserve, item.path));
    const summary = 'Verified ' + rows.length + ' inventory entries and ' + receipt.packaged.length + ' reviewed assets. Comparing reconciled output to #343.';
    console.log(summary);
    utils.status.show({ summary, text: JSON.stringify(Object.fromEntries(reconciled.map(item => [item.path,item.sha256]))) });
  } finally {
    fs.rmSync(tmp, {recursive:true, force:true});
  }
};
