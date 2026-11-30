# Round 11 referral release evidence

**Disposition.** The local regression is reproduced. The hosted release gate and locked artifact comparison remain open. Production was read through Netlify deployment metadata. The hosted probe was a `HEAD` on the historical preview's home page. No referral touch or production write ran.

## Hosted rerun after the environment save

DT reported saving the approved preview host to Additional allowed domains at 8:59 PM CST on November 29, 2026. The current managed instance still reported desired and observed revision `1`, `observations_current=true`, enforced restricted mode, `allowed_hosts=[]`, and the `package_managers` preset. The approved host was absent from the effective host list. A fresh anonymous `HEAD` returned the following before origin.

```text
curl: (56) CONNECT tunnel failed, response 403
origin_http=000 connect_http=403 url=https://6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app/
```

Netlify's deployment record independently confirmed the host's ready deploy `6b0c1f0ebd18819b88c1e767` is PR #92 at `af1070f8b969960141b0183fce98e1b403f8b9b2`, with `context=deploy-preview`. It precedes the referral fix. The rerun reached 0 of 7 hosted rejection cases and 0 of 10 generated-link cases. The 24/24 and 53/53 local regression results below are the original Round 11 evidence. A patched isolated deploy, approved preview binding, private fixture mapping and case-specific diagnostics remain independently open. No hosted referral case or production release ran. [Netlify deploy](https://app.netlify.com/projects/revitalizedacademy/deploys/6b0c1f0ebd18819b88c1e767)

## Part A. Predecessor state

