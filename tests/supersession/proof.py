"""Exercise the reviewed static overlay against isolated GoTrue, PostgREST and PostgreSQL.
Only a fresh local disposable test clone is accepted. Credentials stay in memory.
"""
import argparse
import base64
import contextlib
import datetime as dt
import hashlib
import hmac
import http.client
import http.server
import json
import mimetypes
import os
from pathlib import Path
import re
import secrets
import socket
import subprocess
import threading
import time
from urllib.parse import urlparse

from playwright.sync_api import sync_playwright, expect

HOST = '127.0.0.1'
APP_PORT, AUTH_PORT, REST_PORT = 3374, 55761, 55762
ORIGIN = f'http://{HOST}:{APP_PORT}'
SUBJECT = '4e8a3160-413d-40cf-a999-000000000001'
SIGNER = '4e8a3160-413d-40cf-a999-000000000002'
CLIENT = 'supersede-client@example.invalid'
OWNER = 'test-owner@example.invalid'
TARGET = 'catalog:total-wellness-6:one_time'
CONTRACT = 'eb0dabbf-1f08-4543-9720-24df1e666a50'
SDK = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.57.4/dist/umd/supabase.min.js'
SDK_HASH = '7e94b62086deecef8c0ba3b38f514e2a1944ff6c81d92fb3ff967828c406c38f'
ROOT = Path(__file__).resolve().parents[2]

def parse_args():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--db', required=True, help='Newly created disposable rva_ss_ browser fixture')
    for name in ('gotrue', 'postgrest', 'baseline', 'locked', 'sdk', 'before', 'out'):
        parser.add_argument('--' + name, type=Path, required=True)
    parser.add_argument('--probe', action='store_true', help='Stop at the signed record before submission')
    args = parser.parse_args()
    if not re.fullmatch('rva_ss_browser_[a-z0-9_]+', args.db):
        raise ValueError('A separate disposable loopback clone is required')
    if hashlib.sha256(args.sdk.read_bytes()).hexdigest() != SDK_HASH:
        raise ValueError('Expected pinned Supabase JS 2.57.4 UMD')
    args.out.mkdir(mode=0o700, parents=True, exist_ok=False)
    args.overlay = args.out / 'overlay'
    subprocess.run(['node', str(ROOT/'scripts/prepare-signed-supersession.cjs'),
                    str(args.locked.resolve()), str(args.overlay.resolve())], check=True)
    return args

def sql(query):
    return subprocess.run(
        ['psql', '-XqAt', '-v', 'ON_ERROR_STOP=1', '-h', HOST, '-p', '55439', '-U', 'postgres', '-d', args.db],
        env={'PATH':os.environ['PATH']}, input=query, capture_output=True, text=True, check=True).stdout.strip()

def anon_key(key):
    def enc(payload):
        return base64.urlsafe_b64encode(json.dumps(payload).encode()).rstrip(b'=')
    data = enc(dict(alg='HS256', typ='JWT')) + b'.' + enc(dict(role='anon', exp=int(time.time())+3600))
    return (data + b'.' + base64.urlsafe_b64encode(hmac.digest(key.encode(), data, 'sha256')).rstrip(b'=')).decode()

class Gateway(http.server.BaseHTTPRequestHandler):
    """Never proxy arbitrary hosts, payment providers, email, Edge or any non-loopback service."""
    def log_message(self, *unused):
        pass

    def do_GET(self):
        url = urlparse(self.path)
        path = url.path
        if self.headers.get('Host') != f'{HOST}:{APP_PORT}' or url.netloc or '..' in path:
            return self.send_error(403)
        auth = path in ('/auth/v1/token','/auth/v1/user','/auth/v1/logout')
        if auth or re.fullmatch(r'/rest/v1/(rpc/)?[a-zA-Z0-9_]+',path):
            return self.forward(AUTH_PORT if auth else REST_PORT)
        if self.command != 'GET':
            return self.send_error(403)
        if path == '/runtime-config.js':
            body = runtime
        elif path == '/js/local-sdk.js':
            body = args.sdk.read_bytes()
        elif path.startswith(('/member/','/portal/','/assets/','/js/','/css/','/images/')):
            name = path[1:] + ('index.html' if path.endswith('/') else '')
            base = args.overlay if (args.overlay/name).is_file() else args.baseline
            src = (base/name).resolve()
            if not src.is_relative_to(base.resolve()) or not src.is_file():
                return self.send_error(404)
            body = src.read_bytes()
            if name.endswith('.html'):
                # Pin the same SDK locally to keep the browser entirely offline.
                body = body.replace(SDK.encode(), b'/js/local-sdk.js')
        else:
            return self.send_error(404)
        self.send_response(200)
        self.send_header('Content-Type', mimetypes.guess_type(path)[0] or 'text/html')
        self.send_header('Content-Security-Policy', "default-src 'self' data: blob:; script-src 'self' 'unsafe-inline'; "
                         "style-src 'self' 'unsafe-inline'; connect-src 'self'; form-action 'self'; object-src 'none'; worker-src 'none'")
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    do_POST = do_GET
    do_HEAD = do_GET

    def forward(self, port):
        if self.headers.get('Origin', ORIGIN) != ORIGIN:
            return self.send_error(403)
        data = self.rfile.read(int(self.headers.get('Content-Length', '0')))
        headers = {k: v for k, v in self.headers.items() if k.lower() not in ('connection','accept-encoding')}
        with contextlib.closing(http.client.HTTPConnection(HOST, port, timeout=10)) as backend:
            backend.request(self.command, self.path[8:], body=data, headers=headers)
            reply = backend.getresponse()
            body = reply.read()
            self.send_response(reply.status)
            for name, value in reply.getheaders():
                if name.lower() not in ('connection','transfer-encoding','content-length'):
                    self.send_header(name, value)
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            self.wfile.write(body)

