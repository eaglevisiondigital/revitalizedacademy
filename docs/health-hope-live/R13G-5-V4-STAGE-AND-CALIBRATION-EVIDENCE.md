# Round 13 V4 stage preparation and calibration evidence

This handoff stacks on PR #162 at `2c559d1e4efdf3b5365da35a6e6eef787189c3bc`. That commit updates the private plan to retain phases and all four milestone reviews while preserving the lead projection. R13-1 confirmed the stack head and the retained Founder static source. R13-1 also carried the private revision receipt and qualified Owner runtime bindings as open. [PR #162](https://github.com/eaglevisiondigital/revitalizedacademy/pull/162) · [R13-1 reconciliation](https://github.com/eaglevisiondigital/revitalizedacademy/blob/codex/r13g-1-reconciliation/docs/RVA_ROUND13_R13-1_RECONCILIATION.md)

## Calibration input register

| Input | Date and source | State and owner |
| --- | --- | --- |
| Original V3 and committed Founder corrections for the calibration case | November 30 recovery record and `R12G-3-V4-FOUNDER-REVIEW-PREPARATION.md` | The append-only save and restore design preserves the original and committed snapshots. The hosted chain for the case still requires its count, first and latest timestamps, authorship per revision, original and latest complete snapshots, and a comparison of 95 editable text fields and 13 score slots. The approved local Owner recovery session, via David, owns the verified runtime and rollback bindings, hosted fictional acceptance, and finite exact-report read. |
| Justyn's baseline product and scoring direction | October 14, `VITALITY-ROADMAP-JUSTYN-DECISIONS-20261014.md` and `VITALITY-ROADMAP-FOUNDER-SCORING-WORKBOOK.md` at `7f39969` | Available as prior context. The deployed V3 cutoff must identify which source versions it used. |
| Justyn's qualitative calibration directions | October 20, `VITALITY-ROADMAP-JUSTYN-DECISIONS-20261020.md` at `457e658817cb5a8e7fca1d8abfd597bc73d6d153` | Available as qualitative direction. The record supplies no new numerical formula settings or stage thresholds. |
| Justyn's health-spectrum direction | November 29, as relayed in the Round 13 record | Available at the level carried into the round. The remaining stage specifications belong to Justyn, through David, via the questionnaire being prepared by the team. |
| Justyn's V4 product and stage direction | November 30, as relayed in the Round 13 record | Available. The recorded direction covers Strengths paragraphs, three or four primary health drivers, the separately stored 40-day coach draft and earlier evaluation of the two documented stage patterns. |
| David's V4 execution sequence | November 30 at 05:43 CST, as relayed in the Round 13 record | Available. The sequence requires the saved revisions, a calibrated lock on all scoped inputs, and complete regeneration only on that lock. |
| V3 methodology manifest, MK10 terminology, Holistic Clarity material and consented intake inventory | [Issue #57](https://github.com/eaglevisiondigital/revitalizedacademy/issues/57) records the expected source classes | Named record gap. Exact V3 release and cutoff, signed-off source versions and hashes, and authorized intake inventory need the approved V3 and intake custodians. The issue is evidence of source classes. |
| Approved Knowledge Base additions since V3 | `coach_companion_knowledge_sources` through `supabase/functions/coach-companion-knowledge/handler.ts`; November 29 UI placement commits `abcf446` and `1e8f1b5` | Named record gap. The Knowledge Base custodian owns an export of approved source IDs, versions, dates, provenance and hashes through the authorized interface, reconciled to the exact V3 cutoff. Both commits record placement of the Knowledge Base UI. |

**Calibration lock held.** The local Owner recovery path owns the missing saved comparison input. The V3, intake and Knowledge Base custodians own the missing version manifests. No calibration rule count could be derived from those inputs. The two requested generations each have the same named prerequisite gap and have no run IDs or output inventory. V4 has generated zero Roadmaps in this round. Founder pre-send review remains a post-generation gate and this handoff performed zero deliveries.

## Stage preparation

Justyn's November 30 stage direction is recorded in `config/roadmap-v4-health-stages.json`. The V4 preparation order in `scripts/backend/v4-scoring-preparation.cjs:17–20` is `matchHealthStage(observations ?? {})` followed by `await computeTotalHealthScore(scoringInput, healthStage)`. Each signal group requires at least one explicitly observed signal and all groups for a pattern must match. The scorer receives the matched priorities before computing the total. Inputs are questionnaire-grounded observation flags supplied by the caller. Missing signals and conflicting patterns leave the stage unset. This avoids a stage hierarchy or classification based on the total score.

The branch implements and tests the stage-first call path with a fictional scorer. The serving V4 generator, approved scorer and authoritative questionnaire-to-observation mapping have no connected implementation on the #162 source stack. Historical `js/vitality-roadmap-processing.cjs` at `457e658` uses the B2.1 candidate engine and withholds numerical conversion and stage pending review. The Founder Roadmap engineering owner carries the integration and must exercise the same stage-first call path through the authorized generator with verified mappings. [Historical candidate processing source](https://github.com/eaglevisiondigital/revitalizedacademy/blob/457e658817cb5a8e7fca1d8abfd597bc73d6d153/js/vitality-roadmap-processing.cjs)

## Local and hosted evidence

```text
NODE_PATH=/workspace/revitalizedacademy/node_modules node --test tests/v4-scoring-preparation.cjs tests/v4-review-projection.cjs tests/portal-content-library.cjs tests/privacy-export-download.cjs
✔ fictional brain observations send Impaired priorities to the scorer before it computes a total
✔ fictional gut observations send Dysregulated priorities to the scorer before it computes a total
✔ observations matching neither documented pattern fall through with no stage label
✔ conflicting pattern signals never choose a stage by configuration order
✔ lead proof controls the exact allowlist and never reads the internal plan
✔ scoped coach can read a separately bound 40-day plan
ℹ tests 22
ℹ pass 22
ℹ fail 0
ℹ skipped 0
```

The fictional coach proof asserts the private plan phases `1–10 Practice and adjust` and `11–40 Continue and review`, reviews on days `10, 20, 30, 40`, and a separate `plan` store read. The fictional lead proof asserts the returned keys `revision`, `documentHash`, `strengths`, and `priorities`, zero plan reads and the absence of phase titles, review titles and the private marker from the serialized response. The Portal and Privacy Center tests are existing regressions.

The #162 preview-route probe and the Supabase preview health probe returned the allowlist gap below. The isolated H11 Knowledge Base host also returned the same result and corresponds to deploy `6b0c1ebfbf8607f9827e863a`, PR #90 at `abcf446`, per Netlify metadata.

```text
curl --silent --show-error --output /dev/null --max-time 15 --write-out 'status=%{http_code} connect=%{http_connect}\n' "$url"
https://deploy-preview-162--revitalizedacademy.netlify.app/portal/
https://6b0c1ebfbf8607f9827e863a--revitalizedacademy.netlify.app/portal/
https://ferlxtisjxdvkjkgkqiy.supabase.co/auth/v1/health
curl: (56) CONNECT tunnel failed, response 403
status=000 connect=403
```

| Required surface for each requested Roadmap | Evidence and owner |
| --- | --- |
| Separately persisted private draft | Fictional store read and phase/review coverage passed locally. Real draft persistence is carried by the Founder Roadmap engineering owner after the calibration and generation gates. |
| Hosted lead API response | Fictional source projection passed locally. The Founder Roadmap engineering owner must connect the projection and verify the exact lead responses on the isolated preview after the environment owner resolves egress. |
| Hidden browser content and embedded payload | Carried by the Founder Roadmap engineering owner. Verify both inspected DOM and embedded data for each exact generated revision on a reachable V4 preview. |
| Printable view, downloads and exports | Carried by the Founder Roadmap engineering owner. Verify all lead print and export consumers use the same restricted projection, then inspect the actual artifacts for each generated revision on a reachable V4 preview. |

The preview platform owner must establish a pinned V4 candidate with preview-only bindings, and the environment owner must verify effective egress to its exact host and the approved preview project. The Founder Roadmap engineering owner can then rerun the scoped fictional hosted UI and export checks before carrying out both real revisions' separation checks under the approved path.
