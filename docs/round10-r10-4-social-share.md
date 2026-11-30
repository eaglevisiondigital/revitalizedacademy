# Round 10 social share card evidence

## Opening state

GitHub advertised the same full value for draft PR #138's head and `rva-round9-r9-10`, `c9fa02112070b38b4cade245a14815a2bca990d6`. Its stacked base, PR #136, advertised `5b0ecdd8890f705d13afdcaf2ea6b530e7be9c35`, which is the R9-10 implementation's Git ancestor. The final R9 register on PR #129, `5060f1901f3398a94e1c7ada8c00dc1a9df435aa`, places the referral and social addenda in their separate owner records. [R9-10 evidence](round9-r9-10-social-share.md) · [R9 final register](https://github.com/eaglevisiondigital/revitalizedacademy/blob/5060f1901f3398a94e1c7ada8c00dc1a9df435aa/docs/health-hope-live-h14/R9-FINAL-BLOCKER-REGISTER.md)

R9-10 observed CONNECT 403 for 24 HTML requests and 22 image requests. The tracked public HTML lacked the six requested tags before the R9-10 build augmentation. The historical Health & Hope source at `42bfbd0cbd95b28ea5d27c17b3aecaf9fa99c8f9` had a regular description and canonical link. The locked API-uploaded page and its current served tags were unestablished. R9-10 locally fetched 40 HTML responses and 40 PNGs using the candidate. It ran 35 regression checks with 35 passing and reported these distinct coverage gaps.

- The current Health & Hope upload lacks a verified social edge binding and new PNGs. Its public URL is a historical comparison surface.
- Website, Health & Hope Live and Vitality Roadmap are the three destination inputs verified on the existing issuance API. Catalog item issuance is implemented in the candidate API. Additional choices in the deployed Share Center picker and the complete list of its live items are unestablished.
- The source establishes the Holistic Foundations public membership and Longevity Matrix feature. It does not establish an approved public course landing URL and artwork, public paths for gated products or the complete list of additional approved public shares.

## Candidate coverage

Implementation and executed evidence share source commit `241beba0d9e22d58170f314d1a7b3cca2b9cd024`. The catalog retains the R9-10 approved wordmark, dark green, cream, gold and “Live Longer. Live Better.” All 11 PNGs use the same template with item-specific copy and the established approved assets. Each item serves a distinct PNG at 1200 × 630. The item selection and referral endpoints remain on their R9-10 implementation. [Card catalog](../config/social-share.json) · [Build template](../scripts/build-social-share.cjs)

Direct page tags are emitted in the public build. On deploy previews, the build now uses Netlify's immutable deploy URL when present, so static `og:url` and `og:image` stay pinned to that artifact rather than the moving alias. The shared HTML function and Health & Hope edge handler render tags from the actual request origin. The loopback build deliberately uses different immutable and alias inputs to exercise the distinction. Anchored public items use their dedicated share page since fragments travel only in the browser.

| Catalog item | Type | Direct page or destination anchor | Source of server-rendered tags | PNG |
| --- | --- | --- | --- | --- |
| Website | Website destination | `/` | Build and share function | `website.png` |
| Health & Hope Live | Event destination | `/health-hope-live` | Edge overlay and share function | `health-hope-live.png` |
| Vitality Roadmap | Service destination | `/consult.html` | Build and share function | `vitality-roadmap.png` |
| Our Founders | Public page | `/founders.html` | Build and share function | `founders.png` |
| Family Health | Public page | `/families.html` | Build and share function | `family-health.png` |
| Client Stories | Public page | `/stories.html` | Build and share function | `client-stories.png` |
| Free Help & Resources | Public page | `/free-help.html` | Build and share function | `free-help.png` |
| Coaching Programs | Public page | `/plans.html` | Build and share function | `programs.png` |
| Start Your Journey | Public page | `/enroll.html` | Build and share function | `start-your-journey.png` |
| Longevity Matrix | Feature | `/#matrix` | `/share/longevity-matrix` function | `longevity-matrix.png` |
| Holistic Foundations | Product | `/plans.html#holistic-foundations` | `/share/holistic-foundations` function | `holistic-foundations.png` |

## Executed crawler proof

The [crawler command](../scripts/verify-social-share.mjs) makes anonymous HTML and PNG GETs for both `facebookexternalhit/1.1` and `Twitterbot/1.0`. It reads only the HTML head and image bytes. It checks the exact tags from the returned markup and image decoding. It does not execute the page scripts or follow a personal link to the attribution endpoint. The synthetic code is used only as metadata input. Every row includes the HTML status and type, the observed tags, and the image status, content type and decoded size.

