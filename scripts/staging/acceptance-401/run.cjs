const {chromium}=require('playwright-core');
const fs=require('fs'), path=require('path');
module.exports=async function run(base,hashes,out){
 require('./login.cjs').hashes=hashes;
 fs.mkdirSync(out,{recursive:true});
 const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/chromium',args:['--disable-dev-shm-usage']});
 try{
 await Promise.all(['switch','widgets','prompt'].map(async test=>{
 const ctx=await browser.newContext({viewport:{width:1440,height:1080},reducedMotion:'reduce',serviceWorkers:'block'});
 await ctx.route('**/*',route=>[base,'https://ferlxtisjxdvkjkgkqiy.supabase.co'].includes(new URL(route.request().url()).origin)?route.continue():route.abort());
 const page=await ctx.newPage();page.setDefaultTimeout(16000);
 page.on('response',r=>{let u=new URL(r.url());if(r.status()>=400||u.pathname.startsWith('/api/'))console.log(test,r.status(),u.pathname.slice(0,70))});
 page.on('pageerror',e=>console.log(test,e.name));
 try{console.log(test,await require('./'+test+'.cjs')(page,base,out),'passed')}
 catch(e){console.log(test,e.message.slice(0,350),e.stack.split('\n').filter(l=>l.includes('.cjs:')).slice(-3));process.exitCode=1;}
 finally{await ctx.close()}
 }));
 }finally{await browser.close()}
};
