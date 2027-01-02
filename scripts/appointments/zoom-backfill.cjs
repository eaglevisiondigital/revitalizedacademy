'use strict';
// Emits SQL only. There is no connection, live mode, production target or commit path.
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const candidates = readFileSync(join(__dirname, 'zoom-candidates.sql'), 'utf8').trim();
const project = 'bbpcaewczdovasqofhpo';

// Bind the proof to the exact reviewed plan, not just a row count. Do not print IDs or URLs.
const summary = `select jsonb_build_object(
  'eligible', count(*) filter (where disposition = 'eligible'),
  'appointments', count(*) filter (where disposition = 'eligible' and kind = 'appointment'),
  'linked_sessions', count(*) filter (where disposition = 'eligible' and kind = 'linked'),
  'standalone_sessions', count(*) filter (where disposition = 'eligible' and kind = 'standalone'),
  'past_scheduled', count(*) filter (where disposition = 'eligible' and scheduled_start < now()),
  'no_room', count(*) filter (where disposition = 'no_room'),
  'review', count(*) filter (where disposition = 'review'),
  'plan', encode(sha256(convert_to(coalesce(string_agg(
    jsonb_build_array(kind,id,parent_id,contact_id,coach,extract(epoch from scheduled_start),
      extract(epoch from updated_at),prior_url,room,disposition)::text, E'\\n' order by kind,id),''),'UTF8')),'hex')
) from plan`;

function dryRun() {
  return `-- RVA TEST ${project}. Aggregate read only.\nwith plan as (\n${candidates}\n)\n${summary};`;
}

// All write statements, locks and temporary objects are in a subtransaction that
// always throws. Only our own end-of-proof exception is caught. Errors abort the call.
function proof(plan) {
  if (!/^[0-9a-f]{64}$/.test(plan)) throw new Error('Supply the plan from the aggregate dry run');
  const body = readFileSync(join(__dirname, 'zoom-rollback.sql.in'), 'utf8');
  return body.replaceAll('@TEST_REF@', project)
    .replaceAll('@CANDIDATES@', () => candidates).replaceAll('@SUMMARY@', () => summary)
    .replaceAll('@PLAN@', plan);
}

module.exports = { dryRun, proof };
if (require.main === module) {
  const args = process.argv.slice(2);
  if (args.length === 0) console.log(dryRun());
  else if (args.length === 2 && args[0] === '--prove') console.log(proof(args[1]));
  else throw new Error('Use no arguments for a dry run or --prove <plan> for rollback only');
}
