# Scheduling Next Round 5 release package

**MODE B: NOT PRODUCTION READY**

The release candidate is draft PR #160 at `dfc729005e94b2665d1a5fa3d4d613b2dc9fb56c` against `main` at `79debed92925b920f9052d9c522a796bbf929223`. Both exact-candidate Actions workflows passed. The candidate has zero merge conflicts. Preview publication, hosted booking proof, and the provider migration receipt are open. [PR #160][pr] · [S5-4 closing evidence][s5-4]

## Verified handoffs

`git ls-remote --heads origin 'refs/heads/codex/rva-sn5-*'` returned the five refs below before consolidation. The links pin the verified commits.

| Handoff | Verified branch and SHA | Closing evidence |
| --- | --- | --- |
| S5-1 | `codex/rva-sn5-1` · `2494f9a175699d9f3222cc509b52d24e4fc3999d` | Recovered all six Round 4 handoff heads and re-read the opening candidate. `Prior task page status: 403` leaves the exact task reply and timing metadata with the task submitter and courier sweep owner. [Establishment and original quotations][s5-1] |
| S5-2 | `codex/rva-sn5-2` · `a1f2f589e4acc35d1c1f6e4a1f6f5a1c2c1546a9` | “MODE B, hosted work CANNOT run now.” The environment denied all three opening connections. The booking workflow ran 0 of 18 steps. [Probe and owner action][s5-2] |
| S5-3 | `codex/rva-sn5-3` · `bde0626dd89680db6a2ca6f31e8c7e8332a29b58` | Preview project discovery returned `{"projects_returned":12,"exact_preview_ref_present":false}`. The original two forward files and paired rollbacks are packaged in full. The preview receipt has an owner and a clearing action. [Receipt and clearing action][s5-3] · [Full SQL package][sql] |
| S5-4 | `codex/rva-sn5-4` · `2bcac3d1a61767560cec075ed547a01f2f6038ed` | `mergeable: true`, Actions successful, Netlify `state: error` and `published_at: null`. The refreshed Mode B PR proof section was verified by full-body read-back. [Exact PR, CI, and preview evidence][s5-4] |
| S5-5 | `codex/rva-sn5-5` · `9487dcbfd48c68650379927e3238252d6df6f1d6` | Local verification covers the new meeting templates and scoped booker controls. Database `ℹ pass 277`, focused frontend `ℹ pass 119`, and rollback `ℹ pass 13`, each with `ℹ fail 0`. [Policy table, source, and test outputs][s5-5] |

Round 4 closed at `7185799141ed9b76cad8f8d315f46e65b07c6b83` with 274 database, 118 focused frontend, 40 Edge, and 20 assessment passes. The 277 database count adds three cases for team hosts, configured durations, and explicit coach approval. The 119 focused frontend count adds one template case. Saturday coverage extends an existing test. Next3 counted 266 database and 113 focused frontend passes. The wider R12 frontend command `node --test tests/*.cjs` recorded 540 passes and 27 skips. The focused suite selects 12 files. [Historical comparison][s5-1] · [Candidate test reconciliation][s5-4]

The final GitHub jobs checked out `ab1aba7259fdcd13e6e1ef073d408e6f6233c99c`, whose tree matches the candidate. Their reported output was as follows. [Regression job][regression] · [Assessment job][assessment]

```text
Backend and public regression gate 46515991598, job 142191594283: status: completed, conclusion: success
Focused frontend: ℹ pass 119, ℹ fail 0
Database: ℹ pass 277, ℹ fail 0
Edge: ok | 40 passed | 0 failed (104ms)
Assessment regression checks 46515991609, job 142191599363: status: completed, conclusion: success
Assessment: # pass 20, # fail 0
```

## Closing proof and owners

