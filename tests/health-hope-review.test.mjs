import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {JSDOM} from 'jsdom';
import {createHealthHopeApp, emailForJob} from '../netlify/functions/_shared/health-hope-live.mjs';

const origin = 'http://127.0.0.1:3080';
const database = 'http://127.0.0.1:54321';
const lease = {id:'1fe75442-4666-4924-a23f-d618afe5ed0f',lease:'d28a37cc-2170-48da-ba64-3c26cb74dc63'};
const token = lease.id + '.' + 'e'.repeat(64);
const instant = '2027-01-08T00:00:00Z';
const join_url = 'https://zoom.us/j/000000000';
function app(fetcher) {
  const env = new Map(Object.entries({
    RVA_HHL_REGISTRATION_ENABLED:'true', RVA_HHL_MODE:'test', RVA_HHL_ORIGIN:origin, RVA_HHL_SUPABASE_URL:database,
    RVA_HHL_SUPABASE_ANON_KEY:'public-fixture', RVA_HHL_SUPABASE_SERVICE_ROLE_KEY:'service-fixture',
    RVA_HHL_NOTIFICATIONS_ENABLED:'true', RVA_HHL_WORKER_ENABLED:'true',
    RVA_HHL_EMAIL_FROM:'ReVitalized Academy <example@auth.revitalizedacademy.com>',
    RVA_HHL_EMAIL_REPLY_TO:'test@example.invalid', RVA_HHL_RESEND_API_KEY:'test-only', RVA_HHL_RESEND_WEBHOOK_SECRET:'test-only',
  }));
  return createHealthHopeApp(env,{fetcher,context:{site:{id:'local-review'}}});
}
function post(path, body, options = {}) {
  return new Request(origin + '/api/health-hope-live/' + path, {
    method:'POST', headers:{origin, 'Content-Type':'application/json', ...options}, body:JSON.stringify(body),
  });
}

test('worker ties private check-in to the claimed job and keeps the Zoom link out of the email', async () => {
  const calls = [];
  let claimed = false;
  const result = await app(async (url, init) => {
    const input = JSON.parse(init.body);
    calls.push({url,input});
    if (url.endsWith('/hhl_email_invitation')) return Response.json({token, guest_name:'Sam', guest_topic:'Daily walks'});
    if (url === 'https://api.resend.com/emails') return Response.json({id:'captured'});
    if (input.p_action === 'claim') {
      if (claimed) return Response.json(null);
      claimed = true;
      return Response.json(lease);
    }
    if (input.p_action === 'job') return Response.json({id:lease.id,kind:'confirmation',email:'guest@example.invalid',
      starts_at:instant, expires_at:new Date(Date.now() + 3600000), first_attempt_at:new Date(),join_url});
    return Response.json({});
  }).worker();
  assert.equal(result.processed,1);
  assert.deepEqual(calls[2], {url:database + '/rest/v1/rpc/hhl_email_invitation',input:{p_job_id:lease.id,p_lease:lease.lease}});
  const {text} = calls[3].input;
  assert.ok(text.includes(origin + '/api/health-hope-live/join#' + token));
  assert.match(text,/With Sam · Daily walks/);
  assert.ok(!text.includes(join_url));
  assert.equal(calls[4].input.p_data.state,'done');
  assert.throws(() => emailForJob({kind:'reminder', starts_at:instant,join_url},origin,{}), /invitation_unavailable/);
});

