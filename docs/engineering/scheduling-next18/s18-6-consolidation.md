# Scheduling Next18 consolidation

**MODE A: NOT PRODUCTION READY**

The exact Netlify Deploy Preview served the matching build receipt. The hosted acceptance score is **0/18 carried and 0/24 total**. Step 1 was partially exercised and failed its public sign-in entry criterion. Steps 2–24 were unrun after the preview Supabase route denied CONNECT. The draft's five standing local suites passed. A separate targeted regression still fails on the draft and passes on S18-5. [Draft PR][pr] · [Release package](release-package.md)

## Evidence surfaces and handoffs

GitHub supplies branch heads, draft state and Actions history. Netlify supplies deploy metadata for the hosted preview and production baseline. The exact preview's direct response supplies its build marker and anonymous rendered evidence. Isolated tests and SQL comparison are local.

`git ls-remote origin 'refs/heads/codex/rva-sn18-*' refs/heads/main refs/pull/160/head` returned all of the following handoff heads before consolidation. It returned `a51a4f00c229375c6ad8835dae93aa49a1dcdc56` for the draft and `bb35770b986bfd8a01601103818adabda407f8ca` for main.

| Branch | Verified GitHub head | Evidence |
| --- | --- | --- |
| `codex/rva-sn18-1` | `af00ab0e0c1ffd4089311e9ceeaeea3daf7bbca8` | All six Next17 refs, 24 ordered local remainder rows, 14 D10 rows, five exact-candidate suite counts, and source quotes for the historical gate, packages, overlay and open records. [Establishment][establishment] |
| `codex/rva-sn18-2` | `3a2b2b178f80177bb7932cd24564cfef5e99be72` | Gate and full direct probes, exact 24-step hosted result and pinned continuation. [Gate][gate] · [Hosted ledger][hosted] · [One-pass verification][onepass] |
| `codex/rva-sn18-3` | `859a57d5e26fb6c1c0911656e3bec1186e38ad07` | Named preview transport block and receipts, prepared migration order, byte-matched SQL, isolated constraint proof 5/0/0. [Preview receipt and commands][migration] |
| `codex/rva-sn18-4` | `442f5f1539809083860e4195cf8456d9877277da` | Conflict-free one-commit draft, exact-head standing suites and rollback, exact preview receipt and locked production overlay dependency. [Candidate verification and commands][candidate] |
| `codex/rva-sn18-5` | `c197b69b2c4f81a9982ec51129a119c3a42f481e` | Fourteen policy rows and candidate-vs-repair availability-copy differential. [Policy and commands][policy] |

S18-1's LOCAL source verification reported `24/24 ordered remainder rows; 14/14 D10 rows; 5/5 cited historical heads matched; 6/6 live historical refs`. Next17 had 0/24 hosted steps run, with a local remainder of 18 CLOSED LOCAL, 2 HOSTED-ONLY and 4 DIAGNOSED-AND-OWNED. Next17's suites returned 282 database, 124 frontend, 40 Edge, 20 assessment and 14 rollback passes, with zero failures and skips. The establishment record names the check-count provenance and quotes individual closings and both package identities. The standalone Next17 transcript returned `HTTP 403 CONNECT 200`, `curl exit 0` and `Domain forbidden`. The task submitter and DT own access to the exact transcript, elapsed-time and composer state. [Next17 source reconstruction][establishment]

## Gate, exact Netlify preview and preview database route

MODE A, the key gate stands LIFTED and the current Netlify preview host ANSWERS, so hosted proof can start on the served exact-head preview.

David authorized the build-binding change at 06:57 CST on December 1, 2026, and DT verified at 07:04 CST that `RVA_R12_PREVIEW_PUBLISHABLE_KEY` existed under Netlify Builds > Deploy Previews only. DT's record identifies the successful deploy `6b0ec55d77d6525df715d7a1` at `93be693f7890cf553fb70293ca43dcef34361ead` and quotes its served marker. Action item 11 is closed. The current deploy API exposes no binding field. [Key evidence][establishment] · [Prior Netlify deploy][earlier]

