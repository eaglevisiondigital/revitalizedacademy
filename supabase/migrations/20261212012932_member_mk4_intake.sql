begin;
create table private.mk4_profiles (
 contact_id uuid primary key references public.contacts(id),
 answers jsonb not null,
 revision integer not null,
 completed_at timestamptz,
 updated_at timestamptz not null default now()
);
alter table private.mk4_profiles enable row level security;
revoke all on private.mk4_profiles from public,anon,authenticated,service_role;

create function private.mk4_intake(op text, target uuid, payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 actor uuid := auth.uid();
 cid uuid := target;
 coach boolean := target is not null;
 profile private.mk4_profiles%rowtype;
 draft private.vitality_assessment_drafts%rowtype;
 ident jsonb;
 fields jsonb := '{}';
 carried jsonb := '{}';
 incoming jsonb := payload->'answers';
 allowed text[];
begin
 if actor is null then raise insufficient_privilege; end if;
 if op='clients' then
   if private.active_staff_session() is not true then raise insufficient_privilege; end if;
   return (select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'name',concat_ws(' ',c.first_name,c.last_name),'email',c.email)
     order by c.last_name,c.first_name),'[]') from public.contacts c join public.client_access a on a.contact_id=c.id
     where a.status='active' and private.habit_staff_access(c.id,false,true));
 end if;
 if coach then
   if private.habit_staff_access(cid,false,true) is not true or
      not exists(select from public.client_access where contact_id=cid and status='active') then raise insufficient_privilege; end if;
 else
   select contact_id into strict cid from public.client_access where user_id=actor;
   if private.habit_member_access(cid) is not true then raise insufficient_privilege; end if;
 end if;
 if op in ('save','finish') then
   if coach then raise insufficient_privilege; end if;
   perform pg_advisory_xact_lock(hashtextextended('mk4:'||cid::text,0));
 elsif op is distinct from 'read' then raise insufficient_privilege;
 end if;

 select * into profile from private.mk4_profiles where contact_id=cid;
 select * into draft from private.vitality_assessment_drafts d
 where d.contact_id=cid and d.status='completed' and d.verified_at is not null
   and d.snapshot->>'pathway'='Adult'
   and private.vitality_snapshot_values(d.snapshot,'assessment_for')='["Myself"]'::jsonb
 order by d.completed_at desc nulls last,d.id desc limit 1;
 if found then
   ident := draft.identity;
   select coalesce(jsonb_object_agg(k,v),'{}') into fields
   from jsonb_object_keys(draft.snapshot->'fields') k
   cross join lateral (select private.vitality_snapshot_values(draft.snapshot,k) v) f
   where v <> '[]';
   select coalesce(jsonb_object_agg(k,btrim(v)),'{}') into carried from (values
     ('lead1',btrim(ident->>'first_name')||' '||btrim(ident->>'last_name')),
     ('lead2',ident->>'email'),('lead3',ident->>'phone'),
     ('lead6',case when ident->>'referral_source'='Other' then ident->>'referral_source_other'
                   when ident->>'referral_source'='Sales Rep' then 'Sales Rep · '||nullif(ident->>'sales_rep_name','')
                   else ident->>'referral_source' end),
     ('health3',fields#>>'{most_concerning_symptoms,0}'),
     ('health93',case when fields#>>'{bowel_movement_frequency,0}' in ('1/day','2–4/day','Every other day','Fewer than 3/week')
                      then fields#>>'{bowel_movement_frequency,0}' end)
   ) pairs(k,v) where v ~ '[^[:space:]]' and (k<>'lead1' or
     (ident->>'first_name' ~ '[^[:space:]]' and ident->>'last_name' ~ '[^[:space:]]'));
 end if;

 if op in ('save','finish') then
   if (payload->>'revision')::int is distinct from coalesce(profile.revision,0)
      or payload->>'source' is distinct from draft.id::text then raise exception 'Reload profile' using errcode='40001'; end if;
   select array_agg(prefix||n) || array['height','weight'] into allowed
   from (values ('lead',1,19),('basic',1,4),('discovery',1,63),('health',2,133),('rating',1,12)) groupset(prefix,lo,hi)
   cross join lateral generate_series(lo,hi) n;
   if jsonb_typeof(incoming) is distinct from 'object' or octet_length(incoming::text)>750000
     or exists(select from jsonb_each(incoming) where not key=any(allowed) or jsonb_typeof(value)<>'string'
       or length(value#>>'{}')>3000 or (value#>>'{}') !~ '[^[:space:]]'
       or (key like 'rating%' and value#>>'{}' !~ '^([1-9]|10)$'))
     or (op='finish' and not ((incoming||carried) ?& allowed)) then raise exception 'Invalid or incomplete answers'; end if;
   insert into private.mk4_profiles(contact_id,answers,revision,completed_at)
   values(cid,incoming,coalesce(profile.revision,0)+1,case when op='finish' then now() end)
   on conflict(contact_id) do update set answers=excluded.answers,revision=excluded.revision,
     completed_at=excluded.completed_at,updated_at=now() returning * into profile;
 end if;
 return jsonb_build_object('revision',coalesce(profile.revision,0),'answers',coalesce(profile.answers,'{}'),
   'source',draft.id,'carried',carried,'roadmap',fields,'completed',profile.completed_at,
   'writable',coach and private.habit_staff_access(cid,true,true));
end $$;
create function public.mk4_intake(op text,target uuid default null,payload jsonb default '{}')
returns jsonb language sql security invoker set search_path='' as $$
 select private.mk4_intake(op,target,payload)
$$;
revoke all on function private.mk4_intake(text,uuid,jsonb),public.mk4_intake(text,uuid,jsonb) from public,anon;
grant execute on function private.mk4_intake(text,uuid,jsonb),public.mk4_intake(text,uuid,jsonb) to authenticated;
commit;
