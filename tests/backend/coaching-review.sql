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
-- Reproduce stale ownership after a primary coach change. Neither a
-- membership snapshot nor CRM ownership wins over the active assignment.
SAVEPOINT coach_drift;
UPDATE public.client_memberships SET assigned_coach_id='68141214-0000-4000-8000-000000000001'
 WHERE primary_contact_id=current_setting('review.member_id')::uuid;
UPDATE public.client_coach_assignments SET status='inactive',ended_at=now()
 WHERE contact_id=current_setting('review.member_id')::uuid AND role='primary' AND status='active';
UPDATE public.client_coach_assignments SET status='active',ended_at=null
 WHERE contact_id=current_setting('review.member_id')::uuid AND role='primary'
 AND coach_user_id='68141214-0000-4000-8000-000000000002';
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','68141214-0000-4000-8000-000000000001',true);
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.admin_client_coaching_summary s
    JOIN public.client_memberships m ON m.id=s.membership_id
    JOIN public.contacts c ON c.id=s.contact_id
    WHERE s.contact_id=current_setting('review.member_id')::uuid
      AND m.assigned_coach_id=auth.uid() AND c.assigned_to=auth.uid()
      AND s.coach_user_id='68141214-0000-4000-8000-000000000002'
      AND s.coach_name='Review Coach'
  ) THEN RAISE EXCEPTION 'Active primary coach must win over routing and membership'; END IF;
END $$;
ROLLBACK TO coach_drift;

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
  IF public.edit_contact_details(member_id,(select updated_at from public.contacts where id=member_id),
    '{"city":"Test town"}') IS DISTINCT FROM member_id THEN RAISE EXCEPTION 'No scoped edit'; END IF;
  IF (select city from public.contacts where id=member_id) IS DISTINCT FROM 'Test town' THEN
    RAISE EXCEPTION 'Scoped editor failed';
  END IF;
  IF public.edit_contact_details(member_id,'2000-01-01','{"city":"Stale"}') IS NOT NULL
    OR NOT EXISTS (SELECT FROM public.contact_activity WHERE contact_id=member_id and actor_user_id=auth.uid()
      AND metadata='{"fields":["city"]}'::jsonb) THEN RAISE EXCEPTION 'Stale write or missing audit'; END IF;
  BEGIN
    PERFORM public.edit_contact_details(unassigned,now(),'{"city":"Restricted"}');
    RAISE EXCEPTION 'Cross-client edit allowed';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    PERFORM public.edit_contact_details(member_id,now(),'{"assigned_to":null}');
    RAISE EXCEPTION 'Unknown editor field allowed';
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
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
    PERFORM public.edit_contact_details(member_id,now(),'{"city":"Restricted"}');
    RAISE EXCEPTION 'View-only user edited a record';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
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

-- Round 2. Use the same real roles, contact scope, activity triggers and
-- access checks as the one-time Work Desk cases above.
SELECT set_config('request.jwt.claim.sub','68141214-0000-4000-8000-000000000001',true);
DO $$
DECLARE
  owner_id uuid := auth.uid();
  coach uuid := '68141214-0000-4000-8000-000000000002';
  member uuid := '68141214-0000-4000-8000-000000000003';
  restricted uuid := '68141214-0000-4000-8000-000000000005';
  contact uuid := current_setting('review.member_id')::uuid;
  other_contact uuid := current_setting('review.unassigned')::uuid;
  first_task uuid;
  successor uuid;
  contact_task uuid;
  other_task uuid;
  client_task uuid;
  contact_owner uuid;
