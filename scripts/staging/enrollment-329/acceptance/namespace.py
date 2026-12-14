import re
from urllib.parse import urlparse
HOSTED='https://deploy-preview-329--revitalizedacademy.netlify.app'
PROJECT='ferlxtisjxdvkjkgkqiy'
BACKEND='https://'+PROJECT+'.supabase.co'
PREFIX='rva329_'
RPC_BASE='/rest/v1/rpc/'+PREFIX
ALLOWED_RPC=frozenset(('get_my_staff_access','mk4_intake','my_onboarding_context','my_program_packages',
                       'production_client_enrollment_state','production_client_plan_options',
                       'save_production_client_plan_intent','assign_enrollment_agreement',
                       'preview_external_enrollment_deposit','record_external_enrollment_deposit',
                       'record_external_enrollment_receipt','sign_client_agreement_atomic','staff_update_program'))
def browser_origin(origin):
 if origin==HOSTED:return 'hosted','staging'
 if re.fullmatch(r'http://(127\.0\.0\.1|localhost):[1-9][0-9]{3,4}',origin) and 1024<=urlparse(origin).port<=65535:
  return 'loopback','local'
 raise ValueError('Expected the approved PR origin or an explicit HTTP loopback origin with a port')
def rest_allowed(path,method):
 # No URL rewrites. Only the deployment's explicitly namespaced objects may be reached.
 if path.startswith(RPC_BASE):
  return method in ('POST','OPTIONS') and path[len(RPC_BASE):] in ALLOWED_RPC
 return method in ('GET','HEAD','OPTIONS') and bool(re.fullmatch(r'/rest/v1/rva329_[a-z][a-z0-9_]{0,55}',path))
def fixture_address(name,run):
 if not re.fullmatch(r'[a-f0-9]{24}',run):raise ValueError('Unexpected fixture identifier')
 if name not in ('Owner','Grove','Willow','Birch','Cedar','Maple','Linden'):raise ValueError('Unrecognized fixture')
 return 'test-329-'+name.lower()+'-'+run+'@example.invalid'
def is_fixture(info,name,run):
 return info.get('email')==fixture_address(name,run)
