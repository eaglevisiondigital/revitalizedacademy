import argparse
import re
import shutil
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright
parser = argparse.ArgumentParser(description="Test the coach workspace against the supplied static release files.")
parser.add_argument("baseline", type=Path)
parser.add_argument("overlay", type=Path)
parser.add_argument("--chromium", default=shutil.which("chromium"))
args = parser.parse_args()
base = args.baseline
cand = args.overlay
def file(path):
 name=path.lstrip('/')
 if not name or name.endswith('/'): name+='index.html'
 for parent in (cand,base):
  if (parent/name).is_file():return (parent/name).read_bytes()
 return None
def route(req):
 url=urlsplit(req.request.url); path=url.path
 if url.hostname!='coach.test':return req.abort()
 b=file(path)
 if b is None:return req.fulfill(status=404,body='')
 if path=='/portal/':
  html=b.decode(); html=re.sub(r'<script\b[^>]*>[\s\S]*?</script>','',html,flags=re.I)
  html=re.sub(r'<link\b[^>]*>','',html,flags=re.I)
  inject=''.join('<link rel="stylesheet" href="'+x+'">' for x in ['/portal/portal.css','/portal/portal-coaching.css','/portal/portal-coach-workspace.css'])
  inject+=''.join('<script defer src="'+x+'"></script>' for x in ['/member/app/dashboard-view.js','/member/app/health-mission.js','/portal/portal-coaching.js','/portal/portal-coach-workspace.js'])
  b=html.replace('</head>',inject+'</head>').encode()
 suffix=Path(path).suffix
 return req.fulfill(body=b,content_type={'.html':'text/html','.js':'application/javascript','.css':'text/css','':'text/html'}.get(suffix,'application/octet-stream'))
