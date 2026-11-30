# Round 11 social share card evidence

## Part A. Round 10 state

GitHub advertised `a2e282e0df181e9f207d69049810eced88c2c7c3` for both `refs/pull/143/head` and `refs/heads/rva-round10-r10-4`. The draft PR search returned #143, “R10-4 Verify crawler metadata and social share cards”. Its body records source `241beba0d9e22d58170f314d1a7b3cca2b9cd024`, local crawler proof 62/62, regressions 35/35, historical hosted proof 0/62 with CONNECT 403, and the compatible immutable preview and deployed picker as unverified. The inherited PR #138 head was `c9fa02112070b38b4cade245a14815a2bca990d6`, its referral base PR #136 was `5b0ecdd8890f705d13afdcaf2ea6b530e7be9c35`, and the Round 9 register PR #129 was `5060f1901f3398a94e1c7ada8c00dc1a9df435aa`. PR #146's Round 10 register head was `8e5e498056621ba0508f29a9d5ff4444aac9b12e`. [PR #143](https://github.com/eaglevisiondigital/revitalizedacademy/pull/143) · [R10-4 record](round10-r10-4-social-share.md) · [R10 final blocker register](https://github.com/eaglevisiondigital/revitalizedacademy/blob/8e5e498056621ba0508f29a9d5ff4444aac9b12e/docs/health-hope-live-h14/R10-FINAL-BLOCKER-REGISTER.md)

The Round 10 inventory was the first eleven rows of the catalog below. Each generated a distinct 1200 × 630 PNG. Nine direct pages had metadata injected by the build or served by the local Health & Hope edge overlay. All eleven items had anonymous and synthetic personal share routes rendered as HTML by the share function. Hosted fetches returned no tags or image bytes. The public plans page also contained the three separately named, anchored offers added below. The Round 10 catalog lacked their item cards. The Share Center picker source and its deployed item inventory remained unavailable. [R10 local crawler record](round10-r10-4-social-share-local.jsonl)

R11-1's published establishment at `30b2c2050b164a5d11137068d534240862fc0cc3` agrees with the independently read PR mapping, catalog, crawler results, fallback assignments, and register. [R11-1 establishment](https://github.com/eaglevisiondigital/revitalizedacademy/blob/30b2c2050b164a5d11137068d534240862fc0cc3/docs/RVA_ROUND11_R11-1_ESTABLISHMENT.md#v--r10-4-social-share-graphics)

R10-4's fallback list, verbatim. [Committed source](round10-r10-4-social-share.md#fallbacks-and-missing-coverage)

| Item | Owner | Observed state |
| --- | --- | --- |
| All 11 catalog items | R10-4 | No generic card in the local candidate. Each of the 11 PNGs had its own item-specific filename and distinct byte content in the regression. |
| Unrecognized legacy destination key | R10-3 referral line | The inherited routing deliberately uses the website fallback. The candidate share function returns HTTP 404 for an unrecognized item. No new referral-handler behavior was required by this handoff. |
| Additional deployed Share Center types and selected-item requests | R10-4 | The deployed client bundle and definitive live item list were unavailable, so client selection coverage and fallback behavior for its unlisted items are unestablished. |
| Holistic Clarity course | David asset finding | An approved public course-card image and approved public landing URL are missing from the established source. The private player is excluded from public sharing. |
| Other gated products and additional public types | R10-4 | A verified public landing URL and complete approved item inventory are missing. No live fallback behavior was established. |

## Part B. Catalog and card coverage

Source commit `9b844286c90dde349dbfea6694c53d4cb64aad93` adds the three public coaching offers identified on the existing plans page and uses the existing public Free Help portrait for that card. The existing builder composes distinct PNGs from the approved logo, dark green, cream, gold, “Live Longer. Live Better.”, the item's title and item artwork where the source establishes it. The new program cards use the approved wordmark and the program-specific title and caption. The existing catalog-driven issuance path selects each card while preserving the existing three backend destination inputs. A public item with a fragment has a dedicated `/share/<item>` URL. Crawlers request that route without relying on a browser fragment. [Catalog](../config/social-share.json) · [Public plans](../plans.html) · [Card template](../scripts/build-social-share.cjs) · [Share function](../netlify/functions/social-share.mjs)