| Item | Evidence, state, and owner |
| --- | --- |
| Hosted booking proof | OPEN. S5-2 recorded “Hosted booking proof completed 0 of 18 steps.” The scheduling engineer owns running the live workflow and D10 hosted checks after the environment access and exact-candidate preview are available. [Run disposition][s5-2] · [D10 hosted acceptance][s5-5] |
| Preview migration receipt | OPEN. The connector returned `exact_preview_ref_present:false` and no verified preview writer was available. The holder of working Supabase access to `ferlxtisjxdvkjkgkqiy` owns capturing provider apply responses, ledger and index read-backs, and the live conflict and control results through the documented route. The R12-2 and R12-5 migration owners own the separate concurrent appointments index source and rollback gap. [Receipt, exact queries, and owner action][s5-3] |
| PR #160 merge-readiness and publication | OPEN on preview publication. GitHub reports `draft: true` and `mergeable: true`. Exact-head Netlify deploy `6b0de8fe8b8f006bc8804f55` returned `state: error`, `published_at: null`, and `Failed during stage 'building site': Build script returned non-zero exit code: 2`. The Netlify project maintainer owns retrieving the precise build failure, supplying the approved scoped preview input, and returning a published receipt tied to the candidate SHA. [PR closing record][s5-4] · [Netlify deploy][deploy] |
| Environment allowlist | OPEN. The policy returned `"allowed_hosts": []` and denied all opening probes. David owns the configured Publish action below. The engineer verifies the published setting with a fresh probe. [Exact probe and action][s5-2] |
| D10 policy completeness | OPEN. Native app delivery remains with the native app and push integration maintainer. The approved closer roster, identities and rank-to-control configuration remain with the scheduling owner and authorized staff access administrator. The preview Supabase scheduler operator owns the hosted expiry-job registration and firing receipt. David and Justyn own the publish-time minutes configuration. [Policy verification and implemented code][s5-5] |
| Edge suite residual | CLOSED in exact-candidate CI. Frozen all-functions type check returned `conclusion: success` and the frozen suite returned `ok \| 40 passed \| 0 failed (104ms)`. The Codex networking administrator holds the separate historical local JSR manifest access gap. [Exact test job][regression] · [Historical boundary][s5-1] |
| R12 seeded purpose edit and ambiguous SQL residual | Behavior CLOSED. The original fixture edited seeded `three_way_call` and preserved its ID. The earlier run recorded `✔ Both founders and authorized admin can configure, with host ownership and matching audit actors (118.79303ms)`. The final database gate returned `ℹ pass 277`, `ℹ fail 0`. The R12-2 and R12-6 owners hold the original first-run evidence and issue-level remediation record. [Established evidence][s5-1] · [Exact test job][regression] |
| R12 blank form defaults and database validation residual | Behavior CLOSED. The final run returned `✔ a minimal purpose and default reminder follow database field constraints (287.18903ms)` and `✔ founder scheduling screen persists synthetic setup with the actual scheduling RPCs (1292.355444ms)`. The R12-3 and R12-6 owners hold the original first-run failure logs. [Exact test job][regression] · [Established evidence][s5-1] |

S5-2's opening probes reported the following exact lines. The `403` was the CONNECT response. [Environment status and probes][s5-2]

```text
6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app
curl: (56) CONNECT tunnel failed, response 403
HTTP/1.1 403 Forbidden
6b0dbeff3a693f25d01bec26--revitalizedacademy.netlify.app
curl: (56) CONNECT tunnel failed, response 403
HTTP/1.1 403 Forbidden
ferlxtisjxdvkjkgkqiy.supabase.co
curl: (56) CONNECT tunnel failed, response 403
HTTP/1.1 403 Forbidden
```

Netlify identifies the first prescribed host as PR #92 and the second as an earlier PR #160 deploy at `b6aa796d5ece46bf8fa55d4ebe032d9bdaa10cf1`. The final candidate's deploy has its own ID and is unpublished. The follow-up connectivity probe checks the published environment setting. Hosted acceptance requires the separately verified publication for the exact candidate. [Provider record comparison][s5-4]

## D10 closing policy table

