"""PR #333 hosted acceptance. Never logs credentials or saves browser state."""
from playwright.sync_api import sync_playwright, expect, TimeoutError as BrowserTimeout
from urllib.parse import urlparse
from pathlib import Path
import datetime, hashlib, json, re, sys, os, time, traceback
from datetime import date,timedelta
root=Path(__file__).resolve().parent
from namespace import HOSTED, PROJECT, BACKEND, PREFIX, RPC_BASE, ALLOWED_RPC, browser_origin, rest_allowed, is_fixture, target_origin
base=os.environ.get('APPROVED_PREVIEW_ORIGIN',target_origin())
SOURCE='0b0b79980db77d263e5a55da6e29e3f190c296ce'
ASSETS={
 "/enroll.html": "b9b85ac90d304f8da43fed2391a9cc537bfc20f0699954c08f780513734d9f16",
 "/js/enrollment88-family.js": "4dd547870e28e208d6b1f0bc2cf02f55213897489bea59e397725cdc1d830601",
 "/member/index.html": "34f8c442160d59e0438dc5ead3fd42e73a030b517fbef3182e11ea62989ee3b1",
 "/member/onboarding/index.html": "34f8c442160d59e0438dc5ead3fd42e73a030b517fbef3182e11ea62989ee3b1",
 "/member/onboarding/onboarding.js": "f06f8d998305b29f9d01db857141320a4a92760f96cdf03c965d63dbfcc99599",
 "/plans.html": "4c4d38d55af787bf6dcbf9aaf39be3a0952dead0bd1d875284b35a91af154643",
 "/portal/index.html": "5f03ed7b0fc83c1a3a353790ba156b67918f054e83ab10711be71ccf2b9736eb",
 "/portal/portal-action-center.js": "9617a45578849372cb9ca9596761f399969ca4966e857d32ad4b46e37a289ef0",
 "/portal/portal-agreements.js": "a1559cd4d78dced3db54442c0bbf2db2f3e8c024431871022ade5b0c9632811e",
 "/portal/portal-client-lifecycle.js": "d1af08aad36833a8942c2fa65e09367b044e4fb5f0ff8eb40db89ae5e0a21f7e",
 "/portal/portal-people-directory.js": "771ff136578e857302fbdeb18c28c9fc26e48f55ec302e01103f12633ceef7a0",
 "/portal/portal-programs.js": "788def25815e754d380106f15d60e67c114629fe0062d2d3d9bbdc1d4a64f6a2",
 "/portal/portal.js": "ed05179d727dcf093095a8d92629bf196dfe7f61626efa654e310dfece8558a1"
}
scope,environment=browser_origin(base)
project=PROJECT
backend=BACKEND
access_path=Path(os.environ.get('RVA333_ACCESS_FILE',root.parent/'schema-seed329'/'access.json'))
run_root=Path(os.environ.get('RVA333_RUN_DIR',root))
binary=os.environ.get('CHROMIUM_EXECUTABLE','/usr/bin/chromium')
owner_states=[]
failures=[]
last_event='initialization'
case_codes={'Probe':'T0','Public':'T1','Grove':'T2','Willow':'T3','Birch':'T4','Cedar':'T5','Catalog':'T6','Maple':'T7','Linden':'T8','Lake':'T9'}
workflow_cases=('Probe','Grove','Willow','Birch','Lake')
workflow_reads=frozenset(RPC_BASE+x for x in ('get_my_staff_access','production_client_enrollment_state','production_client_plan_options'))
os.umask(0o077)
timeline=[]
known={}
contexts=[]
def utc():
 return datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds")
def safe(payload):
 s=json.dumps(payload,ensure_ascii=False,indent=2)+'\n'
 if re.search(r'eyJ[a-zA-Z0-9_-]{30,}|sb_(publishable|secret)_|authorization\s*=|Bearer\s+',s,re.I):
  raise RuntimeError('Sensitive receipt refused')
 for x in [fixtures['owner'],*fixtures['clients'].values()]:
  if x.get('password') and x['password'] in s:raise RuntimeError('Credential refused')
 return s
def record(key,data):
 global last_event
 last_event=key
 result[key]=data
 (out/'browser.json').write_text(safe(result))
 print(utc(),case_codes[surname],key,flush=True)
def log_response(who,r):
 u=urlparse(r.url)
 if r.request.method=='OPTIONS':return
 if u.netloc==urlparse(backend).netloc and u.path.startswith(('/auth/','/rest/v1/','/functions/v1/')):
  path=u.path
  if not re.fullmatch('/[A-Za-z0-9_/-]+',path):return
  entry=dict(at=utc(),who=who,method=r.request.method,path=path,http=r.status)
  if path==RPC_BASE+'my_onboarding_context':contexts.append(r)
  if path==RPC_BASE+'production_client_enrollment_state' and r.status==200:owner_states.append(r)
  if r.status>=400 and (path.startswith(RPC_BASE) or path.startswith('/auth/')):failures.append(r)
  if path==RPC_BASE+'assign_enrollment_agreement' and r.request.method=='POST':
   entry['send']=r.request.post_data_json.get('p_send')
  timeline.append(entry)
  if r.status>=400 and (path.startswith(RPC_BASE) or path.startswith('/auth/')):print(utc(),who,r.status,path,flush=True)
 if u.netloc==urlparse(base).netloc and r.request.resource_type=='document':
  timeline.append(dict(at=utc(),who=who,route=u.path,http=r.status))