Every item below has function-rendered metadata for its anonymous and synthetic personal share routes. The direct-page column gives the additional no-JavaScript surface. Every PNG listed measured 1200 × 630. Metadata includes `og:title`, `og:description`, `og:image`, `og:url`, `og:type` and `twitter:card`, plus the Twitter title, description and image. The regression suite checks distinct image bytes and exact target anchors.

| Item | Type | Direct page or target anchor | Direct-page metadata | PNG |
| --- | --- | --- | --- | --- |
| Website | Destination | `/` | Public build | `website.png` |
| Health & Hope Live | Event destination | `/health-hope-live` | Edge overlay exercised on the tracked page | `health-hope-live.png` |
| Vitality Roadmap | Service destination | `/consult.html` | Public build | `vitality-roadmap.png` |
| Our Founders | Public page | `/founders.html` | Public build | `founders.png` |
| Family Health | Public page | `/families.html` | Public build | `family-health.png` |
| Client Stories | Public page | `/stories.html` | Public build | `client-stories.png` |
| Free Help & Resources | Public page | `/free-help.html` | Public build | `free-help.png` |
| Coaching Programs | Public page | `/plans.html` | Public build | `programs.png` |
| Start Your Journey | Public page | `/enroll.html` | Public build | `start-your-journey.png` |
| Longevity Matrix | Feature | `/#matrix` | Dedicated share route | `longevity-matrix.png` |
| Holistic Foundations | Product | `/plans.html#holistic-foundations` | Dedicated share route | `holistic-foundations.png` |
| Vitality Accelerator | Product | `/plans.html#vitality-accelerator` | Dedicated share route | `vitality-accelerator.png` |
| 6-Month Total Wellness Intensive | Product | `/plans.html#total-wellness-6` | Dedicated share route | `total-wellness-6.png` |
| 12-Month Total Wellness Intensive | Product | `/plans.html#total-wellness-12` | Dedicated share route | `total-wellness-12.png` |

## Part C. Executed proof and staging

At opening, managed environment status returned `observations_current=true`, restricted mode `enforced`, `allowed_hosts=[]` and the `package_managers` preset. The first approved preview probe returned `curl: (56) CONNECT tunnel failed, response 403`. The old Health & Hope source used for local proof is the GitHub-advertised `codex/health-hope-live` head `42bfbd0cbd95b28ea5d27c17b3aecaf9fa99c8f9`, file `health-hope-live.html`.

```sh
node scripts/verify-social-share.mjs --local
node --test tests/social-share.test.mjs tests/affiliate-friday-office.test.mjs tests/affiliate-friday-referral.test.mjs
npm run build:production-vitality
node scripts/verify-social-share.mjs --dry-run
node scripts/verify-social-share.mjs --historical
```

```text
Local crawler cases: {"passed":74,"failed":0}
Local HTML responses: 74 HTTP 200 text/html
Local PNG responses: 74 HTTP 200 image/png 1200 × 630
Regression tests: 35 passed, 0 failed
Local public build: 410 files, 14 social cards
Historical comparisons: {"passed":0,"failed":74}
Historical HTML and image requests: all 148 returned origin 000, CONNECT 403, curl exit 56
```

The local record quotes the parsed metadata and the actual HTTP image status, type and decoded dimensions for every item and both `facebookexternalhit/1.1` and `Twitterbot/1.0`. It includes 18 direct-page cases, 28 anonymous share cases and 28 synthetic personal share cases. Crawler requests load HTML and PNG bytes over loopback without executing JavaScript. The hosted comparison record gives the failed HTML and image request for each case. [Local per-case record](round11-r11-4-local.jsonl) · [Regression log](round11-r11-4-regressions.log) · [Local build log](round11-r11-4-build.log) · [Hosted comparison record](round11-r11-4-comparison-hosted.jsonl)

