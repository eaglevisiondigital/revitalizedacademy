# S7-1 · Scheduling Next Round 6 establishment · MODE B

## Prior verdict and GitHub handoff records

S6-6 issued **MODE B: NOT PRODUCTION READY**. The attached Round 7 bundle reports a 16:13 CST finish on November 30, 2026 after 14m 30s. The six Round 6 branch heads below were read from GitHub using `git ls-remote origin 'refs/heads/codex/rva-sn6-*'` and the committed records were read at those exact SHAs. The first five closing entries below are quoted from S6-6. [Round 6 release package][s6-6]

**Named record gap.** The direct Codex task route for `6b0df18d-922c-83e9-b8fb-c7a8a57d700d` returned `403`. `codex cloud status task_6b0df18d922c83e9b8fbc7a8a57d700d` independently returned `403 Forbidden; content-type=text/plain; body=Domain forbidden`. The available connectors expose no Codex task-transcript read, and the scoped shared, scratch and library locations contained no copy. The task submitter and courier sweep owner hold the exact final reply, the task-level finish and duration receipt, and the composer/agent observations. The attached Round 7 bundle is the source for the 16:24 CST Publish exchange. Direct evidence of that exchange remains with the submitter and courier sweep owner. [Prior task route][prior-task]

The listed heads matched the live GitHub refs read before consolidation.

| Handoff | Branch and verified head | Closing evidence |
| --- | --- | --- |
| S6-1 | `codex/rva-sn6-1` · `7ee846c60d165043ad101407c6d24f3bf8b7cda1` | Established all six Round 5 branch records and the opening candidate. The S5-1 prefix is `2494f9a1`. The Round 5 Codex task route displayed `Domain forbidden`. The task submitter and courier sweep owner hold the exact reply and task-level timing. [Establishment record][s6-1] |
| S6-2 | `codex/rva-sn6-2` · `384feb63a3eaa30d52c8ee77cd86ba16f6ee085e` | “MODE B, hosted work CANNOT run now.” Each of the three opening transports returned `HTTP/1.1 403 Forbidden` and `curl: (56) CONNECT tunnel failed, response 403`. The workflow ran 0 of 18 hosted steps. [Probe and owner action][s6-2] · [One-pass verification package][one-pass] |
| S6-3 | `codex/rva-sn6-3` · `db32760575189a08b1c9758a03c299ff4fdfa8b3` | Preview discovery returned `{"projects_returned":12,"exact_preview_ref_present":false}`. Provider receipts remain with the holder of working preview Supabase access. Full SQL and paired rollbacks are pinned. [Receipt and exact clearing action][s6-3] · [SQL package][sql] |
| S6-4 | `codex/rva-sn6-4` · `4fa8e15c64a154f587e1ca589471ed645bc62fbb` | Both exact-head GitHub workflows report `conclusion: success`. Netlify returned `state: error` and `published_at: null` for the revised candidate. The updated draft proof text matched its full-body read-back. [CI, deploy and PR evidence][s6-4] |
| S6-5 | `codex/rva-sn6-5` · `f0a950ef0af8472b977a80b90645d9de960885ab` | The standalone session change preserves the server-authorized host controls. Local focused tests returned `ℹ pass 120` and `ℹ fail 0`. The D10 table carries separate managed, native-device, and provisioning gaps. [Local proof and policy table][s6-5] |
| S6-6 | `codex/rva-sn6-6` · `3b38b7bf94506f5f58b637699f500edcc4a988e3` | Consolidated the verified handoff heads, recorded the verdict and owner actions, and assembled the release package. [Release package][s6-6] |

## S6-2 · First-action probe and hosted closing

> MODE B, hosted work CANNOT run now.

> The enforced Cloud environment allowlist blocks the HTTPS CONNECT tunnel to both Netlify proof hosts and the preview Supabase host. David owns publishing the two Netlify host entries in the environment settings. Hosted booking acceptance stands at 0 of 18. No hosted step ran or is claimed. S6-3 owns the preview migration receipt and S6-4 owns publication of the candidate's exact Netlify Deploy Preview.

The evidence below is the Round 6 branch's complete probe excerpt. It shows the corrected second hostname with the `e`. The retired spelling appears only in the Publish instructions. [Round 6 proof][s6-2] · [Round 6 one-pass artifact][one-pass]

At 15:59:25 CST on November 30, 2026, the engineer environment made one credential-free HTTPS `HEAD` request to `/` on each host, with TLS verification and no redirects. Curl exited 56 for each request. The proxy supplied each `403` during CONNECT.

`6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app`

```text
HTTP/1.1 403 Forbidden
content-length: 16
content-type: text/plain
date: Mon, 30 Nov 2026 21:59:25 GMT
server: envoy
connection: close

curl: (56) CONNECT tunnel failed, response 403
```

`6b0dbeff3a693f25d01bec26--revitalizedacademy.netlify.app`

```text
HTTP/1.1 403 Forbidden
content-length: 16
content-type: text/plain
date: Mon, 30 Nov 2026 21:59:25 GMT
server: envoy
connection: close

curl: (56) CONNECT tunnel failed, response 403
```

`ferlxtisjxdvkjkgkqiy.supabase.co`

