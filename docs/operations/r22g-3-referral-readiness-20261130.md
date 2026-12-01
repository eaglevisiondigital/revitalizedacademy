# Round 22 referral readiness

**Proof item 2 is NOT PROVEN.** Production and hosted preview requests stopped at the managed proxy. Round 22 resolved the local source selection and restored coverage for canonical URLs with tracking decorations. The hosted candidate and item-level evidence remain open. Exception 3b remains held.

## Origin evidence

The production referral origin requires **PRODUCTION** evidence. The pinned preview requires **HOSTED PREVIEW** evidence for visitor landings, fictional attribution and crawler cards. Source composition and fixture tests in this report are **LOCAL**. The opening probes used a fresh curl invocation without credentials, cookies or referral parameters.

```sh
curl --silent --show-error --head --max-time 12 --output /dev/null \
  --write-out 'HTTP %{http_code}; CONNECT %{http_connect}\n' "$origin"
```

| Surface | Origin | Result |
| --- | --- | --- |
| PRODUCTION | `https://revitalizedacademy.com/` | `HTTP 000; CONNECT 403`, exit `56` |
| HOSTED PREVIEW | `https://beta.revitalizedacademy.com/` | `HTTP 000; CONNECT 403`, exit `56` |
| HOSTED PREVIEW, historical alias | `https://deploy-preview-204--revitalizedacademy.netlify.app/` | `HTTP 000; CONNECT 403`, exit `56` |

Each invocation emitted `curl: (56) CONNECT tunnel failed, response 403`. **Diagnosed-and-owned, the allowlist gap.** Managed Environment Engineering owns effective egress to the production and pinned preview origins. Referral Engineering owns the staged hosted pass after an application response is available.

Round 21 recorded the same production and beta results as `http=000 connect=403 redirect=`. Its `rows=27 uniqueUrls=27 matching_issuance_receipts=11` refers to issuance evidence in the protected inventory. Round 21 explicitly recorded that no new hosted visitor chains, touch matches or crawler receipts ran. Its local historical counts cover Node fixtures, loopback visitors and loopback crawlers, respectively. Round 15 recorded 67 / 24 / 102, Round 19 recorded 70 / 32 / 171, and Round 20 recorded 71 / 32 / 213. [Round 21 owning report][r21] [Round 21 consolidation][ordering]

## Draft ordering and acceptance evidence

The six draft heads below came from `git ls-remote origin 'refs/pull/<number>/head'` and match the register. The check column lists Round 21's recorded GitHub checks. The GitHub Actions workflow lookup returned a completed and successful Assessment regression workflow for #189, #194 and #197 and no Actions workflow rows for #204, #209 and #218. Round 22's local runs are identified after the table. The original PRs retain their existing branch heads and remain open for acceptance.

