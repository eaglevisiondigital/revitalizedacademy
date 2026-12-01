# Scheduling Next15 release package

**MODE L: NOT PRODUCTION READY**

Hosted scheduling acceptance is **0/18 carried and 0/24 total**, with all 24 steps unrun. The local remainder is **18 CLOSED LOCAL, 2 HOSTED-ONLY and 4 DIAGNOSED-AND-OWNED**. This reissues the standing Next14 package using the Next15 proof and verified branch records. The exact candidate, SQL bytes and forward and rollback order carry forward. [Consolidation](s15-6-consolidation.md) · [Next14 release package][prior]

## Candidate and release evidence

| Item | Verified state |
| --- | --- |
| Candidate | Draft PR #160 at `93be693f7890cf553fb70293ca43dcef34361ead`, conflict-free against live `main` `1c685b61afc511e24e4e410a9ade2608c8790c0c`. GitHub comparison `18dcd66181b7578791d6327e08201fec1a2afe77` matches the local comparison. The verified Next15 proof in the draft description completes the bundle's merge-readiness criteria. Netlify's exact-candidate deploy status was `failure`. [Draft PR][pr] · [Merge evidence][checks] |
| Exact-head checks | Dec 1, 2026 LOCAL execution returned database `282/0/0`, focused frontend `124/0/0`, Edge `40/0/0`, assessment `20/0/0` and rollback `14/0/0` in pass/fail/skip order. Exact-candidate Actions `46602393204` and `46602393299` returned `completed, success`. [Executed commands and output][checks] |
| Availability copy | Exact candidate reproduced the defect in the new mixed-zone case with `0/1/0`. The S15-5 branch with the isolated fix returned `12/0/0` focused and `127/0/0` scheduling. Scheduling Release Engineering owns integration into an approved candidate and verification on the resulting exact head. [Copy regression and repair][policy] |
| Preview publication and origin | Exact-head deploy `6b0e7d6e8dbb5c8f46eb8ffa` returned `state: error` and `published_at: null`. The named immutable hostname's record identifies PR #92. Scheduling Release Engineering owns recording the approved PR #160 origin and matching build marker. David's existing item 11 owns the Deploy Previews binding and rebuild. [Gate and provider record][gate] · [Owner actions][checks] |
| Preview migration receipt | Zero applies and provider receipts. The direct route probe returned `curl: (56) CONNECT tunnel failed, response 403` and `HTTP 000 CONNECT 403`. The Managed Cloud Environment admin owns restoring the approved direct route and verifying an origin response. The preview Supabase administrator then owns the approved apply, catalog, ledger, cron and control receipts. [Prepared apply and proof controls][schema] |
| Production SQL | Nine forward migrations and nine paired rollbacks, ordered for forward apply and reverse rollback, verified `18/18` SQL bodies and `4/4` original pinned blobs byte for byte. The separate precise concurrent `public.appointments` index DDL and rollback remain a source gap owned by R12-2/R12-5 migration owners. The production set remains **unapplied**. [Full SQL package][sql] · [Byte comparison and index gap][schema] |
| One-pass verification | Carries the approved exact-head origin conditions, fixture inputs, all 24 ordered actions and output forms, and step 10's provider receipt dependency. The approved fixture and roster bindings and native delivery receipts remain with their evidence owners. [Execution package][onepass] · [24 remainder rows][local] |
| D10 policy | The local 45-minute expiry job evidence records the pending request at 44:59, auto-decline at 45:00 and the return to the original host's open booking flow. Native delivery, approved roster, managed expiry and copy integration remain with the owners in the policy record. [All 13 policy rows][policy] |
| Production baseline | Provider confirmed locked production deploy `6b08f18e7db6bef5873e5d1e`, `state:ready`, `locked:true`, `context:production`, `branch:main` and `published_at:2026-11-27T03:02:06.229Z` (November 26, 2026 at 21:02 CST). [Locked production deploy][production] |

## Production switch-over on David's word

**Unexecuted in every part in Next15.** Preconditions are David's express authorization, an approved publishing candidate incorporating the availability-copy fix, green standing checks and all 24 hosted proof steps passed on that exact head, closed preview migration and index evidence, and the verified production migration set with paired rollbacks. Scheduling Release Engineering reconfirms the tested candidate and live main, the locked November 26 baseline, the installed production catalog and ledger, a validated recovery point and the reconciled order of the approved index and rollback. [Exact candidate verification][checks] · [Preview migration evidence][schema] · [Policy fix][policy] · [SQL and rollbacks][sql]

1. After the preconditions are evidenced and on David's word, merge PR #160 or its approved successor to main. Record the resulting release SHA.
2. Apply the verified production migrations still unapplied, in the prepared dependency order, with paired rollbacks and the recovery point on hand. Record each provider receipt and ledger readback. Apply the separately approved index after reconciling its exact DDL, rollback and dependency order.
3. Deliberately publish production from the locked November 26 baseline. Record the baseline and new deploy IDs, release SHA and runtime identity.
4. Before directing the team to use scheduling, set and evidence one founder availability window on production. Complete and evidence one open-block booking and one request-mode booking through host approval. Record the resulting booking states and artifacts.

## David list

Existing action-board item 11 covers the Netlify Deploy Previews binding and PR #160 rebuild. [Exact packaged action](s15-6-consolidation.md#david-list)

[gate]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/fb45f291ae96f58350cb93b901eeb502615db7cf/docs/engineering/scheduling-next15/s15-2-gate.md
[local]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/fb45f291ae96f58350cb93b901eeb502615db7cf/docs/engineering/scheduling-next15/s15-2-local-remainder.md
[onepass]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/fb45f291ae96f58350cb93b901eeb502615db7cf/docs/engineering/scheduling-next15/s15-2-one-pass-verification.md
[schema]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/7cbb07646a4823ca7d9807bc9764272b75752a60/docs/engineering/scheduling-next15/s15-3-preview-migration-receipt.md
[checks]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/28952da7c0bcec3f3e222aeddb64f4c30bcc305a/docs/engineering/scheduling-next15/s15-4-merge-readiness.md
[policy]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/56c1990df321d0f1e1750ee55fdbfcd44e2601c0/docs/engineering/scheduling-next15/s15-5-d10-booking-policy.md
[pr]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/160
[production]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b08f18e7db6bef5873e5d1e
[sql]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/7c453ad845e21e6d75074579ae67104240e9c339/docs/engineering/scheduling-next12/s12-3-production-migration-set.md
[prior]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/031aa799505d0e1c1bccb728db9af9fa0a4b8ec2/docs/engineering/scheduling-next14/release-package.md