~~~json
{"head":"93be693f7890cf553fb70293ca43dcef34361ead","projectRef":"ferlxtisjxdvkjkgkqiy"}
~~~

Netlify's latest Deploy Preview for PR #160 identifies the exact candidate and current immutable permalink. The provider's `published_at:null` field is recorded alongside the direct HTTPS result that establishes service on the exact preview permalink. The historical PR #92 origin mismatch remains on record. The current review ID, immutable permalink and served marker close that identity check for this candidate. [Current provider receipt][deploy] · [Historical origin][establishment] · [Full direct probes][gate]

~~~json
{"id":"6b0ed26456a14862ba9b02d2","state":"ready","updated_at":"2026-12-01T13:58:14.417Z","error_message":null,"commit_ref":"a51a4f00c229375c6ad8835dae93aa49a1dcdc56","review_id":160,"branch":"codex/rva-r12-6","published_at":null,"context":"deploy-preview","links":{"permalink":"https://6b0ed26456a14862ba9b02d2--revitalizedacademy.netlify.app","alias":"https://deploy-preview-160--revitalizedacademy.netlify.app","branch":null},"deploy_source":"api"}
~~~

~~~text
https://6b0ed26456a14862ba9b02d2--revitalizedacademy.netlify.app/scheduling-build.json
HTTP/1.1 200 OK
date: Tue, 01 Dec 2026 14:50:33 GMT
server: envoy

HTTP/2 200
accept-ranges: bytes
age: 0
cache-control: public,max-age=0,must-revalidate
cache-status: "Netlify Edge"; fwd=miss; fwd-status=200; stored
content-security-policy: connect-src 'self' https://ferlxtisjxdvkjkgkqiy.supabase.co wss://ferlxtisjxdvkjkgkqiy.supabase.co; form-action 'self'; object-src 'none'; base-uri 'self'; worker-src 'none'
content-type: application/json
date: Tue, 01 Dec 2026 14:50:34 GMT
etag: "ca10588a06979138082054c513ab227e-ssl"
referrer-policy: strict-origin-when-cross-origin
server: envoy
strict-transport-security: max-age=31536000; includeSubDomains; preload
x-content-type-options: nosniff
x-frame-options: SAMEORIGIN
x-nf-request-id: 01M8S1C1QHBXEYGK89E3VR0ZF1
x-robots-tag: noindex, nofollow, noarchive
x-robots-tag: noindex
content-length: 88
x-envoy-upstream-service-time: 474

connect=200 HTTP=200
curl exit 0
{"head":"a51a4f00c229375c6ad8835dae93aa49a1dcdc56","projectRef":"ferlxtisjxdvkjkgkqiy"}
~~~

~~~text
https://ferlxtisjxdvkjkgkqiy.supabase.co/rest/v1/
HTTP/1.1 403 Forbidden
content-length: 16
content-type: text/plain
date: Tue, 01 Dec 2026 14:50:34 GMT
server: envoy
connection: close

curl: (56) CONNECT tunnel failed, response 403
connect=403 HTTP=000
curl exit 56
~~~

The Managed Cloud Environment admin owns restoring the approved direct HTTPS route to `ferlxtisjxdvkjkgkqiy.supabase.co` and verifying an origin response. The preview Supabase administrator then owns exact-project ledger and catalog readbacks, approved applies and hosted database controls. [Exact probe commands][gate] · [Preview receipt][migration]

## Hosted acceptance and continuation

The exact-candidate preflight returned `NET-01 PASS HTTP 200; staging, exact preview project, declared origin and synthetic payments verified` and `NET-02 BLOCKED curl 56: CONNECT tunnel failed, response 403`, exit 1. Anonymous browsing returned HTTP 200 on `/`, `/portal/` and `/portal/scheduling.html`, with no fixture labels and a visible staff or scheduling sign-in form on the latter views. The public root returned `sign_in_links=[]; sign_in_buttons=[]`. Scheduling Release Engineering owns reconciling the required public entry to scheduling. [Preflight and complete ordered 24-row ledger][hosted]