@contextlib.contextmanager
def stack():
    env = {k:os.environ[k] for k in ('HOME','PATH','TZ') if k in os.environ}
    env.update(GOTRUE_API_HOST=HOST, GOTRUE_API_PORT=str(AUTH_PORT), GOTRUE_SITE_URL=ORIGIN,
               API_EXTERNAL_URL=ORIGIN+'/auth/v1', GOTRUE_JWT_ISSUER=ORIGIN+'/auth/v1',
               GOTRUE_DB_DRIVER='postgres', GOTRUE_DB_NAMESPACE='auth',
               GOTRUE_DB_DATABASE_URL=f'postgres://supabase_auth_admin@{HOST}:55439/{args.db}?sslmode=disable&search_path=auth',
               GOTRUE_JWT_SECRET=key, GOTRUE_JWT_DEFAULT_GROUP_NAME='authenticated', GOTRUE_JWT_AUD='authenticated',
               GOTRUE_DISABLE_SIGNUP='true', GOTRUE_EXTERNAL_EMAIL_ENABLED='true', GOTRUE_MAILER_AUTOCONFIRM='true',
               GOTRUE_SMTP_HOST=HOST, GOTRUE_SMTP_PORT='55763', GOTRUE_SMTP_ADMIN_EMAIL='test@example.invalid',
               PGRST_DB_URI=f'postgres://authenticator@{HOST}:55439/{args.db}?sslmode=disable',
               PGRST_DB_SCHEMAS='public', PGRST_DB_ANON_ROLE='anon', PGRST_JWT_SECRET=key,
               PGRST_SERVER_HOST=HOST, PGRST_SERVER_PORT=str(REST_PORT), PGRST_DB_EXTRA_SEARCH_PATH='public,extensions')
    services = []
    try:
        for port, command in [(AUTH_PORT, [str(args.gotrue.resolve())]), (REST_PORT, [str(args.postgrest.resolve()),'+RTS','-N2','-RTS'])]:
            with socket.socket() as check:
                check.setsockopt(socket.SOL_SOCKET,socket.SO_REUSEADDR,1)
                check.bind((HOST,port))
            with (args.out/f'{port}.log').open('wb') as log:
                proc = subprocess.Popen(command, env=env, cwd=args.out, stdout=log, stderr=log)
                services.append(proc)
            for _ in range(120):
                if proc.poll() is not None:
                    raise RuntimeError(f'Loopback service on {port} failed to start')
                with socket.socket() as conn:
                    if conn.connect_ex((HOST,port))==0:
                        break
                time.sleep(.1)
            else:
                raise RuntimeError(f'Timed out waiting for port {port}')
        with http.server.ThreadingHTTPServer((HOST,APP_PORT),Gateway) as web:
            threading.Thread(target=web.serve_forever,daemon=True).start()
            try:
                yield
            finally:
                web.shutdown()
    finally:
        for proc in services:
            proc.terminate()
            proc.wait(timeout=15)

def note(label, **values):
    trace.append({'step':label, 'at':dt.datetime.now(dt.timezone.utc).isoformat(), **values})
    (args.out/'events.json').write_text(json.dumps(trace, indent=2))
    print('PASS',label,flush=True)