def guard(r,who):
 # Permit real responses only. Never rewrite a route, change an origin, or supply assets.
 req=r.request
 u=urlparse(req.url)
 host=u.scheme+'://'+u.netloc
 def refuse(reason):
  if reason:
   timeline.append(dict(at=utc(),who=who,violation=reason))
   print(utc(),who,reason,flush=True)
  return r.abort()
 if host==base:
  # Netlify adds its own review toolbar to every preview HTML response.
  # Block that optional script. Keep every application API fail-closed.
  if req.method=='GET' and req.resource_type=='script' and u.path.startswith('/.netlify/') and not u.path.startswith('/.netlify/functions/'):
   timeline.append(dict(at=utc(),who=who,blocked='Netlify preview script',resource=req.resource_type))
   return refuse(None)
  if req.method not in ('GET','HEAD','OPTIONS') or u.path.startswith(('/rest/','/auth/','/storage/','/functions/','/.netlify/','/api/')):
   timeline.append(dict(at=utc(),who=who,method=req.method,resource=req.resource_type,
                         path=u.path if re.fullmatch('/[a-zA-Z0-9._/-]{1,110}',u.path) else '[omitted]'))
   return refuse('Refused unexpected application-origin API')
  return r.continue_()
 if host==backend:
  if u.path.startswith('/rest/v1/'):
   if surname in ('Probe','Public') and u.path in ('/rest/v1/rpc/public_program_packages',RPC_BASE+'public_program_packages'):
    timeline.append(dict(at=utc(),who='public',optional_packages='blocked; static labels only'))
    return r.abort()
   if u.params or not rest_allowed(u.path,req.method):
    if re.fullmatch(r'/rest/v1/(rpc/)?[a-z_]{2,70}',u.path):return refuse('Refused unapproved REST route '+u.path)
    return refuse('Refused unapproved REST route')
   if req.method=='POST':
    if mode=='workflow' and u.path not in workflow_reads:
     return refuse('Workflow proof permits only staff enrollment reads')
    if mode=='trial' and u.path==RPC_BASE+'sign_client_agreement_atomic' and req.post_data_json.get('p_client_agreement_id')!=os.environ['RVA333_TRIAL_OFFER']:
     return refuse('Unexpected trial offer')
    if u.path==RPC_BASE+'assign_enrollment_agreement' and req.post_data_json.get('p_send') is not False:
     return refuse('Refused email delivery')
    if u.path==RPC_BASE+'staff_update_program':
     data=req.post_data_json
     if data.get('p_name')!=fixtures['program'] or data.get('p_program_code')!='test-program' or fixtures['program']!='TEST 329 Program':
      return refuse('Refused unexpected catalog target')
   return r.continue_()
  if u.path=='/auth/v1/user' and req.method in ('GET','OPTIONS'):return r.continue_()
  if u.path=='/auth/v1/token' and req.method in ('POST','OPTIONS') and u.query=='grant_type=password':
   if req.method=='POST':
    if mode=='workflow' and who!='owner':return refuse('Workflow proof requires staff only')
    info=fixtures['owner'] if who=='owner' else client
    if not is_fixture(info,'Owner' if who=='owner' else surname,fixtures['run_id']) or req.post_data_json.get('email')!=info['email']:
     return refuse('Refused non-fixture authentication')
   return r.continue_()
  return refuse('Refused backend outside permitted Auth and namespaced REST')
 if host in ('https://cdn.jsdelivr.net','https://fonts.googleapis.com','https://fonts.gstatic.com') and req.method=='GET':
  return r.continue_()
 return refuse(None)
def transport_error(who,req):
 u=urlparse(req.url)
 if u.hostname in [urlparse(base).hostname,urlparse(backend).hostname,'cdn.jsdelivr.net']:
  path=u.path
  if path.startswith(('/auth/','/rest/v1/rpc/')) or req.resource_type in ('script','document'):
   if surname in ('Probe','Public') and path.endswith('public_program_packages'):return
   if req.resource_type=='script':
    if u.hostname=='cdn.jsdelivr.net':
     path='/supabase-sdk.js' if 'supabase-js' in path else '/optional-library.js'
    elif path not in ('/runtime-config.js','/js/environment.js','/member/onboarding/onboarding.js',
                       '/member/intake/intake.js','/portal/portal.js','/portal/portal-agreements.js',
                       '/portal/portal-programs.js','/portal/portal-client-lifecycle.js','/js/enrollment88-family.js'):
     return
   if not re.fullmatch(r'/[a-zA-Z0-9_./-]{0,160}',path):path='[omitted]'
   reason=req.failure or ''
   if not re.fullmatch(r'net::[A-Z0-9_]+',reason):reason='unavailable'
   entry=dict(who=who,at=utc(),host=u.hostname,path=path,failed=reason[:120])
   timeline.append(entry)
   print(utc(),who,'request failed',u.hostname,path,reason[:100],flush=True)
def tab(browser,who='member'):
 c=browser.new_context(viewport={'width':1440,'height':1750},locale='en-CA',timezone_id='America/Toronto',service_workers='block')
 c.route('**/*',lambda r:guard(r,who))
 c.route_web_socket('**/*',lambda ws:ws.close())
 c.on('response',lambda r:log_response(who,r))
 c.on('requestfailed',lambda r:transport_error(who,r))
 p=c.new_page()
 p.set_default_timeout(40000)
 expect.set_options(timeout=30000)
 p.on('pageerror',lambda e:print(utc(),who,'script error',type(e).__name__,flush=True))
 return p
def rpc(endpoint):
 return lambda r:r.request.method=='POST' and r.url.split('?')[0]==backend+RPC_BASE+endpoint
def get_context(key,full,agreement_signed=None):
 assert contexts
 r=contexts[-1]
 assert r.status==200
 data=r.json()
 result_data={'http':r.status,**{k:data.get(k) for k in ('access_state','full_access')}}
 for field,allowed in {'agreements':('client_agreement_id','status','content_hash','accepted_signatures','required_client_signatures','signer_role'),
                       'enrollments':('activation_id','program_code','program_name','payment_satisfied','requirements_complete','catalog_only','payment_status','external_payment')}.items():
  result_data[field]=[{k:item[k] for k in allowed if k in item} for item in data.get(field,[])]
 assert all(not e.get('payment_url') for e in data.get('enrollments',[]))
 result_data['payment_url_present']=False
 record(key,result_data)
 assert data.get('full_access') is full
 if agreement_signed is not None:
  assert len(data['agreements'])==1 and (data['agreements'][0]['status']=='signed') is agreement_signed
 return result_data
def login(page,staff=True,trial=False):
 path='/portal/' if staff else '/member/'
 response=page.goto(base+path,wait_until='domcontentloaded')
 assert response.status==200 and page.url.split('#')[0]==base+path
 env=page.evaluate('''()=>{const c=window.RVA_ENV;if(!c || !c.allowedOrigins.includes(location.origin))return null;return {environment:c.environment,projectRef:c.projectRef,appOrigin:c.appOrigin,paymentMode:c.paymentMode,supabaseUrl:c.supabaseUrl}}''')
 assert env and env.get("appOrigin") in (base,HOSTED)
 assert env==dict(environment=environment,projectRef=project,appOrigin=env["appOrigin"],paymentMode='synthetic',supabaseUrl=backend)
 if trial:assert surname=='Probe' and mode=='trial' and not staff
 info=fixtures['owner'] if staff or trial else client
 email=info['email']
 assert is_fixture(info,'Owner' if staff or trial else surname,fixtures['run_id'])
 page.locator('#login-email' if staff else '#email').fill(email)
 page.locator('#login-password' if staff else '#password').fill(info['password'])
 with page.expect_response(lambda r:r.request.method=='POST' and r.url.startswith(backend+'/auth/v1/token?grant_type=password')) as resp:
  page.locator('#login-form [type=submit]').click()
 assert resp.value.status==200
 me=resp.value.json()['user']
 assert me['email'].lower()==email.lower() and me.get('email_confirmed_at')
 assert me['id']==info['id'] and me['app_metadata'].get('rva329_test_run')==fixtures['run_id']
 record('staff login' if staff else 'member login',dict(email=email,status=resp.value.status,url=page.url.split('#')[0],verified=True,runtime=env))
