# Round 15 R15-3 referral links

**Partial. Notification proof item 2 is NOT PROVEN.** The local candidate handles the tested referral failures with safe redirects or branded HTML and preserves item-specific share cards. The current hosted candidate and fresh per-link touch evidence remain open. The referral production exception did not run.

## Starting record and candidate

R15-1 reconciled the R12 continuation to #166 at `20becbead150979984f9f57cba14a55106fb7edf`. It records 11 privately receipted URLs across four of nine advocates, 55 historical redirects and 45 historical JSON 404s, including 33 with recognized codes and destinations accompanied by social query parameters. Five of the 11 links had a historical redirect and six had no matching traffic. These are prior production observations. [R15-1 establishment](https://github.com/eaglevisiondigital/revitalizedacademy/blob/b7e7fe1067ec576b40709f4e9b28c184e40687df/docs/RVA_ROUND15_R15-1_RECONCILIATION.md) · [#166 continuation](https://github.com/eaglevisiondigital/revitalizedacademy/pull/166)

`git ls-remote origin` returned #183 at `ecc63d9ec4167f0d39b918bbbb83a8e10471a6de` and #176 at `2b8cec1d69761d73e05efaf80a23f96ea7456d0c`. R15-3 stacks on #183. It carries #136's safe browser fallback and authority boundary, #138's branded item metadata, #140's overlay release comparison, #143's crawler verification, #165's route and catalog work, #176's issuance compatibility, and #183's item-specific direct crawler redirects and Share Center overlay. The #140 live head `ac9f17d` and the inherited counterpart `e1154cd` had identical `git patch-id --stable` output `5c7873428f3076d9906b9ce861e72fe72e8ce5a6`. [#136](https://github.com/eaglevisiondigital/revitalizedacademy/pull/136) · [#138](https://github.com/eaglevisiondigital/revitalizedacademy/pull/138) · [#140](https://github.com/eaglevisiondigital/revitalizedacademy/pull/140) · [#143](https://github.com/eaglevisiondigital/revitalizedacademy/pull/143) · [#165](https://github.com/eaglevisiondigital/revitalizedacademy/pull/165) · [#176](https://github.com/eaglevisiondigital/revitalizedacademy/pull/176) · [#183](https://github.com/eaglevisiondigital/revitalizedacademy/pull/183)

