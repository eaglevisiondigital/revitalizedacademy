# Round 14 R14-3 referral links

**Partial. Notification proof item 2 is NOT PROVEN.** The visitor and share candidates were verified locally. Hosted browser, touch, Share Center, and crawler acceptance remain open.

## Starting state and changes

R14-1 established the recorded R13-3 closure and located the Round 12 continuation at `20becbead150979984f9f57cba14a55106fb7edf` on #166. R13-3 recorded zero fresh real-link passes and zero production publication. Its local runs recorded 64 Node passes, 24 visitor passes, and 74 crawler passes. R14-3 starts on #176 at `2b8cec1d69761d73e05efaf80a23f96ea7456d0c` and carries #136's safe browser fallback and authority boundary, #138's branded item metadata, #140's overlay release method, #143's crawler checks, and #165's hardened route and catalog. The R12 continuation's 45 historical JSON 404 responses and protected issuance receipts are historical evidence. [R14-1 starting register](https://github.com/eaglevisiondigital/revitalizedacademy/blob/2d7974f3eb0f91f1a3da9401fb447901a3afbaaa/docs/RVA_ROUND14_R14-1_RECONCILIATION.md) · [#176](https://github.com/eaglevisiondigital/revitalizedacademy/pull/176) · [#165](https://github.com/eaglevisiondigital/revitalizedacademy/pull/165) · [#166](https://github.com/eaglevisiondigital/revitalizedacademy/pull/166)

- **Diagnosed and fixed locally.** #176 sent crawlers following an item-specific direct referral to the item's parent page, so an anchored item inherited the parent card. Valid direct item links now return an empty same-origin `303` to their server-rendered personal share page for Facebook and X card requests. A regular browser visit calls the existing authority RPC and continues to the exact landing and anchor. The regression checks empty redirect bodies, malformed and duplicate parameters, zero crawler touches and the browser's issued cookie. [Referral handler](../netlify/functions/affiliate-friday-referral.mjs) · [Tests](../tests/affiliate-friday-referral.test.mjs)
- **Diagnosed and fixed locally.** #176 formatted flat RPC issuance responses. The recovered Office transport in #163 reads a subject-bound `schema_version: 1` envelope. The handler now formats the inner issuance data while preserving the envelope and the legacy direct URL and QR. The authorized referral-profile response provides the public catalog from the same registry used for the server-rendered cards. The scoped overlay adds an item picker, canonical link, copy action and preview card to the recovered Share Center. The current session and registered referrals govern profile access and issuance. [Issuer](../netlify/functions/affiliate-friday-office.mjs) · [Scoped overlay](../release-overlays/round14-share-center.patch) · [Overlay test](../tests/share-center-overlay.test.mjs) · [#163](https://github.com/eaglevisiondigital/revitalizedacademy/pull/163)

The overlay targets only `portal/affiliate-office/affiliate-api-transport.mjs`, `live-operations.mjs` and `live-office.mjs` from #163 head `ae1da9798c26b0ba9af1c711eb638042ae881009`. Release Engineering owns applying it to the recovered Office package using `git apply --check` before `git apply`, then verifying the pinned isolated build with preview-only issuance bindings. The existing recovered transport pins production and rejects a mismatched browser origin. The isolated preview therefore needs a separately pinned preview client and API configuration. The overlay tests mocked all server calls.

```text
node --test tests/share-center-overlay.test.mjs
{"offers":14,"legacyLinks":3,"destination":"/plans.html#holistic-foundations","shareRoute":"/share/holistic-foundations","card":"holistic-foundations.png","subjectBinding":"verified in synthetic response"}
ℹ pass 1
ℹ fail 0
ℹ skipped 0

node --test tests/social-share.test.mjs tests/affiliate-friday-referral.test.mjs tests/affiliate-friday-office.test.mjs tests/staff-session-runtime.cjs tests/payments-v1.test.mjs
ℹ pass 65
ℹ fail 0
ℹ skipped 0
```

## Visitor and authority checks

