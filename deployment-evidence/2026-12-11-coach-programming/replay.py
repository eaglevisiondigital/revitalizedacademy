"""Verify public production asset hashes, then replay the coaching UI in Chromium with a fictional in-memory service."""
from pathlib import Path
import os, re, sys
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright,expect
import argparse
import concurrent.futures
import hashlib
import io
import json
import shutil
import tempfile
from urllib.request import Request, urlopen
from reportlab.pdfgen.canvas import Canvas

def pdf_for(label):
    data=io.BytesIO()
    canvas=Canvas(data,invariant=1)
    canvas.drawString(70,740,label)
    canvas.save()
    return data.getvalue()

parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('--immutable', action='store_true', help='Use this release URL if canonical production has changed.')
parser.add_argument('--chromium', default=shutil.which('chromium'), help='Browser executable; defaults to Chromium on PATH or Playwright Chromium.')
args=parser.parse_args()
evidence=Path(__file__).resolve().parent
temp=tempfile.TemporaryDirectory()
assets=Path(temp.name)
roots=(assets,)
def download(entry):
    path,record=entry
    url=record['url']
    assert url.startswith('https://revitalizedacademy.com/')
    if args.immutable:
        url=url.replace('https://revitalizedacademy.com/', 'https://6b1c210c296ecbec38b3800d--revitalizedacademy.netlify.app/', 1)
    requested=urlsplit(url)
    with urlopen(Request(url,headers={'Cache-Control':'no-cache'}),timeout=30) as resp:
        assert resp.status==200 and urlsplit(resp.url).hostname==requested.hostname
        body=resp.read()
    assert hashlib.sha256(body).hexdigest()==record['sha256'], 'Changed public asset '+path
    target=assets/path.lstrip('/')
    target.parent.mkdir(exist_ok=True,parents=True)
    target.write_bytes(body)
with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
    list(pool.map(download, json.loads((evidence/'public-assets.json').read_text()).items()))
modules=['/member/app/dashboard-view.js','/member/app/health-mission.js','/portal/portal-coaching.js','/portal/portal-documents.js','/portal/portal-member-messaging.js','/portal/portal-coach-workspace.js','/portal/portal-coach-programs.js','/portal/portal-coach-meals.js']
service="""
const id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',uid='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const data={habits:[],workouts:[],meals:[],docs:[],uploads:[],writes:[]};window.qaState=data;
const contact={id,first_name:'RVA QA',last_name:'Coaching'};
const full=()=>true;
function reply(data){return {data,error:null}}
class Query{
 constructor(table){this.table=table;this.filters={};}
 select(){return this}eq(key,value){this.filters[key]=value;return this}
 order(){return this}limit(){return this}maybeSingle(){this.singleRow=true;return this}single(){this.singleRow=true;return this}in(){return this}
 insert(v){this.ins=v;return this}update(v){this.patch=v;return this}
 then(resolve,reject){
 let r=[];
 if(this.ins){data.writes.push([this.table,'insert']);
 if(this.table==='client_habits'){data.habits.push(this.ins);r=this.ins;}
 if(this.table==='client_documents'){data.docs.push(this.ins);r=this.ins;}}
 else if(this.patch){data.writes.push([this.table,'update']);
 if(this.table==='client_documents'){let o=data.docs.find(x=>x.id===this.filters.id);Object.assign(o,this.patch);r={id:o.id}}}
 else if(this.table==='client_access')r={membership_id:id};
 else if(this.table==='client_memberships')r={id,status:'active'};
 else if(this.table==='client_habits')r=data.habits;
 else if(this.table==='admin_client_coaching_summary')r={coach_name:'QA Coach'};
 else if(this.table==='admin_contact_conversations')r={contact_id:id,conversation_id:'thread',conversation_type:'coach_client'};
 else if(this.table.includes('document')&&!this.singleRow)r=data.docs;
 return Promise.resolve(reply(r)).then(resolve,reject);
 }}
const rpc=async(n,b)=>{
 if(b?.p_contact_id && b.p_contact_id!==id)throw Error('Wrong contact on '+n);
 if(n==='get_coach_client_dashboard')return reply({first_name:'QA',health_score:81,streak:3,dashboard_level:'Silver',habits:[],intake:{}});
 if(n==='get_coach_activity_programming')return reply({membership_id:id,items:b.p_area==='habits'?data.habits:data.workouts,templates:[{id,title:'QA Mobility'}]});
 if(n==='schedule_coach_client_workout'){data.workouts.push({title:'QA Mobility',date:b.p_scheduled_date});data.writes.push([n,'rpc']);return reply(b.p_assignment_id)}
 if(n==='coach_get_client_meals')return reply({day:{date:b.p_day,items:[]},plan:{title:'QA plan',items:data.meals},can_program:true});
 if(n==='coach_add_client_meal'){data.meals.push({title:b.p_name,meal_slot:b.p_slot});data.writes.push([n,'rpc']);return reply(b.p_request_id)}
 return reply([]);
};
window.RA_PORTAL={hasPermission:full,permissions:()=>({'coaching.manage':true,'messaging.manage':true,'crm.manage':true,'health.progress.manage':true}),
 captureStaffSession:()=>1,isStaffSessionCurrent:()=>true,createAuthenticatedTaskGuard:()=>({begin:()=>1,current:()=>true,cancel:()=>{}}),currentUserId:()=>uid,staffDirectory:()=>[],formatDate:d=>d||'',titleCase:String,personName:r=>r.first_name+' '+r.last_name,
 authClient:{rpc,from:t=>new Query(t),storage:{from:()=>({upload:async(p,f)=>{data.uploads.push([p,f.size]);return reply({path:p})}})}},logActivity:async()=>{}};
window.openFixture=()=>{document.getElementById('contact-title').textContent='RVA QA Coaching';document.getElementById('contact-loading').classList.add('hidden');document.dispatchEvent(new CustomEvent('ra:contact-opened',{detail:{contactId:id,contact}}));};
"""
def route(rt):
    u=urlsplit(rt.request.url)
    if u.hostname!='qa.test':return rt.abort()
    name=u.path.lstrip('/')
    if not name or name.endswith('/'):name+='index.html'
    options=[p/name for p in roots]
    target=next((p for p in options if p.is_file()),None)
    if target is None:return rt.fulfill(status=404,body='')
    content=target.read_bytes()
    if name=='portal/index.html':
        s=content.decode()
        s=re.sub(r'<script\b[^>]*>[\s\S]*?</script>','',s,flags=re.I)
        css=['/portal/portal.css','/portal/portal-coaching.css','/portal/portal-coach-workspace.css','/portal/portal-documents.css','/portal/portal-messaging.css']
        add=''.join(f'<script defer src="{k}"></script>' for k in modules)
        content=s.replace('</head>',add+'</head>').encode()
    return rt.fulfill(body=content,content_type={'.css':'text/css','.js':'application/javascript','.html':'text/html'}.get(target.suffix,'application/octet-stream'))

