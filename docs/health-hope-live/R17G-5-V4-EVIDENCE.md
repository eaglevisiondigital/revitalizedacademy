# Round 17 V4 and Founder restoration evidence

**Partial.** The calibration lock is held. This handoff generated zero V4 Roadmaps. Three static assets now have exact Git-backed provenance. The serving V4 pipeline, hosted audience separation, and Founder restoration acceptance remain open.

## Candidate lineage

The [R17-1 establishment record](https://github.com/eaglevisiondigital/revitalizedacademy/blob/codex/r17g-1-reconciliation/docs/operations/r17g-1-reconciliation-20261130.md) establishes the inherited facts and remaining record gaps. `git ls-remote origin` confirmed these candidate heads. This handoff branches directly from the R14 candidate `f215b815dab5fc9499e1929fef8c7062c5c908a7` to keep the draft diff scoped to the R17 work.

| Candidate | Head and contribution |
| --- | --- |
| [#162](https://github.com/eaglevisiondigital/revitalizedacademy/pull/162) | `2c559d1e4efdf3b5365da35a6e6eef787189c3bc` directly follows `d8ed7134c51a71f4b21b3dab2f3e1350c14d529f`. The advance retains all twelve recognized Driver choices and the four saved milestone reviews. The branch carries the Founder source receipts, V4 presentation and audience projection, and reusable-versus-individual correction method. |
| [#173](https://github.com/eaglevisiondigital/revitalizedacademy/pull/173) | `0e54fc0c07c774191c6386a73300293e4a7a4260`. Adds stage configuration, stage-first scoring preparation, and focused fictional tests on #162. |
| [#179](https://github.com/eaglevisiondigital/revitalizedacademy/pull/179) | `f215b815dab5fc9499e1929fef8c7062c5c908a7`. Adds two evidence files and inherits the #173 source. |
| [R15-5, #185](https://github.com/eaglevisiondigital/revitalizedacademy/pull/185) | `254b44b911a1560673bb6de061ecac59a60dcf30`, unshipped draft. `git diff --stat f215b81..254b44b` reported `2 files changed, 106 insertions(+)`, both evidence files. It recorded 22 local checks passing, a held lock, zero generations and unproven hosted separation. |
| [R16-5, #191](https://github.com/eaglevisiondigital/revitalizedacademy/pull/191) | `fa9a0631a3fb6af4e018cb52da88556b4143d665`, unshipped draft. `git diff --stat f215b81..fa9a063` reported `1 file changed, 100 insertions(+)`, the R16 evidence report. It recorded a 22-pass fictional re-observation, missing preview build bindings, a held lock and zero generations. |

**INDEPENDENT of #185 and #191** on calibration, generation, stage preparation, audience separation and Founder restoration. R17 references their evidence and branches from their common parent #179. The staged R17 diff is this evidence record. [R16 closing register](https://github.com/eaglevisiondigital/revitalizedacademy/pull/196)

## Calibration inventory and generation

| Input | Location, state and owner |
| --- | --- |
| Original V3 and latest complete committed revision chain | November 30 private Owner export. **Named record gap.** The authorized local session on David's Mac owns the export result with the original and latest snapshot identities, saved revision count, first/latest timestamps, per-revision authorship and 95-field/13-score comparison. R17-1 found these results absent from the accessible prior-round records and supplied inputs. David approved the private export November 30 at 14:20 Central in addition to the 06:26 owner-recovery approvals. The 14:20 wording was “Absolutely, I agree and I approve. Let's get it done.” The inherited local-session report records expiration of the served runtime's qualification at noon Central and no visible successor at 14:11–14:16. |
| Justyn's foundation direction and Founder scoring workbook | October 14. `VITALITY-ROADMAP-JUSTYN-DECISIONS-20261014.md` and `VITALITY-ROADMAP-FOUNDER-SCORING-WORKBOOK.md` at `7f39969`. Historical inputs. Methodology and release custodians own the approved versions and adoption receipts. |
| Justyn's qualitative direction | October 20. `VITALITY-ROADMAP-JUSTYN-DECISIONS-20261020.md` at `457e658`. The source records seven qualitative directions. The methodology custodian owns the exact referenced October 15 input and adoption receipt. |
| Justyn's supplementary direction | October 27. `config/roadmap-narrative/founder-direction-v2.json` at `457e658`. A local, opt-in manifest with a source digest. The methodology custodian owns the approved underlying source and adoption receipt. |
| Justyn's health-spectrum direction | November 29, relayed in the round record. Available at the scope recorded there. The remaining specifications are a **named input gap**, owned by Justyn through David and the team's questionnaire. |
| Justyn's V4 presentation and health-stage direction | November 30, relayed in the round record and pinned in `config/roadmap-v4-health-stages.json` at `d09c47a`. Available for preparation. It calls for one or two questionnaire-grounded Strengths paragraphs, three or four primary Drivers ahead of the remaining Drivers, and an internal coaching draft. |
| Justyn's Basecamp answers | November 30, 14:26 Central. The round record relays the Roadmap access extension request. The complete relayed answers file is unavailable in the supplied inputs. The access request awaits David's decision and carries to R17-6. |
| David's execution sequence | November 30, 05:43 Central, relayed in the round record. Reconcile the saved revisions, lock the calibration with all approved inputs, regenerate each requested Roadmap on the lock, then proceed to Founder pre-send review. |
| V3 baseline, MK10 terminology, Holistic Clarity, and intake cutoff | November 1 [issue #57](https://github.com/eaglevisiondigital/revitalizedacademy/issues/57) and its [source/approval matrix at `fad394e`](https://github.com/eaglevisiondigital/revitalizedacademy/blob/fad394ef683b711ba34866ec614bed71a26cee93/docs/orchestration/issue-57/REPORT.md). **Named record gaps.** The matrix identifies MK10 and Holistic Clarity Welcome pins with `latestVersionConfirmed=false`, 113 unapproved top-level intake submissions and an unverified Batch22 transfer. Release, methodology and intake custodians own the authoritative adopted versions, source hashes, approved item inventory, transfer evidence and cutoff. |
| Post-V3 Knowledge Base additions | The Coach Companion approved-source registry. November 29 commits `abcf446` and `1e8f1b5` locate its preview UI placement. **Named record gap.** The Knowledge Base custodian owns the approved per-item source identities, dates, provenance, digests and adoption decisions reconciled to the exact V3 cutoff. |

The authorized read-only aggregate on preview project `ferlxtisjxdvkjkgkqiy` returned `[]`, a re-observation of the empty preview registry view. Netlify deploy metadata for `6b0c1ebfbf8607f9827e863a` returned `state=ready`, `review_id=90`, and `commit_ref=abcf446d05fd4c100af3cb9300ba4252c3284e79` for the Knowledge Base placement. Both leave the adopted production source inventory open.

```sql
select status, count(*)::integer as source_count
from public.coach_companion_knowledge_sources
group by status order by status;
```

**Lock held.** R16's hold carries forward. The accessible records lack both the case correction chain and the signed-off calibration source inventory. A lock commit and approved rule counts are unavailable. Founder Roadmap engineering owns the versioned lock after the named custodians supply the records. The two requested full generations each close as a **named record gap** for their generation run ID and exact output inventory. Founder Roadmap engineering owns each generation against the lock and Founders own the final pre-send review. Zero Roadmaps were generated in R17-5. Client delivery stays disabled.

## Stage mechanism and serving pipeline

**Local source evidence.** Justyn's two configured patterns are Impaired (brain health, cognitive function, hydration and minerals) and Dysregulated (gut involvement in combination with bloating, digestive issues, or gut inflammation, then toxic exposure and overall diet review). `scripts/backend/v4-scoring-preparation.cjs:17–20` evaluates `matchHealthStage(observations ?? {})` before `await computeTotalHealthScore(scoringInput, healthStage)`. The scorer receives the selected stage and priorities. Unmatched or conflicting positive observations yield a null stage.

The unchanged local suite was re-observed with `NODE_PATH=/workspace/revitalizedacademy/node_modules node --test --test-reporter=spec tests/v4-scoring-preparation.cjs tests/v4-review-projection.cjs tests/portal-content-library.cjs tests/privacy-export-download.cjs`.

```text
✔ fictional brain observations send Impaired priorities to the scorer before it computes a total
✔ fictional gut observations send Dysregulated priorities to the scorer before it computes a total
✔ observations matching neither documented pattern fall through with no stage label
✔ conflicting pattern signals never choose a stage by configuration order
✔ lead proof controls the exact allowlist and never reads the internal plan
✔ scoped coach can read a separately bound 40-day plan
✔ saved milestone reviews are preserved in day order without mutating the private source
ℹ tests 22
ℹ pass 22
ℹ fail 0
ℹ skipped 0
```

**Diagnosed-and-owned.** For `REF` values `2c559d1`, `0e54fc0`, `f215b81`, `254b44b`, `fa9a063`, and `d4598c5`, `git grep -n -E 'prepareV4Scoring|createV4ReviewProjection' REF -- ':!docs' ':!tests' ':!CURRENT_BUILD_STATE.md'` yielded only definitions and exports wherever those modules existed. The historical `roadmap-processing` Function at `d4598c5` binds its existing `js/vitality-roadmap-processing.cjs`, which contains `score:null,stage:null`. A verified serving V4 entry point, approved scorer, and authoritative questionnaire-to-observation mapping remain unavailable. Founder Roadmap engineering owns binding those ports and verifying their call order through a pinned fictional serving run. The existing candidate stage mechanism has a local test path.

## Data separation and preview

The local lead fixture calls `authorize, presentation, authorize` and returns `revision, documentHash, strengths, priorities`. The scoped coach fixture also calls `plan` before final authorization and checks Days 1–10 `Practice and adjust`, Days 11–40 `Continue and review`, and milestone reviews on days `10, 20, 30, 40`. These checks re-observe the local source projection. The two exact generated revisions are still due.

| Required surface for each requested Roadmap | Closing form |
| --- | --- |
| Separately persisted internal draft | **Named record gap.** Founder Roadmap engineering owns the version-bound storage evidence and persisted phases/reviews after generation. |
| Lead response | **Diagnosed-and-owned.** Founder Roadmap engineering owns wiring the restricted presentation port and verifying the exact-version response without plan data or a plan read. |
| Hidden text | **Diagnosed-and-owned.** The preview platform owner owns the pinned candidate and bindings. The environment owner owns preview egress. Founder Roadmap engineering owns examining the rendered DOM of each generated revision. |
| Embedded data | **Diagnosed-and-owned.** The same preview prerequisites apply. Founder Roadmap engineering owns checking serialized payloads and embedded metadata on both versions. |
| Print, download and export | **Diagnosed-and-owned.** The same preview prerequisites apply. Founder Roadmap engineering owns the restricted projection integration and checking the actual version-bound outputs. PR #162 hosted UI and export coverage remains open. |

Hosted preview checks required access to the pinned Portal and designated preview backend. `curl --silent --show-error --output /dev/null --max-time 12 --write-out '%{url_effective} origin=%{http_code} connect=%{http_connect} exit=%{exitcode}\n' URL` returned the following. The environment owner holds the allowlist gap. This is a new task's reachability re-observation.

```text
curl: (56) CONNECT tunnel failed, response 403
https://deploy-preview-162--revitalizedacademy.netlify.app/portal/ origin=000 connect=403 exit=56
curl: (56) CONNECT tunnel failed, response 403
https://6b0c1ebfbf8607f9827e863a--revitalizedacademy.netlify.app/portal/ origin=000 connect=403 exit=56
curl: (56) CONNECT tunnel failed, response 403
https://ferlxtisjxdvkjkgkqiy.supabase.co/auth/v1/health origin=000 connect=403 exit=56
```

The standard preview build independently requires its own isolated staging project. `git show f215b81:config/staging-preview.json` resolves `bvooallokgfktssadsrv.supabase.co`, and `scripts/staging/config.cjs:28–32` enforces that project for recognized Netlify preview builds. The preview platform owner needs a separately pinned authorized candidate and matching designated-preview bindings.

## Founder restoration

The [retained static receipt](https://github.com/eaglevisiondigital/revitalizedacademy/blob/ae1da9798c26b0ba9af1c711eb638042ae881009/docs/health-hope-live/R12G-3-UPLOADED-STATIC-RECOVERY.md) for locked deploy `6b08f18e7db6bef5873e5d1e` documents the private archive arrival, 115 resolved local references, ten version-pinned editor assets and the historical renderer. It describes the calculated candidate editor's restore action binding the selected history version, expected current version/hash and reason. The [#162 continuation](R12G-3-V4-FOUNDER-REVIEW-PREPARATION.md) records that accepted saves and restores append a whole encrypted revision and preserve the original and previously committed snapshots. These are the carried source contract facts. Hosted restore acceptance and private revision-chain recovery hold separate evidence requirements.

**New exact-byte Git provenance.** `git ls-remote origin refs/pull/163/head refs/heads/codex/vitality-roadmap-b4-founder-workspace` returned `d4598c5e01c2bdf9abdbc5ae9ff50830ab98e557` and `05f213124949f0521db0cfbaa6c6d65e915742f2`. Each `git show REF:PATH | sha256sum` below matched the retained SHA-256 receipt. The two scripts have alternate paths in the historical Git branch.

| Git source | SHA-256 |
| --- | --- |
| `d4598c5:portal/index.html` | `9dc05ac090de42b59c8675b0259cc8898949ccb9b46e20f17318a04984cd5871` |
| `05f2131:js/vitality-roadmap-b4-coverage.js` | `2fe30c8bfc9a39da7e96394ecca897b87e05035c9fea9b0ba3e14ded91864781` |
| `05f2131:js/vitality-roadmap-b4-source-map.js` | `cbeab7a1c4a9efaa783da1d9f6a2d4ccdc21f3d7fd89d4e4a4f354bf623ff289` |

**Diagnosed-and-owned.** At `f215b81` and `d4598c5`, `git ls-tree -r REF -- portal/v3-founder-review portal/portal-roadmap-saved-review.js` returned zero rows. The Portal document lists the historical renderer and ten editor assets at those deployed paths. Nine of twelve exact static files remain unverified in Git, including `founder.js`, `host.js` and the historical renderer. `git grep -n -E 'integrated-review-v1|expected_document_hash|rva_review\.review_events' f215b81 d4598c5 -- scripts tests supabase portal netlify ':!supabase/baselines'` returned zero matches. The legacy Founder Function and integrated Founder Gateway have distinct contracts. The release custodian owns access to the retained static bundle and matched Gateway artifact. Founder Roadmap engineering owns an isolated build from those verified inputs and the fictional restore test that observes a new appended draft event and reads the original and prior revision. Preview platform and environment owners hold the binding and egress prerequisites.