```text
HTTP/1.1 403 Forbidden
content-length: 16
content-type: text/plain
date: Mon, 30 Nov 2026 21:59:25 GMT
server: envoy
connection: close

curl: (56) CONNECT tunnel failed, response 403
```

The managed environment status reported `"observations_current":true` and these fields under `network_policy`.

```json
{
  "mode": "restricted",
  "state": "enforced",
  "allowed_hosts": [],
  "presets": ["package_managers"]
}
```

The effective list contained package-manager hosts and omitted all three probed hosts. The source configuration version matched the latest published configuration version. Preview Supabase reachability remains a separate prerequisite to sign-in and booking.

S6-2 issued these steps and the follow-up sentence verbatim. [Prior Publish action][s6-2]

1. Open the ChatGPT Codex environment settings for the revitalizedacademy environment.
2. Open Public internet access.
3. In the field "Additional allowed domains" (the restricted HTTP custom host list), confirm these two entries are present, character for character: 6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app and 6b0dbeff3a693f25d01bec26--revitalizedacademy.netlify.app (note the double hyphen in each, between the hash and revitalizedacademy; and note the second host begins 6b0dbeff, with an e after the b: an entry spelled 6b0dbff3a693f25d01bec26--revitalizedacademy.netlify.app, if present, is the retired misspelling, returns 404, and does not satisfy this step).
4. Click Publish, not Save draft; a saved draft does not take effect.
5. Confirm the settings page shows the published state with both entries listed.

A fresh probe from the engineer environment returning a status line instead of CONNECT 403, quoted, as the next round's first action.

## S6-3 · Preview migration receipt and source gap

**Diagnosed-and-owned.** The holder of working Supabase access to `ferlxtisjxdvkjkgkqiy` owns the pending provider receipt. The connector account cannot resolve or manage the exact preview ref, and the managed environment exposes no verified preview database writer. The R12-2 and R12-5 migration owners hold the separate concurrent index source gap. No provider apply, fresh ledger or index read-back, or preview fixture check ran. S6-2's step 10 has no index-backed proof from this handoff.

S6-3 pinned the forward files and paired rollbacks in this order. The full original SQL, rollback and read-back inputs remain byte-pinned at the linked sources. [Round 6 full SQL and rollback package][sql]

| Order | Scope | Forward filename | Source |
| --- | --- | --- | --- |
| 1 | Pinned preview pair | `20261130051859_round12_scheduling_rules.sql` | R12-2 at `c1c145e86c85a0009953d14ab35e5499dd7f8426` |
| 2 | Pinned preview pair | `20261130051918_round12_calendar_and_project_tasks.sql` | R12-5 at `587eb30c69e5c8189d77ccf33a1cca61ba704f8e` |
| 3 | Separate D10 dependency | `20261130202000_d10_booking_policy.sql` | Exact S6-3 package |
| 4 | Separate D10 team-host dependency | `20261130211614_d10_team_scheduling_hosts.sql` | Exact S5-5 Git blob included by S6-6 |

S6-3 quotes the pinned rules protection as `constraint scheduling_host_no_overlap exclude using gist (host_user_id with =, occupied with &&, logical_booking with <>)` with `raise exception 'SLOT_TAKEN' using errcode = '23P01';`. It quotes the pinned calendar/task file opening as `alter table public.scheduling_bookings add column if not exists status_note text;`. Its 38-head DDL search returned `DDL source search exit=1 stdout_bytes=0 stderr_bytes=0` for concurrent unique-index and appointments SQL. The separately requested `CREATE UNIQUE INDEX CONCURRENTLY` on `public.appointments (start_at, client_id) WHERE deleted_at IS NULL` remains a named record gap with the R12-2 and R12-5 migration owners. The exact approved old index name, version, full executable replacement, and rollback remain missing. [S6-3 pinned file comparison and named gap][s6-3]

S6-3 quotes the historical addressed connector reads and its scoped discovery result. [R12 apply and SF-2 provider records as cited by S6-3][s6-3]

~~~json
{"error":{"name":"NotFoundException","message":"Project not found"}}
{"error":{"name":"ProtocolError","message":"MCP error -32600: You do not have permission to perform this action"}}
{"projects_returned":12,"exact_preview_ref_present":false}
~~~

The release package establishes that the bundle's shorthand count is **four forwards and four paired rollback files**, eight total. S6-3 compared six SQL blocks from three pairs. S6-6 compared those six blocks and the two team-host blobs against `c4cf9e2`. The match verifies the pinned artifacts. The index remains absent from that set, and no preview apply receipt or read-back stands behind the comparison. S6-6 states its evidence exactly as follows. [S6-6 verified production migration set][s6-6]

The full six S6-3 SQL fences were compared character for character, including trailing newlines, against the candidate. The two S5-5 team-host Git blobs were compared against the candidate with the same byte check. The comparison baseline is the packaged SQL. The preview provider application and ledger remain unverified. [Packaged source][sql] · [Preview disposition][s6-3]

