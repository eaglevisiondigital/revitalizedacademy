# S13-1 · Scheduling Next13 establishment

**MODE L: NOT PRODUCTION READY**

## Next13 opening gate

MODE L, the gate still stands CLOSED and this round closes the non-hosted remainder.

S13-2 used GitHub for candidate identity, the Netlify provider control plane for exact-head publication, and the direct HOSTED PREVIEW route for the preview Supabase project. The designated HOSTED PREVIEW build marker requires an exact-head published deploy. S13-2 committed those reads first at `23d8a2e7ee14b2e5bd0683eebf6b47bf919cb4a4`. The provider returned these publication fields. [S13-2 gate record](https://github.com/eaglevisiondigital/revitalizedacademy/blob/23d8a2e7ee14b2e5bd0683eebf6b47bf919cb4a4/docs/engineering/scheduling-next13/s13-2-gate.md) · [Provider deploy](https://app.netlify.com/projects/revitalizedacademy/deploys/6b0e7d6e8dbb5c8f46eb8ffa)

```json
{
  "id": "6b0e7d6e8dbb5c8f46eb8ffa",
  "site_id": "ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06",
  "build_id": "6b0e7d6e8dbb5c8f46eb8ff8",
  "state": "error",
  "created_at": "2026-12-01T07:55:26.291Z",
  "updated_at": "2026-12-01T07:55:38.871Z",
  "error_message": "Failed during stage 'building site': Build script returned non-zero exit code: 2",
  "commit_ref": "93be693f7890cf553fb70293ca43dcef34361ead",
  "review_id": 160,
  "branch": "codex/rva-r12-6",
  "review_url": "https://github.com/eaglevisiondigital/revitalizedacademy/pull/160",
  "published_at": null,
  "context": "deploy-preview",
  "summary": {
    "status": "unavailable",
    "messages": []
  }
}
```

The provider receipt omits the build-variable binding field. Cloud Runtime reports the separate by-name binding `RVA_R12_PREVIEW_PUBLISHABLE_KEY` as `ready`. The prior Netlify by-name evidence and David’s existing item 11 follow below. The `/scheduling-build.json` request awaits the published exact-head deploy.

S13-2’s direct preview Supabase probe exited `56`.

```sh
curl -sS --max-time 20 -o /dev/null -w '%{http_code}\n' https://ferlxtisjxdvkjkgkqiy.supabase.co
```

```text
curl: (56) CONNECT tunnel failed, response 403
000
```

Managed Cloud Environment administration owns restoring and verifying the approved direct preview route. Preview Supabase administration owns the subsequent ledger, catalog, apply, scheduler and fixture receipts. The route blocker is separate from Netlify build publication.

The designated historical hostname’s provider lookup returned this identity.

```json
{
  "id": "6b0c1f0ebd18819b88c1e767",
  "review_id": 92,
  "commit_ref": "af1070f8b969960141b0183fce98e1b403f8b9b2",
  "links": {
    "permalink": "https://6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app",
    "alias": "https://deploy-preview-92--revitalizedacademy.netlify.app"
  }
}
```

Scheduling Release Engineering owns reconciling the approved immutable origin for PR #160 and its matching build marker, and recording both in the release package. [Historical provider receipt](https://app.netlify.com/projects/revitalizedacademy/deploys/6b0c1f0ebd18819b88c1e767)

## Next12 source access and live GitHub readback

The required surfaces were the original next12 Codex task, committed next12 handoff artifacts, GitHub branch refs and PR metadata. A direct read of the original task returned the following. [Original next12 Codex task](https://chatgpt.com/codex/tasks/6b0e96ef-8108-83ea-affb-54b01a87a034)

```sh
curl --silent --show-error --connect-timeout 8 --max-time 15 \
  --output '<scratch-file>' \
  --write-out 'http=%{http_code} connect=%{http_connect} exit=%{exitcode}\n' \
  https://chatgpt.com/codex/tasks/6b0e96ef-8108-83ea-affb-54b01a87a034
```

```text
http=403 connect=200 exit=0
Domain forbidden
```

The task submitter and DT hold the original next12 transcript, standalone final response, task-only handoff messages, exact finish time and duration, interim push readbacks and composer state at that task. The bundle supplies the reported 04:03 CST finish and its interim two-push and closing four-push counts. The six current refs establish remote state when read in next13. The original composer state and the separate prior preview-origin curl 403 wording remain unverified task-record items. The next12 committed gate records the conditional build-marker read and separately quotes its preview Supabase CONNECT 403. An unsent composer draft, if present at the next12 finish, has no standing as David’s word or gate evidence.

The live `git ls-remote origin 'refs/heads/main' 'refs/pull/160/head' 'refs/pull/160/merge' 'refs/heads/codex/rva-sn12-*'` read returned the following.

```text
620d74f103826b9ca97d6e7bea56cc75a79bc9c3	refs/heads/codex/rva-sn12-1
bf2a9e0243da91758f25eb1b49df58c75b726c2b	refs/heads/codex/rva-sn12-2
7c453ad845e21e6d75074579ae67104240e9c339	refs/heads/codex/rva-sn12-3
b81c280fa64e6932738a8cada5670229aff64a6f	refs/heads/codex/rva-sn12-4
65651ca605bfc2c8376bf756be7c315c04864f39	refs/heads/codex/rva-sn12-5
dedf5a59adb74759035ddb5ecf2eeb65ad9313b9	refs/heads/codex/rva-sn12-6
1c685b61afc511e24e4e410a9ade2608c8790c0c	refs/heads/main
93be693f7890cf553fb70293ca43dcef34361ead	refs/pull/160/head
18dcd66181b7578791d6327e08201fec1a2afe77	refs/pull/160/merge
```

All six next12 branches are present now. S12-6’s committed closing names all five sibling heads, each matching the live read. Its own current head `dedf5a59adb74759035ddb5ecf2eeb65ad9313b9` adds the verified draft PR readback to consolidation commit `de260d16d2f8caf6e57fab4a9896c82a8255e4fd`. The task’s interim push-count record is still with the task submitter and DT. [S12-6 consolidated evidence](https://github.com/eaglevisiondigital/revitalizedacademy/blob/dedf5a59adb74759035ddb5ecf2eeb65ad9313b9/docs/engineering/scheduling-next12/s12-6-consolidation.md)

The current GitHub connector pull request record returned these fields. The live `refs/heads/main` and GitHub-generated comparison ref establish the comparison base. The connector `base_sha` differs from live main, as already recorded in S12-4 and S12-6. [PR #160](https://github.com/eaglevisiondigital/revitalizedacademy/pull/160) · [S12-4 comparison](https://github.com/eaglevisiondigital/revitalizedacademy/blob/b81c280fa64e6932738a8cada5670229aff64a6f/docs/engineering/scheduling-next12/s12-4-merge-readiness.md#github-candidate)

```json
{
  "number": 160,
  "state": "open",
  "merged": false,
  "mergeable": true,
  "draft": true,
  "title": "R12-6 Scheduling release candidate and acceptance record",
  "base": "main",
  "base_sha": "79debed92925b920f9052d9c522a796bbf929223",
  "head": "codex/rva-r12-6",
  "head_sha": "93be693f7890cf553fb70293ca43dcef34361ead",
  "merge_commit_sha": "18dcd66181b7578791d6327e08201fec1a2afe77",
  "updated_at": "2026-12-01T10:01:40Z"
}
```

The connector returned 48,900 UTF-8 bytes in the live PR description. Its current Next12 section follows verbatim. S12-6’s previous independent readback recorded `body_match=true`, `old_bytes_preserved=true` and `body_sha256=447fd550230d9c4e7a76755f96ef5cc8f53626ed0b3e3d0fb438e588781f9362`. [Live PR description](https://github.com/eaglevisiondigital/revitalizedacademy/pull/160) · [S12-6 readback](https://github.com/eaglevisiondigital/revitalizedacademy/blob/dedf5a59adb74759035ddb5ecf2eeb65ad9313b9/docs/engineering/scheduling-next12/s12-6-consolidation.md#draft-pr-proof-record-readback)

> ### Scheduling Next Round 12 proof · MODE L
>
> **MODE L: NOT PRODUCTION READY**
>
> MODE L, the gate still stands CLOSED and this round closes the non-hosted remainder.
>
> **Hosted scheduling acceptance:** 0/18 carried and 0/24 total, all 24 steps unrun. The local remainder records **18 CLOSED LOCAL, 2 HOSTED-ONLY, 4 DIAGNOSED-AND-OWNED**.
>
> The exact draft head `93be693f7890cf553fb70293ca43dcef34361ead` is conflict-free against live `main` at `1c685b61afc511e24e4e410a9ade2608c8790c0c`. Fresh exact-head local checks returned 282 database, 124 focused frontend, 40 Edge, 20 assessment and 14 rollback passes, each with zero failures and skips. GitHub Actions regression `46602393204` and assessment `46602393299` both completed successfully. [Commands and output](https://github.com/eaglevisiondigital/revitalizedacademy/blob/b81c280fa64e6932738a8cada5670229aff64a6f/docs/engineering/scheduling-next12/s12-4-merge-readiness.md)
>
> The Netlify provider returned these publication fields for PR #160's exact head.
>
> ```json
> {
>   "id": "6b0e7d6e8dbb5c8f46eb8ffa",
>   "site_id": "ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06",
>   "build_id": "6b0e7d6e8dbb5c8f46eb8ff8",
>   "state": "error",
>   "published_at": null,
>   "review_id": 160,
>   "context": "deploy-preview",
>   "branch": "codex/rva-r12-6",
>   "commit_ref": "93be693f7890cf553fb70293ca43dcef34361ead",
>   "created_at": "2026-12-01T07:55:26.291Z",
>   "updated_at": "2026-12-01T07:55:38.871Z",
>   "error_message": "Failed during stage 'building site': Build script returned non-zero exit code: 2",
>   "summary": {"status":"unavailable","messages":[]},
>   "review_url": "https://github.com/eaglevisiondigital/revitalizedacademy/pull/160"
> }
> ```
>
> The GitHub Netlify check returned `failure` and the site showed the same latest deploy with `hasActiveDeploys:false`. Exact-head publication is required before reading `/scheduling-build.json`. Provider metadata ties the historical designated hostname to PR #92. Scheduling Release Engineering owns reconciling the approved exact-head origin and build marker. The site name-only filter returned `{"listed":38,"matches":[]}` and the team name-only lookup returned `No env var found matching key: RVA_R12_PREVIEW_PUBLISHABLE_KEY`. David's existing action-board item 11 holds the Netlify Builds / Deploy Previews binding and PR #160 preview rebuild. [Deploy record](https://app.netlify.com/projects/revitalizedacademy/deploys/6b0e7d6e8dbb5c8f46eb8ffa)
>
> The direct preview Supabase probe for `ferlxtisjxdvkjkgkqiy.supabase.co` exited 56.
>
> ```text
> curl: (56) CONNECT tunnel failed, response 403
> http_code=000
> http_connect=403
> ```
>
> Managed Cloud Environment administration owns restoring the direct preview route. The preview Supabase administrator then owns the provider migration receipts. The local booking exclusion returned `23P01`, preserved one booking and one reservation, and admitted both non-conflicting controls. The separate approved `public.appointments` index and rollback remain with the R12-2 and R12-5 migration owners. The local D10-A job verified the installed 45-minute value, fired at the due threshold and returned the booker to the original host's open slots. Preview fixture authorization, native app delivery and the approved closer roster remain owned gaps. The production migration package remains unapplied, and the November 26 production baseline remains locked.
>
> [All 24 local remainder rows](https://github.com/eaglevisiondigital/revitalizedacademy/blob/bf2a9e0243da91758f25eb1b49df58c75b726c2b/docs/engineering/scheduling-next12/s12-2-local-remainder.md) · [One-pass verification](https://github.com/eaglevisiondigital/revitalizedacademy/blob/bf2a9e0243da91758f25eb1b49df58c75b726c2b/docs/engineering/scheduling-next12/s12-2-one-pass-verification.md) · [Migration receipt](https://github.com/eaglevisiondigital/revitalizedacademy/blob/7c453ad845e21e6d75074579ae67104240e9c339/docs/engineering/scheduling-next12/s12-3-preview-migration-receipt.md) · [D10 policy rows](https://github.com/eaglevisiondigital/revitalizedacademy/blob/65651ca605bfc2c8376bf756be7c315c04864f39/docs/engineering/scheduling-next12/s12-5-d10-booking-policy.md) · [Consolidation](https://github.com/eaglevisiondigital/revitalizedacademy/blob/de260d16d2f8caf6e57fab4a9896c82a8255e4fd/docs/engineering/scheduling-next12/s12-6-consolidation.md) · [Release package](https://github.com/eaglevisiondigital/revitalizedacademy/blob/de260d16d2f8caf6e57fab4a9896c82a8255e4fd/docs/engineering/scheduling-next12/release-package.md)

## Next12 committed closing evidence

S12-6 opens with the following verdict and counts. [Consolidation](https://github.com/eaglevisiondigital/revitalizedacademy/blob/dedf5a59adb74759035ddb5ecf2eeb65ad9313b9/docs/engineering/scheduling-next12/s12-6-consolidation.md)

> **MODE L: NOT PRODUCTION READY**
>
> Hosted scheduling acceptance stands at **0/18 carried and 0/24 total**, with all 24 hosted steps unrun. The local and code-level remainder records **18 CLOSED LOCAL, 2 HOSTED-ONLY, 4 DIAGNOSED-AND-OWNED**. The one-pass package carries the canonical ordered run and its current prerequisites. [All 24 local remainder rows][local] · [One-pass verification][onepass] · [Release package](release-package.md)

### S12-1 establishment

The S12-1 committed handoff closes with the following working base and record owners. [Establishment](https://github.com/eaglevisiondigital/revitalizedacademy/blob/620d74f103826b9ca97d6e7bea56cc75a79bc9c3/docs/engineering/scheduling-next12/s12-1-establishment.md#starting-state-for-next12-handoffs)

> | Item | Established starting state and owner |
> | --- | --- |
> | Candidate and comparison | S12-2, S12-4 and S12-5 work against exact `93be693f7890cf553fb70293ca43dcef34361ead`. The remote comparison proves live main `1c685b61afc511e24e4e410a9ade2608c8790c0c` and the candidate are conflict-free. |
> | Publication and immutable origin | S12-2 and S12-4 start from Netlify `error` and `published_at:null` for the candidate. The historical designated origin is associated with a different PR. Scheduling Release Engineering owns the exact-head provider receipt and reconciliation of its immutable origin once publication succeeds. David owns action-board item 11 as quoted above. |
> | Preview schema and receipts | S12-3 starts with zero preview applies and zero provider receipts, nine prepared forward/rollback pairs and the named independent index gap. Managed Cloud Environment administration owns direct route restoration. Preview Supabase administration owns the subsequent hosted ledger, catalog, applies and controls. R12-2/R12-5 migration owners hold the approved index and rollback source or written reconciliation. |
> | Proof remainder | S12-2 carries the 24-step one-pass package and the prior 24-row local table. The preview fixture administrator owns approved identity and delivery-isolation readbacks. The exact-head publication and matching build receipt, preview route and native sender evidence govern hosted acceptance. |
> | D10 policy | S12-5 starts from the 13-row S11-5 policy with the locally installed 45-minute rule and per-window controls present. The native integration owner holds registrar, sender and receipt. Scheduling and authorized staff access administration own the approved closer roster. Task submitter and DT hold the exact interim next-ten-scheduling-days and prior 90-day task wording. |
> | Task record gaps | The task submitter and DT own providing the original Next11 transcript, exact final and per-handoff replies, exact task metadata, composer and approval-card evidence, and resolving the historical `bbc2a0ae` sweep value against the committed remote history. |

### S12-2 proof gate, remainder and one-pass package

The S12-2 opening record states its mode and quotes the following provider and direct-route evidence. [S12-2 gate](https://github.com/eaglevisiondigital/revitalizedacademy/blob/bf2a9e0243da91758f25eb1b49df58c75b726c2b/docs/engineering/scheduling-next12/s12-2-gate.md)

> **MODE L, the gate still stands CLOSED and this round closes the non-hosted remainder.**

```json
{
  "id": "6b0e7d6e8dbb5c8f46eb8ffa",
  "site_id": "ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06",
  "build_id": "6b0e7d6e8dbb5c8f46eb8ff8",
  "state": "error",
  "published_at": null,
  "review_id": 160,
  "context": "deploy-preview",
  "branch": "codex/rva-r12-6",
  "commit_ref": "93be693f7890cf553fb70293ca43dcef34361ead",
  "created_at": "2026-12-01T07:55:26.291Z",
  "updated_at": "2026-12-01T07:55:38.871Z",
  "error_message": "Failed during stage 'building site': Build script returned non-zero exit code: 2",
  "summary": {"status":"unavailable","messages":[]},
  "review_url": "https://github.com/eaglevisiondigital/revitalizedacademy/pull/160"
}
```

> The build-receipt request to `6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app/scheduling-build.json` was not run because the exact candidate is unpublished.

```text
curl: (56) CONNECT tunnel failed, response 403
http_code=000
http_connect=403
```

> The Managed Cloud Environment administrator owns restoring direct access to the exact preview Supabase route and verifying the enforced policy. This is a separate hosted blocker. Hosted acceptance stands at 0 of 18 carried steps and 0 of 24 total, all unrun.

S12-2’s complete prior remainder table follows verbatim. Its execution section identifies the fresh meeting-type run and the prior isolated-database runs A–F at the surfaces recorded there. [Remainder and command output](https://github.com/eaglevisiondigital/revitalizedacademy/blob/bf2a9e0243da91758f25eb1b49df58c75b726c2b/docs/engineering/scheduling-next12/s12-2-local-remainder.md)

> | # | Step | Local remainder | Evidence and any separate open prerequisite |
> | --- | --- | --- | --- |
> | 1 | Anonymous landing | HOSTED-ONLY | The package requires `/` and the supported sign-in entry. Its HTTPS response and rendered anonymous landing depend on publication. |
> | 2 | Founder sign-in | DIAGNOSED-AND-OWNED | Run A rendered setup as the local founder. The package identifies J's managed `/portal/` sign-in and lookup names. The designated preview fixture administrator owns the missing private Auth and role approval receipt. |
> | 3 | Save a fully configured purpose | CLOSED LOCAL | Run A persisted `"active":false,"description":"Synthetic scheduling acceptance","duration_minutes":30` with two eligible founders, `"bookable_by":["advocate"]`, three required participants, room/link, required prompt, a 60-minute reminder and a 1,440-minute Health Advocate follow-up. |
> | 4 | Weekly and dated opening controls | CLOSED LOCAL | Run A persisted weekly Chicago/cap 2/buffers 30 and 15/notice 60/horizon 14, and dated Los Angeles/cap 3/buffers 45 and 0/notice 120/horizon 16 through the actual founder form and RPC. |
> | 5 | E has a separate window | CLOSED LOCAL | Run A printed `Elle started with empty availability and saved a limited extra window.` Both founders' genuine preview availability appeared separately. |
> | 6 | Capability with no windows | CLOSED LOCAL | Run A's authenticated Health Advocate query for the capable founder before opening a window returned `{"data":[],"error":null}`. |
> | 7 | Advocate preview before activation | CLOSED LOCAL | Run A returned `556 slots and wrote zero purposes` in read-only preview. The Health Advocate catalog omitted the inactive purpose and included it after activation. |
> | 8 | Instant three-way call | CLOSED LOCAL | Run A's booking result for the engine's instant start was `"status":"scheduled"`. Run E records the normal Three-way call submission. |
> | 9 | Team Calendar entry | CLOSED LOCAL | Run A returned the same item ID as `"status":"scheduled"` on the host and booker calendars. Run C rendered the calendar item. |
> | 10 | Conflicting booking | DIAGNOSED-AND-OWNED | Run A returned `{"code":"23P01","message":"SLOT_TAKEN"}` and `"survivors":1`. Current S12-3 also returned `SQLSTATE 23P01, constraint scheduling_host_no_overlap` and `bookings 1, reservations 1, both proposed ids absent`, with another host and a touching range accepted. The Managed Cloud Environment administrator owns restoring the preview route for the applied receipt. The R12-2 and R12-5 migration owners hold any separately approved concurrent appointments-index DDL record. [S12-3 evidence](https://github.com/eaglevisiondigital/revitalizedacademy/blob/7c453ad845e21e6d75074579ae67104240e9c339/docs/engineering/scheduling-next12/s12-3-preview-migration-receipt.md) |
> | 11 | Booking follow-up in My Work | CLOSED LOCAL | Run A produced the booking-linked and booker-assigned `Record fixture next steps`. Run C rendered exactly `1 Booking follow-up`. |
> | 12 | Appointment board placement | CLOSED LOCAL | Run C reported `scheduled (1), one appointment-1 card` for both authorized local roles. |
> | 13 | Meet and Greet, Consultation and B control | CLOSED LOCAL | Run A created B's own scheduled record as the privacy control. Run B and this round's meeting-type run verified confirmed 15-minute Meet and Greet and 30-/45-minute consultations. |
> | 14 | Preserve existing booking during an edit | CLOSED LOCAL | Run A reported `The warning named Jordan SQL Fixture. Confirmation saved the availability change while preserving the booked time and status.` |
> | 15 | Audit entry | CLOSED LOCAL | Run A returned the real audit row under J's actor and the edited window ID with `"operation":"UPDATE","previous_start":"09:00:00","updated_start":"10:00:00"`. |
> | 16 | Permission scoping | CLOSED LOCAL | Run A's normal local calendar reads under fixture roles returned each actor's own rows: `advocateCalendar` and `peerCalendar` each had a different ID. The ordinary configuration read returned `42501` and the setup UI stayed hidden. |
> | 17 | Assigned task and combined My Work | CLOSED LOCAL | Run C rendered `1 Project task (Review project plan), 1 Booking follow-up (Prepare three-way call)` for the assignee. Run D exercised the two database sources. |
> | 18 | Meeting-type range and approved closer roster | DIAGNOSED-AND-OWNED | The current local run verified normal save, slot listing and booking for distinct coaching 30/60, Meet and Greet 15, consultation 30/45 and a configurable 50-minute private founder purpose. Preview Scheduling and authorized staff access administration own the missing approved preview roster and booker-relationship readbacks. |
> | 19 | Outside-opening request | CLOSED LOCAL | Run B's actual booking RPC returned `"mode":"request","before":{"status":"requested","calendar":0,"todos":0}`. Run E rendered a separate request confirmation. |
> | 20 | Both host notice channels | DIAGNOSED-AND-OWNED | Run B created an unread website notice and a queued `native` push job with the same host recipient. The current source read confirms notification/queue wiring and the native sender gap. The native app and push maintainer owns the approved preview-host registrar, actual sender integration and synthetic device delivery readback. |
> | 21 | Approval, calendar and follow-up | CLOSED LOCAL | Run B returned `"after":{"status":"scheduled","calendar":1,"todos":1},"approvalReplay":"same single calendar entry and follow-up"`. |
> | 22 | Equal-length prep boundary | CLOSED LOCAL | Run F rejected the inside start with `SLOT_TAKEN` for 30- and 60-minute preparation buffers and admitted the ordinary booking on each exact boundary. |
> | 23 | 45-minute auto-decline and return path | CLOSED LOCAL | Run F reported `private.scheduling_expire_requests(): 2026-12-01T12:44:59.000Z -> 0 (requested), 2026-12-01T12:45:00.000Z -> 1 (auto_declined), repeat -> 0` with configuration `45`. The booker notice said `Pick an available time in the host's open blocks.` Its filtered link rendered instant choices and the former request slot was released. |
> | 24 | Sign-out | HOSTED-ONLY | Run E re-observed signed-out content protection. The fixed package carries sign-out and the protected-route checks for each managed preview fixture. |

S12-2 defines the standing one-pass package as follows. The S12-2 continuation fixes the candidate at `93be693f7890cf553fb70293ca43dcef34361ead`, records the designated host, and pins the S11-2 canonical package at `c0622a645d2a51bd04ff4b03dbda03ea82787637`, SHA-256 `e586f2b5b97c0286401cb6d4299389e5183105f9f13f08731a9def801033f75d`. [Next12 continuation](https://github.com/eaglevisiondigital/revitalizedacademy/blob/bf2a9e0243da91758f25eb1b49df58c75b726c2b/docs/engineering/scheduling-next12/s12-2-one-pass-verification.md)

> **MODE L.** The [standing S11-2 package](https://github.com/eaglevisiondigital/revitalizedacademy/blob/c0622a645d2a51bd04ff4b03dbda03ea82787637/docs/engineering/scheduling-next11/s11-2-one-pass-verification.md) remains the runbook. Use its six start conditions, fixture and input table, 24 ordered action and evidence rows, and recording form with the dependency updates below. The exact candidate and bundle-designated gate hostname are unchanged. This package is prepared for a future hosted run.

> Scheduling Release Engineering owns the missing approved origin record for the published PR #160 candidate. The record belongs with the exact-head deploy receipt and matching build marker in the release package. Carry the bundle-designated hostname for the conditional gate check, and require approved exact-head binding before any hosted action.

### S12-3 migration receipt and pinned SQL

> **Hosted preview result.** Applies executed 0, provider receipts 0, ledger and catalog reads 0, database fixture runs 0. The Managed Cloud Environment administrator owns restoring the exact direct Supabase route. S12-2 step 10 has zero provider-backed evidence. Its fallback applies after exact-head publication: record a hosted application `SLOT_TAKEN` if observed and carry the index-backed portion as route-blocked with the same owner until S12-3's provider receipt closes.

~~~text
Candidate/main SQL diff: 9 forward additions, 9 rollback additions
Next10 package: 18/18 bodies match candidate Git blobs, including final newlines
Next11 package: 18/18 bodies match candidate Git blobs, including final newlines
Pinned R12-2 and R12-5 forward and rollback blobs: 4/4 exact bytes
Candidate package bodies containing the independent concurrent public.appointments index: 0/18
Next12 package: 18/18 bodies match candidate Git blobs, including final newlines
~~~

> The separate historic criterion is `CREATE UNIQUE INDEX CONCURRENTLY` on `public.appointments (start_at, client_id) WHERE deleted_at IS NULL`. The exact executable SQL has no approved source in the inspected refs. S11-3's closing remains:
>
> > **Named record gap:** the approved old index name, exact `DROP`, complete concurrent replacement SQL, migration filename or version, and paired rollback are absent from the inspected branches and packages. The R12-2 and R12-5 migration owners hold the source and must supply it or reconcile the separate index criterion with the shipped exclusion constraint. The evidence leaves open whether the underlying discrepancy originated in the record, in a file, or in packaging. The historical SF-2 catalog response `"configured_project_ref":null` and `"appointments":null,"appointment_indexes":[]` had no verified preview binding.
>
> The closing record belongs in an approved migration and paired rollback on the R12-2 or R12-5 line, or in the line's written reconciliation endorsed by those owners. [Prior source gap](https://github.com/eaglevisiondigital/revitalizedacademy/blob/a1022a1b40e5aa3c845a32ad813b9967ed50b41f/docs/engineering/scheduling-next11/s11-3-preview-migration-receipt.md#exact-forward-set-and-source-discrepancy)

> **Diagnosed-and-owned by Managed Cloud Environment administration.** Restore the approved direct HTTPS route to `ferlxtisjxdvkjkgkqiy.supabase.co`, publish the managed configuration and verify the enforced rule returns an origin response. The authorized preview Supabase administrator then confirms the exact preview project, checks its migration ledger and installed objects, applies only confirmed-unapplied versions one by one in [dependency order](s12-3-production-migration-set.md#apply-and-rollback-order), and returns one committed provider receipt per version. If SQL Editor applies a version without a ledger row, return the committed SQL result and the provider migration-history repair result. Resolve the approved index source with the migration owners for its phase. Execute any approved concurrent create in standalone autocommit and document the resulting catalog status. Perform the duplicate and non-conflicting controls in a rolled-back preview fixture transaction and retain the rejection SQLSTATE, index or constraint name, and post-conflict counts. [Standing preview receipt sequence](https://github.com/eaglevisiondigital/revitalizedacademy/blob/72ec7da0bb5fb8fa237a05ade67703c57b475869/docs/engineering/scheduling-next8/s8-3-preview-migration-receipt.md#standing-single-clearing-action) · [Supabase migration history repair](https://supabase.com/docs/reference/cli/supabase-migration-repair)

S12-6 records the isolated database fixture result as follows. [S12-3 receipt and local control output](https://github.com/eaglevisiondigital/revitalizedacademy/blob/7c453ad845e21e6d75074579ae67104240e9c339/docs/engineering/scheduling-next12/s12-3-preview-migration-receipt.md) · [SQL and rollback package](https://github.com/eaglevisiondigital/revitalizedacademy/blob/7c453ad845e21e6d75074579ae67104240e9c339/docs/engineering/scheduling-next12/s12-3-production-migration-set.md)

> On isolated PostgreSQL, the shipped `scheduling_host_no_overlap` GiST exclusion returned `SQLSTATE 23P01` for same-slot and one-minute overlap conflicts. The local fixture reported `bookings 1, reservations 1, both proposed ids absent` after rejection, accepted the same time for a different host and touching occupied ranges on the same host, and returned zero fixture rows after rollback. The separate approved `public.appointments` index DDL, rollback and sequencing remain a named record gap with R12-2 and R12-5 migration owners. The verified package's `18/18` and pinned originals' `4/4` byte matches stand alongside that gap. The production package remains unapplied. [Local proof and index gap][schema]

### S12-4 merge readiness, publication and owner action

> The live candidate is unpublished. The conditional build receipt read awaits publication on the tested head. S12-2's provider metadata also ties designated historical origin deploy `6b0c1f0ebd18819b88c1e767` to review `92`. Release Engineering owns recording the published, source-bound deploy and reconciling the designated host with that receipt. [Exact-head deploy](https://app.netlify.com/projects/revitalizedacademy/deploys/6b0e7d6e8dbb5c8f46eb8ffa)
>
> The fresh site-level filter returned `{"listed":38,"matches":[]}`. The round's team-level lookup returned `No env var found matching key: RVA_R12_PREVIEW_PUBLISHABLE_KEY`. The separate Codex runtime shows the by-name binding `ready`. The provider deploy receipt contains the build stage and exit number. The exact failed command and first exception are a build-transcript record gap held by the Netlify project maintainer for build `6b0e7d6e8dbb5c8f46eb8ff8`. The candidate's `netlify.toml` reads `command = "node scripts/build-scheduling-preview.cjs"` in `[context.deploy-preview]`. The preview branch of `scripts/staging/config.cjs` reads `supabaseKey:env.RVA_R12_PREVIEW_PUBLISHABLE_KEY` for that build. [Project environment](https://app.netlify.com/projects/revitalizedacademy/configuration/env) · [Candidate build config](https://github.com/eaglevisiondigital/revitalizedacademy/blob/93be693f7890cf553fb70293ca43dcef34361ead/netlify.toml)
>
> The Netlify build binding for the preview Supabase project's publishable key closes diagnosed-and-owned by David, action-board item 11, with steps delivered December 1, 2026. The packaged action is:
>
> > 1. Open the revitalizedacademy project in Netlify.
> > 2. Under Builds > Deploy Previews, add the variable named exactly RVA_R12_PREVIEW_PUBLISHABLE_KEY, with the same preview publishable key value David entered in the Codex environment.
> > 3. Rebuild the PR #160 deploy preview.
> > 4. The published deploy receipt, with a matching /scheduling-build.json at the candidate head, is the evidence the gate has lifted.

```json
{"id":"6b0de8fe8b8f006bc8804f55","build_id":"6b0de8fe8b8f006bc8804f53","review_id":160,"commit_ref":"dfc729005e94b2665d1a5fa3d4d613b2dc9fb56c","context":"deploy-preview","state":"error","published_at":null,"error_message":"Failed during stage 'building site': Build script returned non-zero exit code: 2"}
```

S12-6 quoted the exact-candidate run commands and results below. The historical check-count discrepancy is closed in the committed records. [S12-4 exact-candidate output](https://github.com/eaglevisiondigital/revitalizedacademy/blob/b81c280fa64e6932738a8cada5670229aff64a6f/docs/engineering/scheduling-next12/s12-4-merge-readiness.md#exact-candidate-suites) · [S12-6 consolidation](https://github.com/eaglevisiondigital/revitalizedacademy/blob/dedf5a59adb74759035ddb5ecf2eeb65ad9313b9/docs/engineering/scheduling-next12/s12-6-consolidation.md#candidate-and-local-check-output)

> | Exact-candidate LOCAL suite | Command | Quoted output |
> | --- | --- | --- |
> | Database | `RVA_TEST_PGHOST=127.0.0.1 RVA_TEST_PGPORT=25441 TZ=America/Chicago npm run test:backend` | `Restored live baseline + forward migrations into an empty local database.` `ℹ tests 282`, `ℹ pass 282`, `ℹ fail 0`, `ℹ skipped 0` |
> | Focused frontend | `TZ=America/Chicago npm run test:scheduling` | `ℹ tests 124`, `ℹ pass 124`, `ℹ fail 0`, `ℹ skipped 0` |
> | Edge | `deno test --allow-env --frozen --cached-only --config supabase/functions/deno.json tests/edge/` | `ok \| 40 passed \| 0 failed (561ms)`, zero ignored |
> | Assessment | `node --test tests/assessment-person.cjs` | `ℹ tests 20`, `ℹ pass 20`, `ℹ fail 0`, `ℹ skipped 0` |
> | Rollback | `RVA_TEST_PGHOST=127.0.0.1 RVA_TEST_PGPORT=25442 RVA_TEST_FILE=round12-scheduling-rules.test.cjs RVA_TEST_SCHEDULING_ROLLBACK=1 TZ=America/Chicago npm run test:backend` | `ℹ tests 14`, `ℹ pass 14`, `ℹ fail 0`, `ℹ skipped 0`, `✔ rollback in a populated local database archives Round 12 records and restores legacy configuration` |

> The exact-head GitHub Actions records returned `46602393204 Backend and public regression gate: completed, success` and `46602393299 Assessment regression checks: completed, success`. [Regression job][regression] · [Assessment job][assessment]

> S12-1 established Next11's `0/24` hosted close and the same `18/2/4` local remainder counts. The prior deadline evidence recorded `0 (requested)` at 44:59 and `1 (auto_declined)` at 45:00. The exact-source check count reconciliation is resolved. S12-2 re-read the canonical S11-2 one-pass file at `c0622a645d2a51bd04ff4b03dbda03ea82787637`, SHA-256 `e586f2b5b97c0286401cb6d4299389e5183105f9f13f08731a9def801033f75d`. It continued the same 24 rows and documented updated dependencies. [Next11 primary history and row-by-row starting policy][establishment] · [One-pass verification][onepass]

### S12-5 D10 policy

The 13 S12-5 policy rows below are quoted verbatim. [S12-5 policy and command output](https://github.com/eaglevisiondigital/revitalizedacademy/blob/65651ca605bfc2c8376bf756be7c315c04864f39/docs/engineering/scheduling-next12/s12-5-d10-booking-policy.md)

> | Element and required surface | Observed evidence and closing |
> | --- | --- |
> | 1a. Instant open blocks, first come first served. LOCAL DB. HOSTED PREVIEW 8–10. | **Closed locally on the carried finding.** The current fixture reported `D10 accepts the first instant booking inside a host open block`. It asserts mode `instant`, first booking `scheduled`, one Calendar item and one follow-up, and a second booking refused `SLOT_TAKEN`. S12-3 carries the migration and index finding. Hosted steps await the published candidate and preview DB route. |
> | 1b. Outside-hours requests land pending. LOCAL DB and UI. HOSTED PREVIEW 19. | **Closed locally.** `D10 request stays separate until its host approves, then generates one calendar entry and follow-up` asserts a free 14:00 outside-hours slot is `request`, starts `requested` and creates zero Calendar or follow-up records. The new timing test retains separately approved, due, late-approval and later-requested fixtures and verifies they stay separate until the assigned host or job resolves each. `request-mode selection and receipt stay distinct from a confirmed appointment` is the carried local UI behavior. Hosted slot and request proof remains gate-blocked. |
> | 2a. Host decision and booker status. LOCAL DB and UI. HOSTED PREVIEW 19–21. | **Closed locally with new idempotency and deadline controls.** The assigned host approved the control twice, leaving one Calendar item and one follow-up, and an approval at the deadline produced `auto_declined` with neither. The carried tests preserve `D10 manual decline returns the slot and creates no calendar entry or follow-up` and the host decision screen. Hosted approval and generated artifacts remain gate-blocked. |
> | 2b. Website and app native notification. LOCAL source and DB. HOSTED PREVIEW 20. | **Website notice and native queue closed locally, native sender and delivery diagnosed-and-owned.** The local test `D10 new request creates one private website notice and routes push only to the host’s registered device` checks recipient and queue routing. The committed S11-5 fixture report records an unread host notice, a host device job at `queued` with `attempt_count:0` and `sent_at:null`, and a second device job at `blocked` with `missing_push_token`. The exact source checks below locate the website poll, registration RPC and queue. The portal renders a host notice for a pending request and checks again every 30 seconds while the workspace is active. The native application registrar and delivery worker remain named gaps. The app/push integration maintainer owns supplying the authenticated app registrar, the approved provider and token protocol, linking the native sender to the queue, and recording the device receipt for the same request as the website notice. Both hosted delivery receipts remain gate-blocked. |
> | 2c. Manual 20–30-minute follow-up. LOCAL source. | **Closed as team practice.** The scoped source search below exits 1 with no matching lines. The request insert calls `private.scheduling_notify_request(booking,'scheduling_booking_request')`. Status outcomes use the host decision and scheduled expiry mechanisms. No scheduler rule initiates the booker's manual call or text. |
> | 3. D10-A 45-minute auto-decline and return to open slots. LOCAL installed configuration, job and return-path UI. HOSTED PREVIEW 23. | **Closed locally at the ruled value.** Installed `private.scheduling_booking_policy.request_auto_decline_minutes = 45` and accessor `private.scheduling_request_timeout() = 45`. The new controlled-clock test calls the installed `private.scheduling_expire_requests()` against independently created deadlines. It distinguishes requested, approved and expired records, checks the unchanged stored deadline and DB-clock decline timestamp, and verifies the same-host and purpose return link plus an instant slot. `expiry notification link opens the fresh booking page filtered to instant slots` and `request outcome links select the original purpose and host and show only instant slots` corroborate the local return path. Preview database administration owns confirming the managed cron registration and hosted firing and return path once the gate clears. |
> | 4. Coach oversight, host toggle and both founders' coach access. LOCAL DB and source. HOSTED PREVIEW 16. | **Closed locally on the carried finding.** The current local test reported `D10 rejects ineligible bookers at the coach RPC, honors the coach toggle, and allows both founders` and `D10 grants a client an allowed call after verified membership and a current coach assignment`. `private.scheduling_coach_bookers` selects only active coach assignments and active contacts/referral records. The active-assignment local fixture removes eligibility when ending the assignment. Coach RPC checks disable and re-enable scope and record the toggle in the audit, while both founder fixtures book the coach. Hosted access remains gate-blocked. |
> | 5. Equal-length prep default for every host. LOCAL SQL and DB. HOSTED PREVIEW 22. | **Closed locally on the S11-5 boundary proof.** The candidate's instant path uses `greatest(purpose.duration_minutes, coalesce(w.buffer_before_minutes,purpose.buffer_before_minutes))`; request uses `greatest(purpose.duration_minutes,purpose.buffer_before_minutes)`. S11-5's 30-minute instant fixture rejected the 10:15 overlap with `SLOT_TAKEN` and admitted 10:30 at the edge. Its 60-minute request fixture rejected 13:45 with `SLOT_TAKEN` and admitted 14:00 at the edge. The current exact app and SQL source match the prior exercised candidate and the local regression `D10 matching preparation blocks a 30-minute instant slot and a 60-minute request slot` completes the matching source check. Hosted boundary proof is gate-blocked. |
> | 6a. Editable meeting types. LOCAL DB and UI. HOSTED PREVIEW 18. | **Closed locally on the carried finding.** S11-5 ran scheduled bookings at coaching 30 and 60, Meet and Greet 15, consultation 30 and 45, and a founder-private custom 75 minutes. The local frontend re-observed `founder saves editable coaching, Meet and Greet, health consultation and private meeting templates as inactive purposes`. Forward migration `20261201075104_scheduling_meet_and_greet_default.sql` updates the untouched 20-minute historic seed to 15 and preserves staff-edited durations through the audit predicate. Hosted per-type receipts remain gate-blocked. |
> | 6b. Bookable closer population and narrowing control. LOCAL DB and source. HOSTED PREVIEW 18. | **Synthetic ability closed locally, actual roster diagnosed-and-owned.** `configured team host rosters can narrow across synthetic closer tiers` and `an explicitly provisioned Health Advocate can host without unrelated staff access` exercise synthetic senior advocate, manager and executive tiers with narrowing explicit grants. The per-host controls stay tied to authorization. Scheduling ownership and the authorized staff access administrator own supplying and configuring the signed-off actual closer role and permission roster, then recording preview behavior against it. |
> | 6c. Monday–Saturday typical week. LOCAL UI and configuration. HOSTED PREVIEW 4. | **Closed locally on the carried finding.** Current UI: `Justyn fixture previews and creates a purpose, saves Monday–Saturday windows and closes one date`. Weekly configuration orders day choices `[1, 2, 3, 4, 5, 6, 0]`; founder-selected windows drive actual days. Hosted weekly view remains gate-blocked. |
> | 7a. Weekly/date-specific time zone, max bookings, prep/after buffers, minimum notice, horizon and copy. LOCAL SQL, DB and UI. HOSTED PREVIEW 4–5. | **Closed locally at the candidate.** `93be693` carries the S10-5 controls in `20261201074308_scheduling_window_booking_controls.sql`, which persists limit fields on both rule and exception, resolves priority windows, and uses `private.scheduling_window_under_capacity` in slot listing and booking. Current output includes `window-specific timezone, buffers, and capacity agree in listing and booking and keep conflicts by name`, `weekly notices and horizons replace inherited limits without turning ineligible openings into requests` and `weekly and date-specific openings retain window limits, including zero, while closures omit them`. The exact interim statement about the next ten scheduling days has the named record gap below. Hosted per-window exercises remain gate-blocked. |
> | 7b. Full purpose fields, future-only changes, named conflicts, audit, and capability without active windows. LOCAL SQL, DB and UI. HOSTED PREVIEW 3–7 and 14–16. | **Closed locally on the carried design.** The founder form carries duration, eligible hosts and bookers, participants, format and link, preparation, reminders and follow-up fields. The window fixture asserts the affected booking's `person_name`, explicit acknowledgment, unchanged `scheduled` status, and `scheduling_config_audit` update. The empty-capability synthetic host lists `[]`. Current local UI: `named conflict warning blocks silent edits, supports cancel and requires confirmation of a new conflict` and `founder can clone, deactivate and reactivate data-backed purposes`. Hosted config, named conflict and audit proof remain gate-blocked. |

S12-5’s local execution records also identify the installed job, the clock control, the due threshold, preservation of approved requests and a later request that remained pending until its own deadline. [S12-5 local execution](https://github.com/eaglevisiondigital/revitalizedacademy/blob/65651ca605bfc2c8376bf756be7c315c04864f39/docs/engineering/scheduling-next12/s12-5-d10-booking-policy.md#local-execution-evidence)

> The branch regression calls the installed job against the same executable code and migration tree as PR #160, using PostgreSQL 17.10 on isolated loopback port 25445. The test manipulates only the PostgreSQL process clock through a fixture file and an isolated container-local `libfaketime` preload. The branch test verifies the database clock before each transition. It leaves the request expiry values written by the real booking RPC unchanged. The existing regression's direct due-date state-transition fixture contributes no clock-boundary evidence.

```text
ℹ private.scheduling_booking_policy.request_auto_decline_minutes = 45
✔ D10-A job distinguishes approved, due, and later requests at the 45-minute boundary (2917.146363ms)
ℹ config=45; submitted=2026-12-01T09:48:43.000Z; deadline=2026-12-01T10:33:43.000Z; job before=0; at deadline=1; at second deadline=1
ℹ job target=153e8bd8-11d8-4f9e-b212-30ce215957ff; late approval=auto_declined; approved control=scheduled (one Calendar item, one follow-up); later control=requested until 2026-12-01T10:33:44.000Z; return=/portal/scheduling.html?open=1&purpose=70bae8a4-1d71-405e-96f2-5da3c984d980&host=10520bd0-9715-4880-9888-503365fd30c1
```

### S12-6 consolidation and release package

The release package lives at `docs/engineering/scheduling-next12/release-package.md` on `dedf5a59adb74759035ddb5ecf2eeb65ad9313b9`. It carries the production switch-over as a separate step on David’s authorization. Its migration row and prior outstanding hosted prerequisites follow. [Release package](https://github.com/eaglevisiondigital/revitalizedacademy/blob/dedf5a59adb74759035ddb5ecf2eeb65ad9313b9/docs/engineering/scheduling-next12/release-package.md) · [Consolidation](https://github.com/eaglevisiondigital/revitalizedacademy/blob/dedf5a59adb74759035ddb5ecf2eeb65ad9313b9/docs/engineering/scheduling-next12/s12-6-consolidation.md)

> | Production migrations and rollbacks | Nine forward SQL files and nine paired rollbacks are prepared in dependency order and remain unapplied. All **18/18** files match candidate bytes, with **4/4** pinned original matches. R12-2/R12-5 migration owners own the separate approved `public.appointments` index, its paired rollback and ordering gap. [Full forward and rollback SQL][sql] · [Pinned source and gap][schema] |

> The four diagnosed-and-owned remainder rows cover preview authentication fixtures (step 2), the preview migration receipt and separate index source (step 10), the approved closer roster (step 18), and native app delivery (step 20). The preview fixture administrator owns the private Auth and role mappings and fixture readbacks. Scheduling with authorized staff administration owns the signed-off roster and permissions. The app/push maintainer owns the authenticated registrar, approved provider and sender, and device-side receipt. Steps 1 and 24 are hosted-only. [All 24 local remainder rows and owners][local]

> The production switch-over is packaged and unexecuted. Netlify's current locked production baseline remains deploy `6b08f18e7db6bef5873e5d1e`, published November 26, 2026 at 21:02 CST. [Release package](release-package.md) · [Production baseline][production]

## Next13 working base and ownership

| Item | Starting state and owner |
| --- | --- |
| Candidate | Draft PR #160 is at `93be693f7890cf553fb70293ca43dcef34361ead`. Live `main` is `1c685b61afc511e24e4e410a9ade2608c8790c0c`. The historical designated host is `6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app`. The provider ties it to PR #92. Scheduling Release Engineering owns the approved exact-head origin and matching build receipt. |
| Verification baseline | The starting proof is **0/18 carried and 0/24 total**, all 24 hosted steps unrun. The quoted 24-row table carries the **18 CLOSED LOCAL, 2 HOSTED-ONLY, 4 DIAGNOSED-AND-OWNED** starting states. The supported run sequence and evidence forms live in the S12-2 continuation and its pinned S11-2 source. |
| Preview schema | Zero provider applies, receipts, ledger reads, catalog reads and hosted fixture runs. Managed Cloud Environment administration owns restoration of the direct preview Supabase route and origin readback. Preview Supabase administration owns the subsequent migration, catalog, cron and fixture receipts. |
| SQL and pinned source | Nine forward and nine paired rollback files stand verified 18/18 with 4/4 pinned originals. The approved old index name, exact drop, concurrent replacement SQL, order and rollback are the separate named R12-2/R12-5 migration-owner record gap. The record belongs with an approved migration and paired rollback or the line’s endorsed written reconciliation. |
| Preview fixture | The preview fixture administrator owns private Auth and role approval, the empty-window baseline, synthetic client and auditor inputs, and fixture isolation readbacks in the approved private preview fixture store. Preview Scheduling and authorized staff access administration own the approved synthetic roster, relationships and availability there. |
| D10 runtime and policy | The 13 prior rows are the starting table. The installed request deadline is 45 minutes. The native app and push maintainer owns the registrar, provider sender and same-request device receipt in the native integration records. The prior exact next-ten-days and 90-day wording remains with the historical task submitter and DT. |
| Netlify transcript | The Netlify project maintainer owns the exact failed command and first exception in the provider build transcript for `6b0e7d6e8dbb5c8f46eb8ff8`. The exact-head provider receipt exposes the build stage and exit code. |
| Prior task primary record | The next12 standalone transcript, exact handoff replies, finish metadata, composer state, separate reported preview-host curl output, and interim versus closing push timing are the named gap with the task submitter and DT at the original Codex task. The six committed handoff records and live GitHub readbacks are accessible. |

### Existing David action-board item 11

The preview Supabase publishable-key binding and rebuild are David’s existing action. The approved closure remains the published exact-head receipt and matching build marker.

1. Open the revitalizedacademy project in Netlify.
2. Under Builds > Deploy Previews, add the variable named exactly RVA_R12_PREVIEW_PUBLISHABLE_KEY, with the same preview publishable key value David entered in the Codex environment.
3. Rebuild the PR #160 deploy preview.
4. The published deploy receipt, with a matching /scheduling-build.json at the candidate head, is the evidence the gate has lifted.

[pr]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/160
[establishment]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/620d74f103826b9ca97d6e7bea56cc75a79bc9c3/docs/engineering/scheduling-next12/s12-1-establishment.md
[gate]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/bf2a9e0243da91758f25eb1b49df58c75b726c2b/docs/engineering/scheduling-next12/s12-2-gate.md
[local]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/bf2a9e0243da91758f25eb1b49df58c75b726c2b/docs/engineering/scheduling-next12/s12-2-local-remainder.md
[onepass]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/bf2a9e0243da91758f25eb1b49df58c75b726c2b/docs/engineering/scheduling-next12/s12-2-one-pass-verification.md
[schema]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/7c453ad845e21e6d75074579ae67104240e9c339/docs/engineering/scheduling-next12/s12-3-preview-migration-receipt.md
[sql]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/7c453ad845e21e6d75074579ae67104240e9c339/docs/engineering/scheduling-next12/s12-3-production-migration-set.md
[checks]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/b81c280fa64e6932738a8cada5670229aff64a6f/docs/engineering/scheduling-next12/s12-4-merge-readiness.md
[policy]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/65651ca605bfc2c8376bf756be7c315c04864f39/docs/engineering/scheduling-next12/s12-5-d10-booking-policy.md
[deploy]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b0e7d6e8dbb5c8f46eb8ffa
[production]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b08f18e7db6bef5873e5d1e
[regression]: https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46602393204/job/142486620484
[assessment]: https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46602393299/job/142486621126
