// PGBIN=/path/to/postgresql/17/bin node --test scripts/staging/event/db.test.mjs
// Always creates an isolated socket-only cluster. No connection string accepted.
import test, {after, before} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtempSync, readFileSync, rmSync} from 'node:fs';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import pg from 'pg';

const root = mkdtempSync('/tmp/recovery26-');
const cluster = join(root, 'db');
const schema = readFileSync(new URL('../recovery/schema.sql', import.meta.url), 'utf8');
const project = 'nqijwrtgnivvkocwqkmh';
const bin = process.env.PGBIN || '/usr/lib/postgresql/17/bin';
const run = (name, ...args) => execFileSync(join(bin, name), args, {
  cwd: root, env: {PATH:'/usr/bin:/bin', LC_ALL:'C', HOME:root}, encoding:'utf8'
});
const admin = new pg.Client({host:root, port:5432, database:'postgres', user:'postgres', ssl:false});
let up = false;

before(async () => {
  assert.match(run('postgres','--version'),/PostgreSQL\) 17\./);
  run('initdb','-D',cluster,'--encoding=UTF8','--no-locale','-U','postgres','--auth-local=trust','--auth-host=reject');
  run('pg_ctl','-D',cluster,'-l',join(root,'server.log'),'-o',"-k "+root+" -c listen_addresses='' -c unix_socket_permissions=0700",'-w','start');
  up = true;
  await admin.connect();
  await admin.query('create role service_role; create role anon; create role authenticated;');
  await assert.rejects(admin.query(schema), /wrong_recovery_target/);
  await admin.query("begin; set local recovery26.project_ref='"+project+"';"+schema+readFileSync(new URL('../recovery/clock.sql',import.meta.url),'utf8')+"commit;");
  const event=readFileSync(new URL('./schema.sql',import.meta.url),'utf8');
  await assert.rejects(admin.query(event),/wrong_event_project/);
  await admin.query("begin; set local event26.project_ref='"+project+"';"+event+"commit;");
});
after(async()=>{
  await admin.end();
  if(up)run('pg_ctl','-D',cluster,'-m','fast','-w','stop');
  rmSync(root,{recursive:true,force:true});
});
test('all four prices with a new and a replaced method, stored transaction never leaks or repeats',async()=>{
  const result=await admin.query(readFileSync(new URL('./rollback-proof.sql',import.meta.url),'utf8'));
  const rows=result.find(x=>x.command==='SELECT').rows;
  assert.deepEqual(rows.map(x=>x.amount_cents),[9900,26700,47400,82800]);
  for(const row of rows)assert.deepEqual([row.saved_v2,row.new_v1,row.unique_receipts,row.posted_invoices],['1','1','2','2']);
  assert.equal((await admin.query('select * from event26.orders')).rowCount,0);
});
test('no direct access or open order, only service may call the dedicated RPC',async()=>{
  for(const role of ['anon','authenticated','service_role']){
    const {rows}=await admin.query(`select has_function_privilege($1,'public.rva_event26(text,uuid,jsonb)','execute') rpc,
      has_schema_privilege($1,'event26','usage') direct`,[role]);
    assert.deepEqual(rows,[{rpc:role==='service_role',direct:false}]);
  }
  await assert.rejects(admin.query("select public.rva_event26('summary',$1,'{}')",[randomUUID()]),/no rows/);
});