def stamp(p):
 addr=base+'/enrollment-corrections-preview-build.json'
 r=p.goto(addr,wait_until='domcontentloaded',timeout=35000)
 assert r.url==addr and r.status==200
 d=r.json()
 assert d.get('projectRef')==project and re.fullmatch('[a-f0-9]{40}',d.get('commit',''))
 assert d['commit']==os.environ.get('APPROVED_PREVIEW_COMMIT',SOURCE)
 assert d.get('sourceCommit',d['commit'])==SOURCE
 assert d.get('assets')==ASSETS
 record('deployment',dict(at=utc(),origin=base,commit=d['commit'],sourceCommit=SOURCE,verified_manifest_assets=len(ASSETS),project=project,application_scope=scope,api_prefix=PREFIX,auth='Supabase verified test account'))
def binding():
 if not __debug__:raise RuntimeError('Assertions required')
 global fixtures,surname,out,result,client,full_name,mode
 assert os.environ.get('APPROVED_PREVIEW_TARGET')==project
 surname=sys.argv[1]
 assert surname in case_codes
 if surname in ('Probe','Public') and sys.argv[2:]!=['trial']:
  fixtures={'owner':{},'clients':{}}
 else:
  f=access_path
  assert f.is_file() and not f.is_symlink() and (f.stat().st_mode & 0o077)==0
  fixtures=json.loads(f.read_text())
  assert is_fixture(fixtures['owner'],'Owner',fixtures['run_id'])
  assert fixtures['program']=='TEST 329 Program'
 mode=sys.argv[2] if len(sys.argv)>2 else 'run'
 if mode=='workflow':
  assert surname in workflow_cases and sys.argv[2:]==['workflow'] and not os.environ.get('RVA333_TRIAL_OFFER')
 else:assert surname!='Lake'
 client=fixtures['clients'].get(surname,{})
 if surname=='Lake':
  # The seeded no-enrollment control is a plain contact with no Auth account.
  client=dict(first='Taylor',last='Lake',email='test-329-lake-'+fixtures['run_id']+'@example.invalid')
 full_name=(client.get('first','')+' '+client.get('last','')).strip()
 if mode=='workflow' and surname!='Probe':assert full_name=='Taylor '+surname
 if client and surname!='Lake':
  assert is_fixture(client,surname,fixtures['run_id'])
  assert len(full_name)>3
 out=run_root/('evidence-'+scope)/surname
 out.mkdir(exist_ok=True,parents=True)
 fn=out/'browser.json'
 if mode=='workflow':assert not fn.exists()
 if fn.exists() and mode=='run':mode='retry'
 result=json.loads(fn.read_text()) if fn.exists() else {}
 if 'deployment' in result:
  assert result['deployment']['origin']==base and result['deployment']['commit']==os.environ.get('APPROVED_PREVIEW_COMMIT',SOURCE) and result['deployment']['sourceCommit']==SOURCE
 if 'staff login' in result:assert result['staff login']['email']==fixtures['owner']['email']

def snap(locator,name):
 locator.scroll_into_view_if_needed()
 locator.page.wait_for_timeout(140)
 for i in range(3):
  try:
   locator.screenshot(path=out/(name+'.png'),animations='disabled')
   return
  except Exception as e:
   if i==2 or 'Element is not attached' not in str(e):raise
   locator.page.wait_for_timeout(1000)
def nav(p,key):
 p.locator('.ra-nav-item[data-workspace='+key+']').first.click()
def stats(p):
 return {'state':p.locator('#lifecycle-state').inner_text(),'next':p.locator('#lifecycle-next').inner_text(),'status':p.locator('#lifecycle-status').inner_text()}
def people(p,stage):
 nav(p,'people')
 p.fill('#people-search-input',full_name)
 expect(p.locator('#people-result-count')).to_contain_text('1 total')
 rows=p.locator('#contacts-body tr')
 expect(rows).to_have_count(1)
 expect(rows.first).to_contain_text(full_name)
 expect(rows.first).to_contain_text(client['email'])
 if stage=='workflow':
  cell=rows.first.locator('td:nth-child(5)')
  expect(cell).to_have_text('No workflow record')
  record('People enrollment',cell.text_content())
 if stage in ('first','workflow'):
  record('people',rows.all_inner_texts())
  snap(p.locator('.contacts-panel'),'01-people')
 rows.first.click()
 expect(p.locator('#client-lifecycle-section')).to_be_visible()
 expect(p.locator('#lifecycle-state')).to_contain_text(client['email'])
 p.wait_for_timeout(250)
 record('staff '+stage,stats(p))
 if stage in ['first','external','issued intensive','issued foundations','mismatched profile']:assert 'Enrollment is complete' not in stats(p)['next']
def workflow(p):
 login(p)
 people(p,'workflow')
 card=p.locator('#contact-journey-grid .journey-card').filter(has=p.locator('span',has_text=re.compile('^Enrollment$')))
 expect(card.locator('strong')).to_have_text('No Workflow Record')
 expect(card.locator('small')).to_have_text('Check member access separately.')
 record('Enrollment card',card.text_content())
 current=state()
 active=surname in ('Grove','Willow')
 if active:
  expected='Member access is active. The enrollment workflow record is missing. Review the enrollment history.'
 elif surname=='Birch':
  expected='An agreement has not been assigned. Select Prepare Agreement and assign the current contract.'
 else:
  assert surname=='Lake'
  expected='Enrollment not started. Choose a program and plan.'
 expect(p.locator('#lifecycle-next')).to_have_text(expected)
 snapshot=stats(p)
 endpoints={path:[row['http'] for row in timeline if row.get('path')==path] for path in sorted(workflow_reads)}
 fields=('enrollment_created','member_access','membership_status','activation_status','ready_for_access',
         'account_claimed','agreement_status','signing_blocker','program_code','terms_locked')
 record('workflow',dict(record=surname,readOnly=True,expected=expected,ui=snapshot,http=endpoints,
                        enrollment={k:current.get(k) for k in fields}))
 snap(p.locator('#client-lifecycle-section'),'02-workflow')
 assert snapshot['next']==expected and stats(p)['next']==expected
 assert all(values and all(code==200 for code in values) for values in endpoints.values())
 assert current['enrollment_created'] is (surname!='Lake')
 if active:
  assert current['member_access']=='active' and current['membership_status']=='active'
  assert current['activation_status']=='active' and current['ready_for_access'] is True
  assert current['account_claimed'] is True and current['agreement_status']=='signed'
  assert 'Enrollment not started' not in snapshot['next'] and 'Enrollment is complete' not in snapshot['next']
 elif surname=='Birch':
  assert current['agreement_status']=='not_sent' and current['signing_blocker']==expected
 else:assert not current.get('activation_id')
