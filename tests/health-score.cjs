'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {JSDOM} = require('jsdom');
const read = name => fs.readFileSync('member/health-score/' + name,'utf8');
const tick = () => new Promise(done => setImmediate(done));
const day = '2026-12-28';

function fixture(t, options={}) {
  const {window:w} = new JSDOM(read('index.html'),{runScripts:'outside-only',
    url:'https://example.invalid/member/health-score/?contact_id=other'});
  t.after(()=>w.close());
  let authChange;
  const calls = [], ranges = [];
  const client = {
    auth:{
      async getUser() { return {data:{user:options.signedOut ? null : {id:'signed-in'}}}; },
      onAuthStateChange(fn) { authChange = fn; }
    },
    async rpc(name, args) {
      calls.push(name);
      if (name === 'member_paid_access_allowed') return {data:options.paid ?? true};
      if (name === 'member_health_questions') return options.profile || {data:{starting_score:null}};
      if (name === 'get_my_detox_markers') return {data:{date:args.p_date,counts:[
        {log_date:day,bowel:2,urine:0},{log_date:'2026-12-22',bowel:1,urine:2},
        {log_date:'2026-12-21',bowel:0,urine:1}
      ]}};
      if (name === 'get_my_wave2_score_movement') return {data:{status:'awaiting_assessment'}};
      throw Error('Unexpected RPC');
    },
    from(table) {
      calls.push(table);
      const filters = {};
      return {
        select() {return this;},
        eq(key,val) {filters[key]=val;return this;},
        maybeSingle() {assert.equal(filters.user_id,'signed-in');return {data:{contact_id:'own'}};},
        lt(key,val) {assert.equal(key,'calculated_at');assert.equal(val,'2026-12-29T00:00:00.000Z');return this;},
        order() {return this;},
        async range(first,last) {
          assert.deepEqual(filters,{contact_id:'own',score_type:'revitalized_health_score'});
          ranges.push([first,last]);
          if (options.query) return options.query(first,last);
          const rows = options.rows || [];
          return {data:rows.slice(first,last+1),count:rows.length};
        }
      };
    }
  };
  w.supabase = {createClient:()=>client};
  w.RVA_ENV = {environment:'staging',paymentMode:'synthetic'};
  w.RVALocalDay = {current:()=>({date:day})};
  for (const file of ['score.js','movement.js','detail.js']) w.eval(read(file));
  return {w,calls,ranges,client,el:id=>w.document.getElementById('score-'+id),out:()=>authChange('SIGNED_OUT')};
}

test('all pages of the current member’s dated scores load, including tied times, 0 and fractional changes',async t=>{
  const rows = Array.from({length:1001},(_,i)=>({id:String(i),score:i===0 ? 0 : i===1 ? 0.21 : 99.8,
    calculated_at:new Date(Date.parse(day) - Math.floor(i/2)*3600000).toISOString()}));
  const {el,ranges}=fixture(t,{rows});
  await tick();
  assert.deepEqual(ranges,[[0,499],[500,999],[1000,1499]]);
  assert.equal(el('rows').children.length,1001);
  assert.equal(el('change').textContent,'-0.21 points');
  assert.equal(el('latest').textContent,'0');
  assert.match(el('rows').firstChild.textContent,/00:00/);
  assert.equal(el('chart').querySelectorAll('polyline').length,1);
  assert.equal(el('breakdown').querySelectorAll('[data-factor]').length,0);
  const weeks=el('context').querySelectorAll('details a');
  assert.match(weeks[0].textContent,/3\/14/);
  assert.match(weeks[1].textContent,/1\/14/);
  assert.equal(weeks[1].getAttribute('href'),'/member/detox/?date=2026-12-21#frequency');
});

test('missing, starting and unavailable scores remain distinct',async t=>{
  const a=fixture(t);
  const b=fixture(t,{profile:{data:{starting_score:0,score_source:'coach'}}});
  const c=fixture(t,{profile:{data:{starting_score:78,score_source:'roadmap'}}});
  const d=fixture(t,{profile:{error:{code:'42501'}}});
  await tick();
  assert.equal(a.el('latest').textContent,'No score yet');
  assert.equal(b.el('latest').textContent,'0');
  assert.match(b.el('caption').textContent,/Coach-assigned/);
  assert.match(c.el('caption').textContent,/Vitality Roadmap/);
  assert.equal(c.el('rows').children.length,0);
  assert.equal(d.el('content').hidden,true);
  assert(!d.calls.includes('review_member_profile'));
});

test('anonymous and inactive users never request scores, changed sessions lose stale results',async t=>{
  const a=fixture(t,{signedOut:true});
  const b=fixture(t,{paid:false});
  const pending=Promise.withResolvers();
  const c=fixture(t,{query:()=>pending.promise});
  await tick();
  assert.deepEqual(a.calls,[]);
  assert.deepEqual(b.calls,['member_paid_access_allowed']);
  assert.equal(c.ranges.length,1);
  c.out();
  pending.resolve({count:1,data:[{id:'a',score:88,calculated_at:day}]});
  await tick();
  assert.equal(c.el('content').hidden,true);
  assert.equal(c.el('latest').textContent,'');
  assert.match(c.el('status').textContent,/signed out/);
});

test('truncated, invalid and repeating pages do not pass as complete histories',async t=>{
  const row = {id:'one',score:91,calculated_at:day};
  for(const response of [{data:[],count:5},{data:[row,row],count:2},{data:[{...row,score:101}],count:1},
      {data:[{...row,calculated_at:'2026-12-29'}],count:1},{error:{code:'42501'}}]){
    const {el} = fixture(t,{query:()=>response});
    await tick();
    assert.equal(el('content').hidden,true);
    assert.match(el('status').textContent,/couldn’t load/);
  }
});

test('the migrated score reader requires synthetic TEST, explicit server permission and dated results',async t=>{
  const {w}=fixture(t,{paid:false});
  const script=fs.readFileSync('scripts/staging/round-a/score-review.js','utf8');
  w.eval(script);
  assert.equal(w.RVAScoreReview,undefined);
  w.RVA_ENV.supabaseUrl='https://ferlxtisjxdvkjkgkqiy.supabase.co';
  w.eval(script);
  assert.equal(await w.RVAScoreReview({rpc:async()=>({data:false})}),null);
  const review=await w.RVAScoreReview({rpc:async name=>({data:name==='justyn_test_member_access'})});
  const data=await review.records({rpc:async(name,args)=>({data:{date:args.p_date,
    health_score:args.p_date>='2026-12-27'?78:args.p_date==='2026-12-26'?75:null}})},day,()=>true);
  assert.deepEqual(JSON.parse(JSON.stringify(data)),[{score:78,at:'2026-12-27'},{score:75,at:'2026-12-26'}]);
  await assert.rejects(review.records({rpc:async()=>({data:{date:'2026-12-01'}})},day,()=>true));
});