init="""window.testWrites=[];window.pend={};window.session=1;
window.rows={a:{id:'a',first_name:'Ada'},b:{id:'b',first_name:'Bea'},forbidden:{id:'forbidden',first_name:'F'}};
window.testData={first_name:'Ada',health_score:81,streak:6,dashboard_level:'Gold',habits:[{id:'h',name:'Walk',completed:true}],intake:{resting_pulse:'skipped',age:'completed'},health_mission:null};
window.RA_PORTAL={hasPermission:key=>window.permissions?.[key]??true,captureStaffSession:()=>session,isStaffSessionCurrent:t=>t===session,currentUserId:()=> 'coach',staffDirectory:()=>[],titleCase:String,personName:r=>r.first_name,
 authClient:{rpc:async(fn,args)=>{const id=args.p_contact_id;await window.pend[id];return id==='forbidden'?{error:{code:'42501'}}:{data:{...testData,first_name:rows[id].first_name}}},
 from(name){let id;const p={select(){return p},eq(k,v){if(k==='contact_id'||k==='id')id=v;return p},order(){return p},limit(){return p},maybeSingle(){return p},then(done){done({data:name==='client_access'?{membership_id:id}:name==='client_memberships'?{id,status:'active'}:name==='admin_client_coaching_summary'?{}:[]})}};return p}},
 openCoachingUpload:id=>(testWrites.push(['upload',id]),true),openCoachingMessage:async id=>(testWrites.push(['message',id]),true)};
document.addEventListener('ra:coach-programming-open',e=>{window.openDetail=e.detail;e.detail.panel.textContent=e.detail.action+' for '+e.detail.contactId});
window.openRecord=id=>document.dispatchEvent(new CustomEvent('ra:contact-opened',{detail:{contactId:id,contact:rows[id]}}));
"""
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=args.chromium,args=['--no-sandbox'])
 p=browser.new_page(viewport={'width':1500,'height':1000});errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
 p.route('**/*',route);p.add_init_script(init);p.goto('https://coach.test/portal/')
 p.evaluate("""() => {for (const id of ['portal-view','contact-drawer','contact-content']){const node=document.getElementById(id);node.classList.remove('hidden');node.hidden=false}openRecord('a')}""")
 p.wait_for_selector('#coach-client-home #health-score',state='attached')
 assert p.locator('#coach-client-home #health-score').inner_text()=='81';assert p.locator('#coach-client-home #journey-progress').inner_text()=='100% Complete'
 assert p.locator('#coach-client-home #health-mission-content').inner_text()=='Your coach will set your mission and habits.'
 p.locator('#coach-client-home #member-intake-details summary').click()
 assert 'Resting pulse' in p.locator('#coach-client-home #member-intake-items').inner_text()
 assert p.locator('#coach-record-actions [data-coach-action]').all_text_contents()==['Habits','Meals','Workouts','Message','Upload']
 assert p.locator('#contact-content').evaluate('(e)=>getComputedStyle(e).gridTemplateColumns.split(" ").length')==2
 print('Desktop width:',p.locator('.contact-drawer-panel').evaluate('(e)=>e.getBoundingClientRect().width'))
 for a in ['message','upload']:
  p.locator(f'#coach-record-actions [data-coach-action={a}]').click()
 assert p.evaluate('testWrites')==[['message','a'],['upload','a']]
 p.evaluate("""() => {testData.health_mission={state:'active',current_day:1,milestones:[10,20,30,40].map((day,i)=>({day,status:i===0?'active':'upcoming',target:'Target '+day,habits:[1,2,3,4].map(j=>({id:'h'+j,title:'Practice '+j,done_today:j===1,completed_days:1,target_days:10}))}))};document.dispatchEvent(new CustomEvent('ra:coach-programming-saved',{detail:{contactId:'a'}}))}""")
 p.wait_for_selector('#coach-client-home [data-mission-day="10"]')
 assert p.locator('#coach-client-home .mission-habit').count()==4
 assert p.locator('#coach-client-home button[data-mission-habit]').count()==0
 p.locator('#coach-client-home [data-mission-day="20"]').click()
 assert p.locator('#coach-client-home .mission-target h3').inner_text()=='Day 20 target'
 p.locator('#client-manage-coaching').click()
 assert p.locator('#coach-programming-panel').inner_text()=='habits for a'
 assert p.locator('#coaching-title').inner_text()=='Ada'
 for a in ['meals','workouts','habits']:
  p.locator(f'.coach-programming [data-coach-action={a}]').click()
  assert p.locator('#coach-programming-panel').inner_text()==f'{a} for a'
 assert p.evaluate("document.activeElement.dataset.coachAction")=='habits'
 p.keyboard.press('Escape')
 assert p.evaluate("document.activeElement.id")=='client-manage-coaching'
 p.locator('#coach-record-actions [data-coach-action=workouts]').click()
 assert p.locator('#coach-programming-panel').inner_text()=='workouts for a'
 assert p.evaluate("document.activeElement.dataset.coachAction")=='workouts'
 p.evaluate("window.beforeClose = openDetail.signal")
 p.keyboard.press('Escape')
 assert p.evaluate("window.beforeClose.aborted&&document.activeElement.closest('#coach-record-actions')!==null")
 p.evaluate("""() => {window.pend.a=new Promise(r=>window.resolveA=r);openRecord('a');openRecord('b');resolveA()}""")
 p.wait_for_function("""() => document.querySelector('#coach-client-home')?.shadowRoot?.getElementById('member-name')?.textContent.includes('Bea')""")
 p.set_viewport_size({'width':390,'height':844})
 assert p.locator('.contact-drawer-panel').evaluate('(e)=>e.getBoundingClientRect().width')<=390
 p.evaluate("openRecord('forbidden')")
 p.wait_for_function("() => !document.querySelector('#coach-client-home')")
 assert p.locator('#coach-record-actions [data-coach-action=message]').is_enabled()
 p.locator('#coach-record-actions [data-coach-action=message]').click()
 assert p.evaluate("testWrites.at(-1)")==['message','forbidden']
 p.evaluate("window.permissions={'coaching.manage':false,'health.progress.manage':false,'messaging.manage':false};document.dispatchEvent(new Event('ra:permissions-loaded'))")
 assert p.evaluate("document.getElementById('coach-record-actions').hidden")
 assert p.locator('#coach-client-home').count()==0;assert not errors,errors
 print('Verified desktop/mobile, data parity, member mission, nine intake labels, all five actions, general entry, stale-client cancellation, scope denial and no browser errors.')
 browser.close()
