'use strict';
// Print a single rollback transaction. Never connects to a server or outputs
// a customer email, invitation, access token, payment token or secret.
const fs = require('node:fs');
const path = require('node:path');
const {execFileSync} = require('node:child_process');
const root = path.resolve(__dirname, '../..');
const read = name => fs.readFileSync(path.join(root,name),'utf8');
const sql = name => read('supabase/tests/intensive/'+name+'.sql');
function migration(prefix) {
  const matches=fs.readdirSync(path.join(root,'supabase/migrations')).filter(f=>f.startsWith(prefix+'_'));
  if(matches.length!==1) throw Error('Check the migration for '+prefix);
  return read('supabase/migrations/'+matches[0]).replace(/^(begin|commit);\s*$/gim,'');
}
const mode = process.argv[2];
const output = [
  "-- Sandbox rollback only on ferlxtisjxdvkjkgkqiy",
  "begin; set local lock_timeout='3s'; set local statement_timeout='35s';",
  "do $$ begin if not exists(select from private.payment_configuration where singleton and enabled and provider_mode='sandbox') then raise exception 'Enabled sandbox required'; end if; end $$;",
  migration('20261231151508'),read('tests/backend/intensive-catalog-seed.sql'),migration('20261231160042'),
  mode==='guard' ? execFileSync(process.execPath,[path.join(__dirname,'intensive-test-overlay.cjs')],{encoding:'utf8'}) : sql('catalog-compat'),
  sql('fixtures'),sql('signing'),sql('legacy')
];
if(mode==='legacy'||mode==='adjustments') {
  output.push("create temporary table old_enrollment as select n,pg_temp.signed_enrollment('catalog:total-wellness-12:one_time','US',true) f from generate_series(1,2) n;",
    'set constraints all immediate; set constraints all deferred;');
}
output.push(migration('20261231160045'));
if(mode==='invitation')output.push(migration('20261231171759'));
output.push(migration('20261231181001'),migration('20261231181501'),migration('20261231183640'));
const walks = {
  intensive: ["select pg_temp.prove_signing(pg_temp.signed_enrollment('total_wellness_12_annual','US')) as usd, pg_temp.prove_signing(pg_temp.signed_enrollment('total_wellness_12_annual','CA')) as cad;"],
  terminal: ["select pg_temp.prove_terminal(pg_temp.signed_enrollment('total_wellness_12_annual','US')) as terminal;"],
  legacy: ["select n,case when n=1 then pg_temp.prove_signing(f) else pg_temp.prove_terminal(f) end as result from old_enrollment order by n;"],
  adjustments: [sql('finance'),"select pg_temp.prove_before_agreement() as before_contract, pg_temp.prove_finance_credit(f) as credit, pg_temp.prove_finance_signature('Paper') as paper, pg_temp.prove_finance_signature('POA') as poa, pg_temp.prove_finance_terms() as revised from old_enrollment where n=1;"],
  guard: [sql('catalog'),sql('creation-guard'),sql('external-creation'),"select current_setting('rva.test_creation_result')::jsonb as creation, 'PASS' as external;"],
  foundations: [sql('foundations'),"select pg_temp.prove_foundations(pg_temp.signed_enrollment('holistic_foundations_3_month','CA'),'payment_link') as foundations;"],
  monthly: [sql('foundations'),"select pg_temp.seed_current_foundations(); select pg_temp.prove_foundations(pg_temp.signed_enrollment('holistic_foundations_monthly_99','CA'),'payment_link') as monthly;"],
  invitation: [sql('signed-invitation')]
};
if(!Object.hasOwn(walks,mode)) throw Error('Select one of '+Object.keys(walks).join(', '));
output.push(...walks[mode]);
if(/^(commit|rollback);/im.test(output.join('\n')))throw Error('Unexpected transaction boundary');
console.log(output.join('\n')+'\nset constraints all immediate; rollback;');
