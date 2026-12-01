# Scheduling Next16 release package

**MODE L: NOT PRODUCTION READY**

Hosted acceptance is **0/18 carried and 0/24 total**, with all 24 hosted steps unrun. The local remainder is **18 CLOSED LOCAL, 2 HOSTED-ONLY and 4 DIAGNOSED-AND-OWNED**. The Next15 candidate, SQL bytes and order carry forward. Next16 adds fresh local evidence for same-slot protection and device eligibility, verifies the copy repair on its handoff, and reissues the one-pass package with these receipts. [Consolidation](s16-6-consolidation.md) · [Next15 release package][prior]

## Candidate and release evidence

| Item | Verified state |
| --- | --- |
| Draft PR #160 | Candidate `93be693f7890cf553fb70293ca43dcef34361ead`, conflict-free against live `main` `1c685b61afc511e24e4e410a9ade2608c8790c0c` in GitHub comparison `18dcd66181b7578791d6327e08201fec1a2afe77`. GitHub reports `mergeable:true` and `mergeable_state: unstable`. The scoped merge-readiness evidence consists of the conflict check, standing suites and Next16 draft proof. Netlify's publication check remains `failure`. [Draft PR][pr] · [Readiness evidence][checks] |
| Standing suites | Exact-head LOCAL Next15 runs returned `282/0/0` database, `124/0/0` scheduling frontend, `40/0/0` Edge, `20/0/0` assessment and `14/0/0` rollback, in pass/fail/skip order. Exact-candidate Actions `46602393204` and `46602393299` returned `completed, success`. [Commands and outputs][checks] |
| Availability copy | The new S16-5 regression returned `0/1/0` when run against exact candidate code. The branch with repair `fb9e9722347862352cf5f214cb360a9abf802827` returned `13/0/0` focused and `128/0/0` scheduling. Scheduling Release Engineering owns approved candidate integration and checks on the resulting exact head. [Copy differential][policy] |
| Preview publication and origin | Deploy `6b0e7d6e8dbb5c8f46eb8ffa` is in `state: error` with `published_at: null`, so the exact-head build receipt awaits publication. The designated host's provider metadata identifies PR #92. Scheduling Release Engineering owns recording the approved review-160 origin and matching marker. David's existing item 11 covers the Deploy Previews binding and rebuild. [Gate][gate] · [Publication and ownership][checks] |
| Preview migration receipt | Zero applies and provider receipts. The direct route returned `curl: (56) CONNECT tunnel failed, response 403` and `HTTP 000 CONNECT 403`. Managed Cloud Environment administration owns restoring the direct route and verifying an origin response. Preview Supabase administration then owns verified applies, migration ledger, catalog, scheduler and controlled hosted booking receipts. [Prepared applies and receipt form][schema] |
| Production SQL and rollback | The existing nine forward SQL files and nine paired rollbacks remain **unapplied**. S16-3 matched `18/18` full SQL bodies to exact candidate Git blobs, including final newlines, and `4/4` original pinned blobs to their sources. Apply in dependency order and roll back in reverse. The exact independent concurrent `public.appointments` index and rollback remain a named record gap with the R12-2/R12-5 migration owners. [Full ordered SQL and rollbacks][sql] · [Byte comparison and source gap][schema] |
| One-pass verification | Requires the exact published candidate and approved origin, matching marker, direct preview database route, approved synthetic fixture receipts, known owner actions and step 10's migration evidence. It carries all 24 ordered actions and output forms. [Execution package][onepass] · [Per-step remainder][local] |
| D10 policy | The local job reported request pending at 44:59, auto-decline at 45:00 and the original host's open booking flow on return. Hosted policy acceptance, approved closer roster, managed expiry, native delivery and candidate copy integration retain their owners. [All policy rows][policy] |
| Production baseline | The standing provider receipt from Next15 records locked production deploy `6b08f18e7db6bef5873e5d1e`, `state:ready`, `locked:true`, `context:production`, `branch:main` and `published_at:2026-11-27T03:02:06.229Z` (November 26, 2026 at 21:02 CST). [Locked production deploy][production] · [Standing release package][prior] |

## Production switch-over on David's word

**Unexecuted in every part in Next16.** Preconditions are David's express authorization, the approved publishing candidate incorporating the availability-copy fix, green standing checks and all 24 hosted proof steps passed on that exact head, closed preview migration and index receipts, and verified production SQL with paired rollbacks on hand. Scheduling Release Engineering reconfirms the tested head and live main, the locked November 26 baseline, installed production catalog and ledger, a validated recovery point, and reconciled apply and rollback order for the approved index. [Readiness evidence][checks] · [Preview receipt][schema] · [Copy repair][policy] · [Production SQL][sql]

1. After the preconditions are evidenced and on David's word, merge PR #160 to main. Record the resulting release SHA.
2. Apply the verified production migrations in dependency order with paired rollbacks and the recovery point on hand. Record each provider receipt and ledger readback. Apply the separately approved index at its reconciled dependency point.
3. Deliberately publish production from the locked November 26 baseline. Record the baseline and new deploy IDs, release SHA and runtime identity.
4. Before directing the team to use scheduling, set and evidence one founder availability window in production. Complete and evidence one open-block booking and one request-mode booking through host approval. Record the resulting booking states and artifacts.

## David list

Existing action-board item 11 covers the Netlify Deploy Previews binding and PR #160 rebuild. [Exact packaged action](s16-6-consolidation.md#david-list)

[gate]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/6667c6ea516cb7df0d7855b636ec05a8f25682c2/docs/engineering/scheduling-next16/s16-2-gate.md
[local]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/0ada7396a8bcd377583ee72a22adce75893e3fa6/docs/engineering/scheduling-next16/s16-2-local-remainder.md
[onepass]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/0ada7396a8bcd377583ee72a22adce75893e3fa6/docs/engineering/scheduling-next16/s16-2-one-pass-verification.md
[schema]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/06e0688677d568e68a275414980d3681f2ba3daf/docs/engineering/scheduling-next16/s16-3-preview-migration-receipt.md
[checks]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/ad3e210eb87b585ec0f5085a37ce75fa66664c44/docs/engineering/scheduling-next16/s16-4-merge-readiness.md
[policy]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/c61e13e5b84333d29e5ce055818c1d1294ee72a6/docs/engineering/scheduling-next16/s16-5-d10-booking-policy.md
[pr]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/160
[production]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b08f18e7db6bef5873e5d1e
[sql]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/7c453ad845e21e6d75074579ae67104240e9c339/docs/engineering/scheduling-next12/s12-3-production-migration-set.md
[prior]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/c21743a754dae4a5a5cc4f2b731138622d4c6189/docs/engineering/scheduling-next15/release-package.md
