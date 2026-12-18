-- Member-app schema only. Retain the template id and the unique contact/week
-- constraint. Previously submitted/reviewed responses and drafts stay intact.
do $$
declare
  weekly uuid;
begin
  select id into strict weekly from public.checkin_templates
  where template_key = 'weekly-revitalized-checkin' and active for update;
  if exists (select from public.checkin_template_fields where template_id = weekly
             and field_key not in ('energy','mood','stress','sleep_hours','wins','challenges','questions',
                                   'bristol_stool_type','muscle_mass','body_fat_mass','waist','thigh','arm','neck')) then
    raise exception 'Check the active weekly template before replacing it';
  end if;
  update public.checkin_templates
    set metadata = coalesce(metadata,'{}'::jsonb) || jsonb_build_object(
      'version','rva-weekly-v2', 'previous_fields',
      (select jsonb_agg(to_jsonb(f) order by f.display_order) from public.checkin_template_fields f
       where f.template_id = weekly))
    where id = weekly;

  -- Only retire definitions in this template. Do not interpret an old energy
  -- or mood rating as the answer to one of the new questions.
  delete from public.checkin_template_fields where template_id = weekly;
  insert into public.checkin_template_fields
    (template_id,display_order,field_key,label,field_type,required,minimum_value,maximum_value,metadata)
  select weekly,position,key,prompt,kind,position <= 16,lo,hi,
    jsonb_strip_nulls(jsonb_build_object('unit',unit,'step',case kind when 'rating' then 1 when 'number' then 0.01 end))
  from (values
    (1,'best_health','Best thing that happened for your health this week?','textarea',null,null,null),
    (2,'could_improve','What could have gone better?','textarea',null,null,null),
    (3,'mood','Honestly rate overall mood.','rating',1,10,null),
    (4,'roadblocks','Speedbumps/roadblocks?','textarea',null,null,null),
    (5,'goal_clarity','Clarity on what to do to reach goals (1-10).','rating',1,10,null),
    (6,'energy','Energized 1-10.','rating',1,10,null),
    (7,'athletic','Athletic 1-10.','rating',1,10,null),
    (8,'refined','Refined 1-10.','rating',1,10,null),
    (9,'organized','Organized 1-10.','rating',1,10,null),
    (10,'felt_healthy','Honestly, how healthy did you feel 1-10 (history over time).','rating',1,10,null),
    (11,'symptoms','Changes in symptoms, positive or negative?','textarea',null,null,null),
    (12,'coach_support','How could your coach and RVA help you better?','textarea',null,null,null),
    (13,'sleep_hours','Average Sleep','number',0,24,'hours'),
    (14,'cognitive_clarity','Cognitive clarity 1-10','rating',1,10,null),
    (15,'stress','Stress 1-10','rating',1,10,null),
    (16,'weight','Bodyweight','number',0.01,null,'lb'),
    (17,'waist','Waist','number',0.01,null,'in'),
    (18,'thigh','Thigh','number',0.01,null,'in'),
    (19,'arm','Arm','number',0.01,null,'in'),
    (20,'neck','Neck','number',0.01,null,'in')
  ) fields(position,key,prompt,kind,lo,hi,unit);
end $$;

insert into public.progress_metric_catalog
  (metric_key,label,category,unit,value_type,minimum_value,maximum_value,member_trackable,active,display_order)
values
  ('cognitive_clarity','Cognitive clarity','Wellness','1-10','rating',1,10,true,true,91),
  ('stress','Stress','Wellness','1-10','rating',1,10,true,true,92),
  ('waist','Waist','Body','in','number',0.01,null,true,true,121),
  ('thigh','Thigh','Body','in','number',0.01,null,true,true,122),
  ('arm','Arm','Body','in','number',0.01,null,true,true,123),
  ('neck','Neck','Body','in','number',0.01,null,true,true,124)
on conflict (metric_key) do nothing;

