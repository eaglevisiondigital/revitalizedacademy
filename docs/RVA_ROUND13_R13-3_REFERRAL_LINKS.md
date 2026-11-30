# Round 13 R13-3 referral links

**Partial. Notification proof item 2 is NOT PROVEN.** The candidate passes local visitor, issuance and crawler checks. Hosted verification of real links, preview touch recording and production acceptance remain open.

## Candidate and provenance

The branch stacks on PR #165 at `c9634295b1a90ad2fe32ff6447bc9f3c4e66bd4c`. It carries #136's authority and touch behavior, #138's issuance and card metadata, #140's release comparison process, and #143's crawler and branded card coverage. R13-1 confirmed #165's current head and that the exact failing bio URL is still missing. The R12 turn-two relay at #165 and consolidation at #166 establish the historical findings used below. [#136](https://github.com/eaglevisiondigital/revitalizedacademy/pull/136) · [#138](https://github.com/eaglevisiondigital/revitalizedacademy/pull/138) · [#140](https://github.com/eaglevisiondigital/revitalizedacademy/pull/140) · [#143](https://github.com/eaglevisiondigital/revitalizedacademy/pull/143) · [#165](https://github.com/eaglevisiondigital/revitalizedacademy/pull/165) · [#166](https://github.com/eaglevisiondigital/revitalizedacademy/pull/166) · [R13-1 starting register](https://github.com/eaglevisiondigital/revitalizedacademy/blob/47488e3927b77c3d4c3a4c5624f749a2d4f111d3/docs/RVA_ROUND13_R13-1_RECONCILIATION.md)