The following is the S5-5 closing table at the verified branch head. [Policy and local execution output][s5-5]

| Policy element | Closing state | Evidence |
| --- | --- | --- |
| (a) Host-set open blocks and instant booking | VERIFIED FROM S4-5 | From `139c746`, `D10 accepts instant booking inside a host open block without a configured request deadline`. Founder self-configuration and authorized admin configuration of other hosts are as scoped above. |
| (b) Pending request outside open hours | VERIFIED FROM S4-5 | From `139c746`, `D10 request stays separate until its host approves, then generates one calendar entry and follow-up`. The pending request reserves time without generating a calendar item or follow-up. |
| (c) Host approval, decline and booker status | VERIFIED FROM S4-5 | From `139c746`, `D10 manual decline returns the slot and creates no calendar entry or follow-up` and `booker sees approval and expiry and can return to open slots for the affected host`. |
| (d) Website and native app notifications | OPEN | The website notice and private job routing are evidenced by `D10 new request creates one private website notice and routes push only to the host’s registered device` and `staff host receives a website request notice, can approve or decline, and can disable a structural booker`. The native app and push integration maintainer owns provider dispatch, enrollment and actual device delivery evidence. |
| (e) Configurable scheduled expiry | VERIFIED FROM S4-5 | From `139c746`, `D10 expiry uses the configured deadline, releases the request slot, and directs the booker to open availability`. This proves the configurable function and database code for registration. A preview scheduler receipt remains a hosted release item. |
| (f) Coach structure and host controls, with the two founders’ coach access | BUILT THIS ROUND | `dfc7290` adds the tighter optional policy and preserves the assignment and founder rules. `explicit coach approval tightens booker scope and preserves the structural rule and founder access`. The original coach-toggle and eligible client cases also pass on the changed candidate. |
| (g) Matching-length prep for both modes | VERIFIED FROM S4-5 | From `139c746`, `D10 matching preparation blocks a 30-minute instant slot and a 60-minute request slot`. |
| (h1) Customizable meeting-type set | BUILT THIS ROUND | `553df44` returned `founder saves editable coaching, Meet and Greet, health consultation and private meeting templates as inactive purposes`. `dfc7290` returned `configured Meet and Greet and consultation lengths carry through slots and confirmed bookings` for 15-, 30- and 45-minute fixtures. Activation remains a separate founder setting. |
| (h2) Bookable closers and increasing control by tier | OPEN | `dfc7290` returned `provisioned team hosts apply individual booker approval to host lists, slots and bookings` using three approved-staff fixtures labeled Senior Health Advocate, Manager, and Executive. An organization-approved closer roster, staff identity mappings, and actual rank-to-control configuration remain open with the scheduling owner and authorized staff access administrator. Advocate-only users still require an approved identity/capability mapping to be hosts. |
| (h3) Configurable Monday–Saturday availability | EXISTS | `553df44` verifies the existing editor through `Justyn fixture previews and creates a purpose, saves Monday–Saturday windows and closes one date`. |
| Production expiry minutes | OPEN | David and Justyn own the choice of 30, 45 or 60 for `private.scheduling_booking_policy.request_auto_decline_minutes`. The migration leaves it unset. The proof uses local fixture values of 30 and 45 only. |

David approved the build on November 29, 2026 at 11:11 p.m. Central. He relayed the D10 operating policy from Justyn on November 30. Justyn's scheduling inputs were received November 30. The D10 operating decision is recorded as decided. The publish-time timeout value remains open. The allowlist Publish remains an environment configuration action. [Decision history][s5-1] · [D10 closing table][s5-5]

## Verified production migration set

The two original Round 12 forwards and their rollbacks are the pinned receipt pair. The D10 policy and team-host pairs follow as candidate dependencies. The full four original files and the D10 policy pair are pinned as SQL fences in S5-3. The table links the exact GitHub blobs at the final candidate. [Full SQL package][sql] · [Team-host supplement and rollback proof][s5-5]

