# S17-6 Scheduling Next17 consolidation

**MODE L: NOT PRODUCTION READY**

The refreshed draft is conflict-free against current main and passed its five standing suites. The exact-head Netlify preview reports ready. Its immutable permalink refused direct CONNECT, so the current build marker and all 24 hosted steps remain unverified. Hosted accounting is **0/18 carried and 0/24 total**, with all 24 unrun. The LOCAL remainder is **18 CLOSED LOCAL, 2 HOSTED-ONLY, 4 DIAGNOSED-AND-OWNED**. [Draft PR][pr] · [Exact-head checks][candidate] · [Release package](release-package.md)

## Evidence surfaces and GitHub handoff heads

GitHub provides the branch, PR and Actions readbacks. Netlify provides deploy metadata for HOSTED PREVIEW and the locked PRODUCTION baseline. A direct HTTPS origin response supplies hosted behavior and the build marker. Local tests, source comparisons and packaging are LOCAL.

`git ls-remote origin 'refs/heads/codex/rva-sn17-*' refs/heads/main refs/pull/160/head` verified the following sources before consolidation. Main was `bb35770b986bfd8a01601103818adabda407f8ca`, and PR #160 was `a51a4f00c229375c6ad8835dae93aa49a1dcdc56`.

| Handoff branch | GitHub head | Evidence |
| --- | --- | --- |
| `codex/rva-sn17-1` | `772e352b8a6b2f4e383d48f6cfaa9adbe30d80eb` | All six Next16 branch refs matched DT's stated heads. The GitHub records quote the individual handoffs, Next16 gate, 24 local remainder rows, D10 policy rows, release package and check provenance. The standalone task transcript remains a named record gap. [Establishment][establishment] |
| `codex/rva-sn17-2` | `8ceea39dd11f51dd763ae3c35af8f6af60282026` | Opening and refreshed provider records, verbatim direct probes and MODE L. The 24-row local remainder and one-pass continuation pin the refreshed candidate and its current provider permalink. [Gate][gate] · [Remainder][remainder] · [One-pass verification][onepass] |
| `codex/rva-sn17-3` | `f33ac99072a12052e648c4dacb686cce00d5f2d0` | No hosted preview applies or receipts. Local comparison returned 18/18 byte-matched SQL bodies and 4/4 original pinned blobs. Local concurrency controls returned 5/0/0. [Migration receipt][migration] |
| `codex/rva-sn17-4` | `f83192d1dceb29b8ab086b49d2d15bfb7b1fc5c4` | Scoped refresh, live comparison, exact-head suites, current preview provider receipt, historical origin mismatch and locked production packaging gap. [Refresh and checks][candidate] |
| `codex/rva-sn17-5` | `b1a693d0cb46c35830b2fe503182330df3c3b60d` | Fourteen D10 policy rows, ruled 45-minute configuration and earlier local boundary receipts. Fresh copy differential reproduced on the refreshed PR and passed with the repair on the handoff branch. [Policy and copy evidence][policy] |

The Next16 standalone task request returned `HTTP 403 CONNECT 200`, `curl exit 0`, and `Domain forbidden`. The task submitter and DT own the exact standalone final reply, six individual replies, finish timing, complete David list and composer status. S17-1 supplies the GitHub-preserved counterparts. It resolved the check-count discrepancy for committed records by distinguishing independent Next12 and Next15 local executions on the same SHA from separate Actions runs. The task-only wording stays with the standalone record gap. [Next16 source quotes and gaps][establishment]

## Build gate and direct routes

The preview build-binding gate stands lifted on DT's recorded execution evidence, and the current exact-head preview permalink refused the direct verification probe.

MODE L, the hosted surface is NOT REACHABLE because the current Netlify preview permalink refused the direct connection with CONNECT 403 and returned HTTP 000.

S17-1 quotes DT's verified December 1, 07:04 CST execution record below. [Establishment][establishment] · [Opening deploy][opening]

