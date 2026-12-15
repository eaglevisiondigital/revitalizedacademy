# ReVitalized Academy acceptance • December 15, 2026

**Release verdict — NOT DONE.** The enrollment payment link was enabled on the observed record. The request dialog did not establish TEST safety, the billing selector had no approved choice, and the Canadian checkout could not continue without a verified province. No checkout, charge, refund, void or financial correction was initiated. End-to-end collection and separate reversal audits remain open.

[Payments and all named items A–L](priorities.md) · [130 Academy features and 16 comparison-only rows](inventory.md) · [31 review actions](actions.md) · [Role walks](roles.md) · [107 Help checks](help.md) · [126 recipe checks](recipe-audit.md) · [Pricing review](price-review.md) · [83 additional suites](regressions.md)

| Scope | Total | DONE | NOT DONE | UNPROVEN |
|---|---|---|---|---|
| Academy inventory | 130 | 1 | 27 | 102 |
| Other product only | 16 | 0 | 0 | 16 |
| December 14 actions | 31 | 1 | 2 | 28 |
| Named priorities A–L | 12 | 0 | 8 | 4 |

These lists overlap. An item counts as **DONE** only at the level stated. The verified inventory result concerns the hosting stack. The closed review action is a read-only count reconciliation. No complete paid member, independent coach, advocate or owner journey received a live pass. **NOT DONE** identifies a demonstrated gap or a required action still outstanding. **UNPROVEN** indicates insufficient evidence. The additional comparison rows are explicitly designated for another product. No corresponding Academy implementation was assumed.

## Payment path and review order

