# Round 21 referral proof readiness

**Notification proof item 2 is NOT PROVEN.** The managed environment could not reach the production or preview origin. The visitor source is pinned locally and 27 canonical links are staged in protected custody. A matching hosted candidate and current item-level issuance evidence remain open. Exception 3b stayed gated.

## Origin evidence

The production origin and the real, signed-out referral chains require **PRODUCTION** evidence. Candidate visitor navigation, fictional touch receipts, Share Center issuance, and card acceptance require **HOSTED PREVIEW** evidence. Overlay composition and the focused crawler fallback test ran on **LOCAL**. Netlify management readback establishes deploy metadata.

R21-1 established R20-3 as draft #218 at `212e1a623134832a28746992172358b852b73b3e`. Its immutable handoff records the production origin as `https://revitalizedacademy.com/` and the following request. It reports `connect=403 status=000`, exit `56`, and `curl: (56) CONNECT tunnel failed, response 403` across all six R20 origins. The production referral exception stayed gated. [R21-1 reconciliation](https://github.com/eaglevisiondigital/revitalizedacademy/blob/codex/r21g-1-reconciliation/docs/operations/r21g-1-reconciliation-20261130.md) · [R20-3 report](https://github.com/eaglevisiondigital/revitalizedacademy/blob/212e1a623134832a28746992172358b852b73b3e/docs/RVA_ROUND20_R20-3_REFERRAL_LINKS.md)

```sh
curl --head --silent --show-error --max-time 12 --output /dev/null \
  --write-out 'connect=%{http_connect} status=%{http_code}\n' "$url"
```

R21 opening HEAD probes returned the following results. For the first three, the equivalent short invocation specified `http=%{http_code} connect=%{http_connect} redirect=%{redirect_url}`. The two Netlify preview probes used the long invocation above and explicitly captured the exit code.

| Intended surface | Opening origin | Exact output |
| --- | --- | --- |
| PRODUCTION referral | `https://revitalizedacademy.com/` | `curl: (56) CONNECT tunnel failed, response 403` and `http=000 connect=403 redirect=` |
| HOSTED PREVIEW beta | `https://beta.revitalizedacademy.com/` | `curl: (56) CONNECT tunnel failed, response 403` and `http=000 connect=403 redirect=` |
| HOSTED PREVIEW data service | `https://ferlxtisjxdvkjkgkqiy.supabase.co/` | `curl: (56) CONNECT tunnel failed, response 403` and `http=000 connect=403 redirect=` |
| HOSTED PREVIEW historical referral alias | `https://deploy-preview-204--revitalizedacademy.netlify.app/` | `curl: (56) CONNECT tunnel failed, response 403`, `connect=403 status=000`, `exit=56` |
| HOSTED PREVIEW historical Office permalink | `https://6b0d7f3eac2b1998e8274e29--revitalizedacademy.netlify.app/` | `curl: (56) CONNECT tunnel failed, response 403`, `connect=403 status=000`, `exit=56` |

**Diagnosed-and-owned, the allowlist gap.** Managed Environment Engineering owns an effective policy readback and origin access from the execution environment. The CONNECT responses precede application traffic. Referral Engineering owns the hosted acceptance pass when the access and input gates below pass.

