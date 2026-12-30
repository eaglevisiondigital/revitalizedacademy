-- Both weeks share the existing template, access checks, validation and retry
-- rules. The date sent with a late submission only checks for a stale form.
-- The server chooses the week from its own clock in the member's time zone.
create function private.rva_weekly_checkin_for_period(
  p_time_zone text, p_responses jsonb, p_submit boolean, p_previous boolean, p_period_start date
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  member record;
  weekly uuid;
  current_monday date;
  monday date;
  metric_time timestamptz;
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
  current_monday := date_trunc('week',timezone(p_time_zone,statement_timestamp()))::date;
  monday := case when p_previous then current_monday - 7 else current_monday end;
  if p_previous and p_submit and p_period_start is distinct from monday then
    raise exception 'Check-in week changed. Reload Progress.' using errcode = 'PT409';
  end if;
  select id into strict weekly from public.checkin_templates
    where template_key = 'weekly-revitalized-checkin' and active and metadata->>'version' = 'rva-weekly-v2';
  select exists (
    select from public.health_observations o
    where o.contact_id = member.contact_id and (o.membership_id = member.membership_id or o.membership_id is null)
      and o.metric_key in ('sleep_duration','sleep_hours') and o.value_numeric between 0 and 24
      and coalesce(o.unit,'hours') in ('hours','hour','h','hr','hrs')
      and o.observed_at >= (monday::timestamp at time zone p_time_zone)
      and o.observed_at < ((monday+7)::timestamp at time zone p_time_zone)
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
      -- The submission trigger copies submitted_at into the Progress entries
      -- before challenge totals are computed. Give it the same time as the
      -- remaining readings, then store the actual submission time below.
      metric_time := case when p_previous then (monday+6 + time '12:00') at time zone p_time_zone
                          else now() end;
      if item.status = 'draft' and item.responses ? 'best_health' then
        update public.client_checkins set responses = cleaned, status = 'submitted', period_end = monday+6,
          submitted_at = metric_time, updated_at = now() where id = item.id and status = 'draft'
          and created_by = actor and membership_id = member.membership_id returning * into strict item;
      else
        insert into public.client_checkins
          (contact_id,membership_id,template_id,period_start,period_end,status,responses,submitted_at,created_by)
        values (member.contact_id,member.membership_id,weekly,monday,monday+6,'submitted',cleaned,metric_time,actor)
        returning * into item;
      end if;

      -- The existing AFTER trigger queues review and writes energy, mood,
      -- stress and sleep. Some installations also sync circumferences.
      insert into public.progress_entries
        (contact_id,membership_id,metric_key,value_numeric,recorded_at,source,created_by,metadata)
      select member.contact_id,member.membership_id,k,v::numeric,metric_time,'member',actor,
        jsonb_build_object('checkin_id',item.id)
      from jsonb_each_text(cleaned) as answers(k,v)
      where k in ('energy','mood','sleep_hours','stress','cognitive_clarity','weight','waist','thigh','arm','neck')
        and not exists (select from public.progress_entries e where e.contact_id = member.contact_id
          and e.metric_key = k and e.metadata->>'checkin_id' = item.id::text);

      if p_previous then
        -- This update stays in the same transaction and does not touch
        -- status, so it cannot fire the review or progress triggers again.
        update public.client_checkins set submitted_at = now() where id = item.id;
      end if;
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
        and h.status in ('submitted','reviewed') and h.period_start <= current_monday
        and h.responses ? 'best_health' and jsonb_typeof(h.responses->'felt_healthy') = 'number'
        and h.responses->>'felt_healthy' ~ '^([1-9]|10)([.]0+)?$'), '[]'::jsonb));
end $$;

-- Keep both public current-week signatures and the private compatibility
-- entry point. A caller can only request the current or preceding week.
create or replace function private.rva_weekly_checkin(p_time_zone text, p_responses jsonb, p_submit boolean)
returns jsonb language sql security invoker set search_path = '' as $$
  select private.rva_weekly_checkin_for_period(p_time_zone,p_responses,p_submit,false,null);
$$;

create function public.get_my_previous_weekly_progress_checkin(p_time_zone text)
returns jsonb language sql security invoker set search_path = '' as $$
  select private.rva_weekly_checkin_for_period(p_time_zone,null,false,true,null);
$$;

create function public.submit_my_previous_weekly_progress_checkin(
  p_responses jsonb, p_period_start date, p_time_zone text
)
returns jsonb language sql security invoker set search_path = '' as $$
  select private.rva_weekly_checkin_for_period(p_time_zone,p_responses,true,true,p_period_start);
$$;

revoke all on function private.rva_weekly_checkin_for_period(text,jsonb,boolean,boolean,date),
  public.get_my_previous_weekly_progress_checkin(text),
  public.submit_my_previous_weekly_progress_checkin(jsonb,date,text) from public,anon;
grant execute on function private.rva_weekly_checkin_for_period(text,jsonb,boolean,boolean,date),
  public.get_my_previous_weekly_progress_checkin(text),
  public.submit_my_previous_weekly_progress_checkin(jsonb,date,text) to authenticated;

notify pgrst,'reload schema';