test('cancellation email identifies the Eastern date and offers another session without a joining link', () => {
  const {subject,text} = emailForJob({kind:'cancellation',starts_at:instant,join_url},origin);
  assert.match(subject,/Health & Hope Live canceled for Thursday, January 7, 2027.*7:00 PM EST/);
  assert.match(text,/Thursday, January 7, 2027.*7:00 PM EST has been canceled/);
  assert.match(text,/choose another free session at https:\/\/revitalizedacademy\.com\/health-hope-live/);
  assert.doesNotMatch(text,/\/join#|zoom\.us/i);
});

test('mail scanner GET, cross-origin and malformed requests cannot record check-ins', async () => {
  let calls = 0;
  const api = app(async () => { calls++; return Response.json({join_url}); });
  const page = await api.handle(new Request(origin + '/api/health-hope-live/join'));
  assert.equal(page.status,200);
  assert.match(page.headers.get('Content-Security-Policy'),/script-src 'sha256-/);
  assert.match(await page.text(),/Check in and join Zoom/);
  assert.equal((await api.handle(post('join',{token},{origin:'https://example.invalid'}))).status,403);
  assert.equal((await api.handle(post('join',{token:'malformed'}))).status,400);
  assert.equal(calls,0);
  assert.deepEqual(await (await api.handle(post('join',{token}))).json(),{join_url});
  assert.equal(calls,1);
  const refused = app(async () => Response.json({join_url:'https://zoom.us.example.invalid/j/123'}));
  assert.equal((await refused.handle(post('join',{token}))).status,409);
});

test('event operations use the current staff token and cannot elevate denied users', async () => {
  const calls = [];
  const api = app(async (url, init) => {
    calls.push({url, key:init.headers.apikey, auth:init.headers.Authorization, body:JSON.parse(init.body)});
    return Response.json({code:'42501'},{status:403});
  });
  for (const body of [
    {action:'guests',data:{session_id:lease.id}},
    {action:'session-save',data:{id:lease.id,revision:7,status:'cancelled',reason:'School break'}}
  ]) {
    assert.equal((await api.handle(post('staff',body))).status,401);
    assert.equal((await api.handle(post('staff',body,{Authorization:'Bearer staff-token'}))).status,403);
    assert.deepEqual(calls.splice(0),[{url:database+'/rest/v1/rpc/hhl_event_operations',key:'public-fixture',auth:'Bearer staff-token',
      body:{p_action:body.action,p_data:body.data}}]);
  }
});

function page(t,path) {
  const read = name => readFileSync(new URL('../'+name,import.meta.url),'utf8');
  const dom = new JSDOM(read(path+'.html'),{url:origin+'/'+path,runScripts:'outside-only'});
  t.after(() => dom.window.close());
  const w = dom.window;
  w.scrollTo = () => {};
  w.RVA_ENV = w.RVA_PUBLIC_CONFIG = {supabaseUrl:database,supabaseKey:'fixture'};
  return {w,read,doc:w.document};
}
const rendered = () => new Promise(resolve => setImmediate(resolve));

test('Event Operations opens the selected session from the heading or card, with editing only for managers',async t => {
  const first = {id:lease.id,revision:1,status:'published',regular_date:'2026-12-17',starts_at:'2026-12-17T23:30:00Z',
    closes_at:'2026-12-17T23:00:00Z',join_mode:'manual',guest_name:'Avery',registered:1,attended:0};
  const second = {...first,id:lease.lease,revision:2,status:'draft',regular_date:'2026-12-24',guest_name:'Sam',
    starts_at:'2026-12-24T23:30:00Z',closes_at:'2026-12-24T23:30:00Z'};
  for (const can_manage of [true,false]) {
    const {w,read,doc} = page(t,'portal/health-hope-live');
    w.HTMLDialogElement.prototype.showModal = function(){this.open=true;};
    const actor = {user:{id:'staff'},access_token:'fixture'};
    w.supabase = {createClient:() => ({auth:{getSession:async()=>({data:{session:actor}}),onAuthStateChange:()=>{}}})};
    const calls = [];
    w.fetch = async (_,init) => {
      calls.push(JSON.parse(init.body).action);
      return Response.json({can_manage,sessions:[second,first],settings:{},people:[]});
    };
    w.eval(read('portal/health-hope-live.js'));
    await rendered();
    const card = status => doc.querySelector('.hhl-session-card[data-status="'+status+'"]');
    const heading = card('published').querySelector('h3 button');
    assert.ok(heading);
    heading.click();
    const form = doc.getElementById('hhl-session-form');
    if (can_manage) {
      assert.equal(w.location.hash,'#scheduling');
      assert.equal(form.elements.id.value,first.id);
      assert.equal(form.elements.eastern_start.value,'2026-12-17T18:30');
      assert.equal(form.elements.eastern_close.value,'2026-12-17T18:00');
      assert.equal(doc.activeElement,form.elements.eastern_start);
      doc.querySelector('[data-hhl-page="event-operations"]').click();
      card('draft').querySelector('.hhl-session-calendar').click();
      assert.equal(w.location.hash,'#scheduling');
      assert.equal(form.elements.id.value,second.id);
      assert.equal(form.elements.revision.value,'2');
      assert.equal(form.elements.eastern_close.value,'');
      assert.equal(form.elements.guest_name.value,'Sam');
    } else {
      const detail = doc.querySelector('dialog[open]');
      assert.match(detail.textContent,/Avery/);
      assert.doesNotMatch(detail.textContent,/Sam/);
      assert.equal(detail.querySelector('form'),null);
      assert.equal(doc.getElementById('hhl-staff-management').hidden,true);
      assert.equal(form.elements.id.value,'');
      w.dispatchEvent(new w.Event('pagehide'));
      assert.equal(doc.querySelector('dialog[open]'),null);
    }
    assert.deepEqual(calls,['overview']);
  }
});

const savedSession = {id:lease.id, revision:7, regular_date:'2027-01-07', starts_at:instant,
  closes_at:'2027-01-07T23:45:00Z', join_mode:'zoom', zoom_meeting_id:'123456789',
  zoom_occurrence_id:'occurrence-7', public_note:'Later start'};
async function cancellationPage(t,{can_manage=true, conflict=false}={}) {
  const {w,read,doc} = page(t,'portal/health-hope-live');
  w.Date.now = () => Date.parse('2027-01-05T00:00:00Z');
  w.HTMLDialogElement.prototype.showModal = function(){this.open=true;};
  w.HTMLDialogElement.prototype.close = function(){this.open=false;this.dispatchEvent(new w.Event('close'));};
  const actor = {user:{id:'staff'},access_token:'fixture'};
  w.supabase = {createClient:() => ({auth:{getSession:async()=>({data:{session:actor}}),onAuthStateChange:()=>{}}})};
  const calls = [];
  const session = {...savedSession,status:'published',guest_name:'Sam',registered:2,attended:0};
  const past = {...session,id:lease.lease,regular_date:'2026-12-17',starts_at:'2026-12-17T23:30:00Z',closes_at:'2026-12-17T23:00:00Z'};
  w.fetch = async (_,init) => {
    const body = JSON.parse(init.body);
    calls.push(body);
    if (body.action === 'overview') return Response.json({can_manage,sessions:[past,session],settings:{},people:[]});
    if (conflict) return Response.json({error:'revision_changed'},{status:409});
    session.status = body.data.status;
    return Response.json({session_id:session.id});
  };
  w.eval(read('portal/health-hope-live.js'));
  await rendered();
  return {doc,calls,cancel:() => doc.querySelectorAll('.hhl-session-actions [aria-label^="Cancel session"]')};
}

test('Cancel session confirms the saved Eastern date, keeps its revision and Zoom binding and refreshes once', async t => {
  const {doc,calls,cancel} = await cancellationPage(t);
  assert.equal(cancel().length,1);
  const open = cancel()[0];
  assert.match(open.getAttribute('aria-label'),/Cancel session for Jan 7, 2027.*7:00 PM Eastern/);
  const edit = doc.getElementById('hhl-session-form');
  open.closest('article').querySelector('.hhl-session-open').click();
  assert.equal(edit.elements.status.querySelector('[value="cancelled"]').disabled,true);
  edit.elements.status.value = 'cancelled';
  edit.elements.reason.value = 'School break';
  edit.requestSubmit();
  await rendered();
  assert.deepEqual(calls.map(call=>call.action),['overview']);
  edit.elements.public_note.value = 'Unsaved note';
  doc.querySelector('[data-hhl-page="event-operations"]').click();
  open.click();
  const dialog = doc.querySelector('dialog[open]');
  assert.match(dialog.querySelector('h3').textContent,/Jan 7, 2027.*7:00 PM Eastern/);
  assert.equal(dialog.querySelector('form').checkValidity(),false);
  dialog.querySelector('input').value = '     ';
  dialog.querySelector('[type=submit]').click();
  assert.match(dialog.querySelector('[role=alert]').textContent,/reason/);
  dialog.querySelector('[type=button]').click();
  await rendered();
  assert.equal(doc.querySelector('dialog[open]'),null);
  assert.deepEqual(calls.map(call=>call.action),['overview']);
  open.click();
  doc.querySelector('dialog[open] input').value = '  School break  ';
  const submit = doc.querySelector('dialog[open] [type=submit]');
  submit.click();
  submit.click();
  await rendered();
  assert.deepEqual(calls.map(call=>call.action),['overview','session-save','overview']);
  assert.deepEqual(calls[1].data,{...savedSession,status:'cancelled',reason:'School break'});
  assert.equal(edit.elements.id.value,'');
  assert.equal(cancel().length,0);
  const card = doc.querySelector('.hhl-session-card[data-status="cancelled"]');
  assert.equal(card.querySelector('.hhl-session-actions button'),null);
  card.querySelector('.hhl-session-open').click();
  assert.match(doc.querySelector('dialog[open]').textContent,/Canceled/);
  assert.equal(edit.elements.id.value,'');
});

test('readers have no cancel button and a stale revision leaves the schedule unchanged', async t => {
  const reader = await cancellationPage(t,{can_manage:false});
  assert.equal(reader.cancel().length,0);
  const {doc,calls,cancel} = await cancellationPage(t,{conflict:true});
  cancel()[0].click();
  const dialog = doc.querySelector('dialog[open]');
  dialog.querySelector('input').value = 'School break';
  dialog.querySelector('[type=submit]').click();
  await rendered();
  assert.deepEqual(calls.map(call=>call.action),['overview','session-save']);
  assert.match(dialog.querySelector('[role=alert]').textContent,/Refresh.*Jan 7, 2027/);
  assert.equal(dialog.closest('article').dataset.status,'published');
  assert.equal(dialog.querySelector('[type=button]').disabled,false);
});

test('skipping a Thursday before its first draft also requires the Eastern date confirmation', async t => {
  const {doc,calls} = await cancellationPage(t);
  const form = doc.getElementById('hhl-session-form');
  doc.querySelector('[data-hhl-page="scheduling"]').click();
  form.elements.regular_date.value = '2027-01-28';
  form.elements.status.value = 'cancelled';
  form.elements.reason.value = 'School break';
  let prompt;
  doc.defaultView.confirm = text => { prompt = text; return false; };
  form.requestSubmit();
  await rendered();
  assert.match(prompt, /2027-01-28 18:30 Eastern/);
  assert.deepEqual(calls.map(call => call.action), ['overview']);
});

test('registered count filters guests, history retries visibly, Escape restores focus and clears private content',async t => {
  const {w,read,doc} = page(t,'portal/health-hope-live');
  const actor = {user:{id:'owner'},access_token:'owner-token'};
  w.supabase = {createClient:() => ({auth:{getSession:async()=>({data:{session:actor}}),onAuthStateChange:() => {}}})};
  const guest = {name:'Alex',email:'alex@example.invalid',contact_id:lease.id,registered:1,attended:1,link_checkins:1};
  const session = {id:lease.lease,status:'published',starts_at:instant,registered:1,attended:1,guest_name:'Avery'};
  const calls = [];
  let retry = false;
  w.fetch = async (_,init) => {
    const {action,data} = JSON.parse(init.body);
    calls.push({action,data});
    if (action === 'overview') return Response.json({can_manage:false,sessions:[session],settings:{},people:[guest]});
    if (action === 'guests') return Response.json({people:[guest]});
    if (!retry) { retry = true; return Response.json({error:'offline'},{status:503}); }
    return Response.json([{...session,status:'confirmed',registration_id:lease.id,registered_at:instant,
      attendance_method:'email_link',attended_at:instant},
      {status:'confirmed',session_status:'cancelled',registration_id:lease.lease,registered_at:instant,
        starts_at:new Date(Date.now()+86400000).toISOString()}]);
  };
  w.eval(read('portal/health-hope-live.js'));
  await rendered();
  doc.querySelector('.hhl-registered').click();
  await rendered();
  assert.equal(w.location.hash,'#registered-guests');
  assert.equal(calls.at(-1).data.session_id,session.id);
  const button = doc.querySelector('#hhl-staff-people article button');
  button.click();
  await rendered();
  const panel = doc.querySelector('#hhl-history-panel');
  assert.equal(panel.hidden,false);
  assert.equal(doc.activeElement,panel);
  assert.match(panel.textContent,/Try again/);
  doc.querySelector('#hhl-staff-history button').click();
  await rendered();
  assert.equal(calls.at(-1).data.contact_id,guest.contact_id);
  assert.match(panel.textContent,/Avery/);
  assert.match(panel.textContent,/Email link check-in/);
  const canceled = panel.querySelector('article:last-child');
  assert.match(canceled.textContent,/Canceled/);
  assert.ok(canceled.textContent.includes(lease.lease));
  assert.doesNotMatch(canceled.textContent,/Show private joining info/);
  panel.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Escape'}));
  assert.equal(panel.hidden,true);
  assert.equal(doc.activeElement,button);
  assert.equal(doc.querySelector('#hhl-staff-history').textContent,'');
});

test('Events gates schedule access, filters classes and clears when the member signs out',async t => {
  const {w,read,doc} = page(t,'member/events/index');
  let onAuth;
  const schedule = [
    {kind:'class',title:'Monday',starts_at:'2027-01-05T00:00:00Z',minutes:60,weekly:true},
    {kind:'health_hope',title:'Health & Hope Live',starts_at:instant,minutes:30,guest_name:'Avery'},
  ];
  const calls = [];
  w.supabase = {createClient:() => ({
    auth:{getUser:async()=>({data:{user:{id:lease.id}}}),onAuthStateChange:fn=>{onAuth=fn;}},
    rpc:async name=>{calls.push(name);return {data:name==='member_paid_access_allowed' ? true : schedule};},
  })};
  w.eval(read('member/events/events.js'));
  await rendered();
  assert.deepEqual(calls,['member_paid_access_allowed','my_member_events']);
  const list = doc.querySelector('#events');
  assert.equal(list.querySelectorAll('article').length,2);
  assert.match(list.textContent,/Avery/);
  doc.querySelector('[data-kind="class"]').click();
  assert.equal(list.querySelectorAll('article').length,1);
  assert.match(list.textContent,/Weekly/);
  assert.match(list.textContent,/7:00.*8:00.*PM ET/);
  onAuth('SIGNED_OUT');
  assert.equal(list.textContent,'');
  assert.equal(doc.querySelector('#schedule').hidden,true);
});

test('public schedule reads the gated session projection and displays speaker copy as text', async t => {
  const {w,doc,read} = page(t,'health-hope-live');
  const next = new Date(Date.now()+86400000*10).toISOString();
  const future = new Date(Date.now()+86400000*17).toISOString();
  const sessions = [
    {id:'first', status:'published',starts_at:next,closes_at:next,guest_name:'Sam',guest_topic:'Walking <daily>'},
    {id:'second', status:'published',starts_at:future,closes_at:future,guest_name:'Avery',guest_topic:'Another story'},
    {id:'draft', status:'draft',starts_at:next,closes_at:next,guest_name:'Hidden'},
    {id:'canceled', status:'cancelled',starts_at:next,closes_at:next,guest_name:'Canceled speaker'},
  ];
  const calls = [];
  const api = app(async (url,init) => {
    calls.push({url,input:JSON.parse(init.body)});
    return Response.json({sessions,timezone:'America/New_York'});
  });
  w.fetch = url => api.handle(new Request(origin+url));
  assert.match(doc.querySelector('script[defer]').src,/\/js\/health-hope-live\.js/);
  w.eval(read('js/health-hope-live.js'));
  await rendered();
  assert.deepEqual(calls,[{url:database+'/rest/v1/rpc/hhl_public_sessions',input:{}}]);
  const guest = doc.querySelector('[data-hhl-speaker]');
  assert.equal(guest.hidden,false);
  assert.equal(guest.textContent,'With Sam · Walking <daily>');
  assert.equal(guest.children.length,0);
  const select = doc.querySelector('#hhl-session');
  assert.equal(select.options.length,3);
  select.value='second';
  select.dispatchEvent(new w.Event('change'));
  assert.equal(doc.querySelector('#hhl-availability').textContent,'With Avery · Another story');
  assert.equal(doc.querySelector('#hhl-registration-form [type=submit]').disabled,false);
  assert.doesNotMatch(doc.body.textContent,/With Hidden|With Canceled speaker/);
});

test('public review schedule allows selection and blocks registration', async t => {
  const {w,doc,read} = page(t,'health-hope-live');
  doc.body.dataset.hhlRegistration='preview';
  const future = new Date(Date.now()+86400000*14).toISOString();
  const sessions = [{id:'fixture',status:'published',starts_at:future,closes_at:future,guest_name:'Avery',guest_topic:'Walking'}];
  const calls=[];
  w.fetch = async url => { calls.push(url); return Response.json({sessions}); };
  w.eval(read('js/health-hope-live.js'));
  await rendered();
  const form = doc.querySelector('#hhl-registration-form');
  assert.equal(form.querySelector('fieldset').disabled,true);
  assert.equal(form.querySelector('[type=submit]').disabled,true);
  const select = doc.querySelector('#hhl-session');
  assert.equal(select.disabled,false);
  select.value='fixture';
  select.dispatchEvent(new w.Event('change'));
  assert.match(doc.querySelector('#hhl-availability').textContent,/With Avery · Walking/);
  form.dispatchEvent(new w.Event('submit',{cancelable:true}));
  await rendered();
  assert.deepEqual(calls,['/api/health-hope-live/sessions']);
});

test('event cards distinguish live registration, protected classes, duplicates and stale sessions', async t => {
  const {w,doc,read} = page(t,'member/events/index');
  const future = new Date(Date.now()+7*86400000).toISOString();
  const original = {id:lease.id,kind:'class',title:'Rev Up <Monday>',starts_at:future,minutes:60,weekly:true};
  const schedule = [
    {id:lease.lease,kind:'health_hope',title:'Health & Hope Live',starts_at:future,minutes:30},
    {...original, description:'A <script>literal</script> description'},
    {...original,id:'restricted',can_join:false},
    {...original,id:'registered',registered:true},
    {...original,id:'started',starts_at:new Date(Date.now()-60000).toISOString()}
  ];
  let onAuth, complete;
  const writes=[];
  w.supabase = {createClient:() => ({
    auth:{getUser:async()=>({data:{user:{id:lease.id}}}),onAuthStateChange:fn=>{onAuth=fn;}},
    rpc(name,args) {
      if (name==='member_paid_access_allowed') return {data:true};
      if (name==='my_member_events') return {data:schedule};
      writes.push({name,...args});
      return {abortSignal:()=>new Promise(resolve=>{complete=resolve;})};
    }
  })};
  w.eval(read('member/events/events.js'));
  await rendered();
  const [live,group,restricted,registered,started]=doc.querySelectorAll('#events article');
  live.querySelector('summary').click();
  assert.ok(live.querySelector('details').open);
  assert.equal(live.querySelector('a').getAttribute('href'),'/health-hope-live?session='+lease.lease+'#hhl-registration-form');
  assert.equal(group.querySelector('script'),null);
  assert.match(group.textContent,/<script>literal/);
  for (const card of [restricted,registered,started]) assert.equal(card.querySelector('.register'),null);
  assert.match(registered.querySelector('.type').textContent,/Registered/);
  group.querySelector('summary').click();
  const button = group.querySelector('button');
  button.click(); button.click();
  assert.deepEqual(writes,[{name:'register_my_group_class',p_class_id:original.id,p_starts_at:future}]);
  complete({error:{code:'offline'}});
  await rendered();
  assert.equal(button.disabled,false);
  assert.match(group.textContent,/try again/);
  button.click();
  doc.querySelector('[data-kind="health_hope"]').click();
  complete({data:true});
  await rendered();
  doc.querySelector('[data-kind="class"]').click();
  assert.match(doc.querySelector('#events .type').textContent,/Registered/);
  assert.equal(group.querySelector('button'),null);
  onAuth('SIGNED_OUT');
  assert.equal(doc.querySelector('#events').textContent,'');
  button.click();
  assert.equal(writes.length,2);
});

test('only an open session can be selected by a member link and manual selection persists', async t => {
  const future = new Date(Date.now()+7*86400000).toISOString();
  const sessions = ['first','second','closed'].map(id=>({id,starts_at:future,status:'published',
    closes_at:id==='closed'?'2020-01-01T10:00Z':future}));
  for (const target of ['second','closed','missing']) {
    const {w,doc,read} = page(t,'health-hope-live');
    w.history.replaceState(null,'','?session='+target+'#hhl-registration-form');
    w.fetch=async()=>Response.json({sessions});
    let refresh;
    w.setInterval=(fn,delay)=>{if(delay===30000)refresh=fn;};
    w.eval(read('js/health-hope-live.js'));
    await rendered();
    const select = doc.querySelector('#hhl-session');
    assert.equal(select.value,target==='second'?target:'');
    if (target!=='second') assert.match(doc.querySelector('#hhl-availability').textContent,/unavailable/);
    select.value='first';
    select.dispatchEvent(new w.Event('change'));
    await refresh();
    assert.equal(select.value,'first');
    await refresh();
    assert.equal(select.value,'first');
  }
});

test('only event managers get a direct shortcut to schedule sessions and group classes', async t => {
  for (const can_manage of [false,true]) {
    const {w,doc,read} = page(t,'portal/health-hope-live');
    const actor = {user:{id:'owner'},access_token:'owner-token'};
    w.supabase = {createClient:() => ({auth:{getSession:async()=>({data:{session:actor}}),onAuthStateChange:()=>{}}})};
    w.fetch = async () => Response.json({can_manage,sessions:[],settings:{},classes:[],people:[],review_count:0});
    w.eval(read('portal/health-hope-live.js'));
    await rendered();
    const shortcut = doc.querySelector('.hhl-workspace-actions [data-hhl-page="scheduling"]');
    assert.equal(shortcut.hidden,!can_manage);
    shortcut.click();
    for (const id of ['hhl-session-form','hhl-class-form']) {
      assert.equal(doc.getElementById(id).closest('[data-hhl-view]').hidden,!can_manage);
    }
    if (can_manage) assert.equal(w.location.hash,'#scheduling');
  }
});

test('class groups require management, keep missing restrictions closed and discard late rosters on sign-out', async t => {
  for (const can_manage of [false, true]) {
    const {w,read,doc} = page(t,'portal/health-hope-live');
    const actor = {user:{id:'manager'},access_token:'manager-token'};
    const group = {id:lease.id,name:'Family <activity>'};
    const item = {id:lease.lease,title:'Balance',group_id:'unavailable',starts_at:instant,minutes:30,repeat:'once',status:'published',revision:1};
    let finish, requests = 0;
    w.HTMLDialogElement.prototype.showModal = function(){this.open=true;};
    w.HTMLDialogElement.prototype.close = function(){this.open=false;this.dispatchEvent(new w.Event('close'));};
    w.supabase = {createClient:() => ({
      auth:{getSession:async()=>({data:{session:actor}}),onAuthStateChange:()=>{}},
      rpc(name, params) {
        requests++;
        assert.equal(name,'hhl_event_operations');
        assert.deepEqual(JSON.parse(JSON.stringify(params)),{p_action:'group-roster',p_data:{group_id:group.id,query:''}});
        return {abortSignal:()=>new Promise(resolve=>{finish=resolve;})};
      },
    })};
    w.fetch = async () => Response.json({can_manage,sessions:[],settings:{},people:[],classes:can_manage?[item]:[],groups:[group]});
    w.eval(read('portal/health-hope-live.js'));
    await rendered();
    const el = id => doc.getElementById('hhl-'+id);
    const input = el('class-form').elements.group_id;
    assert.equal(el('manage-groups').hidden,!can_manage);
    assert.equal(input.disabled,!can_manage);
    if (!can_manage) {
      el('manage-groups').click();
      assert.equal(el('groups').open,false);
      assert.equal(requests,0);
      assert.doesNotMatch(el('groups').textContent,/Family/);
      continue;
    }
    el('classes').querySelector('button').click();
    assert.equal(input.checkValidity(),false);
    el('class-form').reset();
    assert.equal(input.checkValidity(),true);
    el('manage-groups').click();
    const picker = el('group-picker');
    assert.equal(picker.options[1].text,group.name);
    assert.equal(picker.querySelector('activity'),null);
    picker.value=group.id;
    picker.dispatchEvent(new w.Event('change'));
    await rendered();
    assert.equal(requests,1);
    assert.equal(el('group-controls').disabled,true);
    w.dispatchEvent(new w.Event('pagehide'));
    finish({data:{members:[{contact_id:lease.lease,name:'Late result'}],candidates:[]}});
    await rendered();
    assert.equal(el('groups').open,false);
    assert.doesNotMatch(el('groups').textContent,/Late result|Family/);
    assert.equal(input.disabled,true);
  }
});

test('Connect & Follow-Up stays in both registrant lists and schedules only for the signed-in staff user', async t => {
  const {w,doc,read} = page(t, 'portal/health-hope-live');
  w.HTMLDialogElement.prototype.showModal = function(){this.open=true;};
  w.HTMLDialogElement.prototype.close = function(){this.open=false;this.dispatchEvent(new w.Event('close'));};
  const guest = {name:'Taylor Guest',email:'guest@example.invalid',contact_id:lease.id,advocates:[]};
  const actor = {user:{id:'staff'},access_token:'fixture'};
  const written = [];
  w.supabase = {createClient:() => ({
    auth:{getSession:async()=>({data:{session:actor}}),onAuthStateChange:()=>{}},
    async rpc(name, row) {
      assert.equal(name, 'hhl_schedule_follow_up');
      written.push(row);
      return {data:lease.lease,error:null};
    }
  })};
  w.fetch = async (_,init) => Response.json(JSON.parse(init.body).action==='overview'
    ? {can_manage:true,sessions:[],settings:{},people:[]}
    : {people:[guest,{...guest,contact_id:null,registration_id:'unresolved'}],next_people:[guest],total:2});
  w.eval(read('portal/health-hope-live.js'));
  await rendered();
  for (const [pageName,id] of [['master-registrants','master'],['next-session-registrants','next']]) {
    doc.querySelector('[data-hhl-page="'+pageName+'"]').click();
    await rendered();
    const opener = doc.querySelector('#hhl-'+id+'-registrants button');
    assert.equal(opener.textContent, 'Connect & Follow-Up');
    opener.click();
    assert.equal(doc.querySelector('#hhl-connect-links a').href,'mailto:guest@example.invalid');
    assert.equal(w.location.hash,'#'+pageName);
    const form = doc.querySelector('#hhl-connect-form');
    form.elements.due.value='2027-02-12T14:05';
    form.requestSubmit();
    await rendered();
    assert.match(doc.querySelector('#hhl-connect-status').textContent,/scheduled/);
    assert.equal(written.at(-1).p_contact_id,guest.contact_id);
    assert.deepEqual(Object.keys(written.at(-1)).sort(),['p_contact_id','p_due_at','p_title']);
    doc.querySelector('#hhl-connect-close').click();
    assert.equal(doc.querySelector('#hhl-connect-name').textContent, '');
  }
  assert.equal(written.length,2);
  assert.ok(doc.querySelector('#hhl-master-registrants a[href="#review-queue"]'));
});

test('the group preview checks HHL workspace access with the signed-in TEST account', async t => {
  const {w,read} = page(t,'portal/health-hope-live');
  w.eval(read('portal/portal-dashboard-switcher.js'));
  const {checkHealthHope} = w.RVA_DASHBOARD_SWITCHER;
  const getSession = async () => ({access_token:'synthetic'});
  const target = 'https://ferlxtisjxdvkjkgkqiy.supabase.co';
  Object.assign(w.RVA_PUBLIC_CONFIG, {hhlClassGroupsPreview:true, supabaseUrl:target});
  const calls = [];
  const fetchImpl = async (url,options) => {
    calls.push({url,headers:options.headers,body:JSON.parse(options.body)});
    return Response.json({sessions:[]});
  };
  assert.equal(await checkHealthHope({getSession:async()=>null,fetchImpl}),false);
  assert.equal(calls.length,0);
  assert.equal(await checkHealthHope({getSession,fetchImpl}),true);
  assert.equal(calls[0].url,target+'/rest/v1/rpc/hhl_event_operations');
  assert.equal(calls[0].headers.apikey,'fixture');
  assert.equal(calls[0].headers.Authorization,'Bearer synthetic');
  assert.deepEqual(calls[0].body,{p_action:'overview',p_data:{query:''}});
  assert.equal(await checkHealthHope({getSession,fetchImpl:async()=>Response.json({}, {status:403})}),false);
  w.RVA_PUBLIC_CONFIG.supabaseUrl=database;
  assert.equal(await checkHealthHope({getSession,fetchImpl}),true);
  assert.equal(calls[1].url,'/api/health-hope-live/staff');
  assert.equal(calls[1].headers.apikey,undefined);
});

test('the coach roster route loads only managed groups and clears on sign-out',async t => {
  for (const coach of [true,false]) {
    const {w,read,doc} = page(t,'portal/health-hope-live');
    w.history.replaceState(null,'','#groups');
    const actor={user:{id:coach?'coach':'member'},access_token:'test'};
    const calls=[];
    const el = id=>doc.getElementById('hhl-'+id);
    w.HTMLDialogElement.prototype.showModal=function(){ this.open=true; };
    w.HTMLDialogElement.prototype.close=function(){ this.open=false; };
    w.supabase={createClient:()=>({
      auth:{getSession:async()=>({data:{session:actor}}),onAuthStateChange:()=>{}},
      rpc(name){
        calls.push(name);
        return {abortSignal:async()=>coach ? {data:[{id:lease.id,name:'Walking',group_type:'Club'}]} : {error:{code:'42501'}}};
      }
    })};
    w.eval(read('portal/health-hope-live.js'));
    await rendered();
    assert.deepEqual(calls,['my_managed_groups']);
    assert.equal(el('staff-management').hidden,true);
    assert.equal(el('groups').open,coach);
    assert.equal(el('coach-groups').hidden,!coach);
    if (coach) assert.match(el('group-picker').textContent,/Walking · Club/);
    else assert.match(el('staff-status').textContent,/cannot manage groups/);
    w.dispatchEvent(new w.Event('pagehide'));
    assert.equal(el('groups').open,false);
    assert.doesNotMatch(el('group-picker').textContent,/Walking/);
  }
});
