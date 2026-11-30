# Scheduling Next Round 7 release package

**MODE B: NOT PRODUCTION READY**

Draft PR #160 closes at `8755969591c92029a16731f534ec76ed5a2ab50b` against `main` at `79debed92925b920f9052d9c522a796bbf929223`. GitHub returned `draft: true`, `merged: false`, `mergeable: true` and zero conflicts. The candidate and tested merge ref `6f0efc0ffac2f6178d22602c9ac8f717f5370303` share the same tree. Both Actions workflows returned `conclusion: success`. The closing Netlify deploy is unpublished, the live booking sequence stands at 0/18, and the preview migration receipt and D10 launch evidence remain open. [Draft PR #160][pr] · [GitHub and Netlify read-back][s7-4]

## Verified handoffs

The five source commits were re-read from GitHub refs before consolidation. The candidate code consists of the two scheduling changes at `4589e5c2a1c37dd36e4e8d1abe371dd50ab76def` and `8755969591c92029a16731f534ec76ed5a2ab50b`. [Candidate comparison](https://github.com/eaglevisiondigital/revitalizedacademy/compare/c4cf9e2de0fdebdf7c96e09adf4dec761b48697a...8755969591c92029a16731f534ec76ed5a2ab50b)

| Handoff | Branch and verified head | Closing evidence |
| --- | --- | --- |
| S7-1 | `codex/rva-sn7-1` · `6ceb623b1ddd5af7a7ff2d17c5288dd1a131457a` | Established the six Round 6 branch records, probe and candidate state, policy table, migration packaging and count reconciliation. The prior task transcript returned `403 Forbidden; content-type=text/plain; body=Domain forbidden`. The task submitter and courier sweep owner hold that transcript and timing receipt. [Establishment record][s7-1] |
| S7-2 | `codex/rva-sn7-2` · `1750e05c76c17225b7daa7afc0edb49a2a4358e6` | Three round-first requests returned `curl: (56) CONNECT tunnel failed, response 403`. The verified one-pass package pins the candidate and unpublished preview. [Probe at debcdc4][probe] · [One-pass hosted verification][one-pass] |
| S7-3 | `codex/rva-sn7-3` · `63ecec19842a1a6502d84b27d9c9f7d121e273d6` | Connector discovery returned `{"projects_returned":12,"exact_preview_ref_present":false}`. The verified SQL package and exact standing clearing action identify the preview access and approved concurrent-index source owners. [Preview receipt][s7-3] · [Full SQL and rollbacks][sql] |
| S7-4 | `codex/rva-sn7-4` · `3b3f0ad78f58e20ce4acef40f3f041b9d3c2e54f` | Both workflows passed at the exact final tree. GitHub independently returned the exact updated draft proof body at 16:56:45 CST on November 30, 2026. Exact-head Netlify reports `state: error` and `published_at: null`. [PR, CI, and deploy record][s7-4] |
| S7-5 | `codex/rva-sn7-5` · `2895a50fa5bcc72443a42bba2e70fe5bef4b4def` | The host-only workspace and explicit scheduling-only host capability were tested at the changed candidate. The local outputs report `ℹ pass 279`, `ℹ pass 121` and `ℹ pass 14` for DB, focused frontend and rollback, with zero failures or skips. [D10 implementation and policy evidence][s7-5] |

## Candidate evidence and open owners

The recorded counts compare the same database suite and focused frontend selector across the next rounds. Round 12 used the broader frontend glob and recorded 540 passes and 27 skips. The database progression was 266 → 274 → 277 → 277 → 279. Focused frontend across Next4 through Next7 was 118 → 119 → 120 → 121. The separate rollback rehearsal was 12 → 13 → 13 → 14. S7 added two DB cases for narrow provisioning and managed authority, one focused host-only case, and one rollback guard. [Count reconciliation][s7-4] · [Round 6 source reconciliation][s7-1]

~~~text
Backend and public regression gate 46531341051, job 142245751651: status: completed, conclusion: success
Focused frontend: ℹ pass 121, ℹ fail 0, ℹ skipped 0
Database: ℹ pass 279, ℹ fail 0, ℹ skipped 0
Edge: ok | 40 passed | 0 failed (86ms)
Assessment regression checks 46531340954, job 142245751574: status: completed, conclusion: success
Assessment: # pass 20, # fail 0, # skipped 0
Local rollback: ℹ pass 14, ℹ fail 0, ℹ skipped 0
~~~

[Regression job][regression] · [Assessment job][assessment] · [Rollback evidence][s7-5]

| Proof item | Closing state and owner |
| --- | --- |
| Hosted booking proof | **OPEN, 0/18.** The scheduling engineer owns the 18-step run after the exact published preview, transport, migrations and synthetic fixtures are ready. The preview fixture administrator owns the fixture and safe outbound prerequisites. Step 10 depends on the preview receipt and the approved index; its fallback records surface behavior separately from the index-backed assertion. [One-pass verification][one-pass] |
| Preview migration receipt | **OPEN, diagnosed-and-owned.** The holder of working access to `ferlxtisjxdvkjkgkqiy` owns the orders and receipts below, including the S7-5 additive migration. The R12-2 and R12-5 migration owners hold the approved concurrent index source gap. [Provider scope and standing action][s7-3] |
| PR #160 merge-ready state | **OPEN on publication.** The draft is conflict-free with green Actions and evidence in its verified description. Its Netlify check is failing. The holder of Netlify admin access owns the by-name binding read-back and exact-head published deploy receipt. The Netlify project maintainer holds the detailed build exceptions. [PR proof statement][pr] · [Deploy evidence][s7-4] |
| Preview publication | **OPEN, diagnosed-and-owned.** Exact-head deploy `6b0dfe2ccfb85dae436c440e` returned `state: error`, `published_at: null`, and `Failed during stage 'building site': Build script returned non-zero exit code: 2`. The Netlify admin clears the scoped key binding, then returns the changed-input publication and manifest. [Exact-head deploy][deploy] |
| Preview publishable key | **OPEN, diagnosed-and-owned.** `RVA_R12_PREVIEW_PUBLISHABLE_KEY` supplies the preview Supabase publishable client key to Netlify `revitalizedacademy` in Deploy Previews, Builds scope. Site lookup returned `{"listed":38,"matches":[]}` and team lookup returned `No env var found matching key: RVA_R12_PREVIEW_PUBLISHABLE_KEY`. The holder of Netlify admin access owns the clearing action below. [Configuration and provider evidence][s7-4] |
| Environment allowlist | **OPEN.** The possible Publish was tested at round start. All three transports returned `HTTP/1.1 403 Forbidden` and `curl: (56) CONNECT tunnel failed, response 403`. The environment reported `"state": "enforced"` and `"allowed_hosts": []`. David owns the two-entry Publish action. The engineer owns the fresh probe and verification of reachability to the eventual published candidate and preview backend. [Round-first probe][probe] · [One-pass verification][one-pass] |
| D10 policy completeness | **OPEN.** The native app and push integration maintainer owns enrollment, provider dispatch and observed device receipt. The scheduling owner and authorized staff access administrator own the approved closer roster, actual identity mappings and per-person scopes. The preview database access holder owns managed expiry registration and firing evidence. The scheduling engineer owns the hosted D10 fixture checks after preview prerequisites clear. [Re-issued S7-5 policy table][s7-5] |
| Edge suite residual | **CLOSED in exact-candidate CI.** The frozen all-functions type check reports `conclusion: success` and the frozen suite reports `ok \| 40 passed \| 0 failed (86ms)`. The Codex networking administrator holds the historical local JSR manifest gap. [Current regression job][regression] · [Historical establishment][s7-1] |
| R12 seeded purpose edit and ambiguous SQL residual | **Behavior CLOSED.** S7-1 recovered `✔ Both founders and authorized admin can configure, with host ownership and matching audit actors (118.79303ms)` for the original seeded-purpose evidence. Exact-candidate DB reported `ℹ pass 279` and `ℹ fail 0`. The R12-2 and R12-6 owners hold the historical first-run evidence and issue-level remediation. [Original fixture and owner][s7-1] · [Current regression job][regression] |
| R12 blank form defaults and database validation residual | **Behavior CLOSED.** The exact-head regression returned `✔ a minimal purpose and default reminder follow database field constraints (168.896334ms)` and `✔ founder scheduling screen persists synthetic setup with the actual scheduling RPCs (1034.059635ms)`. The R12-3 and R12-6 owners hold the historical first-run failure logs. [Current regression job][regression] · [Historical establishment][s7-1] |

The round-first requests ran on November 30, 2026 at 16:42:26 CST. The reported 403 came from the CONNECT transport. [Full provider probe output][probe]

~~~text
MODE B, hosted work CANNOT run now.
6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app
curl: (56) CONNECT tunnel failed, response 403
HTTP/1.1 403 Forbidden
6b0dbeff3a693f25d01bec26--revitalizedacademy.netlify.app
curl: (56) CONNECT tunnel failed, response 403
HTTP/1.1 403 Forbidden
ferlxtisjxdvkjkgkqiy.supabase.co
HTTP/1.1 403 Forbidden
curl: (56) CONNECT tunnel failed, response 403
~~~

## Preview migration clearing action

The holder of working preview Supabase access follows the unchanged standing action in the SQL Editor for `ferlxtisjxdvkjkgkqiy`. It records the target, checks the ledger and actual schema, executes the two pinned migrations separately in the documented order when indicated, returns each committed response, and repairs and reads back the exact applied versions. The index phase requires the R12-2 and R12-5 owners' approved old name, version, complete executable change, sequencing and rollback. The receipt includes uniqueness, definition, validity and the three isolated fixture outcomes covering the duplicate active row, soft-deleted key and different-client control. The D10 dependencies have separate preview receipts and expiry job registration and firing evidence, including the new scheduling-only host forward. Current discovery returned `{"projects_returned":12,"exact_preview_ref_present":false}`. The prior connector reported `Project not found` and `MCP error -32600: You do not have permission to perform this action`. S7-3 found no valid alternate route. [Exact standing clearing action][receipt-action] · [S7-3 scope and provider outputs][s7-3]

## Netlify binding and publication clearing action

The exact required value class is the enabled browser publishable client key for preview Supabase project `ferlxtisjxdvkjkgkqiy`. The S7-4 owner package is quoted below. [Exact S7-4 configuration and by-name read-back][s7-4]

1. In Netlify, open **Projects → revitalizedacademy → Project configuration → Environment variables**.
2. In Supabase, open project `ferlxtisjxdvkjkgkqiy` → **Project Settings → API Keys** and use that project's enabled **Publishable key**. Keep the value within the provider dashboards.
3. Add `RVA_R12_PREVIEW_PUBLISHABLE_KEY` on the Netlify site with the **Builds** scope and a value only for **Deploy Previews** (`deploy-preview`). Save the variable.
4. Return only the by-name read-back showing `RVA_R12_PREVIEW_PUBLISHABLE_KEY`, **Deploy Previews**, and **Builds**.

To close publication after that change, trigger a new Deploy Preview build of PR #160 and return the successful provider deployment record for the current candidate SHA, plus `/scheduling-build.json` showing that SHA and preview project `ferlxtisjxdvkjkgkqiy`.

Both older deploys, `dfc7290` at `6b0de8fe8b8f006bc8804f55` and `c4cf9e2` at `6b0df2c967179585fa087737`, returned the same provider summary `Failed during stage 'building site': Build script returned non-zero exit code: 2`, `state: error` and `published_at: null`. The site and team key evidence separately establishes the missing binding. The initial detailed exception and command for each deploy remain with the project maintainer. S7-4 carried the older S5-4 closing as follows. [Older deploy handling and intermediate provider metadata][s7-4]

> **Diagnosed and owned.** The Netlify project maintainer opens the failed deploy's build log, captures the exact failed command and exception, and supplies the approved publishable client input for the preview Supabase project under `RVA_R12_PREVIEW_PUBLISHABLE_KEY` in the site's Deploy Preview Builds context. The maintainer rebuilds PR #160 with that changed input and returns the successful provider publication and `/scheduling-build.json` for the candidate SHA and preview project. The guarded preview build requires this scoped provider configuration.

## D10 closing policy-completeness table

The following is S7-5's re-issued table. Website request notice and queue routing have local evidence. Hosted D10 steps and native device delivery remain unproved. [S7-5 build details and quoted local outputs][s7-5]

| Policy element | Closing state | Evidence or clearing owner |
| --- | --- | --- |
| (a) Instant host open blocks | VERIFIED FROM S6-5 | The original `D10 accepts instant booking inside a host open block without a configured request deadline` case stood on re-read. The changed code head passed the same case at `727.769703ms`. Founders set their own windows and authorized admins can set a host's windows. The new closer route does not grant shared scheduling configuration. |
| (b) Pending outside-hours requests | VERIFIED FROM S6-5 | The original `D10 request stays separate until its host approves, then generates one calendar entry and follow-up` case stood on re-read. The changed code head verified the pending calendar/to-do counts and their creation on approval at `310.081506ms`. |
| (c) Host decision and booker state | BUILT THIS ROUND | `4589e5c` passed `a host without booker access can approve requests and manage bookers in the restricted workspace`. The changed head also passed `D10 manual decline returns the slot and creates no calendar entry or follow-up` and `booker sees approval and expiry and can return to open slots for the affected host`. |
| (d) Website and native app notice | OPEN | The website and queue-routing proofs stand, including the registered test device queue and the host's notice in the restricted workspace. The native app and push integration maintainer owns the approved app's enrollment caller and provider dispatch. Return a fixture result correlating the same host notice, provider acknowledgment and observed device receipt ahead of expiry. This repository and provider record do not establish a delivery implementation or an approved app/provider integration to extend in this round. |
| (e) Configurable scheduled expiry | VERIFIED FROM S6-5 | The source still registers the per-minute implementation when managed pg_cron is present. `D10 expiry uses the configured deadline, releases the request slot, and directs the booker to open availability` passed in `291.228088ms` on the changed head. The preview database access holder owns managed registration/firing evidence. |
| (f) Coach structure, host controls, and founder exception | BUILT THIS ROUND | `4589e5c` fixes the host-only control path. The changed DB test enforces denied and permitted structural bookers, the host's toggle, audited switch, verified-client scope and both founders' coach access. Quoted DB and browser proof appears above. |
| (g) Matching-length prep for both modes | VERIFIED FROM S6-5 | `D10 matching preparation blocks a 30-minute instant slot and a 60-minute request slot` passed in `559.690123ms`. Slot listing suppresses the conflicts and both direct submissions return `SLOT_TAKEN`. |
| (h1) Customizable meeting types | VERIFIED FROM S6-5 | The editable template case and the 15-, 30- and 45-minute confirmation cases passed at `299.006498ms` and `947.060762ms`. The original S6-5 record links both sources. |
| (h2) Bookable closers and tighter controls by tier | OPEN | `8755969` closes the software gap for a verified advocate without a staff account, with independent opt-in roster and immediate managed authority revocation. Local positive and negative proof appears above. The scheduling owner and authorized staff access administrator own the approved closer roster, current managed identity matches and person-by-person tier/roster settings. They must supply those mappings and demonstrate the configured ranks and scopes. Titles on synthetic staff are not real roster evidence. The preview receipt for the additive migration also remains open. |
| (h3) Monday–Saturday pattern | VERIFIED FROM S6-5 | `Justyn fixture previews and creates a purpose, saves Monday–Saturday windows and closes one date` passed in `810.134733ms`. |
| Production expiry minutes | OPEN | David and Justyn own the production selection of 30, 45, or 60 minutes for `private.scheduling_booking_policy.request_auto_decline_minutes`. It remains unset. |

## Verified production migration set

The two pinned Round 12 migration files precede the three D10 dependencies. The links identify the full SQL files and their paired rollbacks at the candidate commit. The first eight files also match S7-3's full SQL fences character for character. The additive pair was compared to the verified S7-5 branch blobs and their SHA-256 values in the S7-5 report. All comparisons include trailing newlines. [S7-3 production migration set][sql] · [S7-5 additive proof][s7-5]

| Apply order | Scope | Full SQL | Paired rollback |
| --- | --- | --- | --- |
| 1 | Pinned Round 12 receipt | [`20261130051859_round12_scheduling_rules.sql`](https://github.com/eaglevisiondigital/revitalizedacademy/blob/8755969591c92029a16731f534ec76ed5a2ab50b/supabase/migrations/20261130051859_round12_scheduling_rules.sql) | [Paired SQL](https://github.com/eaglevisiondigital/revitalizedacademy/blob/8755969591c92029a16731f534ec76ed5a2ab50b/supabase/rollbacks/20261130051859_round12_scheduling_rules.sql) |
| 2 | Pinned Round 12 receipt | [`20261130051918_round12_calendar_and_project_tasks.sql`](https://github.com/eaglevisiondigital/revitalizedacademy/blob/8755969591c92029a16731f534ec76ed5a2ab50b/supabase/migrations/20261130051918_round12_calendar_and_project_tasks.sql) | [Paired SQL](https://github.com/eaglevisiondigital/revitalizedacademy/blob/8755969591c92029a16731f534ec76ed5a2ab50b/supabase/rollbacks/20261130051918_round12_calendar_and_project_tasks.sql) |
| 3 | D10 policy dependency | [`20261130202000_d10_booking_policy.sql`](https://github.com/eaglevisiondigital/revitalizedacademy/blob/8755969591c92029a16731f534ec76ed5a2ab50b/supabase/migrations/20261130202000_d10_booking_policy.sql) | [Paired SQL](https://github.com/eaglevisiondigital/revitalizedacademy/blob/8755969591c92029a16731f534ec76ed5a2ab50b/supabase/rollbacks/20261130202000_d10_booking_policy.sql) |
| 4 | D10 team-host dependency | [`20261130211614_d10_team_scheduling_hosts.sql`](https://github.com/eaglevisiondigital/revitalizedacademy/blob/8755969591c92029a16731f534ec76ed5a2ab50b/supabase/migrations/20261130211614_d10_team_scheduling_hosts.sql) | [Paired SQL](https://github.com/eaglevisiondigital/revitalizedacademy/blob/8755969591c92029a16731f534ec76ed5a2ab50b/supabase/rollbacks/20261130211614_d10_team_scheduling_hosts.sql) |
| 5 | Round 7 scheduling-only host dependency | [`20261130224709_d10_advocate_team_hosts.sql`](https://github.com/eaglevisiondigital/revitalizedacademy/blob/8755969591c92029a16731f534ec76ed5a2ab50b/supabase/migrations/20261130224709_d10_advocate_team_hosts.sql) | [Paired SQL](https://github.com/eaglevisiondigital/revitalizedacademy/blob/8755969591c92029a16731f534ec76ed5a2ab50b/supabase/rollbacks/20261130224709_d10_advocate_team_hosts.sql) |

~~~text
MATCH supabase/migrations/20261130051859_round12_scheduling_rules.sql bytes=59281 SHA-256=6b9e36ed313e0cbf0c346ae19fbc7cdf4cf9195b4d2d3900c81c74599400a3d2 source=S7-3 SQL fence
MATCH supabase/rollbacks/20261130051859_round12_scheduling_rules.sql bytes=8983 SHA-256=e239d244399ce203b3cacc62c3aa74f901dfaad9002a7d98d90f8882a7294fdc source=S7-3 SQL fence
MATCH supabase/migrations/20261130051918_round12_calendar_and_project_tasks.sql bytes=12898 SHA-256=557a2fb85e73ae982c8dbee7b48a881e651948f92c316fb3d568d856eaa6c5d7 source=S7-3 SQL fence
MATCH supabase/rollbacks/20261130051918_round12_calendar_and_project_tasks.sql bytes=1342 SHA-256=b0ac93898db019a98ac31ef53d129f9b629a019d7006fd8e66600cd8532e5997 source=S7-3 SQL fence
MATCH supabase/migrations/20261130202000_d10_booking_policy.sql bytes=43802 SHA-256=57e76c67ce173f852c33f1c8892ddeb8f46d46eede96e19690bd630330ce0e1e source=S7-3 SQL fence
MATCH supabase/rollbacks/20261130202000_d10_booking_policy.sql bytes=23665 SHA-256=a1ad92f805e7dded0389e5ae22c647f5e2665fb9f51f058ced51db4e64cac6c1 source=S7-3 SQL fence
MATCH supabase/migrations/20261130211614_d10_team_scheduling_hosts.sql bytes=3523 SHA-256=9dfc3653b1c81fe9783a7e8b71827c60f8eb0f193400efd92c7d163e5c591787 source=S7-3 SQL fence
MATCH supabase/rollbacks/20261130211614_d10_team_scheduling_hosts.sql bytes=2827 SHA-256=64b20fb426b107d5933b74f559809bc1e848366ca2102ae20060a3c4ab34a33b source=S7-3 SQL fence
MATCH supabase/migrations/20261130224709_d10_advocate_team_hosts.sql bytes=7760 SHA-256=adacb846916903f54e8bedb9b57656f461e90b69b797b0e0bbf62e29ab655406 source=S7-5 branch blob
MATCH supabase/rollbacks/20261130224709_d10_advocate_team_hosts.sql bytes=5776 SHA-256=21abbb82151ffebe93f68107692169a6fa811b293a68d530d274ed7f2a07dd56 source=S7-5 branch blob
S7-3 package: 8/8 exact matches, including trailing newlines
S7-5 additive pair: 2/2 exact matches, including trailing newlines
~~~

Round 6's eight-file statement covered four forward and four rollback files. Six SQL fences and two team-host Git blobs matched the prior candidate. The S7-3 source search across 44 branch heads returned `migration_and_rollback_ddl: heads=44 exit=1 stdout_bytes=0 stderr_bytes=0`. The pinned rules file supplies the `scheduling_host_no_overlap` GiST exclusion constraint and its `SLOT_TAKEN` response. The separately requested concurrent index on `public.appointments (start_at, client_id) WHERE deleted_at IS NULL` still lacks approved executable SQL and rollback. The matches establish packaged bytes. Provider applies, migration ledger, index definition and the live conflict controls remain open. [Prior byte-count reconciliation][s7-1] · [S7-3 pinned files and source gap][s7-3]

For an authorized rollback, verify the restore point and restore the compatible frontend. Apply the paired rollbacks in reverse order from apply-order row 5 through row 1. The new rollback guards existing scheduling-only host assignments. Resolve the existing policy and request guards before applying their paired rollbacks. Verify retention, archived terminal records and restored behavior after rollback. The separate concurrent index rollback requires the approved source. [Rollback test evidence][s7-5] · [Earlier rollback SQL][sql]

## Ordered production release

These are the reserved release steps after the exact candidate closes the proof above. [Closing proof][s7-4]

1. **David's production publish word.** David gives standing final authorization after hosted proof and release evidence pass. The Netlify production maintainer verifies the recovery point and holds automatic deployment through the migration receipt step.
2. **Merge PR #160.** The authorized release maintainer verifies the reviewed candidate still matches the tested merge tree against `main`, merges the PR and records the merge SHA. [Draft PR #160][pr]
3. **Apply production migrations and capture the receipt.** The authorized production Supabase operator verifies project `voalfpxiyznnqfcqcymd` and its restore point, runs the verified set in documented order and records provider responses, migration identifiers and checksums, ledger read-back and booking-protection evidence. After the reviewed concurrent index source and rollback are available, follow its approved DROP and creation sequence on the correct direct or session-mode PostgreSQL connection. Run `CREATE UNIQUE INDEX CONCURRENTLY` as a standalone autocommit statement outside any transaction block. Read the definition and validity back before recording the associated migration version. [Ordered SQL][sql] · [Concurrent index handling][receipt-action]
4. **Deploy to production.** The Netlify production maintainer deploys the recorded merge after confirming migration receipts and records the production deploy ID and serving source SHA.
5. **Set the production auto-decline window.** The release configuration operator verifies the active `rva-d10-expire-booking-requests` job and sets `private.scheduling_booking_policy.request_auto_decline_minutes` to the publish-time value David and Justyn choose from 30, 45 or 60 minutes. [Configuration evidence][s7-5]
6. **Perform and record post-release verification.** The release verification operator collects the five results.
   - **Founder configuration smoke check.** The founders verify scheduling settings, availability, and call purpose views.
   - **One real booking path check.** The founders themselves complete a real booking and record the visible result.
   - **One request-mode booking and approval check.** An authorized booker and a founder record the pending request and host notification. The founder approves it. Both confirm the calendar entry and follow-up.
   - **Double-booking rejection check.** The release verification operator and founders record rejection of the approved conflict scenario and confirm a single surviving booking.
   - **Audit log check.** The authorized audit operator verifies the expected configuration event and actor.

## David list

**OPEN · Publish the Codex environment allowlist.** [Exact S7-2 action][one-pass]

1. Open the ChatGPT Codex environment settings for the revitalizedacademy environment.
2. Open Public internet access.
3. In the field "Additional allowed domains" (the restricted HTTP custom host list), confirm these two entries are present, character for character: 6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app and 6b0dbeff3a693f25d01bec26--revitalizedacademy.netlify.app (note the double hyphen in each, between the hash and revitalizedacademy; and note the second host begins 6b0dbeff, with an e after the b: an entry spelled 6b0dbff3a693f25d01bec26--revitalizedacademy.netlify.app, if present, is the retired misspelling, returns 404, and does not satisfy this step).
4. Click Publish, not Save draft; a saved draft does not take effect.
5. Confirm the settings page shows the published state with both entries listed.

Verify afterward with a fresh probe from the engineer environment returning a status line instead of CONNECT 403, quoted, as the next round's first action.

**OPEN · Set the production auto-decline timeout.** David and Justyn own the choice of **30, 45, or 60 minutes** for the production value of `private.scheduling_booking_policy.request_auto_decline_minutes`. The configuration value is owed at publish time and remains unset. [D10 closing table][s7-5]

David approved this build at 23:11 CST on November 29, 2026. David relayed Justyn's D10 booking policy ruling on November 30, 2026, and Justyn's scheduling inputs received on November 30 stand as his business input. The policy decision is closed and its exact timeout remains the publish-time configuration above. The allowlist Publish is an environment configuration action. Production release authorization remains the final step after hosted proof. [Round 6 establishment][s7-1] · [D10 verification][s7-5]

[pr]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/160
[s7-1]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/6ceb623b1ddd5af7a7ff2d17c5288dd1a131457a/docs/engineering/scheduling-next7/s7-1-establishment.md
[probe]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/debcdc4dd5ef3116100cf5ce30147316e79854fe/docs/engineering/scheduling-next7/s7-2-hosted-probe.md
[one-pass]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/1750e05c76c17225b7daa7afc0edb49a2a4358e6/docs/engineering/scheduling-next7/s7-2-one-pass-hosted-verification.md
[s7-3]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/63ecec19842a1a6502d84b27d9c9f7d121e273d6/docs/engineering/scheduling-next7/s7-3-preview-migration-receipt.md
[sql]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/63ecec19842a1a6502d84b27d9c9f7d121e273d6/docs/engineering/scheduling-next7/s7-3-production-migration-set.md
[receipt-action]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/db32760575189a08b1c9758a03c299ff4fdfa8b3/docs/engineering/scheduling-next6/s6-3-preview-migration-receipt.md#standing-clearing-action-for-the-holder-of-working-preview-access
[s7-4]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/3b3f0ad78f58e20ce4acef40f3f041b9d3c2e54f/docs/engineering/scheduling-next7/s7-4-merge-readiness.md
[s7-5]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/2895a50fa5bcc72443a42bba2e70fe5bef4b4def/docs/engineering/scheduling-next7/s7-5-d10-booking-policy.md
[regression]: https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46531341051/job/142245751651
[assessment]: https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46531340954/job/142245751574
[deploy]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b0dfe2ccfb85dae436c440e