with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=args.chromium)
    p=b.new_page(viewport={'width':1440,'height':1000}); p.set_default_timeout(6000)
    errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
    p.add_init_script(service);p.route('**/*',route)
    p.goto('https://qa.test/portal/')
    p.evaluate("""()=>{for(const k of ['portal-view','contact-drawer','contact-content']){let e=document.getElementById(k);e.classList.remove('hidden');e.hidden=false}openFixture()}""")
    r=p.locator('#coach-record-actions');expect(r).to_be_visible()
    capture=os.environ.get('RVA_QA_CAPTURE_DIR')
    if capture:
        dst=Path(capture);dst.mkdir(exist_ok=True,parents=True)
        p.wait_for_selector('#coach-client-home #score-title',state='attached')
        for width,height,name in ((1440,1000,'desktop'),(390,844,'mobile')):
            p.set_viewport_size({'width':width,'height':height})
            p.locator('#coach-record-actions').scroll_into_view_if_needed()
            p.screenshot(path=str(dst/(name+'.png')),animations='disabled')
        p.set_viewport_size({'width':1440,'height':1000})
    p.locator('#client-manage-coaching').click()
    f=p.locator('#coach-program-habit')
    f.locator('[name=title]').fill('QA scoped habit')
    f.get_by_role('button',name='Assign habit').click()
    expect(p.locator('#coach-programming-panel li').filter(has_text='QA scoped habit')).to_be_visible()
    def click(key):
        if p.locator('#coaching-modal').is_visible():return p.locator(f'.coach-programming [data-coach-action="{key}"]').click()
        return r.locator(f'[data-coach-action="{key}"]').click()
    click('meals')
    p.locator('#coach-meal-name').fill('QA scoped meal')
    p.locator('#coach-meal-save').click()
    expect(p.locator('[data-coach-meals=plan]').get_by_text('QA scoped meal',exact=True)).to_be_visible()
    click('workouts')
    f=p.locator('#coach-program-workout')
    f.locator('[name=workout]').select_option(label='QA Mobility')
    f.locator('[name=notes]').fill('QA workout instructions')
    f.get_by_role('button',name='Schedule workout').click()
    expect(p.locator('#coach-programming-panel li').filter(has_text='QA Mobility')).to_be_visible()
    click('upload')
    expect(p.locator('#client-document-modal')).to_be_visible()
    p.locator('#client-document-title').fill('QA file')
    p.locator('#client-document-file').set_input_files({'name':'coach-programming-qa.pdf','mimeType':'application/pdf','buffer':pdf_for('Test')})
    p.locator('#client-document-form [type=submit]').click()
    expect(p.locator('#client-document-modal')).to_be_hidden()
    click('message')
    expect(p.locator('#staff-message-modal')).to_be_visible()
    state=p.evaluate('''()=>({habits:qaState.habits.length,meals:qaState.meals.length,workouts:qaState.workouts.length,
                         files:qaState.docs.filter(d=>d.member_visible&&d.client_workspace).length,uploads:qaState.uploads.length,
                         sent:qaState.writes.filter(r=>r[0]==='member_messages').length})''')
    assert state==dict(habits=1,meals=1,workouts=1,files=1,uploads=1,sent=0),state
    if errors:raise Exception(errors)
    print('Assembled portal, synthetic service, Chromium: 1 habit, 1 meal, 1 workout, 1 PDF uploaded and shared; messaging composer opened, no message sent.')
    b.close()
