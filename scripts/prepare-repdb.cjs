// Build-time only: fetch reviewed publisher snapshot; never publish the bulk JSON.
'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const pin=require('../config/repdb-source.json'),root=path.resolve(__dirname,'..');
// The backend gate can try a second GitHub endpoint for the same publisher
// commit. Content verification happens outside the transport retry loop.
async function download(file, allowContentsFallback) {
  const sources = [
    { name: 'raw', url: `https://raw.githubusercontent.com/RepDB/exercise-dataset/${pin.commit}/${file}` },
  ];
  if (allowContentsFallback) {
    sources.push({
      name: 'contents',
      url: `https://api.github.com/repos/RepDB/exercise-dataset/contents/${file}?ref=${pin.commit}`,
      headers: { Accept: 'application/vnd.github.raw+json' },
    });
  }
  const failures = [];
  for (const { name, url, headers } of sources) {
    if (failures.length) {
      console.warn(`RepDB ${file}: ${failures[0]}. Trying GitHub Contents at ${pin.commit}.`);
    }
    try {
      const response = await fetch(url, { headers, signal: AbortSignal.timeout(30_000) });
      if (response.ok) return Buffer.from(await response.arrayBuffer());
      failures.push(`${name} HTTP ${response.status}`);
      await response.body?.cancel().catch(() => {});
    } catch (error) {
      failures.push(`${name} ${error?.name === 'TimeoutError' ? 'timeout' : 'transport failure'}`);
    }
  }
  throw new Error(`Pinned RepDB source unavailable for ${file} at ${pin.commit} (${failures.join(', ')})`);
}

async function prepare({ allowContentsFallback = false } = {}){
 const folder=path.join(root,'netlify/private-repdb');fs.mkdirSync(folder,{recursive:true});
 for(const [file,expected] of [['exercises.json',pin.dataset_sha256],['LICENSE-DATA.md',pin.license_sha256]]){
  const dest=path.join(folder,file);let bytes=fs.existsSync(dest)?fs.readFileSync(dest):null;
  if(!bytes||crypto.createHash('sha256').update(bytes).digest('hex')!==expected){
   bytes=await download(file, allowContentsFallback);
  }
  if(crypto.createHash('sha256').update(bytes).digest('hex')!==expected)throw Error('RepDB source/license changed: review before build');
  fs.writeFileSync(dest,bytes);
 }
 const dataset=JSON.parse(fs.readFileSync(path.join(folder,'exercises.json')));
 if(dataset.schema_version!==pin.schema_version||dataset.count!==pin.count||dataset.exercises.length!==pin.count||new Set(dataset.exercises.map(r=>r.id)).size!==pin.count)throw Error('RepDB snapshot shape/count mismatch');
 console.log(`Prepared ${pin.count} licensed RepDB exercises, ${pin.commit}; server-only, no API secret`);
}
if(require.main===module)prepare().catch(e=>{console.error(e.message);process.exitCode=1;});
module.exports={prepare};