BEGIN
  IF has_function_privilege('anon','public.assign_work_desk_task(uuid,uuid,uuid)','EXECUTE')
    OR has_function_privilege('anon','public.create_weekly_work_desk_task(text,text,uuid,text,timestamptz,integer,text)','EXECUTE')
    OR has_table_privilege('authenticated','private.work_desk_assignments','INSERT')
    OR has_table_privilege('authenticated','private.work_desk_weeks','UPDATE')
    THEN RAISE EXCEPTION 'Public commands or private data grants are too broad'; END IF;
  BEGIN
    PERFORM public.create_weekly_work_desk_task('Wrong weekday','general',NULL,'normal','2099-03-03 15:00Z',1,'America/Chicago');
    RAISE EXCEPTION 'Mismatched weekday accepted';
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  BEGIN
    PERFORM public.create_weekly_work_desk_task('Bad zone','general',NULL,'normal','2099-03-03 15:00Z',2,'Not/AZone');
    RAISE EXCEPTION 'Invalid zone accepted';
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  BEGIN
    PERFORM public.create_weekly_work_desk_task('No date','general',NULL,'normal',NULL,2,'UTC');
    RAISE EXCEPTION 'Missing weekly due date accepted';
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;

  first_task := public.create_weekly_work_desk_task('Weekly coaching','general',NULL,'high','2099-03-03 15:00Z',2,'America/Chicago');
  IF NOT EXISTS (SELECT FROM public.work_desk_assignees(first_task) WHERE user_id=coach)
    OR EXISTS (SELECT FROM public.work_desk_assignees(first_task) WHERE user_id=member)
    THEN RAISE EXCEPTION 'Unusable staff picker'; END IF;
  BEGIN
    PERFORM public.assign_work_desk_task(first_task,member,NULL);
    RAISE EXCEPTION 'Client accepted as a staff assignee';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  IF NOT public.assign_work_desk_task(first_task,coach,NULL) THEN RAISE EXCEPTION 'Initial handoff failed'; END IF;
  IF NOT EXISTS (SELECT FROM public.admin_work_desk WHERE task_id=first_task AND assigned_name='Review Coach')
    THEN RAISE EXCEPTION 'New assignee not visible'; END IF;
  IF public.assign_work_desk_task(first_task,owner_id,NULL) THEN RAISE EXCEPTION 'Stale handoff accepted'; END IF;
  PERFORM set_config('request.jwt.claim.sub',coach::text,true);
  IF NOT public.assign_work_desk_task(first_task,owner_id,coach) THEN RAISE EXCEPTION 'Reassignment failed'; END IF;
  IF (SELECT count(*) FROM public.admin_work_desk_assignments WHERE task_id=first_task)<>2
    OR NOT EXISTS (SELECT FROM public.admin_work_desk_assignments WHERE task_id=first_task AND previous_name='Review Coach'
      AND assigned_by_name='Review Coach' AND assigned_name='Owner' AND assigned_at IS NOT NULL)
    THEN RAISE EXCEPTION 'Attribution did not survive reassignment'; END IF;

  IF NOT public.finish_work_desk_task(first_task) THEN RAISE EXCEPTION 'Completion failed'; END IF;
  IF public.finish_work_desk_task(first_task) OR public.assign_work_desk_task(first_task,coach,owner_id)
    THEN RAISE EXCEPTION 'Repeated completion or closed reassignment accepted'; END IF;
  SELECT task_id INTO STRICT successor FROM public.admin_work_desk
    WHERE title='Weekly coaching' AND status='open' AND recurrence_weekday=2 AND recurrence_timezone='America/Chicago'
      AND priority='high' AND due_at='2099-03-10 14:00Z' AND assigned_to=owner_id;
  IF NOT EXISTS (SELECT FROM public.admin_work_desk WHERE task_id=first_task AND completed_by=coach)
    OR EXISTS (SELECT FROM public.admin_work_desk_assignments WHERE task_id=successor)
    THEN RAISE EXCEPTION 'Completion misattributed as a handoff'; END IF;
  IF NOT public.stop_work_desk_recurrence(successor) THEN RAISE EXCEPTION 'Stop failed'; END IF;
  IF public.stop_work_desk_recurrence(successor)
    OR NOT EXISTS (SELECT FROM public.admin_work_desk WHERE task_id=successor AND status='open' AND recurrence_weekday IS NULL)
    THEN RAISE EXCEPTION 'Stop did not preserve a one-time task'; END IF;
  PERFORM public.finish_work_desk_task(successor);
  IF (SELECT count(*) FROM public.admin_work_desk WHERE title='Weekly coaching')<>2
    THEN RAISE EXCEPTION 'Duplicate or stopped successor'; END IF;

  first_task := public.create_weekly_work_desk_task('Late task','staff',owner_id,'normal','2000-01-02 13:00Z',0,'UTC');
  PERFORM public.finish_work_desk_task(first_task);
  SELECT task_id INTO STRICT successor FROM public.admin_work_desk WHERE title='Late task' AND status='open'
    AND due_at>statement_timestamp() AND due_at<=statement_timestamp()+interval '7 days'
    AND extract(dow FROM due_at AT TIME ZONE 'UTC')=0 AND (due_at AT TIME ZONE 'UTC')::time='13:00';
  client_task := public.create_weekly_work_desk_task('Client goal','client',contact,'normal','2099-03-03 09:00Z',2,'UTC');
  IF public.assign_work_desk_task(client_task,owner_id,NULL) OR EXISTS (SELECT FROM public.work_desk_assignees(client_task))
    THEN RAISE EXCEPTION 'Client work cannot be reassigned to staff'; END IF;
  PERFORM public.finish_work_desk_task(client_task);
  IF NOT EXISTS (SELECT FROM public.admin_work_desk WHERE title='Client goal' AND task_type='desk_client'
    AND status='open' AND contact_id=contact AND assigned_to IS NULL AND due_at='2099-03-10 09:00Z')
    THEN RAISE EXCEPTION 'Client recurrence lost recipient'; END IF;

  PERFORM set_config('request.jwt.claim.sub',owner_id::text,true);
  SELECT assigned_to INTO contact_owner FROM public.contacts WHERE id=contact;
  INSERT INTO public.follow_up_tasks(contact_id,title) VALUES(contact,'Check in') RETURNING id INTO contact_task;
  INSERT INTO public.follow_up_tasks(contact_id,title) VALUES(other_contact,'Outside scope') RETURNING id INTO other_task;
  IF NOT public.assign_work_desk_task(contact_task,coach,NULL) THEN RAISE EXCEPTION 'Scoped handoff failed'; END IF;
  IF (SELECT assigned_to FROM public.contacts WHERE id=contact) IS DISTINCT FROM contact_owner
    OR NOT EXISTS (SELECT FROM public.contact_activity WHERE contact_id=contact AND activity_type='work_assigned'
      AND actor_user_id=owner_id AND metadata->>'task_id'=contact_task::text)
    THEN RAISE EXCEPTION 'Assign affected contact ownership or omitted activity'; END IF;
  IF EXISTS (SELECT FROM public.work_desk_assignees(other_task) WHERE user_id=coach)
    THEN RAISE EXCEPTION 'Out-of-scope coach appeared in picker'; END IF;
  BEGIN
    PERFORM public.assign_work_desk_task(other_task,coach,NULL);
    RAISE EXCEPTION 'Assignment expanded contact scope';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  PERFORM public.assign_work_desk_task(other_task,owner_id,NULL);
  PERFORM set_config('request.jwt.claim.sub',coach::text,true);
  IF EXISTS (SELECT FROM public.admin_work_desk_assignments WHERE task_id=other_task)
    OR EXISTS (SELECT FROM public.work_desk_assignees(other_task))
    OR public.assign_work_desk_task(other_task,restricted,owner_id)
    THEN RAISE EXCEPTION 'Cross-scope history, picker or reassignment'; END IF;

  PERFORM set_config('request.jwt.claim.sub',restricted::text,true);
  BEGIN
    PERFORM public.create_weekly_work_desk_task('Denied','general',NULL,'normal','2099-03-03 09:00Z',2,'UTC');
    RAISE EXCEPTION 'View-only user created a series';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    PERFORM public.assign_work_desk_task(successor,coach,owner_id);
    RAISE EXCEPTION 'View-only user reassigned work';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    PERFORM public.stop_work_desk_recurrence(successor);
    RAISE EXCEPTION 'View-only user stopped a series';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  PERFORM set_config('request.jwt.claim.sub',member::text,true);
  IF EXISTS (SELECT FROM public.admin_work_desk_assignments) OR EXISTS (SELECT FROM public.work_desk_assignees(successor))
    OR EXISTS (SELECT FROM private.work_desk_weeks) THEN RAISE EXCEPTION 'Member read private staff data'; END IF;
