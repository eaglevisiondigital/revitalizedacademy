'use strict';
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const {authorize, accept} = require('./acceptance.cjs');

// Local Netlify build plugin. Only registered for the three PR #338 branch references.
exports.onSuccess = async ({utils}) => {
  if (!process.env.RVA338_ACCEPTANCE) return;
  let dir;
  try {
    const options = authorize(process.env);
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'rva338-'));
    const results = await accept(dir, options);
    const summary = Object.entries(results).map(([name, result]) => name + ' ' + result).join(', ');
    utils.status.show({title: 'PR #338 hosted walkthroughs', summary});
    if (options.cases.some(name => results[name] !== 'PASS')) throw Error();
  } catch {
    utils.build.failPlugin('Hosted acceptance incomplete. Inspect PR #338 isolated TEST receipts.');
  } finally {
    if (dir) await fs.rm(dir, {recursive: true, force: true});
  }
};