The Netlify connector read both comparison deploys. Deploy `6b0c1f0ebd18819b88c1e767` was ready at PR #92's verified `af1070f8b969960141b0183fce98e1b403f8b9b2`, before the social source. Deploy `6b09d8ee8167d47c76e6a66b` was ready on the isolated Health & Hope project, `commit_ref=null`, with the predecessor record’s absence of the social edge binding. Neither was an immutable deployment of the tested R11 source. The connector exposes deploy metadata reads. The shell had no configured Netlify token or CLI. [Office deployment](https://app.netlify.com/projects/revitalizedacademy/deploys/6b0c1f0ebd18819b88c1e767) · [Health & Hope deployment](https://app.netlify.com/projects/rva-affiliate-friday-20261124/deploys/6b09d8ee8167d47c76e6a66b)

### Route A

Staging dry run on source `9b844286c90dde349dbfea6694c53d4cb64aad93` validated the curl executable and temporary workspace and emitted all 74 ordered comparison cases with zero network requests. Its first network boundary was exactly:

```text
GET https://6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app/ User-Agent: facebookexternalhit/1.1
```

The verified comparison host pair is that immutable URL and `https://rva-affiliate-friday-20261124.netlify.app`. The candidate command is `node scripts/verify-social-share.mjs --hosted <immutable-candidate-url>`. It makes anonymous, ordered HTML and image GETs with the two named crawler agents, verifies exact tags, decodes the PNGs, and outputs the acceptance record. It needs the immutable URL of a ready deployment containing the R11 source, the real event page, the event edge binding, the share function, and all fourteen images. The exact candidate identifier remains missing, so the pack cannot count as one-pass staged. [Dry-run plan and boundary](round11-r11-4-comparison-plan.jsonl)

### Route B

On the same immutable candidate origin, use the ordered case plan emitted by `node scripts/verify-social-share.mjs --dry-run <immutable-candidate-url>`. In an anonymous browser tab, disable JavaScript and cache and open the Network pane. For each emitted case, set the row's User-Agent override, open its exact `url`, and capture the response status, content type, response head, and `x-nf-request-id` when present. Compare the response tags to the row's `expected` values. Open its exact image URL with the same agent and capture the status, content type and native dimensions. Each HTML response must be 200 `text/html` with the listed tags and each image response 200 `image/png` at 1200 × 630. The public crawler routes need no login. The dry-run plan uses `RVA-0000000000` only to render synthetic personal metadata. Authenticated picker acceptance would need the deployed client and exact authorized preview fixture. The missing immutable deployment prevents a one-pass Route B acceptance pack for this candidate.

### Remaining or unestablished fallbacks

- The 14 named candidate items have zero generic cards in the tested local catalog. The program anchor regression and per-item tag and image responses are recorded above.
- Unrecognized legacy destination key. R11-3 owns the existing website fallback for legacy invalid input. It remains outside the catalog and share endpoint selections.
- Additional deployed Share Center types and selected-item requests. R11-4 owns the unestablished deployed picker inventory and its fallback state. The local API regression submits all 14 named catalog selections. The deployed client source and compatible preview were unavailable.
- Holistic Clarity course. David asset finding only. The established source lacks an approved public course landing URL and an approved public course-card image.
- Other gated products and additional unlisted public types. R11-4 owns the inventory gap. The verified source establishes the four public coaching offers listed above. It provides no authoritative list of additional public Share Center choices or approved landing URLs and artwork for other gated items.

```text
Social share hosted crawler verification; R11-4; it is a hosted proof run awaiting the allowlist step
Social share immutable candidate and Health & Hope overlay; R11-4; neither verified historical deploy carries the R11-4 source, Health & Hope edge binding and 14 PNGs together, and a compatible immutable candidate URL is unavailable
Live Share Center card selection coverage; R11-4; the deployed client bundle, definitive deployed picker inventory and a compatible preview are unavailable
```