**Diagnosed and fixed locally.** The existing recovered Office client checks `value.url !== expected.href`, where `expected` is the exact backend-issued `/r/` URL. The R12 API rewrite assigned `url: card.url` even to legacy callers. A destination-only request now returns the original direct `url` and QR along with the additive canonical `share_url` and `share_card`. Explicit `share_item` selection uses the canonical `url`. The regression follows returned canonical links for all 14 catalog items through the server HTML and anonymous continuation. The mocked touch RPC receives precisely one call per continued visit and only the original four validated attribution fields. [Recovered Office client](https://github.com/eaglevisiondigital/revitalizedacademy/blob/ae1da9798c26b0ba9af1c711eb638042ae881009/portal/affiliate-office/live-operations.mjs) · [Issuer](../netlify/functions/affiliate-friday-office.mjs) · [Regression](../tests/social-share.test.mjs)

**Diagnosed and fixed locally.** The share route previously matched one item path, and `searchParams.get("ref")` accepted the first of multiple referral parameters. The wider route now redirects missing, malformed, nested and unknown item paths to `/` with an empty HTTP `303`. A recognized item with invalid, duplicate or unsupported referral inputs renders a branded HTML continuation to the item without attribution. Rejections log fixed server-side reasons. Known social parameters remain inert across both link types. The continuation serves the approved logo, green, cream and gold, with the existing tagline and a link for browsers without script execution. The local build produced 411 files and 14 cards. [Share handler](../netlify/functions/social-share.mjs) · [Tracking parameter policy](../lib/social-share.mjs)

## Visitor and authority checks

The local HTTP probe used loopback, fixtures and mocked upstream outcomes. The preview SQL probes used `BEGIN READ ONLY`, a local caller role, a synthetic payload and `select public.affiliate_referral_touch(...)` on `ferlxtisjxdvkjkgkqiy`. The table quotes both results so the database outcome stays distinct from the locally rendered visitor response. [Visitor trace](round13-r13-3-local-visitor.jsonl)

| Rejection class | Preview SQL output | Local HTTP output |
| --- | --- | --- |
| Caller lacks execute privilege | `42501: permission denied for function affiliate_referral_touch` | `rpc-execute-denied`, `303 -> 200`, `/health-hope-live`, `empty -> text/html`, no cookie |
| Malformed code | `22023: referral_unavailable`, line 9 | `bad-code`, `303 -> 200`, `/consult.html`, `empty -> text/html`, no cookie |
| Unknown destination | `22023: referral_unavailable`, line 9 | `unknown-destination`, `303 -> 200`, `/`, `empty -> text/html`, no cookie |
| Invalid hash | `22023: referral_unavailable`, line 9 | `bad-browser-hash` and `rpc-hash-rejected`, `303 -> 200`, `/consult.html`, `empty -> text/html`, no cookie |
| Unexpected key | `22023: referral_unavailable`, line 9 | `extra-browser-key` and `rpc-payload-rejected`, `303 -> 200`, `/consult.html`, `empty -> text/html`, no cookie |
| Authority failure | `42501: referral_unavailable`, line 12, for an unmatched synthetic profile | `revoked-fixture`, `suspended-fixture`, and `pending-fixture`, each `303 -> 200` to its expected HTML page, no cookie |

The catalog query with `has_function_privilege` returned `{"anon_can_execute":false,"authenticated_can_execute":false,"service_role_can_execute":true}`. The read-only join of `private.affiliate_memberships` to `public.referral_profiles` returned `{"linked_profiles":9,"active_linked_memberships":4,"eligible_linked_memberships":0}` using `private.affiliate_referral_authority(m.user_id)`. Schema, grants and database write counts for this handoff are zero.

```text
node --test tests/social-share.test.mjs tests/affiliate-friday-referral.test.mjs tests/affiliate-friday-office.test.mjs tests/staff-session-runtime.cjs tests/payments-v1.test.mjs
ℹ pass 64
ℹ fail 0
ℹ skipped 0

npm run build:production-vitality
{"files":411,"environment":"production","projectRef":"voalfpxiyznnqfcqcymd","socialCards":14}

node scripts/verify-referral-visitor-local.mjs
{"passed":24,"failed":0,"skipped":0}
```

The loopback success cases for website, Health & Hope Live and Vitality Roadmap each returned `303 -> 200`, `empty -> text/html` and `setCookie=true`. The same result held for the two constructed historical decoration patterns on Vitality Roadmap. The constructed bio equivalent using a synthetic unmatched code and Facebook parameters returned `303 -> 200`, `final=/`, `empty -> text/html`, `setCookie=false`. The verbatim bio URL remains a named record gap in the private incident record. Justyn holds the link, David is the private relay, and Referral Engineering owns the verbatim check on receipt.

## Hosted referrals and share cards

R12's protected issuance records identified 11 distinct actual issued URLs across four of the nine authorized profiles, and 16 of 27 possible profile/destination combinations have no exact issuance receipt. Five of the 11 URLs had historical redirects and six had no matching traffic. R12 recorded 45 production JSON 404s, including 33 with recognized codes and destinations plus Facebook/UTM parameters. The historical aggregate has no fresh browser rendering, final URL or exact request-to-touch join. This round has 0 fresh actual-link verification passes, 0 fresh actual-link outcomes observed and 11 known URLs unrun. The Share Center owner owns the exact private offer and issuance inventory for all nine records. [R12 issue and traffic evidence](round12-g12-4-referral-relay.md)

```text
curl -sS -I --max-time 12 -o /dev/null -w 'origin_http=%{http_code} connect_http=%{http_connect}\n' https://6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app/
curl: (56) CONNECT tunnel failed, response 403
origin_http=000 connect_http=403

curl probes to deploy-preview-165--revitalizedacademy.netlify.app, r12g2-recovery--revitalizedacademy.netlify.app, 6b0d7f3eac2b1998e8274e29--revitalizedacademy.netlify.app and ferlxtisjxdvkjkgkqiy.supabase.co
curl: (56) CONNECT tunnel failed, response 403
origin_http=000 connect_http=403
```

**Diagnosed and owned.** The allowlist gap prevents hosted requests from reaching origin. Managed environment engineering owns effective enforcement for the immutable preview and its Supabase origin. Netlify metadata identifies the accessible older deploy record as `state=ready`, `review_id=92`, `context=deploy-preview`, `commit_ref=af1070f8b969960141b0183fce98e1b403f8b9b2`. Netlify Release owns a new isolated immutable candidate with the referral functions, full public pages and preview-only bindings. Preview Policy owns an approved disposable advocate with current policy and authority, followed by an anonymous request, touch readback, and fixture cleanup. Hosted visitor denial and success cases are unrun. [Earlier deploy record](https://app.netlify.com/projects/revitalizedacademy/deploys/6b0c1f0ebd18819b88c1e767)

```text
node scripts/verify-social-share.mjs --local
{"passed":74,"failed":0}
```

The successful crawler run covers 9 direct pages, 14 public share pages and 14 synthetic personal share pages with `facebookexternalhit/1.1` and `Twitterbot/1.0`. All 74 pages returned HTTP `200` HTML with the expected Open Graph and X tags. Each image returned HTTP `200` PNG at `1200 × 630`. The trace records every observed tag, render origin and image filename. The local Health & Hope page came from Git object `42bfbd0cbd95b28ea5d27c17b3aecaf9fa99c8f9`. Hosted crawls have 0 passes, 0 origin results and 74 unrun cases. The recovered Office picker presently offers only the three destination links and its isolated preview disables link issuance. The Share Center owner owns integration of the canonical item selector with the authenticated Office response contract and proof that the published picker returns the served canonical URL and card for each offer. [Crawler trace](round13-r13-3-local-crawler.jsonl) · [Recovered Office preview record](https://github.com/eaglevisiondigital/revitalizedacademy/blob/ae1da9798c26b0ba9af1c711eb638042ae881009/docs/RVA_ROUND12_G12-2_ADVOCATE_OFFICE.md)

| Remaining card surface | Closure |
| --- | --- |
| Legacy direct links to anchored items | Diagnosed and owned by Share Center Engineering. The parent page supplies its own card. Confirm which legacy links require canonical card URLs and validate the exact issued URL and X/Facebook render for each replacement. |
| Active Health & Hope Live | Named record gap owned by Netlify Release. The immutable candidate needs the current event HTML, edge metadata binding and deployed `health-hope-live.png`. The prior page is established only as a local historical fixture. |
| Holistic Clarity | Named record gap owned by Product and Brand. Supply the approved public landing URL and artwork or establish that it is private in the Share Center registry. |
| Other unlisted/gated item types | Named record gap owned by Share Center and Product. Enumerate actual publishable offers and attach an approved path and brand input for each public item in the registry. |

## Release gate

Production publication and smoke-test runs are gated on hosted denials, fresh real-link proof and hosted card proof. The reported locked deploy is `6b08f18e7db6bef5873e5d1e`. Netlify Release owns a pinned unpublished overlay comparison against its complete 15-function and 3-schedule inventory. The comparison needs the changed referral and share route manifest, static CSS, cards and metadata, the event edge binding, and a live-contract-compatible Office issuance integration. The #140 digest-only comparator does not cover this expanded footprint. After gates pass and exception 3b is applied, the release evidence should record before/after deploy identities, the visitor response for a denied link, one authorized link per destination, and the authority readback. Production publication count and production HTTP click-probe count for this handoff are both zero. [Locked deploy](https://app.netlify.com/projects/revitalizedacademy/deploys/6b08f18e7db6bef5873e5d1e)
