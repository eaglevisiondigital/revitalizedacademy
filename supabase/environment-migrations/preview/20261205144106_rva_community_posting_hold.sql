-- CL-22 posting hold for preview project ferlxtisjxdvkjkgkqiy only.
-- Requires the C-2 foundation. On a preview without C-5, install this hold
-- before C-5 so replacing the foundation's filter never opens posting.

begin;

create function private.rva_community_hold_new_messages()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Community posting is paused.' using errcode = '55000';
end;
$$;

revoke all on function private.rva_community_hold_new_messages() from public, anon, authenticated, service_role;

create trigger rva_community_posting_hold
before insert on public.rva_community_messages
for each row execute function private.rva_community_hold_new_messages();

commit;
