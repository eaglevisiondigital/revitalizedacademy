import {test} from 'node:test';
import assert from 'node:assert/strict';
import {panel,tick} from './enrollment-adjustment-panel.mjs';

test('early access needs a scoped privilege and reviewed grant or revocation with a reason',async t=>{
  const p=panel(t);await p.open();
  assert.equal(p.get('option[value="access"]'),null);
  p.entries[0].can_adjust_access=true;
  for(const grant of [true,false]){
    p.entries[0].early_access=!grant;
    p.emit('enrollment-adjustments-requested',{contactId:p.contactId,activationId:p.entries[0].activation_id,action:'access'});
    await tick();
    assert.equal(p.getField('action').value,'access');
    assert.match(p.text(),grant?/Grant early member access/:/Revoke early member access/);
    p.fill('reason','TEST app access decision');
    p.click('Review adjustment');
    assert.match(p.text(),/payment and agreement records stay unchanged/);
    assert.equal(p.writes.length,grant?0:1);
    p.click('Confirm and save');await tick();
    assert.equal(p.writes.at(-1).p_action,'access');
    assert.deepEqual(p.writes.at(-1).p_payload,{grant,expected_revision:grant?0:1});
  }
});


test('only current early grants can still record a signing installment',async t=>{
  const p=panel(t);
  const eligible=p.window.RA_PORTAL.canCollectEarlyInstallment;
  const active={activation_status:'active',membership_status:'active',member_access:'active'};
  assert.equal(eligible(active),false);
  assert.equal(eligible({...active,early_access:true}),true);
  assert.equal(eligible({...active,early_access:true,member_access:'suspended'}),false);
});
