# V4 calibration review · 18 December 2026

**Blocked for personal generation and release.** This draft combines PR #392 at `2b0af2a4` with main at `59496153`. Both build logs and both versions of the changed intake sources were preserved. No new grants, hosted migration, deployment, member result or message.

| Requirement | Evidence in this round | Outstanding |
| --- | --- | --- |
| [Current Basecamp KB](v4-source-status-20261218.md) | Two traversals of 11 folders reconciled all 167 current identities. 108 uploads and 23 document bodies matched, 125 distinct SHA-256 values. | 36 originals. 31 ordinary texts and two private consultation records were truncated. Two PDF transfers closed and a third exceeded 10 MB. The prior private plan ZIP is verified. |
| [Year of corrections](v4-extended-evidence-20261218.md) | 776 visible Basecamp records, 408 rehashed text bodies, 179 of 182 chat attachments, 33 of 37 other uploads and 14 precedence decisions. | No coverage attestation for 18 December 2025 through 13 August 2026 or unseen channels. No authenticated integrated V3 original or complete sequence of saves, reversions, reasons and latest Founder state. |
| [Mighty Networks](../../config/roadmap-v4-migration-inventory.json) | Full Drive pagination returned 240 videos and six other files. All 240 file IDs, names, folders, modification times, lengths and provider checksums were reconciled. The companion course ledger identifies 86 published lesson titles. | 198 distinct video hashes. The 85,632,120,112 bytes across all copies were not independently read or attributed to teaching passages. The catalog and TEST pointers cannot prove original lesson contents. |
| [Drivers](v4-driver-formulas-20261218.md) | Twelve arithmetic expressions run on supported operands. D10 and D12 have general questionnaire mappings in the prior policy. | Ten general mappings remain UNSETTLED. The full pinned Founder script was unavailable to recheck the two entire private label tables. |
| [Scores](v4-score-replay-20261218.md) | Three complete negative-screen fixtures produced all 13 numbers, with overall 76.84615384615384, 93.35714285714286 and 100. All 40 cited November responses were located. | No complete symptomatic case. No actual historical replay for any of the 13. October supplied 12 case-specific ranges and no overall target. |
| [Lookup](v4-roadmap-lookup-20261218.md) | A real sequence of 36 fictional questionnaire revisions was found without a linked free workflow. Mobile and desktop showed completion and no draft. | Actual revision pair unavailable in isolated TEST. The direct production path is unchanged. |
| [Private Roadmap and proof](v4-private-runtime-20261218.md) | The actual candidate returned a hold in the TEST Founder surface. Separate fictional storage readback displayed 13 values, 12 Drivers and the corrected plan at 390 and 1440 px. | Zero personal scores or reports. No authorized TEST snapshot or active hosted review binding, complete adoption, live OpenAI configuration or live generation. |

The stage and scoring checks do not intersect on a verified full case. Both currently supported stage patterns require reported findings. The current arithmetic demonstration requires negative screens. Using a default stage, copying values from a previous report or converting disruption into intensity would conceal this gap.

## Additional source accounting

The [reconciliation module](../../scripts/backend/v4-migration-inventory.cjs) preserves each Drive identity even when two entries share content. It checks the ordered TEST commitments and rehashes every imported text. A real generation requires an authenticated archive containing these extracts and streaming verification of each distinct media body. A source digest alone does not establish permission to use its content or an accurate transcript.

The TEST inventory contains 34 distinct extracts, 34 matching revisions and 183 chunks reproduced within their own parents. Thirty extracts reference Mighty posts. Four refer to PDFs already counted as KB 22, 47, 106 and 107. The TEST catalog contains 18 courses, 26 modules, one unrelated resource and 129 lessons. Six lessons have HTML and two have only descriptions. The remaining 121 rows contain 65 distinct media references and 56 duplicates. Nine media IDs match the Git catalog. The 64 normalized Drive title correspondences are leads only. These overlapping counts must not be added to the KB denominator.

The three private inventories identify source names, record links, usage and exclusions for annual input, migration and the integrated case. Neither those files nor personal records belong in this repository. The separate historical package and its internal checksum list were referenced in the handoff but unavailable as archive bytes. The saved copies of the 36 uploads still require original version comparisons.

## Reproduction

Run `npm ci --ignore-scripts` on Node 24 and `npm run test:v4`. The two PostgreSQL contracts use the pinned disposable PGlite dependency. With Playwright and Chromium available, also run the following.

```sh
node tests/founder-roadmap-browser.cjs
node tests/roadmap-founder-presentation-browser.cjs
node tests/founder-v4-preview.cjs
node scripts/backend/v4-verify-recovery.cjs --archive
```

The local V4 suite passed 172 tests and skipped two checks that require the exact archived portal. The standard suite passed 242. Office recovery passed 99 and skipped two. All 245 checked JS files passed syntax checks. The standalone backend runner lacked a local PostgreSQL service on 55439. The frozen Edge checks lacked the JSR functions-js manifest in the local cache. CI separately checks the repository regression suites. No synthetic approval authorizes a release.

The optional private replay uses the directories in the linked verification notes. In the extended directory, `videos.json` is an array of objects containing id, title, folder, modified_time, size as a decimal string and sha as provider SHA-256. The KB recheck directory contains `test/refs.json`, the three ordered arrays of source, lesson and catalog commitments, and the original TEST text bytes in `test/K001.raw` through `test/K034.raw`. For a private runtime, supply these as `extended.migration` with videos, sources, lessons, catalog and a trusted readVideo(id) byte stream. Each source carries ref and bytes. Lesson and catalog rows carry ref. The adopted archive must separately cover all later records. Never expose a file path, grant, original lesson, report or session through a public route.