def login(browser, staff=False, route='/member/', lookups=None):
    page = browser.new_page(viewport=dict(width=1450,height=2600) if staff else dict(width=390,height=846),
                            service_workers='block',locale='en-CA')
    def local_only(gate):
        url=gate.request.url
        if url.startswith(ORIGIN+'/'):
            return gate.continue_()
        denied.append(urlparse(url).hostname)
        gate.abort()
    def observe(res):
        path = urlparse(res.url).path
        if path.startswith(('/auth/', '/rest/', '/api/')):
            network.append([res.request.method,path,res.status])
        if lookups is not None and path=='/rest/v1/rpc/my_enrollment_payment_link':
            lookups.append(res)
        if path.startswith('/api/payments/') and res.request.method=='POST':
            provider.append(path)
        if res.status>=400:
            print('HTTP',res.status,path,flush=True)
    page.route('**/*',local_only)
    page.route_web_socket('**/*',lambda ws:ws.close())
    page.on('response',observe)
    page.on('pageerror',lambda err:print('Page error',str(err)[:130],flush=True))
    page.set_default_timeout(12000)
    dest='/portal/' if staff else route
    email=OWNER if staff else CLIENT
    assert page.goto(ORIGIN+dest,wait_until='domcontentloaded').status==200
    assert page.evaluate('''()=>window.RVA_ENV?.environment==='local' && window.RVA_ENV.supabaseUrl===location.origin
        && window.RVA_ENV.paymentMode==='synthetic' ''')
    if lookups is not None:
        expect(page.locator('#auth-panel')).to_be_visible()
        expect(page.locator('#enrollments article, #agreements form')).to_have_count(0)
        text=page.locator('body').inner_text()
        assert '6-Month Intensive' not in text and 'CAD $0.00' not in text and not lookups
        note('No statement details or lookup before authentication')
    page.fill('#login-email' if staff else '#email',email)
    page.fill('#login-password' if staff else '#password',passwords[email])
    with page.expect_response(lambda r:r.url.startswith(ORIGIN+'/auth/v1/token?grant_type=password')) as resp:
        page.click('#login-form [type=submit]')
    assert resp.value.status==200, resp.value.status
    user=resp.value.json()['user']
    assert user['email']==email and user.get('email_confirmed_at')
    if not staff:
        assert user['id']==SIGNER
    note('Authenticated staff' if staff else 'Authenticated member',http=resp.value.status,route=dest,verified=True)
    return page

def staff_open(browser):
    p=login(browser,staff=True)
    p.locator('.ra-nav-item[data-workspace=people]').first.click()
    p.fill('#people-search-input','Casey Supersession')
    expect(p.locator('#people-result-count')).to_contain_text('1 total')
    row=p.locator('#contacts-body tr')
    expect(row).to_have_count(1)
    expect(row).to_contain_text(CLIENT)
    row.first.click()
    expect(p.locator('#lifecycle-state')).to_contain_text(CLIENT)
    expect(p.locator('#lifecycle-choose-program')).to_be_disabled()
    expect(p.locator('#lifecycle-supersede')).to_be_visible()
    note('Original signed enrollment locked',details=p.locator('#lifecycle-state').inner_text())
    p.locator('#client-lifecycle-section').screenshot(path=args.out/'01-locked.png')
    return p

def snapshot():
    before=json.loads(args.before.read_text())
    current=json.loads(sql(Path(__file__).with_name('signed-originals.sql').read_text()))
    assert len(before)==2 and before==current, 'Original signed row or acceptance changed since #333'
    return json.loads(sql(f"""select json_build_object(
        'subject',g.contact_id,
        'original',g.id,'original_activation',g.activation_id,
        'signed_on',g.signed_at,'content_sha256',encode(sha256(convert_to(g.rendered_content_text,'UTF8')),'hex'),
        'rendered_hash',g.rendered_content_hash,
        'row_sha256',encode(sha256(convert_to(to_jsonb(g)::text,'UTF8')),'hex'),
        'acceptance_sha256',encode(sha256(convert_to(to_jsonb(a)::text,'UTF8')),'hex'))
        from public.client_agreements g join public.agreement_acceptances a on a.client_agreement_id=g.id
        where g.contact_id='{SUBJECT}' and g.supersedes_agreement_id is null and g.status='signed'"""))

