# Round 24 referral evidence

**PARTIAL. Notification proof item 2 is NOT PROVEN.** The managed proxy stopped the production and preview probes before an application response. The #218 branch deployed a patch file without the two functions that patch is meant to update. The two Netlify projects' recent ready deployments and the isolated recovery preview yielded no functions-complete execution surface. The staged pass was held. Its protected inputs and the deploy identity still need to be available to the execution session.

## Opening probes

Production origin, post-release visitor behavior and authority readback require **PRODUCTION** evidence. The visitor fallback, eligible fictional touch, staged no-session links and crawler checks require the functions-complete **HOSTED PREVIEW** named in the stage. Git source and index checks are **LOCAL**. GitHub and Netlify reads below establish repository and deployment metadata.

The opening probes were separate credential-free HEAD requests without referral parameters or a visitor session. Every result below is egress gate state.

```sh
curl --silent --show-error --head --max-time 12 --output /dev/null \
  --write-out 'HTTP %{http_code}; CONNECT %{http_connect}\n' "$origin"
```

| Intended surface | Origin | Exact result |
| --- | --- | --- |
| PRODUCTION | `https://revitalizedacademy.com/` | `HTTP 000; CONNECT 403`, exit `56` |
| HOSTED PREVIEW | `https://beta.revitalizedacademy.com/` | `HTTP 000; CONNECT 403`, exit `56` |
| HOSTED PREVIEW, #218 status target | `https://deploy-preview-218--revitalizedacademy.netlify.app/` | `HTTP 000; CONNECT 403`, exit `56` |

Every request emitted `curl: (56) CONNECT tunnel failed, response 403`. Cloud environment management independently read `network_policy.state=enforced` and `allowed_hosts=[]` for this environment. **Diagnosed-and-owned, the allowlist gap.** Managed Environment Engineering owns effective egress to production and the pinned preview. R23 used the same command on these same three origins and recorded the same output. R22 recorded `HTTP 000; CONNECT 403`, exit `56` for production, beta and the historical #204 alias. R21 recorded `http=000 connect=403 redirect=` on production and beta. [R23-3][r23] · [R22-3][r22] · [R21-3][r21]

## Functions-carrying preview gate

Netlify project and deploy management returned the following identities and controls. The required entries in `available_functions` are `affiliate-friday-referral` and `social-share`.

| Surface | Branch, head and deploy identity | Quoted function inventory |
| --- | --- | --- |
| Published production | `main`, `commit_ref=null`, `6b08f18e7db6bef5873e5d1e`, `ready`, `locked=true` | `15` functions, `3` schedules. `affiliate-friday-referral` advertises `/r/:code` and `/api/affiliate-referral/vitality`, digest `6ceb229b34f295c279681fd0945ccf443f462d4ddda1fc5c51d8eecc1b94f123`. [Deploy][live] |
| Published beta | `codex/staging`, `fee6c04283adfcbe198b7993805139b6ffd0484d`, `6b0ad81ef4fc0d27e3300010`, `ready` | `available_functions=[]`, `0` schedules. [Deploy][beta] |
| #218 Deploy Preview | `codex/r20g-3-referral-links`, `212e1a623134832a28746992172358b852b73b3e`, `6b0e3309723e98137e463846`, `ready` | `6` functions and `1` schedule. Required-function filter returned `[]`. Netlify reported `No edge functions deployed`. GitHub reports `netlify/revitalizedacademy/deploy-preview=success` at this head. [Deploy][r20preview] · [#218][218] |
| Isolated Office recovery preview | `r12g2-recovery`, `commit_ref=null`, `6b0d7f3eac2b1998e8274e29`, `ready` | `1` function. Required-function filter returned `[]`. [Deploy][office] |

The Netlify `open_deployments(status=ready)` query returned five recent deployments per production-linked and staging project. Their individual `get_deploy` inventory reads, plus the isolated Office recovery preview, returned `11 checked / 0 carrying either required function`. The latest production-linked preview in this set was `codex/r21g-6-consolidation`, `ad44ad7c105b48b2b59df716e864db646fa5a0d0`, deploy `6b0e3ec0b9aa16cd48aefe72`, with `6` functions and required-function filter `[]`. The scan covers the two relevant projects' latest five ready deployments and the independently pinned Office preview. [Production-linked deploys][deploys] · [Staging deploys][stage-deploys]