```sh
node scripts/verify-social-share.mjs --local
node --test tests/social-share.test.mjs tests/affiliate-friday-office.test.mjs tests/affiliate-friday-referral.test.mjs
```

```text
Loopback, 9 direct pages × 2 crawler agents
Loopback, 11 anonymous share pages × 2 crawler agents
Loopback, 11 synthetic personal share pages × 2 crawler agents
{"passed":62,"failed":0}
tests 35
pass 35
fail 0
```

The loopback fetch made 62 HTML and 62 image GETs. All HTML responses were HTTP 200 `text/html`. All images were HTTP 200 `image/png` at 1200 × 630. The 62 observed tag sets, exact URLs, agents and HTTP results are committed individually. In local mode, the Health & Hope overlay used the exact tracked historical page, and the app and crawler requests stayed on loopback. [Local crawler output](round10-r10-4-social-share-local.jsonl) · [Regression output](round10-r10-4-social-share-tests.log)

Historical hosted probes attempted the same plan across the R9-10 comparison hosts. Each row above produced its two responses for each tested surface and crawler. All 62 HTML requests and all 62 image requests returned the same result.

```text
curl: (56) CONNECT tunnel failed, response 403
origin=000 connect=403 content_type=
{"passed":0,"failed":62}
```

There were zero served tags, image contents or hosted acceptance results to quote. Netlify's current ready metadata identifies deploy `6b0c1f0ebd18819b88c1e767` as the #92 preview at `af1070f8b969960141b0183fce98e1b403f8b9b2`. The isolated Health & Hope alias points at API upload `6b09d8ee8167d47c76e6a66b`, with `commit_ref=null`, `has_source_zip=false` and “No edge functions deployed”. Neither project returned a ready deploy for the code tested above. This remains a separate candidate gap from the proxy result. [Office preview](https://app.netlify.com/sites/ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06/deploys/6b0c1f0ebd18819b88c1e767) · [Isolated Health & Hope deploy](https://app.netlify.com/sites/a50104d8-243f-425a-a096-257ed1aca170/deploys/6b09d8ee8167d47c76e6a66b)

## Staging

Route A is the single crawler command with `--hosted` and the immutable URL of a deploy that contains `241beba0d9e22d58170f314d1a7b3cca2b9cd024`, the actual Health & Hope page and its edge binding, the share function and all 11 assets. The exact candidate URL is unestablished, so the acceptance pack cannot count as one-pass staged. The comparison plan dry run resolved 62 cases against both known hosts from the implementation head with zero network requests. Its first network step was:

```text
GET https://6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app/ User-Agent: facebookexternalhit/1.1
```

Route B uses the ordered case plan emitted by `--dry-run` with the same immutable candidate URL once established. Each row names the full URL, agent, PNG URL and expected tags. For each row in order, open an anonymous browser tab, disable JavaScript and disable cache in the Network pane. Set the indicated User-Agent override. Load the exact HTML URL and record the status, content type and response head from the Network pane. Fetch the named PNG URL using the same agent and record the status, content type and native dimensions. Expected results are HTTP 200 `text/html` with the exact listed tags and HTTP 200 `image/png` at 1200 × 630. The actual response values, request IDs if present and failed item IDs are the acceptance record. No account is needed to read these public crawler URLs. Authenticated issuance through the live Share Center is a separate coverage gap, with no exact synthetic account and compatible client available for verification on this line.

## Fallbacks and missing coverage

| Item | Owner | Observed state |
| --- | --- | --- |
| All 11 catalog items | R10-4 | No generic card in the local candidate. Each of the 11 PNGs had its own item-specific filename and distinct byte content in the regression. |
| Unrecognized legacy destination key | R10-3 referral line | The inherited routing deliberately uses the website fallback. The candidate share function returns HTTP 404 for an unrecognized item. No new referral-handler behavior was required by this handoff. |
| Additional deployed Share Center types and selected-item requests | R10-4 | The deployed client bundle and definitive live item list were unavailable, so client selection coverage and fallback behavior for its unlisted items are unestablished. |
| Holistic Clarity course | David asset finding | An approved public course-card image and approved public landing URL are missing from the established source. The private player is excluded from public sharing. |
| Other gated products and additional public types | R10-4 | A verified public landing URL and complete approved item inventory are missing. No live fallback behavior was established. |

```text
Social share hosted crawler verification; R10-4; it is a hosted proof run awaiting the allowlist step
Social share immutable candidate and Health & Hope overlay; R10-4; approved comparison deploys predate the social source or have no edge binding, and no isolated immutable deploy with the pinned source, real Health & Hope page, social function and 11 PNGs could be verified
Live Share Center card selection coverage; R10-4; the deployed client bundle and its definitive item list are unavailable, and no compatible candidate with those controls could be verified
```