The loopback visitor run used synthetic links and mocked upstream responses. The Health & Hope Live HTML was the historical Git fixture `42bfbd0cbd95b28ea5d27c17b3aecaf9fa99c8f9`. Every row shown returned an empty 303, then HTTP 200 HTML. The suite also covered missing codes, malformed encoding, nested paths, repeated destinations, mismatched items and decorated Facebook links.

| Synthetic request class | Final path | Cookie | Logged reason |
| --- | --- | --- | --- |
| `/r/malformed?to=vitality-roadmap` | `/consult.html` | absent | `invalid_code_format` |
| `to=unsupported` | `/` | absent | `unsupported_destination` |
| `next_hash=bad` | `/consult.html` | absent | `unexpected_referral_hash` |
| `extra=ignored` | `/consult.html` | absent | `unsupported_referral_parameter` |
| Mocked RPC rejects caller | `/health-hope-live` | absent | `rpc_execute_permission_denied` |
| Mocked RPC rejects hash or payload | `/consult.html` | absent | `rpc_payload_rejected` |
| Revoked, suspended and pending fixtures | `/consult.html`, `/health-hope-live`, `/` | absent | `rpc_role_or_authority_rejected` |
| Constructed bio equivalent with `fbclid=synthetic&utm_source=social` | `/` | absent | `rpc_role_or_authority_rejected` |
| Mocked successful website, event and service touches | `/`, `/health-hope-live`, `/consult.html` | present | none |

```text
npm run build:production-vitality
{"files":411,"environment":"production","projectRef":"voalfpxiyznnqfcqcymd","socialCards":14}

node scripts/verify-referral-visitor-local.mjs
{"passed":24,"failed":0,"skipped":0}
```

The build above ran locally. Fresh read-only SQL on preview project `ferlxtisjxdvkjkgkqiy` returned two aggregate rows. `has_function_privilege(role, 'public.affiliate_referral_touch(jsonb)', 'EXECUTE')` returned `{"anon_can_execute":false,"authenticated_can_execute":false,"service_can_execute":true}`. The membership/profile join counted rows for which `private.affiliate_referral_authority(m.user_id)` is true and returned `{"linked_profiles":9,"active_linked_memberships":4,"eligible_linked_memberships":0}`. The R13 preview SQL denial outcomes are carried from the prior evidence. This round's SQL only read catalog and membership aggregates. Database writes and grant changes were zero. [R13 visitor and SQL evidence](RVA_ROUND13_R13-3_REFERRAL_LINKS.md)

## Actual links and hosted acceptance

**Diagnosed and owned.** The managed proxy blocked connection establishment before a request reached the Netlify or Supabase origin. Managed Environment Engineering owns effective host enforcement for the immutable preview and its preview Supabase origin. Netlify Release owns a candidate with the complete referral routes, public pages and preview-only bindings. Preview Policy owns a disposable eligible profile and the hosted touch and cleanup evidence. The nine real advocate records are a separate production set.

```text
curl --max-time 10 --silent --show-error --output /dev/null --write-out 'HTTP %{http_code}, CONNECT %{http_connect}\n' --head <preview-target>
curl: (56) CONNECT tunnel failed, response 403
HTTP 000, CONNECT 403
```

Targets were the historical immutable deploy, the later observed immutable preview, the #176 preview alias, the isolated Office recovery preview, and the preview Supabase REST origin. Netlify metadata read back the historical immutable deploy as `ready`, `context=deploy-preview`, `review_id=92`, `commit_ref=af1070f8b969960141b0183fce98e1b403f8b9b2`. It identifies an older candidate. [Historical immutable deploy](https://app.netlify.com/projects/revitalizedacademy/deploys/6b0c1f0ebd18819b88c1e767)

**Named record gap.** Fresh actual anonymous outcomes were 0 passed, 0 observed and 11 previously known URLs unrun across nine profiles. Prior issuance evidence covers four profiles and leaves 16 of 27 possible profile/destination combinations without an exact issuance receipt. All nine records' website, Health & Hope Live and Vitality Roadmap offer coverage remains open where offered. The Share Center owner holds the protected offer/issuance inventory. Referral Engineering owns capturing the anonymous status chain, final landing and matching touch for each verified offer in the permitted environment. [R12 protected aggregate relay](round12-g12-4-referral-relay.md)

