# Scheduling Next14 release package

**MODE L: NOT PRODUCTION READY**

Hosted scheduling acceptance is **0/18 carried and 0/24 total**, all 24 unrun. Local remainder is **18 CLOSED LOCAL, 2 HOSTED-ONLY and 4 DIAGNOSED-AND-OWNED**. The exact-head Netlify preview is unpublished and direct preview database access returned CONNECT 403. This reissues the [standing Next13 release package][prior] with Next14 proof, owner, and receipt readbacks. The candidate pin, SQL contents and dependency order carry forward. [Consolidation](s14-6-consolidation.md) · [Gate][gate]

## Candidate and release evidence

| Item | Verified state |
| --- | --- |
| Candidate | Draft PR #160, `93be693f7890cf553fb70293ca43dcef34361ead`, conflict-free against live `main` `1c685b61afc511e24e4e410a9ade2608c8790c0c`. GitHub comparison `18dcd66181b7578791d6327e08201fec1a2afe77` matches the local comparison. The standing code checks and draft proof evidence are recorded. The separate Netlify status returned `failure`. [Draft PR][pr] · [Merge-readiness evidence][checks] |
| Exact-head suites | The unchanged candidate carries the Next12 actual execution of 282/0/0 DB, 124/0/0 focused frontend, 40/0/0 Edge, 20/0/0 assessment and 14/0/0 rollback in pass/fail/skip order. Both exact-head GitHub Actions runs returned `completed, success`. [Executed commands][priorCheck] · [Regression][regression] · [Assessment][assessment] |
| Candidate copy fix | The repeated-hour regression returned `0 pass / 1 fail / 0 skip` on PR #160. The handoff lineage of `3ec357d48edcb0f90d5074f399c8816af6a7a2c9` returned `11/0/0` founder and `126/0/0` scheduling. Scheduling Release Engineering owns approved candidate integration and exact-head verification. [D10 policy and branch evidence][policy] |
| Preview publication | Exact-head deploy `6b0e7d6e8dbb5c8f46eb8ffa` returned `"state":"error"`, `"published_at":null` and `Failed during stage 'building site': Build script returned non-zero exit code: 2`. The designated hostname maps to PR #92. Scheduling Release Engineering owns recording the approved exact-head origin and matching build marker once published. David's existing item 11 owns the Deploy Previews binding and rebuild. [Netlify deploy][deploy] · [Origin and key receipt][checks] |
| Preview migration receipt | Zero applies and receipts. The direct route probe returned `curl: (56) CONNECT tunnel failed, response 403` and `HTTP 000`. The Managed Cloud Environment admin owns restoring the approved direct route and verifying an origin response. The preview Supabase admin then owns applies, catalog, ledger, cron and control receipts. [Prepared apply and receipt][schema] |
| Production SQL | Nine forwards and nine paired rollbacks, ordered for forward apply and reverse rollback. The candidate comparison verified `18/18` SQL bodies and `4/4` pinned original blobs byte for byte. Exact concurrent `public.appointments` index and rollback source remains a separate R12-2/R12-5 owner gap. The standing package is **unapplied**. [Full prepared SQL][sql] · [Byte comparison and index discrepancy][schema] |
| One-pass verification | Carries fixed fixture roles and inputs, the 24 ordered actions and evidence, exact-candidate and origin conditions, and the S14-3 receipt dependency. Hosted acceptance also needs approved fixture, closer roster and native app delivery receipts. [Next14 one-pass continuation][onepass] · [Step-level evidence and owners][local] |
| D10 policy | Installed local job evidence carries `request_auto_decline_minutes = 45`, pending at 44:59, auto-declined at 45:00 and return to the original host's open blocks. Native registrar, sender and receipt, approved closer roster, managed expiry and copy integration retain the owners recorded in S14-5. [All 13 policy rows][policy] |
| Locked production baseline | Provider returned deploy `6b08f18e7db6bef5873e5d1e` with `state:ready`, `locked:true`, `context:production`, `branch:main` and `published_at:2026-11-27T03:02:06.229Z` (November 26, 2026 at 21:02 CST). [Production baseline][production] |

## Production switch-over on David's word

**Unexecuted in every part in Next14.** Preconditions are David's express authorization, an approved publishing candidate incorporating the copy fix, green standing checks and all 24 hosted proof steps passed on that exact head, the closed preview migration and index receipt, and the verified production migration set with paired rollbacks. Release Engineering reconfirms the exact tested candidate and live main, the locked November 26 baseline, the installed production ledger and catalog, a validated recovery point, and the reconciled ordering of the approved index and rollback. [Candidate and checks][checks] · [Policy fix evidence][policy] · [Preview migration receipt][schema] · [Full SQL and rollbacks][sql] · [Production lock][production]

1. After the preconditions are evidenced and on David's word, merge PR #160 or its approved merge-ready successor to main. Record the resulting release SHA.
2. Apply the verified, confirmed-unapplied production migration set in the prepared dependency order, with its paired rollbacks and recovery point on hand. Record each provider receipt and ledger result. Apply the separately approved index after its exact forward and rollback SQL and dependency order have been reconciled.
3. Deliberately publish production from the locked November 26 baseline. Record the baseline and new deploy IDs, release SHA and production runtime identity.
4. Verify production before directing the team to use scheduling. Set and evidence one founder availability window, then complete and evidence one open-block booking and one request-mode booking through host approval. Record the booking states and resulting artifacts.

## David list

Existing action-board item 11 is the Netlify Deploy Previews binding and PR #160 rebuild. [Exact packaged action](s14-6-consolidation.md#david-list)

[establishment]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/289b39c714b7a940fdc125b4e0e222ad8b4c8f2b/docs/engineering/scheduling-next14/s14-1-establishment.md
[gate]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/86c6df8e69f61701e92cd1678bd1c4100f239955/docs/engineering/scheduling-next14/s14-2-gate.md
[local]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/86c6df8e69f61701e92cd1678bd1c4100f239955/docs/engineering/scheduling-next14/s14-2-local-remainder.md
[onepass]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/86c6df8e69f61701e92cd1678bd1c4100f239955/docs/engineering/scheduling-next14/s14-2-one-pass-verification.md
[schema]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/b4e1a36a9909607da5d5d6d826251cc0dd7d4718/docs/engineering/scheduling-next14/s14-3-preview-migration-receipt.md
[checks]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/41754e5ce737f9d46e5cd2ea9f367bfdc7e81ad1/docs/engineering/scheduling-next14/s14-4-merge-readiness.md
[policy]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/84386abf7977a81bd91ebc60408929e8f4afd7d7/docs/engineering/scheduling-next14/s14-5-d10-booking-policy.md
[pr]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/160
[deploy]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b0e7d6e8dbb5c8f46eb8ffa
[production]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b08f18e7db6bef5873e5d1e
[sql]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/7c453ad845e21e6d75074579ae67104240e9c339/docs/engineering/scheduling-next12/s12-3-production-migration-set.md
[prior]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/c797f8849df838603930ff6bd1525281eda8ceab/docs/engineering/scheduling-next13/release-package.md
[priorCheck]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/b81c280fa64e6932738a8cada5670229aff64a6f/docs/engineering/scheduling-next12/s12-4-merge-readiness.md
[regression]: https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46602393204
[assessment]: https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46602393299
