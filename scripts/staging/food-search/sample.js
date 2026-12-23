function sample(loadAsset) {
  const fallback=window.fetch;
  const demo=window.supabase.createClient();
  const session=demo.auth.getSession;
  const stage='read-only-sample';
  demo.auth.getSession=async()=>{
    const result=await session();
    if(result.data.session) result.data.session.access_token=stage;
    return result;
  };
  window.supabase.createClient=()=>demo;
  window.RVA_ENV.environment='staging';
  const version=document.documentElement.dataset.version;
  const asset=async path=>{
    const r=await loadAsset(path,{credentials:'omit',redirect:'error'});
    if(!r.ok) throw Error('Asset failed '+path);
    return new Response(r.body.pipeThrough(new DecompressionStream('gzip')));
  };
  const unpack=async()=>{
    const [{block,indexes},data]=await Promise.all([
      asset('/db/index.bin').then(r=>r.json()),
      asset('/db/pages.bin').then(r=>r.arrayBuffer()).then(b=>new Uint8Array(b))
    ]);
    const {length,pages,sha256}=indexes[version];
    const bytes=new Uint8Array(length);
    pages.forEach((page,i)=>bytes.set(data.subarray(page*block,page*block+Math.min(block,length-i*block)),i*block));
    if(crypto.subtle) {
      const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),n=>n.toString(16).padStart(2,'0')).join('');
      if(hash!==sha256) throw Error('Food database checksum failed');
    }
    return new Blob([bytes]);
  };
  const db=(async()=>{
    const [{PGlite},pgliteWasmModule,initdbWasmModule,fsBundle,loadDataDir]=await Promise.all([
      import('/pg/index.js'),
      asset('/pg/pglite.wasm.bin').then(r=>r.arrayBuffer()).then(bytes=>WebAssembly.compile(bytes)),
      asset('/pg/initdb.wasm.bin').then(r=>r.arrayBuffer()).then(bytes=>WebAssembly.compile(bytes)),
      asset('/pg/pglite.data.bin').then(r=>r.blob()),
      unpack()
    ]);
    const pg=await PGlite.create({pgliteWasmModule,initdbWasmModule,fsBundle,loadDataDir});
    const {rows}=await pg.query('select count(*)::int as n from private.usda_foods');
    await pg.exec('SET ROLE authenticated; SET default_transaction_read_only = on');
    const label=document.getElementById('sample-state');
    label.textContent=rows[0].n.toLocaleString('en-US')+' USDA foods · Read only';
    label.dataset.ready='true';
    return pg;
  })().catch(error=>{
    console.error(error);
    document.getElementById('sample-state').textContent='Could not load USDA foods';
    return null;
  });
  window.fetch=async (url,options)=>{
    if(url!=='/.netlify/functions/member-food-lookup'||options?.method!=='POST') return fallback(url,options);
    if(options.headers?.Authorization!=='Bearer '+stage || !(await demo.auth.getUser()).data.user) return new Response(null,{status:403});
    try {
      const {action,query}=JSON.parse(options.body);
      if(!['search','barcode'].includes(action)||typeof query!=='string'||query.length>120) return new Response(null,{status:400});
      const pg=await db;
      if(!pg) return new Response(null,{status:503});
      const result=await pg.query('SELECT public.search_my_usda_foods($1, $2) AS foods',[query,action==='barcode']);
      return Response.json(result.rows[0],{headers:{'Cache-Control':'no-store'}});
    }catch(error){console.error(error);return new Response(null,{status:400})}
  };
  document.addEventListener('submit',e=>{
    if(!e.target.matches('[data-nutrition="search-form"],[data-nutrition="barcode-form"]')){
      e.preventDefault();e.stopImmediatePropagation();
    }
  },true);
  document.addEventListener('click',e=>{
    const link=e.target.closest('a');
    if(link&&!link.closest('#sample-bar')) e.preventDefault();
  },true);
}