New **LOCAL** source evidence explains the #218 mismatch. For the raw #218 head, `git diff --name-status HEAD...origin/pr218` listed only the R20 handoff report and `release-overlays/round20-referral-crawler-fallback.patch`. `git ls-tree origin/pr218 -- netlify/functions/affiliate-friday-referral.mjs netlify/functions/social-share.mjs netlify/edge-functions/health-hope-social.ts config/social-share.json | wc -l` returned `0`. The staged, isolated Git index instead returned all four paths with these blobs after applying the existing R22 canonical fixture overlay.

```text
8af7b0fba6f88e61d85a0999ee877b90301a7986  config/social-share.json
b3cb7998b6695016eaec4de214843aa49e64829c  netlify/edge-functions/health-hope-social.ts
106d9eb25bba55ebe2bf776c8100fb2a38ec3dd7  netlify/functions/affiliate-friday-referral.mjs
1e4c2eb14ae8722d4ef8e9c1245445a6e320174d  netlify/functions/social-share.mjs
```

**Diagnosed-and-owned.** No eligible preview branch/head/deploy was established. #218's green deployment used the patch-only branch. Netlify Release owns the preview build from the pinned integrated source and the exact release-package reconciliation, including the preview data binding, approved assets, current Health & Hope Live content and its edge binding. The stage now requires the Release receipt to record the **preview site, branch, full source head, immutable deploy ID, origin, both deployed function names and digests, registered routes, and the comparison with the same package's manifest**. The preview project binding is `ferlxtisjxdvkjkgkqiy`. A deploy green check alone leaves this gate open. Opening the #218 host will not advance the hosted pass. [R21 staged tree][r21] · [#218][218] · [Recovery source custody][recovery]

The local reconstruction is available as a composition receipt. `git diff --shortstat HEAD aceb508eb19b7593e04f57f98ff01715a7667cc1` returned `96 files changed, 22794 insertions(+), 3 deletions(-)`. The diff includes the Office handler, V4 and Founder functions, historical Health & Hope Live runtime, and a production build script change. A selective extraction of the two reconstructed functions would produce different source provenance and leave the #163 digest-bound source and full package unresolved. The missing Archive 3 shared module, matching package, and current event binding prevent this environment from standing a faithful build candidate on the R24 branch. [Recovery source custody][recovery]

## Carried hosted pass and release sequence

The R21-3 package, as carried by R22 and R23, stays the execution script. This round added the deployment receipt gate above and made no source or fixture changes. The canonical inventory filenames and source archive were absent from the supplied attachment inventory. The private shared production source path also had zero entries in `git ls-tree origin/pr163 -- netlify/functions/_shared/affiliate-public-referrals.mjs`. The protected inputs remain in their recorded custody.

| Stage | R24 closing state, required surface and owner |
| --- | --- |
| Visitor fallback and eligible fictional touch | **Diagnosed-and-owned.** HOSTED PREVIEW recorded `0 fallback responses / 0 fictional touch receipts`; the allowlist gap and absent pinned deployment barred the staged checks. Referral Engineering owns the normal visitor fallbacks, expected no-attribution results and eligible touch check. Preview Policy owns fixture eligibility and retirement. The prior six rejection classes stay in the R21 checklist. |
| 27 canonical real links | **Diagnosed-and-owned.** HOSTED PREVIEW anonymous pass closed `0 verified / 0 application failures / 27 unattempted`, nine per destination. Referral Engineering owns the clean no-session status chains, final landing and matching touch receipts. **Named record gap.** Share Center Engineering owns the original protected `r21-3-canonical-inventory.json` and current item-level applicability and issuance in the protected handoff workspace. R21 records `rows=27 uniqueUrls=27 matching_issuance_receipts=11`. The other 16 canonical URLs were derived from the issuer rule. The bundle describes the older receipts as signed out, and the R21 handoff records no new qualifying hosted chains or matching touches. |
| Exact failing bio URL | **Named record gap.** Justyn holds the exact URL through David. The protected incident record is its destination. The constructed case in R20 remains a labelled local example. The same gate state barred its hosted run. |
| Share graphics | **Diagnosed-and-owned.** HOSTED PREVIEW recorded `0 crawler responses / 0 image dimension receipts`. The R21 checklist still covers 14 baseline classes, Facebook's `facebookexternalhit/1.1` and `Facebot`, and X's `Twitterbot/1.0`. Referral Engineering owns the server HTML Open Graph and Twitter tags and the approved images at 1200 × 630 or larger. Share Center Engineering owns identifying and reissuing legacy itemless links that choose a parent card. **Named record gap.** Product and Brand own the approved Holistic Clarity/uncatalogued-offer classification, landing and asset records. |
| Digest-bound recovery source | **Named record gap.** The exact #163 recovered shared source and approved full package belong in protected Archive 3 release custody. #163 pins input SHA-256 `101d34fb05c7a6b7abd1c9f2a636a9ed83f8d4843306113580811d84a98fc9d9`, repaired source `a79a724da84563d2dc7c3c1a2cef3692ddb2b36f5020ae2cab9a731cc4f970f9` and Archive 3 `4685cb240df80fadcac32dd7f69e7f4cbf8ab571f86f7ebe3365b65ca8283c8a`. Netlify Release owns the verification against that archive and the full manifest. The locally composed handler is the historical reconstruction. |
| Production exception 3b | **Diagnosed-and-owned.** The R21 sequence stopped at the access, package and preview gates. Netlify Release owns checking for prior execution and, after full hosted acceptance, preserving the recorded function, route and schedule inventory through the authorized release, with the production deploy and authority before/after readbacks. Referral Engineering owns the subsequent normal no-session visitor checks and matching receipt evidence. Active production remained on the locked deploy above. |

