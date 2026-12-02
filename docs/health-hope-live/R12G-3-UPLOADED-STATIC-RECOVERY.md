# Uploaded static recovery for Founder Roadmap review

**Static source recovered; backend equivalence and the latest saved Caroline revision remain unverified.** This is read-only source evidence from the user-supplied archive identified as locked production deploy `6b08f18e7db6bef5873e5d1e`. It does not record a deployment, grant change, private-record read, V4 generation, or approval for client delivery.

This updates the missing-static-source finding in [PR #162](https://github.com/eaglevisiondigital/revitalizedacademy/pull/162), whose [source-acquisition record](https://github.com/eaglevisiondigital/revitalizedacademy/blob/3c721c9bbc71cf9e326e84b51a6075cf3ca82def/docs/health-hope-live/R12G-3-FOUNDER-SOURCE.md) could not retrieve the deployed portal or review assets. The scoped restoration commission recorded by [PR #149](https://github.com/eaglevisiondigital/revitalizedacademy/pull/149) remains the predecessor for restoration construction and isolated preview proof; see its [commission and execution record](https://github.com/eaglevisiondigital/revitalizedacademy/blob/6f09bef082b9e311f3ce7c862b319842e78b6c11/docs/health-hope-live/R11-2-FOUNDER-RESTORATION-COMMISSION-EXECUTION.md). Source recovery does not complete that construction or its acceptance.

## Exact recovered static inputs

The inspected extraction is `rva_locked_deploy_6b08f18e7db6bef5873e5d1e`. Its `portal/index.html` SHA-256 is:

```text
9dc05ac090de42b59c8675b0259cc8898949ccb9b46e20f17318a04984cd5871
```

The document explicitly loads the following ten assets, in the order shown, at lines 3099–3108. Each asset's computed SHA-256 starts with the exact sixteen-character `?v=` pin present in that document. Paths below are relative to `portal/v3-founder-review/`.

| Asset | SHA-256 |
| --- | --- |
| `workspace.css` | `1e4d959502aeaf16a3d9c8622651e7837585b10dc23c6d897168a41e87060f7a` |
| `vitality-roadmap-view.js` | `d3db20ca5f3fa43468f1a19bc754a3c795e66588c9778868547d8c93d31848bc` |
| `vitality-roadmap-b4-source-map.js` | `cbeab7a1c4a9efaa783da1d9f6a2d4ccdc21f3d7fd89d4e4a4f354bf623ff289` |
| `vitality-roadmap-b4-coverage.js` | `2fe30c8bfc9a39da7e96394ecca897b87e05035c9fea9b0ba3e14ded91864781` |
| `v3-stage2-normal-projection.js` | `62ae17f4b999c44c2bd94a4ffc6b06607e2d3de7c784b5bd628c80b894771d96` |
| `v3-stage2-normal-view.js` | `9d9b2aaf3eaf4f0c24faa6fe4ecb83a387c22ae985d7c16dd71124abab8a8c7f` |
| `b4-canonical-edit-contract.js` | `e4c3bbf6353a24d173608d9986f7f8ccc118d7f86fa5c362c3833c0a7caec885` |
| `v3-numeric-review.js` | `f58fabebf0be72f4767a3a861a90348247095d9e0ab2f55f76edff287a9f2a5d` |
| `host.js` | `24022b6ac12608b949a54cabf35d5cb35177dd38a83e6d43173f46cbfedb5951` |
| `founder.js` | `34451feb53f93a221fb41a0ec39d7fcdb3f5ce367b00f7f146507da9359fa1d4` |

All **115 local JavaScript/CSS references** in `portal/index.html` resolve to files in the extraction. Its two external script dependencies remain the pinned Supabase JS 2.57.4 and tus-js-client 4.3.1 CDN resources. This checks local static presence, not hosted runtime acceptance or the contents of external resources.

The review bundle uses the existing `RA_PORTAL` authenticated session/task guard, permissions, and `RVA_ENV`. `portal/index.html` loads the environment and portal scripts before it and already contains `vitality-assessments-panel`; `host.js` therefore leaves that existing panel in place. The projection precedes the Stage2 view; the canonical contract and numerical module precede `founder.js`. A dormant CommonJS branch in the Stage2 view names `normal-projection-proposed.cjs`; the browser branch uses the already-loaded `RVA_STAGE2_NORMAL_PROJECTION` global. Browser dependency presence is not a complete Node build-source claim.

## Saved narrative and service lineages

The deployed source supports server-backed revisions. It does not embed a person's latest saved revision in these static files.

| Path | Stored document and operations |
| --- | --- |
| Canonical B4 editor in `v3-founder-review/founder.js` | Uses `c.document.roadmap`. `save` sends bounded cited field edits with base and expected-version bindings, then calls `read` again. `version` loads a saved historical snapshot. |
| Calculated V3 candidate branch in the same file | `assessmentParts()` uses `c.document.assessment_founder_candidate.working.document`; immutable calculation material remains in `.original`. Narrative values are under the working document's `.roadmap`. `candidate_save` saves cited text changes, `candidate_scores` saves separate numerical proposals, and `candidate_method` records an exact-version methodology decision. |
| Integrated candidate backend | `backend_family: integrated-review-v1` selects the Founder review gateway. The selector is retained across reopen/history requests. Other Founder actions use `/.netlify/functions/roadmap-founder`. The code explicitly preserves historical rows on their original backend rather than retargeting a report identity. |
| Independent saved-document review | `portal/portal-roadmap-saved-review.js` calls Supabase RPC `roadmap_saved_review` with `list`, `read`, `review`, or `purpose`. This is read/cited-feedback access and is separate from candidate narrative editing. |

The recovered independent saved-review asset is loaded at `portal/index.html:3092`; its SHA-256 is `7e2fdfebf5b915654d169d4080c5d3babccee0ff185b698851143cb3c79f50ff`.

For the calculated candidate, `founder.js:435–436` sends `base_version_id`, `base_document_hash`, `expected_document_hash`, `expected_version`, `state`, a version-level `reason`, and `edits[]` containing exact `path`, `value`, and `citations`; `send()` adds a fresh `request_id`. A successful response triggers a new `read` of the same report/backend/base binding. The supported text paths include overview, per-Driver interpretation/rationale/next-step text, overview lists, and phase instructions/focus. A version-level reason is not evidence of an independently recorded reason for every changed text box.

`founder.js:451–458` reads `c.history`, fetches a historical `version`, and supports integrated-backend `restore` with the selected prior version, current expected hash/version and a reason. The UI describes restoration as a **new draft**. This is evidence that later edits may be stored server-side and recoverable; no current Caroline record, save result, or revision count was inspected.

## Guards preserved by the recovered code

- The canonical contract requires the exact canonical document/edit versions, base version UUID, base/current document hashes, authority binding/sequence, finite future expiry, allowed scopes/permissions, and existing private-review/publication holds. Hash shape checks and expected-hash request fields are client checks; server digest verification and transaction enforcement still need backend-source evidence.
- Narrative saves require exact permitted field paths and linked source citations, at most 200 changed fields, text bounds, and a version reason. The candidate attachment checks report identity and retained source fingerprint. The initial read also checks registry fingerprint, adapter version and provenance state.
- The editor uses current authenticated task guards, checks access on focus and at intervals, clears content on session/access changes and expiry, blocks edits from historical previews, and sends no automatic write retry after an uncertain outcome. A confirmed validation rejection retains the candidate's unsaved text for correction.
- Reviews/approval requests bind `editor_version_id`, current document hash and `expected_review_revision`. The current UI requires twelve latest accurate Driver reviews and applicable methodology/numerical readiness before approval/locking. The code says named-reviewer enforcement occurs server-side; frontend readiness alone is not proof of that enforcement.
- Narrative revisions, numerical proposals, factual recalculations, review decisions and publication are distinct operations. Source answers and original calculation material must remain intact. Neither the candidate editor nor saved-review module uses browser storage as a durable narrative-save mechanism.

## What is closed and what remains

The uploaded extraction supplies the exact portal document, its ten explicitly pinned V3 review assets, and the independently loaded historical saved-review renderer. It removes the need to substitute an archived renderer merely because current static bytes were unavailable. Comments labeling some Stage2 helpers as detached or disabled do not override the actual document wiring and the editor's explicit private-session activation.

The archive does **not** establish deployed Netlify function or gateway source equivalence, database implementation/rows, current consent/grants, or the latest saved Caroline revision. The PR #149 read/cited-feedback restoration lineage and the calculated candidate editing lineage must be reconciled separately. An old saved-review grant restoration cannot be assumed to authorize the other backend's narrative editing.

The next source-specific inputs are the matched backend contracts and the latest authorized Caroline revision/history from its actual backend family, retaining version/hash/source and review provenance. Use the authenticated review path or an authorized export; do not bypass that path with a raw clinical-row read. The original downloadable Caroline HTML is not a substitute for the current saved working document. Static recovery supplies no evidence that the later edits were lost.

## Proposed V4 implementation direction from the current feedback

These are requirements for the next candidate, not claims that V4 has been generated, approved, or released:

1. Present strengths as one or two short, encouraging paragraphs grounded in questionnaire evidence. Replace the separate Opportunities/Actions presentation with **three or four priority health Drivers**, while retaining the other Drivers as reference. The current three-or-four direction supersedes older two-to-four wording or a two-to-three-actions-per-Driver presentation rule.
2. Retain an individualized internal **40-day coaching plan** as a coach starting point. Lead output must exclude that plan from the rendered view, serialized payload, exported HTML/PDF and embedded metadata. Client visibility must derive from trusted client status. The recovered renderer still shows an Action Plan tab and the candidate UI still describes a seven-week plan; hiding that tab alone would not implement the requested audience boundary.
3. Recover Caroline's latest saved corrections and use them for V4 calibration. Separate reusable writing/structure rules, general methodology proposals, and Caroline-specific facts or judgments. Preserve the saved V3 originals and history. Do not copy her facts, scores or priorities into another person's report, or treat an individual correction as global methodology approval.
4. Proposed sequencing change, subject to David's V4 authorization: replace the earlier blanket requirement for two further exhaustive rewrites with focused review of what changed and final individual roadmap review before lead delivery. Reuse the work already completed; do not claim another person's roadmap approved by inheritance. Preserve current version-bound review/audit controls until an explicitly reviewed successor implements the new workflow. The question about implementing V4 does not itself approve generation or replace the current review gates.
5. Keep the Longevity Matrix MK10 Driver terminology/structure and approved Holistic Clarity foundation as source authorities. Evaluate the proposed structure and 40-day audience split against those sources without replacing original assessment evidence or silently changing scoring rules.

Acceptance still needs a version-bound Caroline correction import/diff, synthetic save-close-reopen/history proof on the matched candidate, evidence that lead outputs contain no coaching plan, and client/coach output checks. None of those outcomes is claimed by this static inspection. No grant or clinical data was read or changed, and no V4 artifact was generated.
