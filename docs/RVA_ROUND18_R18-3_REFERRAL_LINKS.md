# Round 18 referral links

**Proof set item 2 is NOT PROVEN.** The local referral draft now matches the recovered URL-parameter contract for legacy website links and tracking keys. The proxy blocked the hosted visitor and crawler surfaces, and preview management still returned zero eligible linked memberships. Exception 3b did not run.

## 1. Starting record and opening probes

R18-1 established the R15-3 draft as [#189](https://github.com/eaglevisiondigital/revitalizedacademy/pull/189) at `b465de7140fadc0ccc7b35fe9b9b96c6d57b2c13`, R16-3 as [#194](https://github.com/eaglevisiondigital/revitalizedacademy/pull/194) at `94e531ae4eeb610c3848c5748e0a10023eb6bb67`, and R17-3 as [#197](https://github.com/eaglevisiondigital/revitalizedacademy/pull/197) at `825af8ffc3d740286ecc5e6b11da929284033f5f`. The R17 report quotes the following opening command for `https://revitalizedacademy.com/`, the #194 preview, immutable Office recovery deploy `6b0d7f3eac2b1998e8274e29`, and the preview Supabase origin. Its recorded result was exit `56`, `curl: (56) CONNECT tunnel failed, response 403`, `CONNECT 403; origin 000` for each. [R18-1 establishment](https://github.com/eaglevisiondigital/revitalizedacademy/blob/codex/r18g-1-reconciliation/docs/operations/r18g-1-reconciliation-20261130.md) · [R17-3 opening probes](https://github.com/eaglevisiondigital/revitalizedacademy/blob/825af8ffc3d740286ecc5e6b11da929284033f5f/docs/RVA_ROUND17_R17-3_REFERRAL_LINKS.md#origin-reachability)

```sh
curl --head --silent --show-error --max-time 20 --output /dev/null --write-out 'CONNECT %{http_connect}; origin %{http_code}\n' "$url"
```

R18 required **PRODUCTION** for the referral origin and **HOSTED PREVIEW** for the candidate visitor and preview project routes. Before scoring visitor work, R18 used the following root-page probe once per origin. This is a reachability re-observation in the new task environment. No request reached the origin.

```sh
curl --head --silent --show-error --max-time 12 --output /dev/null --write-out 'connect=%{http_connect} status=%{http_code}\n' "$url"
```

| Surface | Origin | Result |
| --- | --- | --- |
| Production referral | `https://revitalizedacademy.com/` | Exit `56`, `connect=403 status=000` |
| Netlify primary site | `https://revitalizedacademy.netlify.app/` | Exit `56`, `connect=403 status=000` |
| Hosted preview, Office candidate #163 alias | `https://deploy-preview-163--revitalizedacademy.netlify.app/` | Exit `56`, `connect=403 status=000` |
| Hosted preview, prior candidate #194 alias | `https://deploy-preview-194--revitalizedacademy.netlify.app/` | Exit `56`, `connect=403 status=000` |
| Hosted preview, prior Office recovery immutable origin | `https://6b0d7f3eac2b1998e8274e29--revitalizedacademy.netlify.app/` | Exit `56`, `connect=403 status=000` |
| Hosted preview, R17 draft #197 alias | `https://deploy-preview-197--revitalizedacademy.netlify.app/` | Exit `56`, `connect=403 status=000` |
| Hosted preview, Supabase REST origin | `https://ferlxtisjxdvkjkgkqiy.supabase.co/` | Exit `56`, `connect=403 status=000` |

Each printed `curl: (56) CONNECT tunnel failed, response 403`. **Diagnosed-and-owned, the allowlist gap.** Managed Environment Engineering owns effective access. Netlify Release owns a pinned preview containing the deployed-referral candidate, card assets, routes and preview-only bindings. Reference deploy `6b0d7f3eac2b1998e8274e29` is an Office recovery preview. Netlify `get_deploy_for_site` returned `context=deploy-preview`, `state=ready`, `commit_ref=null`, and only `affiliate-friday-office` in `available_functions`. [Office preview deploy](https://app.netlify.com/projects/revitalizedacademy/deploys/6b0d7f3eac2b1998e8274e29)

R15-3 ran 67 Node tests locally for the referral, social, Office, session, payments and overlay surfaces. Its 24 visitor cases were synthetic loopback requests. Its 102 crawler checks used loopback responses for Facebook and X. The distinct protected #163 receipt summarized 27 canonical signed-out chains for nine Advocates, with `passed=27`, `expected_redirect_status=303`, `expected_final_status=200`, `all_final_documents_html=true`, `cookie_retained=27`, and `first_touch_retained_on_subsequent_destinations=18`. That historical receipt lacks per-link touch matches and the origin-returned deploy ID. R16-3 ran 68 Node, 26 synthetic visitor and 108 crawler checks locally. R17-3 ran 68 Node, 26 visitor and 162 crawler checks locally, adding Meta Facebot coverage. [R15-3](https://github.com/eaglevisiondigital/revitalizedacademy/pull/189) · [#163 aggregate receipt](https://github.com/eaglevisiondigital/revitalizedacademy/blob/d4598c5e01c2bdf9abdbc5ae9ff50830ab98e557/docs/deployment-evidence/2026-11-30-office-recovery/advocate-priority-continuation.json) · [R16-3](https://github.com/eaglevisiondigital/revitalizedacademy/pull/194) · [R17-3](https://github.com/eaglevisiondigital/revitalizedacademy/pull/197)

## 2. Visitor fallback and touch

Required **HOSTED PREVIEW** evidence is diagnosed-and-owned under the allowlist gap for the six rejection conditions (caller role, malformed code, unknown destination, malformed hash, extra key, membership authority) and for a successful touch. Referral Engineering owns the visitor status chains, HTML classification and a matching preview touch. Preview Policy owns an eligible fictional membership and its retirement. The preview project management SQL connector ran these read-only checks.

```sql
SELECT has_function_privilege('anon', 'public.affiliate_referral_touch(jsonb)', 'EXECUTE') AS anon_can_execute,
       has_function_privilege('authenticated', 'public.affiliate_referral_touch(jsonb)', 'EXECUTE') AS authenticated_can_execute,
       has_function_privilege('service_role', 'public.affiliate_referral_touch(jsonb)', 'EXECUTE') AS service_can_execute;
SELECT count(*) AS linked_profiles,
       count(*) FILTER (WHERE private.affiliate_referral_authority(m.user_id)) AS eligible_linked_memberships
FROM private.affiliate_memberships AS m JOIN public.referral_profiles AS p ON p.user_id = m.user_id;
```

```json
[{"anon_can_execute":false,"authenticated_can_execute":false,"service_can_execute":true}]
[{"linked_profiles":9,"eligible_linked_memberships":0}]
```

This re-observed the preview database management state. The queries invoked no touch RPC and created no records. The results establish the preview ACL and record availability at query time.

**Diagnosed-and-fixed on LOCAL.** The pinned #197 visitor parser rejected `to=` before authority, and the shared tracking check accepted an arbitrary `utm_*` key. The recovery parser in #163 defaults an omitted or empty `to` to `website` and recognizes a finite list of tracking parameters. `git show d4598c5:scripts/patch-recovered-referral.cjs` showed `destination=url.searchParams.get('to')||'website'` and the exact nine-name `utm_` list. The [R18 overlay](../release-overlays/round18-referral-parameters.patch) makes the reconstructed visitor and share handlers use that contract. Duplicate `to` parameters still reject. Authority for any eligible request still comes from the existing RPC with just the existing four payload fields. The preview-origin gate and all SQL are outside the overlay. [Recovery parser and source bounds](https://github.com/eaglevisiondigital/revitalizedacademy/blob/d4598c5e01c2bdf9abdbc5ae9ff50830ab98e557/docs/deployment-evidence/2026-11-30-office-recovery/referral-repair.md)

The before/after `node --input-type=module` probe directly called the pinned handlers with a synthetic preview context and a mocked retained-touch RPC. The paths were `/r/RVA-0000000000?to=`, `/r/RVA-0000000000?to=website&utm_custom=synthetic` and `/share/website?ref=RVA-0000000000&utm_custom=synthetic`. The matching regression inputs are included in the overlay.

```text
Before {"name":"empty-to","status":303,"location":"/","touches":0}
After  {"name":"empty-to","status":303,"location":"/","touches":1}
Before {"name":"unknown-utm","status":303,"location":"/","touches":1}
After  {"name":"unknown-utm","status":303,"location":"/","touches":0}
Before {"name":"unknown-utm-share","status":200,"contentType":"text/html; charset=utf-8","keepsReferral":true}
After  {"name":"unknown-utm-share","status":200,"contentType":"text/html; charset=utf-8","keepsReferral":false}
```

The after probe logged `unsupported_referral_parameter` on the direct request and `unsupported_share_parameter` on the share page. `touches` is the number of mocked calls. The new loopback cases tested the complete public response with an issued-touch fixture.

```text
node --test tests/social-share.test.mjs tests/affiliate-friday-referral.test.mjs tests/affiliate-friday-office.test.mjs tests/staff-session-runtime.cjs tests/payments-v1.test.mjs tests/share-center-overlay.test.mjs
✔ keeps a single empty legacy destination on the website authority path
✔ sends malformed attribution parameters and click POSTs to an empty 303 before contacting the RPC
✔ malformed share links fall back without leaking or attributing their inputs
ℹ tests 69
ℹ pass 69
ℹ fail 0
ℹ skipped 0

node scripts/verify-referral-visitor-local.mjs
{"name":"rejected-unknown-utm-key","method":"GET","request":"/r/RVA-0000000007?to=website&utm_custom=synthetic","status":[303,200],"final":"/","bodyClass":"empty -> text/html","bytes":0,"setCookie":false,"reason":"unsupported_referral_parameter"}
{"name":"issued-legacy-empty-destination","method":"GET","request":"/r/RVA-0000000007?to=","status":[303,200],"final":"/","bodyClass":"empty -> text/html","bytes":0,"setCookie":true,"reason":null}
{"passed":28,"failed":0,"skipped":0}
```

The other 26 cases are regressions on the inherited matrix. The Health & Hope Live loopback used `42bfbd0cbd95b28ea5d27c17b3aecaf9fa99c8f9:health-hope-live.html`. `git cat-file -t` returned `blob` for that historical fixture.

## 3. Real anonymous links

Required **HOSTED PREVIEW** for candidate acceptance and **PRODUCTION** for actual authorized link paths and production touch receipts. Managed Environment Engineering owns the proxy access gap. Share Center Engineering owns the protected current offer and issuance inventory in the private incident workflow. Referral Engineering owns binding each offered URL to an anonymous chain, final HTML and matching approved touch evidence. The pre-release probe stopped before the host, so each path is unverified in this round.

| Health Advocate | Website | Health & Hope Live | Vitality Roadmap |
| --- | --- | --- | --- |
| Justyn Oliver | Unverified | Unverified | Unverified |
| Michelle Kostidakis | Unverified | Unverified | Unverified |
| Brandy Dills | Unverified | Unverified | Unverified |
| Rene McLaren | Unverified | Unverified | Unverified |
| Eric Tang | Unverified | Unverified | Unverified |
| Vincent Heuvelmans | Unverified | Unverified | Unverified |
| Mark Dills | Unverified | Unverified | Unverified |
| Elle Oliver | Unverified | Unverified | Unverified |
| Drew Davies | Unverified | Unverified | Unverified |

**Named record gap.** The verbatim failing bio URL is absent from the accessible R17 record. Justyn holds it and David is the established relay. The protected incident record is the location for the exact original. Referral Engineering owns exact replay on the approved surface. The local visitor verifier's closest constructed equivalent returned:

```json
{"name":"constructed-bio-equivalent","method":"GET","request":"/r/RVA-0000000000?to=website&fbclid=synthetic&utm_source=social","status":[303,200],"final":"/","bodyClass":"empty -> text/html","bytes":0,"setCookie":false,"reason":"rpc_role_or_authority_rejected"}
```

R18-1 read the R12 continuity head `20becbead150979984f9f57cba14a55106fb7edf` from both `refs/pull/166/head` and `refs/heads/codex/r12g-6-consolidation`. The receipt supplies the historical aggregate cited by #189 and #197. [R12 continuation](https://github.com/eaglevisiondigital/revitalizedacademy/pull/166)

## 4. Share graphics

Required **HOSTED PREVIEW** for authenticated Share Center issuance and each Facebook and X crawler check. The observed work is **LOCAL**. The build used the inherited approved branded catalog. Link issuance selects the matching item card from that catalog. Hosted issuance, exact current event content and whether every current offer uses an item-specific card remain open.

```text
npm run build:production-vitality
{"files":411,"environment":"production","projectRef":"voalfpxiyznnqfcqcymd","socialCards":14}

node scripts/verify-social-share.mjs --local
{"passed":165,"failed":0}
```

The build command made local files. The verifier ran 55 cases each for `facebookexternalhit/1.1`, `Facebot` and `Twitterbot/1.0`, with zero skips. It checked the status, complete server-rendered meta, card content types and dimensions, and the absence of auto-continuation on crawler share pages. The three new cases covered the empty legacy destination. All three agents received `303` to `/share/website?ref=RVA-0000000000`, then `200 text/html`, with `og:title=ReVitalized Academy`, `og:type=website`, `og:site_name=ReVitalized Academy`, `twitter:card=summary_large_image`, and both image tags pointing to `https://6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app/assets/social-share/website.png`. The same records gave `image.status=200`, `image.type=image/png`, `width=1200`, `height=630`, and `errors=[]`. The origin names in this run were mapped for loopback requests.

The 14 image filenames were `website.png`, `health-hope-live.png`, `vitality-roadmap.png`, `founders.png`, `family-health.png`, `client-stories.png`, `free-help.png`, `programs.png`, `start-your-journey.png`, `longevity-matrix.png`, `holistic-foundations.png`, `vitality-accelerator.png`, `total-wellness-6.png` and `total-wellness-12.png`.

| Remaining item | Closing form |
| --- | --- |
| Hosted visitor and crawler checks for all catalog classes and live Share Center issue-time selection | **Diagnosed-and-owned.** Managed Environment Engineering owns the allowlist gap. Netlify Release and Share Center Engineering own a pinned preview, a preview-bound issuance transport and the complete hosted evidence run. |
| Active Health & Hope Live landing and card | **Named record gap.** Netlify Release owns the current event document, edge metadata binding and image in the pinned preview. The historical local fixture is identified above. |
| Older itemless referrals that may point to anchored programs | **Diagnosed-and-owned.** Those URLs carry only the parent destination. Share Center Engineering owns identifying affected offers and giving them item-specific issued URLs. |
| Holistic Clarity and current offers missing from the approved catalog | **Named record gap.** Product and Brand own public-offer classification, approved landing and approved brand artwork. Share Center Engineering owns recording those decisions in the offer and card catalog. |

## 5. Candidate scope and production exception

The handoff branch starts on GitHub main at `79debed92925b920f9052d9c522a796bbf929223`. The R17 draft contains unrelated source ancestry. The handoff branch carries the six-file referral-only overlay and this record. To verify the overlay locally against the intended source, the checkout was detached at `825af8ffc3d740286ecc5e6b11da929284033f5f` and used the following checks against the untouched index and the tested worktree respectively.

```text
git apply --check --cached /workspace/work/r18g-3/release-overlays/round18-referral-parameters.patch
git apply --check --reverse /workspace/work/r18g-3/release-overlays/round18-referral-parameters.patch
overlay applies to pinned index and reverses from checked worktree
```

The candidate uses #136 for visitor fallback, #138 for server HTML and approved art, #140 for release overlay comparison, #143 for the crawler verifier, #165 for preview-safe routes and the catalog, #176 for issuance compatibility, and #183 for the item-specific crawler and Share Center overlay. The new work inherits those components through the pinned source. [#136](https://github.com/eaglevisiondigital/revitalizedacademy/pull/136) · [#138](https://github.com/eaglevisiondigital/revitalizedacademy/pull/138) · [#140](https://github.com/eaglevisiondigital/revitalizedacademy/pull/140) · [#143](https://github.com/eaglevisiondigital/revitalizedacademy/pull/143) · [#165](https://github.com/eaglevisiondigital/revitalizedacademy/pull/165) · [#176](https://github.com/eaglevisiondigital/revitalizedacademy/pull/176) · [#183](https://github.com/eaglevisiondigital/revitalizedacademy/pull/183)

- **INDEPENDENT of unshipped R15-3 #189** for URL compatibility, visitor navigation and share verification. The overlay derives the tracking list and legacy destination from #163's recovered parser contract, and its pinned R16/R17 candidate lacks the #189 commits.
- **STACKS-UNVERIFIED on R16-3 #194 and R17-3 #197** for reconstructed visitor navigation, server-rendered share cards, and supporting verification. The risk is the difference between that reconstructed source and the digest-bound recovered handler, plus hosted routes and offer issuance still awaiting proof. The overlay requires isolated assembly and verification before any release.
- **INDEPENDENT of R15, R16 and R17** for production release, authority, grants, migrations, schedules and the Office recovery package. This handoff records the current infrastructure and remaining requirements on those surfaces.

Required **PRODUCTION** for exception 3b after the hosted visitor, real-link and referral share acceptance gates. The Netlify control-plane project check returned `currentDeploy.id=6b08f18e7db6bef5873e5d1e` with `state=ready`. `get_deploy_for_site` returned `context=production`, `locked=true`, 15 available functions and three schedules. This establishes the deploy pointer and inventory. [Locked production deploy](https://app.netlify.com/projects/revitalizedacademy/deploys/6b08f18e7db6bef5873e5d1e)

**Diagnosed-and-owned.** The required preview gates did not pass. Netlify Release owns integrating the authorized repair into the complete digest-verified package with the referral and share routes, matching unrelated function and schedule inventory, and promotion after acceptance. Referral Engineering owns the post-release anonymous fallback, one actual link per destination and production authority readback. R18-3 made zero production deployments, real referral clicks, test touches, test writes or grant changes.
