# Scheduling Next Round 13 release package

**MODE L: NOT PRODUCTION READY**

Hosted scheduling acceptance stands at **0/18 carried and 0/24 total**, all 24 unrun. The local remainder stands at **18 CLOSED LOCAL, 2 HOSTED-ONLY and 4 DIAGNOSED-AND-OWNED**. The exact-head Netlify Deploy Preview is unpublished and the direct preview database route returned CONNECT 403. [Consolidation](s13-6-consolidation.md) · [Opening gate][gate] · [Local remainder][local]

## Candidate and release evidence

| Item | Verified state |
| --- | --- |
| Candidate evidence | Draft PR #160 at `93be693f7890cf553fb70293ca43dcef34361ead` is open, unmerged and conflict-free against live main `1c685b61afc511e24e4e410a9ade2608c8790c0c`. The exact-head standing code suites and draft proof supply the bundle's merge-readiness evidence. The separate Netlify preview check returned `failure`. [Draft PR #160][pr] · [Merge evidence][checks] |
| Standing exact-head checks | Next12's S12-4 execution and S12-6 consolidation reported **282/0/0 database, 124/0/0 frontend, 40/0/0 Edge, 20/0/0 assessment and 14/0/0 rollback**, in pass/fail/skip order. The head is unchanged. Next13's GitHub readback returned `46602393204 Backend and public regression gate: completed, success` and `46602393299 Assessment regression checks: completed, success`. [Commands and outputs][checks] |
| Candidate prerequisite from S13-5 | The new regression on PR #160 reproduced a daylight-transition copy-forward error. The source window zone was replaced with the founder's zone and the opening time shifted. Fix `3ec357d48edcb0f90d5074f399c8816af6a7a2c9` passed 10 focused tests and all 125 scheduling tests, with zero failures and skips, on the S13-5 branch. Scheduling Release Engineering owns carrying the fix into the approved release candidate and re-verifying the resulting exact head. [Policy and test outputs][policy] |
| Preview publication | Exact-head deploy `6b0e7d6e8dbb5c8f46eb8ffa` returned `state:error`, `published_at:null` and `Failed during stage 'building site': Build script returned non-zero exit code: 2`. Existing David action-board item 11 is the Deploy Previews build binding and rebuild. Scheduling Release Engineering owns reconciling the approved exact-head origin and matching `/scheduling-build.json`. Provider metadata binds the historical designated hostname to PR #92. [Netlify deploy][deploy] · [Gate][gate] · [Exact item 11](s13-6-consolidation.md#david-list) |
| Preview migration receipt | Zero provider applies, receipts or hosted fixtures. Managed Cloud Environment administration owns restoring and verifying the approved direct route to `ferlxtisjxdvkjkgkqiy.supabase.co` after `curl: (56) CONNECT tunnel failed, response 403` and HTTP `000`. The authorized preview Supabase administrator then owns the provider, migration ledger, catalog, cron and fixture readbacks. [Ordered apply set and receipt form][schema] |
| Production migrations and rollbacks | The standing Next12 SQL package carries forward unchanged and unapplied. It contains nine forwards and nine paired rollbacks in dependency and reverse rollback order, with `18/18` exact candidate SQL bodies and `4/4` pinned original byte matches. The R12-2/R12-5 migration owners hold the separate `public.appointments` index, rollback and ordering gap. [Complete forward and rollback SQL][sql] · [Verification and source gap][schema] |
| One-pass hosted verification | The S13-2 continuation carries the standing runbook's fixed inputs, actors, 24 ordered actions, exact evidence and recording form, plus publication, route, fixture, index and owner prerequisites. [Next13 continuation][onepass] |
| D10 booking policy | Installed local configuration and the actual expiry job evidenced the ruled 45-minute deadline, preservation of approved requests and a return to open slots. Native registrar, sender and device receipt, the approved closer roster, managed expiry and the copy-forward candidate change remain assigned in the policy record. [All 13 policy rows and outputs][policy] |
| Locked production baseline | Provider readback returned current deploy `6b08f18e7db6bef5873e5d1e`, `state:ready`, `locked:true`, `context:production`, `branch:main`, and `published_at:2026-11-27T03:02:06.229Z` (November 26, 2026 at 21:02 CST). [Netlify production baseline][production] |

## Production switch-over on David's word

**Status in Next13: unexecuted in every part.** Preconditions are David's express authorization, an exact publishing candidate that incorporates the verified copy-forward fix and passes the required checks, all 24 hosted proof steps passed on that same exact candidate, the closed preview migration and index receipt, and a verified production SQL package with paired rollbacks. Release Engineering reconfirms live main and the tested head, the production lock and baseline, a validated recovery point, the production ledger and catalog, and the reconciled ordering of the approved index and rollback. [Merge evidence][checks] · [S13-5 candidate prerequisite][policy] · [Preview migration receipt][schema] · [SQL and rollbacks][sql] · [Locked baseline][production]

1. On David's word and once those preconditions are evidenced, merge PR #160 or its approved merge-ready successor to main and record the resulting release SHA.
2. Apply the verified, confirmed-unapplied production migrations in the prepared dependency order, with paired rollbacks and the recovery point on hand. Record each provider receipt and ledger readback. Apply the separately approved index in its reconciled order after its exact forward and rollback SQL have been supplied and verified.
3. Deliberately publish production from the locked November 26 baseline. Record the baseline and new deploy IDs, release SHA and production runtime identity.
4. On production, set and evidence one founder availability window. Complete and evidence one open-block booking and one request-mode booking through host approval. Record the resulting booking states and generated artifacts before directing the team to use the scheduler.

## David list

Existing action-board item 11 is the Netlify Deploy Previews binding and PR #160 rebuild. [Exact packaged action](s13-6-consolidation.md#david-list)

[pr]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/160
[deploy]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b0e7d6e8dbb5c8f46eb8ffa
[production]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b08f18e7db6bef5873e5d1e
[gate]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/1eb21a949300ff679a3aaf8b15ae5422a61e9832/docs/engineering/scheduling-next13/s13-2-gate.md
[local]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/1eb21a949300ff679a3aaf8b15ae5422a61e9832/docs/engineering/scheduling-next13/s13-2-local-remainder.md
[onepass]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/1eb21a949300ff679a3aaf8b15ae5422a61e9832/docs/engineering/scheduling-next13/s13-2-one-pass-verification.md
[schema]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/ef55cfdfae0e363782b6e2f74e8d2c6b938d1d29/docs/engineering/scheduling-next13/s13-3-preview-migration-receipt.md
[checks]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/f8ccf5545077a04f5b53d57be7de91efa1827eda/docs/engineering/scheduling-next13/s13-4-merge-readiness.md
[policy]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/288ce706bb398985c12c9d6d2ebaafbf515d8d38/docs/engineering/scheduling-next13/s13-5-d10-booking-policy.md
[sql]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/7c453ad845e21e6d75074579ae67104240e9c339/docs/engineering/scheduling-next12/s12-3-production-migration-set.md
