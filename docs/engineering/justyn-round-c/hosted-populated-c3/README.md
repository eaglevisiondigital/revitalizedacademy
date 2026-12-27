# C3 · Populated Biometrics on draft #427

**PASS for the populated chart with a temporary synthetic TEST release.** All 12 values matched by driver across the issued Roadmap, the authenticated summary, the ring and the adjacent list. The starting score rounded to 93. The previously tested paid account still showed 92 with no driver numbers.

**Scope of the proof.** TEST had no pre-existing released `v4-calibrated` Roadmap. This check used a synthetic test version with that release state and marker. The V4 diagnostic itself reports `releaseEligible: false`. This verifies the display and read path only. A check with a separately approved, calibrated member release remains blocked until one is available in TEST. Both held V4 drafts were left untouched.

[Full Biometrics page](c3-member-biometrics.png) · [Desktop](c3-member-drivers.png) · [Mobile](c3-mobile-drivers.png) · [Paid member control](c3-paid-control.png)

![Biometrics with a starting score of 93 and the 12 individual drivers](c3-member-drivers.png)

## Score comparison

The [TEST source readback](released-test-source.json) records the values in the stored order. The [runner receipt](receipt.json) contains the results below. The runner matched labels to SVG driver keys independently of the array order. The TEST chart deliberately stored the rows in reverse display order.

| Driver | TEST source | Member summary | Ring | Labeled list | Result |
| --- | ---: | ---: | ---: | ---: | --- |
| Cellular Hydration | 100 | 100 | 100 | 100 | PASS |
| Systemic Detoxification | 100 | 100 | 100 | 100 | PASS |
| Electrobiology Rhythms | 100 | 100 | 100 | 100 | PASS |
| The Living Diet | 75 | 75 | 75 | 75 | PASS |
| Functional Training | 100 | 100 | 100 | 100 | PASS |
| Holistic Recovery | 100 | 100 | 100 | 100 | PASS |
| G.I. Renovation | 100 | 100 | 100 | 100 | PASS |
| Hormone Balancing | 100 | 100 | 100 | 100 | PASS |
| Neural Repatterning | 100 | 100 | 100 | 100 | PASS |
| Momentum Regimens | 25 | 25 | 25 | 25 | PASS |
| Mentality Realignment | 100 | 100 | 100 | 100 | PASS |
| Wise Budgeting | 50 | 50 | 50 | 50 | PASS |

**Center.** This migrated member had no current paid dashboard score. The paid dashboard RPC returned 403. The member profile summary returned 200 and supplied the released starting score of 93.35714285714286. The center showed **93** with the label “Starting score”. The paid control returned 200 with a dashboard score of 92 and 403 from its restricted profile summary. No driver scores were filled for that account.

## Source and reproduction

1. The [mixed synthetic case in #404](https://github.com/eaglevisiondigital/revitalizedacademy/blob/45672ee3f20a9492fff4d8def0b410b771fc4922/tests/v4-assessment-scoring.cjs#L85-L98) computes the 12 drivers and overall from fictional questionnaire answers. [Replay](replay.cjs) uses the repository's assessment evaluator and reproduces [the numbers](vector.json). Run it with Node 24 from a checkout of `45672ee3f20a9492fff4d8def0b410b771fc4922`, passing the absolute path of this replay script to Node. The scoring and driver formula suites passed 29 tests. This is an endpoint diagnostic, with no claim of approval for an individual.
2. The only temporary TEST row was version 2 of an existing synthetic member’s sent assessment. It was marked test-only, `state = released` and `scoring_version = v4-calibrated`. The stored `approved_snapshot.score` and `approved_snapshot.chart` matched the values from `private.client_roadmap_issued_results` both before and after the walk. The SHA-256 of the compact source JSON, excluding its own hash field, matches the receipt.
3. The [browser check](https://github.com/eaglevisiondigital/revitalizedacademy/blob/3940bf9601599d745f6c822a72b224c5c7dae660/tests/round-c/signed-metrics.cjs) observed the app’s own `member_health_questions` summary and verified each `calibrated_driver_scores` value against the readback and both displayed values. The runner compared the hosted chart script byte for byte with the PR. No browser responses were mocked or replaced.
4. The [#427 preview build change](https://github.com/eaglevisiondigital/revitalizedacademy/commit/9b799126884e5d569527703bfd02f46c2d8a81ad) lets the existing `justyn_test_member_access` service verify migrated TEST memberships on Biometrics. It is restricted to this staging host and project. The original paid check runs first. No payment records, database permissions, production files or scoring logic changed.
5. The runner signed out both members. Cleanup removed only the tagged synthetic version. The original release remained intact. A new authenticated read confirmed the original starting score of 81 and zero drivers.

[Actions run 52023965734](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/52023965734/job/160854546083) · [Netlify deploy 6b304b02](https://app.netlify.com/projects/revitalizedacademy/deploys/6b304b0272e49eae432e45e3) · [Original archive](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/52023965734/artifacts/17941970809)

The run used `https://deploy-preview-427--revitalizedacademy.netlify.app/member/progress/` with TEST `ferlxtisjxdvkjkgkqiy` on Dec 26, 2026, from 23:19:59 to 23:20:37 UTC. The original Actions ZIP SHA-256 was `48c44a6869fbd0b38d0ae41c0337f4c691a0aab3b74ac4a20be14e7a5a209a12`.
