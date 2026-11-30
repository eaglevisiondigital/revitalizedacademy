# Round 12 G12-4 referral visitor and share cards

**Partial.** The candidate passes the local handler and crawler suites. Hosted acceptance, generated links, and production smoke checks remain open. Notification checklist item 2 is **NOT PROVEN**.

## Candidate and provenance

The draft stacks on #143 at `a2e282e0df181e9f207d69049810eced88c2c7c3`, inheriting and preserving #136's valid and rejected touch modes and #138's item-specific card template and issuance endpoint. #140's release procedure and comparison tool are carried forward. #147 added R11 referral evidence at `89e2ebdd7402132b6b62faf84f950f391e7a1eec` without changing the referral handler. G12-1 established the same head, the post-save CONNECT 403 result, and the missing verbatim reported bio URL. [#136](https://github.com/eaglevisiondigital/revitalizedacademy/pull/136) · [#138](https://github.com/eaglevisiondigital/revitalizedacademy/pull/138) · [#140](https://github.com/eaglevisiondigital/revitalizedacademy/pull/140) · [#143](https://github.com/eaglevisiondigital/revitalizedacademy/pull/143) · [#147](https://github.com/eaglevisiondigital/revitalizedacademy/pull/147) · [G12-1 establishment](https://github.com/eaglevisiondigital/revitalizedacademy/blob/7dafd5a46e47e09e55fc78c43ec97b8d6cad7636/docs/RVA_ROUND12_G12-1_ESTABLISHMENT.md)

The candidate moves browser handling ahead of the attribution gate. The browser receives an empty `303` to its approved local destination when attribution is unavailable. Missing or malformed paths, unknown destinations or items, unwanted attribution parameters, ambiguous destinations, and non-GET requests all fall back without an attribution cookie. The browser handler retains common social tracking parameters as inert decorations and excludes them from the RPC payload. Unknown share pages redirect to the site home. The existing JSON contract remains available to the separate signed Vitality API. The service role, database predicate, first-touch retention, hash generation, and production site and origin guards remain in place. A deploy preview requires its own exact eligible origin and separate server-only credential, and calls the fixed preview project. The production credential is never used by the preview handler. [Candidate handler](../netlify/functions/affiliate-friday-referral.mjs)

## Visitor and authority checks

```text
node --test tests/affiliate-friday-referral.test.mjs
ℹ tests 27
ℹ pass 27
ℹ fail 0
ℹ skipped 0

node --test tests/social-share.test.mjs tests/affiliate-friday-referral.test.mjs tests/affiliate-friday-office.test.mjs tests/staff-session-runtime.cjs tests/payments-v1.test.mjs
ℹ tests 63
ℹ pass 63
ℹ fail 0
ℹ skipped 0

npm run build:production-vitality
{"files":410,"environment":"production","projectRef":"voalfpxiyznnqfcqcymd","socialCards":14}

node scripts/verify-referral-visitor-local.mjs
{"passed":19,"failed":0,"skipped":0}
```

The build ran locally. The HTTP verifier uses loopback, the local build's website and Vitality pages, the tracked historical Health & Hope page, and mocked upstream responses. It captures the request, HTTP status chain, approved final path, body class, fixed server rejection reason, and whether a cookie was issued. Representative output is below. The full file includes missing code, empty code, multiple path segments, bad path encoding, HEAD and all three successful destination cases. [Visitor output](round12-g12-4-local-referral.jsonl)