R14-3 recorded 65 Node passes for referral, Office, social metadata, staff-session and payment regressions. Its 24 loopback visitor cases covered malformed links, six rejection classes, decorated links and three synthetic success destinations. It also recorded 102 local crawler passes and one synthetic subject-bound Share Center issuance test. Hosted connections failed and 11 known links were unrun. [R14-3 evidence](RVA_ROUND14_R14-3_REFERRAL_LINKS.md) · [R14-6 consolidation](https://github.com/eaglevisiondigital/revitalizedacademy/pull/184)

The follow-up at #163 establishes a distinct post-R14 canonical baseline. Its public receipt quotes `people=9`, `chains=27`, `passed=27`, `expected_redirect_status=303`, `expected_final_status=200`, `all_final_documents_html=true`, `cookie_retained=27`, and `first_touch_retained_on_subsequent_destinations=18` for signed-out checks between 9:38:11 and 9:39:14 a.m. CST on November 30. The receipt does not carry individual touch-row matches or an origin-returned deploy ID. The same evidence reports `historical_http_404_count=20`, `source_parser_rejects_non_to_query_keys=true`, and `production_repair_deployed=false`. The record covers the three canonical destinations and leaves decorated failures, current item/link issuance and fresh touch matching open. [#163 recovered release receipt](https://github.com/eaglevisiondigital/revitalizedacademy/blob/4abbd27/docs/deployment-evidence/2026-11-30-office-recovery/advocate-priority-continuation.json)

**Diagnosed-and-fixed locally.** #183's recognized tracking list omitted six inert keys that #163's exact-source repair accepts. The old list returned `{"dclid":false,"gbraid":false,"wbraid":false,"twclid":false,"li_fat_id":false,"igshid":false}` when evaluated from the pinned base. Commit `89ca062650e828daa67d22f4b6dcddd87b1adac1` aligns the reconstructed visitor and share handlers with that compatibility set. The direct regression checks HTTP `303`, the unchanged `/consult.html` landing, an empty body and exactly `code`, `destination_key`, `next_hash`, and `prior_hash` in the RPC payload for each key. The canonical regression checks the undecorated `og:url`, expected image and one existing RPC invocation after the browser continues. The branch adds no SQL, privilege or deployment changes. [#163 exact-source repair notes](https://github.com/eaglevisiondigital/revitalizedacademy/blob/4abbd27/docs/deployment-evidence/2026-11-30-office-recovery/referral-repair.md)

`git ls-remote origin refs/pull/163/head` returned `d4598c5e01c2bdf9abdbc5ae9ff50830ab98e557`. In a detached worktree at that SHA, `git apply --check release-overlays/round14-share-center.patch` followed by `git apply` and `git diff --check` exited zero. The patch affected the three scoped Office files with 73 insertions and two deletions. The isolated test result below uses mocked server calls and the original source pin. Hosted bindings and authenticated issuance remain required. [Share Center overlay](../release-overlays/round14-share-center.patch)

```text
node --test tests/social-share.test.mjs tests/affiliate-friday-referral.test.mjs tests/affiliate-friday-office.test.mjs tests/staff-session-runtime.cjs tests/payments-v1.test.mjs tests/share-center-overlay.test.mjs
✔ preserves attribution for the tracking keys accepted by the recovered release repair
✔ issued canonical Share Center links render item cards and preserve the anonymous touch flow
{"offers":14,"legacyLinks":3,"destination":"/plans.html#holistic-foundations","shareRoute":"/share/holistic-foundations","card":"holistic-foundations.png","subjectBinding":"verified in synthetic response"}
ℹ pass 67
ℹ fail 0
ℹ skipped 0
```

## Visitor and authority evidence

The loopback HTTP run used the reconstructed handlers, mock RPC responses, and built HTML. The Health & Hope Live document is the historical `42bfbd0c:health-hope-live.html` fixture. `npm run build:production-vitality` in the local worktree emitted `{"files":411,"environment":"production","projectRef":"voalfpxiyznnqfcqcymd","socialCards":14}`. `node scripts/verify-referral-visitor-local.mjs` emitted `{"passed":24,"failed":0,"skipped":0}`. Every listed response was `303 → 200`, with body class `empty → text/html`. The `issued` cases used mocked RPC responses and cookies.

| Synthetic case from visitor output | Final path | Cookie | Server reason |
| --- | --- | --- | --- |
| `bad-code` | `/consult.html` | No | `invalid_code_format` |
| `unknown-destination` | `/` | No | `unsupported_destination` |
| `bad-browser-hash` | `/consult.html` | No | `unexpected_referral_hash` |
| `extra-browser-key` | `/consult.html` | No | `unsupported_referral_parameter` |
| `rpc-execute-denied` | `/health-hope-live` | No | `rpc_execute_permission_denied` |
| `rpc-hash-rejected`, `rpc-payload-rejected` | `/consult.html` | No | `rpc_payload_rejected` |
| `revoked-fixture`, `suspended-fixture`, `pending-fixture` | `/consult.html`, `/health-hope-live`, `/` | No | `rpc_role_or_authority_rejected` |
| Constructed `to=website&fbclid=synthetic&utm_source=social` bio equivalent | `/` | No | `rpc_role_or_authority_rejected` |
| `issued-website`, `issued-event`, `issued-service` | `/`, `/health-hope-live`, `/consult.html` | Yes | None |
| `issued-facebook-decoration`, `issued-facebook-and-utm-decoration` | `/consult.html` | Yes | None |

Read-only SQL on preview `ferlxtisjxdvkjkgkqiy` independently reproduced the service-only execute boundary and absence of an eligible profile. It did not run a touch RPC. The connector could reach the management query path while the direct browser origin probe failed.

```text
SELECT has_function_privilege('anon', 'public.affiliate_referral_touch(jsonb)', 'EXECUTE') AS anon_can_execute,
       has_function_privilege('authenticated', 'public.affiliate_referral_touch(jsonb)', 'EXECUTE') AS authenticated_can_execute,
       has_function_privilege('service_role', 'public.affiliate_referral_touch(jsonb)', 'EXECUTE') AS service_can_execute;
[{"anon_can_execute":false,"authenticated_can_execute":false,"service_can_execute":true}]

SELECT count(*) AS linked_profiles,
       count(*) FILTER (WHERE private.affiliate_referral_authority(m.user_id)) AS eligible_linked_memberships
FROM private.affiliate_memberships m JOIN public.referral_profiles p ON p.user_id=m.user_id;
[{"linked_profiles":9,"eligible_linked_memberships":0}]
```

## Hosted visitor and Share Center evidence

**Diagnosed-and-owned.** The allowlist gap prevented every tested hosted connection from reaching origin. The exact result below applied to the #183 and #176 preview aliases, `r12g2-recovery`, immutable deploys `6b0c1f0ebd18819b88c1e767` and `6b0d7f3eac2b1998e8274e29`, and the preview Supabase REST origin. Managed Environment Engineering owns effective access to the pinned preview and Supabase origin. Netlify Release owns a pinned candidate with current public destinations and preview-only links, functions and bindings. Preview Policy owns a disposable preview advocate whose eligibility passes and is retired after proof collection. Referral Engineering owns the hosted six-class denial and attributable-touch trace after those conditions are met.

```text
curl --head --max-time 10 --silent --show-error --output /dev/null --write-out 'origin_http=%{http_code} connect_http=%{http_connect}\n' <preview-target>
curl: (56) CONNECT tunnel failed, response 403
origin_http=000 connect_http=403
```

**Named record gap.** Zero new actual links were requested or matched to touch rows in R15-3. Share Center Engineering owns the protected issuance receipts and offer inventory. The aggregate #163 canonical baseline covers all nine advocates and all three named destinations. The protected per-link evidence needs to bind the offer and exact URL to the current anonymous redirect chain, final document, and touch readback. Referral Engineering owns that capture. The old R14 11 known URLs and 16 unreceipted combinations describe the earlier record and do not negate #163's later canonical baseline.

**Named record gap.** Justyn's verbatim failing bio URL is missing from the private incident record. Justyn holds it, David is the existing private relay, and Referral Engineering owns the exact check when received. The loopback bio-equivalent row is constructed from synthetic values.

## Share graphics

`node scripts/verify-social-share.mjs --local` returned `{"passed":102,"failed":0}` across `facebookexternalhit/1.1` and `Twitterbot/1.0`. Each crawler ran nine direct pages, 14 public share pages, 14 personal share pages and 14 direct item links. Direct item links returned `303 → 200`, other HTML returned `200 text/html`, and images returned `200 image/png`, `1200 × 630`. For example, both crawlers received `og:type=website`, `og:title=ReVitalized Academy`, `og:description=Get a clearer picture of your health with personalized longevity coaching, education, and practical support.`, `twitter:card=summary_large_image`, and a matching `og:image` and `twitter:image` URL ending in `/assets/social-share/website.png`. The verifier checks the same tags, canonical share URL, dimension tags and image bytes per surface. URLs in the loopback traces represent local responses under mapped origin names.

| Item class | Local card filenames |
| --- | --- |
| Website | `website.png` |
| Event | `health-hope-live.png` |
| Service | `vitality-roadmap.png`, `vitality-accelerator.png`, `total-wellness-6.png`, `total-wellness-12.png` |
| Page | `founders.png`, `family-health.png`, `client-stories.png`, `free-help.png`, `programs.png`, `start-your-journey.png` |
| Feature | `longevity-matrix.png` |
| Product | `holistic-foundations.png` |

| Hosted card scope | Closing form |
| --- | --- |
| All catalog entries and current Share Center issuance | **Diagnosed-and-owned.** CONNECT `403` blocks both crawlers and the authenticated issuer. Managed Environment Engineering owns reachability. Netlify Release and Share Center Engineering own validating issued item URLs and both crawler responses on the pinned build. |
| Active Health & Hope Live | **Named record gap.** The current hosted event document and edge metadata binding remain unverified. Netlify Release owns the current event HTML, edge binding and `health-hope-live.png` in the pinned build. |
| Legacy links with no explicit anchored item | **Diagnosed-and-owned.** An itemless URL gives the parent page's card. Share Center Engineering owns identifying old links needing replacement and verifying the exact canonical item URL. |
| Holistic Clarity and other items absent from the registry | **Named record gap.** Product and Brand own approved public landing and brand assets or a decision to keep an offer private. Share Center Engineering owns reconciling the published offer inventory with that record. |

## Production exception 3b

Netlify project readback returned `{"state":"current","currentDeploy":{"id":"6b08f18e7db6bef5873e5d1e","state":"ready"}}`. The deploy record returned `context=production`, `locked=true`, 15 functions and three schedules. The post-R14 #163 repair record explicitly says the exact recovered shared-source overlay has not deployed. That repair produces a generic HTML denial with a homepage link from the digest-bound recovered shared module. The #183 visitor and share behavior comes from the reconstructed branch and still needs to be integrated into the actual release package. A Git overlay application on three Office files cannot establish the recovered server or public deploy inventory. [Locked deploy](https://app.netlify.com/projects/revitalizedacademy/deploys/6b08f18e7db6bef5873e5d1e) · [Recovered release overlay](https://github.com/eaglevisiondigital/revitalizedacademy/blob/4abbd27/docs/deployment-evidence/2026-11-30-office-recovery/referral-repair.md)

**Diagnosed-and-owned.** Incomplete hosted visitor, touch and crawler evidence gates exception 3b. Netlify Release owns integrating the exact authorized visitor fix and validating the unpublished release against the complete locked function, schedule, route and static inventory before promotion. The acceptance record must then include the denied visitor landing, one attributable anonymous link per destination, and an authority readback. R15-3 conducted zero production releases, production HTTP clicks, database writes or grant changes.