| Apply order | Scope | Forward SQL | Paired rollback |
| --- | --- | --- | --- |
| 1 | Round 12 scheduling rules | [`20261130051859_round12_scheduling_rules.sql`][rules] | [Scheduling rules rollback][rules-down] |
| 2 | Round 12 calendar and project tasks | [`20261130051918_round12_calendar_and_project_tasks.sql`][calendar] | [Calendar and project tasks rollback][calendar-down] |
| 3 | D10 policy supplement | [`20261130202000_d10_booking_policy.sql`][d10] | [D10 policy rollback][d10-down] |
| 4 | S5-5 team-host supplement | [`20261130211614_d10_team_scheduling_hosts.sql`][team] | [Team-host rollback][team-down] |

The byte comparison used the full six S5-3 SQL fences, including the final newline, and both S5-5 team-host Git objects. Each was compared against candidate `dfc729005e94b2665d1a5fa3d4d613b2dc9fb56c`. The preview baseline remains unverified by a provider receipt. [Comparison baseline][sql] · [Preview receipt disposition][s5-3]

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

For an authorized rollback, restore the compatible frontend and verify the recovery point. Run team-host down, D10 policy down, calendar and project tasks down, then scheduling rules down. Review guard failures and preserve live records before repeating an authorized rollback. The populated local rehearsal recorded `ℹ pass 13`, `ℹ fail 0`, including `✔ team scheduling rollback refuses to erase an active explicit booker policy (3.342289ms)`. Read back retained records and restored scheduler behavior. [S5-5 rehearsal][s5-5] · [S5-3 rollback details][sql]

The separately chartered concurrent index is on `public.appointments (start_at, client_id) WHERE deleted_at IS NULL`. Its approved old index name, replacement migration file, SQL, version, and rollback remain open with R12-2 and R12-5 migration owners. The verified rules migration implements `scheduling_host_no_overlap`, a GiST exclusion constraint that maps overlapping host reservations to `SLOT_TAKEN`. The concurrent index acceptance and the preview control results remain separate requirements. [Index source and acceptance gap][s5-3]

## Ordered production release

Start this sequence after the outstanding proof closes for the exact candidate. [Proof evidence][s5-4] · [Migration receipt procedure][s5-3]

1. **David's production publish word.** David gives the standing final authorization after hosted proof and release evidence pass. This is David's single requested action at a ready verdict. The Netlify production maintainer verifies the recovery point and holds automatic deployment through the migration receipt step.
2. **Merge PR #160.** The authorized release maintainer confirms the reviewed candidate still matches the tested merge tree against `main`, merges the PR, and records the merge SHA. [Draft PR #160][pr]
3. **Apply the migrations and capture the production receipt.** The authorized production Supabase operator verifies the target project `voalfpxiyznnqfcqcymd` and the restore point, then applies the verified four-file migration set in order. The operator records provider responses, migration identifiers and checksums, ledger read-back, and the approved booking protection receipt. Once the approved concurrent index SQL and rollback are available, the operator follows the reviewed DROP and creation sequence. Run `CREATE UNIQUE INDEX CONCURRENTLY` as a standalone autocommit statement on a direct or session-mode connection. PostgreSQL prohibits it inside a transaction block. Read the index definition and validity back from the provider. [Migration package][sql] · [Concurrent index gap and procedure][s5-3]
4. **Deploy to production.** The Netlify production maintainer deploys the recorded merge after confirming the migration receipts and records the production deploy ID and serving source SHA.
5. **Set the production auto-decline window.** The release configuration operator verifies the active `rva-d10-expire-booking-requests` job and sets `private.scheduling_booking_policy.request_auto_decline_minutes` to the publish-time value chosen by David and Justyn from 30, 45, or 60 minutes. [Configuration and test evidence][s5-5]
6. **Perform and record post-release verification.** The release verification operator collects the five checks from their authorized performers.
   - **Founder configuration smoke check.** The founders verify their scheduling settings, availability, and call purpose views.
   - **One real booking path check.** The founders themselves complete a real booking and record the visible result.
   - **One request-mode booking and approval check.** An authorized booker and a founder record the pending request and host notification. The founder approves it and the pair confirms the calendar entry and follow-up.
   - **Double-booking rejection check.** The release verification operator and founders record the approved conflict scenario's rejection and verify a single surviving booking.
   - **Audit log check.** The authorized audit operator verifies the expected configuration event and actor.