```jsonl
{"name":"bad-code","method":"GET","request":"/r/malformed?to=vitality-roadmap","status":[303,200],"final":"/consult.html","bodyClass":"empty -> text/html","bytes":0,"setCookie":false,"reason":"invalid_code_format"}
{"name":"unknown-destination","method":"GET","request":"/r/RVA-0000000000?to=unsupported","status":[303,200],"final":"/","bodyClass":"empty -> text/html","bytes":0,"setCookie":false,"reason":"unsupported_destination"}
{"name":"bad-browser-hash","method":"GET","request":"/r/RVA-0000000000?to=vitality-roadmap&next_hash=bad","status":[303,200],"final":"/consult.html","bodyClass":"empty -> text/html","bytes":0,"setCookie":false,"reason":"unexpected_referral_hash"}
{"name":"extra-browser-key","method":"GET","request":"/r/RVA-0000000000?to=vitality-roadmap&extra=ignored","status":[303,200],"final":"/consult.html","bodyClass":"empty -> text/html","bytes":0,"setCookie":false,"reason":"unsupported_referral_parameter"}
{"name":"head-crawler","method":"HEAD","request":"/r/RVA-0000000000?to=vitality-roadmap","status":[303,200],"final":"/consult.html","bodyClass":"empty -> text/html","bytes":0,"setCookie":false,"reason":"unsupported_referral_method"}
{"name":"revoked-fixture","method":"GET","request":"/r/RVA-0000000001?to=vitality-roadmap","status":[303,200],"final":"/consult.html","bodyClass":"empty -> text/html","bytes":0,"setCookie":false,"reason":"rpc_role_or_authority_rejected"}
{"name":"suspended-fixture","method":"GET","request":"/r/RVA-0000000002?to=health-hope-live","status":[303,200],"final":"/health-hope-live","bodyClass":"empty -> text/html","bytes":0,"setCookie":false,"reason":"rpc_role_or_authority_rejected"}
{"name":"pending-fixture","method":"GET","request":"/r/RVA-0000000003?to=website","status":[303,200],"final":"/","bodyClass":"empty -> text/html","bytes":0,"setCookie":false,"reason":"rpc_role_or_authority_rejected"}
{"name":"rpc-hash-rejected","method":"GET","request":"/r/RVA-0000000004?to=vitality-roadmap","status":[303,200],"final":"/consult.html","bodyClass":"empty -> text/html","bytes":0,"setCookie":false,"reason":"rpc_payload_rejected"}
{"name":"rpc-execute-denied","method":"GET","request":"/r/RVA-0000000005?to=health-hope-live","status":[303,200],"final":"/health-hope-live","bodyClass":"empty -> text/html","bytes":0,"setCookie":false,"reason":"rpc_execute_permission_denied"}
{"name":"rpc-payload-rejected","method":"GET","request":"/r/RVA-0000000006?to=vitality-roadmap","status":[303,200],"final":"/consult.html","bodyClass":"empty -> text/html","bytes":0,"setCookie":false,"reason":"rpc_payload_rejected"}
{"name":"constructed-bio-equivalent","method":"GET","request":"/r/RVA-0000000000?to=website","status":[303,200],"final":"/","bodyClass":"empty -> text/html","bytes":0,"setCookie":false,"reason":"rpc_role_or_authority_rejected"}
{"name":"issued-service","method":"GET","request":"/r/RVA-0000000007?to=vitality-roadmap","status":[303,200],"final":"/consult.html","bodyClass":"empty -> text/html","bytes":0,"setCookie":true,"reason":null}
```

The Supabase connector ran the six rejection cases in read-only transactions on preview project `ferlxtisjxdvkjkgkqiy`. The three inactive synthetic fixtures were separate authority cases. The following are the returned diagnostics, with all fixture data retained inside query execution.

| Test through `select public.affiliate_referral_touch(<p_data>)` | Returned result |
| --- | --- |
| Role `anon`, valid-format synthetic payload | `42501: permission denied for function affiliate_referral_touch` |
| Role `service_role`, malformed code | `22023: referral_unavailable`, routine line 9 |
| Role `service_role`, unknown destination | `22023: referral_unavailable`, routine line 9 |
| Role `service_role`, malformed next hash | `22023: referral_unavailable`, routine line 9 |
| Role `service_role`, additional RPC key | `22023: referral_unavailable`, routine line 9 |
| Role `service_role`, unmatched synthetic code | `42501: referral_unavailable`, routine line 12 |
| Role `service_role`, pending, revoked, and suspended synthetic fixtures | Each `42501: referral_unavailable`, routine line 12 |

The routine catalog check returned `uses_authority_predicate=true`, `uses_generic_rejection=true`. The execute-privilege query returned `{"anon_can_execute":false,"authenticated_can_execute":false,"service_role_can_execute":true}`. For an issued touch, the local suite confirms a server-produced hash and the appropriate browser cookie. An issuance attempt using a linked synthetic active record in a rolled-back preview transaction returned `42501: referral_unavailable` and a separate marker readback returned `remaining_after_rollback=0`. The aggregate follow-up establishes why. All four linked policies are expired, so the current-authority gate fails despite active membership. The three inactive states use the same private database result, so the browser handler emits a common scrubbed server reason for that response.

```json
{"active_linked_fixtures":4,"current_authority":0,"policy_template":4,"auth_gate":4,"full_authority":0}
{"fixtures":4,"linked_policy":4,"approved_started_policy":3,"expired_policy":4,"linked_nda":4,"revoked_at_present":0}
```

## Hosted and generated link checks

```text
curl -sS -I --max-time 12 -o /dev/null -w 'origin_http=%{http_code} connect_http=%{http_connect}\n' https://6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app/
curl: (56) CONNECT tunnel failed, response 403
origin_http=000 connect_http=403
```

The environment status reported an empty custom allowlist. Netlify's official deployment readback returned `state=ready`, `review_id=92`, `context=deploy-preview` and `commit_ref=af1070f8b969960141b0183fce98e1b403f8b9b2` for that URL. The allowlist gap blocks hosted checks before origin, and that deployment predates the candidate. The ordinary frontend build also uses the production Supabase project. A separately bound preview artifact is required before invoking the candidate there.

