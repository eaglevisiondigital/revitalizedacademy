# Round 16 V4 and Founder restoration evidence

**Partial.** The candidate has Justyn’s stage-first preparation and a restricted review projection in local source. Calibration is held and this handoff generated zero V4 Roadmaps. Hosted generation, audience separation and restoration acceptance are open.

## Candidate lineage

| Source | GitHub readback and contribution |
| --- | --- |
| [#162](https://github.com/eaglevisiondigital/revitalizedacademy/pull/162) | `2c559d1e4efdf3b5365da35a6e6eef787189c3bc`. `git log --oneline --ancestry-path d8ed7134..2c559d1` returns `2c559d1 [skip netlify] Preserve all twelve V4 priorities and four coaching reviews`. The source prepares Strengths, primary Driver priorities, the correction classification method and the separate plan projection. |
| [#173](https://github.com/eaglevisiondigital/revitalizedacademy/pull/173) | `0e54fc0c07c774191c6386a73300293e4a7a4260`. Adds Justyn’s stage pattern configuration, stage-first preparation and fictional tests on #162. |
| [#179](https://github.com/eaglevisiondigital/revitalizedacademy/pull/179) | `f215b815dab5fc9499e1929fef8c7062c5c908a7`. The immediate base. `git diff --stat 0e54fc0..f215b81` reports `2 files changed, 83 insertions(+)`, both evidence files. |
| [#185](https://github.com/eaglevisiondigital/revitalizedacademy/pull/185) | `254b44b911a1560673bb6de061ecac59a60dcf30`, open draft. Stage preparation, calibration, generation, separation and Founder restoration are **INDEPENDENT** of this draft. `git diff --name-only f215b81..254b44b` returns `CURRENT_BUILD_STATE.md` and `docs/health-hope-live/R15G-5-V4-EVIDENCE.md`. R16 reads its historical evidence and branches from #179. R15 reported `The calibration lock is held, this handoff generated zero Roadmaps, and hosted separation is unproven for both requested Roadmaps.` |

## Calibration inputs and generation

| Input and location | State and owner |
| --- | --- |
| Original V3 and saved Founder revision chain for the calibration case, November 30, private Owner export | **Named record gap.** The approved private export results were absent from the available inputs. The authorized local Owner recovery session holds the original and latest complete snapshot identity, revision count, first/latest timestamps, per-revision authorship and the 95-text-field and 13-score-slot comparison. The November 30 14:20 Central approval is recorded in the round inputs. |
| Justyn’s foundation direction and Founder scoring workbook, October 14, `VITALITY-ROADMAP-JUSTYN-DECISIONS-20261014.md` and `VITALITY-ROADMAP-FOUNDER-SCORING-WORKBOOK.md` at `7f39969` | Historical source records available. V3 release and methodology custodians hold approved versions and adoption receipts. |
| Justyn’s qualitative calibration direction, October 20, `VITALITY-ROADMAP-JUSTYN-DECISIONS-20261020.md` at `457e658` | Available as recorded direction. V3 methodology custodian holds the underlying October 15 input and adoption record. |
| Justyn’s supplementary Founder notes, October 27, `config/roadmap-narrative/founder-direction-v2.json` at `457e658` | Available as a source-digested local direction manifest. The manifest declares `LOCAL ONLY; explicit opt-in; no deployed caller changed`. The methodology custodian holds the approved underlying source and adoption record. |
| Justyn’s health-spectrum and V4 direction, November 29–30, round record and `config/roadmap-v4-health-stages.json` | Available at the relayed scope. Strengths use one or two questionnaire-grounded paragraphs, and three or four primary Drivers appear ahead of the remaining Drivers. The 40-day plan is a separate coaching draft. Justyn, through David, holds the remaining stage patterns for the team’s questionnaire. |
| Justyn’s November 30 Basecamp answers | The round records a Roadmap access request. David owns the response to Justyn’s request. The complete relayed answer file is unavailable in the attached inputs, and the request is outside calibration and implementation. |
| David’s November 30 execution sequence | The round records verification of original and saved revisions, calibration on all approved inputs and regeneration on the lock before Founder pre-send edits. |
| V3 release baseline, MK10 terminology, Holistic Clarity and consented intake cutoff, November 1, [issue #57](https://github.com/eaglevisiondigital/revitalizedacademy/issues/57) | **Named record gaps.** Live issue readback names `V3 source manifest`, `MK10 authoritative 12-Driver terminology`, `Holistic Clarity gold-standard beginner content` and `as-yet-unapproved 113 top-level intake submissions`. Release, methodology and intake custodians hold the signed-off release/source identifiers, versions, hashes, approved intake scope and cutoff. |
| Approved post-V3 Knowledge Base additions, registry and November 29 UI placement commits `abcf446` and `1e8f1b5` | **Named record gap.** `git show --stat abcf446` returns a one-line Portal placement change. `git show --stat 1e8f1b5` returns Portal HTML, shell and regression changes. Netlify metadata for `6b0c1ebfbf8607f9827e863a` reads `state=ready`, `context=deploy-preview`, `review_id=90`, `commit_ref=abcf446d05fd4c100af3cb9300ba4252c3284e79`. The Knowledge Base custodian holds the approved registry version, per-source IDs, dates, provenance, digests and reconciliation against the V3 cutoff. |

**Lock held.** R15’s hold carries forward. The approved original and latest complete revision and source inventories are prerequisites to binding writing, methodology and individual-case classifications. There is no lock commit or approved rule count. Founder Roadmap engineering owns locking the reviewed artifact after the custodians supply those records.

**Two generation records carried separately.** Each requested full Roadmap has a named gap for its exact generation run ID and output inventory. Founder Roadmap engineering owns regeneration for each after the lock, preserving approved revisions and separate coaching storage. Founders own the final pre-send review. Delivery remains disabled.

## Local stage and audience behavior

Justyn’s two patterns live in `config/roadmap-v4-health-stages.json`. `scripts/backend/v4-scoring-preparation.cjs:17–20` executes `matchHealthStage(observations ?? {})` before `await computeTotalHealthScore(scoringInput, healthStage)`. The brain pattern prioritizes brain health, cognitive function, hydration and minerals. The gut pattern uses documented gut symptoms and then prioritizes toxic exposure and diet review. An absent or ambiguous match produces a null stage.

The unchanged local baseline was re-observed with `node --test --test-reporter=spec tests/v4-scoring-preparation.cjs tests/v4-review-projection.cjs tests/portal-content-library.cjs tests/privacy-export-download.cjs` using the workspace’s installed Node dependencies.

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

The local lead fixture reads `authorize, presentation, authorize` and returns `revision, documentHash, strengths, priorities`. The coach fixture adds `plan` before the final authorization check, with the separate phases Days 1–10 `Practice and adjust` and Days 11–40 `Continue and review` and reviews on Days `10, 20, 30, 40`.

**Diagnosed-and-owned.** `git grep -n -E 'prepareV4Scoring|createV4ReviewProjection' HEAD -- ':!docs' ':!tests'` returns only the definitions and exports. The normal candidate has no verified serving caller and an approved scoring runtime and authoritative questionnaire-to-observation mapping are outstanding. Founder Roadmap engineering owns connecting the approved scoring and projection ports and verifying their ordering through the serving pipeline.

| Required exact-version surface | Closing form for each of the two requested Roadmaps |
| --- | --- |
| Separately persisted internal coaching plan | **Named record gap.** Founder Roadmap engineering owns the exact generated revision and stored plan’s phase and review readback after calibration. |
| Lead response | **Diagnosed-and-owned.** The serving entry point and exact revisions are missing. Founder Roadmap engineering owns wiring the restricted projection and checking the response for each revision. |
| Hidden text | **Diagnosed-and-owned.** Preview reachability and pinned source bindings are open. Founder Roadmap engineering owns scanning the rendered DOM after the environment and preview platform owners fix the prerequisites. |
| Embedded data | **Diagnosed-and-owned.** Same prerequisites. Founder Roadmap engineering owns checking payloads for both exact revisions. |
| Print, download and export | **Diagnosed-and-owned.** PR #162 hosted coverage remains open. Founder Roadmap engineering owns verifying that each output reads the restricted projection after the environment and preview platform owners fix the prerequisites. |

## New local build and source evidence

A loopback-only synthetic run of `build(localEnv, output)` from `scripts/build-site.cjs` and a separate `config(previewEnv)` evaluation of `scripts/staging/config.cjs` for Netlify review 162 returned the following. The first probe checked existence in the generated directory and the `/portal/` HTML script references. The second inspected only whether the resolved preview project matches the round’s designated one.

```text
{"files":321,"environment":"local"}
portal/v3-founder-review/founder.js=false
portal/portal-roadmap-saved-review.js=false
scripts/backend/v4-scoring-preparation.cjs=false
scripts/backend/v4-review-projection.cjs=false
portal_references_founder_bundle=false
standard_preview_environment=staging project_meets_bundle=false
```

**Diagnosed-and-owned.** The standard candidate build lacks the recovered Founder runtime and its default preview configuration resolves a different staging project. The preview platform owner owns pinning a matching candidate and verifying its isolated configuration. The environment owner owns effective preview egress. Hosted Preview probes used `curl --silent --show-error --output /dev/null --max-time 12 --write-out '%{url_effective} origin=%{http_code} connect=%{http_connect} exit=%{exitcode}\n' URL`.

```text
curl: (56) CONNECT tunnel failed, response 403
https://deploy-preview-162--revitalizedacademy.netlify.app/portal/ origin=000 connect=403 exit=56
curl: (56) CONNECT tunnel failed, response 403
https://6b0c1ebfbf8607f9827e863a--revitalizedacademy.netlify.app/portal/ origin=000 connect=403 exit=56
curl: (56) CONNECT tunnel failed, response 403
https://ferlxtisjxdvkjkgkqiy.supabase.co/auth/v1/health origin=000 connect=403 exit=56
```

## Founder restoration

The existing source receipt for locked deploy `6b08f18e7db6bef5873e5d1e` identifies the retained Portal document, ten pinned V3 review assets, the historical saved-review renderer and 115 local references resolved. Its recorded `founder.js:451–458` contract selects a historical version, checks current expected hash/version and provides a reason for restore into a new draft. The #162 continuation records that accepted saves and restores append a whole encrypted report event, retain the original and advance the head. This closes the source-contract statement. Live restoration acceptance and any case-specific save history require their own evidence. [Static source receipt](https://github.com/eaglevisiondigital/revitalizedacademy/blob/ae1da9798c26b0ba9af1c711eb638042ae881009/docs/health-hope-live/R12G-3-UPLOADED-STATIC-RECOVERY.md) · [#162 continuation](R12G-3-V4-FOUNDER-REVIEW-PREPARATION.md)

The [Round 15 reconciliation](https://github.com/eaglevisiondigital/revitalizedacademy/blob/b7e7fe1067ec576b40709f4e9b28c184e40687df/docs/RVA_ROUND15_R15-1_RECONCILIATION.md) records `CLOSED — private static export arrived`. The artifact’s retained byte provenance and the separate protected report history have independent custody. The R16 local `git ls-tree -r 2c559d1 -- portal/v3-founder-review/ portal/portal-roadmap-saved-review.js` yielded zero rows. SHA-256 comparison disqualified the accessible substitute source from exact deploy provenance.

| Path tested with `git show REF:PATH \| sha256sum` | Local SHA-256 | Retained receipt SHA-256 |
| --- | --- | --- |
| `2c559d1:portal/index.html` | `b33a8764e5903c4ff08af01809d3ac4ecb654da4122439752fcc3ec084baf095` | `9dc05ac090de42b59c8675b0259cc8898949ccb9b46e20f17318a04984cd5871` |
| `c93d1ae0:portal/portal-roadmap-saved-review.js` | `020f5b91f131a6d429f59bcfb7fbc3adcc90b866179f84c7a3f8de859f97316a` | `7e2fdfebf5b915654d169d4080c5d3babccee0ff185b698851143cb3c79f50ff` |

**Diagnosed-and-owned.** The authorized release custodian holds the exact retained static bytes and serving Gateway artifact. Founder Roadmap engineering owns materializing a matched isolated build, using the version/hash contract to restore a fictional saved revision, and reading back a distinct appended draft event with the earlier versions still available. The preview platform and environment owners own the binding and egress prerequisites above. Justyn’s Roadmap access extension request awaits David.