R15's 67 Node tests covered referral, share, Office, session, payment and overlay fixtures. Its 24 visitor and 102 crawler checks were loopback. R19 extended those local classes to `70 / 32 / 171` and R20 to `71 / 32 / 213`, including the item-specific crawler fallback. R22's six focused tests passed in-process with mocked attribution and a local fixture card build (`6 pass / 0 fail / 0 skipped`). R23 performed zero new fixture runs. This round ran zero application fixture or hosted proof cases. The Git source manifest comparison above is local package provenance evidence. R24 used no visitor or crawler receipt to score item 2. [R21-3][r21] · [R22-3][r22] · [R23-3][r23] · [Recovery source custody][recovery]

## Ordered draft acceptance

R24-1's register uses the #224 ordering as carried in the #229 ledger. Each row below is in that order. R22's selected composition and coverage additions are credited below. `git apply --cached --check`, `git apply --cached`, `git write-tree` and `git diff --cached --check` ran in an isolated local index. The existing tree IDs reproduced and the final check exited `0`. Those are re-observations. The new source comparison and managed deployment scan diagnose where the hosted check must run. The before/after CI values are the #229 ledger and this round's GitHub combined-status and workflow reads at the same head, with no check rerun initiated and no session for any hosted test. The original `refs/heads/<branch>` and `refs/pull/<number>/head` read back the same stated SHA at the end. All six PRs were `open`, `draft=true`, `merged=false`. [Ordering #224][ordering] · [Ledger #229][ledger] · [R24-1 register][establishment]

