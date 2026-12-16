# Vitality Roadmap source recovery · December 16, 2026

**Held for DT review.** This branch contains offline source verification, the combined input adapter and server integration code. The authenticated V3 history and the approved scoring and writing implementations remain unavailable. No live route, grant, migration, runtime configuration, member write or deployment is included.

The recovery version is `rva-v4-source-recovery-20261216.1`. SHA-256 over the exact bytes of [the manifest](../../config/roadmap-v4-recovery.json), including its final newline, is `4c79600c0a523054691e0ae771159dca7b1933f3f9b1c6bd8625d026c0355396`. Its status is `incomplete` and `approved` is false. Using that digest as a scoring lock fails before the input reader runs.

## Evidence and provenance

The manifest records 17 archived paths by commit and SHA-256 and 38 local files by SHA-256. The initial search covered 622 branches, 356 advertised PR heads, 2,810 reachable commits and 10,598 blobs. The previous local-only recovery commit `215176a4` could not be resolved in Git, GitHub or the available task attachments. This branch rebuilds from the recovered upstream work.

| Source | Verified finding | Limits |
| --- | --- | --- |
| [Issue 57 handoff](https://github.com/eaglevisiondigital/revitalizedacademy/blob/fc6737415da36b4306afa0060a525eca2f1131ca/docs/orchestration/issue-57/handoff.json) | Identifies `codex/roadmap-v3-intelligence` at `cbc1a925913867dab27777bd28c3fc36c9b04b68` and five exact file hashes. The processing and voice files matched. Both named MK10 and Holistic Clarity Welcome source documents matched independently. | `config/roadmap-v3/foundation.json`, `js/vitality-roadmap-v3-intelligence.cjs` and `tests/roadmap-v3-intelligence.cjs` unavailable. The 42 reported checks were historical. Serving equivalence remains unverified. |
| November 3 synthetic guide and two review PDFs | The examples identify `v3-evidence-coaching-candidate-20261103-v1` and the guide names source `8aef2789`. The manifest records all three file hashes. | The examples are explicitly unscored and the source commit did not resolve. |
| [Deployed review asset receipt](../../config/roadmap-v4-review-source.json) | The pinned portal script embeds the November 17 proposed questionnaire policy and 12 proposed rubrics. It reads previously computed values. Nine of 15 dependencies matched. See the six rows marked missing for original paths and hashes. | Reformatting the embedded policy would not recover its original bytes, calculation code, adoption or revision history. |
| [Round 35](https://github.com/eaglevisiondigital/revitalizedacademy/blob/5212b98e19115ea7bda05714263c5b24db2803c2/docs/operations/r35g-5-v4-20261201.md) and [PR 214](https://github.com/eaglevisiondigital/revitalizedacademy/pull/214) | Recovered the stage file, generator, preparation, projection and two original test files at `2a6c9bf6fa30912f2b634a8f5bd961e4feeb70f8`. The local projection shares its validators with the private generator and rejects sparse arrays. | These tests supply a scoring function. They do not establish an approved formula. |
| Legacy processing and Founder review | The legacy documents identify the internal V1 pipeline, B2.1 and unapproved B6 components. The saved correction is bound by a commitment over the private version, sequence and SHA-256 of PostgreSQL proposal JSONB text. | The separate authenticated gateway's original and edited snapshots, author, timestamp, parent, content hash and adoption events are still required to establish complete history. |

### Founder input trace

[The private-source index](../../config/roadmap-v4-inventory.json) uses one-way references. The corresponding record IDs, message text, case facts, report content, consultation and questionnaire answers stay out of this public repository. Rows are sorted by source ID. The positions below are one-based in the `founder` array. [The indexer](../../scripts/backend/v4-source-inventory.cjs) specifies the exact tuples and UTF-8 SHA-256 calculation.

| Rows | Topic | Treatment |
| --- | --- | --- |
| 1–3 | October scoring foundation, Driver priorities, relative weights, separate budget and Spectrum limits | Cross-reference the October 14 workbook and October 15 response. No new coefficient or threshold. |
| 4–8 | Lab visibility and A/B/C feedback, especially multiple symptoms affecting daily life | Preserve as review evidence. No fit to individual scores. |
| 9 | Seven qualitative decisions on daily impact, habits, unresolved inputs and priority | Cross-reference J20-C01 through J20-C07 at `39ebc602`. |
| 10–19 | Saving and amending the initial review, citation problems and additional questionnaire requests | Preserve submitted answers. Keep disruption, duration, frequency and separately reported severity distinct. |
| 20–22 | MK10, Holistic Clarity, supplement and feedback on both synthetic examples | Preserve all 45 vetted passages with original Driver, page, conditions, text and document hashes in [the direction file](../../config/roadmap-narrative/founder-direction-v2.json). All 45 matched their cited PDF pages after alphanumeric normalization. The November 3 answers are pinned separately. |
| 23–28 | Graph and saving feedback, initial overview and plan direction, hydration and hormone examples | Keep personal rewrites as case evidence. Preserve earlier instructions for comparison. |
| 29–30 | Stage priority and the November 30 presentation revision | Use the two documented patterns only. One or two Strengths paragraphs and three or four individual priorities come from the later direction. The coach plan has two phases and reviews at 10, 20, 30 and 40 days. |
| 31–32 | December member score updates and intake integration | Do not use ongoing adherence signals to generate a baseline score. |

The separate November 4 editorial PDF covers 25 questions. The manifest binds each page to its original question ID, mark and comment digest where present. Six approvals, eleven revisions and eight rejections apply to questionnaire editing only. Fifteen comment digests use the added text spans in reading order joined by a newline. No questions are activated.

### Knowledge Base

The active Basecamp vault contained 144 uploads with one recorded version each and 23 documents across the root and ten folders. The comparison uses the first confirmed three-report availability on November 21 at 22:00:37 UTC. A precise serving cutoff is missing. There were 146 earlier records. No earlier record had an updated timestamp after that observation. The connector exposes current document HTML and upload versions.

| Added | Records | Content verified | Notes |
| --- | ---: | ---: | --- |
| Nov 22 | 16 | 15 | Fifteen transcript files and one workshop. Two transcript titles share identical bytes. Both workshop comments are separately indexed. |
| Dec 7 | 1 | 1 | Hygiene article |
| Dec 9 | 4 | 3 | Three Living Diet uploads duplicate October file hashes. The Main Dishes bytes could not be verified. |

Of 167 records, 107 have upload hashes and 23 have HTML hashes. Metadata-only records comprise 31 truncated files, two unreturned PDFs, one over the connector limit and three private consultations or plan examples. A content hash proves identity only. The source index makes no automatic scoring, consent or methodology decisions.

## Integration boundaries

- [Input](../../scripts/backend/v4-member-input.cjs) checks the server-bound member, contact, source and two independent revisions of the enrolled Adult self projection. It validates the conditional question catalog, preserves the single documented MK4 reverse equivalent and excludes identifying intake fields. Self-perception cannot populate the stage signals.
- [Revision comparison](../../scripts/backend/v4-revision-diff.cjs) consumes an already authenticated private export. It checks the linked versions, immutable original and stable paths. It compares adjacent versions, including reversions, across 95 text paths and 13 score proposal slots for the documented case. Keep all resulting digests private. This utility cannot verify the gateway's event MACs or recover absent events.
- [Generation](../../scripts/backend/v4-founder-draft.cjs) requires a trusted registry that has already authenticated the exact runtime and its adoption. It verifies calibration bytes before reading inputs, runs stage selection before scoring, validates all 12 Driver values and overall, requires complete cited sections and checks the separate private plan. The approved stage mapping, scorer and composer are missing. No runtime is registered here.
- [Reading](../../scripts/backend/v4-founder-read.cjs) addresses a single held V4 draft by report, revision and digest. It verifies the current Founder grant before and after loading and checks both content hashes. It never adds a fourth row to the existing three-row list. The two deployed V3 guards, all existing data and all member surfaces remain unchanged. The authenticated store, atomic insertion and portal wiring remain outstanding.

## Verification

Run from the repo root with Node 24.22.3. The archive check requires local access to the cited commits.

```sh
node scripts/backend/v4-verify-recovery.cjs --archive
node scripts/backend/v4-fictional.cjs
node --test --test-reporter=spec tests/v4-*.cjs tests/health-questions.cjs tests/member-profile-score.cjs
```

With the original pinned static asset available locally, set `RVA_FOUNDER_JS` to its absolute path for the additional byte-level test. The standard run passed 58 checks, or 59 with the original asset. This includes the 21 recovered checks. The unchanged PR 214 archive also passed 21/21 independently. At `19c07b532eb3a91b6d70dae9d9fdc768703408e2` the recovered B2.1, B6, processing, narrative and voice suites passed 132/132.

The fresh local fixture exercised 150 assessment keys and 209 retained intake keys. The legacy V2 composer returned 12 Driver reviews, 35 applicable directions and zero complete scores. Its serialized copy retained all delivery holds. Full-score plumbing tests use explicit test doubles and a separate pre-existing synthetic arithmetic case. No hosted fictional V4 or real-member generation is claimed.