| Order / draft | Head before and after | Recorded checks | Round 22 work and remaining owner |
| --- | --- | --- | --- |
| 2C.1 [#189][189] | `b465de7140fadc0ccc7b35fe9b9b96c6d57b2c13` | `assessment=success, Assessment regression checks=success` | Compared recovered-link changes with #194 on the shared library and two test files. All six added tracking keys are present in #194. Restored the combined decorated issue-time URL and exact undecorated `og:url` assertion in the Round 22 overlay. Referral Engineering owns candidate acceptance, including hosted evidence. |
| 2C.2 [#194][194] | `94e531ae4eeb610c3848c5748e0a10023eb6bb67` | `assessment=success, Assessment regression checks=success` | Selected #194 with its shared tracking keys, crawler handler and verifier changes. `git merge-base` with #189 returned the #183 head `ecc63d9ec4167f0d39b918bbbb83a8e10471a6de`. Resolved subsequent overlays in sequence and carried forward the missing coverage above. Referral Engineering owns hosted acceptance. |
| 2C.3 [#197][197] | `825af8ffc3d740286ecc5e6b11da929284033f5f` | `assessment=success, Assessment regression checks=success` | Verified #194 is an ancestor. Selected #197's Facebot classifier, verifier and test changes atop the selected ancestor. The local Facebot and combined decorated canonical assertions passed after all overlays. Referral Engineering owns hosted acceptance of this unverified stack. |
| 2C.4 [#204][204] | `767bda572493c2782cffc549b9fd38a75ffb3128` | `statuses=[] check_runs=[] workflow_runs=[]` | Compatibility overlay applied with `git apply --index --check` and `git apply --index` after #197. `git write-tree` returned `8cb34dce1bc9772aeff0c697ff9fad7b1c4aa20f`. Netlify Release and Referral Engineering own the matching preview package and hosted verification. |
| 2C.5 [#209][209] | `78e52493621a11fd93903bcee7dd2a3fab8a0193` | `statuses=[] check_runs=[] workflow_runs=[]` | Parser overlay applied with both checks after #204. `git write-tree` returned `24cb2343030d46e8fa484cfc5403658f41a0f9dd`. Referral Engineering owns hosted visitor, browser and crawler acceptance on the integrated candidate. |
| 2C.6 [#218][218] | `212e1a623134832a28746992172358b852b73b3e` | `deploy-preview=success, Redirect rules - revitalizedacademy=success, Header rules - revitalizedacademy=success, Pages changed - revitalizedacademy=neutral` | Crawler fallback overlay applied with both checks after #209. `git write-tree` returned `7fd297f5853cbebf6108dbd180c12c89371c6734`, exactly the existing staging tree. The new regression overlay changes only `tests/social-share.test.mjs` and yields `aceb508eb19b7593e04f57f98ff01715a7667cc1`. Netlify Release owns the digest-bound package and Referral Engineering owns hosted acceptance. |

Before adding the Round 22 overlay, the existing LOCAL fixture selection on #197 and successive #204, #209 and #218 composition trees reported `ℹ tests 4`, `ℹ pass 4`, `ℹ fail 0`, `ℹ skipped 0` per run. The pattern comprised the first four terms below. After applying the Round 22 overlay on the scratch composition, the extended run on Node `v24.22.3` exercised in-process requests and synthetic, mocked attribution. The card build ran locally on fixture assets.

```sh
node --test --test-name-pattern='preserves attribution for both social query patterns|Facebook and X crawlers receive complete|recognized share decorations preserve continuation|issued canonical Share Center links|build emits distinct 1200x630 PNGs|keeps the item card for crawlers when a referral is missing its code' \
  tests/affiliate-friday-referral.test.mjs tests/social-share.test.mjs
```

```text
✔ preserves attribution for both social query patterns observed in the referral incident
✔ keeps the item card for crawlers when a referral is missing its code
✔ Facebook and X crawlers receive complete, distinct server HTML for every catalog item
✔ recognized share decorations preserve continuation and crawler HTML stays on the card
✔ build emits distinct 1200x630 PNGs and injects HTML tags in published pages
✔ issued canonical Share Center links render item cards and preserve the anonymous touch flow
ℹ tests 6
ℹ pass 6
ℹ fail 0
ℹ skipped 0
```

The Round 22 reviewable test overlay is [round22-referral-canonical-check.patch](../../release-overlays/round22-referral-canonical-check.patch), SHA-256 `219d11e44fbf4c24885949922e526edcf5e644c644499d996b017af9a56ee7b1`. Apply the three pinned overlays in the existing staging order in a scratch checkout, confirm the staged tree `7fd297f5853cbebf6108dbd180c12c89371c6734`, and run `git apply --index --check "$overlay"` and `git apply --index "$overlay"` with the path to the Round 22 overlay. This round validated the resulting staged tree and ran `git diff --cached --check`, exit `0`. [Existing stage][r21]

## Staged package and closing owners

| Existing staging element | Round 22 state |
| --- | --- |
| Visitor source and handler | The existing composition is pinned locally and has new canonical-URL fixture coverage. **Named record gap.** Netlify Release owns the exact digest-bound recovered source comparison, compatible pinned hosted preview and full release package with routes and current event asset bindings. |
| 27 canonical URLs | The aggregate staged count and 11 issuance receipts come from the protected Round 21 inventory. **Named record gap.** Share Center Engineering owns current protected offer applicability and issuance evidence. Referral Engineering owns fresh no-session redirect traces and matched touch receipts. No new request to a real URL ran. |
| Per-class crawler checklist | Fourteen baseline classes and three crawler user agents remain staged in Round 21. **Diagnosed-and-owned.** The allowlist gap blocked hosted crawler coverage. Referral Engineering owns hosted card and dimension receipts. Product and Brand own the offer classification, destination and approved artwork for Holistic Clarity and any uncataloged offer. |
| Exception 3b sequence | The ordered steps and prior authority baseline stand in Round 21's packet. **Diagnosed-and-owned.** The allowlist gap and missing pinned package and item-level receipts keep the release gated. Netlify Release owns the package and gated sequence. |
| Exact failing bio URL | **Named record gap.** The exact URL belongs in the protected incident record. Justyn holds it through David. Referral Engineering owns the exact check when received. |

**STACKS-UNVERIFIED** on #194, #197, #204, #209 and #218 for the local visitor, Share Center canonical URL and crawler composition. **STACKS-UNVERIFIED** on #189 for restored fixture coverage only. **INDEPENDENT** of prior drafts for authority, grants, production deployment and migrations. No authority or application code changed in Round 22. Zero production deployments, referral test clicks on production, database writes, merges and external contacts. The reviewable record and overlay stand on `codex/r22g-3-referral-links`. The existing drafts hold the source candidates, so this handoff opens no additional PR.

[r21]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/1fd12c2925edd8331a94fc749776a302e5f8227f/docs/RVA_ROUND21_R21-3_REFERRAL_READINESS.md
[ordering]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/224
[189]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/189
[194]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/194
[197]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/197
[204]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/204
[209]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/209
[218]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/218