| Order and GitHub head, before and after | Work named in ordering and credited local work | Checks before and after, and R24 owned remainder |
| --- | --- | --- |
| 2C.1 [#189][189] `b465de7140fadc0ccc7b35fe9b9b96c6d57b2c13` | Resolve the recovered-link library and shared tests against sibling #194, then carry the selection to #197 and later overlays. R22 restored the decorated-link canonical assertion in the isolated overlay and R23 carried it. | `statuses=[]`, `Assessment regression checks completed/success`, run `46505603465` in both reads. **STILL NEEDS WORK.** Referral Engineering owns hosted visitor and canonical acceptance when Netlify Release supplies the pinned preview. |
| 2C.2 [#194][194] `94e531ae4eeb610c3848c5748e0a10023eb6bb67` | Resolve #189 selection and same-target changes in #204/#209/#218 before taking this ancestor to #197. R22 selected the shared tracking and crawler changes and reconciled those overlays. | `statuses=[]`, `Assessment regression checks completed/success`, run `46518857923` in both reads. **STILL NEEDS WORK.** Referral Engineering owns hosted navigation, eligible attribution and crawler response receipts on the selected stack. |
| 2C.3 [#197][197] `825af8ffc3d740286ecc5e6b11da929284033f5f` | Retain Facebot classifier, verifier and tests on the resolved #194/#189 candidate and reconcile later overlay targets. R22 preserved this source and verified the local fixtures after the overlays. | `statuses=[]`, `Assessment regression checks completed/success`, run `46526654716` in both reads. **STILL NEEDS WORK.** Referral Engineering owns hosted browser and Facebot checks. |
| 2C.4 [#204][204] `767bda572493c2782cffc549b9fd38a75ffb3128` | Compose user-link compatibility after the selected base and resolve handler, share model and verification targets with #209/#218. R22 completed local composition. The existing index tree re-observed at `8cb34dce1bc9772aeff0c697ff9fad7b1c4aa20f`. | `statuses=[] workflow_runs=[]` in both reads. **STILL NEEDS WORK.** Netlify Release owns the matching preview package and Referral Engineering owns hosted compatibility checks. |
| 2C.5 [#209][209] `78e52493621a11fd93903bcee7dd2a3fab8a0193` | Compose the parser overlay after #204 and resolve browser and crawler target overlap with #218. R22 completed local composition at `24cb2343030d46e8fa484cfc5403658f41a0f9dd`, re-observed this round. | `statuses=[] workflow_runs=[]` in both reads. **STILL NEEDS WORK.** Referral Engineering owns the integrated visitor and crawler receipts. |
| 2C.6 [#218][218] `212e1a623134832a28746992172358b852b73b3e` | Compose the fallback overlay after #209 and take the exact full candidate through hosted acceptance. R22 completed local source at `7fd297f5853cbebf6108dbd180c12c89371c6734` and fixture tree `aceb508eb19b7593e04f57f98ff01715a7667cc1`, both re-observed. R24 established that the raw branch omits both function sources as well as the Health & Hope Live edge and card catalog. | `netlify/revitalizedacademy/deploy-preview=success`, `workflow_runs=[]` in both reads. **STILL NEEDS WORK.** Netlify Release owns the matching integrated deploy and manifest. Referral Engineering owns hosted fallback and item-card acceptance on it. |

**STACKS-UNVERIFIED** on #189 for the R22 canonical fixture comparison, and on #194, #197, #204, #209, #218, R21-3 and R22-3 for the reconstructed visitor, parser and item-specific cards. The complete release source and application receipts remain open. R23-3's evidence supplies the prior deployment and staging baseline by reference. Earlier source records #136, #138, #140, #143, #165, #176 and #183 carry through the R21 sequence. R12 continuity `20becbead150979984f9f57cba14a55106fb7edf` reads from `refs/pull/166/head`. **INDEPENDENT** of prior draft code for managed egress, Netlify deploy inventory, production authority, grants and migrations. [R23-3][r23] · [R21-3][r21] · [R12 continuity][166]

R24-3 opened no duplicate PR because the existing drafts hold the code candidates and the recovery overlay already stands on #163. The dedicated branch holds this evidence and the amended verification gate. Zero releases, database mutations, authority changes, live referral test requests, merges or external contacts ran.

[establishment]: https://github.com/eaglevisiondigital/revitalizedacademy/tree/codex/r24g-1-reconciliation
[r21]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/1fd12c2925edd8331a94fc749776a302e5f8227f/docs/RVA_ROUND21_R21-3_REFERRAL_READINESS.md
[r22]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/f100d93e5dce202f305788d975bc9660c6bf69cf/docs/operations/r22g-3-referral-readiness-20261130.md
[r23]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/e868f1278cea10fc92c21fb02d1670ae056f0ed4/docs/operations/r23g-3-referral-evidence-20261130.md
[ordering]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/224
[ledger]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/229
[recovery]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/d4598c5e01c2bdf9abdbc5ae9ff50830ab98e557/docs/deployment-evidence/2026-11-30-office-recovery/referral-repair.md
[deploys]: https://app.netlify.com/projects/revitalizedacademy/deploys
[stage-deploys]: https://app.netlify.com/projects/revitalizedacademy-staging/deploys
[live]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b08f18e7db6bef5873e5d1e
[beta]: https://app.netlify.com/projects/revitalizedacademy-staging/deploys/6b0ad81ef4fc0d27e3300010
[office]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b0d7f3eac2b1998e8274e29
[r20preview]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b0e3309723e98137e463846
[166]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/166
[189]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/189
[194]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/194
[197]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/197
[204]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/204
[209]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/209
[218]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/218
