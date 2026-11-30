# Round 16 referral links

**Partial. Notification proof item 2 is NOT PROVEN.** The draft candidate has local visitor, Share Center and crawler evidence. An effective preview allowlist, an eligible preview fixture, authenticated Share Center issuance and fresh anonymous link and touch evidence remain open.

## Starting position and relationship to prior work

R16-1 reconciled prior drafts against GitHub and identified the original Round 15 task page's HTTP 403 as a record gap. Its register places the R15-3 work at #189 and records the R12 consolidation location. [R16-1 reconciliation](https://github.com/eaglevisiondigital/revitalizedacademy/blob/d6726cd1c58657a2dbc6318a4c4560baccdd5432/docs/RVA_ROUND16_R16-1_RECONCILIATION.md)

GitHub returned `ecc63d9ec4167f0d39b918bbbb83a8e10471a6de` for the R14 referral branch and `b465de7140fadc0ccc7b35fe9b9b96c6d57b2c13` for the R15 referral branch. The R16 candidate starts at the R14 head. It carries the safe visitor navigation from #136, the server HTML and brand assets from #138, the overlay release method from #140, the crawler verifier from #143, the hardened routes and catalog from #165, the issuance compatibility from #176 and the Share Center overlay and item-specific crawler path from #183. [#136](https://github.com/eaglevisiondigital/revitalizedacademy/pull/136) · [#138](https://github.com/eaglevisiondigital/revitalizedacademy/pull/138) · [#140](https://github.com/eaglevisiondigital/revitalizedacademy/pull/140) · [#143](https://github.com/eaglevisiondigital/revitalizedacademy/pull/143) · [#165](https://github.com/eaglevisiondigital/revitalizedacademy/pull/165) · [#176](https://github.com/eaglevisiondigital/revitalizedacademy/pull/176) · [#183](https://github.com/eaglevisiondigital/revitalizedacademy/pull/183)

- **SUPERSEDES, tracking parser and related tests.** #189's two commits are absent from R16 ancestry. The candidate independently aligns the R14 parser's inert advertising keys with the recovered-source inventory documented in #163 and checks their behavior alongside legacy crawler routing. The browser RPC payload retains only `code`, `destination_key`, `next_hash` and `prior_hash`. [#163 recovered-source inventory](https://github.com/eaglevisiondigital/revitalizedacademy/blob/d4598c5e01c2bdf9abdbc5ae9ff50830ab98e557/docs/deployment-evidence/2026-11-30-office-recovery/referral-repair.md) · [#189](https://github.com/eaglevisiondigital/revitalizedacademy/pull/189)
- **INDEPENDENT, legacy crawler routing, share-page continuation and release evidence.** The candidate extends #183's explicit-item path to the three legacy destination links. It serves the corresponding server-rendered card without setting a touch cookie or calling the RPC. It keeps a visible continuation link in crawler HTML and keeps the existing automatic continuation for regular browsers. A crawler that renders scripts stays on the card. It carries the R14 overlay as draft source and inherits no R15 production result.
- **INDEPENDENT, database authority and recovered release.** The branch changes no SQL, privileges, membership, service-role binding, recovered release artifact or production configuration. #163's exact-source overlay is a distinct candidate that requires complete inventory comparison and hosted acceptance before the named production exception.

R15-3's draft records 67 Node passes for referral, social, Office, session, payments and overlay tests, 24 synthetic loopback visitor passes, and 102 crawler passes against local responses. Its PR says “Local verification passed 67 Node tests, 24 visitor cases and 102 crawler cases.” The protected issuance history carried via R12 continuation `20becbead150979984f9f57cba14a55106fb7edf` includes 55 historical redirects and 45 historical JSON 404s, 33 with social parameters on otherwise recognized links. #163 later recorded `people=9`, `chains=27`, `passed=27`, `all_final_documents_html=true`, `cookie_retained=27` and `first_touch_retained_on_subsequent_destinations=18` for its canonical signed-out checks. The receipt has no per-link match to a touch row. R15-3 reported zero new real-link requests and said “The referral production exception did not run.” [R15-3 evidence](https://github.com/eaglevisiondigital/revitalizedacademy/blob/b465de7140fadc0ccc7b35fe9b9b96c6d57b2c13/docs/RVA_ROUND15_R15-3_REFERRAL_LINKS.md) · [R12 continuation](https://github.com/eaglevisiondigital/revitalizedacademy/pull/166) · [#163 aggregate receipt](https://github.com/eaglevisiondigital/revitalizedacademy/blob/4abbd27/docs/deployment-evidence/2026-11-30-office-recovery/advocate-priority-continuation.json)

## 1. Visitor failures and authority

Required evidence surface is **HOSTED PREVIEW**. The Netlify aliases for #183 and #189, immutable deploys `6b0c1f0ebd18819b88c1e767` and `6b0d7f3eac2b1998e8274e29`, the recovery preview alias and preview Supabase REST origin returned the same result.