def controls():
    """Fingerprint every unrelated row in every public/private base table.

    New activation can provision a member's household and program spaces when
    the test database has no community yet. Check those two inserts separately.
    """
    fields = {
        'public.contacts':'id',
        'public.client_memberships':'primary_contact_id',
        'public.households':'primary_contact_id',
        **{'public.'+t:'contact_id' for t in (
            'client_access','client_agreements','journey_enrollment_activations','agreement_acceptances',
            'contact_activity','household_members','community_memberships','contact_journeys','journey_events',
            'member_conversation_participants','member_notifications','member_sync_events','referral_profiles')},
        'private.external_enrollment_deposits':'contact_id',
        'private.enrollment_payment_links':'contact_id',
        'private.enrollment_supersessions':'contact_id',
        'private.enrollment_supersession_reviews':'contact_id',
    }
    where = {tab:f"t.{field} is distinct from '{SUBJECT}'::uuid" for tab,field in fields.items()}
    where['public.membership_entitlements']=(
        f"not exists(select from public.client_memberships m where m.id=t.membership_id and m.primary_contact_id='{SUBJECT}')")
    where['public.contact_journey_steps']=(
        f"not exists(select from public.contact_journeys j where j.id=t.journey_id and j.contact_id='{SUBJECT}')")
    tables=sql("""select format('%I.%I',schemaname,tablename) from pg_tables
                 where schemaname in ('public','private') order by 1""").splitlines()
    assert where.keys()<=set(tables)
    queries=[]
    for table in tables:
        if not re.fullmatch(r'(public|private)\.[a-z_][a-z_0-9]*',table):
            raise ValueError('Unexpected local table name')
        queries.append(f"""select json_build_array('{table}',count(*),
          encode(sha256(convert_to(coalesce(jsonb_agg(to_jsonb(t) order by to_jsonb(t))::text,'[]'),'UTF8')),'hex'))
          from {table} t where {where.get(table,'true')};""")
    lines=sql('begin isolation level repeatable read read only;\n'+'\n'.join(queries)+'\ncommit;').splitlines()
    assert len(lines)==len(tables)
    return {tab:{'count':num,'sha256':digest} for tab,num,digest in map(json.loads,lines)}

def compare(before,stage):
    after=controls()
    (args.out/('controls-'+stage+'.json')).write_text(json.dumps(after,indent=2))
    different=[tab for tab in sorted(before.keys()|after.keys()) if before.get(tab)!=after.get(tab)]
    if stage=='signed':
        assert different==['public.community_spaces'],different
        spaces=json.loads(sql(f"""select json_agg(json_build_object('space',s.space_type,'name',s.name,'member',m.contact_id))
            from public.community_spaces s join public.community_memberships m on s.id=m.space_id
            where m.contact_id='{SUBJECT}' and m.user_id='{SIGNER}'
             and (s.program_code='total-wellness-6' or s.household_id in
                 (select id from public.households where primary_contact_id='{SUBJECT}'))"""))
        assert before['public.community_spaces']['count']==0 and after['public.community_spaces']['count']==2
        assert sorted(s['space'] for s in spaces)==['household','program']
        note('Standard activation provisioned two new spaces for the test member',spaces=spaces)
    else:
        assert not different,different
    note('All unrelated rows match',stage=stage,tables=len(before),
         unrelated_contacts=after['public.contacts']['count'],
         unrelated_enrollments=after['public.journey_enrollment_activations']['count'],
         unchanged_tables=len(before)-len(different),only_new_rows_in=different,
         control_file='controls-'+stage+'.json')

def rpc_button(page,button,endpoint):
    with page.expect_response(lambda r:r.url==ORIGIN+'/rest/v1/rpc/'+endpoint and r.request.method=='POST') as resp:
        page.locator(button).click()
    response=resp.value
    assert response.status==200,(endpoint,response.status,response.text()[:350])
    return response

def ordinary_edit(staff):
    reply=staff.evaluate("""async args=> {
        const res=await window.RA_PORTAL.authClient.rpc('save_production_client_plan_intent',args);
        return {http:res.status,code:res.error?.code,error:res.error?.message}
    }""",dict(p_contact_id=SUBJECT,p_plan_code=TARGET))
    assert reply['http']==400 and reply['code']=='22023' and re.search(r'lock|signed',reply.get('error',''),re.I), reply
    note('Ordinary authenticated edit rejected',**reply)

