# V4 working calibration · 17 December 2026

**Adopted for offline Founder review, incomplete for individual generation.** The [working decision](../../config/roadmap-v4-working.json) pins the exact serialized rules and implementation of `rva-v4-working-20261217.1`. No prior approval of the historical proposals is asserted. The original recovery manifest stays intact. No deployment, private export, per-person value, live route, production change or publication is included.

## Evidence and decisions

[Working calibration](../../scripts/backend/v4-working-calibration.cjs) checks the recovered source pins and binds 32 indexed Founder references, a 167-row KB inventory with 131 content commitments, two comments and 36 named positions without original bytes. The private loader rehashes each of the 35 teaching uploads it cites, including each record's source tuple. It rejects substitutions before loading the pinned questionnaire policy. The index and anchor hashes do not certify any unseen material.

- Use the current matrix and the November 3 section names to reconcile the Driver order. The original document check covers 40 answers. Preserve October 15 relative weights and the seven October 20 qualitative decisions. Keep budgeting outside health and stage. Keep post-assessment tracking out of the baseline.
- Retain 45 cited coaching passages. Use the original same-Driver conditions for review suggestions. Three passages need the outstanding owner decision and two require uncollected context. The review queue contains citation IDs and evidence fields. Determining that a reference is relevant does not establish a prescription or a causal link.
- Preserve the November 22–30 graph, goal-specific explanations, stage priority, strengths and individual priorities. The precise two stage patterns and plan dates come from the [stage file](../../config/roadmap-v4-health-stages.json) and [projection](../../scripts/backend/v4-review-projection.cjs). A single documented match requires independently established observations. A self-selected stage cannot supply them.
- Use the exact November 17 self-report policy for the working arithmetic. The older geometric model assumes different measurements. The weighted mean of multiple declared consistency items is a working interpretation based on the policy's weights and the historical workbook. It remains separate from the missing historical adapter. No numerical value is transferred from any earlier case.

## Calculation coverage

[Working math](../../scripts/backend/v4-working-math.cjs) verifies the original Founder script and source map. It evaluates exact labels for support, training program, routine friction, budget, global interference and four optional perceived ratings. Preserve disruption, frequency and persistence separately. Group applicable exact duplicates under one operational owner in matrix and registry order. Preserve every observation, flag missing details and refer linked-only attribution for review. Never derive clinical causality or a zero from an unknown.

Momentum Regimens and Wise Budgeting can be evaluated from complete matching labels. The other ten Drivers need the combination of a finding's three dimensions, the aggregation across distinct findings and, where applicable, the relation to reported domain limitation. Overall also needs the weighted maximum support gap on the ten support constructs. The detached arithmetic helper exercises supplied synthetic components only. It has no registered scoring authority or access to member records.

The current generation preflight returns `V4_CALIBRATION_UNAVAILABLE` before any member read. A complete run requires authenticated case histories and calculation traces, the remaining source content, grounded input-to-stage and scoring rules, the case-informed composer and the authorized combined input with its independently bound revisions. Pending sources remain visible even when a partial working rule can be exercised. The [held draft checks](v4-cited-draft-20261217.md) and release boundary are unchanged.

## Reproduction

Run from the repository root. Private fixtures remain outside the repository. The KB directory contains numbered original uploads using one-based inventory positions and a sibling `rechecked.json` containing their trusted receipt tuples. The receipt fields are `n`, `id`, `folder`, `type`, `version`, `created`, `updated`, `byte_size` and `sha256`.

```sh
node scripts/backend/v4-verify-recovery.cjs --archive
node scripts/backend/v4-kb-receipts.cjs /absolute/private/kb/private-proof
export RVA_FOUNDER_JS=/absolute/private/founder.js
export RVA_V4_KB_ORIGINALS=/absolute/private/kb/original
python3 scripts/backend/v4-verify-november.py "$RVA_V4_KB_ORIGINALS/130.raw"
node --test --test-reporter=spec tests/v4-*.cjs tests/health-questions.cjs tests/member-profile-score.cjs
```

With original sources, 89 checks passed, including nine working-calibration checks. The independent [browser proof](../engineering/v4-founder-preview/README.md) again passed with fictional records and temporary grants. It verifies the review boundary independently of the working arithmetic and establishes no hosted account access.
