import '../managed-setup/offline.cjs';
import {PGlite} from '@electric-sql/pglite';
import {createHash,randomBytes} from 'node:crypto';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import assert from 'node:assert/strict';
import {seed} from './fixture.mjs';
import {plans,issuer} from './check.mjs';

const dir='scripts/staging/invoice-db/';
const file = name => readFileSync(dir+name,'utf8');

async function prepare() {
  const [commit,deploy,context,review,branch,site]=process.argv.slice(2);
  assert.match(commit,/^[a-f0-9]{40}$/);
  assert.match(deploy,/^[a-f0-9]{24}$/);
  assert.equal(context,'deploy-preview');
  assert.equal(review,'455');
  assert.equal(branch,'codex/rva-enrollment-invoice-20261224');
  assert.equal(site,'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06');

  const db = new PGlite();
  try {
    const source=file('routines.sql');
    await db.exec(file('schema.sql'));
    await db.exec(source);
    const {rows}=await db.query(`select n.nspname||'.'||p.proname as name,
      encode(sha256(convert_to(pg_get_functiondef(p.oid),'UTF8')),'hex') as digest
      from pg_proc p join pg_namespace n on n.oid=p.pronamespace
      where n.nspname in ('public','private')`);
    assert.equal(rows.length,13);
    for(const row of rows) assert(source.includes('-- '+row.name+' SHA256 '+row.digest+'\n'));
    assert.equal(rows.find(r=>r.name==='public.staff_create_cad_enrollment_invoice').digest,issuer);

    // Existing application list command. No other command action is exposed.
    const migration=readFileSync('supabase/migrations/20261203140300_nmi_portal_invoices.sql','utf8');
    const list=migration.match(/create function public\.payment_invoice_command\(p_action text, p_data jsonb\)[\s\S]*?\n\$\$;/);
    assert(list);
    await db.exec(list[0]);
    await db.exec(`revoke execute on all functions in schema private,public from public,anon,authenticated,service_role;
      grant execute on function public.staff_create_cad_enrollment_invoice(uuid,uuid,uuid,uuid,text,text),
        public.payment_invoice_command(text,jsonb) to service_role;`);
    const {rows:[grants]}=await db.query(`select
      has_function_privilege('service_role',oid,'execute') as service,
      has_function_privilege('authenticated',oid,'execute') as staff,
      has_function_privilege('anon',oid,'execute') as anon,
      has_table_privilege('service_role','private.payment_invoices','insert') as direct
      from pg_proc where proname='staff_create_cad_enrollment_invoice'`);
    assert.deepEqual(grants,{service:true,staff:false,anon:false,direct:false});
    assert.equal((await db.query('select count(*)::int n from private.payment_invoices')).rows[0].n,0);
    // The bundle contains only an empty fixture and a verifier. The one-use
    // capability stays in the build sandbox, outside both output directories.
    const capability=randomBytes(32).toString('hex');
    const digest=createHash('sha256').update(capability).digest('hex');
    const fixture=await seed(db,plans,digest);
    mkdirSync('.netlify',{recursive:true});
    mkdirSync(dir+'private',{recursive:true});
    const image=await db.dumpDataDir('gzip');
    writeFileSync(dir+'private/empty.tgz',Buffer.from(await image.arrayBuffer()),{mode:0o600});
    writeFileSync(dir+'private/fixture.json',JSON.stringify({commit,deploy,digest,...fixture}),{mode:0o600});
    writeFileSync('.netlify/invoice-455-'+deploy,capability,{mode:0o600,flag:'wx'});
    console.log('Verified 13 PostgreSQL definitions. Four synthetic contacts. Zero invoices in the starting database.');
  } finally {await db.close();}
}
prepare().catch(()=>{console.error('Invoice TEST fixture validation failed');process.exitCode=1;});
