-- Disable the Round 12 workspace APIs before rolling back scheduling rules.
-- Project task rows and appointment status notes remain available to the database owner.
begin;
drop function if exists public.rva_scheduling_calendar(timestamptz,timestamptz);
drop function if exists private.scheduling_calendar(timestamptz,timestamptz);
drop function if exists public.rva_scheduling_update_status(uuid,text,text,text);
drop function if exists private.scheduling_update_status(uuid,text,text,text);
drop function if exists private.scheduling_calendar_manage(uuid);
drop function if exists public.rva_project_task_access();
drop function if exists public.rva_project_task_create(text,uuid,date);
drop function if exists public.rva_project_task_move(uuid,text,text);
drop function if exists private.project_task_create(text,uuid,date);
drop function if exists private.project_task_move(uuid,text,text);
drop function if exists private.project_task_people();
drop function if exists private.project_task_advocates(uuid,boolean);
drop policy if exists project_tasks_read on public.project_tasks;
revoke all on table public.project_tasks from public, anon, authenticated;
drop function if exists private.project_task_manager();
drop function if exists private.project_task_actor();
drop index if exists public.scheduling_bookings_calendar_idx;
commit;
