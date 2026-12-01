# Scheduling Next Round 10 release package

**MODE A: NOT PRODUCTION READY**

Hosted booking acceptance stands at **0/18 carried steps and 0/24 total**. The 24 hosted steps are individually recorded as unrun. The exact candidate's source and test checks passed. Its Deploy Preview failed before publication, the preview database route returned CONNECT 403, and the preview migration receipt remains open. [Consolidation](s10-6-consolidation.md)

## Candidate and release evidence

| Item | Exact evidence |
| --- | --- |
| Candidate | Draft PR #160 at **93be693f7890cf553fb70293ca43dcef34361ead**. GitHub reports draft, open, unmerged and mergeable. |
| Current main | **1c685b61afc511e24e4e410a9ade2608c8790c0c**. GitHub's comparison ref **18dcd66181b7578791d6327e08201fec1a2afe77** has this main SHA and the exact candidate as parents. |
| Exact-candidate checks | Local pass/fail/skip counts are database **282/0/0**, focused frontend **124/0/0**, Edge **40/0/0**, assessment **20/0/0**, and rollback **14/0/0**. Both GitHub Actions workflows returned success. The regression workflow includes the frozen all-functions Deno type check. |
| Preview publication | Netlify deploy **6b0e7d6e8dbb5c8f46eb8ffa** returned **state: error**, **published_at: null** and **Failed during stage 'building site': Build script returned non-zero exit code: 2**. Netlify's Deploy Preview Builds binding for RVA_R12_PREVIEW_PUBLISHABLE_KEY is absent. The Codex binding is ready. |
| Preview migration receipt | Zero apply receipts and zero hosted database fixture results. The preview Supabase route reached CONNECT 403. The preview administrator owns the approved preview-only apply, ledger, index and fixture receipt after the Cloud network administrator restores the exact route. |
| Production migration and rollback set | Nine forward SQL files and nine paired rollbacks, verified **18/18 exact bytes** against the closing candidate. The package remains unapplied. The approved concurrent appointments index source and rollback remain a separate record gap owned by the R12-2 and R12-5 migration owners. |
| Hosted booking proof | Mode A acceptance record with **0/18** and **0/24**. The existing one-pass artifact identifies the historical fixture sequence. The Next10 acceptance record carries the expanded 24-step proof requirements. |
| Production baseline | Netlify returned current deploy **6b08f18e7db6bef5873e5d1e**, **state: ready**, **locked: true**. Its production publication is dated November 26, 2026 at 21:02 CST. |

[Draft PR #160][pr] · [Checks and publication][s104] · [Regression job][regression] · [Assessment job][assessment] · [Preview receipt and owners][s103] · [Full ordered SQL and rollback files][sql] · [24-step acceptance record][s102] · [Inherited one-pass artifact][onepass] · [Hash and provenance][s101] · [Locked production deploy][production]

## David's production switch-over

**Status in Next10: unexecuted.** This single reserved release step requires David's express authorization, full hosted proof on the exact published candidate, closure of the preview migration and index receipts, and verification of the ordered production migrations and their paired rollbacks. Release Engineering must reconfirm the candidate, current main, production lock and baseline deploy, recovery point, catalog and migration ledger. Preserve booking and audit data, and review the window rollback guard before release.

1. With David's word and the preconditions evidenced, merge the verified draft candidate PR #160 to main and record the release SHA.
2. Apply only the required confirmed-unapplied production migrations in the [ordered package][sql]. Keep the paired rollback files and validated restore point on hand. Record provider receipts and ledger read-back. Apply the separately approved index SQL only once its source, sequence and rollback are reconciled.
3. Deliberately publish the exact release from the locked November 26 production baseline. Record the previous and newly published deploy IDs, the release SHA and production runtime identity.
4. With authorized production users and real scheduling activity, verify a founder's availability window, one open-block booking and one request-mode booking through its approval. Record each result on production before directing the team to use it. The production verification uses authorized real activity and no synthetic fixtures.

[Production SQL and recovery procedures][sql] · [Production baseline receipt][s104] · [Round 9 release package](../scheduling-next9/release-package.md)

## David list

The Codex binding and two-host Netlify allowlist passed their read-backs. The remaining scoped binding and rebuild belong to David when he is the authorized Netlify project admin, or to the authorized Netlify project admin. The exact steps are quoted in the consolidation. [Scoped provider action](s10-6-consolidation.md#david-list)

[pr]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/160
[s101]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/70ca2a665abeaa03deca9e8ab1218e236106ebe9/docs/engineering/scheduling-next10/s10-1-establishment.md#s9-2--mode-readback-and-hosted-proof
[s102]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/241f766f7a04307d3c4d91b085d61f108daf2501/docs/engineering/scheduling-next10/s10-2-hosted-acceptance.md
[s103]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/faacc08cdef436e3c8ea07f925c8e00ac3a36d04/docs/engineering/scheduling-next10/s10-3-preview-migration-receipt.md
[sql]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/faacc08cdef436e3c8ea07f925c8e00ac3a36d04/docs/engineering/scheduling-next10/s10-3-production-migration-set.md
[s104]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/7b58101ecc8b0c343eb09ce3d3e5bc4049827e46/docs/engineering/scheduling-next10/s10-4-merge-readiness.md
[regression]: https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46602393204/job/142486620484
[assessment]: https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46602393299/job/142486621126
[production]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b08f18e7db6bef5873e5d1e
[onepass]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/732016fec5c56cde8acd4aee36c1a1e5c4d5264a/docs/engineering/scheduling-next8/s8-2-one-pass-hosted-verification.md
