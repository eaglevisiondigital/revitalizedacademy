# Scheduling Next Round 12 consolidation

**MODE L: NOT PRODUCTION READY**

Hosted scheduling acceptance stands at **0/18 carried and 0/24 total**, with all 24 hosted steps unrun. The local and code-level remainder records **18 CLOSED LOCAL, 2 HOSTED-ONLY, 4 DIAGNOSED-AND-OWNED**. The one-pass package carries the canonical ordered run and its current prerequisites. [All 24 local remainder rows][local] · [One-pass verification][onepass] · [Release package](release-package.md)

## Opening gate

MODE L, the gate still stands CLOSED and this round closes the non-hosted remainder.

The required surfaces were GitHub for the exact PR head, Netlify provider metadata for publication, and the direct preview Supabase route. The designated preview origin's build receipt requires exact-head publication. The exact-head GitHub combined status returned the following. [Opening gate][gate] · [Netlify deploy][deploy]

```json
{"statuses":[{"context":"netlify/revitalizedacademy/deploy-preview","state":"failure","target_url":"https://app.netlify.com/projects/revitalizedacademy/deploys/6b0e7d6e8dbb5c8f46eb8ffa"}]}
```

The Netlify project-scoped deploy lookup returned these fields.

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

The project listing identifies the same deploy as latest with `"hasActiveDeploys":false`. The Netlify site variable name-only filter returned `{"listed":38,"matches":[]}` and the team lookup returned `No env var found matching key: RVA_R12_PREVIEW_PUBLISHABLE_KEY`. The separate Cloud runtime by-name binding returned `ready`. The Netlify project maintainer owns the exact failed command and first exception in build `6b0e7d6e8dbb5c8f46eb8ff8`. The scoped historical read for `dfc7290` returned deploy `6b0de8fe8b8f006bc8804f55`, `state:error`, `published_at:null`, and the same build-stage exit 2. [Publication and binding evidence][checks]

The conditional read of `/scheduling-build.json` awaits an exact-head published preview. Netlify identifies the immutable deploy at the bundle's designated hostname with PR #92, commit `af1070f8b969960141b0183fce98e1b403f8b9b2`. Scheduling Release Engineering owns reconciling and recording the approved immutable origin and matching marker once the actual PR #160 candidate publishes. [Exact-head origin record gap][onepass]

S12-2 ran the direct HOSTED PREVIEW transport probe against `https://ferlxtisjxdvkjkgkqiy.supabase.co`, exit `56`. [Opening gate][gate]

```text
curl: (56) CONNECT tunnel failed, response 403
http_code=000
http_connect=403
```

Managed Cloud Environment administration owns restoring the exact direct route, publishing the managed configuration and verifying an origin response. The authorized preview Supabase administrator then owns the apply, ledger, catalog, cron and fixture receipts. [Migration receipt][schema]

## Verified handoffs

