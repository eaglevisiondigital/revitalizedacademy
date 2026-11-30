# Round 11 Founder Roadmap restoration re-verification

[Commission and execution record](R11-2-FOUNDER-RESTORATION-COMMISSION-EXECUTION.md) records the subsequent commissioning word and current disposition. The re-verification below describes the state at the original Round 11 close.

## Predecessor and exact scope

GitHub's pull ref for [PR #141](https://github.com/eaglevisiondigital/revitalizedacademy/pull/141) and its branch `codex/rva-founder-roadmap-restoration` both resolved to `ce2c40e9cb822ae8d9b3cd19d5e9754394054bf7`. The R10-2 record states: “Without it there is no reviewed forward migration, isolated candidate or candidate-specific preview acceptance to execute.” The PR body corroborates that the exact deployed staff-review source is still required. The Round 11 bundle describes a prepared, one-pass package. The committed record documents a previously specified scope and an unmet construction input. [R10-2 preparation record](https://github.com/eaglevisiondigital/revitalizedacademy/blob/ce2c40e9cb822ae8d9b3cd19d5e9754394054bf7/docs/health-hope-live/R10-2-FOUNDER-RESTORATION-PREPARATION.md#ordered-preflight-and-observed-output)

The primary records used independently of R11-1 were R10-2, R9-5, the R10-1 establishment and the R10-8 register. PR #134 and `codex/rva-round9-r9-5` resolved to `0c7d8f89cff8621202975b23599f94ec99b58619`. PR #139 and `rva-round10-r10-1` resolved to `9918de75bdb0f6d00aff3e18a0c33d86953a664d`. PR #146 resolved to `8e5e498056621ba0508f29a9d5ff4444aac9b12e`. PR #92 resolved to `af1070f8b969960141b0183fce98e1b403f8b9b2`. The historical renderer ref `codex/roadmap-review-renewal-authority` resolved to `c93d1ae0bfee91399e289255f61ca38ee937b522`. [R10-1 Founder establishment](https://github.com/eaglevisiondigital/revitalizedacademy/blob/9918de75bdb0f6d00aff3e18a0c33d86953a664d/docs/RVA_ROUND10_R10-1_ESTABLISHMENT.md) · [R10-8 final register](https://github.com/eaglevisiondigital/revitalizedacademy/blob/8e5e498056621ba0508f29a9d5ff4444aac9b12e/docs/health-hope-live-h14/R10-FINAL-BLOCKER-REGISTER.md)

R10-2 quotes these scope and effect statements verbatim from the R9-5 work order.

> 1. Create `codex/rva-founder-roadmap-restoration` from the final R9-5 evidence head. Obtain the exact deployed staff review source and the corresponding RPC migration as build inputs. Record their provenance and preserve every historical grant and audit event. Create a forward migration through `supabase migration new founder_roadmap_review_restoration`.
> 2. Add an exact, append-only restoration issuance operation for a saved report version with the two supported permissions, saved-document read and cited feedback. Reuse the idempotent Owner issuance/revocation patterns in `public.roadmap_b4` → `private.roadmap_b4_saved_read_owner_api` and the existing saved, exact-document, and V3 scope checks. Keep the capability held by default and enforce it for an exact approved restoration scope. The general review setting and permission boundaries stay in their current state. At issue and before every protected operation require current verified Auth session, current consent, exact subject and immutable report/version/hash binding, and a finite prospective expiry. Require a fresh AAL2 Owner session for issuance and revocation. Persist one independent authorization reference, one source consent reference, the approver session and the unique request key in the guarded write path. Equal retries preserve the original outcome. Changed retries, overlap, expired requests, and revoked grants fail closed.
> 3. On preview `ferlxtisjxdvkjkgkqiy`, stage two synthetic reviewer accounts and one independent synthetic Owner, a synthetic source and published saved revision, synthetic consent authorizations, and an immutable hosted build from the resulting candidate. Verify fresh authenticator enrollment, successful open and valid cited-feedback save, cross-account and wrong-document denial, session switching, revocation, and expiry immediately before and at the supplied boundary. Exercise expiry while waiting on a lock and a changed-payload retry. Capture the read-back of grant counts, expiry, request status and role-only evidence. Keep the general review settings and content source decision outside the build.
> 4. Open a draft PR. Prepare a separate production issuance request with private inputs for the exact two approved historical reviewer roles and any approved subjects within those roles. For each authorized scope require `report_id`, `version_id`, `document_hash`, `source_fingerprint`, `source_authorization_reference`, the approved reviewer ID, new grant ID, and a finite explicitly approved `expires_at`. Use `authorization_reference`, an independent Owner's fresh authenticated session, and a new `request_id`. Keep the private key, session and account bindings out of the repository and chat. The release package must verify exact payload and read-back before asking for production authorization.

