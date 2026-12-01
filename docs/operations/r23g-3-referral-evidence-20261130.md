# Round 23 referral evidence

**PARTIAL. Notification proof item 2 is NOT PROVEN.** Cloud egress blocked both intended origins. Read-only Netlify management independently identified the matching #218 deploy and showed that its manifest lacks the referral and share-card functions. The hosted pass and production exception 3b remain gated.

## Origin reachability and package identity

The production origin and post-release verification require **PRODUCTION** evidence. Visitor fallback, fictional touch attribution and crawler-card checks require **HOSTED PREVIEW**. Git composition is **LOCAL**. Netlify and GitHub management reads establish release and repository metadata.

A fresh credential-free HEAD with no session or referral parameters opened each probe.

```sh
curl --silent --show-error --head --max-time 12 --output /dev/null \
  --write-out 'HTTP %{http_code}; CONNECT %{http_connect}\n' "$origin"
```

| Intended application surface | Origin | Output |
| --- | --- | --- |
| PRODUCTION | `https://revitalizedacademy.com/` | `HTTP 000; CONNECT 403`, exit `56` |
| HOSTED PREVIEW | `https://beta.revitalizedacademy.com/` | `HTTP 000; CONNECT 403`, exit `56` |
| HOSTED PREVIEW, #218 status target | `https://deploy-preview-218--revitalizedacademy.netlify.app/` | `HTTP 000; CONNECT 403`, exit `56` |

All three emitted `curl: (56) CONNECT tunnel failed, response 403`. R22 recorded the exact same outcome for production, beta and the historical #204 alias using the same command. R21 reported `http=000 connect=403 redirect=` on production and beta. **Diagnosed-and-owned, the allowlist gap.** Managed Environment Engineering owns effective egress to the production and preview origins. The observations stopped before an application response. [R22-3][r22] · [R21-3][r21]

Netlify `get-project` and `get-deploy` returned the following fresh read-only inventory.

| Deploy | Quoted identifying fields and function evidence |
| --- | --- |
| Production, `6b08f18e7db6bef5873e5d1e` | `current`, `ready`, `locked=true`, `context=production`, `branch=main`, `commit_ref=null`, 15 functions and 3 schedules. `affiliate-friday-referral` advertises `/r/:code` and `/api/affiliate-referral/vitality`, digest `6ceb229b34f295c279681fd0945ccf443f462d4ddda1fc5c51d8eecc1b94f123`. [Deploy][live] |
| Beta, `6b0ad81ef4fc0d27e3300010` | `current`, `ready`, `commit_ref=fee6c04283adfcbe198b7993805139b6ffd0484d`, 0 available functions. [Deploy][beta] |
| Isolated Office preview, `6b0d7f3eac2b1998e8274e29` | `ready`, `context=deploy-preview`, 1 available function, Office only. [Deploy][office] |
| PR #218 preview, `6b0e3309723e98137e463846` | `ready`, `context=deploy-preview`, `commit_ref=212e1a623134832a28746992172358b852b73b3e`, 6 available functions and 1 schedule. The available-function filter for `referral` and `social-share` returned `[]`. GitHub's combined-status result for the same head was `netlify/revitalizedacademy/deploy-preview=success`. [Deploy][r20preview] · [#218][218] |

**Diagnosed-and-owned.** The green #218 preview identifies a deploy of the overlay branch. Its function manifest lacks the visitor and card handlers from the integrated candidate. Netlify Release owns a pinned preview built with that candidate, its route and function receipts, the preview data binding, and the current Health & Hope Live content and edge binding. The management evidence identifies the active production deployment and the preview package mismatch. Production application behavior, anonymous redirects, touch receipts and crawler HTML remain unverified.

## Staged hosted acceptance

The R23-1 establishment record reconciles the inherited referral evidence and the state of the preserved R21 script and R22 handoff for the next eligible pass. R21 staged 27 unique canonical URLs across nine authorized roster slots and three destinations, with 11 matching issue receipts. The other 16 URLs were derived from the live issuer rule. The R21 handoff differentiates the older signed-out receipts from its staged issuance evidence and says no new hosted visitor chains, touch matches or crawler receipts ran during R21. The bundle describes 27 tested URLs and 11 signed-out receipts. Neither record supplies a qualifying no-session visitor chain and matching touch for this pass. R22 ran no real-link requests and found no item-level issuance update. [R23-1 establishment record][establishment] · [R21-3][r21] · [R22-3][r22]