def select(p,prog,plan,stage):
 p.click('#lifecycle-choose-program')
 if stage=='first':
  record('initial picker',{'program':p.locator('#lifecycle-program').input_value(),'plan':p.locator('#lifecycle-plan').input_value(),'saveDisabled':p.locator('#lifecycle-save-enrollment').is_disabled()})
  record('programs',p.locator('#lifecycle-program option').all_text_contents())
  assert result['initial picker']=={'program':'','plan':'','saveDisabled':True}
  assert '6-Month Wellness Intensive' in result['programs']
  assert '12-Month Total Wellness Intensive' in result['programs']
  assert 'Vitality Accelerator' in result['programs']
  snap(p.locator('#lifecycle-enrollment-form'),'01-empty')
 p.select_option('#lifecycle-program',prog)
 p.select_option('#lifecycle-plan',plan)
 record('options '+stage,p.locator('#lifecycle-plan option').evaluate_all('els=>els.map(el=>[el.textContent,el.value,el.disabled])'))
 snap(p.locator('#lifecycle-enrollment-form'),'02-'+stage+'-picker')
 with p.expect_response(rpc('save_production_client_plan_intent')) as resp:p.click('#lifecycle-save-enrollment')
 data=resp.value.json()
 record('save '+stage,{'http':resp.value.status,**{k:data[k] for k in ('activation_id','program_code','program_name','plan_code','agreement_status','payment_status','membership_status','member_access','agreement_mapping_ready','signing_blocker','message','last_correction','fixed_total_cents','terms_locked') if k in data}})
 if not resp.value.ok:return False
 expect(p.locator('#lifecycle-enrollment-form')).to_be_hidden()
 expect(p.locator('#lifecycle-status')).to_contain_text('Enrollment plan saved.')
 expect(p.locator('#lifecycle-state')).to_contain_text(data['program_name'])
 expect(p.locator('#lifecycle-next')).not_to_be_empty()
 p.wait_for_timeout(160)
 record('saved '+stage,stats(p))
 snap(p.locator('#client-lifecycle-section'),'03-'+stage+'-saved')
 return True
def assign(p,stage):
 p.click('#lifecycle-prepare-agreement')
 sel=p.locator('#client-agreement-template-select')
 expect(sel).to_be_visible()
 record('agreement choices '+stage,p.locator('#client-agreement-template-select option').all_text_contents())
 labels=sel.locator('option').all_text_contents()
 choices=[i for i,name in enumerate(labels) if 'test' in name.lower() and stage in name.lower()]
 assert len(choices)==1
 with p.expect_response(rpc('production_client_enrollment_state')) as ready:
  sel.select_option(index=choices[0])
 assert ready.value.ok
 expect(p.locator('#contract-program-name')).not_to_have_value('')
 p.wait_for_timeout(180)
 p.locator('#client-agreement-send-now').uncheck()
 assert not p.locator('#client-agreement-send-now').is_checked()
 record('send '+stage,p.locator('#client-agreement-send-now').is_checked())
 snap(p.locator('#client-agreement-assign-form'),'04-'+stage+'-agreement-form')
 with p.expect_response(rpc('assign_enrollment_agreement')) as resp:p.click('#client-agreement-assign-form [type=submit]')
 record('agreement '+stage,{'http':resp.value.status,'id':resp.value.json()})
 assert resp.value.ok
 assert resp.value.request.post_data_json['p_send'] is False
 expect(p.locator('#client-agreement-assign-form')).to_be_hidden()
 p.reload()
 people(p,'issued '+stage)
 snap(p.locator('#client-lifecycle-section'),'05-'+stage+'-agreement-saved')
def reopen(p):edit(p,False)
def edit(p,change=True):
 login(p)
 nav(p,'programs')
 card=p.locator('.program-catalog-card').filter(has_text=fixtures['program'])
 desc='TEST coaching package with weekly progress reviews.'
 included=['Welcome session','Weekly progress review','Closing checklist']
 fields=p.locator('#program-catalog-form')
 if change:
  card.get_by_text('Edit Program').click()
  expect(fields.locator('[name=program_name]')).to_have_value(fixtures['program'])
  current_price=fields.locator('[name=one_time_cents]').input_value()
  if current_price=='149.25':
   expect(fields.locator('[name=description]')).to_have_value(desc)
   expect(fields.locator('[name=inclusions]')).to_have_value('\n'.join(included))
   p.reload()
   nav(p,'programs')
   change=False
  else:assert current_price=='139.25'
 if change:
  fields.locator('[name=description]').fill(desc)
  fields.locator('[name=inclusions]').fill('\n'.join(included))
  fields.locator('[name=one_time_cents]').fill('149.25')
  expect(fields.locator('[name=program_name]')).to_have_value(fixtures['program'])
  if fields.locator('[name=currency]').is_enabled():fields.locator('[name=currency]').select_option('CAD')
  snap(fields,'01-program-edit')
  with p.expect_response(rpc('staff_update_program')) as resp:fields.locator('[type=submit]').click()
  assert resp.value.ok
  data=resp.value.json()
  record('program edit',dict(http=resp.value.status,name=data['name'],description=data['metadata']['description'],included=data['metadata']['inclusions'],price=data['pricing']['one_time_cents'],currency=data['pricing']['currency']))
  expect(fields).to_have_count(0)
  p.reload()
  nav(p,'programs')
 p.wait_for_timeout(1800)
 expect(card).to_contain_text(desc)
 for x in included:expect(card).to_contain_text(x)
 snap(card,'02-program-card')
 card.get_by_text('Edit Program').click()
 expect(fields.locator('[name=description]')).to_have_value(desc)
 expect(fields.locator('[name=inclusions]')).to_have_value('\n'.join(included))
 expect(fields.locator('[name=one_time_cents]')).to_have_value('149.25')
 expect(fields.locator('[name=currency]')).to_be_disabled()
 expect(fields).to_contain_text('One-time price (CAD)')
 record('program editor reopened',dict(currencyLabel=fields.locator('[name=one_time_cents]').locator('..').inner_text(),currencyDisabled=fields.locator('[name=currency]').is_disabled(),description=fields.locator('[name=description]').input_value(),included=fields.locator('[name=inclusions]').input_value(),price=fields.locator('[name=one_time_cents]').input_value()))
 snap(fields,'03-program-reopened')

