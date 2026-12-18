const assert=require('node:assert/strict');
module.exports=async (page,n)=>{
 const secret=module.exports.hashes[n];
 const verified=await page.evaluate(async ({secret,n})=>{
   const env=window.RVA_PUBLIC_CONFIG;
   if(env.appOrigin!==location.origin||env.supabaseUrl!=='https://ferlxtisjxdvkjkgkqiy.supabase.co'||env.paymentMode!=='synthetic')throw Error('TEST only');
   const client=window.supabase.createClient(env.supabaseUrl,env.supabaseKey,{auth:{autoRefreshToken:false,detectSessionInUrl:false}});
   const {data,error}=await client.auth.verifyOtp({token_hash:secret,type:'email'});
   return !error && data.user?.id==='68141214-0000-4000-8000-00000000000'+n;
 },{secret,n});
 assert(verified,'TEST sign-in failed');
};