## David list

**Publish the Codex environment allowlist.** [Exact S5-2 action][s5-2]

> 1. Open the ChatGPT Codex environment settings for the revitalizedacademy environment.
> 2. Open Public internet access.
> 3. In the field "Additional allowed domains" (the restricted HTTP custom host list), confirm these two entries are present, character for character: 6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app and 6b0dbeff3a693f25d01bec26--revitalizedacademy.netlify.app (note the double hyphen in each, between the hash and revitalizedacademy; and note the second host begins 6b0dbeff, with an e after the b: an entry spelled 6b0dbff3a693f25d01bec26--revitalizedacademy.netlify.app, if present, is the retired misspelling, returns 404, and does not satisfy this step).
> 4. Click Publish, not Save draft; a saved draft does not take effect.
> 5. Confirm the settings page shows the published state with both entries listed.
>
> A fresh probe from the engineer environment returning a status line instead of CONNECT 403, quoted, as the next round's first action.

[pr]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/160
[s5-1]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/2494f9a175699d9f3222cc509b52d24e4fc3999d/docs/engineering/scheduling-next5/s5-1-established.md
[s5-2]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/a1f2f589e4acc35d1c1f6e4a1f6f5a1c2c1546a9/docs/engineering/scheduling-next5/s5-2-hosted-booking-proof.md
[s5-3]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/bde0626dd89680db6a2ca6f31e8c7e8332a29b58/docs/engineering/scheduling-next5/s5-3-migration-receipt.md
[sql]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/bde0626dd89680db6a2ca6f31e8c7e8332a29b58/docs/engineering/scheduling-next5/s5-3-production-migration-set.md
[s5-4]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/2bcac3d1a61767560cec075ed547a01f2f6038ed/docs/engineering/scheduling-next5/s5-4-merge-readiness.md
[s5-5]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/9487dcbfd48c68650379927e3238252d6df6f1d6/docs/engineering/scheduling-next5/s5-5-booking-policy.md
[deploy]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b0de8fe8b8f006bc8804f55
[regression]: https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46515991598/job/142191594283
[assessment]: https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46515991609/job/142191599363
[rules]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/dfc729005e94b2665d1a5fa3d4d613b2dc9fb56c/supabase/migrations/20261130051859_round12_scheduling_rules.sql
[rules-down]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/dfc729005e94b2665d1a5fa3d4d613b2dc9fb56c/supabase/rollbacks/20261130051859_round12_scheduling_rules.sql
[calendar]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/dfc729005e94b2665d1a5fa3d4d613b2dc9fb56c/supabase/migrations/20261130051918_round12_calendar_and_project_tasks.sql
[calendar-down]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/dfc729005e94b2665d1a5fa3d4d613b2dc9fb56c/supabase/rollbacks/20261130051918_round12_calendar_and_project_tasks.sql
[d10]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/dfc729005e94b2665d1a5fa3d4d613b2dc9fb56c/supabase/migrations/20261130202000_d10_booking_policy.sql
[d10-down]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/dfc729005e94b2665d1a5fa3d4d613b2dc9fb56c/supabase/rollbacks/20261130202000_d10_booking_policy.sql
[team]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/dfc729005e94b2665d1a5fa3d4d613b2dc9fb56c/supabase/migrations/20261130211614_d10_team_scheduling_hosts.sql
[team-down]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/dfc729005e94b2665d1a5fa3d4d613b2dc9fb56c/supabase/rollbacks/20261130211614_d10_team_scheduling_hosts.sql