def replace(staff,old):
    pref='#lifecycle-supersede'
    staff.click(pref)
    staff.select_option(pref+'-plan',TARGET)
    staff.fill(pref+'-deposit','3000')
    staff.select_option(pref+'-frequency','monthly')
    staff.fill(pref+'-count','5')
    staff.fill(pref+'-first-due',dates[0])
    staff.fill(pref+'-reason',reason)
    result=rpc_button(staff,pref+'-preview','preview_signed_enrollment_supersession')
    review=result.json()
    assert review['currency']=='CAD' and review['program_name']=='6-Month Intensive'
    assert review['total_cents']==900000 and review['deposit_cents']==300000 and review['balance_cents']==600000
    assert review['original_agreement_id']==old['original'] and review['contract_version']=='MK7-6-MONTH'
    assert [r['amount_cents'] for r in review['schedule']]==[120000]*5
    assert [r['due_date'] for r in review['schedule']]==dates
    assert review['frequency']=='monthly'
    assert all(date in review['rendered_content_text'] for date in dates)
    expect(staff.locator(pref+'-review')).to_contain_text('6-Month Intensive')
    expect(staff.locator(pref+'-save')).to_be_disabled()
    staff.check(pref+'-confirm')
    expect(staff.locator(pref+'-save')).to_be_enabled()
    staff.locator(pref+'-form').screenshot(path=args.out/'02-review.png')
    note('Staff reviewed exact replacement and external payment',http=200,preview=review)
    result=rpc_button(staff,pref+'-save','supersede_signed_enrollment')
    change=result.json()
    assert change['original_agreement_id']==old['original'] and change['review_hash']==review['review_hash']
    assert change['agreement_id']!=old['original'] and change['activation_id']!=old['original_activation']
    assert change['status']=='superseded'
    assert result.request.post_data_json=={**rpc_args(old),'p_review_hash':review['review_hash']}
    expect(staff.locator('#lifecycle-state')).to_contain_text('Superseded agreement',timeout=12000)
    expect(staff.locator('#lifecycle-state')).to_contain_text(reason)
    expect(staff.locator('#lifecycle-choose-program')).to_be_disabled()
    staff.locator('#client-lifecycle-section').screenshot(path=args.out/'03-corrected.png')
    note('Replacement assigned, signed original in history',http=200,change=change,
         staff=staff.locator('#lifecycle-state').inner_text())
    assert snapshot()==old
    return review,change

def rpc_args(old):
    return dict(p_contact_id=SUBJECT,p_activation_id=old['original_activation'],p_plan_code=TARGET,p_deposit_cents=300000,
                p_frequency='monthly',p_installment_count=5,p_first_due_date=dates[0],p_reason=reason)

def get_link(staff,change):
    staff.bring_to_front()
    button=staff.locator('#lifecycle-request-payment')
    expect(button).to_be_enabled()
    button.click()
    dialog=staff.locator('dialog.payment-request-dialog')
    expect(dialog).to_contain_text('Due today · CAD $0.00')
    assert '474.00' not in dialog.inner_text()
    expect(dialog.locator('[data-link-amount]')).to_have_count(0)
    expect(dialog.locator('[data-issued-enrollment-link]')).to_have_count(0)
    rpc=rpc_button(staff,'[data-create-enrollment-link]','issue_enrollment_payment_link')
    payload=rpc.request.post_data_json
    assert payload['p_contact_id']==SUBJECT and payload['p_activation_id']==change['activation_id']
    assert payload['p_expected_paid_cents']==300000 and payload['p_expected_due_cents']==0
    assert payload.get('p_amount_cents') is None and payload.get('p_reason') is None
    result=rpc.json()
    link=dialog.locator('[data-issued-enrollment-link]')
    expect(link).to_be_visible()
    absolute=link.evaluate('anchor=>anchor.href')
    assert absolute.startswith(ORIGIN+'/member/#payment/')
    href=absolute.removeprefix(ORIGIN)
    link_id=href.rsplit('/',1)[-1]
    assert re.fullmatch(r'[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}',link_id)
    assert result['path']==href and result['kind']=='statement' and result['currency']=='CAD' and result['amount_cents']==0
    assert dt.datetime.fromisoformat(result['expires_at'])>dt.datetime.now(dt.timezone.utc)
    staff.context.grant_permissions(['clipboard-write','clipboard-read'],origin=ORIGIN)
    dialog.locator('[data-copy-enrollment-link]').click()
    expect(dialog.locator('[data-enrollment-link-status]')).to_have_text('Private link copied.')
    assert staff.evaluate('navigator.clipboard.readText()')==absolute
    expect(dialog).to_contain_text('CAD $0.00')
    dialog.screenshot(path=args.out/'04-payment-link.png')
    ledger=json.loads(sql(f"""select to_jsonb(l) from private.enrollment_payment_links l
        join public.contact_activity h on h.contact_id=l.contact_id and h.actor_user_id=l.actor_id
            and h.activity_type='enrollment_payment_link_issued' and h.metadata=to_jsonb(l)
        where l.contact_id='{SUBJECT}' and l.actor_id=(select id from auth.users where email='{OWNER}')
          and l.paid_cents=300000 and l.due_cents=0 and l.amount_cents=0 and l.request_id is null
          and l.currency='CAD' and l.reason is null
          and abs(extract(epoch from (l.expires_at-l.created_at))-86400)<1
          and not exists(select from private.payment_requests)"""))
    assert ledger['id']==link_id and ledger['activation_id']==change['activation_id']
    assert ledger['expires_at']==result['expires_at']
    note('Staff generated and copied the scoped payment link',http=rpc.status,details=dialog.inner_text(),
         href=href,audit=ledger)
    reply=staff.evaluate("""async id=> {
      const res=await window.RA_PORTAL.authClient.rpc('my_enrollment_payment_link',{p_link_id:id});
      return {http:res.status,code:res.error?.code,error:res.error?.message,empty:res.data==null}
    }""",link_id)
    assert reply['empty'] and reply['http']==403 and reply['code']=='42501',reply
    note('Authenticated staff cannot read another user’s member statement',**reply)
    return href