> - David approved DT executing the Netlify step in his signed-in Chrome on 2026-12-01 at 06:57 CST (the publishable key is a public client key class, readable from Supabase; the value never entered chat, any report, any commit, or any PR text, and it never does).
> - RVA_R12_PREVIEW_PUBLISHABLE_KEY now exists in Netlify on the revitalizedacademy project, scoped to Builds, with its value in the Deploy Previews context only, taken from the Supabase preview branch ferlxtisjxdvkjkgkqiy (branch rva-affiliate-friday-20261124 of the production project). Its detail view confirms a value only under Deploy Previews; Production, Branch deploys, and Local development are empty.
> - PR #160's preview was rebuilt on that binding: deploy 6b0ec55d77d6525df715d7a1 at head 93be693 completed successfully on 2026-12-01 (build 07:02:25 to 07:02:41 CST), and its preview URL serves /scheduling-build.json = {"head":"93be693f7890cf553fb70293ca43dcef34361ead","projectRef":"ferlxtisjxdvkjkgkqiy"}: the head matches PR #160's candidate head and the projectRef matches the preview branch. The preview build picked up the new variable and the preview branch.
> - The Netlify project revitalizedacademy is connected to github.com/eaglevisiondigital/revitalizedacademy (established from Netlify's own record in the same session; the dfowler4232 spelling is not the deploy source and is never used). Auto publishing for production remains Locked; the deploy preview itself is served.
> - David's action board item id 11 is DONE on this evidence. The key item is CLOSED in this line.

The historical served marker was as follows.

```json
{"head":"93be693f7890cf553fb70293ca43dcef34361ead","projectRef":"ferlxtisjxdvkjkgkqiy"}
```

S17-2's opening Netlify Get Deploy fields were as follows. The direct opening marker request returned curl exit 56 and `connect=403 HTTP=000`. The current provider record exposes no binding field. [Opening command and verbatim output][gate]

```json
{"id":"6b0ec55d77d6525df715d7a1","state":"ready","updated_at":"2026-12-01T13:02:45.567Z","error_message":null,"commit_ref":"93be693f7890cf553fb70293ca43dcef34361ead","review_id":160,"branch":"codex/rva-r12-6","published_at":null,"context":"deploy-preview","links":{"permalink":"https://6b0ec55d77d6525df715d7a1--revitalizedacademy.netlify.app"}}
```

S17-1's independent direct probe of the opening immutable permalink returned this output at 07:51:34 CST. [Opening probe command and output][establishment]

```text
HTTP/1.1 403 Forbidden
content-length: 16
content-type: text/plain
date: Tue, 01 Dec 2026 13:51:34 GMT
server: envoy
connection: close

curl: (56) CONNECT tunnel failed, response 403

HTTP 000 CONNECT 403
curl exit 56
```

After the refresh, Netlify Get Deploy returned these fields for the current immutable permalink. GitHub reported `netlify/revitalizedacademy/deploy-preview: success`. The direct probe below returned zero marker bytes at the refreshed head. [Refreshed provider record][netlify] · [Exact-head checks][candidate]

```json
{"id":"6b0ed26456a14862ba9b02d2","state":"ready","updated_at":"2026-12-01T13:58:14.417Z","error_message":null,"commit_ref":"a51a4f00c229375c6ad8835dae93aa49a1dcdc56","review_id":160,"branch":"codex/rva-r12-6","published_at":null,"context":"deploy-preview","links":{"permalink":"https://6b0ed26456a14862ba9b02d2--revitalizedacademy.netlify.app"},"deploy_source":"api"}
```

```sh
curl --silent --show-error --max-time 15 --dump-header - --write-out '\nconnect=%{http_connect} HTTP=%{http_code}\n' 'https://6b0ed26456a14862ba9b02d2--revitalizedacademy.netlify.app/scheduling-build.json' 2>&1
```

```text
HTTP/1.1 403 Forbidden
content-length: 16
content-type: text/plain
date: Tue, 01 Dec 2026 13:58:23 GMT
server: envoy
connection: close

curl: (56) CONNECT tunnel failed, response 403

connect=403 HTTP=000
```

Curl exited 56. The direct preview Supabase check used the same command against `https://ferlxtisjxdvkjkgkqiy.supabase.co/rest/v1/`. It exited 56 and returned the following. The Managed Cloud Environment admin owns restoring the approved direct preview Supabase route and verifying an origin response. [Gate commands and outputs][gate] · [Receipt requirements][migration]

```text
HTTP/1.1 403 Forbidden
content-length: 16
content-type: text/plain
date: Tue, 01 Dec 2026 13:49:10 GMT
server: envoy
connection: close

curl: (56) CONNECT tunnel failed, response 403

connect=403 HTTP=000
```

The historical origin mismatch involved a provider record with `review_id:92` and `commit_ref:af1070f8b969960141b0183fce98e1b403f8b9b2`. S17-1 carries its closing: “Scheduling Release Engineering owns reconciling and recording the approved immutable origin and matching marker once the actual PR #160 candidate publishes.” The new provider record identifies review 160 and the refreshed head. Matching served JSON remains diagnosed-and-owned. [Origin comparison][establishment] · [Refreshed publication][candidate]

## Candidate readiness

The opening local comparison against `bb35770` exited 1 with conflicts in `.gitignore`, `portal/index.html` and `scripts/build-production-vitality.cjs`. S17-4 refreshed the scheduling patch from `93be693f7890cf553fb70293ca43dcef34361ead` onto `bb35770` in `a51a4f00c229375c6ad8835dae93aa49a1dcdc56`. GitHub returned `mergeable:true`, `draft:true`, `state:open`, `merged:false` and comparison `166e9967497c2b3d8e5a0310fc26feb8df69dd32`. Its tree `d1ee1c3b790718c024e886c3056d1dbeced9d897` matched the candidate exactly. Actions `46662027301` and `46662027263` returned `completed, success`. [Refresh and commands][candidate] · [Regression Action][regression] · [Assessment Action][assessment]

| Exact-head LOCAL suite | Pass / fail / skip |
| --- | --- |
| Database | 282 / 0 / 0 |
| Scheduling frontend | 124 / 0 / 0 |
| Edge | 40 / 0 / 0 |
| Assessment | 20 / 0 / 0 |
| Rollback rehearsal | 14 / 0 / 0 |

The draft proof record and green standing checks capture the conflict-free candidate's scoped readiness evidence. Production release still requires the hosted proof, preview receipt, copy repair integration and locked-baseline scheduling overlay. The local production guard returned `Error: RVA_LOCKED_STATIC_DIR is required.` The older scheduling release helper exited 1 at its prior ancestry check. Scheduling Release Engineering owns preparing and verifying the scoped overlay against the approved locked snapshot. [Build collision and owner][candidate] · [Release preconditions](release-package.md#production-switch-over-on-davids-word)

## Hosted proof and local remainder

The named HOSTED PREVIEW surface returned CONNECT 403. Hosted accounting is **0 pass / 24 fail (unrun) / 0 skip**. The per-step table records both rounds' LOCAL closing states, the evidence source, exact quotes and each open prerequisite. The updated one-pass package pins `a51a4f00c229375c6ad8835dae93aa49a1dcdc56` and `6b0ed26456a14862ba9b02d2--revitalizedacademy.netlify.app`, with 24 ordered actions and step 10's provider dependency. [All 24 rows and controls][remainder] · [One-pass verification][onepass]

| Step | Proof item | Next16 local close | Next17 local close | Hosted result |
| --- | --- | --- | --- | --- |
| 1 | Anonymous landing | HOSTED-ONLY | HOSTED-ONLY | FAIL — not run |
| 2 | Founder sign-in | DIAGNOSED-AND-OWNED | DIAGNOSED-AND-OWNED | FAIL — not run |
| 3 | Fully configured purpose | CLOSED LOCAL | CLOSED LOCAL | FAIL — not run |
| 4 | Weekly and dated opening controls | CLOSED LOCAL | CLOSED LOCAL | FAIL — not run |
| 5 | Separate founder window | CLOSED LOCAL | CLOSED LOCAL | FAIL — not run |
| 6 | Capability with no windows | CLOSED LOCAL | CLOSED LOCAL | FAIL — not run |
| 7 | Advocate preview before activation | CLOSED LOCAL | CLOSED LOCAL | FAIL — not run |
| 8 | Instant three-way call | CLOSED LOCAL | CLOSED LOCAL | FAIL — not run |
| 9 | Team Calendar entry | CLOSED LOCAL | CLOSED LOCAL | FAIL — not run |
| 10 | Duplicate-slot protection | DIAGNOSED-AND-OWNED | DIAGNOSED-AND-OWNED | FAIL — not run |
| 11 | Booking follow-up in My Work | CLOSED LOCAL | CLOSED LOCAL | FAIL — not run |
| 12 | Appointment board placement | CLOSED LOCAL | CLOSED LOCAL | FAIL — not run |
| 13 | Meet and Greet, Consultation and B control | CLOSED LOCAL | CLOSED LOCAL | FAIL — not run |
| 14 | Preserve and name existing booking during an edit | CLOSED LOCAL | CLOSED LOCAL | FAIL — not run |
| 15 | Audit entry | CLOSED LOCAL | CLOSED LOCAL | FAIL — not run |
| 16 | Permission scoping | CLOSED LOCAL | CLOSED LOCAL | FAIL — not run |
| 17 | Assigned task and combined My Work | CLOSED LOCAL | CLOSED LOCAL | FAIL — not run |
| 18 | Meeting types and approved closer roster | DIAGNOSED-AND-OWNED | DIAGNOSED-AND-OWNED | FAIL — not run |
| 19 | Outside-opening request | CLOSED LOCAL | CLOSED LOCAL | FAIL — not run |
| 20 | Both host notification channels | DIAGNOSED-AND-OWNED | DIAGNOSED-AND-OWNED | FAIL — not run |
| 21 | Approval, calendar and follow-up | CLOSED LOCAL | CLOSED LOCAL | FAIL — not run |
| 22 | Equal-length prep boundary | CLOSED LOCAL | CLOSED LOCAL | FAIL — not run |
| 23 | Timed D10-A expiry and return path | CLOSED LOCAL | CLOSED LOCAL | FAIL — not run |
| 24 | Sign-out | HOSTED-ONLY | HOSTED-ONLY | FAIL — not run |

The designated preview fixture administrator owns the approved exact-project Auth and seed receipts for the synthetic identities, including the no-windows baseline and isolation. Preview Scheduling and authorized staff access administration own the approved closer roster and relationships. The native app and push maintainer owns the registrar, approved native queue sender and paired synthetic device delivery receipt. Local website notice and native queue evidence are available. [Fixture and channel evidence][remainder] · [D10 policy][policy]

## Preview migration receipt and production SQL

S17-3 recorded zero preview applies, receipts, ledger or catalog reads and hosted database fixture runs. The nine-forward apply sequence and receipt form are prepared. The preview administrator owns the project binding, ledger, catalog, each approved apply and controlled booking receipts after the Managed Cloud Environment admin restores the direct route. The local fresh concurrency rehearsal waited on the conflicting transaction, returned `23P01` naming `scheduling_host_no_overlap`, accepted an adjacent booking and recorded controls `1|1|0|0|1`, with `5 pass / 0 fail / 0 skip`. [Prepared sequence and local controls][migration]

The ordered production forward SQL and paired rollbacks remain packaged and unapplied. The fresh comparison returned `18/18 SQL bodies match candidate Git blobs, including final newlines`, `4/4 exact bytes` for the original pinned SQL and `Candidate package bodies containing public.appointments: 0/18`. The SF-2 discrepancy remains the independently requested `public.appointments (start_at, client_id) WHERE deleted_at IS NULL` concurrent unique index and rollback. R12-2/R12-5 migration owners hold the approved DDL, ordering, rollback or a written reconciliation with the shipped reservation exclusion. [Full prepared SQL][sql] · [Pinned SQL gap][migration]

## D10 booking policy

S17-5 reissued all fourteen rows with their designated LOCAL and HOSTED PREVIEW surfaces. The exact release setting `private.scheduling_booking_policy.request_auto_decline_minutes` is `45`. The carried LOCAL installed job returned `12:44:59 -> 0 (requested), 12:45:00 -> 1 (auto_declined), repeat -> 0`. The notice read “Pick an available time in the host's open blocks.” Hosted timing and the resulting booking flow remain to be observed. Equal-length prep boundaries were carried with their isolated database outcomes. [Policy table, quotes and job configuration][policy]

| Element and designated surface | Quoted evidence and closing |
| --- | --- |
| 1a. Instant open blocks, first come first served. **LOCAL** isolated DB. **HOSTED PREVIEW** steps 8–10. | **Closed locally, carried.** S12-5's `D10 accepts the first instant booking inside a host open block` yielded `instant`, `scheduled`, one Calendar entry and one follow-up. The duplicate returned `SLOT_TAKEN`. S17-3 recorded the separate local contention proof and the route-blocked hosted index receipt. [S17-3 receipt](https://github.com/eaglevisiondigital/revitalizedacademy/tree/f82a5278fda6d148523f9815954e6ab6e9716378/docs/engineering/scheduling-next17) |
| 1b. Outside-hours request remains pending. **LOCAL** isolated DB and UI. **HOSTED PREVIEW** step 19. | **Closed locally, carried.** S12-2 run B recorded `"mode":"request","before":{"status":"requested","calendar":0,"todos":0}`. The UI check reported `request-mode selection and receipt stay distinct from a confirmed appointment`. |
| 2a. Host approval and booker state. **LOCAL** isolated DB and UI. **HOSTED PREVIEW** steps 19–21. | **Closed locally, carried.** Run B recorded `"after":{"status":"scheduled","calendar":1,"todos":1},"approvalReplay":"same single calendar entry and follow-up"`. S12-5 recorded `late approval=auto_declined`. Its manual decline released the slot with zero Calendar and follow-up rows. |
| 2b. Host website notification and native app push. **LOCAL** source and isolated DB. **HOSTED PREVIEW** step 20. | **Website and native queue closed locally, carried. Native delivery diagnosed-and-owned.** Run B recorded `website.status=unread`, `appPush.provider=native`, `appPush.status=queued`, and `noTokenDevice=missing_push_token`, with both channels addressed to the same host. The portal refreshes using `window.setInterval(refreshVisible, 30_000)`. The native app and push integration maintainer owns the authenticated app registrar, approved provider and token contract, queue sender, and delivered device receipt paired with that request's website notice. |
| 2c. Manual 20–30 minute follow-up. **LOCAL** source. | **Closed as team practice, carried.** The S12-5 and S15-5 source searches exited `1` with zero matches for `manual follow.?up\|20.?30.minute(s)?\|20 to 30 minute(s)?\|call or text`. The booking path calls `private.scheduling_notify_request(booking,'scheduling_booking_request')`. The system performs host decisions and scheduled expiry. |
| 3. D10-A at 45 minutes, with return to open availability. **LOCAL** forward configuration, installed-job fixture and UI. **HOSTED PREVIEW** step 23. | **Configuration and mechanism closed locally, carried.** The named setting `private.scheduling_booking_policy.request_auto_decline_minutes` and `private.scheduling_request_timeout()` both returned `45`. The installed `private.scheduling_expire_requests()` job returned `2026-12-01T12:44:59.000Z -> 0 (requested), 2026-12-01T12:45:00.000Z -> 1 (auto_declined), repeat -> 0` in run F. The notice said `Pick an available time in the host's open blocks.` The link selected that host and purpose's instant slots. Preview database administration owns a managed registration, timing and return-path receipt once its direct route is restored. |
| 4. Coach oversight, host toggle and both founders' access to any coach. **LOCAL** isolated DB and source. **HOSTED PREVIEW** step 16. | **Closed locally, carried.** S12-5 recorded `D10 rejects ineligible bookers at the coach RPC, honors the coach toggle, and allows both founders` and `D10 grants a client an allowed call after verified membership and a current coach assignment`. Ending the relationship revoked eligibility. The toggle left an audit event. |
| 5. Equal-length minimum prep buffer for every host. **LOCAL** SQL and isolated DB. **HOSTED PREVIEW** step 22. | **Closed locally, carried.** Run F and S11-5 rejected a 30-minute instant fixture at `10:15` with `SLOT_TAKEN` and accepted `10:30`. They rejected a 60-minute request fixture at `13:45` with `SLOT_TAKEN` and accepted `14:00`. The active window SQL uses `greatest(purpose.duration_minutes, coalesce(w.buffer_before_minutes,purpose.buffer_before_minutes))` for instant mode and `greatest(purpose.duration_minutes,purpose.buffer_before_minutes)` for requests. |
| 6a. Editable meeting types. **LOCAL** isolated DB and UI. **HOSTED PREVIEW** step 18. | **Closed locally, carried.** S12-2 recorded confirmed `coaching_30` at 30, `coaching_60` at 60, `meet_greet` at 15, `consult_short` at 30, `consult_long` at 45 and a founder-only custom `private_planning` at 50. `20261201075104_scheduling_meet_and_greet_default.sql` applies 15 minutes to the untouched seed and retains edited durations. |
| 6b. Bookable closers and increasing roster control up the chain. **LOCAL** synthetic isolated DB and source. **HOSTED PREVIEW** step 18. | **Synthetic capability closed locally, carried. Actual roster diagnosed-and-owned.** S12-5 recorded `configured team host rosters can narrow across synthetic closer tiers` and `an explicitly provisioned Health Advocate can host without unrelated staff access`. Scheduling ownership and the authorized staff access administrator own the actual closer roster and relationships, identity mapping, scoped permissions and approved preview read-back. |
| 6c. Typical Monday–Saturday availability. **LOCAL** UI and configuration. **HOSTED PREVIEW** step 4. | **Closed locally, carried.** S12-5 reported `Justyn fixture previews and creates a purpose, saves Monday–Saturday windows and closes one date`. The control orders weekdays `[1, 2, 3, 4, 5, 6, 0]`. A host's saved windows determine open days. |
| 7a. Per-window time zone, maximum bookings, buffers, minimum notice, horizon and copying. **LOCAL** SQL, isolated DB and founder form. **HOSTED PREVIEW** steps 4–5. | **Persisted controls closed locally, carried. Copy diagnosed-and-fixed on the handoff and diagnosed-and-owned for the refreshed candidate.** S12-5 recorded `window-specific timezone, buffers, and capacity agree in listing and booking and keep conflicts by name`, `weekly notices and horizons replace inherited limits without turning ineligible openings into requests`, and `weekly and date-specific openings retain window limits, including zero, while closures omit them`. See the availability copy evidence below. |
| 7b. Full purpose fields, future-only changes, named conflicts, audit and capability with no windows. **LOCAL** SQL, isolated DB and UI. **HOSTED PREVIEW** steps 3–7 and 14–16. | **Closed locally, carried.** S12-5 reported `named conflict warning blocks silent edits, supports cancel and requires confirmation of a new conflict` and `founder can clone, deactivate and reactivate data-backed purposes`. The fixture surfaced `person_name`, kept the booking `scheduled`, inserted `scheduling_config_audit` and returned `[]` with no windows. The purpose fields covered duration, eligible hosts, permitted bookers, participants, location or link, preparation, reminders and follow-up to-dos. |
| Recorded task assignment scope. **LOCAL** UI. **HOSTED PREVIEW** steps 11–12 and 17. | **Closed locally, carried.** S12-5 reported `booked appointment renders in calendar list and Scheduled board for authorized staff and advocate` and `owner assigns a board task; advocate sees both sources in My Work and moves assigned tasks`. |

The fresh exact-candidate availability-copy differential exited 1 at 0/1/0, using `America/Chicago` and ending at `14:45Z` where the Lord Howe fixture expected `Australia/Lord_Howe` and `15:15Z`. S17-5 port `d4b82d8bb00321b90414a25496168979a2352c1b` and regression `c820ed5aaa07a0ae6c195727502e3ca57ee946ba` passed 14/0/0 focused and 51/0/0 application policy checks on the handoff. Scheduling Release Engineering owns candidate integration, exact-head regression checks and hosted copy acceptance. [Copy differential and branch repair][policy]

## Draft PR description readback

The consolidation and release package first landed at `88a2ec1b56ed95a15aaa6fe7690bcf96bddb9dd5`. GitHub accepted the single Next17 proof insertion ahead of Next16. A separate `get_pr_info` read returned the 65,349-byte submitted body exactly. Removing the 1,312-byte insertion restored all 64,037 prior bytes. The PR remains an open, unmerged draft at the refreshed head. [Draft PR][pr]

```json
{"headingOccurrences":1,"bodyMatches":true,"historicalBodyMatches":true,"sectionImmediatelyBeforeNext16":true,"priorBodyBytes":64037,"addedProofBytes":1312,"updatedBodyBytes":65349,"keyValuePatternMatchesInAddedSection":0,"head":"a51a4f00c229375c6ad8835dae93aa49a1dcdc56","base":"main","baseSha":"bb35770b986bfd8a01601103818adabda407f8ca","mergeComparison":"166e9967497c2b3d8e5a0310fc26feb8df69dd32","draft":true,"state":"open","merged":false,"mergeable":true,"updated_at":"2026-12-01T14:08:18Z"}
```

The LOCAL records check counted 24 ordered hosted-unrun rows, including 18 CLOSED LOCAL, 2 HOSTED-ONLY and 4 DIAGNOSED-AND-OWNED, and 14 policy rows. `git diff --cached --check` exited 0 before the release artifacts were committed.

## David list

> In your Codex environment settings for the revitalizedacademy environment, add the current PR #160 preview host (`6b0ed26456a14862ba9b02d2--revitalizedacademy.netlify.app`) to the allowed domains, and Publish

The production switch-over remains a separately authorized step with open preconditions. [Release package](release-package.md#production-switch-over-on-davids-word)

[establishment]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/772e352b8a6b2f4e383d48f6cfaa9adbe30d80eb/docs/engineering/scheduling-next17/s17-1-establishment.md
[gate]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/8ceea39dd11f51dd763ae3c35af8f6af60282026/docs/engineering/scheduling-next17/s17-2-gate.md
[remainder]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/8ceea39dd11f51dd763ae3c35af8f6af60282026/docs/engineering/scheduling-next17/s17-2-local-remainder.md
[onepass]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/8ceea39dd11f51dd763ae3c35af8f6af60282026/docs/engineering/scheduling-next17/s17-2-one-pass-verification.md
[migration]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/f33ac99072a12052e648c4dacb686cce00d5f2d0/docs/engineering/scheduling-next17/s17-3-preview-migration-receipt.md
[candidate]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/f83192d1dceb29b8ab086b49d2d15bfb7b1fc5c4/docs/engineering/scheduling-next17/s17-4-merge-readiness.md
[policy]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/b1a693d0cb46c35830b2fe503182330df3c3b60d/docs/engineering/scheduling-next17/s17-5-d10-booking-policy.md
[sql]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/7c453ad845e21e6d75074579ae67104240e9c339/docs/engineering/scheduling-next12/s12-3-production-migration-set.md
[pr]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/160
[regression]: https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46662027301
[assessment]: https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46662027263
[netlify]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b0ed26456a14862ba9b02d2
[opening]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b0ec55d77d6525df715d7a1
