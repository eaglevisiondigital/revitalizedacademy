begin;

create function private.wave2_valid_symptom_details(p_kind text, p_details jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(
    pg_catalog.jsonb_typeof(p_details) = 'object'
    and case p_kind
      when 'bowel_movement' then
        p_details - 'stool_type' = '{}'::jsonb
        and p_details->'stool_type' in ('0','1','2','3','4','5','6','7')
      when 'urination' then
        p_details - 'appearance' = '{}'::jsonb
        and p_details->>'appearance' in ('clear','pale_yellow','yellow','dark_yellow','amber','other','unknown')
      when 'inflammation_sign' then
        p_details - array['name','severity'] = '{}'::jsonb
        and pg_catalog.jsonb_typeof(p_details->'name') = 'string'
        and pg_catalog.char_length(pg_catalog.btrim(p_details->>'name')) between 1 and 100
        and p_details->'severity' in ('1','2','3','4','5')
      when 'symptom' then
        p_details - array['name','severity'] = '{}'::jsonb
        and pg_catalog.jsonb_typeof(p_details->'name') = 'string'
        and pg_catalog.char_length(pg_catalog.btrim(p_details->>'name')) between 1 and 100
        and p_details->'severity' in ('1','2','3','4','5')
      when 'hydration' then
        p_details - array['amount','unit'] = '{}'::jsonb
        and p_details->>'unit' in ('ml','fl_oz')
        and case when pg_catalog.jsonb_typeof(p_details->'amount') = 'number' then
          (p_details->>'amount')::numeric between 0.01 and 10000
          and pg_catalog.scale((p_details->>'amount')::numeric) <= 2
        else false end
      when 'supplement' then
        p_details - array['name','amount','unit'] = '{}'::jsonb
        and pg_catalog.jsonb_typeof(p_details->'name') = 'string'
        and pg_catalog.char_length(pg_catalog.btrim(p_details->>'name')) between 1 and 100
        and case
          when not (p_details ?| array['amount','unit']) then true
          when pg_catalog.jsonb_typeof(p_details->'amount') = 'number' then
            (p_details->>'amount')::numeric between 0.01 and 1000000
            and pg_catalog.scale((p_details->>'amount')::numeric) <= 2
            and p_details->>'unit' in ('mg','mcg','g','ml','iu','capsule','tablet','scoop','drop')
          else false end
      else false end,
    false
  );
$$;

create table private.wave2_symptom_entries (
  contact_id uuid not null references public.contacts(id) on delete cascade,
  entry_id uuid not null,
  kind text not null,
  occurred_at timestamptz not null check (occurred_at >= '1900-01-01'::timestamptz and pg_catalog.isfinite(occurred_at)),
  details jsonb not null check (private.wave2_valid_symptom_details(kind, details)),
  notes text check (notes is null or pg_catalog.char_length(notes) between 1 and 500),
  primary key (contact_id, entry_id)
);

create index wave2_symptom_entries_history_idx
  on private.wave2_symptom_entries (contact_id, occurred_at desc, entry_id desc);
create index wave2_symptom_entries_kind_history_idx
  on private.wave2_symptom_entries (contact_id, kind, occurred_at desc, entry_id desc);

alter table private.wave2_symptom_entries enable row level security;
revoke all on table private.wave2_symptom_entries from public, anon, authenticated;
revoke all on function private.wave2_valid_symptom_details(text, jsonb) from public, anon, authenticated;

create function public.save_my_wave2_symptom_entry(
  p_entry_id uuid, p_kind text, p_occurred_at timestamptz, p_details jsonb, p_notes text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  client_contact uuid := private.wave2_my_client_contact();
  clean_notes text := nullif(pg_catalog.btrim(p_notes), '');
  stored private.wave2_symptom_entries;
begin
  if p_entry_id is null or p_occurred_at is null
    or p_occurred_at < '1900-01-01'::timestamptz
    or p_occurred_at > pg_catalog.now() + interval '5 minutes'
    or not private.wave2_valid_symptom_details(p_kind, p_details)
    or pg_catalog.char_length(clean_notes) > 500
  then
    raise exception 'Check the entry details and time' using errcode = '22023';
  end if;

  insert into private.wave2_symptom_entries (contact_id, entry_id, kind, occurred_at, details, notes)
  values (client_contact, p_entry_id, p_kind, p_occurred_at, p_details, clean_notes)
  on conflict (contact_id, entry_id) do nothing
  returning * into stored;

  if not found then
    select * into strict stored from private.wave2_symptom_entries
    where contact_id = client_contact and entry_id = p_entry_id;
    if stored.kind is distinct from p_kind
      or stored.occurred_at is distinct from p_occurred_at
      or stored.details is distinct from p_details
      or stored.notes is distinct from clean_notes
    then
      raise exception 'The entry does not match its previous submission' using errcode = '23505';
    end if;
  end if;
  return stored.entry_id;
end;
$$;

create function public.get_my_wave2_symptom_history(
  p_kind text default null, p_before_at timestamptz default null, p_before_id uuid default null
)
returns table (entry_id uuid, kind text, occurred_at timestamptz, details jsonb, notes text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  client_contact uuid := private.wave2_my_client_contact();
begin
  if (p_before_at is null) <> (p_before_id is null)
    or p_kind is not null and p_kind not in (
      'bowel_movement','urination','inflammation_sign','symptom','hydration','supplement'
    )
  then
    raise exception 'Invalid history selection' using errcode = '22023';
  end if;

  return query
    select entry.entry_id, entry.kind, entry.occurred_at, entry.details, entry.notes
    from private.wave2_symptom_entries entry
    where entry.contact_id = client_contact
      and (p_kind is null or entry.kind = p_kind)
      and (p_before_at is null or (entry.occurred_at, entry.entry_id) < (p_before_at, p_before_id))
    order by entry.occurred_at desc, entry.entry_id desc
    limit 31;
end;
$$;

revoke all on function public.save_my_wave2_symptom_entry(uuid,text,timestamptz,jsonb,text),
  public.get_my_wave2_symptom_history(text,timestamptz,uuid) from public, anon;
grant execute on function public.save_my_wave2_symptom_entry(uuid,text,timestamptz,jsonb,text),
  public.get_my_wave2_symptom_history(text,timestamptz,uuid) to authenticated;

commit;
