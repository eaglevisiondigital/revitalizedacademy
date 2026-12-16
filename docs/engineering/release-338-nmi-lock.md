# NMI-only payment review for draft #338

**Scope** · The parent is [b49db53](https://github.com/eaglevisiondigital/revitalizedacademy/commit/b49db53d4da12e502b5677620dbb8608751c93e8). This evidence covers the draft source and the complete local static build. It does not certify a hosted rollout.

## Step Zero · verified read-only

Before the correction, the Supabase project lookup identified `voalfpxiyznnqfcqcymd` as ReVitalized Academy, `ACTIVE_HEALTHY`. A GET of [the public runtime configuration](https://revitalizedacademy.com/runtime-config.js) resolved to `https://voalfpxiyznnqfcqcymd.supabase.co`. Production access stayed read-only. No migration was applied or reapplied, including `20261215015537`. No business RPC, payment, message, deploy or merge was initiated against production.

## Application changes · verified locally

| Surface | Evidence |
|---|---|
| Staff subscription | [Manage client subscription](../../portal/index.html#L2492) now has only plan, status and dates. The old selector at lines 2499–2505 and both gateway ID inputs are gone. The packaged form starts at line 2535. [The billing handler](../../portal/portal-client-billing.js#L134) checks finance access and constructs five RPC arguments from the membership, plan, status and dates. It accepts no gateway selection. Reads at lines 79 and 97–98 and [the overview query](../../portal/portal-billing.js#L102) omit provider identifiers. |
| Manual receipts | [The form](../../portal/index.html#L1789) retains bookkeeping such as cash and waivers. [The portal](../../portal/portal-overrides.js#L89) separates manual references from integrated records. [The Edge handler](../../supabase/functions/journey-override/handler.ts#L444) allows manual methods and rejects extra receipt fields. Integrated payments cannot be entered or reversed as manual receipts. |
| NMI enforcement | [Gateway selection](../../netlify/functions/_shared/payment-gateway.mjs#L7) rejects request overrides and invalid configuration. Only the NMI adapter remains. [The request handler](../../netlify/functions/_shared/payments.mjs#L93) checks the actor, uses the dedicated enrollment RPC and permits only NMI checkout. [Invoice delivery](../../netlify/functions/_shared/payment-invoices.mjs#L33) blocks existing foreign routes. The previous adapter, webhook, hosted form submission and alternate charge worker path were removed. The NMI webhook and renewal worker remain. |
| Enrollment | [The staff form](../../portal/portal-payment-requests.js#L240) uses program plans, signed catalog terms and existing link recovery. [Checkout](../../pay/payment.js#L5) requires a matching NMI market and currency, validates the card form, and closes stale payment controls. [Journey and member invoice links](../../js/environment.js#L50) are limited to approved RVA checkout URLs. |
| Legacy links | The old paid webinar and generic link routes depended on the removed processor. They now fail closed. Dedicated NMI invoices and coaching remain available in the code. Manual receipts do not process charges. |

Read-only catalog checks confirmed the subscription RPC has optional gateway arguments and the existing enrollment recovery function accepts the actor, request, token hash and mode. The portal omits the optional fields, preserving existing links. The application lock does not change database permissions, historical records or the legacy RPC signature. No authenticated production workflow or gateway transaction was exercised. Enrollment and link recovery used local fixtures or mocked responses.

## Search evidence

The search found 13 affected source files at `b49db53` and six in its full static build. The corrected tree has **zero matches across 1,075 tracked files outside the listed historical, documentation and test categories** and **zero in the complete 725-file output**. The unrestricted scan of 1,494 tracked files has 79 matching lines, comprising 12 in Markdown including this search, 3 in the baseline, 32 in migration history and 32 in tests. The database history remains intact. The [regression guard](../../tests/nmi-release-lock.cjs) also scans executable Netlify and Edge sources and checks the packaged assets and DOM behavior.

```sh
pattern='stripe|pay[ ._-]?pal|authoriz(e|ation)[. _\\-]*net|auth[.]?net|net\.authorize|x-anet|_anet_|client-billing-(provider|customer-id|subscription-id)|override-payment-provider|providerPost|staff_create_payment_request\b|payment-update-card|webinar-start|<select[^>]*(payment[-_]?(provider|gateway)|billing[-_]?provider)'
git grep -IinE "$pattern"
# Expect no hits from either of the next two commands (exit status 1).
git grep -IinE "$pattern" -- . ':!*.md' ':!tests/**' ':!supabase/baselines/**' ':!supabase/migrations/**' ':!supabase/environment-migrations/**'
rg --hidden --no-ignore -in "$pattern" production-dist
```

## Publishing path · verified locally

The [earlier inventory](release-338-assets.md) describes the parent. All 719 static files from locked deploy `6b204c30f8c569726acac12c` matched the recorded byte counts and SHA-1 values. The three internal Edge artifacts are outside the static tree. The builder consumed this same local snapshot for both revisions.

```sh
CONTEXT=production RVA_LOCKED_STATIC_DIR="$LOCKED_ROOT" npm run build:production-vitality
RVA_PAYMENT_BROWSER_ROOT=production-dist node --test tests/checkout-nmi-only.cjs tests/nmi-release-lock.cjs
(cd production-dist && node --test ../tests/portal-nmi-only.cjs)
```

| Tree | Files | SHA-256 of sorted compact JSON rows `[path, bytes, SHA-256]` |
|---|---:|---|
| Locked input | 719 | `2876b19f2edaebf670f8443f500bbe2a5994aeba0297e5a1a6ddce390aafedcf` |
| Parent reproduced | 725 | `1d805feb9c67411252b201d6d8c7eadd2f744eb321e38e0ba7083c8dfc75fe56` |
| Corrected draft | 725 | `fd8cb7af3ec8bb804ed3a6d2d3653de8d5fa9e091e34d4c916cc49158f7ec9cd` |

**84/84 review assets, 3/3 Program Library assets and 11/11 payment replacements** matched the separately generated overlay and build receipt by size and SHA-256. All 627 files outside those lists match the locked input. Relative to the lock, 651 files are identical, 68 changed, six were added and none removed. Relative to the parent, every path is identical and 713 files are byte-identical. The 12 changed files are listed below. The portal shell is already in the 84 review assets.

| Output path | Bytes | Corrected SHA-256 |
|---|---:|---|
| `journey/index.html` | 5359 | `cf9204950cfa9b3d05c2c3caaf28ccd6aef0c1966b66a10175e0ddddb5b0e772` |
| `journey/journey107.js` | 8609 | `5843d90dc1df89ff8ae5fca8ed1abd9e63e44ed3fd1c59ff0699d32c15d48392` |
| `js/environment.js` | 4645 | `7b60d8add470c097238f33981ac70d22eab447c9a48cbf5c5f42d2e9bf750085` |
| `member/billing.js` | 5575 | `3f5c081ffcd9512d7edf18727a9c7da35b3a17105bacc4dfd1b97986109d6d37` |
| `member/member110.js` | 149604 | `9b706697f7c35aaeb962e7daab5f12c27d0b4c17607e031f0fba86f827b05f29` |
| `pay/index.html` | 2586 | `05742d9f9cd0f61788bdeeabecc1aaa0d376d69d54c858fb83894259f591c9ea` |
| `pay/payment.js` | 17091 | `71f34879a618ae8d94d671facb8893aa7fa27f7f66e9f85fc2ab9e8b6317e5e8` |
| `portal/index.html` | 216548 | `fbb93ff4b36f9176fc554d2458951a4094c5490a9440434b960f5b518b28f05f` |
| `portal/portal-billing.js` | 7419 | `43801775f8f80f529c42e97e4b2cadb4862a6ab9be66b180a9516d76a3214525` |
| `portal/portal-client-billing.js` | 7027 | `eb5d6bbadfe3baa05bf14faf64eda3978f0f9c86379b15d587ad3d48b98f7935` |
| `portal/portal-overrides.js` | 24170 | `41c06edfbe64f256f6b15d2b81ba4445450ca24b512c7bddb09e0bf14636bbd2` |
| `portal/portal-payment-requests.js` | 19767 | `42fa35828bdc846d70118e28011828a42605665fc37ee942646232c8f4ba53bd` |

## Local regressions

| Check | Result |
|---|---|
| Backend with disposable PostgreSQL 17 and pgvector 0.8.2 | 468 passed |
| Assessment on Node 22 | 20 passed |
| Public suite on Node 24 | 130 passed |
| Payment unit and database suites | 46 and 53 passed, respectively. All payment transport was simulated. |
| Portal, client lifecycle, environment and packaging, locked recovery | 27, 26, 35 and 15 passed, respectively |
| Office recovery | 116 passed using the separate historical office fixture. Without it the default run passed 99 and skipped two fixture-dependent suites. |
| Built subscription, checkout and release tests | 10 passed |
| Chromium at 1440, 768 and 390 pixels | 153 checks, zero errors, zero gateway calls and zero hosted writes |
| Syntax | 175 scripts passed the repository check. Additional public and Netlify JavaScript passed Node syntax checks and Deno parsed all 11 Netlify TypeScript files. |
| Edge | 24 entry points checked and 79 tests passed locally with Deno 2.9.6. The JSR runtime declaration was unreachable, so a local import map used the repository's ambient declarations. This is partial evidence for the exact frozen CI environment. |

Counts overlap across suites. Static hashes cover public files only. Server functions were checked separately. No real card, provider sandbox, customer record or hosted session was used for these regressions.
