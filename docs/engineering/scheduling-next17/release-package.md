# Scheduling Next17 release package

**MODE L: NOT PRODUCTION READY**

Hosted acceptance is **0/18 carried and 0/24 total**, with every hosted step unrun. The LOCAL remainder is **18 CLOSED LOCAL, 2 HOSTED-ONLY and 4 DIAGNOSED-AND-OWNED**. The refreshed draft passed its standing checks. Release still requires the named hosted, integration and production package receipts. [Consolidation](s17-6-consolidation.md) · [Next16 release package][next16]

## Candidate and release evidence

| Item | Verified state |
| --- | --- |
| Draft PR #160 | `a51a4f00c229375c6ad8835dae93aa49a1dcdc56`, conflict-free against live main `bb35770b986bfd8a01601103818adabda407f8ca`. GitHub returned `mergeable:true`, `draft:true`, `merged:false`. Comparison `166e9967497c2b3d8e5a0310fc26feb8df69dd32` had the exact candidate tree. [Draft PR][pr] · [Refresh][candidate] |
| Standing checks | Exact-head LOCAL totals in pass/fail/skip order: database 282/0/0, scheduling frontend 124/0/0, Edge 40/0/0, assessment 20/0/0, rollback 14/0/0. GitHub Actions `46662027301` and `46662027263` returned `completed, success`. [Commands and outputs][candidate] · [Regression Action][regression] · [Assessment Action][assessment] |
| Preview publication and origin | Deploy `6b0ed26456a14862ba9b02d2` is `ready`, `published_at:null`, and associated with the exact candidate and review 160. The current permalink returned `connect=403 HTTP=000` before the build marker. The historical PR #92 mismatch remains recorded alongside the new provider identity. Scheduling Release Engineering owns the served marker match after direct route restoration. [Provider record][netlify] · [Direct route and original gate evidence][gate] |
| Preview migration receipt | Zero applies and provider receipts. `curl: (56) CONNECT tunnel failed, response 403` and `connect=403 HTTP=000`. Managed Cloud Environment administration owns restoring the approved direct route and verifying an origin response. The preview Supabase administrator then owns project binding, approved applies, ledger and catalog receipts, and controlled hosted verification. [Prepared sequence and receipt fields][migration] |
| Production SQL and rollback | Nine exact forward SQL files and nine reverse-order pairs are verified, packaged and **unapplied**. S17-3 matched 18/18 candidate bodies including final newlines and 4/4 original pinned blobs. SQL files and dependency order carry forward byte for byte. The R12-2/R12-5 migration owners hold the independent concurrent `public.appointments` index, dependency and rollback gap. [Full SQL bodies][sql] · [Ordered pairs, checksums and owned gap][migration] |
| One-pass verification | Pin the exact published PR and immutable permalink, record a matching marker and direct database origin response, establish approved fixture receipts, and record step 10's provider-backed result. The package carries all 24 ordered actions and their evidence forms. [Continuation][onepass] · [Per-step remainder][remainder] |
| D10 policy | Release SQL sets 45 minutes. The prior LOCAL installed-job receipt fired at 45:00, after remaining pending at 44:59, and returned the booker to the same host's open blocks. Hosted scheduler firing and native delivery still require managed evidence. [Policy and owners][policy] |
| Availability-copy candidate gap | The refreshed draft failed the new Lord Howe repeated-hour regression at 0/1/0. The S17-5-only repair passed 14/0/0 focused and 51/0/0 application policy tests. Scheduling Release Engineering owns approved integration and exact-head and hosted re-verification. [Copy differential][policy] |
| Production baseline and artifact | Netlify read back `6b08f18e7db6bef5873e5d1e`, `state:ready`, `context:production`, `locked:true`, `published_at:2026-11-27T03:02:06.229Z` (November 26 at 21:02 CST). The current production builder requires `RVA_LOCKED_STATIC_DIR` and the historical scheduling port helper's ancestry check fails. Scheduling Release Engineering owns the scoped scheduling overlay against the approved locked snapshot. [Locked production deploy][baseline] · [Production packaging diagnostics][candidate] |

## Production switch-over on David's word

**Unexecuted in every part in Next17.** Preconditions are David's express authorization, an approved candidate incorporating the copy repair, exact-head green standing checks and all 24 hosted proof steps passed, closed preview migration and index receipts, a verified scoped scheduling overlay for the locked production baseline, and the verified production SQL, paired rollbacks and validated recovery point on hand. Scheduling Release Engineering reconfirms live main, the approved candidate and overlay, the locked baseline, installed production catalog and ledger, and the apply and rollback order for the separately reconciled index. [Exact-head checks and overlay][candidate] · [Preview receipt][migration] · [Copy repair][policy] · [Full SQL][sql]

1. After the preconditions are evidenced and on David's word, merge PR #160 to main and record the resulting release SHA.
2. Apply the verified production migrations in dependency order with the paired rollbacks and recovery point on hand. Record each provider receipt and ledger readback. Apply the separately approved index at its reconciled dependency point.
3. Deliberately publish production from the locked November 26 baseline with the verified scheduling artifact. Record baseline and new deploy IDs, release SHA and runtime identity.
4. Set and evidence one founder availability window in production. Complete and evidence one open-block booking and one request-mode booking through host approval. Record the resulting states and required artifacts before directing the team to use scheduling.

## David list

> In your Codex environment settings for the revitalizedacademy environment, add the current PR #160 preview host (`6b0ed26456a14862ba9b02d2--revitalizedacademy.netlify.app`) to the allowed domains, and Publish

[gate]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/8ceea39dd11f51dd763ae3c35af8f6af60282026/docs/engineering/scheduling-next17/s17-2-gate.md
[remainder]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/8ceea39dd11f51dd763ae3c35af8f6af60282026/docs/engineering/scheduling-next17/s17-2-local-remainder.md
[onepass]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/8ceea39dd11f51dd763ae3c35af8f6af60282026/docs/engineering/scheduling-next17/s17-2-one-pass-verification.md
[migration]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/f33ac99072a12052e648c4dacb686cce00d5f2d0/docs/engineering/scheduling-next17/s17-3-preview-migration-receipt.md
[candidate]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/f83192d1dceb29b8ab086b49d2d15bfb7b1fc5c4/docs/engineering/scheduling-next17/s17-4-merge-readiness.md
[policy]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/b1a693d0cb46c35830b2fe503182330df3c3b60d/docs/engineering/scheduling-next17/s17-5-d10-booking-policy.md
[sql]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/7c453ad845e21e6d75074579ae67104240e9c339/docs/engineering/scheduling-next12/s12-3-production-migration-set.md
[next16]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/d5bee031477b4073520f5f8bb788f67a99f1cff2/docs/engineering/scheduling-next16/release-package.md
[pr]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/160
[regression]: https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46662027301
[assessment]: https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46662027263
[netlify]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b0ed26456a14862ba9b02d2
[baseline]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b08f18e7db6bef5873e5d1e