> **Effect.** `BUILD` starts source and isolated preview work. Potential restoration covers the two historical Founder reviewer roles only for the saved versions and consent actually authorized. A later issuance opens at its transaction-verified start and ends at its exact authorized `expires_at`. No new production expiry has been approved or created. The preview proof uses its own configured expiry and has no bearing on production access.

[Full R9-5 work order](https://github.com/eaglevisiondigital/revitalizedacademy/blob/0c7d8f89cff8621202975b23599f94ec99b58619/docs/health-hope-live/R9-5-FOUNDER-RESTORATION-BUILD.md#what-build-commissions)

R10-2 carried this gap verbatim.

> Founder restoration source and candidate staging; R10-2; the locked production deploy has no Git commit ref or source ZIP, exact immutable staff-review bytes were unreachable at CONNECT 403, and the inherited and historical sources cannot establish the active staff-review entry. The exact source is required before the forward migration, isolated matched candidate, and synthetic restoration proof can be staged.

## Ordered dry run and observed output

1. Resolved the predecessor refs above. Read the managed environment state at opening. The current enforced policy reported `mode=restricted`, `allowed_hosts=[]` and `presets=["package_managers"]`.
2. Inspected Netlify deploy `6b08f18e7db6bef5873e5d1e` on site `ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06`. The connector returned `state=ready`, `locked=true`, `context=production`, `commit_ref=null` and `has_source_zip=false`. The immutable production portal read stopped at CONNECT 403. The connector supplied deployment metadata. The exact active portal and saved-review module bytes remain unresolved.
3. Rechecked RPC provenance using metadata-only SQL on `voalfpxiyznnqfcqcymd` and `ferlxtisjxdvkjkgkqiy`. The archive SQL at `supabase/environment-migrations/production/20261023012739_roadmap_saved_review_replacement_window.sql` matched the single statement on ledger version `20261023023401` with MD5 `6fde455922a0c0bfd28cd1134b07fb50`. Later ledger versions `20261101035957` and `20261114113308` were present. Both catalogs returned the same seven RPC fingerprints below.
4. Checked out the PR #141 branch head and built the public manifest with explicit loopback-only, synthetic settings. Ran the Content Library and JavaScript checks. Ran the saved-review regression in the historical renderer's own worktree. The inherited branch has no saved-review module or public manifest entry. The archived module at `portal/portal-roadmap-saved-review.js:111` starts only on the production project and canonical production origin. Its local tests establish archive behavior.
5. Read back the two inherited synthetic Auth alias reservations on preview project `ferlxtisjxdvkjkgkqiy`. The query returned `matches=0 confirmed=0 enrolled=0`. The current standard preview config instead binds `bvooallokgfktssadsrv`. Netlify deploy `6b0c1f0ebd18819b88c1e767` reported `state=ready`, `context=deploy-preview` and `commit_ref=af1070f8b969960141b0183fce98e1b403f8b9b2`. That Git tree has a Content Library panel heading and Programs shortcut, and lacks the required top-level Content Library tab and protected saved-review module. All approved preview portal probes and the preview Auth health probe stopped at the proxy.

```text
https://6b08f18e7db6bef5873e5d1e--revitalizedacademy.netlify.app/portal/ origin=000 connect=403
https://6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app/portal/ origin=000 connect=403
https://6b0c1db9d084eddf86eb6790--revitalizedacademy.netlify.app/portal/ origin=000 connect=403
https://deploy-preview-81--revitalizedacademy.netlify.app/portal/ origin=000 connect=403
https://ferlxtisjxdvkjkgkqiy.supabase.co/auth/v1/health origin=000 connect=403
curl: (56) CONNECT tunnel failed, response 403
Content Library regression: tests 1, pass 1, fail 0
81 JavaScript files pass syntax checks.
Local build: { files: 321, environment: 'local' }
contentLibraryHeading: true, savedReviewFile: false, savedReviewManifest: false
Archived saved-review regression: tests 6, pass 6, fail 0
```

| RPC | Matching definition MD5 |
| --- | --- |
| `private.roadmap_alex_review_context` | `6450da8cd62c181323794ddb3c553c58` |
| `private.roadmap_b4_saved_read_owner_api` | `656e7c5d8acfa81c4f74a1b5d5a7e62b` |
| `private.roadmap_saved_review_api` | `8b00e55f47ecd0d901710d9b6780cccc` |
| `private.roadmap_saved_review_context` | `82b4799c5f14c12a860abaa1cb69561b` |
| `private.roadmap_v3_review_context` | `e47e3982b12d1b64d15fb581783f9e16` |
| `public.roadmap_b4` | `13d40d207de8b399f6c77d9a490f2e04` |
| `public.roadmap_saved_review` | `14e4e0a2a61078a4d1dd10824631732f` |

The first production-related inspection was the read-only artifact check in step 2. The recorded production execution boundary is **apply the single reviewed forward Founder restoration migration to `voalfpxiyznnqfcqcymd`**. That is the first would-be production mutation in a separately authorized release. Preview route staging reaches the initial immutable `GET /portal/` and then lacks the exact matched candidate and usable synthetic inputs. No migration, grant, Auth fixture mutation, or deploy was executed.

## One-pass disposition, verification and rollback

| One-pass criterion | Re-verification |
| --- | --- |
| Implemented mechanism and test evidence | The archive and deployed RPC provenance match the references above. The inherited branch and its local build lack the active renderer. The new forward migration and append-only issuance mechanism remain unbuilt. |
| Ordered execution without construction | The commissioned action in the predecessor is a work order with construction steps. The independent preflight ran as far as its existing inputs permitted. |
| Exact inputs | Verified predecessor refs, deployment metadata and corresponding RPCs are named above. The exact active staff-review bytes, matched immutable candidate, two synthetic reviewers, independent synthetic Owner, saved revision and synthetic consent authorization are outstanding. |
| Verification and rollback | The predecessor lists per-surface outcomes and rollback evidence. The exact operator invocation still depends on the forward migration and candidate. |

R10-2's verification covers the fresh AAL2 Owner session and exact grant count, expiry, role and request read-back, including unchanged counts on identical retry. It requires the exact reviewer and saved revision to open, with session changes and out-of-scope access denied. It requires exactly one valid cited-feedback row and zero extra rows, denial at the expiry boundary and on changed retry, and denial after precise Owner revocation while audit events remain in place. These are expected acceptance results for a future isolated candidate. The executed baselines above cover the historical renderer and local Content Library only. [R10-2 per-surface criteria](https://github.com/eaglevisiondigital/revitalizedacademy/blob/ce2c40e9cb822ae8d9b3cd19d5e9754394054bf7/docs/health-hope-live/R10-2-FOUNDER-RESTORATION-PREPARATION.md#verification-and-rollback-requirements-from-the-scope)

The predecessor requires atomic rollback and unchanged grant/request counts on failure. Reversing a successful issuance requires the same report, version, document hash and exact new grant IDs, a new revocation request and reason, and a fresh independent Owner AAL2 session. Read back the reversal, both protected-operation denials and audit retention. Disable the rollout to hold further issuance if application rollback is required. The recorded risks are version, reviewer, consent or expiry misbinding, private content visible after stale or switched sessions, and unrelated Owner authority enabled by an overly broad rollout. [R9-5 rollback and risk](https://github.com/eaglevisiondigital/revitalizedacademy/blob/0c7d8f89cff8621202975b23599f94ec99b58619/docs/health-hope-live/R9-5-FOUNDER-RESTORATION-BUILD.md#effect-rollback-risk-and-timing)

The historical grants expired November 13 at 5:00 PM CT. Nothing changes Monday, November 30 at noon CT. No extension is needed at noon. [R9-5 final consequence](https://github.com/eaglevisiondigital/revitalizedacademy/blob/0c7d8f89cff8621202975b23599f94ec99b58619/docs/health-hope-live/R9-5-VERIFICATION.md#final-consequence-statement)

## Commission and register

The restoration build executes ONLY on David's commissioning word. The recorded single action is to send `BUILD` to DT in chat to commission the R9-5 scoped restoration build. The predecessor authorizes source work, isolated preview proof and a draft PR on that word. It requires separate release and exact grant-issuance authorization. No commissioning word was relayed. The evidence leaves the package incomplete independently of that gate. [R10-2 commission](https://github.com/eaglevisiondigital/revitalizedacademy/blob/ce2c40e9cb822ae8d9b3cd19d5e9754394054bf7/docs/health-hope-live/R10-2-FOUNDER-RESTORATION-PREPARATION.md#commission-and-register-rows)

```text
Founder Roadmap restoration build commission; David; send BUILD to DT in chat to commission the scoped build below
Founder restoration source and candidate staging; R11-2; the locked production deploy has commit_ref=null and has_source_zip=false, its immutable portal GET returned origin=000 CONNECT 403, and neither the current branch nor the historical renderer establishes the exact active staff-review bytes required for the forward migration, matched isolated preview and synthetic restoration proof
```