| Stage | R23 closing evidence and owner |
| --- | --- |
| Visitor fallback and eligible fictional touch | **Diagnosed-and-owned.** The preview HEAD above never reached the app, and the published beta manifest lists zero functions. Zero hosted fallback response bodies and zero fictional touch receipts were observed. Referral Engineering owns the normal browser fallback and eligible fictional touch checks on a matching preview. Preview Policy owns authorized fictional fixture eligibility and retirement. |
| Every real link, fresh anonymous visitor | **Diagnosed-and-owned.** Cloud egress stopped before any app response. No-session status chain and touch match are open for all nine links in each of website, Health & Hope Live and Vitality Roadmap, giving `0 verified / 0 app failures / 27 unattempted`. Referral Engineering owns these traces and touch joins. **Named record gap.** Share Center Engineering owns the protected canonical inventory and current item-level applicability and issuance evidence referenced by R21. The per-person data and receipts belong in that protected workspace. |
| Exact failing biography link | **Named record gap.** The exact link belongs in the protected incident record and is held by Justyn through David. R23-1 found no additional incident record available through the R22 task page. The earlier constructed local case is separate. Current hosted verification of either case is blocked by preview egress. |
| Server-rendered share graphics | **Diagnosed-and-owned.** The same egress and missing candidate bindings blocked all 14 baseline classes and all three staged crawler user agents. Zero new hosted crawler responses or image dimension receipts. Referral Engineering owns the crawler and dimensions pass. Share Center Engineering owns identifying and reissuing older itemless links that select a parent card. **Named record gap.** The offer classification, approved landing and card assets for Holistic Clarity and any uncataloged offers are held by Product and Brand. |
| Digest-bound release custody | **Named record gap.** The reconstructed handler and the production recovery line are distinct. The recovered shared module and complete release package belong with the protected Archive 3 release custody cited by #163. The workspace file inventory returned no matching archive, shared module, canonical inventory or protected workbook filenames. That archive and bound package remain in release custody. Netlify Release owns exact-source and archive hash verification, the complete release manifest and a compatible pinned preview. No local reconstruction inherits those proofs. [Recovery record][recovery] |
| Production exception 3b | **Diagnosed-and-owned.** Preview package and application gates above are open. No deployment ran. The R21 order remains held at its first gate, and the current production deploy remains the locked one above. Netlify Release owns the release sequence after full preview acceptance, with production deployment identity and pre/post authority readbacks. Referral Engineering owns the authorized post-release anonymous checks. |

R15's 67 Node checks covered referral, sharing, Office, session, payment and overlay behavior. Its 24 visitor and 102 crawler checks ran in loopback. R19 expanded those local classes to 70 / 32 / 171. R20 recorded 71 / 32 / 213, including the item-specific crawler fallback. R22's focused fixture run was local and mocked attribution, with `tests 6 / pass 6 / fail 0 / skipped 0`. R23 performed no replacement fixture rerun. [R21-3][r21] · [R22-3][r22]

## Ordered drafts

