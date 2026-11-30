# Round 17 referral visitor and share-card evidence

**Partial. Notification proof set item 2 is NOT PROVEN.** The local candidate fixes a missed Meta crawler path. The hosted visitor, card and touch acceptance gates remain open because the managed proxy denied connections before the requests reached those origins.

## Starting record and draft relationships

R17-1 matched R15-3 to draft #189 at `b465de7140fadc0ccc7b35fe9b9b96c6d57b2c13` and R16-3 to draft #194 at `94e531ae4eeb610c3848c5748e0a10023eb6bb67`. The published R16 consolidation records the production exceptions as held. R15-3's 67 Node tests covered referral, social, Office, session, payment and overlay surfaces. Its 24 visitor cases used synthetic loopback requests and its 102 crawler checks used local responses. R16-3 reported 68 Node tests, 26 visitor cases and 108 crawler cases, all local. Its hosted management query returned zero eligible linked preview memberships, separately from the failed visitor-origin requests. [R17-1 reconciliation](https://github.com/eaglevisiondigital/revitalizedacademy/blob/codex/r17g-1-reconciliation/docs/operations/r17g-1-reconciliation-20261130.md) · [R15-3 evidence](https://github.com/eaglevisiondigital/revitalizedacademy/pull/189) · [R16-3 evidence](https://github.com/eaglevisiondigital/revitalizedacademy/pull/194) · [R16 closing record](https://github.com/eaglevisiondigital/revitalizedacademy/pull/196)

- **STACKS-UNVERIFIED on R16-3 #194** for referral navigation, share-card sources, and their tests. This branch changes crawler recognition and extends local verification. The stacked draft remains subject to evidence on the intended hosted surfaces.
- **INDEPENDENT of R15-3 #189** for referral navigation, social-parameter handling and card verification. R16's parentage carries the earlier #183 candidate and an independent tracking compatibility implementation. This change neither needs nor applies the #189 patch.
- **INDEPENDENT of R15 and R16** for the production release, recovered Office artifact, preview policy and touch authority. This branch contains no migration, grant, membership, route, schedule or deployment configuration changes. The touch RPC and its existing authority predicate retain the same behavior for browser requests.

The stack carries #136 for fallback navigation, #138 for server HTML and approved art, #140 for the staged overlay method, #143 for the crawler verifier, #165 for the R12 visitor routes and catalog, #176 for issuance compatibility, and #183 for the Share Center overlay and item-specific crawler path. The published R12 continuation #166 supplies historical aggregate context. The R17 fix applies to the crawler classification shared by the direct-referral handler and share page. [#136](https://github.com/eaglevisiondigital/revitalizedacademy/pull/136) · [#138](https://github.com/eaglevisiondigital/revitalizedacademy/pull/138) · [#140](https://github.com/eaglevisiondigital/revitalizedacademy/pull/140) · [#143](https://github.com/eaglevisiondigital/revitalizedacademy/pull/143) · [#165](https://github.com/eaglevisiondigital/revitalizedacademy/pull/165) · [#176](https://github.com/eaglevisiondigital/revitalizedacademy/pull/176) · [#183](https://github.com/eaglevisiondigital/revitalizedacademy/pull/183) · [#166](https://github.com/eaglevisiondigital/revitalizedacademy/pull/166)

## Origin reachability

