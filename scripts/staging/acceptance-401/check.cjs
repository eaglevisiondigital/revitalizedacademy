const assert=require('node:assert/strict'),fs=require('fs'),crypto=require('crypto');
const {createClient}=require('@supabase/supabase-js');
const base='https://deploy-preview-401--revitalizedacademy.netlify.app';
async function main(){
 const load=async file=>{
   const r=await fetch(base+'/'+file,{redirect:'error',cache:'no-store'});
   assert(r.ok,file+' returned '+r.status);
   return r.text();
 };
 const receipt=JSON.parse(await load('justyn-preview-build.json'));
 assert.equal(receipt.commit,'74fa6f98fa7d3d24b35c5f50daeb81898453333c');
 const c=JSON.parse((await load('runtime-config.js')).trim().match(/^window\.RVA_PUBLIC_CONFIG=(.*);$/)[1]);
 assert(c.appOrigin===base && c.environment==='staging' && c.paymentMode==='synthetic' && c.supabaseUrl==='https://ferlxtisjxdvkjkgkqiy.supabase.co');
 const db=createClient(c.supabaseUrl,c.supabaseKey);
 const ch=db.channel('rva401-'+process.env.GITHUB_RUN_ID);
 // The runner alone can decrypt the one-time TEST sign-ins. Never log tokens.
 const grants=await new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>reject(Error('No TEST sign-in')),480000);
   ch.on('broadcast',{event:'test'},({payload})=>{
     try{
       const data=JSON.parse(crypto.privateDecrypt({key:fs.readFileSync(process.env.RUNNER_TEMP+'/key.pem'),oaepHash:'sha256'},Buffer.from(payload.value,'base64')));
       if([1,4,5].every(n=>/^[a-f0-9]{32,128}$/.test(data[n]))){clearTimeout(timer);resolve(data)}
     }catch{}
   }).subscribe(status=>console.log('TEST',status));
 });
 await db.removeChannel(ch);
 await require('./run.cjs')(base,grants,'proof');
}
main().then(()=>process.exit(process.exitCode||0)).catch(e=>{console.log(e.message);process.exit(1)});