```text
MATCH supabase/migrations/20261130051859_round12_scheduling_rules.sql bytes=59281 SHA-256=6b9e36ed313e0cbf0c346ae19fbc7cdf4cf9195b4d2d3900c81c74599400a3d2
MATCH supabase/rollbacks/20261130051859_round12_scheduling_rules.sql bytes=8983 SHA-256=e239d244399ce203b3cacc62c3aa74f901dfaad9002a7d98d90f8882a7294fdc
MATCH supabase/migrations/20261130051918_round12_calendar_and_project_tasks.sql bytes=12898 SHA-256=557a2fb85e73ae982c8dbee7b48a881e651948f92c316fb3d568d856eaa6c5d7
MATCH supabase/rollbacks/20261130051918_round12_calendar_and_project_tasks.sql bytes=1342 SHA-256=b0ac93898db019a98ac31ef53d129f9b629a019d7006fd8e66600cd8532e5997
MATCH supabase/migrations/20261130202000_d10_booking_policy.sql bytes=43802 SHA-256=57e76c67ce173f852c33f1c8892ddeb8f46d46eede96e19690bd630330ce0e1e
MATCH supabase/rollbacks/20261130202000_d10_booking_policy.sql bytes=23665 SHA-256=a1ad92f805e7dded0389e5ae22c647f5e2665fb9f51f058ced51db4e64cac6c1
MATCH supabase/migrations/20261130211614_d10_team_scheduling_hosts.sql bytes=3523 SHA-256=9dfc3653b1c81fe9783a7e8b71827c60f8eb0f193400efd92c7d163e5c591787
MATCH supabase/rollbacks/20261130211614_d10_team_scheduling_hosts.sql bytes=2827 SHA-256=64b20fb426b107d5933b74f559809bc1e848366ca2102ae20060a3c4ab34a33b
8/8 exact matches, including trailing newlines
```

S6-3 carried the S5-3 clearing action verbatim. Its full ordered action and receipt instructions follow. [S6-3 standing action][s6-3]

