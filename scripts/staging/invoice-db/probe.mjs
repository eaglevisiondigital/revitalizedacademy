import {readFileSync,unlinkSync} from 'node:fs';
import assert from 'node:assert/strict';
import {nonce,plans,issuer} from './check.mjs';

export async function verifyDrafts(commit,deploy,transport,local=false) {
  const origin='https://'+deploy+'--revitalizedacademy.netlify.app';
  const fixture=JSON.parse(readFileSync('scripts/staging/invoice-db/private/fixture.json','utf8'));
  assert.equal(fixture.commit,commit);
  assert.equal(fixture.deploy,deploy);
  const keyPath='.netlify/invoice-455-'+deploy;
  const key=readFileSync(keyPath,'utf8');
  unlinkSync(keyPath);
  const requestIds=[];
  async function request(path,expected,body,auth=true) {
    const headers=body?{origin,'Content-Type':'application/json'}:{};
    if(body&&auth) headers.authorization='Bearer '+key;
    const result=await transport(origin+path,{method:body?'POST':'GET',headers,
      body:body?JSON.stringify(body):undefined,cache:'no-store',credentials:'omit',
      redirect:'error',signal:AbortSignal.timeout(30000)});
    if(!local) {
      const id=result.headers.get('x-nf-request-id');
      assert.match(id,/^[A-Z0-9]{26}$/);
      requestIds.push(id);
      console.log('Invoice TEST',path,result.status,id);
    }
    assert.equal(result.status,expected);
    if(expected!==200) return assert.equal(await result.text(),'');
    return result.json();
  }
  const create='/api/payments/staff-invoice-create';
  const list='/api/payments/staff-invoice-list';
  const bodies=plans.map((p,i)=>({...fixture.enrollments[i],nonce:nonce(deploy,p.code)}));
  const expected=bodies.map((b,i)=>({id:b.nonce,currency:'CAD',status:'draft',total_cents:plans[i].cents}));
  await request(create,401,bodies[0],false);
  await request(create,403,{...bodies[0],contact_id:bodies[1].contact_id});
  await request(create,403,{...bodies[0],total_cents:1});
  for(const [i,body] of bodies.entries()) {
    assert.deepEqual(await request(create,200,body),expected[i]);
    if(local) await request(create,409,body);
  }
  for(const [i,{contact_id}] of bodies.entries()) {
    assert.deepEqual(await request(list,200,{contact_id}),expected[i]);
  }
  const report=await request('/api/invoice-proof',200);
  assert.equal(report.commit,commit);
  assert.equal(report.deploy,deploy);
  assert.equal(report.issuer_sha256,issuer);
  assert.equal(report.read_only,'on');
  assert.deepEqual(report.drafts.map(d=>({id:d.invoice_id,status:d.status,currency:d.currency,total_cents:d.total_cents})),expected);
  return {requestIds,report};
}