Netlify `get-deploy` returned `id=6b08f18e7db6bef5873e5d1e state=ready locked=true context=production branch=main commit_ref=null`, 15 available functions, and 3 schedules. Its `affiliate-friday-referral` digest is `6ceb229b34f295c279681fd0945ccf443f462d4ddda1fc5c51d8eecc1b94f123`. The Office preview `6b0d7f3eac2b1998e8274e29` is ready with one function and zero referral functions. The staging management record `6b0ad81ef4fc0d27e3300010` is ready at `fee6c04283adfcbe198b7993805139b6ffd0484d` with zero available functions. No management readback identified a pinned preview with the referral candidate installed. [Production deploy](https://app.netlify.com/projects/revitalizedacademy/deploys/6b08f18e7db6bef5873e5d1e)

## Pinned local source and release custody

The R15 evidence was 67 Node checks for referral, sharing, Office, session, payment, and overlay behavior, plus 24 loopback visitor and 102 loopback crawler checks. R19 extended those classes to 70, 32, and 171 checks respectively. R20 recorded 71 Node passes, 32 visitor passes, and 213 crawler passes with zero failures, all local, including the new item-specific crawler fallback cases. The historical protected production receipt summarizes 27 canonical redirects to HTML and retained cookies. It lacks the origin-returned deploy identity and per-link matching authorized touch receipts. [R15-3](https://github.com/eaglevisiondigital/revitalizedacademy/pull/189) · [R19-3](https://github.com/eaglevisiondigital/revitalizedacademy/pull/209) · [R20-3](https://github.com/eaglevisiondigital/revitalizedacademy/pull/218) · [Historical receipt](https://github.com/eaglevisiondigital/revitalizedacademy/blob/d4598c5e01c2bdf9abdbc5ae9ff50830ab98e557/docs/deployment-evidence/2026-11-30-office-recovery/advocate-priority-continuation.json)

The staged visitor source is the R17 tree with these three overlays applied in order. Each `git apply --index --check` and `git apply --index` succeeded. `git diff --cached --check` exited zero and `git write-tree` returned `7fd297f5853cbebf6108dbd180c12c89371c6734`. This identifies the local candidate independently of any hosting claim.

| Sequence | Source revision | Patch SHA-256 |
| --- | --- | --- |
| R17 base, #197 | `825af8ffc3d740286ecc5e6b11da929284033f5f` | — |
| R18 overlay, #204 | `767bda572493c2782cffc549b9fd38a75ffb3128` | `cc63b20ebf29b40ae579b01f3f6d345b23308d732df97c5687060cbd16d76bac` |
| R19 overlay, #209 | `78e52493621a11fd93903bcee7dd2a3fab8a0193` | `be00692e9c7cf61512e74c60f1777a7402cc5a6b257cf9ba3d93287ffa28934e` |
| R20 overlay, #218 | `212e1a623134832a28746992172358b852b73b3e` | `8d3587ae48d5152b20264cc54912d7b054108b03f7323ca8f2064479919f6712` |

Run from an isolated checkout of the R17 base. The four full GitHub heads above identify the inputs.

```sh
git show 767bda572493c2782cffc549b9fd38a75ffb3128:release-overlays/round18-referral-parameters.patch | git apply --index
git show 78e52493621a11fd93903bcee7dd2a3fab8a0193:release-overlays/round19-referral-ambiguous-links.patch | git apply --index
git show 212e1a623134832a28746992172358b852b73b3e:release-overlays/round20-referral-crawler-fallback.patch | git apply --index
git diff --cached --check
git write-tree
```

The `git ls-files -s` readback identified `netlify/functions/affiliate-friday-referral.mjs` as `106d9eb25bba55ebe2bf776c8100fb2a38ec3dd7`, `netlify/functions/social-share.mjs` as `1e4c2eb14ae8722d4ef8e9c1245445a6e320174d`, `config/social-share.json` as `8af7b0fba6f88e61d85a0999ee877b90301a7986`, `netlify/edge-functions/health-hope-social.ts` as `b3cb7998b6695016eaec4de214843aa49e64829c`, and the Share Center overlay as `5da37db04eb30a285f8f38758cbfe0370af7d149`.

The focused local re-observation exercised an existing crawler regression on the freshly composed tree. Quoted output follows. The fresh evidence is the composed tree and file identity readback.

```text
node --test --test-name-pattern='keeps the item card for crawlers when a referral is missing its code' tests/affiliate-friday-referral.test.mjs
✔ keeps the item card for crawlers when a referral is missing its code
ℹ tests 1
ℹ pass 1
ℹ fail 0
ℹ skipped 0
```

**Named record gap.** Netlify Release owns the exact server release package and must reconcile the reconstructed local visitor source with the digest-bound recovered production entry point, `/r` and `/share` routes, approved card assets, and current Health & Hope Live page and edge binding. The exact #163 recovered referral source is a different source path. Its expected input SHA-256 is `101d34fb05c7a6b7abd1c9f2a636a9ed83f8d4843306113580811d84a98fc9d9`, expected repaired source is `a79a724da84563d2dc7c3c1a2cef3692ddb2b36f5020ae2cab9a731cc4f970f9`, and the protected Archive 3 SHA-256 is `4685cb240df80fadcac32dd7f69e7f4cbf8ab571f86f7ebe3365b65ca8283c8a`. The local historical event blob `c681e48f8abe66c8519322605b122aab260f9b23` at `42bfbd0cbd95b28ea5d27c17b3aecaf9fa99c8f9:health-hope-live.html` identifies the test fixture. The live event content and package binding require separate provenance. [Recovered-source custody](https://github.com/eaglevisiondigital/revitalizedacademy/blob/d4598c5e01c2bdf9abdbc5ae9ff50830ab98e557/docs/deployment-evidence/2026-11-30-office-recovery/referral-repair.md)

## Hosted acceptance staging

**Diagnosed-and-owned.** The managed proxy prevented hosted visitor, crawler, and issuance checks. The six previously documented referral rejection classes cover non-service execution, invalid code, unsupported destination, rejected hash, unexpected input, and failed authority. Existing local receipts record the redirect and server-side reason for these classes. On an approved pinned preview, Referral Engineering can evidence normal browser navigation, a normal expired or unavailable referral landing and a successful eligible fictional touch. Preview Policy owns the eligible fictional fixture and its retirement. Internal authority conditions can be evaluated by source inspection and existing isolated validation receipts. [Local rejection and touch receipt](https://github.com/eaglevisiondigital/revitalizedacademy/blob/212e1a623134832a28746992172358b852b73b3e/docs/RVA_ROUND20_R20-3_REFERRAL_LINKS.md#visitor-fallback-and-crawler-cards)

**Canonical link inventory staged through read-only production management.** The exact live `public.affiliate_friday_operation` definition classifies `links.issue` as a write, accepts the three canonical destination paths, and deterministically constructs the corresponding URL from the active profile code. A scoped `SELECT` joined the nine approved roster slots through a single account and canonical membership/profile binding per slot and evaluated the read-only authority predicate. It returned `roster_slots=9 single_account_slots=9 canonical_profile_slots=9 authority_pass_slots=9`. The canonical issuer rule and matching issuance receipts yielded `rows=27 uniqueUrls=27 matching_issuance_receipts=11`. The other 16 rows are labelled as current canonical URLs derived by the live rule. The signed-out request and matching touch are still unverified for all 27. The private `r21-3-canonical-inventory.json` has one row per roster slot and canonical destination. The data and its selection query were saved with mode `0600` in the protected handoff workspace.

**Named record gap.** Share Center Engineering owns current item-level offer applicability and issuance evidence, including any share-item URLs beyond the three canonical destinations. The private per-person proof workbook cited by #163 is the historic custody record. Its separate 27 canonical chains are an aggregate observation. Current crawler and touch evidence remain open. Add each offered item row and exact inapplicability evidence where relevant to the protected inventory. For each row, record deploy ID, status chain, final landing and HTML class, and matching touch receipt. Referral Engineering owns the chain and receipt join. [Private workbook custody](https://github.com/eaglevisiondigital/revitalizedacademy/blob/d4598c5e01c2bdf9abdbc5ae9ff50830ab98e557/docs/deployment-evidence/2026-11-30-office-recovery/referral-repair.md#verified-problem-and-public-link-evidence)

**Named record gap.** Justyn's exact failing bio URL remains outstanding in the accessible record. Justyn holds it, with David as the existing relay and the protected incident record as the destination. The constructed local example in #218 returned `303 → 200`, final `/`, `empty -> text/html`, no cookie, and the server-side reason `rpc_role_or_authority_rejected`. It identifies a synthetic representative case. [R20-3 constructed result](https://github.com/eaglevisiondigital/revitalizedacademy/blob/212e1a623134832a28746992172358b852b73b3e/docs/RVA_ROUND20_R20-3_REFERRAL_LINKS.md#actual-referral-links-and-outstanding-share-evidence)

### Crawler checklist

On the pinned **HOSTED PREVIEW**, Share Center Engineering confirms issuance per offered item. For each row below, check the approved landing, the canonical `/share/<item>` page and a normally issued link using `facebookexternalhit/1.1`, `Facebot` and `Twitterbot/1.0`. Capture status and final URL, raw response HTML `og:title`, `og:description`, `og:url`, `og:type`, `og:site_name`, `og:image`, `og:image:alt`, `twitter:card`, `twitter:title`, `twitter:description`, `twitter:image` and `twitter:image:alt`. Read the approved image URL and record content type and decoded dimensions of at least 1200 × 630. Record an item-specific card and the visible continuation for each share page. The three destination classes and 11 additional catalog items below are the baseline. Add current issued classes from the protected inventory before scoring full coverage. [Pinned catalog](https://github.com/eaglevisiondigital/revitalizedacademy/blob/825af8ffc3d740286ecc5e6b11da929284033f5f/config/social-share.json)

| Card class | Intended landing | Approved card file |
| --- | --- | --- |
| `website` | `/` | `website.png` |
| `health-hope-live` | `/health-hope-live` | `health-hope-live.png` |
| `vitality-roadmap` | `/consult.html` | `vitality-roadmap.png` |
| `founders` | `/founders.html` | `founders.png` |
| `family-health` | `/families.html` | `family-health.png` |
| `client-stories` | `/stories.html` | `client-stories.png` |
| `free-help` | `/free-help.html` | `free-help.png` |
| `programs` | `/plans.html` | `programs.png` |
| `start-your-journey` | `/enroll.html` | `start-your-journey.png` |
| `longevity-matrix` | `/#matrix` | `longevity-matrix.png` |
| `holistic-foundations` | `/plans.html#holistic-foundations` | `holistic-foundations.png` |
| `vitality-accelerator` | `/plans.html#vitality-accelerator` | `vitality-accelerator.png` |
| `total-wellness-6` | `/plans.html#total-wellness-6` | `total-wellness-6.png` |
| `total-wellness-12` | `/plans.html#total-wellness-12` | `total-wellness-12.png` |

**Diagnosed-and-owned.** Older itemless URLs can select the parent card. Share Center Engineering owns identifying and reissuing those links and collecting proof at issue time. **Named record gap.** Product and Brand own the offer classification, approved landing, and artwork for Holistic Clarity and any approved offer outside the current catalog. Netlify Release owns the active Health & Hope Live asset binding and current event content. [R19-3 card gaps](https://github.com/eaglevisiondigital/revitalizedacademy/blob/78e52493621a11fd93903bcee7dd2a3fab8a0193/docs/RVA_ROUND19_R19-3_REFERRAL_LINKS.md#share-graphics)

## Production authority baseline

The authorized `SELECT` read through Supabase management pinned the before-state below. Function fingerprints are SHA-256 of `pg_get_functiondef`. The `EXECUTE` flags are from `has_function_privilege` in order `anon/authenticated/service_role`. All three inspected relations reported RLS active. The policy set fingerprints cover ordered policy names, commands, roles, mode, and policy expressions. This is the read-only production authority baseline. The production browser and post-release reads remain open.

| Object | Quoted before-state |
| --- | --- |
| `private.affiliate_referral_authority(p_user uuid)` | `85c4d3fff6f458e6b15b1af60e376fead79291219f0597b630cf591f7e696398`, `false/false/false` |
| `public.affiliate_referral_touch(p_data jsonb)` | `4e98ccb8c2d92ca65104c98fa27c217c0577accf8bf63eaa309099bc64024926`, `false/false/true` |
| `private.affiliate_memberships` and `private.affiliate_touches` | `rls_enabled=true policy_count=0` on each |
| `public.referral_profiles` | `rls_enabled=true policy_count=4`, `49030f6cdac6b6e59459928e343974c1022a88b745014fd408df4ec5d2517783` |
| Authorized roster predicate | `roster_slots=9 single_account_slots=9 canonical_profile_slots=9 authority_pass_slots=9` |

## Exception 3b sequence and stop points

1. Managed Environment Engineering confirms policy enforcement and an application response from the production and pinned preview origins. This is the external access condition. The separate candidate and issuance records above remain required.
2. Netlify Release binds the approved complete package to the locked production function, route, schedule and static inventory, checks the recovered parser source hash, and binds the hosted preview to the preview data project. Record the pinned deploy identity and referral function digest. Preserve unrelated functions, schedules, authority source, and environment bindings.
3. On that **HOSTED PREVIEW**, Referral Engineering completes normal signed-out visitor navigation and the eligible fictional touch verification, confirms matching receipt evidence, and records the crawler checklist. Share Center Engineering completes the protected per-offer inventory. Six historical rejection classes remain subject to the evidence scope above. Any missing gate holds the exception.
4. Only after the full hosted gate passes, Netlify Release checks that exception 3b did not already execute, records the current production deploy ID and digest, and captures production authority readback under approved read-only access. The readback consists of the stored authority and touch definition fingerprints, execution grants, RLS policy identity where applicable, and aggregate eligible membership result. Retain the authoritative receipt privately. Release only the scoped complete visitor candidate and capture the resulting deployment identity, route manifest, and function and schedule comparison. Existing execution evidence would replace a duplicate deployment.
5. On **PRODUCTION**, check the normal unavailable-link landing and one authorized real link per destination as permitted by the release charter. Correlate allowed touch evidence on the approved surface and repeat the authority readback. Confirm the same fingerprints, permissions, and eligibility rule. Referral Engineering owns normal visitor proof. Netlify Release owns production deployment identity and package integrity. Any failed result stays open with its owning layer.

No hosted gate passed. The pinned compatible deploy, current item-level issuance, exact bio URL, and after-release authority readback are open. This handoff performed zero production deployments, production test clicks, database writes, authority changes, merges, or external contacts. No new draft PR is needed for this staging record because the code candidate already stands in #218 and the recovered-source work stands in #163.

## Prior-draft relationships

- **INDEPENDENT** of R15-3 #189 for navigation, browser attribution and crawler validation. The pinned reconstruction excludes its head. [#189](https://github.com/eaglevisiondigital/revitalizedacademy/pull/189)
- **STACKS-UNVERIFIED** on R16-3 #194, R17-3 #197, R18-3 #204, R19-3 #209 and R20-3 #218 for the reconstructed visitor handler, request parsing, approved share-card selection and local checks. The candidate's source tree is pinned locally. The hosting package and issue-time touch and card evidence still require verification. [#194](https://github.com/eaglevisiondigital/revitalizedacademy/pull/194) · [#197](https://github.com/eaglevisiondigital/revitalizedacademy/pull/197) · [#204](https://github.com/eaglevisiondigital/revitalizedacademy/pull/204) · [#209](https://github.com/eaglevisiondigital/revitalizedacademy/pull/209) · [#218](https://github.com/eaglevisiondigital/revitalizedacademy/pull/218)
- **INDEPENDENT** of the R15–R20 drafts for authority, migrations, grants, schedules and deployment operations. This round's evidence covers candidate identity, origin reachability and read-only deployment metadata.
- Earlier sources provide the existing visitor fallback, server-rendered cards, preview-safe share routes, and Share Center issuance. R12 continuity `20becbead150979984f9f57cba14a55106fb7edf` read back at `refs/pull/166/head` and supplies the historical record. [#136](https://github.com/eaglevisiondigital/revitalizedacademy/pull/136) · [#138](https://github.com/eaglevisiondigital/revitalizedacademy/pull/138) · [#140](https://github.com/eaglevisiondigital/revitalizedacademy/pull/140) · [#143](https://github.com/eaglevisiondigital/revitalizedacademy/pull/143) · [#165](https://github.com/eaglevisiondigital/revitalizedacademy/pull/165) · [#166](https://github.com/eaglevisiondigital/revitalizedacademy/pull/166) · [#176](https://github.com/eaglevisiondigital/revitalizedacademy/pull/176) · [#183](https://github.com/eaglevisiondigital/revitalizedacademy/pull/183)
