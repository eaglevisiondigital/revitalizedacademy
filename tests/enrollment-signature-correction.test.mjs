import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {enrollment,panel,tick} from './enrollment-adjustment-panel.mjs';

test('staff withdraw only current evidence, review the exact record and retain the original in history',async t=>{
  const e=enrollment();
  const id=randomUUID();
  e.history.push({action:'signature',evidence_id:id,details:{reference:'TEST evidence',signer_name:'TEST member'}});
  const p=panel(t,[e]);await p.open();
  p.action('withdraw_signature');
  p.fill('evidence_id',id);
  p.click('Review adjustment');
  assert.equal(p.writes.length,0);
  assert.match(p.text(),/TEST evidence/);
  assert.match(p.text(),/Access may stop/);
  p.click('Confirm and save');await tick();
  assert.equal(p.writes[0].p_action,'withdraw_signature');
  assert.deepEqual(p.writes[0].p_payload,{evidence_id:id,expected_revision:1});
  assert.equal(p.get('option[value="withdraw_signature"]'),null);
  assert.match(p.text(),/TEST evidence/);
  assert.match(p.text(),/Withdrawn evidence/);
  assert.equal(p.events.at(-1).type,'ra:lifecycle-agreement-updated');
});
