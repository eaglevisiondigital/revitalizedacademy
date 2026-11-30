# Round 9 referral-link failure evidence

R9-9 starts from [PR #124](https://github.com/eaglevisiondigital/revitalizedacademy/pull/124) at `4c780069278bd3130d33d7883a6f0f4876ea73dd`. Its tracked Netlify referral handler was recovered in [PR #92](https://github.com/eaglevisiondigital/revitalizedacademy/pull/92) at `af1070f8b969960141b0183fce98e1b403f8b9b2`. The report supplied in the engineer bundle quotes the visitor's screenshot as `{"error":"Referral unavailable"}`. The exact reported bio URL was unavailable.

## Preview database evidence

Read-only Supabase connector queries targeted preview project `ferlxtisjxdvkjkgkqiy`. The privilege query returned `anon_can_execute: false`, `authenticated_can_execute: false` and `service_role_can_execute: true`. A count-only query matched one `@example.invalid` fixture in each of the revoked, suspended and pending states and verified that a fabricated valid-format code had zero matches. The selected fixture codes stayed inside query execution.

Each negative case ran in its own `BEGIN READ ONLY` transaction with the stated local role. The SQL failing statement was the existing `public.affiliate_referral_touch(jsonb)` routine. The aggregate preview touch count was 6 before and after the negative cases.

| Input | Local role | Exact error |
| --- | --- | --- |
| Wrong-format synthetic code | `service_role` | `22023: referral_unavailable`, routine line 9 |
| Unknown destination | `service_role` | `22023: referral_unavailable`, routine line 9 |
| Malformed `next_hash` | `service_role` | `22023: referral_unavailable`, routine line 9 |
| Unexpected payload key | `service_role` | `22023: referral_unavailable`, routine line 9 |
| Revoked preview fixture | `service_role` | `42501: referral_unavailable`, routine line 12 |
| Suspended preview fixture | `service_role` | `42501: referral_unavailable`, routine line 12 |
| Pending preview fixture | `service_role` | `42501: referral_unavailable`, routine line 12 |
| Fabricated valid-format payload from an unauthorized role | `authenticated` | `42501: permission denied for function affiliate_referral_touch` |

## Visitor outcomes from the local handler

Before the fix, a local invocation of the checked-in handler returned `404 {"error":"referral_unavailable"}` for each row below. The wrong-format code and unsupported destination were validated directly by the handler. The other rows injected responses for the corresponding preview database rejections. These are local visitor observations. The hosted preview never returned an origin response.

The patched handler test verified `303`, empty body and no `Set-Cookie` for every row. An issued touch retains its secure, HTTP-only first-touch cookie, and an already retained touch does not receive a replacement cookie. The unchanged site, origin and deploy checks still guard all writes. The Vitality start API preserves the existing JSON response and signed proxy behavior.

| Case | Patched `Location` | Server reason |
| --- | --- | --- |
| Wrong-format code | `/consult.html` | `invalid_code_format` |
| Revoked fixture rejection | `/consult.html` | `rpc_role_or_authority_rejected` |
| Suspended fixture rejection | `/health-hope-live` | `rpc_role_or_authority_rejected` |
| Pending fixture rejection | `/` | `rpc_role_or_authority_rejected` |
| Unsupported destination, including an external URL | `/` | `unsupported_destination` |
| Malformed `next_hash` rejection | `/consult.html` | `rpc_payload_rejected` |
| Unauthorized role rejected at the RPC grant | `/consult.html` | `rpc_execute_permission_denied` |

The server emits `affiliate_referral_click_rejected` with the Netlify request ID, a fixed reason, a normalized destination key and the upstream status when present. The function recognizes the RPC grant error separately. The current RPC groups its internal role and membership denials under the same error and does not identify the membership state. The shared fixed reason preserves that ambiguity. Per-state classification needs a dedicated server-side result from the RPC without changing authority or exposing private state. [Netlify function request IDs](https://docs.netlify.com/build/functions/api/#requestid)

`node --test tests/affiliate-friday-referral.test.mjs` reported `tests 24`, `pass 24`, `fail 0`, `skipped 0`. It exercises the anonymous home, Health & Hope Live and Vitality Roadmap destinations, issued and retained cookies, signed Vitality start API, environment gates and scrubbed logs. The combined regression suite below reported `tests 53`, `pass 53`, `fail 0`, `skipped 0`.

```sh
NODE_PATH=/workspace/revitalizedacademy/node_modules node --test tests/affiliate-friday-referral.test.mjs tests/affiliate-friday-office.test.mjs tests/staff-session-runtime.cjs tests/payments-v1.test.mjs
```

## Hosted acceptance and release

The immutable [PR #92 preview](https://6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app) is the historical comparison candidate. A synthetic malformed-link GET to `/r/r9-invalid-synthetic?to=vitality-roadmap` exited 56 with `curl: (56) CONNECT tunnel failed, response 403` and `origin_http=000 connect_http=403`. The approved host runs the predecessor source and redirects cannot be credited as hosted evidence for this branch. A live patched preview with safe preview-only bindings is independently unestablished. It would need an isolated attribution configuration because the existing handler requires the original site, production deploy context and first-party origin for attribution.

The [Route A and Route B record](round9-r9-9-referral-hosted.md) covers the prepared sequence and identifies the missing inputs. There are no per-account hosted acceptance records for the eight named advocate inputs and two additional named inputs in the bundle. Both this branch and the historical candidate source omit the deployed Share Center modules. No account or generated production link was used.

The release path for David's separate authorization is to put the verified referral handler bundle into the exact locked-deploy overlay when available, require preview proof, compare the full deployed artifact, and publish only that compared release. If it ships with the Office incident fix, include `affiliate-friday-referral` and `affiliate-friday-office` as the two explicit digest changes in the comparison. Preserve the other function bundles, static assets, redirects, headers and schedules. Retain the previous deploy ID and record both before and after pointers. No production traffic or release ran for R9-9. [Office release package](https://github.com/eaglevisiondigital/revitalizedacademy/blob/1028f5126143188e3a93853ceb19525df834e4f9/docs/round9-r9-1-office-release.md)

## Blocker register

```text
Referral hosted visitor proof; R9-9; it is a hosted proof run awaiting the allowlist step
Isolated patched preview and Share Center link proof inputs; R9-9; no isolated patched preview with safe attribution configuration or deployed Share Center module has been established, so none of the ten per-account link-to-touch cases has a runnable input set
Exact reported bio link replay; R9-9; the bundle supplied the screenshot error but the verbatim failing URL is unavailable
RPC membership-state diagnostics; R9-9; revoked, suspended and pending each returned the same 42501 referral_unavailable in read-only preview, so differentiating those states requires a separate server-side RPC signal
```
