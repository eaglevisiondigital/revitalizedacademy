-- Run in a disposable loopback database after the forward migrations.
BEGIN;
INSERT INTO public.staff_permission_catalog(permission_key,label,category)
SELECT p,p,'coaching' FROM unnest(array['crm.view','crm.manage','coaching.view','coaching.manage','messaging.manage']) p
ON CONFLICT DO NOTHING;
INSERT INTO public.staff_role_permission_defaults(role,permission_key,allowed)
SELECT name,permission_key,true FROM public.staff_permission_catalog
CROSS JOIN unnest(array['owner','coach']) name ON CONFLICT DO NOTHING;
INSERT INTO auth.users(id,email,email_confirmed_at)
SELECT ('68141214-0000-4000-8000-00000000000'||i)::uuid,'coaching-'||i||'@example.invalid',now() FROM generate_series(1,5) i;
INSERT INTO public.staff_access(user_id,role,display_name,contact_scope,onboarding_status)
VALUES('68141214-0000-4000-8000-000000000001','owner','Owner','all','complete'),
      ('68141214-0000-4000-8000-000000000002','coach','Review Coach','assigned','complete'),
      ('68141214-0000-4000-8000-000000000005','coach','Restricted Coach','all','complete');
INSERT INTO public.staff_permission_overrides(user_id,permission_key,allowed,updated_by)
VALUES ('68141214-0000-4000-8000-000000000005','crm.manage',false,'68141214-0000-4000-8000-000000000001');
UPDATE public.staff_access SET onboarding_status='complete' WHERE role='coach';
INSERT INTO public.client_memberships(primary_contact_id,program_code,status,assigned_coach_id)
SELECT contact_id,'holistic-foundations','active',CASE WHEN user_id::text LIKE '%0003' THEN '68141214-0000-4000-8000-000000000002'::uuid END
FROM public.profiles WHERE user_id::text LIKE '%0003' OR user_id::text LIKE '%0004';
INSERT INTO public.client_access(membership_id,contact_id,user_id,status,needs_onboarding_claim)
SELECT m.id,p.contact_id,p.user_id,'active',false FROM public.profiles p JOIN public.client_memberships m ON p.contact_id=m.primary_contact_id;
INSERT INTO public.client_coach_assignments(contact_id,coach_user_id,assigned_by)
SELECT contact_id,'68141214-0000-4000-8000-000000000002','68141214-0000-4000-8000-000000000001'
FROM public.client_access WHERE user_id::text LIKE '%0003' ON CONFLICT DO NOTHING;

SELECT set_config('review.member_id',contact_id::text,true) FROM public.client_access WHERE user_id::text LIKE '%0003';
SELECT set_config('review.unassigned',contact_id::text,true) FROM public.client_access WHERE user_id::text LIKE '%0004';
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','68141214-0000-4000-8000-000000000002',true),
       set_config('request.jwt.claim.role','authenticated',true);

DO $$
DECLARE
  member_id uuid := current_setting('review.member_id')::uuid;
  unassigned uuid := current_setting('review.unassigned')::uuid;
  file_id uuid := gen_random_uuid();
  path text := member_id::text || '/' || file_id::text || '/sample.txt';
  general_id uuid;
  thread uuid;
