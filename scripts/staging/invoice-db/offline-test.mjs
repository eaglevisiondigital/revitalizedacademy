import '../managed-setup/offline.cjs';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {serve} from './runtime.mjs';
import {verifyDrafts} from './probe.mjs';

async function test() {
  const {commit,deploy}=JSON.parse(readFileSync('scripts/staging/invoice-db/private/fixture.json','utf8'));
  const context={site:{id:'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06'},deploy:{id:deploy,context:'deploy-preview',published:false}};
  const records=new Map();
  const save=()=>({
    async set(k,v,opts){
      assert.equal(opts.onlyIfNew,true);
      if(records.has(k)) return {modified:false};
      records.set(k,v);
      return {modified:true};
    },
    async get(k){return records.get(k);}
  });
  const bad=new Request('https://'+deploy+'--revitalizedacademy.netlify.app/api/invoice-proof');
  for(const deployChange of [{id:'wrong'},{context:'production'},{published:true}]) {
    assert.equal((await serve(bad,{...context,deploy:{...context.deploy,...deployChange}},save)).status,404);
  }
  const {report}=await verifyDrafts(commit,deploy,async (url,init)=>{
    const result=await serve(new Request(url,init),context,save);
    console.log(init.method,url.split('/').pop(),result.status);
    return result;
  },true);
  assert.equal(records.size,8);
  console.log(JSON.stringify(report));
}
test().catch(error=>{console.error(error.message?.slice(0,140));process.exitCode=1;});
