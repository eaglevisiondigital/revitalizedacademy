'use strict';
const {readFileSync} = require('node:fs');
const {prepareGroups} = require('../class-groups-db.cjs');
const {id,db} = require('../founder-recurrence-db.cjs');

module.exports = async function prepareCoachGroups() {
  await prepareGroups();
  await db.exec(`
    reset role;
    alter table public.staff_access add column role text, add column status text, add column onboarding_status text;
    insert into auth.users values ('${id(31)}'), ('${id(32)}');
    insert into public.staff_access(user_id,role,status,onboarding_status)
      values ('${id(31)}','coach','active','complete'), ('${id(32)}','coach','active','waived');
    create function private.active_staff_session() returns boolean language sql as $$
      select exists(select from public.staff_access where user_id=auth.uid() and status='active') $$;
    create function private.staff_has_permission(uuid,text) returns boolean language sql as $$
      select $2='coaching.manage' and $1 in ('${id(31)}','${id(32)}') $$;
    create function private.habit_staff_access(uuid,boolean,boolean) returns boolean language sql as $$
      select $1='${id(102)}' and $2 and not $3 $$;
  `);
  await db.exec(readFileSync('supabase/environment-migrations/hhl-preview/20261223102005_hhl_coach_owned_groups.sql','utf8'));
  await db.exec('set role authenticated');
};
