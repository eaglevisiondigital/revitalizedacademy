-- Synthetic Journey fixture for PGlite only. store.mjs supplies the reader
-- tables and auth context. This subset omits unrelated jobs and integrations.
alter table public.vitality_reports
  add column original_filename text, add column reviewed_by uuid, add column updated_at timestamptz default now();
alter table public.contact_journeys
  add column journey_key text default 'assessment_first', add column current_step_key text,
  add column progress_percent int default 0, add column next_action_at timestamptz,
  add column completed_at timestamptz, add column last_activity_at timestamptz,
  add column updated_at timestamptz default now();

create table public.contact_journey_steps (
  id uuid primary key default gen_random_uuid(), journey_id uuid not null references public.contact_journeys(id),
  step_key text not null, step_order int not null, name text not null, required boolean not null default true,
  status text not null default 'pending', assigned_to uuid, due_at timestamptz, started_at timestamptz,
  completed_at timestamptz, completion_source text, updated_at timestamptz default now(),
  unique(journey_id,step_key), unique(journey_id,step_order)
);
create table public.journey_step_definitions (
  journey_key text, step_key text, default_due_hours int, primary key(journey_key,step_key)
);
insert into public.journey_step_definitions (journey_key, step_key)
  values ('assessment_first','report_review'), ('assessment_first','report_send'), ('assessment_first','outbound_call');
