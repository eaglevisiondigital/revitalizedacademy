# Round 10 R10-3 referral verification and release package

The hosted acceptance remains open. The production release gate did not pass. Netlify reports published deploy `6b08f18e7db6bef5873e5d1e` as current and ready. The immutable deploy record reports a production context, a lock, 15 functions and a null source commit. The release package below records the process, source, and comparison checks. An exact locked production archive and a compared release artifact remain unverified. [Netlify project](https://app.netlify.com/projects/revitalizedacademy) · [Production deploy](https://app.netlify.com/projects/revitalizedacademy/deploys/6b08f18e7db6bef5873e5d1e)

## Part A. Round 9 evidence

GitHub reported draft PR #136, branch `rva-round9-r9-9`, head `5b0ecdd8890f705d13afdcaf2ea6b530e7be9c35`. The predecessor verified against PR #124 at `4c780069278bd3130d33d7883a6f0f4876ea73dd` and PR #92 at `af1070f8b969960141b0183fce98e1b403f8b9b2`. PR #129, at `5060f1901f3398a94e1c7ada8c00dc1a9df435aa`, carries the final register for R9-1 through R9-8 and explicitly places the R9-9 addendum in its own record. PR #131 resolved at `a1cfab8d0afcacf5270ee70d078bcdc62e78c643` for the related Office overlay path. [PR #136](https://github.com/eaglevisiondigital/revitalizedacademy/pull/136) · [Final Round 9 register](https://github.com/eaglevisiondigital/revitalizedacademy/blob/5060f1901f3398a94e1c7ada8c00dc1a9df435aa/docs/health-hope-live-h14/R9-FINAL-BLOCKER-REGISTER.md) · [Office release package](https://github.com/eaglevisiondigital/revitalizedacademy/blob/a1cfab8d0afcacf5270ee70d078bcdc62e78c643/docs/round9-r9-1-office-release.md)

The change is in the Netlify referral GET handler. Rejected clicks receive a safe destination and an empty `303` without an attribution cookie. The function logs `affiliate_referral_click_rejected` with the request ID, normalized destination, fixed reason, and upstream status when present. Round 9 verified the pre-fix JSON response locally, three invalid payload classes and the unexpected-key case at the database, the three membership-state denials, and the function execute grant denial. Its local click tests asserted the matched redirects and scrubbed log reasons. Zero of ten account-specific generated links had hosted proof. The deployed Share Center modules are absent from the tracked source of this line. [Round 9 referral evidence](round9-r9-9-referral-evidence.md) · [Round 9 staged sequence](round9-r9-9-referral-hosted.md)

Round 9 named the release path in this order:

> The release path for David's separate authorization is to put the verified referral handler bundle into the exact locked-deploy overlay when available, require preview proof, compare the full deployed artifact, and publish only that compared release. If it ships with the Office incident fix, include `affiliate-friday-referral` and `affiliate-friday-office` as the two explicit digest changes in the comparison. Preserve the other function bundles, static assets, redirects, headers and schedules. Retain the previous deploy ID and record both before and after pointers.

## Part B. Round 10 acceptance

The environment reported enforced restricted networking, `allowed_hosts=[]` and preset `package_managers`. The historical candidate's first request stopped at proxy CONNECT, with no origin response:

```text
curl: (56) CONNECT tunnel failed, response 403
origin_http=000 connect_http=403
```

Netlify reports the historical deploy `6b0c1f0ebd18819b88c1e767` as ready, sourced from PR #92 and commit `af1070f8b969960141b0183fce98e1b403f8b9b2`. Its build identity precedes the patched handler. The patched candidate, preview-only binding, and private Share Center fixture mapping remain unverified. The fixed handler requires the first-party production origin, site, and deploy context. A preview must have an isolated test configuration and verified preview target before anyone attempts an attribution test. [Historical deploy](https://app.netlify.com/projects/revitalizedacademy/deploys/6b0c1f0ebd18819b88c1e767)

The management lookup for Supabase project `ferlxtisjxdvkjkgkqiy` returned `NotFoundException: Project not found`. The project URL lookup and SQL connector succeeded against that project reference. Read-only database metadata returned `anon_can_execute=false`, `authenticated_can_execute=false`, and `service_role_can_execute=true` for `public.affiliate_referral_touch(p_data jsonb)`. Reading the routine metadata established that the eligibility filter precedes the missing-row check. That check emits `42501: referral_unavailable` with no state-specific reason. Revoked, suspended and pending cannot be distinguished in the handler from that response. A state-specific server log requires a server-side diagnostic contract that preserves the existing authority predicate. The patch's shared reason is insufficient for each of those hosted acceptance rows.

The following values were asserted by the local tests on the verified patched source. Each rejection assertion includes an empty `303` body and no attribution cookie. The `reason` values below are assertions against intercepted local `console.warn` calls. The database error values are Round 9 records. Each Round 10 hosted visitor outcome and matching hosted log is unverified.

| Case | Round 9 database record | Round 10 local redirect | Round 10 local reason assertion |
| --- | --- | --- | --- |
| Wrong-format code | `22023: referral_unavailable` | `/consult.html` | `invalid_code_format` |
| Revoked fixture | `42501: referral_unavailable` | `/consult.html` | `rpc_role_or_authority_rejected` |
| Suspended fixture | `42501: referral_unavailable` | `/health-hope-live` | `rpc_role_or_authority_rejected` |
| Pending fixture | `42501: referral_unavailable` | `/` | `rpc_role_or_authority_rejected` |
| Unrecognized destination | `22023: referral_unavailable` | `/` | `unsupported_destination` |
| Malformed next hash | `22023: referral_unavailable` | `/consult.html` | `rpc_payload_rejected` |
| Non-service-role caller | `42501: permission denied for function affiliate_referral_touch` | `/consult.html` | `rpc_execute_permission_denied` |

The valid-referral regression passed locally with Round 9's counts. The tests exercise issued and retained first touches, all three allowlisted destinations, scrubbed negative logs, and the signed Vitality start proxy using local fixtures. Each known-invalid browser link redirects without setting a referral cookie. No live touch was attributed to a real person. Preview account-specific generated links verified end to end: **0 of 10**. The exact failing bio link text was unavailable in this task.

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

## Part C. Ordered production release package

1. Confirm the complete proof gate in this round's record. It requires every failure-mode re-test to pass with quoted hosted visitor and log evidence, every real advocate's generated link verified in preview with zero failures or evidence that any named failure falls outside the release, and the valid-referral regression reproduced or a justified improvement documented. The local regression is verified. The two hosted components remain outstanding. Retain a redacted per-case record, with matching request IDs, and a private per-account proof record that omits live links from shared artifacts.
2. Capture the current Netlify project pointer, timestamp, source identifier when available, effective site configuration, lock state, and manifest ID. The observed pointer is `6b08f18e7db6bef5873e5d1e`. The observed current handler digest is `6ceb229b34f295c279681fd0945ccf443f462d4ddda1fc5c51d8eecc1b94f123`. Confirm the pointer again immediately before publication and stop on drift. Obtain the exact locked static bytes and function bundles or an equivalent canonical release archive.
3. Build an unpublished immutable overlay from those exact artifacts. The referral-only candidate ships the `affiliate-friday-referral` handler from `5b0ecdd8890f705d13afdcaf2ea6b530e7be9c35`. Its tests and release documentation are evidence outside the runtime overlay. If the separately accepted Office candidate is combined, its handler is the only additional permitted bundle change. Keep the existing static bytes, all other bundles, routes, deploy bindings, redirects, headers and schedules.
4. Export the deployed manifest of each artifact in the [existing release manifest format](round6-r6-1-office-release-package.md#ordered-preparation). Run `node scripts/compare-round6-office-release.cjs baseline.json candidate.json referral`. For a combined release use `office-and-referral`, conditioned on separate Office acceptance. Capture complete manifest hashes and IDs, comparator output, and separate effective redirect, header and environment binding evidence. Compare the hashes of complete deployed static bytes, every runtime function bundle, and the normalized route and schedule definitions before approval.
5. After the proof and artifact gates pass, re-check the published pointer and publish the exact compared, ready artifact under the recorded November 29 18:14 CST authorization. Record the before and after deploy IDs, lock, timestamp, candidate digest, and production origin. Re-read the pointer and release record independently. Verify synthetic-pattern rejections with their request IDs and redacted logs. Prove positive behavior with deployed source, release and log records and observation of the first real advocate click. If a valid-pattern production click cannot be proven without polluting a real advocate's record, record that exact limitation and leave observation as the named remainder.
6. Preserve the prior release ID, `6b08f18e7db6bef5873e5d1e`, as the authorized release owner's restoration reference. If restoration is used after a published regression, record the rejected artifact, restoration reason and timestamp, restored pointer and lock, and repeated synthetic rejection check. A failed unpublished candidate leaves the before pointer current.

The manifest comparator passed the Office-only default, referral-only and combined cases with synthetic manifests. It rejected an unrelated function digest, a missing intended referral digest change, a static-byte difference and an unknown change set. No actual release artifact comparison, production traffic or production mutation took place in this handoff.

## Blocker register

```text
Referral hosted visitor and function-log proof; R10-3; it is a hosted proof run awaiting the allowlist step
Exact patched preview and private generated-link inputs; R10-3; the approved host serves the PR #92 predecessor, the patched handler's safe preview binding and private Share Center fixture mapping remain unverified, and zero of ten end-to-end preview link cases have acceptance evidence
Referral membership-state rejection diagnostics; R10-3; the current preview routine provides the same 42501 referral_unavailable for the three inactive states with no state metadata, so the handler cannot record per-state reasons without a server-side diagnostic contract
Exact locked production overlay comparison; R10-3; complete locked static bytes and matching function bundles or a canonical release archive remain unverified, and there is no compared immutable release artifact
```