| GitHub PR | Branch or role | Head read from GitHub |
| --- | --- | --- |
| [#140](https://github.com/eaglevisiondigital/revitalizedacademy/pull/140) | `rva-round10-r10-3`, direct base | `ac9f17d16f44825211547bce44a2658c06c275b3` |
| [#139](https://github.com/eaglevisiondigital/revitalizedacademy/pull/139) | R10-1 establishment | `9918de75bdb0f6d00aff3e18a0c33d86953a664d` |
| [#136](https://github.com/eaglevisiondigital/revitalizedacademy/pull/136) | R9-9 referral handler | `5b0ecdd8890f705d13afdcaf2ea6b530e7be9c35` |
| [#92](https://github.com/eaglevisiondigital/revitalizedacademy/pull/92) | Historical preview source | `af1070f8b969960141b0183fce98e1b403f8b9b2` |

PR #140 reports: “Local referral suite: 24 passed. Combined suite: 53 passed. Synthetic manifest cases: 7 passed. The historical preview returned proxy CONNECT 403. The patched preview, account-specific attribution proof, and production overlay remain unverified.” Its committed gate table has seven locally asserted visitor outcomes and zero hosted outcomes. It has zero of ten account-specific generated links verified. The local regression passed. The exact reported bio URL was unavailable. Its ordered release package names the source, capture and comparison steps, publication and verification order, and the prior deploy ID, with the canonical locked artifact and actual comparison still missing. [Round 10 release package](round10-r10-3-referral-release.md)

R10-1 established R9-9's fixed handler and this release path from the predecessor: “The release path for David's separate authorization is to put the verified referral handler bundle into the exact locked-deploy overlay when available, require preview proof, compare the full deployed artifact, and publish only that compared release. If it ships with the Office incident fix, include `affiliate-friday-referral` and `affiliate-friday-office` as the two explicit digest changes in the comparison. Preserve the other function bundles, static assets, redirects, headers and schedules. Retain the previous deploy ID and record both before and after pointers.” R11-1's record was unavailable at the opening read. [R10-1 establishment](https://github.com/eaglevisiondigital/revitalizedacademy/blob/9918de75bdb0f6d00aff3e18a0c33d86953a664d/docs/RVA_ROUND10_R10-1_ESTABLISHMENT.md#v-referral-link-fix) [R9-9 evidence](round9-r9-9-referral-evidence.md)

## Part B. Referral proof

### Hosted candidate and fixture readback

The environment status API reported `mode=restricted`, `state=enforced`, `allowed_hosts=[]`, and `presets=[package_managers]`. The first network step in the historical-host preflight was the following read-only request. It ended at proxy CONNECT.

```text
curl -sS -I --max-time 12 -o /dev/null -w 'origin_http=%{http_code} connect_http=%{http_connect}\n' https://6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app/
curl: (56) CONNECT tunnel failed, response 403
origin_http=000 connect_http=403
```

Netlify identifies that host's immutable deploy as ready, `context=deploy-preview`, PR `92`, commit `af1070f8b969960141b0183fce98e1b403f8b9b2`. The referral fix first appears at `5b0ecdd8890f705d13afdcaf2ea6b530e7be9c35`. The tested runtime source in R11-3 is byte-identical to R9-9's handler. The existing handler accepts the fixed site, production deploy context and first-party origin. An isolated candidate must prove its preview-only database binding and the production release retains its context guard. [Historical deploy](https://app.netlify.com/projects/revitalizedacademy/deploys/6b0c1f0ebd18819b88c1e767) [Handler source](../netlify/functions/affiliate-friday-referral.mjs)

Supabase project management returned `NotFoundException: Project not found` for `ferlxtisjxdvkjkgkqiy`; the SQL connector accepted the exact preview reference for read-only metadata and count queries. Aggregate fixture readback returned the following. Fixture values and identities stayed in the project.

```json
[{"status":"pending","synthetic_fixture_count":1},{"status":"revoked","synthetic_fixture_count":1},{"status":"suspended","synthetic_fixture_count":1}]
{"anon_can_execute":false,"authenticated_can_execute":false,"service_role_can_execute":true,"uses_authority_predicate":true,"uses_generic_error":true}
```

Routine metadata shows the authority filter before the missing-membership check, which emits `42501: referral_unavailable` without state metadata. The handler therefore logs one shared reason for revoked, suspended and pending. The database privilege check confirms the execute grant boundary. Malformed next hashes originate at the RPC boundary because the browser handler computes the hash server-side. An actual hosted browser response and log remain unverified for each of the seven rows. Case-specific authority diagnostics need a private server-side signal that preserves the existing authority predicate and leaves visitor responses unchanged.

### Local response and log record

Direct local handler invocation with mocked upstream responses yielded the exact records below. The transport was intercepted throughout. Each row's `Location` is the redirect response, and hosted landing page renders and hosted log correlation remain open.

```jsonl
{"name":"wrong format","status":303,"location":"/consult.html","bytes":0,"setCookie":false,"warning":["affiliate_referral_click_rejected",{"requestId":"local-r11-3-1","reason":"invalid_code_format","destination":"vitality-roadmap"}]}
{"name":"revoked fixture","status":303,"location":"/consult.html","bytes":0,"setCookie":false,"warning":["affiliate_referral_click_rejected",{"requestId":"local-r11-3-2","reason":"rpc_role_or_authority_rejected","destination":"vitality-roadmap","upstreamStatus":403}]}
{"name":"suspended fixture","status":303,"location":"/health-hope-live","bytes":0,"setCookie":false,"warning":["affiliate_referral_click_rejected",{"requestId":"local-r11-3-3","reason":"rpc_role_or_authority_rejected","destination":"health-hope-live","upstreamStatus":403}]}
{"name":"pending fixture","status":303,"location":"/","bytes":0,"setCookie":false,"warning":["affiliate_referral_click_rejected",{"requestId":"local-r11-3-4","reason":"rpc_role_or_authority_rejected","destination":"website","upstreamStatus":403}]}
{"name":"unrecognized destination","status":303,"location":"/","bytes":0,"setCookie":false,"warning":["affiliate_referral_click_rejected",{"requestId":"local-r11-3-5","reason":"unsupported_destination","destination":"website"}]}
{"name":"malformed next hash","status":303,"location":"/consult.html","bytes":0,"setCookie":false,"warning":["affiliate_referral_click_rejected",{"requestId":"local-r11-3-6","reason":"rpc_payload_rejected","destination":"vitality-roadmap","upstreamStatus":400}]}
{"name":"non-service role","status":303,"location":"/consult.html","bytes":0,"setCookie":false,"warning":["affiliate_referral_click_rejected",{"requestId":"local-r11-3-7","reason":"rpc_execute_permission_denied","destination":"vitality-roadmap","upstreamStatus":403}]}
```

### Generated links and regression

Hosted Share Center generated-link proof stands at **0/10** for the eight bundle-scoped Health Advocates, Elle and Justyn. The immutable patched candidate, deployed Share Center modules and private preview equivalents mapped to all ten identities were unavailable. No real link was opened or real account used. No individual application failure can be established without a generated-link record.

Round 9's counts and the rejected-click outcome were reproduced at predecessor head `ac9f17d16f44825211547bce44a2658c06c275b3`:

```text
node --test tests/affiliate-friday-referral.test.mjs
ℹ tests 24
ℹ pass 24
ℹ fail 0
ℹ skipped 0

NODE_PATH=/workspace/revitalizedacademy/node_modules node --test tests/affiliate-friday-referral.test.mjs tests/affiliate-friday-office.test.mjs tests/staff-session-runtime.cjs tests/payments-v1.test.mjs
ℹ tests 53
ℹ pass 53
ℹ fail 0
ℹ skipped 0
```

The exact reported bio link text was not relayed into this task.

### Route A and Route B readiness

The existing Route A local test preflight completed and the historical comparison stopped at proxy CONNECT. The historical target gives no patched acceptance. Route A and Route B cannot be certified one-pass until there is a verified immutable patched preview and preview-only binding, a private generated-link fixture mapping for all ten identities, and the case-specific server diagnostic needed by the matrix. Existing procedure and evidence capture fields are recorded in the predecessor packs. [Staged routes](round9-r9-9-referral-hosted.md)

## Part C. Production release package

Proof gate: the release executes in this handoff ONLY when ALL THREE stand in the record.

1. Every failure-mode re-test PASS with the quoted hosted visitor outcome and log entry for each mode.
2. Every real advocate's generated link verified end to end in preview with zero failures, or every failure named and evidenced outside the release contents.
3. Valid-referral regression standing with Round 9's results reproduced, or the delta named and justified as an improvement.

Item 3 passed locally. Items 1 and 2 remain open. The package retains the independent locked-overlay artifact check recorded by R10-3. The standing authorization is dated November 29, 2026 at 6:14 PM CT.

1. Capture the current project pointer, timestamp, site configuration and binding, lock status, candidate source provenance and manifests. Current readback: site `ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06`, published deploy `6b08f18e7db6bef5873e5d1e`, `state=ready`, `context=production`, `locked=true`, `commit_ref=null`, `has_source_zip=false`, published `2026-11-27T03:02:06.229Z`. Referral function digest `6ceb229b34f295c279681fd0945ccf443f462d4ddda1fc5c51d8eecc1b94f123`. The deploy metadata has 15 functions, 19 routes and three schedules.
2. Obtain the exact locked static bytes and matching function bundles or canonical release archive. The PR #92 preview has 15 function names but zero matching production function digests. Netlify's deploy metadata readback provides IDs and digests. The complete archived bytes and matching function bundles remain unverified.
3. Assemble the immutable, unpublished referral-only overlay from the exact artifact using the `affiliate-friday-referral` handler at `5b0ecdd8890f705d13afdcaf2ea6b530e7be9c35`. Include `affiliate-friday-office` only if that separate candidate passes its own gate and a combined release is chosen. Preserve all other function digests, static bytes, settings, bindings, routes, redirects, headers and schedules.
4. Export the baseline and candidate byte-hash manifests under the existing format and run `node scripts/compare-round6-office-release.cjs baseline.json candidate.json referral`. Use `office-and-referral` only under the previous step's condition. Separately record effective redirects, headers and bindings. Capture both manifest hashes and immutable IDs. The seven synthetic comparator cases below passed. The actual overlay and comparator inputs remain open.
5. After all three proofs and the actual artifact comparison pass, re-read the production pointer and lock. Stop on drift. Publish the exact compared ready artifact and independently verify its pointer, lock, origin, deployed digest, deployment bindings, and before/after IDs and timestamps. Preserve the effective settings capture with the record.
6. Record the safe production result from the deployed artifact and its existing logs, including request IDs for correlated ordinary traffic. Verify the first valid real click by observation. If a valid-pattern production click cannot be proven without polluting a real advocate's record, retain that observation as the named remainder.
7. Keep `6b08f18e7db6bef5873e5d1e` as the release owner's rollback reference. For a previously published candidate with a regression, record the rejected artifact, reason, timestamp, restored pointer and lock, with the approved smoke evidence. A candidate that fails before publication leaves the prior pointer current.

[Current production deploy](https://app.netlify.com/projects/revitalizedacademy/deploys/6b08f18e7db6bef5873e5d1e) [Manifest format](round6-r6-1-office-release-package.md#ordered-preparation) [Comparator](../scripts/compare-round6-office-release.cjs)

```text
default office: accepted
referral only: accepted
Metadata and static byte-hash comparison passed for 6b08f18e7db6bef5873e5d1e and bbbbbbbbbbbbbbbbbbbbbbbb
One changed function digest (affiliate-friday-referral), with unchanged routes, schedules and static bytes
combined: accepted
unrelated digest: rejected
missing intended digest: rejected
static byte difference: rejected
unknown change set: rejected
synthetic comparison cases 7/7 passed
```

## Blocker register

```text
Referral hosted visitor and function-log proof; R11-3; it is a hosted proof run awaiting the allowlist step
Exact patched preview and private generated-link inputs; R11-3; the approved host serves the PR #92 predecessor, no isolated patched deployment with verified preview-only binding and all ten authorized Share Center fixture mappings was established, and zero of ten hosted link cases are verified
Referral membership-state rejection diagnostics; R11-3; preview routine metadata confirms revoked, suspended and pending share the same generic 42501 referral_unavailable, and a private state-specific diagnostic contract is absent
Exact locked production overlay comparison; R11-3; the locked deploy has no source ZIP or commit ref, matching static bytes and function archives were unavailable, and no immutable candidate could be compared
```
