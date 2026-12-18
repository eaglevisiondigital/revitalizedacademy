# V4 score and correction checks · 18 December 2026

**Held for calibration.** Three fictional assessments produced thirteen numeric results apiece at explicit questionnaire endpoints. None supports a complete Roadmap. Each had a negative symptom screen for every applicable question. The two documented priority patterns need positive evidence, and the conversion of positive current symptoms to reported concern is still unsettled. There was no personal calculation, authenticated historical replay or Founder approval.

## Calculations

[Assessment scoring](../../scripts/backend/v4-assessment-scoring.cjs) preserves the [validated assessment and intake](../../scripts/backend/v4-member-input.cjs), selects a documented pattern before scoring and calls the [Driver evaluator](v4-driver-formulas-20261218.md). The private implementation checks the computed health values and overall against the original arithmetic function. It requires the exact private policy bytes. The isolated endpoint calculation cannot substitute for that policy in the [generation runtime](v4-private-runtime-20261218.md).

The [October 12 handoff](v4-driver-formulas-20261218.md), page 4, gives the same weighted maximum deficit as the [workbook](../../VITALITY-ROADMAP-FOUNDER-SCORING-WORKBOOK.md) and [B2.1](../../js/vitality-roadmap-b21-engine.js). The November 17 self-report expression uses ten supports. The working calculation applies the documented maximum to these ten values. The greatest health weight remains 1.4 with or without Hormone Balancing. The cross-version application still requires confirmation against the retained calculations and corrections. The older geometric overall and budget penalty conflict with the later self-report expression and separate budget direction.

| Component | Inputs and calculation |
| --- | --- |
| H | 100 minus the greater of overall interference and the sum of 75% peak concern and 25% weighted mean concern. Excludes Momentum Regimens and Wise Budgeting. |
| G | Maximum of (Driver weight ÷ 1.4) × (100 − support). Excludes Hormone Balancing and Wise Budgeting. |
| J | 80% weighted mean support plus 20% of (100 − G), over the same ten supports. |
| Overall | 75% H plus 25% J, without rounding. Financial preparedness cannot lower it. |

The [fixtures](../../tests/fixtures/v4-score-member.cjs) enter the enrolled reader with 147 active assessment fields, 209 retained intake fields and separate revisions. They contain no injected scores or symptom measurements. All use the highest documented training label, maximal perceived domain ratings and no overall interference. The lower fixture uses Never for the consistency items, maximal routine friction and the lowest budget choices. Only Functional Training contributes positive support, with weight 1.2 of 13.

| Fixture | D1 through D12 in review order | H | G | J | Overall |
| --- | --- | ---: | ---: | ---: | ---: |
| Lower | 75, 75, 75, 75, 100, 75, 75, 100, 75, 0, 75, 0 | 100 | 100 | 7.384615384615384 | 76.84615384615384 |
| Upper | 100 for each Driver | 100 | 0 | 100 | 100 |
| Mixed | 100, 100, 100, 75, 100, 100, 100, 100, 100, 25, 100, 50 | 100 | 92.85714285714288 | 73.42857142857143 | 93.35714285714286 |

The mixed case changes the Living Diet consistency answers to Never, with lower-end routine friction and planning choices. The 1.3 Living Diet weight contributes the only support deficit. A separate check changes only budget choices and routine friction. The separate budget falls to 0 and Momentum to 25 while overall stays 100. The highest recorded interference answer then reduces H to 0 and overall to 25. Explicit unknown water intake leaves Hydration and overall unscored. No post-assessment logging enters these calculations.

## Pattern limits

The [November 30 patterns](../../config/roadmap-v4-health-stages.json), Justyn's [October 15 examples](https://github.com/eaglevisiondigital/revitalizedacademy/blob/3fb981342ab8b92d2d0114891c614384235e147c/VITALITY-ROADMAP-JUSTYN-SCORING-RESPONSE-20261015.md) and verified KB row 25 describe cognitive and digestive priorities. The following conservative matches are implementation choices for review. They still need case validation.

- Dysregulated requires a direct affirmative answer to MK4 health75 and an explicit detailed finding of constipation, diarrhea, reflux, nausea or gas. For bloating, it requires bloating soon after meals and an affirmative health97 as well. Health97 combines bloating and heaviness so cannot establish bloating on its own.
- Impaired requires one reported cognitive finding, brain fog or memory problems. The same exact label must appear in the assessment's main symptom and in direct MK4 answers health2, health3 and health15. Health16, health75 and health97 must be explicit negatives.
- Both safety questions must be explicitly negative, including the question about self-harm. Ambiguous evidence, unsupported branches or reported diagnoses leave the pattern unresolved. The priority match is limited to reported observations. No label comes from self-perception, free-text interpretation, invented thresholds or a numeric score. Peace, Chronic and Chaos lack complete mappings. A duration label cannot establish distinct conditions or their impact.

## Private corrections

The exact October Rev 2 PDF and its verified Poppler text extraction yielded 12 assessment intervals and a distinct consultation interval for D2. These are proposals for one historical case. Their numbers stay private. The comparison uses the assessment interval, never a midpoint or consultation estimate. The PDF has no overall interval. This check establishes the availability of the ranges only.

The authorized reader must bind each historical case to its own raw record, contact and independent revisions. The normalized private replay record carries `reportId`, `sourceFingerprint`, `historyDigest`, `justynVersions`, `record`, `binding` and `inputDigest`. The input digest covers UTF-8 JSON.stringify of the array containing the binding and the exact mapped scoring input. Only the corresponding historical case has `octoberReview` with original `pdf` and `text` buffers. This is a new private interface. It does not imply that all historical records include the later intake. Missing historical inputs require reconciliation.

The [revision comparison](../../scripts/backend/v4-revision-diff.cjs) preserves every change, including restorations. The reader independently establishes authorship and the complete sequence for each case. Each changed numerical proposal attributed to Justyn takes precedence over the earlier same-case target. Editing a reason or citation alone leaves the numerical attribution unchanged. A withdrawal retires the target. The original range comparison stays visible in the audit without automatically becoming active again.

The numeric replay check requires a complete calculation on each of the three archived cases. Each of the 13 scores needs at least one active numeric comparison across the cohort, and every applicable comparison must match. This is a coverage check for the requested proof. It does not assert that Justyn supplied 13 targets. The audit lists untested scores (`withoutNumericTarget`), mismatches and unscored results separately. No missing target can be filled with a different person's result. The October PDF alone leaves overall untested. The full historical inputs, authorship, later edits and results remain unverified.

## Reproduction

Use Node 24 from the repository root. To verify the original intervals, set `RVA_V4_REV2_PDF` to the private PDF and `RVA_V4_REV2_TEXT` to the output of `pdftotext -layout` for that PDF. Keep both outside the repository. The private policy checks additionally require `RVA_FOUNDER_JS`. The recorded run used the original Rev 2 and October 12 documents. It lacked the private Founder script.

```sh
node --test --test-reporter=spec tests/v4-assessment-scoring.cjs tests/v4-driver-formulas.cjs tests/v4-formula-provenance.cjs tests/v4-scoring-preparation.cjs tests/v4-working-math.cjs
```
