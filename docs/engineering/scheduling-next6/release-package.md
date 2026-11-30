# Scheduling Next Round 6 release package

**MODE B: NOT PRODUCTION READY**

Draft PR #160 closes at `c4cf9e2de0fdebdf7c96e09adf4dec761b48697a` against `main` at `79debed92925b920f9052d9c522a796bbf929223`. GitHub returned `draft: true`, `mergeable: true`, and zero conflicts. Both exact-candidate Actions workflows passed. The candidate Deploy Preview remains unpublished, hosted booking proof is at 0/18, and the preview migration receipt is open. [Draft PR #160][pr] · [Exact-head and preview evidence][s6-4]

## Verified handoffs

The listed heads matched the live GitHub refs read before consolidation.

| Handoff | Branch and verified head | Closing evidence |
| --- | --- | --- |
| S6-1 | `codex/rva-sn6-1` · `7ee846c60d165043ad101407c6d24f3bf8b7cda1` | Established all six Round 5 branch records and the opening candidate. The S5-1 prefix is `2494f9a1`. The Round 5 Codex task route displayed `Domain forbidden`. The task submitter and courier sweep owner hold the exact reply and task-level timing. [Establishment record][s6-1] |
| S6-2 | `codex/rva-sn6-2` · `384feb63a3eaa30d52c8ee77cd86ba16f6ee085e` | “MODE B, hosted work CANNOT run now.” Each of the three opening transports returned `HTTP/1.1 403 Forbidden` and `curl: (56) CONNECT tunnel failed, response 403`. The workflow ran 0 of 18 hosted steps. [Probe and owner action][s6-2] · [One-pass verification package][one-pass] |
| S6-3 | `codex/rva-sn6-3` · `db32760575189a08b1c9758a03c299ff4fdfa8b3` | Preview discovery returned `{"projects_returned":12,"exact_preview_ref_present":false}`. Provider receipts remain with the holder of working preview Supabase access. Full SQL and paired rollbacks are pinned. [Receipt and exact clearing action][s6-3] · [SQL package][sql] |
| S6-4 | `codex/rva-sn6-4` · `4fa8e15c64a154f587e1ca589471ed645bc62fbb` | Both exact-head GitHub workflows report `conclusion: success`. Netlify returned `state: error` and `published_at: null` for the revised candidate. The updated draft proof text matched its full-body read-back. [CI, deploy and PR evidence][s6-4] |
| S6-5 | `codex/rva-sn6-5` · `f0a950ef0af8472b977a80b90645d9de960885ab` | The standalone session change preserves the server-authorized host controls. Local focused tests returned `ℹ pass 120` and `ℹ fail 0`. The D10 table carries separate managed, native-device, and provisioning gaps. [Local proof and policy table][s6-5] |

The frozen Edge tests and the database, focused frontend, and assessment runs checked out merge ref `96a88a120a5c3ee0125657848856547233189fd3`, whose tree matched the candidate. [GitHub regression job][regression] · [GitHub assessment job][assessment]

```text
Backend and public regression gate 46523220015, job 142217279269: status: completed, conclusion: success
Focused frontend: ℹ pass 120, ℹ fail 0, ℹ skipped 0
Database: ℹ pass 277, ℹ fail 0, ℹ skipped 0
Edge: ok | 40 passed | 0 failed (104ms)
Assessment regression checks 46523219757, job 142217277846: status: completed, conclusion: success
Assessment: # pass 20, # fail 0, # skipped 0
```

The Round 12 frontend run selected `tests/*.cjs` and recorded 540 passes and 27 skips. Round 4 used the 12-file focused suite at 118 passes and added eight D10 database cases to the earlier 266. Round 5 added three database cases and one frontend case, reaching 277 and 119, and added the thirteenth rollback case. The current standalone host regression increased focused frontend to 120. The exact-head database, Edge, and assessment counts equal Round 5. The separately recorded populated rollback still has `ℹ pass 13` and `ℹ fail 0`. The database and rollback inputs are unchanged in the current patch. [Round 5 establishment][s6-1] · [Suite reconciliation][s6-4] · [Rollback evidence][s5-5]

## Closing proof and owners