create table public.journey_step_actions (
  id uuid primary key default gen_random_uuid(), contact_id uuid not null,
  journey_id uuid not null references public.contact_journeys(id),
  journey_step_id uuid not null references public.contact_journey_steps(id),
  action_type text not null check (action_type in ('email','sms','call','task','review')),
  status text not null default 'assigned' check (status in ('draft','assigned','in_progress','completed','cancelled')),
  assigned_to uuid, due_at timestamptz, template_id uuid, subject text, body text, instructions text,
  created_by uuid, completed_by uuid, completed_at timestamptz, metadata jsonb not null default '{}',
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.follow_up_tasks (
  id uuid primary key default gen_random_uuid(), contact_id uuid not null, assigned_to uuid, title text not null,
  due_at timestamptz, status text not null default 'open', priority text, created_by uuid,
  created_at timestamptz default now(), completed_at timestamptz, task_type text, journey_id uuid,
  journey_step_id uuid, journey_action_id uuid references public.journey_step_actions(id), instructions text
);
create table public.journey_events (
  id uuid primary key default gen_random_uuid(), contact_id uuid not null, journey_id uuid, step_id uuid,
  event_type text not null, source text not null default 'system', actor_user_id uuid,
  metadata jsonb not null default '{}', occurred_at timestamptz default now(), dedupe_key text unique
);
create table public.contact_activity (
  contact_id uuid, activity_type text, title text, detail text, actor_user_id uuid, metadata jsonb
);
create table public.journey_automation_jobs (
  journey_id uuid, status text, processed_at timestamptz, result jsonb, payload jsonb
);

-- Exact function and trigger definitions from supabase/baselines/2026-09-26/schema.sql.

-- supabase/baselines/2026-09-26/schema.sql:4381-4411, 23983
CREATE OR REPLACE FUNCTION private.sync_report_review_to_journey()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'private'
AS $function$
begin
  if NEW.status='approved'
     and (TG_OP='INSERT' or OLD.status is distinct from NEW.status) then
    update public.contact_journey_steps
    set status='completed',
        completion_source='vitality_report_approved',
        completed_at=coalesce(completed_at,now()),
        updated_at=now()
    where journey_id=NEW.journey_id
      and step_key='report_review'
      and status not in ('completed','skipped');

    insert into public.contact_activity(contact_id,activity_type,title,detail,actor_user_id,metadata)
    values(
      NEW.contact_id,'vitality_report_approved','Vitality report approved',
      coalesce(NEW.original_filename,'Report approved for client delivery'),
      NEW.approved_by,
      jsonb_build_object('report_id',NEW.id,'journey_id',NEW.journey_id)
    );
  end if;

  return NEW;
end;
$function$
;
CREATE TRIGGER sync_report_review_to_journey_trigger AFTER INSERT OR UPDATE OF status ON vitality_reports FOR EACH ROW EXECUTE FUNCTION private.sync_report_review_to_journey();

-- supabase/baselines/2026-09-26/schema.sql:4038-4114, 23981
CREATE OR REPLACE FUNCTION private.create_followup_for_journey_action()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'private'
AS $function$
declare
  v_step_name text;
  v_title text;
  v_existing uuid;
  v_is_reminder boolean := false;
begin
  if NEW.status not in ('assigned','in_progress') then
    return NEW;
  end if;

  select name into v_step_name
  from public.contact_journey_steps
  where id=NEW.journey_step_id;

  v_title := case NEW.action_type
    when 'email' then 'Email: ' || coalesce(v_step_name,'Journey next step')
    when 'sms' then 'Text: ' || coalesce(v_step_name,'Journey next step')
    when 'call' then 'Call: ' || coalesce(v_step_name,'Journey next step')
    when 'review' then 'Review: ' || coalesce(v_step_name,'Journey next step')
    else coalesce(v_step_name,'Journey next step')
  end;

  v_is_reminder := coalesce(NEW.metadata->>'reminder','') <> '';

  select id into v_existing
  from public.follow_up_tasks
  where contact_id=NEW.contact_id
    and journey_step_id=NEW.journey_step_id
    and status='open'
    and (
      journey_action_id=NEW.id
      or (
        not v_is_reminder
        and (
          task_type=NEW.action_type
          or (
            NEW.action_type in ('review','call','task')
            and task_type='journey'
          )
        )
      )
    )
  order by created_at
  limit 1;

  if v_existing is not null then
    update public.follow_up_tasks
    set assigned_to=coalesce(NEW.assigned_to,assigned_to),
        due_at=coalesce(NEW.due_at,due_at),
        title=v_title,
        task_type=NEW.action_type,
        journey_action_id=NEW.id,
        instructions=coalesce(NEW.instructions,NEW.body,instructions)
    where id=v_existing;
  else
    insert into public.follow_up_tasks(
      contact_id,assigned_to,title,due_at,status,priority,created_by,
      task_type,journey_id,journey_step_id,journey_action_id,instructions
    )
    values(
      NEW.contact_id,NEW.assigned_to,v_title,NEW.due_at,'open',
      case when NEW.due_at is not null and NEW.due_at <= now() + interval '24 hours' then 'high' else 'normal' end,
      NEW.created_by,NEW.action_type,NEW.journey_id,NEW.journey_step_id,NEW.id,
      coalesce(NEW.instructions,NEW.body)
    );
  end if;

  return NEW;
end;
$function$
;
CREATE TRIGGER create_followup_for_journey_action_trigger AFTER INSERT ON journey_step_actions FOR EACH ROW EXECUTE FUNCTION private.create_followup_for_journey_action();

-- supabase/baselines/2026-09-26/schema.sql:4116-4137, 23953
CREATE OR REPLACE FUNCTION private.complete_journey_action_from_task()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'private'
AS $function$
begin
  if NEW.status='completed'
     and OLD.status is distinct from NEW.status
     and NEW.journey_action_id is not null then
    update public.journey_step_actions
    set status='completed',
        completed_by=(select auth.uid()),
        completed_at=coalesce(completed_at,now()),
        updated_at=now()
    where id=NEW.journey_action_id
      and status not in ('completed','cancelled');
  end if;
  return NEW;
end;
$function$
;
CREATE TRIGGER complete_journey_action_from_task_trigger AFTER UPDATE OF status ON follow_up_tasks FOR EACH ROW EXECUTE FUNCTION private.complete_journey_action_from_task();

-- supabase/baselines/2026-09-26/schema.sql:4413-4449, 23979
CREATE OR REPLACE FUNCTION private.advance_journey_step_from_completed_action()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'private'
AS $function$
declare
  v_step_key text;
begin
  if NEW.status <> 'completed' or OLD.status is not distinct from NEW.status then
    return NEW;
  end if;

  select step_key into v_step_key
  from public.contact_journey_steps
  where id=NEW.journey_step_id;

  if (
    v_step_key='report_send'
    and NEW.action_type in ('email','sms')
  ) or (
    v_step_key='preconsultation_doc'
    and NEW.action_type='email'
  ) then
    update public.contact_journey_steps
    set status='completed',
        completion_source='completed_journey_action',
        completed_at=coalesce(completed_at,now()),
        updated_at=now()
    where id=NEW.journey_step_id
      and status not in ('completed','skipped');
  end if;

  return NEW;
end;
$function$
;
CREATE TRIGGER advance_journey_step_from_completed_action_trigger AFTER UPDATE OF status ON journey_step_actions FOR EACH ROW EXECUTE FUNCTION private.advance_journey_step_from_completed_action();

-- supabase/baselines/2026-09-26/schema.sql:5573-5684, 23977
CREATE OR REPLACE FUNCTION private.sync_journey_after_step_change()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'private'
AS $function$
declare
  v_journey public.contact_journeys%rowtype;
  v_next public.contact_journey_steps%rowtype;
  v_progress integer;
begin
  select * into v_journey
  from public.contact_journeys
  where id=NEW.journey_id;

  if TG_OP='UPDATE' and OLD.status is distinct from NEW.status then
    if NEW.status in ('completed','waived') and NEW.completed_at is null then
      update public.contact_journey_steps
      set completed_at=now(),updated_at=now()
      where id=NEW.id;
      NEW.completed_at := now();
    end if;

    if NEW.status in ('completed','skipped','waived') then
      insert into public.journey_events(
        contact_id,journey_id,step_id,event_type,source,actor_user_id,metadata,dedupe_key
      )
      values(
        v_journey.contact_id,NEW.journey_id,NEW.id,'step_completed',
        coalesce(NEW.completion_source,'staff'),
        (select auth.uid()),
        jsonb_build_object('step_key',NEW.step_key,'step_name',NEW.name,'status',NEW.status),
        'step-completed:' || NEW.id::text || ':' || NEW.status
      )
      on conflict (dedupe_key) do nothing;

      update public.journey_automation_jobs
      set status='cancelled',processed_at=now(),
          result=jsonb_build_object('reason','step_completed_before_job_ran')
      where journey_id=NEW.journey_id
        and status='queued'
        and payload->>'required_step_key'=NEW.step_key;
    end if;
  end if;

  select round(
    100.0 * count(*) filter (where status in ('completed','skipped','waived'))
    / nullif(count(*),0)
  )::int
  into v_progress
  from public.contact_journey_steps
  where journey_id=NEW.journey_id;

  select * into v_next
  from public.contact_journey_steps
  where journey_id=NEW.journey_id
    and required
    and status not in ('completed','skipped','waived')
  order by step_order
  limit 1;

  if not found then
    select * into v_next
    from public.contact_journey_steps
    where journey_id=NEW.journey_id
      and status not in ('completed','skipped','waived')
    order by step_order
    limit 1;
  end if;

  if v_next.id is null then
    update public.contact_journeys
    set current_step_key=null,progress_percent=100,status='completed',
        completed_at=coalesce(completed_at,now()),next_action_at=null,
        last_activity_at=now(),updated_at=now()
    where id=NEW.journey_id;
  else
    if v_next.status='pending' then
      update public.contact_journey_steps s
      set status='in_progress',
          started_at=coalesce(s.started_at,now()),
          due_at=case
            when s.due_at is null and d.default_due_hours is not null
              then now() + make_interval(hours => d.default_due_hours)
            else s.due_at
          end,
          updated_at=now()
      from public.contact_journeys j
      join public.journey_step_definitions d
        on d.journey_key=j.journey_key
       and d.step_key=v_next.step_key
      where s.id=v_next.id
        and j.id=NEW.journey_id;

      select * into v_next
      from public.contact_journey_steps
      where id=v_next.id;
    end if;

    update public.contact_journeys
    set current_step_key=v_next.step_key,
        progress_percent=coalesce(v_progress,0),
        next_action_at=v_next.due_at,
        last_activity_at=now(),
        updated_at=now()
    where id=NEW.journey_id;
  end if;

  return NEW;
end;
$function$
;
CREATE TRIGGER sync_journey_after_step_change_trigger AFTER UPDATE OF status ON contact_journey_steps FOR EACH ROW WHEN (old.status IS DISTINCT FROM new.status) EXECUTE FUNCTION private.sync_journey_after_step_change();

-- supabase/baselines/2026-09-26/schema.sql:3762-3806, 23967
CREATE OR REPLACE FUNCTION private.expand_completed_journey_step()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'private'
AS $function$
declare
  v_step_key text;
  v_semantic_event text;
begin
  if NEW.event_type <> 'step_completed' then
    return NEW;
  end if;

  v_step_key := NEW.metadata->>'step_key';

  v_semantic_event := case v_step_key
    when 'application_interview_schedule' then 'application_interview_scheduled'
    when 'application_interview' then 'application_interview_completed'
    when 'consultation_schedule' then 'consultation_scheduled'
    when 'consultation' then 'consultation_completed'
    when 'payment_agreement' then 'payment_completed'
    when 'report_send' then 'report_sent'
    when 'onboarding_health_questionnaire' then 'onboarding_completed'
    when 'backend_activation' then 'member_access_activated'
    else null
  end;

  if v_semantic_event is not null then
    insert into public.journey_events(
      contact_id,journey_id,step_id,event_type,source,actor_user_id,metadata,dedupe_key
    )
    values(
      NEW.contact_id,NEW.journey_id,NEW.step_id,v_semantic_event,
      NEW.source,NEW.actor_user_id,
      NEW.metadata || jsonb_build_object('derived_from','step_completed'),
      'semantic:' || NEW.step_id::text || ':' || v_semantic_event
    )
    on conflict (dedupe_key) do nothing;
  end if;

  return NEW;
end;
$function$
;
CREATE TRIGGER expand_completed_journey_step_trigger AFTER INSERT ON journey_events FOR EACH ROW EXECUTE FUNCTION private.expand_completed_journey_step();

-- supabase/baselines/2026-09-26/schema.sql:3398-3422, 23969
CREATE OR REPLACE FUNCTION private.mark_report_sent_from_journey()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'private'
AS $function$
begin
  if NEW.event_type='report_sent' then
    update public.vitality_reports
    set status='sent',
        sent_at=coalesce(sent_at,now()),
        updated_at=now()
    where id=(
      select id
      from public.vitality_reports
      where journey_id=NEW.journey_id
        and status in ('approved','sent')
      order by created_at desc
      limit 1
    );
  end if;
  return NEW;
end;
$function$
;
CREATE TRIGGER mark_report_sent_from_journey_trigger AFTER INSERT ON journey_events FOR EACH ROW EXECUTE FUNCTION private.mark_report_sent_from_journey();
