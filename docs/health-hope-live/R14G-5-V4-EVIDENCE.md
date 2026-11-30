# Round 14 V4 evidence

## Source and disposition

R14-5 continues PR #173 at `0e54fc0c07c774191c6386a73300293e4a7a4260`, stacked on PR #162 at `2c559d1e4efdf3b5365da35a6e6eef787189c3bc`. The PR #162 head advanced from `d8ed7134` to retain all twelve available priority Drivers and the saved private plan phases and reviews. PR #173 added Justyn's stage configuration and scorer preparation, local tests and the calibration evidence register. The R13 reconciliation carried the lock as held and recorded zero V4 generations. This handoff verifies the existing mechanism on the same stack and records the new reachability and preview Knowledge Base evidence. [R14-1 starting register](https://github.com/eaglevisiondigital/revitalizedacademy/blob/codex/r14g-1-reconciliation/docs/RVA_ROUND14_R14-1_RECONCILIATION.md) · [PR #162](https://github.com/eaglevisiondigital/revitalizedacademy/pull/162) · [PR #173](https://github.com/eaglevisiondigital/revitalizedacademy/pull/173) · [R13 consolidation](https://github.com/eaglevisiondigital/revitalizedacademy/pull/178)

## Calibration inputs

| Record | Date and location | Status and closing owner |
| --- | --- | --- |
| Original V3 and committed corrections for the calibration case | November 30 Founder recovery record and the authenticated Founder Gateway revision chain | **Named record gap.** The retained static assets and append-only save design are established. A successful save appends a whole-report revision, advances the head and preserves the original by design. The actual report still needs an authorized chain receipt with revision count, first and latest timestamps, authorship and hashes, original and latest complete snapshots, and the comparison of 95 editable text fields and 13 score slots. The approved local Owner recovery session via David holds the recovery path. [Source recovery record](R12G-3-V4-FOUNDER-REVIEW-PREPARATION.md) |
| Local Owner recovery runtime and rollback | November 30 local-session record, Founder-review runtime expiration at noon Central, and R14-1 | **Named record gap.** The pre-expiry binding receipt, fictional hosted acceptance and finite exact-report read receipt are unreported. The existing approvals remain recorded. The local session via David must establish qualified successor runtime and rollback bindings, prove fictional acceptance and obtain the approved exact-report read. |
| Justyn's written foundation direction | October 14, `VITALITY-ROADMAP-JUSTYN-DECISIONS-20261014.md` at `7f39969` | Available as earlier product and writing direction. Exact V3 source and release manifest needed to establish the accepted version at cutoff. [Decision record](https://github.com/eaglevisiondigital/revitalizedacademy/blob/7f39969/VITALITY-ROADMAP-JUSTYN-DECISIONS-20261014.md) |
| Founder scoring and approval workbook | October 14, `VITALITY-ROADMAP-FOUNDER-SCORING-WORKBOOK.md` at `7f39969` | Available as historical scoring settings and review inventory. Exact V3 source and release manifest needed to establish the accepted version at cutoff. [Workbook](https://github.com/eaglevisiondigital/revitalizedacademy/blob/7f39969/VITALITY-ROADMAP-FOUNDER-SCORING-WORKBOOK.md) |
| Justyn's qualitative calibration directions | October 20, `VITALITY-ROADMAP-JUSTYN-DECISIONS-20261020.md` at `457e658` | Seven qualitative directions available. The October 20 record references earlier October 14–15 records. The exact October 15 version incorporated into V3, if any, belongs in the V3 custodian's source manifest. [Calibration direction](https://github.com/eaglevisiondigital/revitalizedacademy/blob/457e658817cb5a8e7fca1d8abfd597bc73d6d153/VITALITY-ROADMAP-JUSTYN-DECISIONS-20261020.md) |
| Justyn's supplementary Founder notes | October 27 provenance snapshot in `config/roadmap-narrative/founder-direction-v2.json` at `457e658` | Available as a local reusable-direction manifest with a source digest and provenance. The approved full source and V3 inclusion decision belong to the methodology custodian. [Source manifest](https://github.com/eaglevisiondigital/revitalizedacademy/blob/457e658817cb5a8e7fca1d8abfd597bc73d6d153/config/roadmap-narrative/founder-direction-v2.json) |
| Justyn's health-spectrum direction | November 29, carried in the Round 14 starting record | Available at the level recorded. Remaining stage pattern specifications are a named input gap held by Justyn through David, via the team's questionnaire in preparation. |
| Justyn's V4 presentation and stage direction | November 30, Round 14 starting record and `config/roadmap-v4-health-stages.json` | Available. Strengths are one or two questionnaire-grounded paragraphs. Three or four primary drivers replace Opportunities and Actions and precede the rest. The 40-day plan is a separate coach draft. Stage determination precedes total scoring using the supplied patterns. |
| David's execution sequence | November 30, 05:43 CST, Round 14 starting record | Available. Reconcile the saved revisions, lock the calibration on all approved scoped inputs, then regenerate both requested Roadmaps on that lock with Founders' final pre-send edits still due. |
| Deployed V3 baseline | November 1 issue #57 and the V3 release record | **Named record gap.** The live V3 release identifier, source versions and hashes, adoption receipts and cutoff are due from the V3 release and methodology custodians. Issue #57 identifies source classes and a detached V3 foundation, which the live release manifest still needs to bind. [Issue #57](https://github.com/eaglevisiondigital/revitalizedacademy/issues/57) |
| MK10 terminology and Holistic Clarity | November 1 issue #57 and V3 methodology repository | **Named record gap.** The methodology custodian owns the signed-off terminology and beginner-source versions, provenance and hashes. [Issue #57](https://github.com/eaglevisiondigital/revitalizedacademy/issues/57) |
| Consented intake through the approved cutoff | November 1 issue #57 and authorized intake inventory | **Named record gap.** The intake custodian owns the authorized versioned inventory and scope, including the approval disposition of the 113 historically referenced submissions. [Issue #57](https://github.com/eaglevisiondigital/revitalizedacademy/issues/57) |
| Approved post-V3 Knowledge Base additions | Approved Coach Companion Knowledge Base registry. November 29 commits `abcf446` and `1e8f1b5` record its UI placement | **Named record gap.** The Knowledge Base custodian owns the approved source IDs, versions, dates, provenance and content hashes via the authorized interface. The preview registry query below returned no rows by status. The owner must reconcile the approved registry to the exact V3 cutoff. |

A read-only aggregate on the designated preview project yielded the following result on November 30. The Netlify deploy metadata for `6b0c1ebfbf8607f9827e863a` separately returned `state=ready`, `context=deploy-preview`, `review_id=90`, `commit_ref=abcf446d05fd4c100af3cb9300ba4252c3284e79`, which corroborates the Knowledge Base placement candidate.

```sql
select status, count(*)::integer as source_count
from public.coach_companion_knowledge_sources
group by status order by status;
```

```text
[]
```

**Calibration lock held.** The R13 hold carries forward. The exact saved correction register and approved source inventory above are prerequisites for deriving reusable writing and methodology rules separately from case-specific facts. No rule counts were established and no calibration artifact was locked. Both requested full generations close as named record gaps with the same owners and prerequisites. Neither has a generation run or output inventory. V4 generated zero Roadmaps in this handoff. The Founder pre-send review remains due after generation. Client delivery remains disabled.

## Justyn's stage mechanism

**Passed locally.** Existing V4 preparation reads `config/roadmap-v4-health-stages.json` and runs `matchHealthStage(observations ?? {})` before `await computeTotalHealthScore(scoringInput, healthStage)` in `scripts/backend/v4-scoring-preparation.cjs:17–20`. The scorer receives the stage and priorities selected from questionnaire-grounded observations. Justyn's Impaired configuration prioritizes brain health, cognitive function, hydration and minerals. His Dysregulated configuration matches gut involvement with bloating, digestive issues or gut inflammation, then prioritizes toxic exposure and overall diet review. Ambiguous or unmatched observations leave the stage unset. The same implementation reads further patterns from configuration when Justyn's specifications arrive through the team's questionnaire.

**Diagnosed-and-owned.** The stage-first call path is exercised with the fictional scorer. The serving V4 stack still needs the authoritative questionnaire-to-observation mapping, approved scorer and generator caller. `git grep -n -E 'prepareV4Scoring|createV4ReviewProjection' -- ':!docs' ':!tests'` returned only the two modules' definitions and exports. Founder Roadmap engineering owns binding those ports in the approved V4 generator and proving the order on the pinned preview. The existing historical processing candidate holds its total score and stage pending review, as recorded in R13. [Historical processing source](https://github.com/eaglevisiondigital/revitalizedacademy/blob/457e658817cb5a8e7fca1d8abfd597bc73d6d153/js/vitality-roadmap-processing.cjs)

```text
NODE_PATH=/workspace/revitalizedacademy/node_modules node --test tests/v4-scoring-preparation.cjs tests/v4-review-projection.cjs tests/portal-content-library.cjs tests/privacy-export-download.cjs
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

## Data separation by surface

| Surface | Evidence and disposition for both requested Roadmaps |
| --- | --- |
| Separately persisted coaching draft | The fictional coach test records its own `plan` read and checks Days 1–10 `Practice and adjust`, Days 11–40 `Continue and review`, and milestone days `10, 20, 30, 40`. Actual persistence evidence is a named gap until the two exact revisions are generated. Owner is Founder Roadmap engineering. |
| Lead API response | The fictional lead test checks the exact allowlist `revision`, `documentHash`, `strengths`, `priorities`, call order `authorize, presentation, authorize` and absence of phase titles, review titles and the private test marker. Founder Roadmap engineering owns connecting the restricted projection and retaining the actual lead response evidence for each exact revision. |
| Hidden browser text | **Diagnosed-and-owned.** The serving lead UI is pending V4 integration and the hosted request returned proxy 403. Founder Roadmap engineering owns inspecting each rendered lead DOM after the platform owner establishes the pinned preview and the environment owner confirms egress. |
| Embedded lead data | **Diagnosed-and-owned.** No reachable pinned V4 preview returned a lead page to inspect. The same owners must inspect the embedded data for both exact revisions on that preview. |
| Printable view, downloads and exports | **Diagnosed-and-owned.** The Portal and Privacy Center local tests cover existing regressions. The PR #162 hosted V4 UI and export gap remains. Founder Roadmap engineering must connect each surface to the restricted projection and inspect the actual print and export outputs for both exact revisions on the pinned preview. |

The November 30 hosted probes hit the **allowlist gap**. The environment owner must verify effective access for the pinned V4 and preview Supabase hosts. The preview platform owner must establish that the deployed V4 candidate and its bindings match the review. Founder Roadmap engineering can then run the scoped fictional API, browser, print and export checks and retain actual evidence for both generated revisions.

```text
curl --silent --show-error --output /dev/null --max-time 15 --write-out 'status=%{http_code} connect=%{http_connect}\n' "$url"
https://deploy-preview-162--revitalizedacademy.netlify.app/portal/
https://6b0c1ebfbf8607f9827e863a--revitalizedacademy.netlify.app/portal/
https://ferlxtisjxdvkjkgkqiy.supabase.co/auth/v1/health
All three: curl: (56) CONNECT tunnel failed, response 403
All three: status=000 connect=403
```
