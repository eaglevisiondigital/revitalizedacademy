# Scheduling Next18 release package

**MODE A: NOT PRODUCTION READY**

The exact candidate's preview served the matching build marker. Hosted acceptance is **0/18 carried and 0/24 total**, with Step 1 partially exercised and 23 steps unrun. The direct preview backend route, candidate's availability-copy repair and the release prerequisites below remain open. [Consolidation and handoff evidence](s18-6-consolidation.md)

| Release item | Evidence and owner |
| --- | --- |
| Draft PR #160 | `a51a4f00c229375c6ad8835dae93aa49a1dcdc56`, conflict-free against live main `bb35770b986bfd8a01601103818adabda407f8ca`. GitHub reported `mergeable:true` and `draft:true`. Exact-candidate LOCAL database 282/0/0, frontend 124/0/0, Edge 40/0/0, assessment 20/0/0 and rollback 14/0/0. Separate focused availability-copy regression failed on the candidate. Scheduling Release Engineering owns approved repair integration and exact-head proof. [Draft PR][pr] · [Candidate checks][candidate] · [Copy evidence][policy] |
| Preview and acceptance | Deploy `6b0ed26456a14862ba9b02d2` served `/scheduling-build.json` with `connect=200 HTTP=200` and the exact head and preview project. The public landing lacked the sign-in entry required by the standing acceptance sequence. Scheduling Release Engineering owns that path. Preview Supabase returned `curl: (56) CONNECT tunnel failed, response 403`, before an origin response. The Managed Cloud Environment admin owns direct route restoration and origin readback. [Gate][gate] · [24 ordered results][hosted] · [One-pass continuation][onepass] |
| Preview migration receipt | Zero hosted applies or provider receipts. The preview Supabase administrator owns exact-project binding, ledger, catalog, approved applies and hosted controls after route restoration. S18-3's isolated database recorded a conflict rejected by `scheduling_host_no_overlap` as `23P01` and passed the acceptance and no-duplicate controls, 5/0/0. [Receipt and local commands][migration] |
| Production migration and rollbacks | Nine forward SQL files and nine paired reverse-order rollbacks, verified byte for byte at the exact candidate and **unapplied in Next18**. Verification matched 18/18 source bodies and 4/4 pinned originals. The separate `public.appointments` concurrent index and rollback remain a named source gap owned by the R12-2 and R12-5 migration owners. [Ordered SQL and receipt form][migration] · [Full pinned SQL bodies][sql] |
| D10 policy and fixtures | Release SQL sets 45 minutes. Local timing and return-path evidence are carried. The preview administrators own exact-project fixture and scheduled-job receipts. The native push maintainer owns authenticated registration, native dispatch and synthetic device delivery. Preview Scheduling and authorized staff access administration own approved roster readback. [The fourteen policy rows][policy] · [Hosted fixture dependencies][onepass] |
| Locked production baseline and scheduling overlay | Netlify reports `6b08f18e7db6bef5873e5d1e` as current and locked. Scheduling Release Engineering owns verifying a scoped scheduling overlay against that approved snapshot. [Locked deploy][baseline] · [Overlay evidence][establishment] |

## Production switch-over on David's word

**Unexecuted in every part in Next18.** Preconditions are David's express authorization, an approved candidate incorporating the availability-copy repair, exact-head green checks, all 24 hosted steps passed on their named surfaces, closed preview migration and index receipts, a verified scoped scheduling overlay for the locked production build path, and the verified production SQL, paired rollbacks and recovery point on hand. Scheduling Release Engineering reconfirms live main, candidate and overlay, locked baseline, catalog and ledger, and the approved operation order for the independently reconciled index. [Consolidated owner actions](s18-6-consolidation.md) · [Ordered SQL][migration]

1. On David's word and with those preconditions evidenced, merge PR #160 to main and record the release SHA.
2. Apply the verified production migrations in dependency order with the paired rollbacks and validated recovery point available. Record each provider receipt and ledger readback, including the separately approved index at its reconciled dependency point.
3. Deliberately publish the approved scheduling build from the locked production baseline. Record the baseline and new deploy IDs, release SHA and runtime identity.
4. Verify a founder availability window on production, one open-block booking and one request-mode booking through approval, with evidence for each. Direct the team to production only after those checks.

## David list

Empty. [Verdict and current owners](s18-6-consolidation.md)

[pr]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/160
[establishment]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/af00ab0e0c1ffd4089311e9ceeaeea3daf7bbca8/docs/engineering/scheduling-next18/s18-1-establishment.md#historical-origin-and-production-scheduling-overlay
[gate]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/3a2b2b178f80177bb7932cd24564cfef5e99be72/docs/engineering/scheduling-next18/s18-2-gate.md
[hosted]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/3a2b2b178f80177bb7932cd24564cfef5e99be72/docs/engineering/scheduling-next18/s18-2-hosted-acceptance.md
[onepass]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/3a2b2b178f80177bb7932cd24564cfef5e99be72/docs/engineering/scheduling-next18/s18-2-one-pass-verification.md
[migration]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/859a57d5e26fb6c1c0911656e3bec1186e38ad07/docs/engineering/scheduling-next18/s18-3-preview-migration-receipt.md
[candidate]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/442f5f1539809083860e4195cf8456d9877277da/docs/engineering/scheduling-next18/s18-4-merge-readiness.md
[policy]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/c197b69b2c4f81a9982ec51129a119c3a42f481e/docs/engineering/scheduling-next18/s18-5-d10-booking-policy.md
[sql]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/7c453ad845e21e6d75074579ae67104240e9c339/docs/engineering/scheduling-next12/s12-3-production-migration-set.md
[baseline]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b08f18e7db6bef5873e5d1e