The relative SQL and rollback link inside the quote resolves in the original S5-3 directory. [Original clearing action](https://github.com/eaglevisiondigital/revitalizedacademy/blob/bde0626dd89680db6a2ca6f31e8c7e8332a29b58/docs/engineering/scheduling-next5/s5-3-migration-receipt.md#single-clearing-action-for-the-owner-of-preview-supabase-access) · [Original S5-3 SQL and rollback package](https://github.com/eaglevisiondigital/revitalizedacademy/blob/bde0626dd89680db6a2ca6f31e8c7e8332a29b58/docs/engineering/scheduling-next5/s5-3-production-migration-set.md)

~~~~text
Open the Supabase dashboard SQL Editor for project `ferlxtisjxdvkjkgkqiy` and verify the selected project ref. Run the preflight below and reconcile missing ledger rows with installed objects before applying SQL. For versions confirmed unapplied, run the full byte-verified SQL of `20261130051859_round12_scheduling_rules.sql` first and `20261130051918_round12_calendar_and_project_tasks.sql` second in separate executions. Capture the exact provider response for each file and confirm the execution committed. The SQL Editor execution does not itself register the files in Supabase migration history. From a checkout with the exact files, use the same preview project's database URL from **Connect** to synchronize the ledger only for versions successfully committed through SQL Editor. Capture each repair response and read the rows back from the provider. The ledger alone cannot establish that the SQL ran. The separate D10 dependency follows the pinned pair, with its own receipt and job read-back. [Preview project SQL Editor](https://supabase.com/dashboard/project/ferlxtisjxdvkjkgkqiy/sql/new) · [Full SQL and paired rollbacks](s5-3-production-migration-set.md) · [Supabase migration history repair](https://supabase.com/docs/reference/cli/supabase-migration-repair)

~~~bash
supabase migration repair 20261130051859 --status applied --db-url "$RVA_PREVIEW_DB_URL"
supabase migration repair 20261130051918 --status applied --db-url "$RVA_PREVIEW_DB_URL"
~~~

Once the migration owners provide the approved concurrent appointments index file, follow its approved sequencing on that same preview project's direct or session-mode connection. Run `CREATE UNIQUE INDEX CONCURRENTLY` as a standalone autocommit statement. The index migration cannot run inside a transaction block. Confirm its index is valid before registering the associated migration version. [PostgreSQL CREATE INDEX](https://www.postgresql.org/docs/current/sql-createindex.html#SQL-CREATEINDEX-CONCURRENTLY)

Return the exact provider and ledger responses, the index definition with uniqueness, columns, predicate and validity, and three isolated preview-fixture results. Capture the provider rejection of a second active row at the same `start_at` and `client_id`. Capture the success of the same key with its earlier row soft-deleted and the success of a different client at the same `start_at`. Use a savepoint to contain the expected rejection and roll back the fixture data. Use the package's separate D10 read-back for the candidate dependency.

~~~sql
select version, name
from supabase_migrations.schema_migrations
where version in ('20261130051859', '20261130051918')
order by version;

select to_regclass('public.scheduling_bookings') as scheduling_bookings,
       to_regclass('public.project_tasks') as project_tasks,
       to_regclass('public.appointments') as appointments;

select indexes.schemaname, indexes.tablename, indexes.indexname,
       indexes.indexdef, catalog.indisunique, catalog.indisvalid
from pg_indexes as indexes
join pg_namespace as namespaces on namespaces.nspname = indexes.schemaname
join pg_class as relation on relation.relnamespace = namespaces.oid
  and relation.relname = indexes.indexname
join pg_index as catalog on catalog.indexrelid = relation.oid
where indexes.schemaname = 'public' and indexes.tablename = 'appointments'
order by indexes.indexname;
~~~
~~~~

## S6-4 · Failed Deploy Previews

Both deployments belong to Netlify's `revitalizedacademy` site, site ID `ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06`, in the `deploy-preview` context for review `160` on `codex/rva-r12-6`. S7-4's separate site-scoped management read re-confirmed the fields below. [Older provider record][old-deploy] · [Opening candidate provider record][deploy]

### Older candidate `dfc7290`

~~~text
id: 6b0de8fe8b8f006bc8804f55
build_id: 6b0de8fe8b8f006bc8804f53
context: deploy-preview
review_id: 160
commit_ref: dfc729005e94b2665d1a5fa3d4d613b2dc9fb56c
state: error
published_at: null
error_message: Failed during stage 'building site': Build script returned non-zero exit code: 2
summary: {"status":"unavailable","messages":[]}
deploy_ssl_url: https://deploy-preview-160--revitalizedacademy.netlify.app
links.permalink: https://6b0de8fe8b8f006bc8804f55--revitalizedacademy.netlify.app
~~~

S5-4 recorded the configuration blocker and issued a diagnosed-and-owned close, which S6-4 carried verbatim. The exact failed command and first provider exception have the standing disposition **cause not recorded** at the raw log level. The Netlify project maintainer holds the detailed log for build `6b0de8fe8b8f006bc8804f53`. [S5-4 original close][s5-4] · [S6-4 carried close][s6-4]

> **Diagnosed and owned.** The Netlify project maintainer opens the failed deploy's build log, captures the exact failed command and exception, and supplies the approved publishable client input for the preview Supabase project under `RVA_R12_PREVIEW_PUBLISHABLE_KEY` in the site's Deploy Preview Builds context. The maintainer rebuilds PR #160 with that changed input and returns the successful provider publication and `/scheduling-build.json` for the candidate SHA and preview project. The guarded preview build requires this scoped provider configuration.

### Round 6 closing candidate `c4cf9e2`

~~~text
id: 6b0df2c967179585fa087737
build_id: 6b0df2c967179585fa087735
context: deploy-preview
review_id: 160
commit_ref: c4cf9e2de0fdebdf7c96e09adf4dec761b48697a
state: error
published_at: null
error_message: Failed during stage 'building site': Build script returned non-zero exit code: 2
summary: {"status":"unavailable","messages":[]}
deploy_ssl_url: https://deploy-preview-160--revitalizedacademy.netlify.app
links.permalink: https://6b0df2c967179585fa087737--revitalizedacademy.netlify.app
~~~

The site configuration had 38 keys and zero exact matches. Team-level read-back returned `No env var found matching key: RVA_R12_PREVIEW_PUBLISHABLE_KEY`. The candidate `netlify.toml` calls `node scripts/build-scheduling-preview.cjs` for the Deploy Preview. Its config binds `supabaseKey:env.RVA_R12_PREVIEW_PUBLISHABLE_KEY`. Prior local control output was `With input omitted: Error: Missing RVA configuration: supabaseKey`. The disposition is **key named, log not recorded** for the exact failed command and first provider exception, held by the Netlify project maintainer for build `6b0df2c967179585fa087735`. The S6-4 close reads as follows. [S6-4 build source and provider evidence][s6-4]

> **MODE B closing.** The PR is draft, conflict-free, evidence-linked and green on GitHub Actions. Merge-ready acceptance is open because its exact-candidate Deploy Preview failed and remains unpublished. Its detailed failure log remains a named gap and the Netlify project maintainer owns the scoped-input clearing action above. [Updated draft](https://github.com/eaglevisiondigital/revitalizedacademy/pull/160) · [Netlify successor](https://app.netlify.com/projects/revitalizedacademy/deploys/6b0df2c967179585fa087737)

## S6-5 · Policy verification and closing table

The following prior-round verification is quoted from the S6-5 branch at its confirmed head and traces each historical local case to the opening candidate `dfc7290` or the earlier S5-5 record. [S6-5 policy evidence][s6-5] · [S5-5 originating cases][s5-5]

The original closing table appears verbatim in the appendix. The database references below are to `20261130202000_d10_booking_policy.sql` unless otherwise noted. S5-5 quotes the DB cases on `dfc7290` and cites its earlier `139c746` and `553df44` records for each applicable case. Each candidate DB reference below was re-read on `dfc7290`.

| Element | S5-5 state and verification on the opening candidate |
| --- | --- |
| (a) Instant open blocks | VERIFIED FROM S4-5 stands. `private.scheduling_open_windows` and `private.scheduling_can_edit_host` in `20261130051859_round12_scheduling_rules.sql` enforce effective windows and configuration authority. `private.scheduling_slots_for_actor` labels an eligible slot `'instant'`. `private.scheduling_booking` saves `'scheduled'` and immediately invokes `private.scheduling_confirm_booking` on that path. `✔ D10 accepts instant booking inside a host open block without a configured request deadline (708.8332ms)` |
| (b) Pending outside-hours requests | VERIFIED FROM S4-5 stands. The slot function labels the configured outside-hours path `'request'`. The booking function saves `'requested'` and `private.scheduling_request_payloads`, and the calendar function filters out pending, declined, and expired requests. `✔ D10 request stays separate until its host approves, then generates one calendar entry and follow-up (463.481007ms)` |
| (c) Host decision and booker state | VERIFIED FROM S4-5 stands. `private.scheduling_decide_request` checks active host ownership and the deadline, confirms on approval, and calls `private.scheduling_decline_request` on decline. `portal/portal-scheduling-requests.js` renders `Awaiting host approval`, `Approved and booked`, `Declined`, and `Expired without approval`. `✔ D10 manual decline returns the slot and creates no calendar entry or follow-up (642.213631ms)` and `✔ booker sees approval and expiry and can return to open slots for the affected host (29.206419ms)` |
| (d) Website and native app notifications | OPEN stands. `private.scheduling_notify_request` inserts a host-addressed `scheduling_booking_request` row and applies recipient-only visibility to those notices. The inherited `push_delivery_jobs` trigger queues eligible device jobs and records blocked jobs for missing tokens. The staff UI polls the scoped request list for its website notice. `✔ D10 new request creates one private website notice and routes push only to the host’s registered device (32.101545ms)` and `✔ staff host receives a website request notice, can approve or decline, and can disable a structural booker (35.668019ms)`. These are website and queue proofs. The tracked `supabase/functions/notification-delivery/index.ts` delivers email and SMS. The pinned architecture records that “native client retry/sync and a working APNs/FCM delivery path were not demonstrated.” |
| (e) Scheduled expiry | VERIFIED FROM S4-5 at the code level stands. `private.scheduling_expire_requests` uses the stored deadline and calls the decline routine. The migration contains `cron.schedule('rva-d10-expire-booking-requests','* * * * *','select private.scheduling_expire_requests()')`, guarded by `to_regclass('cron.job')`. `✔ D10 expiry uses the configured deadline, releases the request slot, and directs the booker to open availability (312.572045ms)` invokes the expiry function against synthetic data. Managed job registration and firing still require preview evidence. |
| (f) Coach structure, host controls, and founder exception | BUILT THIS ROUND in S5-5 stands for server enforcement. `private.scheduling_coach_bookers` reads current assignments and `private.scheduling_booker_is_eligible` applies the host roster and purpose scope, with the founder exception for coach hosts. `private.scheduling_set_booker` checks host ownership and roster membership and records the audited change. `✔ D10 rejects ineligible bookers at the coach RPC, honors the coach toggle, and allows both founders (390.330203ms)`, `✔ D10 grants a client an allowed call after verified membership and a current coach assignment (388.069019ms)`, and `✔ explicit coach approval tightens booker scope and preserves the structural rule and founder access (373.577053ms)`. Reopened the UI portion for an eligible host using the restricted page. The sign-in adapter lost the server's `manage_bookers` flag before emitting `ra:scheduling-access`, so the existing host controls stayed hidden there. |
| (g) Matching-length prep | VERIFIED FROM S4-5 stands. Listing and booking compute `greatest(purpose.duration_minutes,purpose.buffer_before_minutes)` and reject an overlapping reservation across both modes. `✔ D10 matching preparation blocks a 30-minute instant slot and a 60-minute request slot (615.815443ms)` |
| (h1) Meeting types | BUILT THIS ROUND in S5-5 stands. `portal/portal-scheduling-setup.js` contains two coaching templates, 15-minute Meet and Greet, editable 30-minute consultation, and customizable private meeting. `✔ founder saves editable coaching, Meet and Greet, health consultation and private meeting templates as inactive purposes (456.53025ms)` and `✔ configured Meet and Greet and consultation lengths carry through slots and confirmed bookings (969.298535ms)` cover 15-, 30-, and 45-minute fixtures. The founder activates the desired purposes. The existing seeded 20-minute Meet and Greet remains in the prior configuration. |
| (h2) Bookable closers and tier controls | OPEN stands. `20261130211614_d10_team_scheduling_hosts.sql` contains `check (host_type <> 'team' or require_booker_approval)` and `private.scheduling_hosts_for` requires current `staff_access`. `✔ provisioned team hosts apply individual booker approval to host lists, slots and bookings (2700.749726ms)` uses Senior Health Advocate, Manager, and Executive labels on synthetic onboarded staff and proves host-specific controls. A title alone does not confer capability. Actual closer identities, tier-to-control provisioning, and a supported identity/capability route for any eligible advocate-only account remain with the scheduling owner and authorized staff access administrator. |
| (h3) Monday–Saturday recurrence | EXISTS stands. `portal/portal-scheduling-setup.js` exposes the weekday list and `private.scheduling_open_windows` evaluates weekly day, local zone, effective range, and exceptions. `✔ Justyn fixture previews and creates a purpose, saves Monday–Saturday windows and closes one date (866.704258ms)` |
| Production expiry minutes | OPEN stands. `private.scheduling_booking_policy.request_auto_decline_minutes` uses `check (request_auto_decline_minutes in (30,45,60))`. The singleton leaves it null until David and Justyn choose. The 30- and 45-minute values in S5-5 are disposable local fixtures. |

The standalone booker control changed in `c4cf9e2de0fdebdf7c96e09adf4dec761b48697a`. The S6-5 local tests and rollback attribution read as follows. [S6-5 local proof][s6-5]

The new regression ran against the previous adapter before applying the fix and failed because the panel's `hidden` property remained `true`.

```text
✖ an authorized host can manage their bookers in the restricted scheduling workspace (123.082964ms)
ℹ tests 1
ℹ pass 0
ℹ fail 1
AssertionError [ERR_ASSERTION]: Expected values to be strictly equal:
true !== false
```

`node --test tests/rva-r12-scheduling-session.cjs` on the fix passed. The eligible client test also asserts that the host controls stay hidden and the browser never calls `rva_scheduling_list_bookers` for that session.

```text
✔ scheduling entry denies anonymous and signed-in users without advocate authority (104.38217ms)
✔ verified advocate gets a restricted workspace and sign-out clears its identity (35.487061ms)
✔ a delayed authority result cannot reopen scheduling after sign-out (27.301182ms)
✔ a structurally eligible client enters the restricted scheduling workspace without advocate rights (34.78306ms)
✔ an authorized host can manage their bookers in the restricted scheduling workspace (31.603326ms)
ℹ tests 5
ℹ pass 5
ℹ fail 0
```

`npm run test:scheduling` on `c4cf9e2` passed. The additional standalone host case increases the focused suite from 119 to 120.

```text
✔ request-mode selection and receipt stay distinct from a confirmed appointment (43.171445ms)
✔ staff host receives a website request notice, can approve or decline, and can disable a structural booker (48.19681ms)
✔ booker sees approval and expiry and can return to open slots for the affected host (18.28374ms)
✔ a structurally eligible client enters the restricted scheduling workspace without advocate rights (37.844796ms)
✔ an authorized host can manage their bookers in the restricted scheduling workspace (30.029174ms)
✔ Justyn fixture previews and creates a purpose, saves Monday–Saturday windows and closes one date (549.511245ms)
✔ founder saves editable coaching, Meet and Greet, health consultation and private meeting templates as inactive purposes (324.660185ms)
ℹ tests 120
ℹ pass 120
ℹ fail 0
ℹ skipped 0
```

S5-5 recorded `ℹ tests 277`, `ℹ pass 277`, `ℹ fail 0`, `ℹ skipped 0` for the database and `ℹ tests 13`, `ℹ pass 13`, `ℹ fail 0`, `ℹ skipped 0` for rollback. The rollback output included `✔ team scheduling rollback refuses to erase an active explicit booker policy (3.342289ms)` and `✔ rollback in a populated local database archives Round 12 records and restores legacy configuration (41.208899ms)`. `git diff --name-status dfc7290 c4cf9e2` returned just the three frontend and test files named above. `git diff --check` passed. The prior DB and rollback runs stand on their original head. [S5-5 database and rollback evidence](https://github.com/eaglevisiondigital/revitalizedacademy/blob/9487dcbfd48c68650379927e3238252d6df6f1d6/docs/engineering/scheduling-next5/s5-5-booking-policy.md#local-output-at-the-code-head)

S6-5 issued this closing table. Its hosted Part 4 did not run in Mode B. The managed expiry, native device and actual closer provisioning items retained their separate owners. [S6-5 closing table][s6-5]

| Policy element | Closing state | Evidence or clearing owner |
| --- | --- | --- |
| (a) Instant host open blocks | VERIFIED FROM S5-5 | `dfc7290`, `D10 accepts instant booking inside a host open block without a configured request deadline`. The open-window, listing and booking logic stands on re-read. |
| (b) Pending outside-hours request | VERIFIED FROM S5-5 | `dfc7290`, `D10 request stays separate until its host approves, then generates one calendar entry and follow-up`. Pending records stay separate from confirmed calendar and to-do records. |
| (c) Host decision and booker state | VERIFIED FROM S5-5 | `dfc7290`, `D10 manual decline returns the slot and creates no calendar entry or follow-up` and `booker sees approval and expiry and can return to open slots for the affected host`. |
| (d) Website and native app notice | OPEN | `dfc7290` proves recipient-private website and push queue behavior. The native app and push integration maintainer owns device enrollment, provider dispatch, and delivery evidence from the approved app path. The scheduling repo exposes `register_my_device` and the push queue but contains no native enrollment caller, queue consumer, or working APNs/FCM route. Ask for a fixture delivery receipt before expiry that pairs the host's website notice, provider acknowledgment, and receipt on the registered host device. |
| (e) Configurable scheduled expiry | VERIFIED FROM S5-5 | `dfc7290`, `D10 expiry uses the configured deadline, releases the request slot, and directs the booker to open availability`. Source includes one-minute registration. The preview database access holder owns managed `cron.job` registration and firing evidence as a hosted release item. |
| (f) Structural coach eligibility, host controls and founder exception | BUILT THIS ROUND | `dfc7290` still tests coach eligibility and both founder exceptions. `c4cf9e2` passed `an authorized host can manage their bookers in the restricted scheduling workspace` and the client denial assertion. |
| (g) Matching preparation for both modes | VERIFIED FROM S5-5 | `dfc7290`, `D10 matching preparation blocks a 30-minute instant slot and a 60-minute request slot`. |
| (h1) Customizable meeting types | VERIFIED FROM S5-5 | `553df44` frontend template save and `dfc7290` DB confirmed-booking durations, with both output lines quoted above. |
| (h2) Bookable closers and tighter controls by tier | OPEN | `dfc7290` proves individual opt-in by explicitly provisioned team hosts. The scheduling owner and authorized staff access administrator own the approved closer roster, identity mappings including advocate-only accounts, and tier controls. Verify those mappings without granting unrelated staff access. |
| (h3) Monday–Saturday pattern | VERIFIED FROM S5-5 | `553df44`, `Justyn fixture previews and creates a purpose, saves Monday–Saturday windows and closes one date`. |
| Production expiry minutes | OPEN | David and Justyn choose 30, 45, or 60 for `private.scheduling_booking_policy.request_auto_decline_minutes`. The production value remains unset. |

## S6-6 · Release package and remaining owners

The committed release package is `docs/engineering/scheduling-next6/release-package.md` at `3b38b7bf94506f5f58b637699f500edcc4a988e3`. It carries the verified handoffs, transport evidence and owner assignments, full policy table, ordered migration and rollback set, ordered production-release steps, five post-release checks and owner's list. [S6-6 release package][s6-6]

S6-6's dedicated David list records `OPEN · Publish the Codex environment allowlist.` Its numbered steps and fresh-probe line quote the S6-2 action above. It also states:

> **OPEN · Set the production auto-decline timeout.** David and Justyn own the choice of **30, 45, or 60 minutes** for the production value of `private.scheduling_booking_policy.request_auto_decline_minutes`. The configuration value is owed at publish time and remains unset.

The residual rows below are quoted from the package. [Round 6 proof and owners][s6-6]

| Item | Evidence, state, and owner |
| --- | --- |
| Edge suite residual | CLOSED in exact-candidate CI. Frozen all-functions type check reports `conclusion: success`, and the frozen suite reports `ok \| 40 passed \| 0 failed (104ms)`. The Codex networking administrator holds the separate historical local JSR manifest access gap. [Exact test job][regression] · [Historical record][s6-1] |
| R12 seeded purpose edit and ambiguous SQL residual | Behavior CLOSED. The original fixture edited the seeded `three_way_call` and preserved its ID. Its evidence reads `✔ Both founders and authorized admin can configure, with host ownership and matching audit actors (118.79303ms)`. The current database job returned `ℹ pass 277` and `ℹ fail 0`. The R12-2 and R12-6 owners hold the original first-run evidence and issue-level remediation record. [Historical evidence][s6-1] · [Exact test job][regression] |
| R12 blank form defaults and database validation residual | Behavior CLOSED. The exact merge-ref log returned `✔ a minimal purpose and default reminder follow database field constraints (250.085703ms)` and `✔ founder scheduling screen persists synthetic setup with the actual scheduling RPCs (1228.121214ms)`. The R12-3 and R12-6 owners hold the original first-run failure logs. [Exact test job][regression] · [Historical evidence][s6-1] |

## Round 7 opening PR read and count reconciliation

GitHub's fresh PR metadata and advertised remote refs agree with the S6-4 closing candidate. The verified merge ref has both expected parents and exactly the candidate tree. `git diff --exit-code c4cf9e2 refs/scheduling-next7/s7-1-pr160-merge` exited `0`. Conflict count is zero. [PR #160][pr] · [Candidate commit][candidate]

~~~text
state: open
draft: true
merged: false
base: main
base_sha: 79debed92925b920f9052d9c522a796bbf929223
head: codex/rva-r12-6
head_sha: c4cf9e2de0fdebdf7c96e09adf4dec761b48697a
mergeable: true
merge_commit_sha: 96a88a120a5c3ee0125657848856547233189fd3
candidate and merge tree: 75ce2f353bd9cce6d7e769a1972e29300427298e
~~~

The exact commit status returned `context: netlify/revitalizedacademy/deploy-preview`, `state: failure` and the provider target for `6b0df2c967179585fa087737`. Provider state is `error` with `published_at: null` as quoted above. The failed immutable preview and the two ingress probe targets have distinct deploy IDs. [Current deploy status][deploy]

The two exact-candidate GitHub workflow and job reads returned `status: completed` and `conclusion: success`. The regression job reports success for the focused frontend and backend tests, offline static build, JavaScript syntax, frozen Edge type check for all functions and frozen Edge tests. The assessment job reports success for its separate verification. The following selected lines were independently re-read from the same job logs. [Regression job][regression] · [Assessment job][assessment]

~~~text
Backend and public regression gate 46523220015 · job 142217279269
HEAD is now at 96a88a1 Merge c4cf9e2de0fdebdf7c96e09adf4dec761b48697a into 79debed92925b920f9052d9c522a796bbf929223
✔ an authorized host can manage their bookers in the restricted scheduling workspace (39.37384ms)
✔ a minimal purpose and default reminder follow database field constraints (250.085703ms)
ℹ tests 120
ℹ pass 120
ℹ fail 0
ℹ skipped 0
✔ Both founders and authorized admin can configure, with host ownership and matching audit actors (190.41023ms)
✔ founder scheduling screen persists synthetic setup with the actual scheduling RPCs (1228.121214ms)
ℹ tests 277
ℹ pass 277
ℹ fail 0
ℹ skipped 0
ok | 40 passed | 0 failed (104ms)

Assessment regression checks 46523219757 · job 142217277846
HEAD is now at 96a88a1 Merge c4cf9e2de0fdebdf7c96e09adf4dec761b48697a into 79debed92925b920f9052d9c522a796bbf929223
# tests 20
# pass 20
# fail 0
# skipped 0
~~~

**Resolved count reconciliation.** The documented suite selectors and candidate diff explain the totals. [S6-4 suite reconciliation][s6-4] · [Round 12 acceptance][r12] · [S5-5 compared cases and rollback][s5-5] · [Standalone session candidate diff][changes] · [Focused suite definition][suite]

| Suite | R12 | Next4 | Next5 | Next6 and Round 7 opening at the same head | Delta source |
| --- | ---: | ---: | ---: | ---: | --- |
| Database | 266 pass, 0 fail | 274 pass | 277 pass | 277 pass, 0 fail | Next4 added eight D10 cases. Next5 added three for provisioned team hosts, configured meeting lengths and explicit coach approval. |
| Frontend | 540 pass, 0 fail, 27 skip | 118 pass | 119 pass | 120 pass, 0 fail, 0 skip | R12 selected `node --test tests/*.cjs`. Next4 through Next6 used the 12-file `npm run test:scheduling` selection. The editable meeting template added one in Next5. The test `an authorized host can manage their bookers in the restricted scheduling workspace` at `c4cf9e2` added one in Next6. |
| Edge | Historical local residual | 40 pass | 40 pass | 40 pass, 0 fail | Same frozen suite and full type check. |
| Assessment | Separate gate | 20 pass | 20 pass | 20 pass, 0 fail, 0 skip | Same separate workflow. |
| Populated rollback rehearsal | Separate control | 12 pass | 13 pass | 13 pass carried | Next5 added `team scheduling rollback refuses to erase an active explicit booker policy`. `git diff --exit-code dfc7290 c4cf9e2 -- 'supabase/migrations/**' 'supabase/rollbacks/**' 'tests/backend/**' 'scripts/backend/**'` exited `0`, so the previously recorded rollback output stands. |

S7-1 read sources and existing job outputs. S7-2 owns the current environment probe. S7-1 ran no migration, test suite or hosted booking step.

[s6-1]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/7ee846c60d165043ad101407c6d24f3bf8b7cda1/docs/engineering/scheduling-next6/s6-1-establishment.md
[s6-2]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/384feb63a3eaa30d52c8ee77cd86ba16f6ee085e/docs/engineering/scheduling-next6/s6-2-hosted-booking-proof.md
[s6-3]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/db32760575189a08b1c9758a03c299ff4fdfa8b3/docs/engineering/scheduling-next6/s6-3-preview-migration-receipt.md
[s6-4]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/4fa8e15c64a154f587e1ca589471ed645bc62fbb/docs/engineering/scheduling-next6/s6-4-merge-readiness.md
[s6-5]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/f0a950ef0af8472b977a80b90645d9de960885ab/docs/engineering/scheduling-next6/s6-5-d10-booking-policy.md
[s6-6]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/3b38b7bf94506f5f58b637699f500edcc4a988e3/docs/engineering/scheduling-next6/release-package.md
[one-pass]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/384feb63a3eaa30d52c8ee77cd86ba16f6ee085e/docs/engineering/scheduling-next6/s6-2-one-pass-hosted-verification.md
[sql]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/db32760575189a08b1c9758a03c299ff4fdfa8b3/docs/engineering/scheduling-next6/s6-3-production-migration-set.md
[s5-4]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/2bcac3d1a61767560cec075ed547a01f2f6038ed/docs/engineering/scheduling-next5/s5-4-merge-readiness.md
[s5-5]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/9487dcbfd48c68650379927e3238252d6df6f1d6/docs/engineering/scheduling-next5/s5-5-booking-policy.md
[pr]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/160
[prior-task]: https://chatgpt.com/codex/tasks/task_6b0df18d922c83e9b8fbc7a8a57d700d
[candidate]: https://github.com/eaglevisiondigital/revitalizedacademy/commit/c4cf9e2de0fdebdf7c96e09adf4dec761b48697a
[old-deploy]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b0de8fe8b8f006bc8804f55
[deploy]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b0df2c967179585fa087737
[regression]: https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46523220015/job/142217279269
[assessment]: https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46523219757/job/142217277846
[r12]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/b6aa796/docs/engineering/scheduling-round12/acceptance-record.md
[changes]: https://github.com/eaglevisiondigital/revitalizedacademy/compare/dfc729005e94b2665d1a5fa3d4d613b2dc9fb56c...c4cf9e2de0fdebdf7c96e09adf4dec761b48697a
[suite]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/c4cf9e2de0fdebdf7c96e09adf4dec761b48697a/package.json
