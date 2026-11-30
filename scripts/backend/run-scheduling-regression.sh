#!/usr/bin/env bash
set -euo pipefail

root=$(git rev-parse --show-toplevel)
fixture_commit=afed8496a80338aa81476397c75654c30f923e5a
fixture=$(mktemp -d)
trap 'rm -rf -- "$fixture"' EXIT

# Main and the Round 12 preview have different historical migration chains.
# The pinned fixture supplies the prior schema. Scheduling SQL and tests are taken from this checkout.
git -C "$root" archive "$fixture_commit" | tar -x -C "$fixture"
for file in \
  supabase/migrations/20261130051859_round12_scheduling_rules.sql \
  supabase/migrations/20261130051918_round12_calendar_and_project_tasks.sql \
  supabase/rollbacks/20261130051859_round12_scheduling_rules.sql \
  supabase/rollbacks/20261130051918_round12_calendar_and_project_tasks.sql \
  portal/portal-scheduling-setup.js \
  tests/backend/r12-permissions.test.cjs \
  tests/backend/round12-calendar-and-project-tasks.test.cjs \
  tests/backend/round12-founder-ui.test.cjs \
  tests/backend/round12-scheduling-rules.test.cjs; do
  cp "$root/$file" "$fixture/$file"
done

ln -s "$root/node_modules" "$fixture/node_modules"
cd "$fixture"
node scripts/backend/run-tests.cjs