BEGIN
  IF (SELECT count(*) FROM public.work_desk_clients) <> 1 THEN RAISE EXCEPTION 'Directory escaped coach scope'; END IF;
  BEGIN
    INSERT INTO public.follow_up_tasks(task_type,title) VALUES('general','Contact task with no contact');
    RAISE EXCEPTION 'Legacy task lost its contact constraint';
  EXCEPTION WHEN check_violation OR insufficient_privilege THEN NULL; END;
  general_id:=public.create_work_desk_task('General work','general',NULL,'normal',NULL);
  PERFORM public.create_work_desk_task('For staff','staff',auth.uid(),'high',NULL);
  PERFORM public.create_work_desk_task('For client','client',member_id,'normal',NULL);
  BEGIN
    PERFORM public.create_work_desk_task('Not in scope','client',unassigned,'normal',NULL);
    RAISE EXCEPTION 'Cross-client RPC accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  PERFORM set_config('request.jwt.claim.sub','68141214-0000-4000-8000-000000000005',true);
  BEGIN
    PERFORM public.finish_work_desk_task(general_id);
    RAISE EXCEPTION 'View-only user completed a task';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  PERFORM set_config('request.jwt.claim.sub','68141214-0000-4000-8000-000000000002',true);
  BEGIN
    INSERT INTO public.follow_up_tasks(task_type,title,contact_id) VALUES('desk_client','Not in scope',unassigned);
    RAISE EXCEPTION 'Cross-client task accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    INSERT INTO public.follow_up_tasks(task_type,title,assigned_to) VALUES('desk','Invalid staff','68141214-0000-4000-8000-000000000003');
    RAISE EXCEPTION 'Member accepted as staff';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'Choose an active staff member.' THEN RAISE; END IF;
  END;
  IF (SELECT count(*) FROM public.admin_work_desk WHERE task_type IN ('desk','desk_client'))<>3 THEN RAISE EXCEPTION 'Missing work'; END IF;
  IF NOT public.finish_work_desk_task(general_id) THEN RAISE EXCEPTION 'Cannot complete task'; END IF;
  IF public.finish_work_desk_task(general_id) THEN RAISE EXCEPTION 'Completed task twice'; END IF;
  UPDATE public.follow_up_tasks SET status='completed',completed_at='2000-01-01',completed_by='68141214-0000-4000-8000-000000000001'
    WHERE id=general_id;
  IF NOT EXISTS (SELECT 1 FROM public.admin_work_desk WHERE task_id=general_id AND completed_by=auth.uid()
    AND completed_by_name='Review Coach' AND completed_at>='2026-01-01' AND status='completed') THEN
    RAISE EXCEPTION 'History must use verified actor and server time';
  END IF;

  INSERT INTO public.client_documents(id,contact_id,category,title,storage_path,original_filename,size_bytes,
    member_visible,client_workspace,staff_upload_pending,uploaded_by_user_id)
  VALUES (file_id,member_id,'coaching','Training file',path,'sample.txt',12,true,true,true,auth.uid());
  BEGIN
    UPDATE public.client_documents SET staff_upload_pending=false WHERE id=file_id;
    RAISE EXCEPTION 'Private object verification was skipped';
  EXCEPTION WHEN check_violation THEN NULL; END;
  INSERT INTO storage.objects(id,bucket_id,name,owner_id,metadata)
    VALUES(gen_random_uuid(),'client-documents',path,auth.uid()::text,'{"size":12}');
  PERFORM set_config('request.jwt.claim.sub','68141214-0000-4000-8000-000000000001',true);
  IF EXISTS(SELECT 1 FROM public.client_documents WHERE id=file_id)
    OR EXISTS(SELECT 1 FROM storage.objects WHERE name=path) THEN RAISE EXCEPTION 'Unpublished file was visible to other users'; END IF;
  PERFORM set_config('request.jwt.claim.sub','68141214-0000-4000-8000-000000000002',true);
  UPDATE public.client_documents SET staff_upload_pending=false WHERE id=file_id;
  IF NOT EXISTS(SELECT 1 FROM public.admin_client_documents WHERE id=file_id AND member_visible)
     OR NOT EXISTS(SELECT 1 FROM storage.objects WHERE name=path) THEN RAISE EXCEPTION 'Coach cannot retrieve the file'; END IF;

  SELECT conversation_id INTO STRICT thread FROM public.admin_contact_conversations WHERE contact_id=member_id AND conversation_type='coach_client';
  INSERT INTO public.member_messages(conversation_id,body,sender_user_id) VALUES(thread,'First',auth.uid()),(thread,'Second',auth.uid());
  IF (SELECT count(*) FROM public.member_messages WHERE conversation_id=thread)<>2 THEN RAISE EXCEPTION 'Missing messages'; END IF;
END $$;

SELECT set_config('request.jwt.claim.sub','68141214-0000-4000-8000-000000000004',true);
DO $$
BEGIN
  IF EXISTS (SELECT FROM public.admin_work_desk) OR EXISTS (SELECT FROM public.my_work_desk_tasks())
     OR EXISTS (SELECT FROM storage.objects WHERE bucket_id='client-documents')
     OR EXISTS (SELECT FROM public.member_messages) THEN RAISE EXCEPTION 'Unrelated account could read private work'; END IF;
  BEGIN
    INSERT INTO public.follow_up_tasks(task_type,title) VALUES('desk','Unauthorized');
    RAISE EXCEPTION 'Nonstaff task creation accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SELECT set_config('request.jwt.claim.sub','68141214-0000-4000-8000-000000000005',true);
DO $$
BEGIN
  BEGIN
    INSERT INTO public.follow_up_tasks(task_type,title) VALUES('desk','Unauthorized staff');
    RAISE EXCEPTION 'Staff without CRM manage created a team task';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  UPDATE public.follow_up_tasks SET status='completed' WHERE task_type='desk' AND status='open';
  IF FOUND THEN RAISE EXCEPTION 'Staff without CRM manage completed a team task'; END IF;
END $$;
ROLLBACK;