All six PRs were read from GitHub as `open`, `draft=true`, `merged=false`. The full heads below are both the R22 ledger's starting heads and the live R23 end readback from `git ls-remote origin refs/pull/<number>/head`. GitHub's combined-status and pull-request workflow calls supplied the current status observations. Check-run detail not returned by those calls is carried only as a historical entry where recorded. No existing draft head moved. [R23-1 establishment record][establishment] · [Working register #225][register] · [R22 ledger #226][ledger] · [Ordering #224][ordering]

| Order, draft and live head | R22 work and preceding checks | R23 evidence and closing ownership |
| --- | --- | --- |
| 2C.1 [#189][189] `b465de7140fadc0ccc7b35fe9b9b96c6d57b2c13` | Compared shared library and tests with #194 and restored the decorated-link canonical assertion. Recorded `assessment=success`, `Assessment regression checks=success`. | `statuses=[]`, Assessment regression checks `completed/success`, run `46505603465`. **STILL NEEDS WORK.** The selected composition remains unverified on the required application surfaces. Referral Engineering owns hosted visitor and canonical link acceptance once Netlify Release supplies the pinned package. |
| 2C.2 [#194][194] `94e531ae4eeb610c3848c5748e0a10023eb6bb67` | Selected the shared tracking and crawler changes and reconciled the subsequent overlays. Recorded `assessment=success`, `Assessment regression checks=success`. | `statuses=[]`, Assessment regression checks `completed/success`, run `46518857923`. **STILL NEEDS WORK.** Referral Engineering owns hosted navigation, eligibility and crawler acceptance on the selected stack. |
| 2C.3 [#197][197] `825af8ffc3d740286ecc5e6b11da929284033f5f` | Retained the Facebot and verifier changes after resolving the sibling selection and passing the combined local fixture. Recorded `assessment=success`, `Assessment regression checks=success`. | `statuses=[]`, Assessment regression checks `completed/success`, run `46526654716`. **STILL NEEDS WORK.** Referral Engineering owns the Facebot and browser cases on the hosted integrated candidate. |
| 2C.4 [#204][204] `767bda572493c2782cffc549b9fd38a75ffb3128` | Composed the compatibility overlay after #197. Recorded `statuses=[] check_runs=[] workflow_runs=[]`. | `statuses=[] workflow_runs=[]`. Local composition re-observed `8cb34dce1bc9772aeff0c697ff9fad7b1c4aa20f`. **STILL NEEDS WORK.** Netlify Release owns the matching package and Referral Engineering owns hosted compatibility acceptance. |
| 2C.5 [#209][209] `78e52493621a11fd93903bcee7dd2a3fab8a0193` | Composed the parser overlay after #204. Recorded `statuses=[] check_runs=[] workflow_runs=[]`. | `statuses=[] workflow_runs=[]`. Local composition re-observed `24cb2343030d46e8fa484cfc5403658f41a0f9dd`. **STILL NEEDS WORK.** Referral Engineering owns integrated hosted visitor and crawler evidence for the parser layer. |
| 2C.6 [#218][218] `212e1a623134832a28746992172358b852b73b3e` | Composed the crawler fallback after #209. Recorded `deploy-preview=success`, Redirect rules and Header rules `success`, Pages changed `neutral`, plus six passing integrated local fixtures. | `netlify/revitalizedacademy/deploy-preview=success`, `workflow_runs=[]`. Local composition re-observed `7fd297f5853cbebf6108dbd180c12c89371c6734`, and `aceb508eb19b7593e04f57f98ff01715a7667cc1` with the R22 fixture overlay. **STILL NEEDS WORK.** Netlify management confirmed the matching head and identified two missing functions for visitor and card handling. Netlify Release owns the digest-bound package, and Referral Engineering owns integrated hosted acceptance. |

The local composition applied the #204, #209 and #218 patches in the recorded sequence at #197, then the R22 canonical fixture overlay, using `git apply --index --check`, `git apply --index` and `git write-tree`. `git diff --cached --check` exited `0`. These are re-observations of pinned local trees. The local source declares `/r`, `/r/*` and `/api/affiliate-referral/vitality` in `netlify/functions/affiliate-friday-referral.mjs`, `/share` and `/share/*` in `netlify/functions/social-share.mjs`, and `/health-hope-live` and `/health-hope-live.html` in `netlify/edge-functions/health-hope-social.ts`. The separate #163 record names a different recovered shared-source entry point and confines the recovery overlay to that pinned input. The Netlify evidence establishes the preview package mismatch. Application acceptance remains open. [R22-3][r22] · [Recovery record][recovery]

**STACKS-UNVERIFIED** on #194, #197, #204, #209, #218 and R22-3 for the visitor, canonical-link and share-card source comparison. **STACKS-UNVERIFIED** on #189 for the restored local canonical fixture. Earlier work from #136, #138, #140, #143, #165, #176 and #183 is carried through the R21 sequence. R12 continuity `20becbead150979984f9f57cba14a55106fb7edf` reads live at `refs/pull/166/head`. **INDEPENDENT** of prior drafts for managed egress, deployment metadata, authority, grants and migrations. R23 ran zero hosted route checks, real-link test clicks, authority or database changes, production releases, merges or external contacts. The existing drafts and recovery PR already hold the source candidates. This evidence record uses the dedicated R23 branch and opens no duplicate draft PR.

[establishment]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/b2425aaea79f1f2d3cde0dee15f5c813d1775c00/docs/operations/r23g-1-reconciliation-20261130.md
[r21]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/1fd12c2925edd8331a94fc749776a302e5f8227f/docs/RVA_ROUND21_R21-3_REFERRAL_READINESS.md
[r22]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/f100d93e5dce202f305788d975bc9660c6bf69cf/docs/operations/r22g-3-referral-readiness-20261130.md
[register]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/225
[ledger]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/226
[ordering]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/224
[recovery]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/d4598c5e01c2bdf9abdbc5ae9ff50830ab98e557/docs/deployment-evidence/2026-11-30-office-recovery/referral-repair.md
[live]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b08f18e7db6bef5873e5d1e
[beta]: https://app.netlify.com/projects/revitalizedacademy-staging/deploys/6b0ad81ef4fc0d27e3300010
[office]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b0d7f3eac2b1998e8274e29
[r20preview]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b0e3309723e98137e463846
[189]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/189
[194]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/194
[197]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/197
[204]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/204
[209]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/209
[218]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/218