| Item | Evidence, state, and owner |
| --- | --- |
| Hosted booking proof | OPEN at 0/18. The scheduling engineer owns the one-pass hosted run and the D10 hosted checks after the exact-candidate preview is published, reachable, and fixture-ready. That run includes verification of actual per-window controls in step 4. The current form places booking cap, buffers, notice, and horizon under Call purposes. The preview fixture administrator owns the private fixture and safe notification prerequisites. [Probe][s6-2] · [One-pass package][one-pass] |
| Preview migration receipt | OPEN. `{"projects_returned":12,"exact_preview_ref_present":false}` leaves apply and ledger responses, index validity, and live double-booking controls with the holder of working Supabase access to `ferlxtisjxdvkjkgkqiy`. The R12-2 and R12-5 migration owners hold the approved concurrent index and rollback source gap. [Receipt and standing clearing action][s6-3] |
| PR #160 merge-ready acceptance | OPEN on its exact-candidate preview. Deploy `6b0df2c967179585fa087737` returned `Failed during stage 'building site': Build script returned non-zero exit code: 2` and `published_at: null`. The Netlify project maintainer owns capturing the first exception, supplying the approved `RVA_R12_PREVIEW_PUBLISHABLE_KEY` in Deploy Preview Builds, and returning a successful provider publication and candidate build manifest. The missing binding is a proven configuration blocker. The first provider exception remains a named gap independent of the Codex allowlist response. [Deploy evidence][s6-4] · [Exact-head deploy][deploy] |
| Environment allowlist | OPEN. The effective report returned `"allowed_hosts": []` and each opening probe was denied at CONNECT. David owns the exact Publish action below. The engineer owns the fresh probe, including verifying reachability to the published candidate and preview backend for hosted acceptance. [Probe and owner action][s6-2] |
| D10 policy completeness | OPEN on native device delivery with the native app and push integration maintainer, authoritative closer identity and tier configuration with the scheduling owner and authorized staff access administrator, and the preview scheduler registration and firing receipt with the preview Supabase access holder. David and Justyn own the production timeout value. [Full policy and hosted evidence][s6-5] |
| Edge suite residual | CLOSED in exact-candidate CI. Frozen all-functions type check reports `conclusion: success`, and the frozen suite reports `ok \| 40 passed \| 0 failed (104ms)`. The Codex networking administrator holds the separate historical local JSR manifest access gap. [Exact test job][regression] · [Historical record][s6-1] |
| R12 seeded purpose edit and ambiguous SQL residual | Behavior CLOSED. The original fixture edited the seeded `three_way_call` and preserved its ID. Its evidence reads `✔ Both founders and authorized admin can configure, with host ownership and matching audit actors (118.79303ms)`. The current database job returned `ℹ pass 277` and `ℹ fail 0`. The R12-2 and R12-6 owners hold the original first-run evidence and issue-level remediation record. [Historical evidence][s6-1] · [Exact test job][regression] |
| R12 blank form defaults and database validation residual | Behavior CLOSED. The exact merge-ref log returned `✔ a minimal purpose and default reminder follow database field constraints (250.085703ms)` and `✔ founder scheduling screen persists synthetic setup with the actual scheduling RPCs (1228.121214ms)`. The R12-3 and R12-6 owners hold the original first-run failure logs. [Exact test job][regression] · [Historical evidence][s6-1] |

The opening requests at 3:59:25 p.m. CST on November 30, 2026 produced these transport responses. The `403` came from CONNECT. [First-action probe][s6-2]

```text
6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app
HTTP/1.1 403 Forbidden
curl: (56) CONNECT tunnel failed, response 403
6b0dbeff3a693f25d01bec26--revitalizedacademy.netlify.app
HTTP/1.1 403 Forbidden
curl: (56) CONNECT tunnel failed, response 403
ferlxtisjxdvkjkgkqiy.supabase.co
HTTP/1.1 403 Forbidden
curl: (56) CONNECT tunnel failed, response 403
```

## D10 closing policy-completeness table

The S6-5 closing table is reproduced below. It records the host-control repair and local proof, with hosted checks pending. [Verification, build, and proof outputs][s6-5]

S5-5's meeting-type proof returned `✔ founder saves editable coaching, Meet and Greet, health consultation and private meeting templates as inactive purposes (456.53025ms)` and `✔ configured Meet and Greet and consultation lengths carry through slots and confirmed bookings (969.298535ms)`. [Policy and test source][s5-5]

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

## Verified production migration set

The two Round 12 forwards form the pinned preview receipt pair. The D10 policy and team-host forwards follow as dependencies of the final candidate. The files below link to the full SQL at that candidate, with the paired rollbacks. [S6-3 SQL and rollback package][sql] · [S5-5 team-host evidence][s5-5]

