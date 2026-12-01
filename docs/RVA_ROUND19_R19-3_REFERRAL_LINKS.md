# Round 19 referral links

**Proof set item 2 is NOT PROVEN.** The draft fixes ambiguous destination and item selection in the reconstructed visitor handler. The change passed local visitor and crawler checks. The task environment could not reach the hosted preview or production referral origin. Exception 3b stayed gated.

## Opening reachability

The required surfaces were **PRODUCTION** for the referral origin and real anonymous link chains, **HOSTED PREVIEW** for candidate visitor and crawler acceptance, and **LOCAL** for the route regression and catalog build.

The R19-1 establishment record is [`docs/operations/r19g-1-reconciliation-20261130.md`](https://github.com/eaglevisiondigital/revitalizedacademy/blob/codex/r19g-1-reconciliation/docs/operations/r19g-1-reconciliation-20261130.md). R18-3's GitHub evidence quotes the following command for the production referral origin `https://revitalizedacademy.com/` and each named hosted preview origin. R18 recorded exit `56`, `curl: (56) CONNECT tunnel failed, response 403`, and `connect=403 status=000`. R18 did not execute exception 3b. [R18-3 evidence](https://github.com/eaglevisiondigital/revitalizedacademy/blob/767bda572493c2782cffc549b9fd38a75ffb3128/docs/RVA_ROUND18_R18-3_REFERRAL_LINKS.md)

```sh
curl --head --silent --show-error --max-time 12 --output /dev/null --write-out 'connect=%{http_connect} status=%{http_code}\n' "$url"
```

R19-3 ran that probe once on each surface before visitor and crawler work.

| Surface | Origin | Result |
| --- | --- | --- |
| Production referral | `https://revitalizedacademy.com/` | `connect=403 status=000`, exit 56 |
| Production Netlify site | `https://revitalizedacademy.netlify.app/` | `connect=403 status=000`, exit 56 |
| Hosted preview, R18 referral draft alias | `https://deploy-preview-204--revitalizedacademy.netlify.app/` | `connect=403 status=000`, exit 56 |
| Hosted preview, R17 referral draft alias | `https://deploy-preview-197--revitalizedacademy.netlify.app/` | `connect=403 status=000`, exit 56 |
| Hosted preview, immutable Office reference | `https://6b0d7f3eac2b1998e8274e29--revitalizedacademy.netlify.app/` | `connect=403 status=000`, exit 56 |
| Hosted preview, Supabase origin | `https://ferlxtisjxdvkjkgkqiy.supabase.co/` | `connect=403 status=000`, exit 56 |

Every probe emitted `curl: (56) CONNECT tunnel failed, response 403`. This is a reachability re-observation from the current environment. **Diagnosed-and-owned, the allowlist gap.** Managed Environment Engineering owns effective outbound access to the release and preview hosts. The named Office preview is a reference point. R18 recorded only one available function there. Netlify Release owns a pinned preview with the complete referral and share routes, card assets, and preview-only bindings.

R15-3's 67 Node tests were local checks for referral, social, Office, session, payments, and overlay behavior. Its 24 visitor cases were synthetic loopback checks. Its 102 crawler checks used loopback. R16-3 recorded 68 Node, 26 visitor, and 108 crawler cases locally. R17-3 #197 covered 68 Node, 26 visitor, and 162 crawler cases locally. R18-3 #204 covered 69 Node, 28 visitor, and 165 crawler cases locally. The separate protected receipt summarized 27 signed-out canonical flows with `passed=27`, `expected_redirect_status=303`, `expected_final_status=200`, `all_final_documents_html=true`, `cookie_retained=27`, and `first_touch_retained_on_subsequent_destinations=18`. Per-link touch matches and the origin-returned deployment identity remain record gaps. [R15-3](https://github.com/eaglevisiondigital/revitalizedacademy/pull/189) · [R16-3](https://github.com/eaglevisiondigital/revitalizedacademy/pull/194) · [R17-3](https://github.com/eaglevisiondigital/revitalizedacademy/pull/197) · [R18-3](https://github.com/eaglevisiondigital/revitalizedacademy/pull/204) · [Historical receipt summary](https://github.com/eaglevisiondigital/revitalizedacademy/blob/d4598c5e01c2bdf9abdbc5ae9ff50830ab98e557/docs/deployment-evidence/2026-11-30-office-recovery/advocate-priority-continuation.json)

## Visitor behavior and touch

**Diagnosed-and-fixed on LOCAL.** The R18 overlay rejected duplicate `to` and `item` parameters before the authority RPC, but it chose the redirect from the first value before rejecting the request. The R19 overlay uses the homepage when `to` is ambiguous and the single valid destination when only the item is ambiguous. Unique item and destination selection still use the existing allowlists. Rejections use the existing empty HTTP 303 response and server-only reason. The authority RPC, grants, touch payload, and cookie handling are outside the change.

The baseline command was `node --input-type=module` importing the staged R18 handler and issuing synthetic `Request` objects with a throwing fetch stub. The R19 command was `node scripts/verify-referral-visitor-local.mjs`, which tested the same behavior through HTTP on loopback.

| Synthetic query | R18 handler output | R19 loopback output |
| --- | --- | --- |
| `to=health-hope-live&to=website` | `{"status":303,"location":"/health-hope-live","bytes":0}` | `"status":[303,200],"final":"/","bodyClass":"empty -> text/html","bytes":0,"setCookie":false` |
| `to=website&item=longevity-matrix&item=founders` | `{"status":303,"location":"/#matrix","bytes":0}` | `"status":[303,200],"final":"/","bodyClass":"empty -> text/html","bytes":0,"setCookie":false` |
| `to=website&to=vitality-roadmap&item=longevity-matrix` | First item selected before ambiguity rejection | `"status":[303,200],"final":"/","bodyClass":"empty -> text/html","bytes":0,"setCookie":false` |
| `to=vitality-roadmap&item=vitality-roadmap&item=website` | Unique destination remains usable | `"status":[303,200],"final":"/consult.html","bodyClass":"empty -> text/html","bytes":0,"setCookie":false` |

The regression `uses only unambiguous destinations and share items for visitor navigation` asserted zero mock RPC calls and four server log reasons of `ambiguous_referral_parameters`. Two inherited assertions originally failed with actual `/` and expected `/consult.html` or `/plans.html#holistic-foundations`. Those expectations represented the previous first-value behavior. The updated assertions name the homepage fallback explicitly.

```text
node --test tests/social-share.test.mjs tests/affiliate-friday-referral.test.mjs tests/affiliate-friday-office.test.mjs tests/staff-session-runtime.cjs tests/payments-v1.test.mjs tests/share-center-overlay.test.mjs
ℹ tests 70
ℹ pass 70
ℹ fail 0
ℹ skipped 0

npm run build:production-vitality
{"files":411,"environment":"production","projectRef":"voalfpxiyznnqfcqcymd","socialCards":14}

node scripts/verify-referral-visitor-local.mjs
{"passed":32,"failed":0,"skipped":0}
```

The build command produced local files from the project's production configuration. The first broad Node run failed on ESM resolution for `sharp` in the shared dependency directory. `npm ci --cache /workspace/work/r19g-3-npm-cache --no-audit --no-fund` returned `added 59 packages in 2s` and `sharp=0.34.5` in the isolated checkout. The quoted passing run used the committed lockfile.

The synthetic regression matrix included the following loopback responses. These checks used a mock authority RPC. The retained R18 checks for rejection and touch recording remain supporting local evidence.

| Condition | Loopback output |
| --- | --- |
| Non-service caller at RPC | `"status":[303,200],"final":"/health-hope-live","bodyClass":"empty -> text/html","setCookie":false,"reason":"rpc_execute_permission_denied"` |
| Malformed code | `"status":[303,200],"final":"/consult.html","bodyClass":"empty -> text/html","setCookie":false,"reason":"invalid_code_format"` |
| Unknown destination | `"status":[303,200],"final":"/","bodyClass":"empty -> text/html","setCookie":false,"reason":"unsupported_destination"` |
| Browser-supplied hash | `"status":[303,200],"final":"/consult.html","bodyClass":"empty -> text/html","setCookie":false,"reason":"unexpected_referral_hash"` |
| Unexpected key | `"status":[303,200],"final":"/consult.html","bodyClass":"empty -> text/html","setCookie":false,"reason":"unsupported_referral_parameter"` |
| Ineligible fixture | `"status":[303,200],"final":"/","bodyClass":"empty -> text/html","setCookie":false,"reason":"rpc_role_or_authority_rejected"` |
| Issued touch mock | `"status":[303,200],"final":"/","bodyClass":"empty -> text/html","setCookie":true,"reason":null` |

**HOSTED PREVIEW diagnosed-and-owned** for all six rejection conditions, raw-response checks, and the successful touch. Managed Environment Engineering owns the allowlist gap. Preview Policy owns an eligible fictional record and its retirement. R18's preview management read reported `{"linked_profiles":9,"eligible_linked_memberships":0}`. Referral Engineering owns matching an anonymous status chain, final HTML and touch receipt after the preview becomes accessible.

## Actual Health Advocate links

**PRODUCTION and HOSTED PREVIEW diagnosed-and-owned** for every offered Website, Health & Hope Live, and Vitality Roadmap link across the nine real Health Advocates. The opening requests stopped at CONNECT. Share Center Engineering owns the current private issuance inventory and per-destination applicability. Referral Engineering owns the anonymous chains, final landing and corresponding authorized touch receipts. No real referral URL or corresponding touch was exercised in this round.

**Named record gap.** The exact failing bio URL is absent from the accessible evidence. Justyn holds it, with David as the existing relay. Its exact value belongs in the protected incident record. The labeled constructed equivalent used synthetic code and social tracking decoration. The loopback verifier returned `"name":"constructed-bio-equivalent","status":[303,200],"final":"/","bodyClass":"empty -> text/html","setCookie":false,"reason":"rpc_role_or_authority_rejected"`. Referral Engineering owns exact replay when the URL is available on the approved surface.

## Share graphics

Hosted proof requires authenticated Share Center issuance and Facebook and X crawler fetches. The inherited approved brand-locked catalog contains 14 item-specific 1200 × 630 cards. The local build report above quotes `"socialCards":14`. The Share Center's item issuance selects the corresponding card from this catalog. Local checks ran against the inherited issuance overlay with a synthetic Office response. They do not establish the hosted issue-time card or actual offer coverage. [Catalog](https://github.com/eaglevisiondigital/revitalizedacademy/blob/825af8ffc3d740286ecc5e6b11da929284033f5f/config/social-share.json) · [Issuance overlay](https://github.com/eaglevisiondigital/revitalizedacademy/blob/825af8ffc3d740286ecc5e6b11da929284033f5f/release-overlays/round14-share-center.patch)

```text
node scripts/verify-social-share.mjs --local
{"passed":171,"failed":0}
```

No crawler cases were skipped. Each of `facebookexternalhit/1.1`, `Facebot`, and `Twitterbot/1.0` received both of the new synthetic fallback cases, for six responses total. Per response, the verifier printed `"redirect":{"status":"303","location":"https://6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app/"},"html":"200","title":"ReVitalized Academy","card":"summary_large_image","image":"https://6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app/assets/social-share/website.png","type":"image/png","dimensions":{"format":"png","width":1200,"height":630},"errors":[]`. Those domains were mapped to loopback in the verifier. The other 165 cases are inherited regressions verifying the catalog's server-rendered metadata, canonical links, item images and continuation behavior.

- **Diagnosed-and-owned.** Managed Environment Engineering owns hosted reachability. Netlify Release and Share Center Engineering own the pinned referral preview, isolated issue-time transport and crawler acceptance on each offered item.
- **Named record gap.** Current active Health & Hope Live document, edge metadata binding and card at the pinned preview. Netlify Release owns those records. Local tests use the historical `42bfbd0cbd95b28ea5d27c17b3aecaf9fa99c8f9:health-hope-live.html`. `git cat-file -t` returned `blob`.
- **Diagnosed-and-owned.** Older itemless links identify the parent destination only and can show its generic card. Share Center Engineering owns reissuing item-specific URLs for affected offers.
- **Named record gap.** Holistic Clarity or additional current offer classification, public destination and approved artwork. Product and Brand own those inputs and Share Center Engineering owns publishing those items in the approved catalog. No new art or public offer was inferred.

## Candidate scope and production exception

The branch starts at GitHub main `79debed92925b920f9052d9c522a796bbf929223`. Its incremental patch applies to a detached checkout of #197 at `825af8ffc3d740286ecc5e6b11da929284033f5f`, after the #204 overlay is staged. The patch format keeps unrelated ancestors outside this branch. The first stage is the pinned patch from #204. The second stage is [the Round 19 patch](../release-overlays/round19-referral-ambiguous-links.patch).

```sh
git show 767bda572493c2782cffc549b9fd38a75ffb3128:release-overlays/round18-referral-parameters.patch > /tmp/rva-round18-referral-parameters.patch
git apply --index /tmp/rva-round18-referral-parameters.patch
git apply --check --cached /path/to/round19-referral-ambiguous-links.patch
git apply /path/to/round19-referral-ambiguous-links.patch
git apply --check --reverse /path/to/round19-referral-ambiguous-links.patch
```

The forward index validation and reverse worktree validation each exited zero. The prior candidate draws from #136 visitor fallback, #138 approved cards and server HTML, #140 release comparison, #143 crawler coverage, #165 preview-safe catalog and routes, #176 share issuance and #183 the item-specific crawler and Share Center overlay. [#136](https://github.com/eaglevisiondigital/revitalizedacademy/pull/136) · [#138](https://github.com/eaglevisiondigital/revitalizedacademy/pull/138) · [#140](https://github.com/eaglevisiondigital/revitalizedacademy/pull/140) · [#143](https://github.com/eaglevisiondigital/revitalizedacademy/pull/143) · [#165](https://github.com/eaglevisiondigital/revitalizedacademy/pull/165) · [#176](https://github.com/eaglevisiondigital/revitalizedacademy/pull/176) · [#183](https://github.com/eaglevisiondigital/revitalizedacademy/pull/183)

- **INDEPENDENT of R15-3 #189** for visitor navigation, tracking compatibility and crawler checks. The pinned #197 plus #204 baseline uses the recovered #163 URL contract and excludes #189's head. The local ancestry query `git merge-base --is-ancestor b465de7 825af8f` returned exit 1.
- **STACKS-UNVERIFIED on R16-3 #194, R17-3 #197 and R18-3 #204** for reconstructed visitor navigation and supporting visitor and crawler verification. The reconstructed routes still need integration against the digest-bound serving package and a pinned hosted proof run. The existing card and Share Center assets are used in local regression verification with that same unverified baseline.
- **INDEPENDENT of R15, R16, R17 and R18** for production rollout, authority, grants, database migrations, schedules and the Office package. The R19 patch only adjusts referral navigation and its verification.

**PRODUCTION diagnosed-and-owned.** The required preview visitor, real-link and share gates did not pass. Netlify Release owns assembly and release of the complete pinned package under exception 3b after those gates pass. Referral Engineering owns post-release graceful anonymous fallback, a real link per destination, and the read-only production authority comparison. R19-3 performed zero deployments, merges, production test clicks, test writes, authority changes, or external contacts.
