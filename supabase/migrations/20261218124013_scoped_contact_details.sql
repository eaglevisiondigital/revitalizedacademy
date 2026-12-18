-- Keep contacts table grants unchanged. The editor can only patch CRM details.
create function private.edit_contact_details(p_contact uuid, p_version timestamptz, p_changes jsonb)
returns uuid language plpgsql security definer set search_path = pg_catalog as $$
declare
  actor uuid := auth.uid();
  existing public.contacts%rowtype;
  revised public.contacts%rowtype;
  fields text[];
begin
  if actor is null or private.active_staff_session() is not true
    or private.staff_has_permission(actor,'crm.view') is not true
    or private.staff_has_permission(actor,'crm.manage') is not true
    or private.staff_can_access_contact(actor,p_contact) is not true then
    raise insufficient_privilege;
  end if;
  if jsonb_typeof(p_changes) is distinct from 'object' or p_changes='{}'::jsonb or exists (
    select from jsonb_each(p_changes) where key not in ('first_name','last_name','email','phone','city','state','country')
      or jsonb_typeof(value) not in ('string','null')
      or length(value #>> '{}') > case key when 'email' then 254 when 'phone' then 40 else 100 end
  ) then raise invalid_parameter_value; end if;

  select * into existing from public.contacts where id=p_contact and record_kind='crm' for update;
  if not found or p_version is distinct from existing.updated_at then return null; end if;
  if private.staff_can_access_contact(actor,p_contact) is not true then raise insufficient_privilege; end if;
  select array_agg(key order by key),jsonb_object_agg(key,nullif(btrim(value),''))
    into fields,p_changes from jsonb_each_text(p_changes);
  revised := jsonb_populate_record(existing,p_changes);
  if coalesce(revised.first_name,revised.last_name,revised.email,revised.phone) is null
    or (p_changes ? 'email' and revised.email !~ '^[^@[:space:]]+@[^@[:space:]]+$')
    or (p_changes ? 'phone' and (revised.phone !~ '^[+()0-9. -]+$' or revised.phone !~ '[0-9]'))
  then raise invalid_parameter_value; end if;
  if regexp_replace(coalesce(existing.phone,''),'[^0-9]','','g') <>
     regexp_replace(coalesce(revised.phone,''),'[^0-9]','','g') and exists (
       select from public.contact_sms_preferences where contact_id=p_contact and status='opted_in' for update
     ) then raise exception 'sms_permission_review' using errcode='P0001'; end if;

  update public.contacts set first_name=revised.first_name,last_name=revised.last_name,email=revised.email,
    phone=revised.phone,city=revised.city,state=revised.state,country=revised.country,updated_at=clock_timestamp()
    where id=p_contact;
  insert into public.contact_activity(contact_id,actor_user_id,activity_type,title,metadata)
    values(p_contact,actor,'contact_updated','Contact details updated',jsonb_build_object('fields',fields));
  return p_contact;
end;
$$;

create function public.edit_contact_details(p_contact uuid, p_version timestamptz, p_changes jsonb)
returns uuid language sql security invoker set search_path = pg_catalog as $$
  select private.edit_contact_details(p_contact,p_version,p_changes)
$$;
revoke all on function private.edit_contact_details(uuid,timestamptz,jsonb),
  public.edit_contact_details(uuid,timestamptz,jsonb) from public,anon,authenticated,service_role;
grant execute on function private.edit_contact_details(uuid,timestamptz,jsonb),
  public.edit_contact_details(uuid,timestamptz,jsonb) to authenticated;