Required surfaces were **PRODUCTION** for the referral origin and **HOSTED PREVIEW** for the candidate visitor and preview REST origins. R16-3's published preview command was `curl --head --max-time 8 -sS -o /dev/null -w 'origin_http=%{http_code} connect_http=%{http_connect}\n' <preview-origin>/`. Its output was `curl: (56) CONNECT tunnel failed, response 403` and `origin_http=000 connect_http=403`. The same record gives `http=000 connect=403` for its production homepage probe and omits that probe's exact command. [R16-3 recorded probes](https://github.com/eaglevisiondigital/revitalizedacademy/blob/94e531ae4eeb610c3848c5748e0a10023eb6bb67/docs/RVA_ROUND16_R16-3_REFERRAL_LINKS.md)

R17 ran the following safe root-page checks before scoring visitor work:

```sh
curl --head --silent --show-error --max-time 20 --output /dev/null --write-out 'CONNECT %{http_connect}; origin %{http_code}\n' https://revitalizedacademy.com/
curl --head --silent --show-error --max-time 20 --output /dev/null --write-out 'CONNECT %{http_connect}; origin %{http_code}\n' https://deploy-preview-194--revitalizedacademy.netlify.app/
curl --head --silent --show-error --max-time 20 --output /dev/null --write-out 'CONNECT %{http_connect}; origin %{http_code}\n' https://6b0d7f3eac2b1998e8274e29--revitalizedacademy.netlify.app/
curl --head --silent --show-error --max-time 20 --output /dev/null --write-out 'CONNECT %{http_connect}; origin %{http_code}\n' https://ferlxtisjxdvkjkgkqiy.supabase.co/
```

Each returned exit 56 and the same output:

```text
curl: (56) CONNECT tunnel failed, response 403
CONNECT 403; origin 000
```

**Diagnosed-and-owned, the allowlist gap.** The proxy blocked connection establishment. Managed Environment Engineering owns effective access to the selected origins. Netlify Release owns pinning a complete preview with the referral and share routes, current event page, card assets and preview-only bindings. Preview Policy owns an eligible fictional fixture and retirement evidence. Referral Engineering owns the hosted matrix when those dependencies are available.

## Visitor fallback and touch behavior

Required surface is **HOSTED PREVIEW** for the six rejection classes, malformed links and a successful touch. The observed behavioral checks below ran **LOCALLY** with a mocked RPC. The hosted acceptance closes diagnosed-and-owned under the allowlist gap above.

**Diagnosed-and-fixed locally.** The R16 candidate's classifier matched `facebookexternalhit/<version>` and `Twitterbot/<version>`. Meta's bare `Facebot` token took the browser path. A local `node --input-type=module` probe imported the two handlers, used a synthetic preview context, mocked the touch RPC as retained and sent `User-Agent: Facebot` to a legacy event referral and its share page. The same probe before and after the classifier change returned:

```text
Before {"status":303,"location":"/health-hope-live","touches":1,"cardHasAutoContinue":true}
After  {"status":303,"location":"/share/health-hope-live?ref=RVA-0000000000","touches":0,"cardHasAutoContinue":false}
```

```text
npm run build:production-vitality
{"files":411,"environment":"production","projectRef":"voalfpxiyznnqfcqcymd","socialCards":14}

node --test tests/social-share.test.mjs tests/affiliate-friday-referral.test.mjs tests/affiliate-friday-office.test.mjs tests/staff-session-runtime.cjs tests/payments-v1.test.mjs tests/share-center-overlay.test.mjs
ℹ tests 68
ℹ pass 68
ℹ fail 0
ℹ skipped 0
✔ serves destination cards without touches for legacy referral crawler requests
✔ recognized share decorations preserve continuation and crawler HTML stays on the card

node scripts/verify-referral-visitor-local.mjs
{"passed":26,"failed":0,"skipped":0}
```

The build wrote a local static artifact. The unchanged 26-case visitor matrix is a regression re-observation. Every case reached an HTML landing after an empty `303`. Selected rows below summarize the verifier's `status`, `final`, `setCookie` and server-only `reason` fields. The authority and ACL responses were mocked.

| Synthetic class | Status and final path | Cookie | Logged reason |
| --- | --- | --- | --- |
| Malformed code, missing code, malformed encoding or extra path | `303 → 200` to `/consult.html` or `/health-hope-live` | Absent | `invalid_code_format` |
| Unknown or duplicated destination | `303 → 200` to `/` | Absent | `unsupported_destination` or `ambiguous_referral_parameters` |
| Unknown or mismatched item | `303 → 200` to `/` | Absent | `unsupported_share_item` |
| Browser-supplied hash or extra key | `303 → 200` to `/consult.html` | Absent | `unexpected_referral_hash` or `unsupported_referral_parameter` |
| RPC rejects role | `303 → 200` to `/health-hope-live` | Absent | `rpc_execute_permission_denied` |
| RPC rejects hash or payload | `303 → 200` to `/consult.html` | Absent | `rpc_payload_rejected` |
| Revoked, suspended and pending fixtures | `303 → 200` to each corresponding destination | Absent | `rpc_role_or_authority_rejected` |
| Constructed bio equivalent with fictional social parameters | `303 → 200` to `/` | Absent | `rpc_role_or_authority_rejected` |
| Accepted synthetic touches | `303 → 200` to `/`, `/health-hope-live` and `/consult.html` | Present | None |

## Real anonymous links

Required surfaces are **HOSTED PREVIEW** for the candidate acceptance and **PRODUCTION** for each of the nine real approved records, per offered destination, including a matching touch when authority passes. Observed evidence is origin reachability only. Zero actual links were requested. A GET to an actual production link can record a touch, so use existing authorized visitor event evidence for production touch correlation.

- **Diagnosed-and-owned** for hosted visitor validation. Managed Environment Engineering owns resolving the allowlist gap. Referral Engineering owns correlating the authorized anonymous chains with their existing touch receipts.
- **Named record gap** for the complete current offer and issuance inventory of website, Health & Hope Live and Vitality Roadmap links. Share Center Engineering owns the protected offer inventory and evidence location. Each unobserved link remains unverified.
- **Named record gap** for the verbatim failing bio link. The reporting advocate holds the original in the private incident workflow, with David as the existing relay. Referral Engineering owns replay on the approved preview after it arrives. The constructed local equivalent is quoted above.

## Share graphics

Required surface is **HOSTED PREVIEW** for authenticated issuance and crawler fetches of each offered destination and item type. Observed **LOCAL** evidence covers the recovered Share Center overlay in the synthetic harness and the built catalog using the historical event fixture. The recovery transport is production-pinned by design. A separately pinned preview build and preview-bound issuance configuration remain required.

```text
node scripts/verify-social-share.mjs --local
{"passed":162,"failed":0}
```

The harness completed 54 cases for each of `facebookexternalhit/1.1`, `Facebot` and `Twitterbot/1.0`, with zero skips. For each case it checked server-rendered title, description, canonical URL, site name, image URL, alt text, image type and dimensions, the X summary card, and the absence of automatic continuation on crawler share pages. Each referenced PNG decoded at `1200 × 630`. The synthetic legacy Vitality Roadmap referral returned an empty `303` to `/share/vitality-roadmap?ref=RVA-0000000000`, then `200 text/html`. Its tags included `og:title=Free Vitality Roadmap | ReVitalized Academy`, `og:type=website`, `twitter:card=summary_large_image` and both image tags pointing to `/assets/social-share/vitality-roadmap.png` on the case's mapped origin. The harness printed the full metadata and image URL for every agent and case. The mapped origins supplied local host headers. The 54 Facebot checks and the new metadata and auto-continuation assertions extend R16's checks.

The build emitted 14 approved cards. It covers the three destinations, six public pages, the Longevity Matrix, Holistic Foundations, Vitality Accelerator and the two Total Wellness Intensives.

| Hosted gap | Closing form |
| --- | --- |
| All 14 catalog items, their crawler checks and authenticated Share Center issuance | **Diagnosed-and-owned.** Managed Environment Engineering owns the proxy blocker. Netlify Release and Share Center Engineering own applying the overlay to the correct preview build, verifying issued links, and running the crawler checks there. |
| Current Health & Hope Live landing | **Named record gap.** Netlify Release owns the current hosted event HTML, edge handler binding and corresponding card at the pinned preview. The harness used Git object `42bfbd0cbd95b28ea5d27c17b3aecaf9fa99c8f9:health-hope-live.html`. |
| Legacy itemless links that might refer to anchored content | **Diagnosed-and-owned.** These links carry the parent destination only. Share Center Engineering owns checking older offers and issuing any required item-specific URLs. |
| Holistic Clarity and other offers absent from the approved catalog | **Named record gap.** Product and Brand own the offer decision, approved landing and artwork. Share Center Engineering owns catalog reconciliation when those inputs exist. |

## Production exception 3b

Required surface is **PRODUCTION**, conditional on passing hosted acceptance. The carried R16 record identifies locked deploy `6b08f18e7db6bef5873e5d1e` and confirms that exception 3b did not run. R17's origin was unreachable and its preview gates remain open. Netlify Release owns the complete candidate inventory comparison against the active deployment and the release after those gates pass. Referral Engineering owns the subsequent anonymous fallback, issued-destination and authority evidence. R17-3 made zero production deployments, test touches, test writes or grant changes. [R16-3 production disposition](https://github.com/eaglevisiondigital/revitalizedacademy/blob/94e531ae4eeb610c3848c5748e0a10023eb6bb67/docs/RVA_ROUND16_R16-3_REFERRAL_LINKS.md#4-production-release)
