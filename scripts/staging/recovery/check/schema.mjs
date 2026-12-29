// Operator source only. This module composes text, never connects or installs.
// The isolated exercises and the actual review must never share a work queue.
import {hash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const read=name=>readFileSync(new URL(name,import.meta.url),'utf8');
export function fixtureSql(){
  const original=read('../schema.sql');
  assert.equal(hash('sha256',original),'12247c921286f334dbef9079b5317682f74087d26486084776594cf2bf78b6d2');
  const grant='grant execute on function public.rva_recovery26(text,uuid,jsonb) to service_role;';
  assert(original.trimEnd().endsWith(grant));
  const script=original.replace(grant,'').replaceAll('public.rva_recovery26','probe456.command')
    .replaceAll('recovery26','probe456')+'\n'+read('./probe.sql');
  assert(!/http[s]?:\/\/(?!nqijwrtgnivvkocwqkmh\.supabase\.co)|\bnet\.|\bauth\.|\brecovery26\.|rva_recovery26|\bsmtp\b/i.test(script));
  return `set local probe456.project_ref='nqijwrtgnivvkocwqkmh';
do $$ begin
 if not exists (select from recovery26.config where mode='sandbox' and enabled and merchant='1376550'
      and currency='CAD' and processor='ccprocessora' and project_ref='nqijwrtgnivvkocwqkmh')
   or exists(select from recovery26.accounts) or exists(select from recovery26.permits)
   or exists(select from cron.job where jobname in ('rva-recovery456','rva-456-fixture-clock'))
   or to_regnamespace('probe456') is not null
   or to_regprocedure('public.rva_probe456(text,text,text,text,jsonb)') is not null
 then raise exception 'Unverified fixture isolation'; end if;
end $$;
`+script+"\nnotify pgrst,'reload schema';\n";
}
