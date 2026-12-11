const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),crypto=require('node:crypto'),{JSDOM}=require('jsdom');
const source=require('../netlify/private-repdb/exercises.json'),{normalize,search,mapped,pin}=require('../netlify/lib/repdb.cjs'),{createHandler}=require('../netlify/lib/exercise-library-service.cjs');
const rows=source.exercises;
test('609 unique publisher IDs/schema and pinned license/data hashes verified',()=>{assert.equal(rows.length,609);assert.equal(new Set(rows.map(r=>r.id)).size,609);assert.equal(source.schema_version,3);for(const [f,h]of [['exercises.json',pin.dataset_sha256],['LICENSE-DATA.md',pin.license_sha256]])assert.equal(crypto.createHash('sha256').update(fs.readFileSync('netlify/private-repdb/'+f)).digest('hex'),h);});
for(const q of ['squat','deadlift','push-up','row','shoulder press','lunge','curl','plank'])test('real dataset search '+q,()=>{const found=search(rows,q);assert(found.length>0);assert(found.length<=20);assert(found.every(r=>r.id&&r.name&&r.instructions.length));});
test('distinct squat variations retain distinct source identities; no force/name movement guesses',()=>{const x=search(rows,'squat');assert(x.length>1);assert.equal(new Set(x.map(r=>r.id)).size,x.length);assert(x.every(r=>r.functional_movement===undefined));});
test('source muscles/equipment/MET/tips/images remain independent and unknown-safe',()=>{const a=normalize(rows[0]);assert.equal(a.primary_muscles[0],rows[0].primary_muscles[0]);assert.deepEqual(a.equipment,[rows[0].equipment]);assert(a.rva_muscles.includes('Abdominals'));assert.deepEqual(mapped(['unknown','latissimus_dorsi','trapezius','rectus_abdominis']),['Lats','Upper Back','Abdominals']);assert.equal(normalize({...rows[0],met:null}).met,null);assert.equal(normalize({...rows[0],met:0}).met,0);assert(a.images.every(s=>s.includes('/'+pin.commit+'/images/flat/')&&s.endsWith('.webp')));assert.equal(normalize({...rows[0],images:{flat:{start:'premium-samples/animation.webp'}}}).images.length,0);});
const actor='11111111-1111-4111-8111-111111111111',method='22222222-2222-4222-8222-222222222222';
function harness({deny=false}={}){const calls=[];const handle=createHandler({rows,env:k=>({'RVA_FOOD_DATABASE_SUPABASE_URL':'https://voalfpxiyznnqfcqcymd.supabase.co','RVA_FOOD_DATABASE_SUPABASE_ANON_KEY':'anon-fixture','RVA_FOOD_DATABASE_SUPABASE_SERVICE_ROLE_KEY':'private-fixture'})[k],fetch:async(url,o)=>{calls.push({url,body:o.body&&JSON.parse(o.body)});if(url.includes('/auth/'))return Response.json({id:actor});if(deny)return Response.json({code:'42501'},{status:403});return Response.json({authorized:true,id:'local-exercise'});}});return {calls,call:(body,headers={},context={site:{id:'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06'}})=>handle(new Request('https://revitalizedacademy.com/.netlify/functions/exercise-library',{method:'POST',headers:{origin:'https://revitalizedacademy.com',authorization:'Bearer local-token',...headers},body:JSON.stringify(body)}),context)};}
test('search protected by authoritative role RPC; no bulk/offset/download or actor override',async()=>{const h=harness();let r=await h.call({action:'search',query:'squat'});assert.equal(r.status,200);assert((await r.json()).exercises.length<=20);assert.equal(h.calls[1].body.p_actor,actor);for(const body of [{action:'download'},{action:'search',query:'squat',offset:20},{action:'search',query:'squat',actor},{action:'search',query:'*'}])assert.equal((await h.call(body)).status,400);assert.equal((await h.call({action:'search',query:'squat'},{authorization:''})).status,401);assert.equal((await h.call({action:'search',query:'squat'},{origin:'https://evil.example'})).status,403);assert.equal((await h.call({action:'search',query:'squat'},{},{site:{id:'071b252e-a922-4846-a784-8dca1edad377'}})).status,503);});
test('unauthorized staff/member denied before source reads; malicious import IDs rejected',async()=>{const denied=harness({deny:true});assert.equal((await denied.call({action:'search',query:'squat'})).status,403);for(const id of ['../exercises','fake-exercise','<script>',1,null])assert.equal((await harness().call({action:'import',id,methodologyId:method})).status,400);const h=harness();assert.equal((await h.call({action:'import',id:rows[0].id,methodologyId:method})).status,200);assert.equal(h.calls.at(-1).body.p_value.provider,'repdb');assert.equal(h.calls.at(-1).body.p_value.version,pin.commit);});
test('public build has attribution UI and no dataset/provider-secret/premium preview',()=>{const manifest=require('../config/production-public-files.json');assert(manifest.includes('portal/portal-exercise-library.js'));assert(!manifest.some(x=>/repdb.*json|private-repdb|premium-samples/.test(x)));assert.equal(fs.existsSync('production-dist/exercises.json'),false);assert(!fs.readFileSync('production-dist/portal/portal-exercise-library.js','utf8').includes('private-fixture'));assert(fs.readFileSync('portal/index.html','utf8').indexOf('portal-exercise-library.js')<fs.readFileSync('portal/index.html','utf8').indexOf('portal-programs.js'));});
test('exact-built tools, filters, source attribution, local form fields and staff-reset clearing', () => {
  const dom = new JSDOM(
    '<button id="program-content-new"></button><div id="program-content-list"></div><div id="fields"></div>',
    { runScripts: 'outside-only', url: 'https://revitalizedacademy.com/portal/' }
  );
  const { window } = dom;
  const { document } = window;
  let role = 'owner';
  window.RA_PORTAL = { authClient: {}, hasPermission: () => true, currentStaffRole: () => role };
  window.RA_PROGRAM_CONTENT = { render() {} };
  window.eval(fs.readFileSync('production-dist/portal/portal-exercise-library.js', 'utf8'));

  const library = window.RA_EXERCISE_LIBRARY;
  library.tools('exercises');
  assert(document.body.textContent.includes('Search Exercise Library'));
  assert.equal(document.querySelector('a').href, 'https://repdb.co/');

  const row = {
    exercise_provider: 'repdb', revitalized_approved: true, rva_muscles: ['Lats'],
    equipment: ['dumbbell'], functional_movement: 'Pull'
  };
  const [sourceFilter, muscleFilter] = document.querySelectorAll('#exercise-library-tools select');
  function filter(select, value) {
    select.value = value;
    select.dispatchEvent(new window.Event('change', { bubbles: true }));
  }
  filter(sourceFilter, 'approved');
  assert(library.matches(row));
  assert(!library.matches({ ...row, revitalized_approved: false }));

  library.fields(document.getElementById('fields'), row);
  assert.equal(document.querySelectorAll('#content-rva-muscles option').length, 18);
  assert.equal(document.querySelectorAll('#content-functional-movement option').length, 14);
  assert.deepEqual(Array.from(library.payload().rva_muscles), ['Lats']);
  const hips = document.querySelector('#content-rva-muscles option[value="Hips"]');
  assert.equal(hips.textContent, 'Hips');
  hips.selected = true;
  assert.deepEqual(Array.from(library.payload().rva_muscles), ['Lats', 'Hips']);
  filter(muscleFilter, 'Hips');
  assert(library.matches({ ...row, rva_muscles: ['Hips'] }));
  assert(!library.matches(row));

  document.dispatchEvent(new window.Event('ra:staff-access-reset'));
  assert.equal(document.getElementById('exercise-library-tools'), null);
  role = 'coach';
  library.tools('exercises');
  assert(!document.body.textContent.includes('Search Exercise Library'));
  dom.window.close();
});

test('beta source endpoint remains bound to beta site, custom origin and beta Supabase project',async()=>{const calls=[],handler=createHandler({rows,env:k=>({'RVA_FOOD_DATABASE_SUPABASE_URL':'https://bvooallokgfktssadsrv.supabase.co','RVA_FOOD_DATABASE_SUPABASE_ANON_KEY':'beta-anon-fixture','RVA_FOOD_DATABASE_SUPABASE_SERVICE_ROLE_KEY':'beta-private-fixture'})[k],fetch:async(url,o)=>{calls.push(url);return Response.json(url.includes('/auth/')?{id:actor}:{authorized:true});}});const req=new Request('https://beta.revitalizedacademy.com/.netlify/functions/exercise-library',{method:'POST',headers:{origin:'https://beta.revitalizedacademy.com',authorization:'Bearer isolated-token'},body:JSON.stringify({action:'search',query:'squat'})});assert.equal((await handler(req,{site:{id:'071b252e-a922-4846-a784-8dca1edad377'}})).status,200);assert(calls.every(u=>u.startsWith('https://bvooallokgfktssadsrv.supabase.co/')));});
