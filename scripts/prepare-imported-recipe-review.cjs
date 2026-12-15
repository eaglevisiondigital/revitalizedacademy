'use strict';

// Overlay only. Preserve the signed-in shell, including other reviewed edits,
// and reconcile the live program editor using the existing release rules.
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { Script } = require('node:vm');
const reconcile = require('./release-338-portal.cjs').get('portal/portal-programs.js');
const sha = text => createHash('sha256').update(text).digest('hex');
const builder = 'portal-recipe-builder.js';
const programs = 'portal-programs.js';

function replaceOnce(text, before, after) {
  if (text.split(before).length !== 2) throw Error('Missing or duplicate portal reference: ' + before);
  return text.replace(before, () => after);
}

function prepare(input, output) {
  const root = fs.realpathSync(input);
  const dest = path.resolve(output);
  if (dest.startsWith(root + path.sep) || fs.realpathSync(path.dirname(dest)) !== path.dirname(dest)) {
    throw Error('Choose a new, separate overlay directory');
  }
  const read = file => {
    const source = path.join(root, 'portal', file);
    if (fs.realpathSync(source) !== source || !fs.lstatSync(source).isFile()) throw Error('Unexpected static input');
    return fs.readFileSync(source, 'utf8');
  };
  const local = file => fs.readFileSync(path.join(__dirname, '..', 'portal', file), 'utf8');
  if (sha(read(builder)) !== '04662c483568b01a847b4a126daf11aa2d1938ee607f8bf5eedef9d56f6660db') {
    throw Error('Review changed Recipe Builder');
  }
  const current = read(programs);
  const next = reconcile(local(programs), current);
  if (sha(current) !== '15c6bae76e3672fd67e7697ca822ed1c6d33dbfc28b05ad13da7dff5faad2446' && current !== next) {
    throw Error('Review changed program editor');
  }
  const files = { [builder]: local(builder), [programs]: next };
  let page = read('index.html');
  for (const [file, version] of [[builder, '104'], [programs, '343']]) {
    new Script(files[file]);
    page = replaceOnce(page, file + '?v=' + version, file + '?v=' + sha(files[file]).slice(0, 16));
  }
  // Neither upload asset is present in this production snapshot. Refuse to
  // silently remove a newer, functioning importer from a different tree.
  for (const ext of ['css','js']) {
    if (fs.existsSync(path.join(root, 'portal', 'portal-recipe-ingestion.' + ext))) {
      throw Error('Review the available recipe import assets and backend first');
    }
  }
  page = replaceOnce(page, '<link rel="stylesheet" href="portal-recipe-ingestion.css?v=1">', '');
  page = replaceOnce(page, '<script defer src="portal-recipe-ingestion.js?v=1"></script>', '');
  files['index.html'] = page;
  fs.mkdirSync(dest);
  fs.mkdirSync(path.join(dest, 'portal'));
  for (const [name, content] of Object.entries(files)) {
    fs.writeFileSync(path.join(dest, 'portal', name), content, {flag:'wx'});
    console.log(sha(content), 'portal/' + name);
  }
}
if (require.main === module) prepare(...process.argv.slice(2));
module.exports = { prepare };