-- member_intake_subject is a private eligibility gate. Only this private
-- function may write a weekly submission, with no caller-supplied identity,
-- dates, review state or coach. The public entry points run as the invoker.
create or replace function private.rva_weekly_checkin(p_time_zone text, p_responses jsonb, p_submit boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  member record;
  weekly uuid;
  monday date;
  smart_sleep boolean;
  item public.client_checkins%rowtype;
  field public.checkin_template_fields%rowtype;
  answer jsonb;
  cleaned jsonb := '{}'::jsonb;
  amount numeric;
  written text;
  actor uuid := auth.uid();
begin
  select * into member from private.member_intake_subject();
  if actor is null or member.contact_id is null or member.membership_id is null then
    raise exception 'Active membership required' using errcode = '42501';
  end if;
  if not exists (select from pg_catalog.pg_timezone_names where name = p_time_zone) then
    raise exception 'Invalid time zone' using errcode = '22023';
  end if;
  monday := date_trunc('week',timezone(p_time_zone,statement_timestamp()))::date;
  select id into strict weekly from public.checkin_templates
    where template_key = 'weekly-revitalized-checkin' and active and metadata->>'version' = 'rva-weekly-v2';
  select exists (
    select from public.health_observations o
    where o.contact_id = member.contact_id and (o.membership_id = member.membership_id or o.membership_id is null)
      and o.metric_key in ('sleep_duration','sleep_hours') and o.value_numeric between 0 and 24
      and coalesce(o.unit,'hours') in ('hours','hour','h','hr','hrs')
      and o.observed_at >= (monday::timestamp at time zone p_time_zone)
      and o.observed_at <= statement_timestamp()
  ) into smart_sleep;

  if p_submit then
    perform pg_advisory_xact_lock(hashtextextended('weekly-progress:'||member.contact_id::text||':'||monday::text,0));
  end if;
  select c.* into item from public.client_checkins c
    where c.contact_id = member.contact_id and c.template_id = weekly and c.period_start = monday
      and (c.status <> 'draft' or (c.created_by = actor and c.membership_id = member.membership_id))
    order by (c.status <> 'draft') desc,c.created_at desc,c.id desc limit 1;

  if p_submit then
    if jsonb_typeof(p_responses) is distinct from 'object' or octet_length(p_responses::text) > 65536
      or exists (select from jsonb_object_keys(p_responses) k where not exists (
        select from public.checkin_template_fields f where f.template_id = weekly and f.field_key = k))
    then raise exception 'Unexpected answers' using errcode = '22023'; end if;

    for field in select * from public.checkin_template_fields where template_id = weekly loop
      answer := p_responses->field.field_key;
      if answer is null then
        if field.required and not (field.field_key = 'sleep_hours' and (smart_sleep or
             (item.status in ('submitted','reviewed') and not (item.responses ? 'sleep_hours')) is true)) then
          raise exception 'Missing answer for %',field.field_key using errcode = '22023';
        end if;
        continue;
      end if;
      if field.field_type = 'textarea' then
        written := regexp_replace(answer#>>'{}','^[[:space:]]+|[[:space:]]+$','','g');
        if jsonb_typeof(answer) <> 'string' or length(written) not between 1 and 2000 then
          raise exception 'Invalid answer for %',field.field_key using errcode = '22023';
        end if;
        cleaned := cleaned || jsonb_build_object(field.field_key,written);
      else
        if jsonb_typeof(answer) <> 'number' then
          raise exception 'Enter a number for %',field.field_key using errcode = '22023';
        end if;
        amount := (answer#>>'{}')::numeric;
        if amount < field.minimum_value or amount > field.maximum_value
          or amount <> round(amount,case field.field_type when 'rating' then 0 else 2 end) then
          raise exception 'Invalid value for %',field.field_key using errcode = '22023';
        end if;
        cleaned := cleaned || jsonb_build_object(field.field_key,amount);
      end if;
    end loop;

    if item.status in ('submitted','reviewed') then
      if item.membership_id is distinct from member.membership_id or item.created_by is distinct from actor
        or item.responses is distinct from cleaned then
        raise exception 'Already submitted for this week' using errcode = '23505';
      end if;
    else
      if smart_sleep and cleaned ? 'sleep_hours' then
        raise exception 'Sleep has synced. Reload this check-in.' using errcode = '22023';
      end if;
      if item.status = 'draft' and item.responses ? 'best_health' then
        update public.client_checkins set responses = cleaned, status = 'submitted', period_end = monday+6,
          submitted_at = now(), updated_at = now() where id = item.id and status = 'draft'
          and created_by = actor and membership_id = member.membership_id returning * into strict item;
      else
        insert into public.client_checkins
          (contact_id,membership_id,template_id,period_start,period_end,status,responses,submitted_at,created_by)
        values (member.contact_id,member.membership_id,weekly,monday,monday+6,'submitted',cleaned,now(),actor)
        returning * into item;
      end if;

      -- The existing AFTER trigger queues review and writes energy, mood,
      -- stress and sleep. Some installations also sync circumferences.
      insert into public.progress_entries
        (contact_id,membership_id,metric_key,value_numeric,recorded_at,source,created_by,metadata)
      select member.contact_id,member.membership_id,k,v::numeric,item.submitted_at,'member',actor,
        jsonb_build_object('checkin_id',item.id)
      from jsonb_each_text(cleaned) as answers(k,v)
      where k in ('energy','mood','sleep_hours','stress','cognitive_clarity','weight','waist','thigh','arm','neck')
        and not exists (select from public.progress_entries e where e.contact_id = member.contact_id
          and e.metric_key = k and e.metadata->>'checkin_id' = item.id::text);
    end if;
  end if;

  return jsonb_build_object(
    'version','rva-weekly-v2','period_start',monday,'period_end',monday+6,
    'status',coalesce(item.status,'not_started'),'checkin_id',item.id,'smart_sleep',smart_sleep,
    'responses',case when item.membership_id = member.membership_id and item.created_by = actor
      and item.responses ? 'best_health' then item.responses else '{}'::jsonb end,
    'fields',(select jsonb_agg(to_jsonb(f)-'id'-'template_id' order by f.display_order)
      from public.checkin_template_fields f where f.template_id = weekly),
    'history',coalesce((select jsonb_agg(jsonb_build_object('period_start',h.period_start,
        'value',h.responses->'felt_healthy') order by h.period_start)
      from public.client_checkins h where h.contact_id = member.contact_id
        and h.membership_id = member.membership_id and h.template_id = weekly
        and h.status in ('submitted','reviewed') and h.period_start <= monday
        and h.responses ? 'best_health' and jsonb_typeof(h.responses->'felt_healthy') = 'number'
        and h.responses->>'felt_healthy' ~ '^([1-9]|10)([.]0+)?$'), '[]'::jsonb));
end $$;

create or replace function public.get_my_weekly_progress_checkin(p_time_zone text default 'UTC')
returns jsonb language sql security invoker set search_path = '' as $$
  select private.rva_weekly_checkin(p_time_zone,null,false);
$$;
create or replace function public.submit_my_weekly_progress_checkin(p_responses jsonb, p_time_zone text default 'UTC')
returns jsonb language sql security invoker set search_path = '' as $$
  select private.rva_weekly_checkin(p_time_zone,p_responses,true);
$$;
revoke all on function private.rva_weekly_checkin(text,jsonb,boolean),
  public.get_my_weekly_progress_checkin(text),public.submit_my_weekly_progress_checkin(jsonb,text) from public,anon;
grant execute on function private.rva_weekly_checkin(text,jsonb,boolean),
  public.get_my_weekly_progress_checkin(text),public.submit_my_weekly_progress_checkin(jsonb,text) to authenticated;

-- Keep older clients from bypassing weekly validation via direct writes.
-- Retain the existing policy for unrelated templates, and enforce the same
-- private coaching scope as habit check-ins on weekly reads and reviews.
do $$
declare
  weekly uuid;
begin
  select id into strict weekly from public.checkin_templates where template_key='weekly-revitalized-checkin' and active;
  execute format('create policy rva_weekly_submit on public.client_checkins as restrictive for insert to authenticated
    with check (template_id is distinct from %L)', weekly);
  execute format('create policy rva_weekly_read on public.client_checkins as restrictive for select to authenticated
    using (template_id is distinct from %L or (created_by = (select auth.uid()) and exists
      (select from public.client_access ca where ca.user_id=(select auth.uid()) and ca.status=''active''
        and ca.contact_id=client_checkins.contact_id and ca.membership_id=client_checkins.membership_id))
      or private.habit_staff_access(contact_id,false,true))', weekly);
  execute format('create policy rva_weekly_review on public.client_checkins as restrictive for update to authenticated
    using (template_id is distinct from %L or private.habit_staff_access(contact_id,true,true))
    with check (template_id is distinct from %L or private.habit_staff_access(contact_id,true,true))', weekly,weekly);
end $$;
notify pgrst,'reload schema';