END $$;
-- Team Work detail shares the same assignee, membership and scope checks.
SELECT set_config('request.jwt.claim.sub','68141214-0000-4000-8000-000000000001',true);
DO $$
DECLARE
  actor uuid := auth.uid();
  coach uuid := '68141214-0000-4000-8000-000000000002';
  member uuid := '68141214-0000-4000-8000-000000000003';
  restricted uuid := '68141214-0000-4000-8000-000000000005';
  person uuid := current_setting('review.member_id')::uuid;
  other_person uuid := current_setting('review.unassigned')::uuid;
  original_owner uuid;
  task uuid;
  outside uuid;
  goal uuid;
  series uuid;
  due timestamptz := '2099-03-03 09:00Z';
BEGIN
  IF has_function_privilege('anon','public.save_work_desk_task(uuid,uuid,timestamptz,uuid,timestamptz,boolean)','EXECUTE')
    OR has_function_privilege('anon','private.save_work_desk_task(uuid,uuid,timestamptz,uuid,timestamptz,boolean)','EXECUTE')
    THEN RAISE EXCEPTION 'Anonymous task edit privilege'; END IF;
  SELECT assigned_to INTO original_owner FROM public.contacts WHERE id=person;
  INSERT INTO public.follow_up_tasks(contact_id,title,instructions) VALUES(person,'Reminder','Read this') RETURNING id INTO task;
  INSERT INTO public.follow_up_tasks(contact_id,title) VALUES(other_person,'Other work') RETURNING id INTO outside;
  BEGIN
    PERFORM public.save_work_desk_task(task,NULL,NULL,member,due,true);
    RAISE EXCEPTION 'Invalid assignee accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    PERFORM public.save_work_desk_task(outside,NULL,NULL,coach,due,true);
    RAISE EXCEPTION 'Task expanded contact scope';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    PERFORM public.save_work_desk_task(task,NULL,NULL,coach,'infinity',false);
    RAISE EXCEPTION 'Invalid due date accepted';
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;

  IF NOT public.save_work_desk_task(task,NULL,NULL,coach,due,false)
    THEN RAISE EXCEPTION 'Atomic handoff failed'; END IF;
  IF NOT EXISTS (SELECT FROM public.admin_work_desk WHERE task_id=task AND assigned_to=coach AND due_at=due AND status='open')
    OR NOT EXISTS (SELECT FROM public.admin_work_desk_assignments WHERE task_id=task AND assigned_name='Review Coach')
    OR (SELECT assigned_to FROM public.contacts WHERE id=person) IS DISTINCT FROM original_owner
    THEN RAISE EXCEPTION 'Task save lost changes, history, or contact ownership'; END IF;

  IF public.save_work_desk_task(task,NULL,due,actor,due,true) OR public.save_work_desk_task(task,coach,NULL,actor,due,true)
    THEN RAISE EXCEPTION 'Stale staff assignment or due date accepted'; END IF;
  IF NOT public.save_work_desk_task(task,coach,due,coach,NULL,false)
    THEN RAISE EXCEPTION 'Could not remove a one-time due date'; END IF;
  PERFORM set_config('request.jwt.claim.sub',coach::text,true);
  IF public.save_work_desk_task(outside,NULL,NULL,NULL,due,true)
    THEN RAISE EXCEPTION 'Out-of-scope contact changed'; END IF;
  IF NOT public.save_work_desk_task(task,coach,NULL,actor,due,true)
    THEN RAISE EXCEPTION 'Could not save and complete'; END IF;
  IF public.save_work_desk_task(task,actor,due,actor,NULL,false)
    OR public.save_work_desk_task(task,actor,due,actor,due,true)
    OR NOT EXISTS (SELECT FROM public.follow_up_tasks WHERE id=task AND status='completed' AND completed_by=coach
      AND assigned_to=actor AND due_at=due AND instructions='Read this')
    OR (SELECT count(*) FROM public.contact_activity WHERE metadata->>'task_id'=task::text
      AND activity_type='task_completed' AND actor_user_id=coach) <> 1
    THEN RAISE EXCEPTION 'Completion, attribution, notes or activity invalid'; END IF;

  goal := public.create_work_desk_task('Client reminder','client',person,'normal',NULL);
  IF public.save_work_desk_task(goal,NULL,NULL,coach,due,true)
    THEN RAISE EXCEPTION 'Converted a client task'; END IF;
  IF NOT public.save_work_desk_task(goal,NULL,NULL,NULL,due,false)
    THEN RAISE EXCEPTION 'Client due date change failed'; END IF;
  series := public.create_weekly_work_desk_task('Follow-up series','general',NULL,'normal',due,2,'UTC');
  BEGIN
    PERFORM public.save_work_desk_task(series,NULL,due,coach,NULL,true);
    RAISE EXCEPTION 'Weekly task lost its due date';
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  IF NOT public.save_work_desk_task(series,NULL,due,coach,due + interval '1 day',true)
    THEN RAISE EXCEPTION 'Weekly task update failed'; END IF;
  IF NOT EXISTS (SELECT FROM public.admin_work_desk WHERE title='Follow-up series' AND status='open'
    AND assigned_to=coach AND due_at='2099-03-10 09:00Z' AND recurrence_weekday=2)
    THEN RAISE EXCEPTION 'Weekly schedule changed'; END IF;

  FOREACH actor IN ARRAY ARRAY[restricted,member] LOOP
    PERFORM set_config('request.jwt.claim.sub',actor::text,true);
    BEGIN
      PERFORM public.save_work_desk_task(goal,NULL,due,NULL,NULL,true);
      RAISE EXCEPTION 'View-only staff or member saved staff work';
    EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  END LOOP;
END $$;
SET CONSTRAINTS ALL IMMEDIATE;
ROLLBACK;