1. [#350](https://github.com/eaglevisiondigital/revitalizedacademy/pull/350) protects the payment-request action, handles missing location and billing-plan prerequisites and corrects protected-term writes during internal subscription saves. The saved subscription alone cannot prove collection. [#336](https://github.com/eaglevisiondigital/revitalizedacademy/pull/336) has a separate managed workflow and revokes the legacy editing grant. Reconcile those permissions and paths before release. Its 59 unit and 70 database checks used mocked transports.
2. Finance must approve the program, cadence, currency, commitment and test fixtures. Require an explicit verified TEST state before movement. Verify payer consent, a single collection, the resulting invoice and ledger, an eligible refund and a separate eligible same-day void. Match actor, time, reason and final balance without recording restricted identifiers. Privately reconcile historical discrepancies before considering any further action.
3. [#353](https://github.com/eaglevisiondigital/revitalizedacademy/pull/353) provides provisional ledger and reporting work. UTC activity totals cannot establish settled batches. Referral signup alone cannot establish paid revenue by advocate. Reconcile those sources separately before using financial figures.

## Draft changes and isolated proof

| PR | Revision | Scope | Evidence |
|---|---|---|---|
| [#350](https://github.com/eaglevisiondigital/revitalizedacademy/pull/350) | a58bc24be | Verify checkout safety and preserve enrollment terms on subscription saves | 54 payment tests, 56 database tests, 156 browser checks at three widths and 33 focused lifecycle and release tests. |
| [#347](https://github.com/eaglevisiondigital/revitalizedacademy/pull/347) | 6ceb8a7ea | Honor the selected People scope on staff invitations | 22 targeted checks. Chromium captured the missing scope and its corrected value. |
| [#348](https://github.com/eaglevisiondigital/revitalizedacademy/pull/348) | dfb99d658 | Add versioned agreement drafts and controlled plan attachment | 30 UI tests, 59 lifecycle database tests and 473 full UTC backend tests. Fixture walk at two widths. |
| [#349](https://github.com/eaglevisiondigital/revitalizedacademy/pull/349) | f6164df8d | Hold imported recipe calculations during editorial review | 28 database and 25 focused checks. 126 simulated cases at each of two widths. 131 baseline frontend tests. |
| [#351](https://github.com/eaglevisiondigital/revitalizedacademy/pull/351) | 77790b917 | Explain confirmation requirements and correct coaching access guidance | Six checks against a local overlay of the served assets. The source run passed 29 and skipped the three cases requiring that overlay. |
| [#352](https://github.com/eaglevisiondigital/revitalizedacademy/pull/352) | 8b0ecf771 | Count scheduled weekly habits and reserve full progress for completed targets | 136 frontend, 24 frozen Edge and 469 UTC backend tests. Separately rehearsed the member-app SQL. |
| [#353](https://github.com/eaglevisiondigital/revitalizedacademy/pull/353) | c1b2ddab4 | Add restricted billing reports and a redacted owner ledger export | Seven database and 19 reporting, session and build checks. Local Chromium verified a redacted export at three widths. |

The seven revisions were checked against base `74043781e5d3354581279fada603ee7778b6d742`. Each was open, unmerged and in draft. Netlify automatically reported an error during its build stage for each preview, with exit code 2 and no publication. No hosted TEST build of these changes was verified. The default production builder requires locked inputs and rejects a preview context. The summary status does not, on its own, identify the exact remote failing step. Do not bypass that restriction to obtain a preview.

A disposable PostgreSQL 17.12 database with pgvector 0.8.0 restored the 36 preview migrations and 48 mainline migrations in separate templates. The four proposed mainline migrations and their database tests ran together in a temporary source copy. **484 of 484 passed in UTC.** This excluded the separate member-app migration in #352, exercised in its matching fixture. It did not combine the static packages or include the managed billing schema from #336.

Several proposals touch the same portal entry point, asset allowlist, build scripts, lifecycle tests or release tests. Review them together against the current locked tree. The checked-in enrollment screen and served screen differ. The older source failed a quarterly price fixture that passed against the downloaded script. Avoid replacing working hosted behavior with the earlier source. No branch was merged.

## Evidence and limits

- The live application script and platform control plane agreed on the production project before database inspection. Reads used read-only transactions with rollback. No remote migration, production data write, external delivery, account repair or publication was performed.
- Fresh public HTTPS reads and Chromium checked entry screens, rendered assets, access gates, menu, FAQ and password recovery navigation. GET responses were fetched through a TLS-verifying client. Submissions, external media and authenticated activity were excluded. A 390 px home view measured 398 px wide. Member support returned 404. The staff shell requested missing import assets.
- The baseline passed 131 frontend tests and 195 JavaScript syntax checks. The database gate passed 468 of 469 in the default time zone and 469 of 469 in UTC. The failure was the CAD prepayment calendar-month assertion. The payment proposal fixes the assertion. Separate Edge runs passed 54 cached checks and 25 checks using the repository runtime declarations and installed dependencies.
- The [supplementary suite register](regressions.md) records 459 passes, 180 failures and 14 skips. Four source-path retries passed 42 of 46. Remaining checks included configuration, nutrient forms and portal startup. Session refresh timed out waiting for modules. Food and exercise search clicks were intercepted in browser fixtures. Those results do not establish independent live defects.
- The role switcher completed 64 simulated states on retry. Client lifecycle and content checks passed 37 and 33 browser assertions. A restored onboarding trigger failed on differing row fields. The production function already uses separate branches. The corresponding existing trigger restored locally enabled the controlled advocate binding test. No actual Office access was granted.
- All 130 historical screenshot hashes matched receipts across 37 checks from [#338](../justyn-review/README.md), [#342](../justyn-basecamp/README.md) and #343. The role, commit and source receipt matter. The archived owner also served as the assigned coach. These captures support partial findings only.

## Remaining gates

The release owner controls an isolated hosted TEST build and matching schema. The role owners need approved independent test identities, inboxes and controlled sign-in evidence. The assessment owner must identify the precise numbered Other field and multi-select popup. Editorial owners must supply missing source methods and verify yields and quantities. The media owner needs to confirm the flagship video, transcript, approved mockup and access-controlled playback. Private account exceptions require separate verified ownership and authorized resolution.

No customer records, identity matches, restricted payment details, recipe text or full cross-product planning material are included in this repository report.