**Named record gap.** Justyn's exact reported bio link is outstanding in the private incident record. Justyn holds the original and David is the existing private relay. Referral Engineering owns replaying the verbatim link when it arrives. The constructed equivalent above only establishes the candidate's response to that synthetic request. [R14-1 starting register](https://github.com/eaglevisiondigital/revitalizedacademy/blob/2d7974f3eb0f91f1a3da9401fb447901a3afbaaa/docs/RVA_ROUND14_R14-1_RECONCILIATION.md)

## Share graphics

The local crawler run served the same built cards to `facebookexternalhit/1.1` and `Twitterbot/1.0`. It covered 9 direct pages, 14 anonymous share pages, 14 synthetic personal share pages, and 14 new synthetic direct referral URLs per crawler. Each direct item referral yielded `303 → 200`; each canonical page returned `200 text/html`; each referenced image returned `200 image/png` at `1200 × 630`. The exact local link and meta matrix is reproducible with the script below. Each image URL was the tested origin plus `/assets/social-share/` and the filename shown. For direct referrals the Open Graph canonical URL was the tested same-origin `/share/<item>?ref=<synthetic-code>`. The tests verified `og:title`, `og:description`, `og:url`, `og:type=website`, image URL and dimensions, and matching X title, description and `twitter:card=summary_large_image`.

| Kind | Title before the Academy suffix | Image filename |
| --- | --- | --- |
| Website | ReVitalized Academy | website.png |
| Event | Health & Hope Live | health-hope-live.png |
| Service | Free Vitality Roadmap | vitality-roadmap.png |
| Page | Our Founders | founders.png |
| Page | Family Health | family-health.png |
| Page | Client Stories | client-stories.png |
| Page | Free Help & Resources | free-help.png |
| Page | Coaching Programs | programs.png |
| Page | Start Your Journey | start-your-journey.png |
| Feature | The ReVitalized Longevity Matrix | longevity-matrix.png |
| Product | Holistic Foundations | holistic-foundations.png |
| Service | Vitality Accelerator | vitality-accelerator.png |
| Service | 6-Month Total Wellness Intensive | total-wellness-6.png |
| Service | 12-Month Total Wellness Intensive | total-wellness-12.png |

```text
node scripts/verify-social-share.mjs --local
{"passed":102,"failed":0}
```

| Hosted card or issue class | Closing form |
| --- | --- |
| All 14 public catalog items and their personal links | **Diagnosed and owned.** Proxy CONNECT 403 prevents origin acceptance. Managed Environment Engineering owns reachability. Netlify Release and Share Center Engineering own applying the overlay to a pinned preview and running both crawlers against each returned URL. |
| Active Health & Hope Live | **Named record gap.** Netlify Release owns the current event HTML, edge metadata binding and event card in a pinned candidate. The local run used the historical event fixture. |
| Legacy direct links for anchored content without an item ID | **Diagnosed and owned.** Parent metadata is expected without an item identifier. Share Center Engineering owns identifying existing links that need a canonical item URL and validating each replacement. |
| Holistic Clarity and other unlisted offers | **Named record gap.** Product and Brand own the approved landing/artwork and public offer decision. Share Center owns reconciling the complete published catalog to approved inputs. |

## Release gate

Netlify deploy metadata returned `{"id":"6b08f18e7db6bef5873e5d1e","state":"ready","locked":true,"context":"production"}` for the still-current production release. Hosted denials, actual touch matching and crawler acceptance remain open. Release publication and production click probes were both zero. Netlify Release owns comparing the unpublished candidate with the complete locked function, schedule and static inventory. The comparison must cover the referral and share routes, overlay, generated cards, event-edge binding and static assets. The post-gate record must include the prior and new deploys, one anonymous denied request, one authorized link per destination, and the readback of authority behavior. [Locked deploy](https://app.netlify.com/projects/revitalizedacademy/deploys/6b08f18e7db6bef5873e5d1e)