```text
curl --head --max-time 8 -sS -o /dev/null -w 'origin_http=%{http_code} connect_http=%{http_connect}\n' <preview-origin>/
curl: (56) CONNECT tunnel failed, response 403
origin_http=000 connect_http=403
```

**Diagnosed-and-owned.** The managed proxy denied connection establishment before origin HTTP. Managed Environment Engineering owns effective access to the pinned preview and its REST origin. Netlify Release owns a full preview build with the referral routes, public pages and preview-only bindings. Preview Policy owns an eligible disposable fixture and retirement following proof. Referral Engineering owns the hosted rejection and touch matrix on that build.

**HOSTED PREVIEW management, read-only.** The management SQL connector reached the preview database independently of the visitor origin. The privilege probe returned `[{"anon_can_execute":false,"authenticated_can_execute":false,"service_can_execute":true}]`. The membership join returned `[{"linked_profiles":9,"eligible_linked_memberships":0}]`. The aggregate used the existing authority predicate and called no touch RPC.

```sql
SELECT has_function_privilege('anon', 'public.affiliate_referral_touch(jsonb)', 'EXECUTE') AS anon_can_execute,
       has_function_privilege('authenticated', 'public.affiliate_referral_touch(jsonb)', 'EXECUTE') AS authenticated_can_execute,
       has_function_privilege('service_role', 'public.affiliate_referral_touch(jsonb)', 'EXECUTE') AS service_can_execute;

SELECT count(*) AS linked_profiles,
       count(*) FILTER (WHERE private.affiliate_referral_authority(m.user_id)) AS eligible_linked_memberships
FROM private.affiliate_memberships m
JOIN public.referral_profiles p ON p.user_id = m.user_id;
```

**Diagnosed-and-fixed locally.** The R14 legacy-link Twitterbot probe with a mocked RPC returned `status=303`, `setsCookie=true`, and `rpcCalls=3` over three destinations. The item-specific crawler branch only ran when an explicit `item` was present. The new path resolves the existing destination card in the absence of an item, and the local regression asserts zero RPC calls for both crawlers on GET and HEAD. Ordinary browser visits still use the service-only RPC.

```text
node --test tests/social-share.test.mjs tests/affiliate-friday-referral.test.mjs tests/affiliate-friday-office.test.mjs tests/staff-session-runtime.cjs tests/payments-v1.test.mjs tests/share-center-overlay.test.mjs
✔ serves destination cards without touches for legacy referral crawler requests
✔ recognized share decorations preserve continuation and crawler HTML stays on the card
ℹ pass 68
ℹ fail 0
ℹ skipped 0

npm run build:production-vitality
{"files":411,"environment":"production","projectRef":"voalfpxiyznnqfcqcymd","socialCards":14}

node scripts/verify-referral-visitor-local.mjs
{"passed":26,"failed":0,"skipped":0}
```

The build was local and emitted static files. Loopback visitor requests used mocked RPCs and an exact historical Health & Hope Live document. The clone initially lacked the referenced event object. `git fetch --no-tags origin 42bfbd0cbd95b28ea5d27c17b3aecaf9fa99c8f9` retrieved it, and `git cat-file -t 42bfbd0cbd95b28ea5d27c17b3aecaf9fa99c8f9:health-hope-live.html` returned `blob`. This fixed the local fixture gap. The current hosted event page still needs verification.

| Local request class | Landing after `303 → 200` | Redirect body and cookie | Server reason |
| --- | --- | --- | --- |
| Malformed, missing, extra path or invalid encoding | `/consult.html` or `/health-hope-live` | Empty, no cookie | `invalid_code_format` |
| Unknown or duplicated destination | `/` | Empty, no cookie | `unsupported_destination`, `ambiguous_referral_parameters` |
| Unknown or mismatched item | `/` | Empty, no cookie | `unsupported_share_item` |
| Browser-supplied hash or unknown key | `/consult.html` | Empty, no cookie | `unexpected_referral_hash`, `unsupported_referral_parameter` |
| Mock caller ACL denial | `/health-hope-live` | Empty, no cookie | `rpc_execute_permission_denied` |
| Mock hash and RPC payload denials | `/consult.html` | Empty, no cookie | `rpc_payload_rejected` |
| Mock revoked, suspended and pending profiles | `/consult.html`, `/health-hope-live`, `/` | Empty, no cookie | `rpc_role_or_authority_rejected` |
| Constructed bio equivalent | `/` | Empty, no cookie | `rpc_role_or_authority_rejected` |
| Mock accepted website, event and service touches | `/`, `/health-hope-live`, `/consult.html` | Empty, cookie set | None |
| Mock accepted browser link with all six recovered tracking keys | `/health-hope-live` | Empty, cookie set | None |
| Recognized tracking key with unknown extra key | `/health-hope-live` | Empty, no cookie | `unsupported_referral_parameter` |

