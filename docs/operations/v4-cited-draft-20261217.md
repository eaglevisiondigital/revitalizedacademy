# V4 report generation and score sources · December 17, 2026

**Real generation remains held.** No real report or member score was created. The December 16 [recovery package](v4-source-recovery-20261216.md) has status `incomplete` and `approved: false`. A test with its exact bytes and matching SHA-256 returns `V4_CALIBRATION_UNAVAILABLE` before reading a questionnaire. No live V2 entry point, database migration, account, grant, member view or production configuration changed.

## What the recovered source establishes

The [proposal evidence](../../config/roadmap-v4-proposal-evidence.json) records byte offsets, lengths and SHA-256 hashes for twelve rubric objects on line 273 and the full questionnaire policy on line 356 of the exact archived `portal/v3-founder-review/founder.js`. Offsets count from zero and lengths count bytes. [The verifier](../../scripts/backend/v4-policy-evidence.cjs) checks the entire file before parsing the embedded JSON and never executes the archived script. It checks every range for an exact, unique match.

* Each Driver rubric references the November 3 questionnaire and an MK10 location. [The original DOCX check](../../scripts/backend/v4-verify-november.py) verified all 40 cited question numbers across 12 Driver sections and found a nonblank response under each. The check uses section names because the document orders Wise Budgeting and Momentum Regimens differently from the runtime. All twelve relative weights agree with the B2.1 candidate and embedded policy. All twelve rubrics say `PROPOSED_NOT_APPROVED`. The separate policy says `PROPOSED_PRIVATE_FOUNDER_REVIEW_NOT_B21_OR_VALIDATED_HEALTH`.
* All 42 coaching references match [the pinned supplement](../../config/roadmap-narrative/founder-direction-v2.json) by Driver, action ID, source document digest, page, approval state and text digest. Three of 45 retained directions have no matching rubric reference. All three carry `owner_decision_required` for `OD-MED-01`. The original PDF places the Wise Budgeting occurrence on page 8, consistent with the manifest. The [historical register](https://github.com/eaglevisiondigital/revitalizedacademy/blob/457e658817cb5a8e7fca1d8abfd597bc73d6d153/docs/founder-methodology/OWNER_DECISION_REGISTER.md) lists page 9. No held passage was activated.
* The older habit rubrics name 32 fields in the assessment catalog and 14 outside it. These counts describe a proposed measurement model. They say nothing about a member missing an answer. The separate questionnaire policy uses different constructs. No calculation mixes those two proposals or uses post-release daily activity to generate the baseline.

## Private generation path

[The server module](../../scripts/backend/v4-cited-draft.cjs) wraps the existing source-pinned generator and single-report reader. The server must authenticate the adopted version, exact implementation and source inventory outside the request. No production registry is installed.

1. `readApprovedRuntime` resolves the version and SHA-256 of independently approved calibration bytes and implementation. The new internal `scoreSources` field maps each of the twelve canonical Driver keys and `overall` to nonempty lists of allowed SHA-256 source digests. This is the interface for the new check. It makes no claim about a recovered historical file format.
2. `readCalibrationSource` returns original bytes by digest. Every source in the mapping must resolve and match before the generator reads the bound assessment and intake revisions. One source may support multiple scores.
3. The approved stage mapper runs first. An absent or conflicting stage stops the complete report. Each numeric score must have no missing inputs and carry one or more distinct `calibrationRefs` within its own approved list. Missing, duplicated or cross-Driver references halt processing before composition. No number is substituted or rounded.
4. The composer must return the complete report and separate plan. Only the specified section fields and score data survive. The document commits to the plan digest. The private reader checks both hashes, current Founder grant before and after loading, approved calibration bytes, stage, per-score references and completeness. All delivery paths stay held.
5. The [synthetic fixture](../../tests/fixtures/v4-cited-draft.cjs) exercises the flow with the existing B2.1 cognitive measurement scenario and existing example text. Its score references point to the exact B2/B2.1 engine and scenario files. This is a structural test only. It cannot score a real questionnaire. The [disposable preview](../../tests/fixtures/v4-review-db.cjs) commits the synthetic document, separate plan and calibration in a transaction. PostgreSQL verifies all three byte hashes.

Remaining dependencies are the authenticated V3 originals, revisions and methodology decisions, complete reusable KB and feedback evidence, adopted assessment and intake mapping, scoring and writing implementation, and an authenticated private storage and review integration. A source receipt alone does not establish authority to reuse a case, generate a report or grant access.

## Binding the calculation to the recovered records

The [evidence adapter](../../scripts/backend/v4-calibration-evidence.cjs) runs before the member input reader. Its interfaces are new server contracts for the current source snapshot. They do not describe the deployed gateway.

* The registry must bind the scorer, stage mapper and composer to the adopted bytes and verify adoption independently of the browser. The calibration includes three distinct `historyDigests` and an `inventoryDigest`. `readAuthenticatedEvidence` must authenticate the intended cohort, the gateway events and their completeness before returning the three normalized export buffers as `histories`. Each buffer must include its feedback and non-text events. Each entire buffer must match an adopted digest. The revision checker separately verifies the original, linked revisions and latest version. A digest comparison cannot validate an event MAC.
* The same private reader returns the verified `kb` and `feedback` inputs of the [original indexer](../../scripts/backend/v4-source-inventory.cjs) plus `readUpload(id, version)`. Preserve the original metadata-only reason for each initial gap and include the verified content SHA-256, name and byte count from the trusted export. The adapter reconstructs the initial index, rechecks all 37 original gaps against their exact bytes and replaces the metadata references in memory. The inventory digest is SHA-256 of UTF-8 JSON.stringify on the ordered array of three arrays, containing the 167 KB content commitments, the two workshop comment commitments and the 32 indexed Founder commitments. Only the authorized records may inform the approved implementation. The mapper receives no private history.
* The current [supplemental receipts](v4-kb-receipts-20261217.md) close one of those 37 gaps. The missing 36 are still required for this full comparison. The recovery manifest still fails before the evidence reader or the member reader runs. New or revised source material needs reconciliation against this dated inventory.
* Only the test harness enables `syntheticPreview` when constructing the generator. A synthetic calculation is rejected by the default member path. The [local Founder review proof](../engineering/v4-founder-preview/README.md) covers the separate transaction-bound approval check, both hold transitions and the empty issued-result reader. No gateway or release worker was installed.

## Reproduction

Run with Node 24.22.3 from the repository root and private copies of the pinned static script and the November 3 DOCX. Set `RVA_FOUNDER_JS` and `RVA_NOVEMBER_DOCX` to the corresponding paths. Without `RVA_FOUNDER_JS` the two byte-level checks are omitted. The archive check requires the referenced Git objects.

```sh
node scripts/backend/v4-verify-recovery.cjs --archive
node scripts/backend/v4-policy-evidence.cjs "$RVA_FOUNDER_JS" | cmp - config/roadmap-v4-proposal-evidence.json
python3 scripts/backend/v4-verify-november.py "$RVA_NOVEMBER_DOCX"
node --test --test-reporter=spec tests/v4-*.cjs tests/health-questions.cjs tests/member-profile-score.cjs
```