`git ls-remote origin 'refs/heads/codex/rva-sn12-*' refs/pull/160/head refs/heads/main` returned the five handoff heads below, live main `1c685b61afc511e24e4e410a9ade2608c8790c0c` and candidate `93be693f7890cf553fb70293ca43dcef34361ead`. [Draft PR #160][pr]

| Branch | GitHub head | Evidence |
| --- | --- | --- |
| `codex/rva-sn12-1` | `620d74f103826b9ca97d6e7bea56cc75a79bc9c3` | Verified every Next11 handoff head and committed closing. Five established Next11 suite counts were 282 DB, 124 frontend, 40 Edge, 20 assessment and 14 rollback, all zero failures and skips. The standalone task returned `http=403 connect=200 exit=0` and `Domain forbidden`. Task submitter and DT own the transcript and discrepancy between the bundle's `bbc2a0ae` shorthand and remote S11-1 `6338445`. [Establishment][establishment] |
| `codex/rva-sn12-2` | `bf2a9e0243da91758f25eb1b49df58c75b726c2b` | Opening gate committed first at `89c3a61461df7415d4a742c8e0bda58a988619c3`. Verified 24 runbook rows and recorded every local remainder state. Expanded local meeting-type fixture returned `ℹ pass 16`, `ℹ fail 0`, `ℹ skipped 0`. [Gate][gate] · [Remainder and commands][local] · [One-pass verification][onepass] |
| `codex/rva-sn12-3` | `7c453ad845e21e6d75074579ae67104240e9c339` | Preview provider applies and receipts 0. Local database controls 5/0/0. The shipped booking exclusion returned `23P01`, left one booking and reservation, admitted both non-conflicting controls, and rolled back to zero fixture rows. The package has nine forward files and nine paired rollbacks, 18/18 byte matches and 4/4 pinned original matches. [Receipt and command][schema] · [Full SQL and rollbacks][sql] |
| `codex/rva-sn12-4` | `b81c280fa64e6932738a8cada5670229aff64a6f` | GitHub reports draft, open, unmerged and mergeable. GitHub comparison `18dcd66181b7578791d6327e08201fec1a2afe77` parents and a clean local comparison establish the live base. Exact-candidate local checks passed 282/124/40/20/14 with zero failures and skips. Both exact-head Actions runs succeeded. The Netlify publication check remains failed. [Merge-readiness evidence][checks] |
| `codex/rva-sn12-5` | `65651ca605bfc2c8376bf756be7c315c04864f39` | Thirteen policy rows and the scoped board evidence re-issued. Local D10 DB 17/0/0, focused UI 24/0/0 and boards UI 4/0/0. The process-clock fixture verified the installed 45-minute setting, approval behavior at the deadline, the job transitions and the booker's same-host open-slot return. [Policy table and output][policy] |

S12-1 established Next11's `0/24` hosted close and the same `18/2/4` local remainder counts. The prior deadline evidence recorded `0 (requested)` at 44:59 and `1 (auto_declined)` at 45:00. The exact-source check count reconciliation is resolved. S12-2 re-read the canonical S11-2 one-pass file at `c0622a645d2a51bd04ff4b03dbda03ea82787637`, SHA-256 `e586f2b5b97c0286401cb6d4299389e5183105f9f13f08731a9def801033f75d`. It continued the same 24 rows and documented updated dependencies. [Next11 primary history and row-by-row starting policy][establishment] · [One-pass verification][onepass]

## Candidate and local check output

GitHub's draft comparison and the local merge tree establish conflict-free comparison of `93be693f7890cf553fb70293ca43dcef34361ead` to live main `1c685b61afc511e24e4e410a9ade2608c8790c0c`. The connector's `base_sha=79debed92925b920f9052d9c522a796bbf929223` differs from that live ref. The GitHub-created comparison commit has live main and the candidate as parents. The draft proof update's readback below completes the bundle's merge-readiness evidence. [Candidate checks and exact comparison][checks] · [Draft PR #160][pr]

| Exact-candidate LOCAL suite | Command | Quoted output |
| --- | --- | --- |
| Database | `RVA_TEST_PGHOST=127.0.0.1 RVA_TEST_PGPORT=25441 TZ=America/Chicago npm run test:backend` | `Restored live baseline + forward migrations into an empty local database.` `ℹ tests 282`, `ℹ pass 282`, `ℹ fail 0`, `ℹ skipped 0` |
| Focused frontend | `TZ=America/Chicago npm run test:scheduling` | `ℹ tests 124`, `ℹ pass 124`, `ℹ fail 0`, `ℹ skipped 0` |
| Edge | `deno test --allow-env --frozen --cached-only --config supabase/functions/deno.json tests/edge/` | `ok \| 40 passed \| 0 failed (561ms)`, zero ignored |
| Assessment | `node --test tests/assessment-person.cjs` | `ℹ tests 20`, `ℹ pass 20`, `ℹ fail 0`, `ℹ skipped 0` |
| Rollback | `RVA_TEST_PGHOST=127.0.0.1 RVA_TEST_PGPORT=25442 RVA_TEST_FILE=round12-scheduling-rules.test.cjs RVA_TEST_SCHEDULING_ROLLBACK=1 TZ=America/Chicago npm run test:backend` | `ℹ tests 14`, `ℹ pass 14`, `ℹ fail 0`, `ℹ skipped 0`, `✔ rollback in a populated local database archives Round 12 records and restores legacy configuration` |

The exact-head GitHub Actions records returned `46602393204 Backend and public regression gate: completed, success` and `46602393299 Assessment regression checks: completed, success`. [Regression job][regression] · [Assessment job][assessment]

## Migration receipt and remaining proof dependencies

The quoted direct-route failure leaves the preview migration apply diagnosed-and-owned. Managed Cloud Environment administration restores the approved route and verifies the enforced policy returns an origin response. The authorized preview Supabase administrator then confirms the project and ledger, applies verified missing files in the prepared dependency order and returns a committed receipt for each file with the catalog and rolled-back fixture controls. There were zero hosted applies and provider receipts. [Clearing action and receipt form][schema] · [Prepared migration and rollback set][sql]

On isolated PostgreSQL, the shipped `scheduling_host_no_overlap` GiST exclusion returned `SQLSTATE 23P01` for same-slot and one-minute overlap conflicts. The local fixture reported `bookings 1, reservations 1, both proposed ids absent` after rejection, accepted the same time for a different host and touching occupied ranges on the same host, and returned zero fixture rows after rollback. The separate approved `public.appointments` index DDL, rollback and sequencing remain a named record gap with R12-2 and R12-5 migration owners. The verified package's `18/18` and pinned originals' `4/4` byte matches stand alongside that gap. The production package remains unapplied. [Local proof and index gap][schema]

The four diagnosed-and-owned remainder rows cover preview authentication fixtures (step 2), the preview migration receipt and separate index source (step 10), the approved closer roster (step 18), and native app delivery (step 20). The preview fixture administrator owns the private Auth and role mappings and fixture readbacks. Scheduling with authorized staff administration owns the signed-off roster and permissions. The app/push maintainer owns the authenticated registrar, approved provider and sender, and device-side receipt. Steps 1 and 24 are hosted-only. [All 24 local remainder rows and owners][local]

## D10 policy closing

The policy rows distinguish LOCAL evidence and the HOSTED PREVIEW behavior each row requires. The direct preview route and exact-head publication gate leave the hosted behavior open. [Full policy rows, sources and execution output][policy]

| Policy row | Surface, evidence and closure |
| --- | --- |
| 1a. Instant open blocks | LOCAL DB closed. First booking was `scheduled` with one Calendar item and one follow-up. The competitor received `SLOT_TAKEN`. Hosted steps 8–10 await publication and the preview receipt. |
| 1b. Outside-hours requests | LOCAL DB and UI closed. The free `14:00` slot returned `request`, with `requested` state and zero Calendar items or follow-ups before approval. Hosted step 19 awaits publication and the preview route. |
| 2a. Host decision and booker status | LOCAL DB and UI closed. Repeat approval preserved one Calendar item and one follow-up. Approval at the deadline returned `auto_declined` and produced neither. Hosted steps 19–21 await the gate. |
| 2b. Website and native app notification | LOCAL source and DB verified the unread private notice, the same host's device queue and `queued` with `attempt_count:0`, `sent_at:null`. The portal refreshes visible requests every 30 seconds. The app/push maintainer owns native registrar, provider, sender and actual receipt for hosted step 20. |
| 2c. Manual 20–30-minute follow-up | LOCAL scoped source search returned exit 1 with zero matches. The manual call or text closes as team practice. |
| 3. D10-A deadline and return path | LOCAL installed configuration, actual expiry job entry point and UI closed. `private.scheduling_booking_policy.request_auto_decline_minutes = 45`. At the deadline the job declined the due request, retained the later one until its own deadline and returned the booker to the same host and purpose's open slots. Preview database administration owns managed cron and hosted step 23 timing evidence. |
| 4. Oversight, toggle and founder coach access | LOCAL DB and source closed. Current assignment and toggle drove access, both founders could book the coach, and ending an assignment removed its eligibility. Hosted step 16 awaits the gate and fixtures. |
| 5. Equal-length prep default | LOCAL SQL and DB closed on the carried boundary proof. The 30- and 60-minute cases each returned `SLOT_TAKEN` within the prep interval and accepted the exact boundary. Hosted step 22 awaits the gate. |
| 6a. Editable meeting types | LOCAL DB and UI closed. Coaching 30/60, Meet and Greet 15, consultation 30/45 and configurable founder-private availability were exercised. Hosted step 18 awaits publication. |
| 6b. Closer roster and control | LOCAL DB and source confirmed synthetic senior advocate, manager and executive scope with narrowing explicit grants. The actual roster and permissions remain with Scheduling and authorized staff administration for hosted step 18. |
| 6c. Monday–Saturday typical week | LOCAL UI and configuration closed. The fixture saved Monday–Saturday windows and closed one date. The recorded ordering is `[1, 2, 3, 4, 5, 6, 0]`. Hosted step 4 awaits the gate. |
| 7a. Weekly and dated controls | LOCAL SQL, DB and UI closed. Weekly and dated openings persist independent time zone, caps, buffers, notice and horizon. Hosted steps 4–5 await the gate. The exact interim next-ten-scheduling-days ruling and prior 90-day wording remain a historical record gap with the task submitter and DT. |
| 7b. Purpose, conflicts, audit and empty host | LOCAL SQL, DB and UI closed. The required purpose fields, named conflict, unchanged booking, audit entry and valid zero-slot state were exercised. Hosted steps 3–7 and 14–16 await the gate. |

The controlled-clock job reported `config=45; submitted=2026-12-01T09:48:43.000Z; deadline=2026-12-01T10:33:43.000Z; job before=0; at deadline=1; at second deadline=1`. The approved control remained scheduled with one Calendar item and one follow-up. The later control remained requested until `2026-12-01T10:33:44.000Z`. The appointment board and combined assigned task and booking follow-up were exercised in the scoped LOCAL UI run, 4/0/0. [D10 execution evidence][policy]

## David list

Existing action-board item 11 remains with David for the preview Supabase project's publishable key and corresponding preview rebuild.

> 1. Open the revitalizedacademy project in Netlify.
> 2. Under Builds > Deploy Previews, add the variable named exactly RVA_R12_PREVIEW_PUBLISHABLE_KEY, with the same preview publishable key value David entered in the Codex environment.
> 3. Rebuild the PR #160 deploy preview.
> 4. The published deploy receipt, with a matching /scheduling-build.json at the candidate head, is the evidence the gate has lifted.

The production switch-over is packaged and unexecuted. Netlify's current locked production baseline remains deploy `6b08f18e7db6bef5873e5d1e`, published November 26, 2026 at 21:02 CST. [Release package](release-package.md) · [Production baseline][production]

## Draft PR proof record readback

The GitHub connector inserted the Next12 proof immediately before the existing Next11 proof. An independent GitHub metadata read returned the exact submitted body. Removing that one insertion restored the previous description byte for byte. The body links to the consolidated release evidence at `de260d16d2f8caf6e57fab4a9896c82a8255e4fd`. [Draft PR #160][pr]

```text
body_match=true
old_bytes_preserved=true
body_utf8_bytes=48900
body_sha256=447fd550230d9c4e7a76755f96ef5cc8f53626ed0b3e3d0fb438e588781f9362
state=open
draft=true
merged=false
mergeable=true
head_sha=93be693f7890cf553fb70293ca43dcef34361ead
base=main
unchanged_title=true
updated_at=2026-12-01T10:01:40Z
prior_body_utf8_bytes=44404
prior_body_sha256=774b0243c6aa11d70aa27af1983fa24d567bfe0cf72de78377d778d787309910
insertion_occurrences=1
```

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