def payment(p,deposit=300000,n=5,frequency='monthly',phased=False):
 start='2027-02-01' if phased else '2027-01-01'
 target=300000 if phased else max(300000,deposit)
 p.click('#lifecycle-record-external')
 if p.locator('#lifecycle-threshold').count():
  record('threshold default',p.locator('#lifecycle-threshold').input_value())
  assert float(result['threshold default'])==3000
  if deposit<300000 and not phased:
   target=deposit
   p.fill('#lifecycle-threshold',f'{deposit/100:.2f}')
 with p.expect_response(rpc('preview_external_enrollment_deposit')) as resp:
  p.fill('#lifecycle-deposit',f'{deposit/100:.2f}')
  if phased:
   p.select_option('#lifecycle-deposit-frequency','weekly')
   p.fill('#lifecycle-deposit-count','2')
   p.fill('#lifecycle-deposit-first-due','2027-01-01')
  if n:
   p.select_option('#lifecycle-frequency',frequency)
   p.fill('#lifecycle-installment-count',str(n))
   p.fill('#lifecycle-first-due',start)
  else:expect(p.locator('#lifecycle-installments')).to_be_hidden()
 assert resp.value.ok
 preview=resp.value.json()
 expected=[]
 for i in range(n):
  when=date(2027,(2 if phased else 1)+i,1) if frequency=='monthly' else date(2027,1,1)+timedelta(days=(7 if frequency=='weekly' else 14)*i)
  expected.append({'due_date':str(when),'amount_cents':(900000-target)//n+(1 if i<(900000-target)%n else 0)})
 record('preview',preview)
 assert preview['schedule']==expected
 assert sum(x['amount_cents'] for x in expected)+target==900000
 if phased:
  phase1=[{'due_date':d,'amount_cents':100000} for d in ('2027-01-01','2027-01-08')]
  assert preview.get('deposit_schedule',preview.get('deposit_plan',{}).get('schedule'))==phase1
  assert preview['threshold_met'] is False
  assert preview['threshold_cents']==300000
 expect(p.locator('#lifecycle-save-external')).to_be_enabled()
 previewItems=p.locator('#lifecycle-external-schedule li').all_inner_texts()
 if phased:previewItems=previewItems[-n:]
 assert len(previewItems)==n
 for i,item in enumerate(expected):
  assert item['due_date'] in previewItems[i] and f"{item['amount_cents']/100:,.2f}" in previewItems[i]
 record('auto calculation',dict(http=resp.value.status,summary=p.locator('#lifecycle-external-total').inner_text(),schedule=previewItems,expected=expected))
 snap(p.locator('#lifecycle-external-form'),'06-payment-preview')
 with p.expect_response(rpc('record_external_enrollment_deposit')) as resp:
  p.click('#lifecycle-save-external')
 assert resp.value.ok
 data=resp.value.json()
 record('payment',dict(http=resp.value.status,activation=data['activation_id'],payment=data['external_payment'],satisfied=data['payment_satisfied'],access=data['member_access']))
 for key in ['currency','total_cents','deposit_cents','installment_count','first_due_date','schedule']:assert data['external_payment'][key]==preview[key]
 assert data['member_access']!='active' and data['payment_satisfied']!=phased
 p.reload()
 people(p,'external')
 expect(p.locator('#lifecycle-request-payment')).to_be_disabled()
 if n:
  p.locator('#lifecycle-state summary').first.click()
  if not phased:assert p.locator('#lifecycle-state details li').all_inner_texts()==previewItems
 snap(p.locator('#client-lifecycle-section'),'07-recorded-external')
def member(p,phased=False,signedin=False):
 if not signedin:login(p,False)
 expect(p.locator('#agreements form')).to_be_visible()
 expect(p.locator('#agreements details[open]')).to_be_visible()
 expect(p.locator('#agreements .agreement-copy').first).to_contain_text('6-Month Wellness Intensive')
 assert p.locator('#agreements form').count()==1
 assert p.locator('#enrollments a[href="/member/intake/"]').count()==0
 assert p.locator('#account-panel article').first.locator('form').count()==1
 assert p.locator('#agreements').first.bounding_box()['y']<p.locator('#enrollments').first.bounding_box()['y']
 expect(p.locator('#agreements details summary').first).to_be_in_viewport()
 contract=p.locator('#agreements .agreement-copy').first.inner_text()
 assert '9000.00' in contract.replace(',','')
 for row in result['payment']['payment']['schedule']:assert row['due_date'] in contract and f"{row['amount_cents']/100:.2f}" in contract.replace(',','')
 if phased:assert '2027-01-01' in contract and '2027-01-08' in contract
 text=p.locator('main').inner_text()
 assert not re.search('Payment Required|Awaiting Payment|Use the private payment link|Pay in full|TEST Foundations agreement',text,re.I)
 assert p.locator('a[href*="/pay/"]').count()==0
 get_context('member RPC before signing',False,False)
 record('first screen',dict(text=text,firstArticle=p.locator('#account-panel article').first.inner_text(),signY=p.locator('#agreements form button').bounding_box()['y'],paymentLinks=0))
 snap(p.locator('main'),'10-login')
 ext=result['payment']['payment']
 if phased:
  for summary in p.locator('#enrollments details summary').all():summary.click()
  assert p.locator('#enrollments details li').count()==7
  record('member schedules',p.locator('#enrollments details li').all_inner_texts())
  snap(p.locator('#enrollments'),'11-member-schedule')
 if ext['installment_count'] and not phased:
  p.locator('#enrollments details summary').last.click()
  rows=p.locator('#enrollments details li').all_inner_texts()
  assert len(rows)==len(ext['schedule'])
  for row,item in zip(rows,ext['schedule']):
   assert item['due_date'] in row and f"{item['amount_cents']/100:,.2f}" in row
  record('member schedule',rows)
  snap(p.locator('#enrollments'),'11-member-schedule')
 elif not phased and ext['deposit_cents']==900000:
  expect(p.locator('#enrollments')).to_contain_text('Paid in full externally')
 p.locator('#agreements form input[autocomplete=name]').fill(full_name)
 p.locator('#agreements form input[type=checkbox]').check()
 with p.expect_response(rpc('sign_client_agreement_atomic')) as resp:p.click('#agreements form button')
 sign_payload=resp.value.request.post_data_json
 record('signature',dict(http=resp.value.status,acceptance=resp.value.json(),agreement=sign_payload['p_client_agreement_id'],hash=sign_payload['p_expected_content_hash']))
 assert result['member RPC before signing']['agreements'][0]['content_hash']==sign_payload['p_expected_content_hash']
 assert resp.value.ok
 if phased:
  expect(p.locator('#agreements')).to_contain_text('Agreement Signed')
  expect(p.locator('a[href="/member/intake/"]')).to_have_count(0)
  record('signed before threshold',p.locator('main').inner_text())
  snap(p.locator('main'),'12-phase-one-signed')
  get_context('member RPC before threshold',False,True)
  intake_denied(p)
  return
 activated(p)
def intake_denied(p):
  direct=p.context.new_page()
  with direct.expect_response(rpc('mk4_intake')) as blocked:
   direct.goto(base+'/member/intake/')
  expect(direct.locator('main')).to_contain_text('Profile unavailable')
  assert blocked.value.status==403 and blocked.value.json()['code']=='42501'
  record('direct intake before threshold',dict(http=blocked.value.status,code=blocked.value.json()['code'],text=direct.locator('main').inner_text()))
  snap(direct.locator('main'),'12-direct-intake')
  direct.close()
def activated(p):
 intake=p.locator('a[href="/member/intake/"]')
 expect(intake).to_be_visible()
 get_context('member RPC after activation',True,True)
 expect(p.locator('#agreements')).to_contain_text('Agreement Signed')
 expect(p.locator('#agreements form')).to_have_count(0)
 record('activation',p.locator('#account-panel').inner_text())
 snap(p.locator('main'),'12-signed')
 with p.expect_response(rpc('mk4_intake')) as resp:intake.click()
 assert resp.value.ok
 expect(p.locator('#profile form textarea[name=lead1]')).to_be_editable()
 assert p.url==base+'/member/intake/'
 record('intake',dict(http=resp.value.status,url=p.url,heading=p.locator('h1').inner_text(),fields=p.locator('#profile form textarea').count(),progress=p.locator('#profile form small').inner_text()))
 snap(p.locator('main'),'13-intake')
def done(p):
 p.reload()
 people(p,'signed')
 expect(p.locator('#lifecycle-choose-program')).to_be_disabled()
 expect(p.locator('#lifecycle-state')).to_contain_text('Locked')
 expect(p.locator('#lifecycle-state')).to_contain_text('active')
 assert 'Enrollment is complete' not in stats(p)['next']
 record('status after signature',stats(p))
 snap(p.locator('#client-lifecycle-section'),'14-locked')
def intensive(p):
 assert select(p,'total-wellness-6','catalog:total-wellness-6:one_time','switch')
 assert result['save switch']['fixed_total_cents']==900000
def extras(p):
 login(p)
 people(p,'first')
 intensive(p)
 payment(p,*{'Birch':(450000,10,'biweekly'),'Cedar':(300000,9,'monthly'),'Linden':(100025,7,'weekly'),'Maple':(900000,0,None)}[surname])
def phase(p):
 login(p)
 people(p,'first')
 intensive(p)
 payment(p,100000,5,'monthly',True)
 assign(p,'intensive')
 phase_resume(p,False)
def phase_resume(p,relogin=True):
 if relogin:login(p)
 m=tab(p.context.browser)
 member(m,True)
 receipt_loop(p,m,1)
def receipt_loop(p,m,start):
 p.reload();people(p,'awaiting deposit')
 for index in range(start,3):
  expect(p.locator('#lifecycle-state')).to_contain_text('$'+str(index)+',000.00 received')
  assert 'receipt '+str(index) not in result
  p.fill('#lifecycle-receipt-amount','1000')
  with p.expect_response(rpc('record_external_enrollment_receipt')) as resp:p.click('#lifecycle-save-receipt')
  assert resp.value.ok
  data=resp.value.json()
  plan=data['external_payment']
  record('receipt '+str(index),dict(http=resp.value.status,access=data['member_access'],paymentSatisfied=data['payment_satisfied'],payment=plan))
  assert plan['paid_cents']==100000*(index+1) and plan['threshold_met']==(index==2)
  assert data['payment_satisfied']==(index==2)
  assert (data['member_access']=='active')==(index==2)
  assert plan['schedule']==result['preview']['schedule']
  expect(p.locator('#lifecycle-state')).to_contain_text('$'+str(index+1)+',000.00 received')
  snap(p.locator('#client-lifecycle-section'),'receipt-'+str(index))
  with m.expect_response(rpc('my_onboarding_context')) as fresh:
   m.click('#refresh')
  assert fresh.value.ok
  expect(m.locator('#enrollments')).to_contain_text(re.compile('CAD.{1}'+str(index+1)+',000.00 paid externally'))
  m.wait_for_timeout(480)
  get_context('member RPC after receipt '+str(index),index==2,True)
  record('member after receipt '+str(index),m.locator('main').inner_text())
  if index==1:expect(m.locator('a[href="/member/intake/"]')).to_have_count(0)
 activated(m)
 done(p)
def first_resume(p,again=True):
 if again:
  login(p)
  people(p,'issued intensive')
 m=tab(p.context.browser)
 login(m,False)
 expect(m.locator('#agreements form')).to_be_visible()
 expect(m.locator('#agreements details[open]')).to_be_visible()
 expect(m.locator('#agreements details summary').first).to_be_in_viewport()
 assert m.locator('#account-panel article').first.locator('form').count()==1
 assert m.locator('a[href*="/pay/"]').count()==0
 assert not re.search('Payment Required|Awaiting Payment|Pay in full',m.locator('main').inner_text(),re.I)
 expect(m.locator('#agreements .agreement-copy').first).to_contain_text('6-Month Wellness Intensive')
 record('before deposit login',dict(firstArticle=m.locator('#account-panel article').first.inner_text(),screen=m.locator('main').inner_text(),paymentLinks=0))
 snap(m.locator('main'),'08-before-deposit')
 initial=get_context('member RPC before deposit',False,False)
 assert not initial['enrollments'][0].get('external_payment')
 payment(p)
 m.fill('#agreements input[autocomplete=name]',full_name)
 m.check('#agreements input[type=checkbox]')
 with m.expect_response(rpc('sign_client_agreement_atomic')) as stale:m.click('#agreements form button')
 prior=stale.value.request.post_data_json
 record('old form rejected',dict(http=stale.value.status,message=stale.value.json().get('message'),agreement=prior['p_client_agreement_id'],hash=prior['p_expected_content_hash']))
 assert stale.value.status==400 and 'content changed' in stale.value.json().get('message','')
 expect(m.locator('#status')).to_contain_text('content changed')
 snap(m.locator('main'),'09-stale')
 with m.expect_response(rpc('my_onboarding_context')) as fresh:m.click('#refresh')
 assert fresh.value.ok
 expect(m.locator('#agreements .agreement-copy').first).to_contain_text('2027-01-01')
 with m.expect_response(rpc('sign_client_agreement_atomic')) as submitted:
  member(m,signedin=True)
 latest=submitted.value.request.post_data_json
 assert latest['p_client_agreement_id']==prior['p_client_agreement_id']
 assert latest['p_expected_content_hash']!=prior['p_expected_content_hash']
 record('refreshed contract accepted',dict(http=submitted.value.status,agreement=latest['p_client_agreement_id'],hash=latest['p_expected_content_hash']))
 done(p)

# Expected markup sizes only bound a possible Netlify review-script insertion.
HTML_LENGTHS={
 "/enroll.html": 19175,
 "/member/index.html": 3222,
 "/member/onboarding/index.html": 3222,
 "/plans.html": 25489,
 "/portal/index.html": 203035
}
CORE={
 "/portal/portal-client-foundation.js": "c63027be5eed8540ce4d0a35bafe94c7704368caf47b4844655bafd42fd534e1"
}
def toolbar_only(path,body,digest):
 if path not in HTML_LENGTHS:return False
 extra=len(body)-HTML_LENGTHS[path]
 if not 1<=extra<=16384:return False
 # Never rewrite page responses. For the checksum only, remove an explicit
 # Netlify toolbar script if and only if that recovers the original bytes.
 for tag in re.finditer(rb'<script\b',body,flags=re.I):
  section=body[tag.start():tag.start()+extra]
  if not re.search(rb'(?:/\.netlify/|https://app\.netlify\.com/)',section):continue
  for start in range(max(0,tag.start()-48),tag.start()+1):
   end=start+extra
   candidate=body[start:end].strip()
   if not re.fullmatch(rb'<script\b[^>]*>.*?</script>',candidate,re.I|re.S):continue
   if hashlib.sha256(body[:start]+body[end:]).hexdigest()==digest:return True
 return False

def verify_resource(response,path,observed):
 assert response.url.startswith(base+'/')
 expected=ASSETS[path] if path in ASSETS else CORE[path]
 body=response.body()
 actual=hashlib.sha256(body).hexdigest()
 toolbar=not actual.startswith(expected) and toolbar_only(path,body,expected)
 ok=response.status==200 and (actual.startswith(expected) or toolbar)
 observed[path]=dict(http=response.status,route=urlparse(response.url).path,sha256=actual,
                    expected=expected,bytes=len(body),toolbar_removed_for_digest=toolbar,verified=ok)
 if not ok:
  record('asset verification',observed)
  raise RuntimeError('Deployment file digest mismatch')

def probe(p):
 # Inspect the HTML and script responses consumed by Chromium, including
 # versioned script requests and the URL to which a pretty path resolves.
 observed={}
 sources=[]
 def consume(r):
  u=urlparse(r.url)
  if r.url.startswith(base+'/') and r.request.resource_type=='script' and (u.path in ASSETS or u.path in CORE):
   sources.append((r,u.path))
 p.on('response',consume)
 for path in ['/portal/','/member/','/member/onboarding/','/plans.html','/enroll.html','/member/intake/']:
  sources.clear()
  r=p.goto(base+path,wait_until='domcontentloaded')
  assert r and r.ok and p.url.startswith(base+'/')
  expected=path+'index.html' if path.endswith('/') else path
  if expected in ASSETS:verify_resource(r,expected,observed)
  for source,key in sources:
   verify_resource(source,key,observed)
  record(path,dict(http=r.status,heading=p.locator('h1').first.inner_text() if p.locator('h1').count() else None))
  if path=='/portal/':
   env=p.evaluate('''()=>{const c=window.RVA_ENV;if(!c || !c.allowedOrigins.includes(location.origin))return null;return {projectRef:c.projectRef,appOrigin:c.appOrigin,environment:c.environment,paymentMode:c.paymentMode,sdk:!!window.supabase}}''')
   assert env and env.get("appOrigin") in (base,HOSTED)
   assert env==dict(projectRef=project,appOrigin=env["appOrigin"],environment=environment,paymentMode='synthetic',sdk=True)
   record('staff runtime',env)
 record('asset verification',observed)
 assert set(observed)==set(ASSETS)|set(CORE)

def trial_offer(p):
 # Real Supabase sign-in as the synthetic tester on the member route.
 # Only the expected TEST-only, portal-assigned agreement may be accepted.
 assert surname=='Probe' and mode=='trial'
 expected=os.environ['RVA333_TRIAL_OFFER']
 assert re.fullmatch('[a-f0-9-]{36}',expected)
 login(p,staff=False,trial=True)
 expect(p.locator('#agreements form')).to_have_count(1)
 expect(p.locator('#agreements details[open]')).to_be_visible()
 expect(p.locator('#agreements details summary').first).to_be_in_viewport()
 expect(p.locator('#account-panel article').first.locator('form')).to_have_count(1)
 state=get_context('trial before',False,False)
 entry=contexts[-1].json()['agreements'][0]
 assert entry['client_agreement_id']==expected and entry['portal_offer'] is True
 assert entry['status']=='not_sent' and entry['signer_role']=='primary_client'
 assert entry['template_version']=='COMP-20261210-FULL30-1'
 assert entry['content_text']=='TEST ONLY. Synthetic agreement for QA.'
 assert entry['content_hash']==hashlib.sha256(entry['content_text'].encode()).hexdigest()
 expect(p.locator('#agreements .agreement-copy')).to_have_text(entry['content_text'])
 expect(p.locator('a[href*="/pay/"]')).to_have_count(0)
 record('portal offer',dict(status=entry['status'],portal_offer=True,version=entry['template_version'],
      agreement=expected,visible_open=True,forms=1,agreements=len(state['agreements']),paid_draft_hidden=True))
 snap(p.locator('main'),'trial-login')
 p.locator('#agreements form input[autocomplete=name]').fill('Synthetic Adult')
 p.locator('#agreements form input[type=checkbox]').check()
 with p.expect_response(rpc('sign_client_agreement_atomic')) as receipt:
  p.locator('#agreements form button').click()
 response=receipt.value
 assert response.ok and response.request.post_data_json['p_client_agreement_id']==expected
 assert response.request.post_data_json['p_expected_content_hash']==entry['content_hash']
 record('trial signature',dict(http=response.status,agreement=expected,acceptance=response.json()))
 expect(p.locator('#agreements')).to_contain_text('Agreement Signed')
 expect(p.locator('#agreements form')).to_have_count(0)
 expect(p.locator('a[href="/member/intake/"]')).to_be_visible()
 get_context('trial after',True,True)
 snap(p.locator('main'),'trial-signed')

def public(p):
 labels={'vitality-accelerator':'Vitality Accelerator','total-wellness-6':'6-Month Wellness Intensive','total-wellness-12':'12-Month Total Wellness Intensive'}
 r=p.goto(base+'/plans.html',wait_until='domcontentloaded')
 assert r.ok and p.url.startswith(base+'/')
 for want in labels.values():expect(p.get_by_text(want,exact=True).first).to_be_visible()
 record('plans',dict(http=r.status,names={want:p.get_by_text(want,exact=True).count() for want in labels.values()}))
 snap(p.locator('#intensives'),'plans')
 r=p.goto(base+'/enroll.html',wait_until='domcontentloaded')
 assert r.ok and p.url.startswith(base+'/')
 record('enroll',dict(http=r.status,names=p.locator('.ra-program-choice strong').all_inner_texts()))
 selections={}
 for code,want in labels.items():
  p.locator('.ra-program-help a').first.click()
  dialog=p.locator('.ra93-program-dialog')
  expect(dialog).to_be_visible()
  card=dialog.locator('[data-ra93-plan="'+code+'"]')
  expect(card.get_by_text(want,exact=True)).to_be_visible()
  card.locator('[data-ra93-select]').click()
  selected=p.locator('[name="program_interest"]:checked')
  expect(selected).to_have_attribute('data-plan',code)
  shown=selected.locator('..').locator('strong').inner_text()
  assert shown==want
  selections[code]=shown
  p.wait_for_timeout(450)
 record('selections',selections)
 snap(p.locator('.ra-program-choices'),'choices')

def state():
 assert owner_states
 data=owner_states[-1].json()
 assert data.get('email')==client['email']
 return data
def acknowledgement(p):
 current=state()
 assert current.get('program_code')=='total-wellness-6'
 if 'save first' in result:assert current['activation_id']==result['save first']['activation_id']
 change=current['last_correction']
 assert change['actor']==fixtures['owner']['name']
 assert change['from_program']=='Holistic Foundations' and change['to_program']=='6-Month Wellness Intensive'
 assert change['from_plan'] and change['to_plan'] and change['changed_at']
 record('correction',change)
 if current.get('agreement_status')=='not_sent':
  expect(p.locator('#lifecycle-next')).to_contain_text('not been assigned')
  snap(p.locator('#client-lifecycle-section'),'03-switch-saved')
def reopen_member(p):
 m=tab(p.context.browser)
 login(m,False)
 expect(m.locator('#agreements')).to_contain_text('Agreement Signed')
 return m
def was_issued(p,stage):
 data=state()
 if data.get('agreement_status') in ('sent','viewed','signed'):
  assert not result.get('send '+stage)
  if data.get('agreement_status')!='signed' and not (out/('05-'+stage+'-agreement-saved.png')).exists():
   snap(p.locator('#client-lifecycle-section'),'05-'+stage+'-agreement-saved')
  return
 assert data.get('agreement_status')=='not_sent'
 assign(p,stage)
def ensure_correct_program(p):
 current=state()
 if current['enrollment_created'] is False and surname=='Grove':
  assert select(p,'holistic-foundations','holistic_foundations_3_month','first')
  p.reload()
  people(p,'first program')
  current=state()
 if current.get('program_code')=='holistic-foundations':
  assert surname=='Grove' and not current['terms_locked'] and not current.get('external_payment')
  was_issued(p,'foundations')
  intensive(p)
  p.reload()
  people(p,'corrected')
 elif current['enrollment_created'] is False:
  intensive(p)
  p.reload()
  people(p,'intensive')
 current=state()
 assert current['program_code']=='total-wellness-6' and current['fixed_total_cents']==900000
 if surname=='Grove':acknowledgement(p)

def schedule_args():
 return {'Grove':(300000,5,'monthly',False),'Willow':(100000,5,'monthly',True),'Birch':(450000,10,'biweekly',False),'Cedar':(300000,9,'monthly',False),'Linden':(100025,7,'weekly',False),'Maple':(900000,0,None,False)}[surname]
def ensure_payment(p):
 ext=state().get('external_payment')
 dep,n,freq,phased=schedule_args()
 if not ext:
  if result.get('payment',{}).get('http')==200:raise RuntimeError('unreconciled-payment')
  payment(p,dep,n,freq,phased)
  ext=state()['external_payment']
 assert ext['deposit_cents']==dep and ext['currency']=='CAD' and ext['total_cents']==900000 and ext['installment_count']==n
 if n:assert ext['frequency']==freq
 if 'preview' in result:
  assert ext['schedule']==result['preview']['schedule']
  assert ext['deposit_schedule']==result['preview']['deposit_schedule']
 if not result.get('payment'):
  record('payment',dict(source='reopened staff state',http=owner_states[-1].status,payment=ext,activation=state()['activation_id']))
 if not (out/'07-recorded-external.png').exists():
  snap(p.locator('#client-lifecycle-section'),'07-recorded-external')
def enroll_case(p):
 login(p)
 people(p,'first')
 current=state()
 if current.get('enrollment_created'):
  record('resume state',dict(program=current['program_code'],agreement=current['agreement_status'],has_schedule=bool(current.get('external_payment'))))
 ensure_correct_program(p)
 if surname=='Grove':
  was_issued(p,'intensive')
  if not state().get('external_payment'):
   first_resume(p,False)
   return
 ensure_payment(p)
 if surname not in ('Willow','Grove'):return
 if surname=='Willow':was_issued(p,'intensive')
 current=state()
 if current.get('agreement_status')=='signed':
  m=reopen_member(p)
  if current.get('member_access')=='active':
   activated(m)
   done(p)
   return
  assert surname=='Willow'
  before=get_context('reopened signed before threshold',False,True)
  paid=before['enrollments'][0]['external_payment']['paid_cents']
  assert paid in (100000,200000) and paid==current['external_payment']['paid_cents']
  if not result.get('direct intake before threshold'):intake_denied(m)
  receipt_loop(p,m,1 if paid==100000 else 2)
 elif surname=='Willow':phase_resume(p,False)
 else:
  # Never recreate a superseded form or issue a second payment on retry.
  member(tab(p.context.browser))
  done(p)
def category(msg):
 for part,tag in [('executable','browser-executable'),('has been closed','browser-closed'),('target page','page-closed'),('timeout','timeout'),('not visible','hidden-control'),('disabled','disabled-control'),('invalid login','authentication'),('missing','missing'),('not found','unavailable'),('could not','operation-failed'),('failed','operation-failed'),('already','existing-state'),('wait','waiting'),('permission','authorization'),('not allowed','authorization'),('denied','authorization'),('mapping','contract-mapping'),('publication','publication'),('check your','check-access'),('deposit','deposit'),('agreement','agreement'),('locked','locked'),('installment','installment'),('invalid','validation')]:
  if part in msg.lower():return tag
 return 'other'
def diagnostics(b,e):
 frames=[dict(line=f.lineno,method=f.name) for f in traceback.extract_tb(e.__traceback__) if Path(f.filename).name=='hosted.py']
 error=dict(case=case_codes.get(globals().get('surname'),'setup'),type=type(e).__name__,stage=last_event,category=category(str(e)),frames=frames,at=utc())
 selectors=re.findall(r'#[a-z][a-z0-9_-]{2,70}',str(e))
 if selectors:error['selector']=selectors[0]
 api=[]
 for r in failures[-4:]:
  try:
   j=r.json()
   code=str(j.get('code',j.get('error_code','')))
   item={'http':r.status,'endpoint':urlparse(r.url).path,'category':category(str(j.get('message',j.get('msg',''))))}
   if re.fullmatch(r'[A-Za-z0-9_]{2,32}',code):item['code']=code
   api.append(item)
  except Exception:pass
 if api:error['api']=api
 ui={}
 for c in (b.contexts if b is not None else []):
  for page in c.pages:
   try:
    if not page.url.startswith(base+'/'):continue
    for sel in ('#lifecycle-status','#client-agreement-assign-status','#lifecycle-next','#status','#login-status','#program-catalog-status'):
     el=page.locator(sel).first
     if el.count() and el.is_visible():
      msg=el.inner_text(timeout=700)
      if msg:ui[sel]=category(msg)
   except Exception:pass
 if ui:error['uiBeforeClose']=ui
 print('PR333 QA diagnostic',json.dumps(error),flush=True)
 if 'out' in globals():
  with (out/'diagnostics.jsonl').open('a') as f:f.write(json.dumps(error)+'\n')
def run():
 binding()
 if mode=='retry' and result.get('result')=='PASS':
  print(utc(),case_codes[surname],'already completed on this build',flush=True)
  return 0
 with sync_playwright() as pw:
  b=None
  try:
   b=pw.chromium.launch(executable_path=binary,headless=True,args=['--disable-dev-shm-usage'])
   p=tab(b,'owner')
   stamp(p)
   if surname=='Probe':
    probe(p)
    if mode=='trial':trial_offer(p)
   elif mode=='workflow':workflow(p)
   elif surname=='Public':public(p)
   elif surname=='Catalog':edit(p,mode!='reopen')
   else:enroll_case(p)
   assert not any('violation' in row for row in timeline)
   assert not any('/functions/v1/' in row.get('path','') and 'delivery' in row['path'] for row in timeline)
   record('result','PASS')
  except BaseException as e:
   diagnostics(b,e)
   return 1
  finally:
   if b is not None:b.close()
   with (out/'rpc.jsonl').open('a') as f:
    for row in timeline:
     f.write(json.dumps(json.loads(safe(row)),ensure_ascii=False)+'\n')
 return 0
if __name__=='__main__':
 try:code=run()
 except Exception as e:
  diagnostics(None,e)
  code=1
 sys.exit(code)