Hosted visitor denials were **0 run, 9 skipped** across the six SQL classes with all three inactive fixture states expanded. Hosted successful click recording was **0 run**. The three supported destinations map to 27 possible checks for the nine in-scope accounts. **0 verified, 0 reproduced failures, 27 unrun**. Completing them requires access to the private Share Center generated link evidence and account-mapped preview fixtures. The constructed bio equivalent used a synthetic website code in the HTTP verifier and returned `303 -> 200`, `final=/`, `empty -> text/html`. The exact reported bio link remains a record gap held by Justyn through David.

## Share cards

All 14 current catalog items have distinct 1200 × 630 PNGs with the approved assets and the existing green, cream, and gold template. The three public program anchors added in this candidate have the files `vitality-accelerator.png`, `total-wellness-6.png`, and `total-wellness-12.png`. The existing issuance endpoint resolves the selected item and its server-rendered metadata at link creation and points to the item-specific PNG generated by the build. An authenticated selector for the deployed Share Center and live proof of item issuance remain open. [Catalog](../config/social-share.json)

```text
git fetch --no-tags origin 42bfbd0cbd95b28ea5d27c17b3aecaf9fa99c8f9
node scripts/verify-social-share.mjs --local
{"passed":74,"failed":0}
```

The crawler verifier fetched nine direct pages, 14 anonymous share pages, and 14 synthetic personal share pages for both `facebookexternalhit/1.1` and `Twitterbot/1.0`. All 74 HTML GETs returned HTTP 200 `text/html` and all 74 corresponding PNG GETs returned HTTP 200 `image/png`, decoded at 1200 × 630. The committed JSON Lines contains each exact crawler request, observed Open Graph and X tags, image URL, and decoded size. The Health & Hope direct page uses a hash-pinned historical fixture in this check. Its current deployed layout and offer remain unverified. The actual hosted crawler matrix has **0 run, 74 skipped**. [Crawler output](round12-g12-4-local-crawler.jsonl)

Dedicated canonical links cover the 14 catalog items. Legacy direct referral URLs into an anchored item still land on the parent page whose direct crawler tags describe that page. The dedicated issued share URL serves the selected item's card. Holistic Clarity needs approved public artwork and a public landing URL. Other gated products and unlisted items need the deployed Share Center inventory, its public eligibility decisions, and approved artwork and destinations before their card behavior can be established. See the action owners below.

## Release gate and owned remainder

Netlify's production record returned `id=6b08f18e7db6bef5873e5d1e`, `state=ready`, `context=production`, `locked=true`, `commit_ref=null`, `has_source_zip=false`. Production release and smoke tests were gated, and no production writes ran. The retained rollback reference is that same deploy ID. The existing #140 comparator covers a digest-only overlay with unchanged routes and static bytes. This candidate also changes the click routes to cover missing and multi-segment codes and HEAD, and the complete social variant changes static assets and adds a share function and event edge binding. Do not use the digest-only comparison to approve that footprint. The release engineer must compare the exact locked archive to an immutable, unpublished candidate and verify only the accepted function, scoped routes, metadata, and PNG changes. Preserve the complete live function set and require the hosted denial, generated-link, and crawler matrices to pass on the candidate first. If publication proceeds after those gates, verify the production pointer, ordinary anonymous traffic including one existing tracked click per destination, and the actual authority routine and grants with read-only evidence. [Predecessor release record](round10-r10-3-referral-release.md)

| Open item | Closing form | Owner and action |
| --- | --- | --- |
| Preview access | Diagnosed and owned | Environment engineer applies and verifies the exact candidate hostname in the enforced allowlist and repeats the anonymous preflight. |
| Isolated candidate and live event page | Named record gap | Netlify release engineer records immutable deploy ID, candidate head, isolated frontend and function bindings, and the active Health & Hope page plus edge binding. |
| Successful preview authority | Diagnosed and owned | Preview policy owner supplies a synthetic account with a current approved policy and confirms the full predicate before repeating the touch check. |
| State-specific diagnosis | Named record gap | Preview database owner supplies protected server diagnostic or controlled fixture evidence for each denial. The existing RPC intentionally uses the same result for these states. |
| Private Share Center link and offer mapping | Named record gap | Share Center owner supplies generated-link evidence for the nine accounts, all offered destinations, and mapped authorized preview equivalents through a restricted test record. |
| Verbatim reported bio URL | Named record gap | Justyn holds the URL. David can relay it privately into the incident record for exact reproduction. |
| Legacy direct anchors, live picker and additional inventory | Diagnosed and owned | Share Center owner verifies the deployed picker uses canonical item URLs for public shares, inventories its complete offer set and decides whether legacy continuation URLs need their own card behavior. |
| Holistic Clarity | Named record gap | Brand/product owner provides the approved public course URL and card artwork, or confirms this offer stays private. |
| Locked production artifact comparison | Named record gap | Netlify release engineer locates the exact production archive or canonical inventory and bytes, then compares the candidate footprint and records the before/after release pointer, scoped verification, and rollback. |
