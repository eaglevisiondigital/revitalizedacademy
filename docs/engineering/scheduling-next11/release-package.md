# Scheduling Next Round 11 release package

**MODE L: NOT PRODUCTION READY**

Hosted acceptance is **0/18 carried and 0/24 total**. The exact-head Netlify Deploy Preview is unpublished. The direct preview database route returned CONNECT 403. The local remainder stands at 18 CLOSED LOCAL, 2 HOSTED-ONLY and 4 DIAGNOSED-AND-OWNED. [Consolidation](s11-6-consolidation.md) · [Gate][gate] · [All 24 local remainder rows][local]

## Candidate and release evidence

| Item | Evidence |
| --- | --- |
| Exact draft candidate | PR #160 at `93be693f7890cf553fb70293ca43dcef34361ead`, GitHub open, draft, unmerged and mergeable. GitHub and the local comparison agree that the candidate is conflict-free against live main `1c685b61afc511e24e4e410a9ade2608c8790c0c`. The candidate meets the bundle's code and conflict criteria for merge-readiness, with the hosted proof state recorded on the draft PR. [PR #160][pr] · [Merge evidence][checks] |
| Exact-candidate checks | Fresh local DB **282/0/0**, focused frontend **124/0/0**, Edge **40/0/0**, assessment **20/0/0**, rollback **14/0/0**. GitHub Actions regression `46602393204` and assessment `46602393299` reported `status=completed conclusion=success`. The exact-head Netlify deploy check reported `failure`. [Commands and output][checks] |
| Preview publication | Deploy `6b0e7d6e8dbb5c8f46eb8ffa` returned `state:error`, `published_at:null`, `Failed during stage 'building site': Build script returned non-zero exit code: 2`. Receipt verification awaits exact-head publication. The Netlify Builds binding for Deploy Previews was absent in the provider name-only reads. [Gate][gate] · [Publication and item 11][checks] |
| Preview migration receipt | Zero live applies, provider receipts or hosted database fixtures. Managed Cloud Environment administration owns restoring `ferlxtisjxdvkjkgkqiy.supabase.co` after `curl: (56) CONNECT tunnel failed, response 403` and `HTTP 000`. The preview Supabase administrator owns the preview apply, ledger, index, cron and fixture receipt after route restoration. [Preview receipt and ordered method][schema] |
| Production migration and rollback set | Nine forward SQL files with nine paired rollbacks in dependency order. **18/18** files match the current candidate and prior package byte for byte, and **4/4** pinned originals match their source branches. The package is unapplied. R12-2 and R12-5 migration owners hold the separate approved concurrent `public.appointments` index source, paired rollback and sequencing gap. [Full SQL and rollbacks][sql] |
| Hosted verification | The re-issued one-pass package records the exact-head gate, fixture and isolation readbacks, fixed inputs, 24 ordered actions, required output, dependency owners and pass/fail evidence form. [One-pass package][onepass] |
| D10 policy | Local job trigger and configuration verified the ruled 45-minute deadline. Native sender and receipt, approved closer roster, and hosted policy proof remain open and owned. [Policy table][policy] |
| Production baseline | Netlify independently read current deploy `6b08f18e7db6bef5873e5d1e`, `state:ready`, `locked:true`, `context:production`, `branch:main`, `published_at:2026-11-27T03:02:06.229Z` (November 26, 2026 at 21:02 CST). [Locked baseline][production] |

## Production switch-over on David's word

**Status in Next11: unexecuted.** This named release step requires David's express authorization, all 24 hosted proof steps passed on the same published exact-head candidate, a closed preview migration and index receipt, and a verified production migration set with paired rollbacks. Release Engineering reconfirms current main, the tested candidate and check status, production lock and baseline, recovery point, production catalog and migration ledger, and the approved index and rollback ordering. The team uses the production scheduler only after the final verification below.

1. With the preconditions evidenced and on David's word, merge PR #160 or its verified merge-ready successor to main and record the release SHA.
2. Apply the confirmed-unapplied production migrations in package order, with the paired rollbacks and validated recovery point on hand. Record each provider receipt and the migration ledger. Apply the separately approved index only once the exact forward and rollback SQL and ordering are reconciled.
3. Deliberately publish the release from the locked November 26 baseline. Record both deploy IDs, the release SHA and the production runtime identity.
4. With authorized real production activity, set and evidence one founder availability window, one open-block booking, and one request-mode booking through host approval. Record the result of each, including the generated booking effects, before directing the team to use it.

## David list

Action-board item 11 is carried in its agreed form in the consolidation. [David list](s11-6-consolidation.md#david-list)

[pr]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/160
[gate]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/6330a5bab064eeeab498fa807b98bab4deaf0d41/docs/engineering/scheduling-next11/s11-2-gate.md
[local]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/c0622a645d2a51bd04ff4b03dbda03ea82787637/docs/engineering/scheduling-next11/s11-2-local-remainder.md
[onepass]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/c0622a645d2a51bd04ff4b03dbda03ea82787637/docs/engineering/scheduling-next11/s11-2-one-pass-verification.md
[schema]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/a1022a1b40e5aa3c845a32ad813b9967ed50b41f/docs/engineering/scheduling-next11/s11-3-preview-migration-receipt.md
[sql]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/a1022a1b40e5aa3c845a32ad813b9967ed50b41f/docs/engineering/scheduling-next11/s11-3-production-migration-set.md
[checks]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/17231f25cea7e8d79014310e5307c743c25a0e32/docs/engineering/scheduling-next11/s11-4-merge-readiness.md
[policy]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/20fa4d6256319bebc143cd83620a22e41aef21ea/docs/engineering/scheduling-next11/s11-5-d10-booking-policy.md
[production]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b08f18e7db6bef5873e5d1e
