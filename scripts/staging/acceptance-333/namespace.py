import re
import os
HOSTED='https://deploy-preview-333--revitalizedacademy.netlify.app'
PROJECT='ferlxtisjxdvkjkgkqiy'
BACKEND='https://'+PROJECT+'.supabase.co'
PREFIX='rva333_'
RPC_BASE='/rest/v1/rpc/'+PREFIX
ALLOWED_RPC=frozenset(('get_my_staff_access','mk4_intake','my_onboarding_context','my_program_packages',
                       'production_client_enrollment_state','production_client_plan_options',
                       'save_production_client_plan_intent','assign_enrollment_agreement',
                       'preview_external_enrollment_deposit','record_external_enrollment_deposit',
                       'record_external_enrollment_receipt','sign_client_agreement_atomic','staff_update_program'))
ALLOWED_READ=frozenset(('staff_directory', 'my_staff_permissions_view', 'my_staff_agreements', 'admin_dashboard_metrics', 'admin_followup_queue', 'admin_due_tasks', 'admin_contact_overview', 'admin_people_directory', 'people_saved_views', 'contacts', 'workflow_records', 'webinar_registrations', 'refuel_interest', 'contact_notes', 'follow_up_tasks', 'contact_tags', 'contact_activity', 'admin_contact_journey_summary', 'contact_journey_steps', 'journey_automation_jobs', 'client_access', 'client_memberships', 'households', 'membership_entitlements', 'household_members', 'contact_journeys', 'program_catalog', 'agreement_templates', 'program_agreement_requirements', 'admin_client_agreements', 'program_entitlement_templates', 'learning_courses', 'program_course_access', 'resource_library', 'program_resource_access', 'wellness_challenges', 'program_challenge_access'))
def target_origin():
 deploy=os.environ.get('RVA333_DEPLOY_ID')
 if deploy is None:return HOSTED
 if not re.fullmatch(r'[a-f0-9]{24}',deploy):raise ValueError('Incorrect immutable deployment ID')
 return 'https://'+deploy+'--revitalizedacademy.netlify.app'
def browser_origin(origin):
 if origin!=target_origin():raise ValueError('Unknown or unexpected PR 333 deployment')
 return 'hosted','staging'
def rest_allowed(path,method):
 # No URL rewrites. Only the deployment's explicitly namespaced objects may be reached.
 if path.startswith(RPC_BASE):
  return method in ('POST','OPTIONS') and path[len(RPC_BASE):] in ALLOWED_RPC
 return method in ('GET','HEAD','OPTIONS') and path.startswith('/rest/v1/'+PREFIX) and path[len('/rest/v1/'+PREFIX):] in ALLOWED_READ
def fixture_address(name,run):
 if not re.fullmatch(r'[a-f0-9]{24}',run):raise ValueError('Unexpected fixture identifier')
 if name not in ('Owner','Grove','Willow','Birch','Cedar','Maple','Linden'):raise ValueError('Unrecognized fixture')
 return 'test-329-'+name.lower()+'-'+run+'@example.invalid'
def is_fixture(info,name,run):
 return info.get('email')==fixture_address(name,run)