def status(change,review,old,signed=False):
    result=json.loads(sql(f"""select json_build_object(
      'reviewed_by',r.actor_id,'reviewed_at',r.reviewed_at,'superseded_by',s.actor_id,'superseded_at',s.superseded_at,
      'reason',r.reason,'status',s.status,'old_amount_cents',r.old_terms->'amount_cents',
      'old_price_id',r.old_terms->'price_id','old_billing_interval_months',r.old_terms#>'{{plan,billing_interval_months}}',
      'original_row_sha256',s.original_row_digest,'original_acceptance_sha256',s.acceptance_digest,
      'program',a.program_name,'amount_cents',a.amount_cents,'deposit_cents',d.deposit_cents,
      'paid_by_staff',d.recorded_by,'recorded_at',d.recorded_at,'schedule',d.terms->'schedule',
      'agreement',g.id,'template',g.agreement_template_id,'status_in_portal',g.status,
      'hash',g.rendered_content_hash,'reviewed_hash',r.reviewed_content_hash,
      'email_sent_at',g.sent_at,'signed_at',g.signed_at,'signed_by',ac.signed_by_user_id,
      'agreement_status',a.agreement_status,'payment',a.payment_status,'access',a.access_status,
      'membership',m.status,'member_access',ca.status,
      'log',(select jsonb_object_agg(activity_type,actor_user_id) from public.contact_activity
             where contact_id=s.contact_id and activity_type in ('signed_enrollment_superseded','replacement_agreement_assigned',
             'replacement_agreement_signed','external_enrollment_deposit')))
      from private.enrollment_supersessions s join private.enrollment_supersession_reviews r using(review_hash)
      join public.client_agreements g on g.id=s.agreement_id and g.supersedes_agreement_id=s.original_agreement_id
      left join public.agreement_acceptances ac on ac.client_agreement_id=g.id
      join public.journey_enrollment_activations a on a.id=g.activation_id and a.id=s.activation_id
      join private.external_enrollment_deposits d on d.activation_id=a.id and d.currency='CAD'
      join public.client_memberships m on m.id=g.membership_id and m.activation_id=a.id
      join public.client_access ca on ca.membership_id=m.id and ca.user_id='{SIGNER}'
      where s.contact_id='{SUBJECT}' and s.original_agreement_id='{old["original"]}'"""))
    assert result['old_amount_cents']==47400 and result['status']=='superseded'
    assert result['original_row_sha256']==old['row_sha256']
    assert result['original_acceptance_sha256']==old['acceptance_sha256']
    assert result['hash']==result['reviewed_hash']==hashlib.sha256(review['rendered_content_text'].encode()).hexdigest()
    assert result['agreement']==change['agreement_id'] and result['template']==CONTRACT
    assert result['program']==review['program_name'] and result['amount_cents']==review['total_cents']
    assert result['schedule']==review['schedule'] and result['deposit_cents']==review['deposit_cents']
    assert result['payment']=='paid' and result['reason']==reason and result['email_sent_at'] is None
    assert result['reviewed_by']==result['superseded_by']==result['paid_by_staff']==sql(
        f"select id from auth.users where email='{OWNER}'")
    for action in ('signed_enrollment_superseded','replacement_agreement_assigned','external_enrollment_deposit'):
        assert result['log'][action]==result['reviewed_by']
    if signed:
        assert result['log']['replacement_agreement_signed']==result['signed_by']==SIGNER
        assert result['signed_at'] and result['status_in_portal']==result['agreement_status']=='signed'
        assert result['access']==result['membership']==result['member_access']=='active',result
    else:
        assert result['signed_at'] is None and result['status_in_portal']==result['agreement_status']=='sent'
        assert result['access']==result['membership']=='pending' and result['member_access']=='onboarding'
    note('Member signed and activated' if signed else 'Portal assignment pending, access gated',**result)

