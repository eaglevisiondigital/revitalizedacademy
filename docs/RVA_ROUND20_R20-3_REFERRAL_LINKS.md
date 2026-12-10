# Round 20 referral links

**Notification proof item 2 is NOT PROVEN.** The managed proxy stopped requests to the referral production and preview sites before either origin could respond. The staged local candidate preserves item-specific share previews when a link is rejected and the intended item remains identifiable. The production referral exception stayed gated.

## Origin reachability and prior evidence

The production origin and actual signed-out production chains require **PRODUCTION**. Visitor failure handling, an eligible fictional touch, Share Center issuance and crawler acceptance require **HOSTED PREVIEW**. The reconstructed route regression and card build ran on **LOCAL**.

R19-3 recorded this HEAD probe once per origin. The primary production referral origin was `https://revitalizedacademy.com/`. Its output was `connect=403 status=000`, exit `56`, and `curl: (56) CONNECT tunnel failed, response 403`. The same result held at each secondary origin below. R19 recorded “Exception 3b stayed gated” and zero deployments. The task page is a record gap from R20-1. The pinned R19-3 engineering report supplies these direct quotations. [R19-3 at #209](https://github.com/eaglevisiondigital/revitalizedacademy/blob/78e52493621a11fd93903bcee7dd2a3fab8a0193/docs/RVA_ROUND19_R19-3_REFERRAL_LINKS.md)

```sh
curl --head --silent --show-error --max-time 12 --output /dev/null \
  --write-out 'connect=%{http_connect} status=%{http_code}\n' "$url"
```

R20 ran that probe once at each origin on 2026-12-01 UTC. Every row returned exit `56`, `connect=403 status=000`, and `curl: (56) CONNECT tunnel failed, response 403`.

| Surface | Origin |
| --- | --- |
| Production referral | `https://revitalizedacademy.com/` |
| Production Netlify | `https://revitalizedacademy.netlify.app/` |
| Hosted preview, R18 referral draft alias | `https://deploy-preview-204--revitalizedacademy.netlify.app/` |
| Hosted preview, R17 referral draft alias | `https://deploy-preview-197--revitalizedacademy.netlify.app/` |
| Hosted preview, immutable Office reference | `https://6b0d7f3eac2b1998e8274e29--revitalizedacademy.netlify.app/` |
| Hosted preview, Supabase | `https://ferlxtisjxdvkjkgkqiy.supabase.co/` |

**Diagnosed-and-owned, the allowlist gap.** Managed Environment Engineering owns effective outbound access. The requests stopped at the CONNECT proxy. Netlify Release owns a pinned preview containing the complete referral and share routes, current event page, assets and preview-only bindings. The Office reference is used for reachability only. Prior R18 readback listed just `affiliate-friday-office` on that preview. [R18-3 deploy record](https://github.com/eaglevisiondigital/revitalizedacademy/blob/767bda572493c2782cffc549b9fd38a75ffb3128/docs/RVA_ROUND18_R18-3_REFERRAL_LINKS.md)

R15-3's 67 Node tests covered referral, social, Office, session, payment and overlay behavior. Its 24 visitor and 102 crawler checks used synthetic traffic on loopback. R19-3's 70 Node tests covered the equivalent suites with ambiguity regression coverage. Its 32 visitor and 171 crawler checks used synthetic loopback responses. All six counts are local. The protected historical receipt summarized 27 signed-out canonical flows with 27 final HTML responses and 27 retained cookies. The receipt omitted the origin-returned deploy identity and per-link matching touch evidence. [R15-3](https://github.com/eaglevisiondigital/revitalizedacademy/pull/189) · [R19-3](https://github.com/eaglevisiondigital/revitalizedacademy/pull/209) · [Historical receipt summary](https://github.com/eaglevisiondigital/revitalizedacademy/blob/d4598c5e01c2bdf9abdbc5ae9ff50830ab98e557/docs/deployment-evidence/2026-11-30-office-recovery/advocate-priority-continuation.json)

## Visitor fallback and crawler cards

**Diagnosed-and-fixed on LOCAL.** A direct referral with a missing code and an unambiguous approved item sent crawlers to the item's ordinary destination. For an item on a shared document such as `/plans.html#holistic-foundations`, the crawler received the parent Coaching Programs card. The staged change uses the existing anonymous `/share/<item>` page for those crawler rejections. Its server-rendered metadata selects the approved item card and its visible continuation goes to the intended landing. Browsers still go directly to that landing. The focused test verifies an empty `303`, no referral cookie, zero touch calls, and only the existing server-side rejection reason. [Round 20 overlay](../release-overlays/round20-referral-crawler-fallback.patch)

```text
node --test --test-name-pattern='keeps the item card for crawlers' tests/affiliate-friday-referral.test.mjs
Before: tests 1, pass 0, fail 1, skipped 0
Assertion: actual '/plans.html#holistic-foundations', expected '/share/holistic-foundations'

node --test tests/social-share.test.mjs tests/affiliate-friday-referral.test.mjs tests/affiliate-friday-office.test.mjs tests/staff-session-runtime.cjs tests/payments-v1.test.mjs tests/share-center-overlay.test.mjs
✔ keeps the item card for crawlers when a referral is missing its code
ℹ tests 71
ℹ pass 71
ℹ fail 0
ℹ skipped 0

npm run build:production-vitality
{"files":411,"environment":"production","projectRef":"voalfpxiyznnqfcqcymd","socialCards":14}

node scripts/verify-referral-visitor-local.mjs
{"passed":32,"failed":0,"skipped":0}

node scripts/verify-social-share.mjs --local
{"passed":213,"failed":0}
```

The build generated local files. Of the 213 crawler checks, 42 are new, covering 14 approved items for `facebookexternalhit/1.1`, `Facebot` and `Twitterbot/1.0`. No crawler cases were skipped. All three crawler agents produced this example through loopback. The host in the metadata is a URL generated by the local verifier.

| Field | Quoted value |
| --- | --- |
| Status and final document | `303 → 200`, `text/html; charset=utf-8` |
| `og:url` | `https://6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app/share/holistic-foundations` |
| `og:title` | `Holistic Foundations \| ReVitalized Academy` |
| `og:image` and `twitter:image` | `https://6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app/assets/social-share/holistic-foundations.png` |
| Card and decoded image | `summary_large_image`, `image/png`, `1200 × 630` |
| Continuation | `/plans.html#holistic-foundations` |

The inherited loopback visitor check exercises the public handler with a mocked authority response. Examples from that run follow. The rejection reason exists in server-side test output. The visitor saw an empty redirect followed by HTML in each case.

| Simulated condition | Status chain and final URL | Cookie set | Reason |
| --- | --- | --- | --- |
| RPC call denied for a non-service caller | `303 → 200 /health-hope-live` | false | `rpc_execute_permission_denied` |
| Missing code | `303 → 200 /health-hope-live` | false | `invalid_code_format` |
| Unsupported destination | `303 → 200 /` | false | `unsupported_destination` |
| Rejected hash | `303 → 200 /consult.html` | false | `rpc_payload_rejected` |
| Unexpected URL parameter | `303 → 200 /consult.html` | false | `unsupported_referral_parameter` |
| Ineligible fictional record | `303 → 200 /consult.html` | false | `rpc_role_or_authority_rejected` |
| Eligible simulated touch | `303 → 200 /`, `/health-hope-live`, `/consult.html` | true | `null` |

**HOSTED PREVIEW diagnosed-and-owned.** The allowlist gap prevents scoring the failure matrix, body classes, and successful touch on preview. Preview Policy owns an eligible fictional fixture and its retirement. Referral Engineering owns tying preview touch receipts and server-side reasons to the corresponding anonymous chains. The overlay changes crawler redirect selection before the existing tracking step. The stored authority predicate, RPC schema and payload, session code and cookie behavior are outside this patch.

## Actual referral links and outstanding share evidence

**PRODUCTION and HOSTED PREVIEW diagnosed-and-owned.** All nine advocates' offered Website, Health & Hope Live and Vitality Roadmap paths remain unverified in this round. Share Center Engineering owns protected issuance and offer applicability. Referral Engineering owns the per-link anonymous response chain and matching authorized touch evidence. Zero live referral links were exercised. The opening origins stopped at CONNECT.

**Named record gap.** The exact failing bio URL is absent from the protected incident record supplied to this handoff. The advocate holds the URL, with David as the existing relay. The constructed local equivalent used a fictional code and ordinary social tracking decoration. Its loopback result was `"name":"constructed-bio-equivalent","status":[303,200],"final":"/","bodyClass":"empty -> text/html","setCookie":false,"reason":"rpc_role_or_authority_rejected"`. Referral Engineering owns exact replay when the approved surface and the exact record are available.

**HOSTED PREVIEW diagnosed-and-owned.** Share Center Engineering owns authenticated issue-time inspection for each current offer and reissuing item-specific URLs where legacy itemless links select the parent card. Netlify Release owns the current event page, edge metadata binding, approved card set and pinned preview. The loopback event check used the historical `42bfbd0cbd95b28ea5d27c17b3aecaf9fa99c8f9:health-hope-live.html` blob. Product and Brand own Holistic Clarity or any additional offer's classification, approved landing and brand art. Share Center Engineering owns catalog entry and crawler acceptance once those inputs exist. [R19-3 share graphics gaps](https://github.com/eaglevisiondigital/revitalizedacademy/blob/78e52493621a11fd93903bcee7dd2a3fab8a0193/docs/RVA_ROUND19_R19-3_REFERRAL_LINKS.md#share-graphics)

## Candidate lineage and production disposition

The handoff branch starts at live GitHub main `79debed92925b920f9052d9c522a796bbf929223`. The source overlay applies to a detached checkout of #197 at `825af8ffc3d740286ecc5e6b11da929284033f5f` with the #204 and #209 sources staged in order. That keeps unrelated candidate source out of the handoff diff. On this staged baseline, `git apply --check --cached <round20.patch>` and `git apply --check --reverse <round20.patch>` after application both exited zero. The historical event page blob must be present locally to rerun the inherited crawler verifier.

- **INDEPENDENT of R15-3 #189** for visitor navigation, browser attribution and crawler verification. `git merge-base --is-ancestor b465de7 825af8f` exited `1`. The reconstructed visitor path carries the recovered URL contract through the later candidates. [R15-3](https://github.com/eaglevisiondigital/revitalizedacademy/pull/189)
- **STACKS-UNVERIFIED on R16-3 #194 and R17-3 #197** for the referral handler, card metadata and crawler classification. **STACKS-UNVERIFIED on R18-3 #204 and R19-3 #209** for the request parser and unambiguous item selection. The overlay was tested against the reconstructed candidate. The release package serving the hosted routes remains unverified against that source. [R16-3](https://github.com/eaglevisiondigital/revitalizedacademy/pull/194) · [R17-3](https://github.com/eaglevisiondigital/revitalizedacademy/pull/197) · [R18-3](https://github.com/eaglevisiondigital/revitalizedacademy/pull/204) · [R19-3](https://github.com/eaglevisiondigital/revitalizedacademy/pull/209)
- The stack uses #136 visitor fallback, #138 server-rendered share cards, #140 release comparison, #143 crawler checks, #165 preview-safe routes and catalog, #176 Share Center issuance compatibility and #183 item-specific crawler and issuance coverage. #166 at `20becbe` is a historical record source. [#136](https://github.com/eaglevisiondigital/revitalizedacademy/pull/136) · [#138](https://github.com/eaglevisiondigital/revitalizedacademy/pull/138) · [#140](https://github.com/eaglevisiondigital/revitalizedacademy/pull/140) · [#143](https://github.com/eaglevisiondigital/revitalizedacademy/pull/143) · [#165](https://github.com/eaglevisiondigital/revitalizedacademy/pull/165) · [#176](https://github.com/eaglevisiondigital/revitalizedacademy/pull/176) · [#183](https://github.com/eaglevisiondigital/revitalizedacademy/pull/183) · [#166](https://github.com/eaglevisiondigital/revitalizedacademy/pull/166)
- **INDEPENDENT of R15–R19** for production rollout, authority, grants, migrations, schedules and the Advocate Office recovery package.

**PRODUCTION diagnosed-and-owned.** R20-1 and the lead read back `id=6b08f18e7db6bef5873e5d1e state=ready locked=true context=production branch=main commit_ref=null`. Exception 3b requires hosted acceptance. Netlify Release owns assembling the complete pinned package and promoting after those gates pass. Referral Engineering owns post-release graceful anonymous fallback, one actual link per destination and the read-only authority comparison. This handoff performed zero deployments, production test clicks or writes, authority changes, merges, or external contacts. [Locked production deploy](https://app.netlify.com/projects/revitalizedacademy/deploys/6b08f18e7db6bef5873e5d1e)
