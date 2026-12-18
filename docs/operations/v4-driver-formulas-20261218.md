# V4 Driver verification · December 18, 2026

**Blocked for individual calibration.** The [Driver evaluator](../../scripts/backend/v4-driver-formulas.cjs) executes twelve final arithmetic expressions. Only two of the twelve have general questionnaire mappings in the [prior working policy](v4-working-calibration-20261217.md). The ten symptom-based Drivers can be checked at the all-negative boundary. A single unresolved finding or required input still prevents a complete Roadmap. No private script, answer, target range, contact identifier or case document is included here.

## Evidence and conflicts

* The original October 12 developer handoff, SHA-256 `9d153d256331c4e58b544469f9ba93610de7ae5ed9fadc54332b72f3a9b1730d`, expressly retires the September 50/30/20 stress index on page 2. The September overview uses multiplication for symptom ranking and lists additive factors for symptom burden. Neither determines a current questionnaire score.
* The [October 15 corrections](https://github.com/eaglevisiondigital/revitalizedacademy/blob/3fb981342ab8b92d2d0114891c614384235e147c/VITALITY-ROADMAP-JUSTYN-SCORING-RESPONSE-20261015.md) replace the old 1.3/1.0 proposal. B2.1 removes the financial deduction. The [October 20 decisions](https://github.com/eaglevisiondigital/revitalizedacademy/blob/39ebc602e5a4fbc9ce235ef8bc5e8b36a4352af4/VITALITY-ROADMAP-JUSTYN-DECISIONS-20261020.md) prioritize symptoms and daily impact, preserve a habit effect without symptoms and forbid duplicated concerns or invented measurements. They do not supply coefficients.
* The October review distinguishes severity from disruption, calls attention to severe infrequent symptoms and warns against ignoring symptoms when a domain is self-rated highly. A positive finding remains unresolved even at 10/10. The proposal bands are case checks only. Later authenticated corrections must take precedence. The November 3 original DOCX verified all 40 response locators across 12 sections. Its coaching guidance does not establish additional numeric conversions.
* The November 17 [self-report proposal](../../config/roadmap-v4-review-source.json) uses different inputs from the earlier factual model. The [December 17 working rules](../../config/roadmap-v4-working.json) use a weighted mean of declared consistency items. The later tracking instructions distinguish the baseline from subsequent mission activity. The evaluator never converts confidence into demonstrated proficiency or applies later tracking to a starting score.

## What computes

For the November 17 arithmetic, let P denote reported concern and S denote mapped support. The ordinary expression is 0.75 × (100 − P) + 0.25 × S. A diagnostic reads only the documented endpoints, with identical consistency responses so unknown relative weights cancel. The two [synthetic assessments](../../tests/fixtures/v4-score-member.cjs) explicitly deny every applicable listed finding and report no mapped domain limitation. The negative-screen boundary follows the [pinned B2 rule](../../js/vitality-roadmap-b2-engine.js) with all applicable screens checked together. It is a working interpretation, with no claim of health, classification, Founder approval or safety clearance. An absent, declined, invalid, contradictory or inapplicable answer cannot establish that boundary.

| Position | Driver | Lower fixture | Upper fixture | General questionnaire status |
|---|---|---:|---:|---|
| D1 | Cellular Hydration | 75 | 100 | UNSETTLED. Current concern, including Other, and distinct findings |
| D2 | Systemic Detoxification | 75 | 100 | UNSETTLED. Current concern and distinct findings across active systems and reproductive pathway |
| D3 | Electrobiology Rhythms | 75 | 100 | UNSETTLED. Current concern and distinct findings |
| D4 | The Living Diet | 75 | 100 | UNSETTLED. Current concern and distinct findings, including shared digestive reports |
| D5 | Functional Training | 100 | 100 | UNSETTLED. Current concern and distinct findings. Both fixtures use the verified maximum program |
| D6 | Holistic Recovery | 75 | 100 | UNSETTLED. Current concern, distinct findings across four screens and combination with perceived sleep limitation |
| D7 | Gastrointestinal Renovation | 75 | 100 | UNSETTLED. Current concern, distinct bowel and GI findings and combination with perceived digestive limitation |
| D8 | Hormone Balancing | 100 | 100 | UNSETTLED. Current concern and distinct findings across applicable pathways. Formula is 100 − P without S |
| D9 | Neural Repatterning | 75 | 100 | UNSETTLED. Current concern, distinct findings and combination with perceived mental clarity limitation |
| D10 | Momentum Regimens | 0 | 100 | P from routine friction, S from daily habit consistency. Crossed endpoints give 25 and 75 |
| D11 | Mentality Realignment | 75 | 100 | UNSETTLED. Current concern, distinct findings and combination with perceived emotional well-being limitation |
| D12 | Wise Budgeting | 0 | 100 | Mean of planning and preparedness. Either crossed endpoint gives 50. Separate from health |

The [private policy loader](../../scripts/backend/v4-policy-evidence.cjs) requires the complete pinned Founder script. The Preview deploy metadata confirmed the isolated November 30 build. Its static host was outside the permitted network scope. The Netlify file API denied access and the other reachable Preview assets returned 404. The [earlier original-byte tests](../../tests/v4-working-math.cjs) establish the D10 and D12 endpoints. Those results could be replayed independently, but the private label tables could not be reverified in full. No substitute script or extrapolation was used.

## Historical concern arithmetic

The October 12 proposal on pages 3–5 is now executable separately for normalized measurements with one reviewed primary owner per finding. Intensity is multiplied by 0.65 + 0.20 × frequency/100 + 0.10 × duration/100 + 0.05 × symptom impact/100. Distinct current findings use the peak plus 0.65 × (100 − peak) × (1 − product of the remaining fractions of the next four). Unlike the older B2 simulation's mean, this matches the handoff's product. The larger of that burden and independent functional limitation is the factual concern. Six item values of 70, 35, 15, 15, 15 and 5 give burden **81.715965625**. The sixth finding remains visible in the calculation trace.

**UNSETTLED for the later self-report model.** The questionnaire asks how disruptive a finding is. It lacks independently measured intensity, unique symptom days and per-finding life impact. Some duration categories span multiple historical bands. A person's overall impact cannot be copied to each finding. The handoff does not establish how to aggregate the later self-report constructs, combine four perceived limitations, or attribute shared reports numerically. The historical proposal stays isolated. No scalar override or historical case value reaches the member-facing application.

## Reproduce

Run the following from the repository root. The original PDF and Founder script, when available, stay in private storage. Set `RVA_V4_HANDOFF_PDF` for the additional handoff hash check and `RVA_FOUNDER_JS` for the original policy recheck. The [unit suite](../../tests/v4-driver-formulas.cjs) checks all 24 symptom screens against the enrolled catalog, including 190 named choices plus Hydration Other.

```sh
node --test --test-reporter=spec tests/v4-driver-formulas.cjs tests/v4-assessment-scoring.cjs
python3 scripts/backend/v4-verify-november.py "$RVA_NOVEMBER_DOCX"
```