| Apply order | Scope | Forward SQL | Paired rollback |
| --- | --- | --- | --- |
| 1 | Round 12 scheduling rules | [`20261130051859_round12_scheduling_rules.sql`](https://github.com/eaglevisiondigital/revitalizedacademy/blob/c4cf9e2de0fdebdf7c96e09adf4dec761b48697a/supabase/migrations/20261130051859_round12_scheduling_rules.sql) | [Paired SQL](https://github.com/eaglevisiondigital/revitalizedacademy/blob/c4cf9e2de0fdebdf7c96e09adf4dec761b48697a/supabase/rollbacks/20261130051859_round12_scheduling_rules.sql) |
| 2 | Round 12 calendar and project tasks | [`20261130051918_round12_calendar_and_project_tasks.sql`](https://github.com/eaglevisiondigital/revitalizedacademy/blob/c4cf9e2de0fdebdf7c96e09adf4dec761b48697a/supabase/migrations/20261130051918_round12_calendar_and_project_tasks.sql) | [Paired SQL](https://github.com/eaglevisiondigital/revitalizedacademy/blob/c4cf9e2de0fdebdf7c96e09adf4dec761b48697a/supabase/rollbacks/20261130051918_round12_calendar_and_project_tasks.sql) |
| 3 | D10 booking policy | [`20261130202000_d10_booking_policy.sql`](https://github.com/eaglevisiondigital/revitalizedacademy/blob/c4cf9e2de0fdebdf7c96e09adf4dec761b48697a/supabase/migrations/20261130202000_d10_booking_policy.sql) | [Paired SQL](https://github.com/eaglevisiondigital/revitalizedacademy/blob/c4cf9e2de0fdebdf7c96e09adf4dec761b48697a/supabase/rollbacks/20261130202000_d10_booking_policy.sql) |
| 4 | D10 team scheduling hosts | [`20261130211614_d10_team_scheduling_hosts.sql`](https://github.com/eaglevisiondigital/revitalizedacademy/blob/c4cf9e2de0fdebdf7c96e09adf4dec761b48697a/supabase/migrations/20261130211614_d10_team_scheduling_hosts.sql) | [Paired SQL](https://github.com/eaglevisiondigital/revitalizedacademy/blob/c4cf9e2de0fdebdf7c96e09adf4dec761b48697a/supabase/rollbacks/20261130211614_d10_team_scheduling_hosts.sql) |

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

The approved replacement for the separately chartered concurrent unique index on `public.appointments (start_at, client_id) WHERE deleted_at IS NULL` remains a source gap. The R12-2 and R12-5 migration owners own establishing the approved file and version, existing index name, complete forward SQL, order, and paired rollback. The pinned rules migration implements `scheduling_host_no_overlap`, which is a GiST exclusion constraint for overlapping host reservations. The appointments index still needs its approved source and provider confirmation. [Index source and acceptance gap][s6-3]

For an authorized rollback of the verified set, restore the compatible frontend and verify the recovery point. Apply the team-host, D10 policy, calendar and task, and scheduling rules rollbacks in reverse release order. Verify retained records and restored scheduling behavior. The populated rehearsal included `✔ team scheduling rollback refuses to erase an active explicit booker policy (3.342289ms)`. [Rollback SQL][sql] · [Separate team-host rollback proof][s5-5]

## Ordered production release

This procedure is gated on closing the outstanding proof for the exact candidate. [Closing proof][s6-4]

1. **David's production publish word.** David gives the standing final authorization once the hosted proof and release evidence pass. This is his one release authorization when the candidate is ready. The Netlify production maintainer verifies the recovery point and holds automatic deployment through the migration receipt step.
2. **Merge PR #160.** The authorized release maintainer verifies the reviewed candidate still matches the tested merge tree against `main`, merges the PR, and records the merge SHA. [Draft PR #160][pr]
3. **Apply migrations and capture the production receipt.** The authorized production Supabase operator verifies project `voalfpxiyznnqfcqcymd` and its restore point, applies the verified migration set in documented order, and records provider responses, migration identifiers and checksums, ledger read-back, and the approved booking protection receipt. Once the approved index source and rollback are available, the operator follows the reviewed DROP and creation sequence on an authorized direct or session-mode PostgreSQL connection. Execute `CREATE UNIQUE INDEX CONCURRENTLY` as a standalone autocommit statement outside any transaction block. Read back definition and validity before registering the associated migration version. [Migration SQL][sql] · [Concurrent index handling][s6-3]
4. **Deploy to production.** The Netlify production maintainer deploys the recorded merge after confirming migration receipts and records the production deploy ID and serving source SHA.
5. **Set the production auto-decline window.** The release configuration operator verifies the active `rva-d10-expire-booking-requests` job and sets `private.scheduling_booking_policy.request_auto_decline_minutes` to the publish-time value chosen by David and Justyn from 30, 45, or 60 minutes. [Policy configuration evidence][s6-5]
6. **Perform and record post-release verification.** The release verification operator collects the five results.
   - **Founder configuration smoke check.** The founders verify scheduling settings, availability, and call purpose views.
   - **One real booking path check.** The founders themselves complete a real booking and record the visible result.
   - **One request-mode booking and approval check.** An authorized booker and a founder record the pending request and host notification. The founder approves it. Both confirm the calendar entry and follow-up.
   - **Double-booking rejection check.** The release verification operator and founders record rejection of the approved conflict scenario and confirm a single surviving booking.
   - **Audit log check.** The authorized audit operator verifies the expected configuration event and actor.

## David list

**OPEN · Publish the Codex environment allowlist.** [Exact S6-2 action][s6-2]

> 1. Open the ChatGPT Codex environment settings for the revitalizedacademy environment.
> 2. Open Public internet access.
> 3. In the field "Additional allowed domains" (the restricted HTTP custom host list), confirm these two entries are present, character for character: 6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app and 6b0dbeff3a693f25d01bec26--revitalizedacademy.netlify.app (note the double hyphen in each, between the hash and revitalizedacademy; and note the second host begins 6b0dbeff, with an e after the b: an entry spelled 6b0dbff3a693f25d01bec26--revitalizedacademy.netlify.app, if present, is the retired misspelling, returns 404, and does not satisfy this step).
> 4. Click Publish, not Save draft; a saved draft does not take effect.
> 5. Confirm the settings page shows the published state with both entries listed.
>
> A fresh probe from the engineer environment returning a status line instead of CONNECT 403, quoted, as the next round's first action.

**OPEN · Set the production auto-decline timeout.** David and Justyn own the choice of **30, 45, or 60 minutes** for the production value of `private.scheduling_booking_policy.request_auto_decline_minutes`. The configuration value is owed at publish time and remains unset. [D10 closing table][s6-5]

David approved this build on November 29, 2026 at 11:11 p.m. CST. David relayed Justyn's D10 booking policy ruling on November 30, 2026. The policy is decided and its exact timeout remains the configuration choice above. Justyn's scheduling inputs received on November 30 stand as his business input. The allowlist Publish is a configuration action in David's environment. Production release authorization remains the final step after hosted proof. [Round 5 establishment][s6-1] · [Policy evidence][s6-5]

[pr]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/160
[s6-1]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/7ee846c60d165043ad101407c6d24f3bf8b7cda1/docs/engineering/scheduling-next6/s6-1-establishment.md
[s6-2]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/384feb63a3eaa30d52c8ee77cd86ba16f6ee085e/docs/engineering/scheduling-next6/s6-2-hosted-booking-proof.md
[one-pass]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/384feb63a3eaa30d52c8ee77cd86ba16f6ee085e/docs/engineering/scheduling-next6/s6-2-one-pass-hosted-verification.md
[s6-3]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/db32760575189a08b1c9758a03c299ff4fdfa8b3/docs/engineering/scheduling-next6/s6-3-preview-migration-receipt.md
[sql]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/db32760575189a08b1c9758a03c299ff4fdfa8b3/docs/engineering/scheduling-next6/s6-3-production-migration-set.md
[s6-4]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/4fa8e15c64a154f587e1ca589471ed645bc62fbb/docs/engineering/scheduling-next6/s6-4-merge-readiness.md
[s6-5]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/f0a950ef0af8472b977a80b90645d9de960885ab/docs/engineering/scheduling-next6/s6-5-d10-booking-policy.md
[s5-5]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/9487dcbfd48c68650379927e3238252d6df6f1d6/docs/engineering/scheduling-next5/s5-5-booking-policy.md
[regression]: https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46523220015/job/142217279269
[assessment]: https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46523219757/job/142217277846
[deploy]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b0df2c967179585fa087737
