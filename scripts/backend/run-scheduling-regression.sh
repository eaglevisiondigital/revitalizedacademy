#!/usr/bin/env bash
set -euo pipefail

root=$(git rev-parse --show-toplevel)
fixture_commit=afed8496a80338aa81476397c75654c30f923e5a
fixture=$(mktemp -d)
trap 'rm -rf -- "$fixture"' EXIT

# Main and the Round 12 preview have different historical migration chains.
# The pinned fixture supplies the prior schema. Scheduling SQL and tests are taken from this checkout.
git -C "$root" archive "$fixture_commit" | tar -x -C "$fixture"
mkdir -p "$fixture/tests/backend/helpers"
for file in \
  supabase/migrations/20261130051859_round12_scheduling_rules.sql \
  supabase/migrations/20261130051918_round12_calendar_and_project_tasks.sql \
  supabase/migrations/20261130202000_d10_booking_policy.sql \
  supabase/migrations/20261130211614_d10_team_scheduling_hosts.sql \
  supabase/migrations/20261130224709_d10_advocate_team_hosts.sql \
  supabase/migrations/20261201001949_d10_request_outcome_links.sql \
  supabase/migrations/20261201073914_d10a_booking_request_timeout.sql \
  supabase/migrations/20261201074308_scheduling_window_booking_controls.sql \
  supabase/migrations/20261201075104_scheduling_meet_and_greet_default.sql \
  supabase/migrations/20261208212631_client_scheduling_self_service.sql \
  supabase/migrations/20261210023943_cl20_client_three_way_calls.sql \
  supabase/migrations/20261210182352_cl20_client_advocate_availability.sql \
  supabase/rollbacks/20261130051859_round12_scheduling_rules.sql \
  supabase/rollbacks/20261130051918_round12_calendar_and_project_tasks.sql \
  supabase/rollbacks/20261130202000_d10_booking_policy.sql \
  supabase/rollbacks/20261130211614_d10_team_scheduling_hosts.sql \
  supabase/rollbacks/20261130224709_d10_advocate_team_hosts.sql \
  supabase/rollbacks/20261201001949_d10_request_outcome_links.sql \
  supabase/rollbacks/20261201073914_d10a_booking_request_timeout.sql \
  supabase/rollbacks/20261201074308_scheduling_window_booking_controls.sql \
  supabase/rollbacks/20261201075104_scheduling_meet_and_greet_default.sql \
  portal/portal-scheduling-setup.js \
  tests/backend/d10-scheduling-policy.test.cjs \
  tests/backend/helpers/d10-notification-routing.cjs \
  tests/backend/r12-permissions.test.cjs \
  tests/backend/round12-calendar-and-project-tasks.test.cjs \
  tests/backend/round12-founder-ui.test.cjs \
  tests/backend/round12-scheduling-rules.test.cjs; do
  cp "$root/$file" "$fixture/$file"
done

ln -s "$root/node_modules" "$fixture/node_modules"
cd "$fixture"
node scripts/backend/run-tests.cjs