Each final body was `text/html`. Previously covered cases were candidate regressions. The combined recovered tracking keys and unknown-extra-key cases extend the earlier visitor matrix. Hosted no-JSON verification and a successful hosted touch remain open.

## 2. Actual anonymous links

Required evidence surfaces are **HOSTED PREVIEW** for the candidate flow and **PRODUCTION** for the nine actual advocates' anonymous link and touch proof. The safe production homepage probe returned `curl: (56) CONNECT tunnel failed, response 403` with `http=000 connect=403`. Zero real links were requested in R16. Preview fixtures were unavailable. Historical canonical chains and production aggregate touch records carry forward as supporting context.

**Named record gap.** The protected current Share Center offer and issuance inventory is required for all nine eligible profiles and each offered website, Health & Hope Live and Vitality Roadmap destination. Share Center Engineering owns the inventory. Referral Engineering owns capturing the signed-out chain, final document and matching touch for every issued URL. Managed Environment Engineering owns access to the production and preview visitor surfaces.

**Named record gap.** The exact failing bio URL remains absent from the private incident record. The original is held by the reporting advocate and the established relay is David. Referral Engineering owns replaying the exact URL when available. The synthetic equivalent above carried a fake `fbclid` and `utm_source`.

## 3. Server-rendered share graphics

Required evidence surface is **HOSTED PREVIEW**. Local rendering used approved assets and both crawler user agents, `facebookexternalhit/1.1` and `Twitterbot/1.0`, via loopback. Both received server-rendered Open Graph title, description, canonical URL, image URL, dimensions and type, plus corresponding X title, description, image and `twitter:card=summary_large_image`. The image URL was the case's mapped origin plus `/assets/social-share/<filename>`. Every referenced image was measured as a distinct `1200 × 630` PNG. Legacy direct URLs for the three destinations added six cases. Their empty `303` responses reached `200 text/html` followed by `200 image/png`.

```text
node scripts/verify-social-share.mjs --local
{"passed":108,"failed":0}
```

| Local catalog | Card filenames |
| --- | --- |
| Website, event and assessment | `website.png`, `health-hope-live.png`, `vitality-roadmap.png` |
| Public pages | `founders.png`, `family-health.png`, `client-stories.png`, `free-help.png`, `programs.png`, `start-your-journey.png` |
| Feature | `longevity-matrix.png` |
| Product | `holistic-foundations.png` |
| Coaching services | `vitality-accelerator.png`, `total-wellness-6.png`, `total-wellness-12.png` |

For example, both crawler agents received `og:title=Free Vitality Roadmap | ReVitalized Academy`, `og:type=website`, `twitter:card=summary_large_image`, and `og:image` and `twitter:image` pointing to `/assets/social-share/vitality-roadmap.png` on the loopback case's mapped origin. The verifier emits the complete per-agent URL and metadata matrix.

| Hosted gap | Closing form |
| --- | --- |
| All 14 item classes and authenticated issuance | **Diagnosed-and-owned.** CONNECT 403 blocks visitor and crawler trace. Managed Environment Engineering owns access. Share Center Engineering and Netlify Release own checking issued links and both crawlers against the pinned preview. |
| Current Health & Hope Live | **Named record gap.** Netlify Release owns publishing and verifying the current event document, edge metadata binding and card on the pinned candidate. |
| Legacy website referrals with no explicit anchored item | **Diagnosed-and-owned.** Itemless URLs only identify the parent website. Share Center Engineering owns reconciling any older anchored item offers with explicit item URLs. |
| Holistic Clarity and any items absent from the registry | **Named record gap.** The public plans page describes Holistic Clarity as a bundled course. The standalone share offer, approved landing and artwork are absent from the registry. Product and Brand own establishing those inputs and Share Center Engineering owns catalog reconciliation. |

## 4. Production release

Required evidence surface is **PRODUCTION** after the three hosted steps pass. Netlify deploy metadata returned `{"id":"6b08f18e7db6bef5873e5d1e","state":"ready","context":"production","locked":true}`, with 15 functions and three schedules. Netlify reported recovery deploy `6b0d7f3eac2b1998e8274e29` as a ready deploy preview with one function and no commit reference. It supplies no evidence of a full referral candidate. [Locked production deploy](https://app.netlify.com/projects/revitalizedacademy/deploys/6b08f18e7db6bef5873e5d1e) · [Recovery preview](https://app.netlify.com/projects/revitalizedacademy/deploys/6b0d7f3eac2b1998e8274e29)

**Diagnosed-and-owned.** Exception 3b did not run. Netlify Release owns incorporating the authorized visitor repair into the complete source- and digest-verified release, comparing functions, schedules, routes, static content and share bindings to the current production inventory, and progressing only after steps 1–3 pass. Referral Engineering owns the subsequent denied and authorized anonymous chains and the production authority readback. This handoff made zero production releases, database writes or grant changes.