Hosted score **0 pass / 24 fail / 0 skip**, with one partial execution and 23 unrun. The approved preview fixture administrator owns exact-project Auth, enrollment, data separation and private fixture receipts. Preview Scheduling and authorized staff access administration own the approved closer roster and booking relationships. The native app and push maintainer owns authenticated registration, source delivery and a matching synthetic device receipt. The continuation carries fixed inputs, the earlier 24-row sequence, and the requirements for the index-backed Step 10, two-channel Step 20 and actual 45-minute Step 23. [24 individual results and owners][hosted] · [One-pass verification][onepass]

## Candidate and production build precondition

GitHub reported `draft:true`, `state:open`, `merged:false` and `mergeable:true`. The PR is one commit ahead of live main, with `git rev-list --left-right --count bb35770...a51a4f0` returning `0 1`. Comparison `166e9967497c2b3d8e5a0310fc26feb8df69dd32` has the exact candidate tree, and the candidate/comparison diff exited 0 with empty output. No source refresh was required. GitHub Actions runs `46662027301` and `46662027263` reported `completed` and `success`. [Checks and provider readback][candidate]

| Fresh exact-candidate LOCAL suite | Pass / fail / skip |
| --- | --- |
| Database | 282 / 0 / 0 |
| Scheduling frontend | 124 / 0 / 0 |
| Edge | 40 / 0 / 0 |
| Assessment | 20 / 0 / 0 |
| Rollback | 14 / 0 / 0 |

The rollback rehearsal initially encountered a cluster-wide fixture role collision. The separate disposable PostgreSQL cluster rerun exited 0 and reported `rollback in a populated local database archives Round 12 records and restores legacy configuration`. [Commands and quoted results][candidate]

The candidate's independent Lord Howe repeated-half-hour test returned **0/1/0**, with `America/Chicago` and end `14:45Z`, where the fixture required `Australia/Lord_Howe` and `15:15Z`. On S18-5, repair `0f117b722cf28fe8e984e02b9ee305abe497f575` and regression `1b8827fe66a725824dc7eaa68650913a137ad6ed` passed **14/0/0 focused** and **51/0/0 policy application**. Scheduling Release Engineering owns approved candidate integration and exact-head and hosted re-verification. Final merge readiness remains open on that regression. [Exact-candidate and handoff differential][copy]

Production's grounded baseline is Netlify deploy `6b08f18e7db6bef5873e5d1e`, `locked:true`, published November 26, 2026 at 21:02 CST. The local no-input build failed with `Error: RVA_LOCKED_STATIC_DIR is required.` The previously pinned scheduling helper failed its refreshed-candidate ancestry check. Scheduling Release Engineering owns preparing and verifying the scoped scheduling overlay against the approved locked snapshot. [Locked production deploy][baseline] · [Build evidence and owner][establishment]

## Preview migration receipt and production SQL

Hosted provider receipts, applies, preview catalog queries, ledger queries and fixture insert controls are all zero following `connect=403 HTTP=000`. The ordered nine-forward sequence, receipt form and candidate rollback set are prepared. The independent `public.appointments (start_at, client_id) WHERE deleted_at IS NULL` concurrent unique index DDL and its paired rollback remain with the R12-2 and R12-5 migration owners. The exact package comparison found 18/18 byte-matched SQL bodies, 4/4 exact original pinned files and 0/18 bodies referencing `public.appointments`. Production SQL stays packaged and unapplied. [Prepared sequence, index source gap and receipt][migration] · [Full verified SQL bodies][sql]

The LOCAL isolated fixture restored the exact candidate SQL. It rejected a same-host, same-slot conflict with `SQLSTATE 23P01` under `scheduling_host_no_overlap`, admitted both a different host at the identical instant and a same-host adjacent slot, and recorded `1|1|0|0|1|1` for the pending, reservation and no-duplicate controls. The receipt reported **5/0/0**. Hosted Step 10's provider-backed portion remains open. [Isolated command and output][migration]

## D10 booking policy