def check_member(p,review):
    expect(p.locator('#status')).to_have_text('Review and sign your agreement to continue.')
    expect(p.locator('#agreements form')).to_have_count(1)
    expect(p.locator('#agreements details[open] .agreement-copy')).to_be_visible()
    assert p.locator('#agreements details[open] .agreement-copy').text_content()==review['rendered_content_text']
    assert p.locator('#agreements').evaluate("list=>list.nextElementSibling?.id==='enrollments'")
    assert p.locator('#agreements summary:focus').count()==1
    expect(p.locator('#enrollments [data-external-due]')).to_have_text('Due today · CAD $0.00')
    expect(p.locator('#enrollments')).to_contain_text('6-Month Intensive')
    expect(p.locator('#enrollments')).to_contain_text('Deposit paid externally')
    expect(p.locator('#enrollments')).not_to_contain_text('Enrollment Complete')
    assert '474.00' not in p.locator('#enrollments').inner_text()
    assert reason not in p.locator('main').text_content()
    assert p.locator('#enrollments a[href="/member/intake/"]').count()==0

def finish(browser,href,review,change,old,control):
    status(change,review,old)
    compare(control,'assigned')
    p=login(browser)
    check_member(p,review)
    p.screenshot(path=args.out/'05-first-login.png',full_page=True)
    note('Next member sign-in presents the reviewed replacement first',copy=p.locator('main').inner_text())
    with p.expect_response(lambda r:r.url==ORIGIN+'/rest/v1/rpc/my_enrollment_payment_link') as refused:
        p.goto(ORIGIN+'/member/#payment/00000000-0000-0000-0000-000000000000')
    assert refused.value.status==403 and refused.value.json()['code']=='42501'
    expect(p.locator('[data-payment-link-warning]')).to_be_visible()
    expect(p.locator('[data-payment-statement]')).to_have_count(0)
    expect(p.locator('#agreements form')).to_be_visible()
    note('Unknown statement refused without hiding the assigned agreement',http=refused.value.status)
    p.close()
    lookups=[]
    p=login(browser,route=href,lookups=lookups)
    check_member(p,review)
    assert lookups and all(r.status==200 for r in lookups)
    lookup=lookups[-1]
    assert lookup.request.post_data_json=={'p_link_id':href.rsplit('/',1)[-1]}
    statement=lookup.json()
    assert statement['activation_id']==change['activation_id'] and statement['kind']=='statement'
    assert statement['amount_cents']==0 and statement['currency']=='CAD'
    expect(p.locator('[data-payment-statement] [data-external-due]')).to_have_text('Due today · CAD $0.00')
    expect(p.locator('[data-payment-link-warning]')).to_have_count(0)
    note('Authenticated member resolved the issued statement',http=lookup.status,amount_cents=0,
         activation_id=statement['activation_id'],expires_at=statement['expires_at'])
    schedule=p.locator('#enrollments details[open] li')
    expect(schedule).to_have_count(5)
    rows=[s.replace(chr(160),' ') for s in schedule.all_inner_texts()]
    assert rows==[date+' · CAD 1,200.00' for date in dates],rows
    p.screenshot(path=args.out/'06-linked-balance.png',full_page=True)
    note('Fresh member session resolves the payment link',copy=p.locator('#enrollments').inner_text())
    p.fill('#agreements form input[autocomplete=name]','Casey Supersession')
    p.check('#agreements form input[type=checkbox]')
    response=rpc_button(p,'#agreements form button','sign_client_agreement_atomic')
    posted=response.request.post_data_json
    assert posted['p_client_agreement_id']==change['agreement_id']
    assert posted['p_expected_content_hash']==hashlib.sha256(review['rendered_content_text'].encode()).hexdigest()
    expect(p.locator('#status')).to_have_text('Your signature was recorded.')
    expect(p.locator('#agreements form')).to_have_count(0)
    expect(p.locator('#enrollments')).to_contain_text('Enrollment Complete')
    expect(p.locator('#enrollments a[href="/member/intake/"]')).to_be_visible()
    expect(p.locator('[data-payment-statement] [data-external-due]')).to_have_text('Due today · CAD $0.00')
    p.screenshot(path=args.out/'07-signed.png',full_page=True)
    note('Standard signer RPC and member access granted',http=response.status,copy=p.locator('main').inner_text())
    status(change,review,old,signed=True)
    final=snapshot()
    assert final==old
    compare(control,'signed')
    assert all(path.endswith('-list') for path in provider),provider
    assert not any(path.startswith('/api/') and code!=403 for _,path,code in network)
    note('Original signatures intact and no payment creation calls',
         after_signature=json.loads(sql(Path(__file__).with_name('signed-originals.sql').read_text())),
         original=final,blocked_list_requests=sorted(set(provider)),
         payment_creations=0,external_hosts_blocked=sorted(set(denied)))

