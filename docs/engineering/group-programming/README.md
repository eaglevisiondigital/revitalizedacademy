# RVA groups, classes and member meetings

December 20, 2026 · Justyn Oliver · [Draft PR #412](https://github.com/eaglevisiondigital/revitalizedacademy/pull/412)

## Inventory before the build

I checked the repository at `5949615`, the earlier branches below and Supabase staging before changing code. The existing Health & Hope Live scheduler already had groups, rosters and reusable class rules. Staff needed a group type, a way to distinguish member meetings from classes and a schedule they could read from the group.

### Where the existing system runs

| Project | What I found on December 20 |
| --- | --- |
| ReVitalized Academy Staging, `bvooallokgfktssadsrv` | Seven household spaces and three program spaces. No class group flag or group type. No Health & Hope Live tables, class or meeting scheduler functions, or corresponding migration history. None of the 20 Edge Functions was a group scheduler. [Read-only catalog query and counts](database.json) |
| Isolated TEST preview, `ferlxtisjxdvkjkgkqiy`, branch `rva-affiliate-friday-20261124` | Health & Hope Live, types, recurrence, groups, registration and private team meetings were present. One class group existed before this work. I checked the existing functions against the repository before applying the change here. |

Staging has `community_spaces`, `community_memberships`, `community_posts`, `community_comments`, `community_reactions`, `community_moderation_events`, `admin_community_feed`, `admin_community_metrics`, `admin_community_spaces`, `my_community_feed` and `my_community_spaces`. The helpers include `ensure_program_community_space`, `current_user_is_community_member`, `sync_access_to_community`, `sync_member_community_access` and `sync_member_community_access_record`. These handle community access and discussion.

Other staging records cover appointments, coaching and webinars. I found `journey_appointments`, `coaching_sessions`, `admin_team_calendar`, `admin_schedule_conflicts`, `admin_schedule_availability_issues`, `update_team_calendar_item`, `my_calendar_feed_60d`, `my_family_calendar_summary`, `my_coaching_sessions`, `my_member_upcoming_appointment`, `webinar_events`, `webinar_registrations` and `my_app_access.group_coaching_enabled`. The private `roadmap_b4_cohort_events` records Roadmap access. None connects a class definition to a group roster.

Staging has `full_member_access`, `active_staff_session` and `staff_can_access_contact`. It lacks `hhl_staff_allowed`, `hhl_staff_command`, `hhl_event_operations`, `my_member_events` and `affiliate_referral_authority`. The preview SQL also expects the earlier `private.hhl_sessions`, `hhl_registrations` and `hhl_jobs`. The repository's `20261215015537_restore_hhl_registrants_and_roadmap_results.sql` restores only part of that work. Test fixtures supply stand-ins locally. I left staging unchanged.

I also checked the [TEST group and class object names](database.json) against staging. TEST has `rva_community_groups` and `rva_community_group_memberships` for conversations and invitations. Its `private.wave2_group_class_attendance` stores a contact, class name and attendance date. The related calls are `save_my_wave2_class_attendance` and `remove_my_wave2_class_attendance`. The `roadmap_b4_set_cohort` function covers Roadmap. These records have no role in scheduling group sessions.

### Existing code and earlier work

The [Health & Hope Live SQL directory](../../../supabase/environment-migrations/hhl-preview/) contains these earlier files.

| File | Existing work |
| --- | --- |
| `20261204014249_hhl_staff_registrants.sql` | Staff review and contact permissions. |
| `20261214173518_hhl_guest_sessions.sql` | Guest sessions, speakers, `private.hhl_group_classes` and the public and private `hhl_event_operations` functions, including overview and save. |
| `20261215170240_hhl_member_class_registration.sql` | `hhl_class_registrations`, `register_my_group_class`, `my_registered_events` and the member feed `my_member_events`. |
| `20261215170727_hhl_class_recurrence.sql` | `hhl_occurs`, Eastern time, a 56-day schedule, one-time, weekly, monthly, ordinal weekday and selected weekday sessions. `my_class_zoom` checks registration and current eligibility. |
| `20261215171551_hhl_class_access.sql` | `private.hhl_class_types`, shared visibility and registration rules, revision checks and `hhl_kids_eligible`. |
| `20261217152413_hhl_class_groups.sql` | `community_spaces.is_class_group`, `community_memberships`, active `client_access`, `hhl_group_operation`, `hhl_ordinary_space`, restricted roster policies and optional `hhl_group_classes.group_id`. Supports create, search, add, remove and choosing a group for a series. |
| `20261218123135_hhl_team_meetings.sql` | `private.hhl_team_meetings` and `public.hhl_team_schedule`. Private staff and Advocate audiences have their own schedule. |
| `20261218125854_hhl_registrant_follow_up.sql` | Guest follow-up work. |

| Area | Files and findings |
| --- | --- |
| Scheduling and review | `portal/health-hope-live.html`, `.js` and `.css` hold Manage groups, the class editor, scheduling and team meetings at `#classes`, `#scheduling` and `#team-meetings`. `portal/portal-dashboard-switcher.js`, `portal/index.html#calendar`, `portal/portal-team-calendar.js`, `portal/affiliate-office/live-office.mjs` and `hhl-adapter.mjs` connect the workspaces. |
| Member and public pages | `member/events/index.html`, `events.js`, `events.css` and `member/navigation/member-dock.js` serve the member schedule. The public `health-hope-live.html`, `js/health-hope-live.js`, `css/health-hope-live.css` and Netlify helpers in `netlify/functions/_shared/` (`health-hope-live.mjs`, `health-hope-live-meeting.mjs`, `hhl-email-join.mjs`, `hhl-mail.mjs`) handle live events and joining. |
| Other groups and cohorts | `member/community/page.mjs`, `feed-groups.mjs`, `actions.mjs`, `portal/portal-community.js` and `20261215171317_community_wins_feed.sql` cover discussion. `staff_zoom_links`, `20261214173509_team_calendar_booking.sql`, `portal/portal-action-center.js` and `portal/portal-coaching.js` cover coach and group links. `plans.html`, `portal/portal-programs.js`, `portal/index.html`, the `health-profile-intake` and `journey-link` Edge Functions and `20261212192159_staff_manage_programs.sql` use programs or cohorts, including Vitality Accelerator. Program and habit targeting supplies no class roster editor. |
| Preview and tests | `scripts/staging/class-groups/20261217152537_hhl_test_class_group_guard.sql` keeps restricted classes out of the old TEST reader. Earlier preview handlers are `scripts/hhl-round-b-preview-handler.mjs` and `netlify/justyn-preview-functions/hhl-preview.mjs`. Under `tests/`, the database and browser pairs are `class-groups`, `team-meetings` and `founder-class-access`. Also found `founder-class-browser.cjs`, `founder-class-eligibility.sql`, `founder-event-cards-browser.cjs`, `founder-recurrence-db.cjs`, `health-hope-review-db.cjs`, `health-hope-review.test.mjs` and `hhl-follow-up-db.cjs`. |
| Prior reviews | [B6](../founder-b6/README.md), [F1](../founder-f1/README.md), [F2](../founder-f2/README.md), [coach and group links](../justyn-review/proof/19.md), [classes](../justyn-review/proof/28.md), [December 17 review](../justyn-round-1217/README.md) and [PR #402](../acceptance-402/README.md). |

Earlier branches also held partial work.

- `9ecb62e` on `codex/rva-habits-plans-groups-ui-20261217` (#395) had the same class group migration and TEST guard, plus `docs/engineering/class-groups/README.md` and `scripts/staging/habits-groups`. The group work is already in the base through the December 17 round (#397).
- `2fd15cb` on `codex/rva-class-access-20261216` had a separate optional `20261216105621_hhl_class_entitlements.sql` and class entitlement tests. I left that branch out of #412.
- `d917f8d` on `codex/rva-community-c5-groups` contained `js/rva-community-groups.js`, `css/rva-community-groups.css`, `js/rva-community-safety.js` and `20261130131531_rva_community_safety.sql` for discussion and moderation.
- `6fa11e2` on `codex/rva-reschedule-meeting-20261216` contained `20261216105501_reschedule_coaching_prep.sql` for individual coaching. `chatgpt/b4-founder-empty-cohort-visibility-20261016` covered Roadmap reporting.

## Minimum version

I treated a group meeting as a meeting for members. Private staff and Advocate meetings stay in Team meetings. An active Owner or admin needs the existing Health & Hope Live management rights and access to each contact. Advocate Office access alone grants no roster rights. Each assignment links one account. Membership, class rules and publication all still apply.

The [new migration](../../../supabase/environment-migrations/hhl-preview/20261220142953_hhl_group_programming.sql) adds two fields. `community_spaces.group_type` holds the staff label. The new form requires it, while earlier groups may have no label. `hhl_class_types.kind` distinguishes a class from a member meeting. Earlier types default to class. Staff create a definition with its first session and can reuse it or change the shared access rules. The kind stays fixed. There is no separate type editor.

The existing staff save handles the group and definition together. Members get a meeting label only after passing the schedule checks. The TEST database recorded `20261220143317 hhl_group_programming` once. Row security remained enabled on spaces, memberships, classes and types. The security review found the same five categories of existing warnings before and after the change. Anonymous users have no access to the staff or member schedule calls.

## Evidence by step

[Staff preview](https://deploy-preview-412--revitalizedacademy.netlify.app/portal/health-hope-live#classes) · [Member preview](https://deploy-preview-412--revitalizedacademy.netlify.app/member/events/) · [Signed-in steps](walk.json) · [Database checks](database.json)

Chromium loaded the draft build from a local server. Three separate synthetic accounts signed in to hosted TEST with one-time links. The browser used real Supabase calls. No email was sent. The first four captures show the creation steps, with the lookup field masked in the second. The last three show the saved data after signing in again. The registration check used the normal member rules. TEST still holds the example for DT.

| Step | Verdict | Page or check |
| --- | --- | --- |
| Inventory and minimum model | Done | Catalog, repository and branch findings above. |
| Open the draft and build the preview | Done | [#412](https://github.com/eaglevisiondigital/revitalizedacademy/pull/412). Netlify marked build `6b27e8bf755cbe00bc85bf81` for `a206bce` ready on December 20. It uses TEST and has no preview functions. |
| Sign in as Owner and create a group | Done on TEST | Health & Hope Live → Groups, classes & meetings → Manage groups. [Saturday walking circle TEST, type Walking club](01-group.png). |
| Assign one synthetic account | Done on TEST | [R12 Fixture Client A added](02-assigned.png). The saved roster contained one account after reload. |
| Create a reusable member meeting type | Done on TEST | [Walk planning TEST](03-definition.png) with group visibility and registration. Choose our next trail TEST was published for December 23 at 4 PM Eastern. |
| Use the same type again | Done on TEST | [Review next month’s walks TEST](04-reuse.png) saved as a draft for December 30 at 4 PM Eastern. |
| Save a class and reopen the group | Done on TEST | [Staff schedule](05-schedule.png) shows both meetings and Winter walking practice TEST, a general class published for December 26 at 10 AM Eastern. All three run 30 minutes. |
| Check the assigned member | Done on TEST | [Events](06-member.png) showed both published sessions and the meeting registration button. The private draft, roster, group and type identifiers and join URL were absent from the member results. |
| Check an unassigned member | Done on TEST | [Events](07-unassigned.png) showed zero sessions from this group. Both members were refused staff overview and roster access. The unassigned member's direct registration failed and the link lookup returned nothing. No meeting links were configured in TEST. |
| Install on `bvooallokgfktssadsrv` | Not done | The earlier scheduler and permission functions are missing. The migration stops if its prerequisites are absent. |
| Sign in on the named staging project | Unproven | The request for only `bvooallokgfktssadsrv.supabase.co` did not complete. Network settings stayed unchanged. The Supabase connector allowed the read-only inventory. |
| Check the hosted Netlify pages while signed in | Unproven | The preview hostname was outside the permitted network list. A successful build establishes build status alone. |
| Merge, publish, change provider settings, process payments or work on V4 | Not done | Excluded from this round. DT's firsthand review is still pending. |

## Checks on the branch

- `npm test` passed 242 of 242. `npm run check:js` passed 214 files. The focused preview, release and Health & Hope Live run passed 25 of 25 on the final code.
- `npm run test:backend` passed 498 of 498 in 34 local PostgreSQL runs in UTC. A first run in America/Chicago failed one existing date assertion at `tests/backend/payments-v1.test.cjs:518`. The local tests made no live gateway requests.
- PGlite checks passed for class groups, private team meetings and founder class access. The group tests cover bad input, stale edits, type reuse, rollback, legacy clients, restricted viewers and removal. Local Chromium checks passed at 390 and 1440 pixels, including registration, link access with a dummy URL, removal and private team access. Hosted removal and link access with a configured link remain unproven.

## Remaining work in order

1. **Staging setup.** Reconcile the earlier Health & Hope Live schema, permissions and migration history on the named project. Check that the same group and member rules hold before applying the new migration.
2. **Recurring schedules.** Check the existing weekly, monthly, ordinal and selected weekday options on live TEST for both kinds. Cover final dates, daylight saving changes, individual exceptions and edits to a series.
3. **All meeting types.** Have Justyn identify every type and audience. Set the approved defaults, decide which names staff can edit and verify each type against its intended audience. Keep staff meetings private.
4. **Member view.** Complete the group view beyond Events. Check upcoming and registered sessions, empty groups, changes and removal with eligible and ineligible accounts.
5. **Hosted review.** Repeat the signed-in walk on the hosted pages with synthetic Owner, Advocate, assigned, unassigned and removed accounts. Record DT's firsthand grade before any release decision.
