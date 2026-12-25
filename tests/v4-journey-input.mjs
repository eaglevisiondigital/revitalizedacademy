// CI builds fictional V4 source blocks using the generator on main. A full
// offline run can instead supply the exact, pinned synthetic generator output.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { action, assign, complete, createStore, hash, reviewedDocument, staffApprove, uuid } from '../scripts/staging/v4-journey/store.mjs';

function fictionalInput() {
  if (!process.env.JOURNEY_HELD) {
    return execFileSync('python3',['-B','tests/v4_journey_input.py'],{input:JSON.stringify(reviewedDocument())});
  }
  const bytes=readFileSync(process.env.JOURNEY_HELD);
  assert.equal(hash(bytes),'4ad8cc785291f60b6f2fd2211e431fcbdc07b7ce5b548aba9cb7cdf48ced5d85',
    'Expected the pinned fictional V4 generator output');
  return bytes;
}
const bytes=fictionalInput();
export const original=JSON.parse(bytes);
export const originalHash=hash(bytes);
export const {email,sms,review}=process.env.JOURNEY_ACTION ? JSON.parse(readFileSync(process.env.JOURNEY_ACTION)) :
  {email:action,sms:{...action,action_type:'sms',status:'in_progress'}};
for(const [kind,payload] of Object.entries({email,sms})) {
  assert.equal(payload.action_type,kind);
  assert.deepEqual(payload.metadata,action.metadata);
  for (const key of ['contact_id','journey_id','journey_step_id','assigned_to','created_by']) {
    assert.equal(payload[key],action[key]);
  }
}

export async function applyStaffReview(db) {
  if (!process.env.JOURNEY_ACTION) return staffApprove(db);
  const {filters,update}=review;
  assert.deepEqual(filters,{id:uuid(41),journey_lead_version:3});
  const {rows}=await db.query(`update vitality_reports as r set
    status=u.status,coach_summary=u.coach_summary,client_message=u.client_message,
    reviewed_by=u.reviewed_by,updated_at=u.updated_at,approved_by=u.approved_by,approved_at=u.approved_at
    from jsonb_populate_record(null::vitality_reports,$1::jsonb) u
    where r.id=$2 and r.journey_lead_version=$3 returning r.status,r.approved_by,r.reviewed_by`,
    [JSON.stringify(update),filters.id,filters.journey_lead_version]);
  assert.deepEqual(rows,[{status:'approved',approved_by:uuid(71),reviewed_by:uuid(71)}]);
}

export async function createSentStore({plan=original.plan,viaTask=false}={}) {
  const db=await createStore({send:false,document:{...original,plan},reverse:viaTask});
  await applyStaffReview(db);
  await assign(db,viaTask?sms:email);
  await complete(db,viaTask);
  return db;
}