def run(browser):
    script=ROOT/'supabase/migrations/20261213220820_signed_enrollment_supersession.sql'
    assets={str(path.relative_to(args.overlay)):hashlib.sha256(path.read_bytes()).hexdigest()
            for path in sorted(args.overlay.rglob('*')) if path.is_file()}
    note('Isolated browser and reviewed overlay',chromium=browser.version,
         postgres=sql("show server_version"),origin=ORIGIN,assets=assets,
         migration_filename=script.name,checkout_migration_sha256=hashlib.sha256(script.read_bytes()).hexdigest())
    old=snapshot()
    assert old['content_sha256']==old['rendered_hash']
    control=controls()
    (args.out/'controls-before.json').write_text(json.dumps(control,indent=2))
    assert control['public.journey_enrollment_activations']['count']>=3
    assert control['public.community_spaces']['count']==0
    assert sql("""select exists(select from public.journey_enrollment_activations
         where contact_id='4e8a3160-413d-40cf-a999-000000000004' and agreement_status='signed'
           and program_code='holistic-foundations' and payment_status='pending' and amount_cents=47400)""")=='t'
    note('Original signature and independent signed control',original=old,
         before_migration=json.loads(args.before.read_text()),control_file='controls-before.json')
    staff=staff_open(browser)
    p=login(browser)
    expect(p.locator('#account-panel')).to_be_visible()
    expect(p.locator('#enrollments')).to_contain_text('Payment Required')
    expect(p.locator('#agreements')).to_contain_text('Agreement Signed')
    p.screenshot(path=args.out/'01-member.png',full_page=True)
    note('Original account review',copy=p.locator('main').inner_text())
    p.close()
    if args.probe:
        return
    ordinary_edit(staff)
    review,change=replace(staff,old)
    href=get_link(staff,change)
    finish(browser,href,review,change,old,control)

reason='Synthetic correction of signed program selection. Outside payment verified by test staff.'
first_month=max(dt.date(2027,1,1),(dt.date.today().replace(day=28)+dt.timedelta(days=4)).replace(day=1))
dates=[dt.date(first_month.year+(first_month.month-1+i)//12,1+(first_month.month-1+i)%12,1).isoformat() for i in range(5)]

if __name__=='__main__':
    if not __debug__:
        raise RuntimeError('Run without optimization so every assertion executes')
    args=parse_args()
    key=secrets.token_hex(40)
    runtime=('window.RVA_PUBLIC_CONFIG='+json.dumps(dict(environment='local',supabaseUrl=ORIGIN,
        supabaseKey=anon_key(key),appOrigin=ORIGIN,paymentMode='synthetic'))+';').encode()
    trace, network, denied, provider = [], [], [], []
    passwords={email:secrets.token_urlsafe(32) for email in (CLIENT,OWNER)}
    assert sql(f"""select current_database()='{args.db}' and inet_server_addr()='127.0.0.1'::inet
                  and inet_client_addr()='127.0.0.1'::inet and current_setting('session_replication_role')='origin'
                  and not exists(select from auth.users where email is null or email not like '%@example.invalid')
                  and not exists(select from public.contacts where email is null or email not like '%@example.invalid')
                  and not exists(select from public.payment_merchant_routes where payment_enabled)
                  and not exists(select from private.enrollment_supersessions)
                  and exists(select from public.agreement_templates where id='{CONTRACT}' and content_text like 'SYNTHETIC TEST ONLY.%')
                  and exists(select from public.contacts where id='{SUBJECT}' and email='{CLIENT}')""")=='t'
    for email,password in passwords.items():
        assert sql(f"""update auth.users set encrypted_password=extensions.crypt('{password}',extensions.gen_salt('bf'))
                       where email='{email}' returning email""")==email
    with stack(), sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_EXECUTABLE','/usr/bin/chromium'), headless=True,
                args=['--disable-dev-shm-usage','--disable-background-networking','--no-proxy-server',
                      '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'])
        try:
            run(browser)
        finally:
            (args.out/'network.json').write_text(json.dumps(network,indent=2))
            browser.close()