The linked policy record carries all fourteen rows, their named surfaces and owners. D10-A's release configuration is `private.scheduling_booking_policy.request_auto_decline_minutes = 45`. The carried LOCAL installed-job fixture recorded `12:44:59 -> 0 (requested), 12:45:00 -> 1 (auto_declined), repeat -> 0` and the booker's open-block return path. The local suite independently verified the configured deadline. Preview database administration owns the hosted registration, elapsed-time and returned-booker evidence after direct route restoration. [Fourteen policy rows][policy] · [Exact-candidate suites][candidate]

Local evidence covers eligible hosts, booker scoping, instant booking, pending requests, approvals, window controls and prep buffers. Website notice and native queue routing share the intended host in the local receipt. Native push delivery, approved closer roster readback, the candidate copy repair and hosted rows remain diagnosed-and-owned. [Policy specifics and owner actions][policy]

## PR proof record and historical preservation

The opening draft description was 65,349 UTF-8 bytes. Its 1,312-byte Next17 proof section is preserved byte for byte in this branch. The draft proof update uses a short reference to that archive so the new proof fits. [Archived Next17 PR proof](s17-pr-proof-archive.md)

GitHub accepted the description-only update. A separate `get_pr_info` returned the submitted body exactly, with one Next18 proof section and the original head and base. Replacing the 1,402-byte Next18 proof and archive reference with the archived 1,312-byte section reconstructed all 65,349 original description bytes. The exact archive was compared to the old section before the edit. The new description is 65,439 UTF-8 bytes. [Draft PR][pr]

~~~json
{"url":"https://github.com/eaglevisiondigital/revitalizedacademy/pull/160","bodyMatches":true,"oldBodyRecoveredExactly":true,"oldBodyBytes":65349,"newBodyBytes":65439,"head":"a51a4f00c229375c6ad8835dae93aa49a1dcdc56","base":"bb35770b986bfd8a01601103818adabda407f8ca","draft":true,"state":"open","merged":false,"mergeable":true,"next18ProofSectionCount":1,"updated_at":"2026-12-01T15:04:46Z"}
~~~

The LOCAL record check reported `Source records: 24/24 ordered hosted rows (one partial FAIL, 23 unrun), 14/14 D10 rows` and `Next17 proof preservation: 1,312 source bytes`. `git diff --check HEAD^ HEAD` exited 0 before the update.

## David list

Empty. The exact preview host responded, item 11 is closed, and the production switch-over preconditions remain open. [Release package and order](release-package.md#production-switch-over-on-davids-word)

[pr]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/160
[establishment]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/af00ab0e0c1ffd4089311e9ceeaeea3daf7bbca8/docs/engineering/scheduling-next18/s18-1-establishment.md
[gate]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/3a2b2b178f80177bb7932cd24564cfef5e99be72/docs/engineering/scheduling-next18/s18-2-gate.md
[hosted]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/3a2b2b178f80177bb7932cd24564cfef5e99be72/docs/engineering/scheduling-next18/s18-2-hosted-acceptance.md
[onepass]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/3a2b2b178f80177bb7932cd24564cfef5e99be72/docs/engineering/scheduling-next18/s18-2-one-pass-verification.md
[migration]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/859a57d5e26fb6c1c0911656e3bec1186e38ad07/docs/engineering/scheduling-next18/s18-3-preview-migration-receipt.md
[candidate]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/442f5f1539809083860e4195cf8456d9877277da/docs/engineering/scheduling-next18/s18-4-merge-readiness.md
[policy]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/c197b69b2c4f81a9982ec51129a119c3a42f481e/docs/engineering/scheduling-next18/s18-5-d10-booking-policy.md
[copy]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/c197b69b2c4f81a9982ec51129a119c3a42f481e/docs/engineering/scheduling-next18/s18-5-d10-booking-policy.md#availability-copy-differential
[sql]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/7c453ad845e21e6d75074579ae67104240e9c339/docs/engineering/scheduling-next12/s12-3-production-migration-set.md
[deploy]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b0ed26456a14862ba9b02d2
[earlier]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b0ec55d77d6525df715d7a1
[baseline]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b08f18e7db6bef5873e5d1e
