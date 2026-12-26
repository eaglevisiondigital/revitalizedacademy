// Disposable PostgreSQL only. Hosted proof uses real wall time and pg_cron.
// Here we advance only the local fixture's date anchors between ticks.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {hash,randomBytes} from 'node:crypto';
import pg from 'pg';
import {fixtureSql} from './schema.mjs';
import {exercise} from './hosted.mjs';
import drive from './drive.cjs';
import {alias} from '../mail.mjs';

const bin=process.env.PGBIN||'/usr/lib/postgresql/17/bin';
const base='https://nqijwrtgnivvkocwqkmh.supabase.co';
const read=file=>readFileSync(new URL('../'+file,import.meta.url),'utf8');
test('Two immutable builds exercise portal, access and private clock with fixture-only outcomes',async()=>{
  const dir=mkdtempSync('/tmp/fixture456-');
  const run=(name,...args)=>execFileSync(join(bin,name),args,{cwd:dir,env:{HOME:dir,PATH:'/usr/bin:/bin',LC_ALL:'C'}});
  const db=new pg.Client({host:dir,database:'postgres',user:'postgres',port:5432,ssl:false});
  let started=false;
  try{
    run('initdb','-D',dir+'/data','-U','postgres','--encoding=UTF8','--no-locale','--auth-host=reject','--auth-local=trust');
    run('pg_ctl','-D',dir+'/data','-w','-l',dir+'/log','-o',"-k "+dir+" -c listen_addresses='' -c unix_socket_permissions=0700",'start');
    started=true;
    await db.connect();
    const sql=s=>db.query(s);
    await sql(`create role service_role;create role anon;create role authenticated;
      create schema cron;create table cron.job(jobid bigint,jobname text,command text);
      create function cron.schedule(text,text,text) returns bigint language sql as $$insert into cron.job values(1,$1,$3) returning jobid$$;
      create function cron.unschedule(bigint) returns boolean language sql as $$delete from cron.job where jobid=$1 returning true$$;
      begin;set local recovery26.project_ref='nqijwrtgnivvkocwqkmh';`+read('schema.sql')+'commit;');
    await sql('begin;'+fixtureSql()+'commit;');
    await sql('select probe456.start()');
    const env={get:k=>({RVA_BILLING_PREVIEW_SUPABASE_URL:base,RVA_PAYMENTS_PREVIEW_ORIGINS:alias,
      RVA_PAYMENTS_MODE:'sandbox',RVA_PAYMENTS_ENABLED:'true',RVA_PAYMENT_GATEWAY:'nmi',
      RVA_BILLING_PREVIEW_SUPABASE_SERVICE_ROLE_KEY:'local-only'})[k]};
    async function phase(){
      const id=randomBytes(12).toString('hex'), origin='https://'+id+'--revitalizedacademy.netlify.app';
      const spec={deploy:id,until:Date.now()+300000},seats={};
      const ctx={site:{id:'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06'},deploy:{id,context:'deploy-preview',published:false}};
      for(const role of ['member','staff']){
        seats[role]=randomBytes(32).toString('hex');
        spec[role]=hash('sha256',seats[role]);
      }
      const handle=exercise({spec,ready:()=>200,requestDB:async(url,options)=>{
        assert.equal(url,base+'/rest/v1/rpc/rva_probe456');
        const {p_op,p_deploy,p_digest,p_role,p_data}=JSON.parse(options.body);
        try{
          const arg=[p_op,p_deploy,p_digest,p_role,p_data];
          const result=await db.query('select public.rva_probe456($1,$2,$3,$4,$5) as result',arg);
          if(p_op==='replace_finish'&&p_data.vault_id==='fixture-v2')await sql('select probe456.tick()');
          return Response.json(result.rows[0].result);
        }catch(e){
          if(e.code==='42501')return Response.json({},{status:403});
          console.error('Local database failure',p_op,e.message);throw e;
        }
      }});
      const post=async(role,op,body,token,status)=>{
        const res=await handle(new Request(origin+'/api/recovery/exercise-'+op,{method:'POST',headers:{
          origin,'content-type':'application/json','x-review-challenge':seats[role],
          ...(token?{authorization:'Bearer '+token}:{})},body:JSON.stringify(body)}),ctx,env);
        if(status!==res.status)console.error('Local status',op,status,res.status);
        assert.equal(res.status,status);
        return res.json();
      };
      const html=read('ui/index.html');
      return drive({origin,post,html:{member:html,staff:html},script:read('ui/recovery.js')});
    }
    assert.match(await phase(),/grace/);
    // Optional longer check of an already-open portal losing access.
    // Only this socket-only database uses shifted fixture dates.
    const sustained=process.env.RVA_PROBE_SUSTAINED==='1';
    for(const offset of sustained?[394]:[181,422]){
      await sql("begin;update probe456.clock set due_at=clock_timestamp()-make_interval(secs=>"+offset+");"+
        "update probe456.invoices set due_at=(select due_at from probe456.clock);"+
        "update probe456.accounts set first_due=(select due_at from probe456.clock);select probe456.tick();commit;");
    }
    if(sustained){
      const tick=new Promise(resolve=>setTimeout(resolve,26500)).then(()=>sql('select probe456.tick()'));
      const [result]=await Promise.all([phase(),tick]);
      assert.match(result,/past due/);
    }else assert.match(await phase(),/past due/);
    assert.deepEqual((await sql('select slot from probe456.slots order by slot')).rows.map(r=>r.slot),[0,3,7]);
    for(const table of ['cron.job','recovery26.accounts','probe456.sessions where digest is not null','probe456.outbox where message_id is not null']){
      assert.equal((await sql('select * from '+table)).rowCount,0);
    }
    assert.equal((await sql('select * from probe456.postings')).rowCount,1);
    assert.match(await phase(),/Read-only/);
  }finally{
    await db.end();
    if(started)run('pg_ctl','-D',dir+'/data','-m','fast','-w','stop');
    rmSync(dir,{recursive:true,force:true});
  }
});
