# Round 10 Founder Roadmap restoration preparation

## Scope from Round 9

[PR #134](https://github.com/eaglevisiondigital/revitalizedacademy/pull/134) is a draft and both its pull ref and `codex/rva-round9-r9-5` resolve to `0c7d8f89cff8621202975b23599f94ec99b58619`. The [Round 9 final register](https://github.com/eaglevisiondigital/revitalizedacademy/blob/5060f1901f3398a94e1c7ada8c00dc1a9df435aa/docs/health-hope-live-h14/R9-FINAL-BLOCKER-REGISTER.md) records the restoration commission and distinguishes the missing Founder proof inputs from the hosted connection. This branch is based on the PR #134 head.

The four operative scope paragraphs below are verbatim from the [R9-5 restoration build package](https://github.com/eaglevisiondigital/revitalizedacademy/blob/0c7d8f89cff8621202975b23599f94ec99b58619/docs/health-hope-live/R9-5-FOUNDER-RESTORATION-BUILD.md#what-build-commissions).

> 1. Create `codex/rva-founder-roadmap-restoration` from the final R9-5 evidence head. Obtain the exact deployed staff review source and the corresponding RPC migration as build inputs. Record their provenance and preserve every historical grant and audit event. Create a forward migration through `supabase migration new founder_roadmap_review_restoration`.
> 2. Add an exact, append-only restoration issuance operation for a saved report version with the two supported permissions, saved-document read and cited feedback. Reuse the idempotent Owner issuance/revocation patterns in `public.roadmap_b4` → `private.roadmap_b4_saved_read_owner_api` and the existing saved, exact-document, and V3 scope checks. Keep the capability held by default and enforce it for an exact approved restoration scope. The general review setting and permission boundaries stay in their current state. At issue and before every protected operation require current verified Auth session, current consent, exact subject and immutable report/version/hash binding, and a finite prospective expiry. Require a fresh AAL2 Owner session for issuance and revocation. Persist one independent authorization reference, one source consent reference, the approver session and the unique request key in the guarded write path. Equal retries preserve the original outcome. Changed retries, overlap, expired requests, and revoked grants fail closed.
> 3. On preview `ferlxtisjxdvkjkgkqiy`, stage two synthetic reviewer accounts and one independent synthetic Owner, a synthetic source and published saved revision, synthetic consent authorizations, and an immutable hosted build from the resulting candidate. Verify fresh authenticator enrollment, successful open and valid cited-feedback save, cross-account and wrong-document denial, session switching, revocation, and expiry immediately before and at the supplied boundary. Exercise expiry while waiting on a lock and a changed-payload retry. Capture the read-back of grant counts, expiry, request status and role-only evidence. Keep the general review settings and content source decision outside the build.
> 4. Open a draft PR. Prepare a separate production issuance request with private inputs for the exact two approved historical reviewer roles and any approved subjects within those roles. For each authorized scope require `report_id`, `version_id`, `document_hash`, `source_fingerprint`, `source_authorization_reference`, the approved reviewer ID, new grant ID, and a finite explicitly approved `expires_at`. Use `authorization_reference`, an independent Owner's fresh authenticated session, and a new `request_id`. Keep the private key, session and account bindings out of the repository and chat. The release package must verify exact payload and read-back before asking for production authorization.

> **Effect.** `BUILD` starts source and isolated preview work. Potential restoration covers the two historical Founder reviewer roles only for the saved versions and consent actually authorized. A later issuance opens at its transaction-verified start and ends at its exact authorized `expires_at`. No new production expiry has been approved or created. The preview proof uses its own configured expiry and has no bearing on production access.

## Ordered preflight and observed output

1. Resolve PR #134, its branch ref, the PR #129 final register, and the archived review commit before using any source. The two PR #134 refs matched. PR #129 resolved to `5060f1901f3398a94e1c7ada8c00dc1a9df435aa`. The archive resolved to `c93d1ae0bfee91399e289255f61ca38ee937b522` on `codex/roadmap-review-renewal-authority`.
2. Inspect Netlify deploy `6b08f18e7db6bef5873e5d1e` on site `ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06` and fetch the immutable portal document before accepting a source match. Deploy metadata returned `ready`, `locked=true`, `context=production`, and `commit_ref=null`. The document fetch ended at the proxy. [PR #92](https://github.com/eaglevisiondigital/revitalizedacademy/pull/92) at `af1070f8b969960141b0183fce98e1b403f8b9b2` documents the missing source ZIP and function inventory parity. The [R9-5 proof record](R9-5-AAL2-PROOF.md#staging-result) identifies that preview source and its missing protected saved-review module. The archived module starts only on the production project and canonical production origin. Neither the deployed document bytes nor the module bytes were obtained.
3. Locate corresponding RPC history without returning ledger payloads or account data. The archived `supabase/environment-migrations/production/20261023012739_roadmap_saved_review_replacement_window.sql` hashes to `6fde455922a0c0bfd28cd1134b07fb50`, matching the single SQL statement on production ledger version `20261023023401`. The production ledger also returned later definitions for the public saved-review wrapper through version `20261101035957` and the Owner/V3 contexts through `20261114113308`. A read-only `pg_get_functiondef` fingerprint comparison returned seven matching definitions on production `voalfpxiyznnqfcqcymd` and preview `ferlxtisjxdvkjkgkqiy`.
4. Build the PR #134 baseline with the public manifest and explicit loopback-only local settings. Run the Content Library regression and JavaScript syntax check on that baseline. Run the saved-review regression separately from the archived checkout. The current branch has no saved-review file or manifest entry, and the local build confirms the gap. The archive result covers its own launcher, cited-feedback and expiry behavior.
5. Verify the preview boundary and the two inherited AAL2 alias reservations on project `ferlxtisjxdvkjkgkqiy`. The `auth.users` and verified TOTP counts were all zero for the two aliases. The scoped restoration needs its own verified synthetic reviewer, Owner and saved-document inputs on a matched candidate. The branch's standard preview config binds `bvooallokgfktssadsrv`. The approved preview fetch ended at the proxy before the portal could be checked.

```text
Netlify 6b08f18e7db6bef5873e5d1e: ready, locked=true, context=production, commit_ref=null
https://6b08f18e7db6bef5873e5d1e--revitalizedacademy.netlify.app/portal/ origin=000 connect=403
https://6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app/portal/ origin=000 connect=403
curl: (56) CONNECT tunnel failed, response 403
Preview inherited synthetic Auth aliases: matches=0 confirmed=0 enrolled=0
Local build: { files: 321, environment: 'local' }
Content Library heading: true
Saved-review module exists: false
node --test tests/portal-content-library.cjs: tests 1, pass 1, fail 0
npm run check:js: 81 JavaScript files pass syntax checks.
node --test tests/roadmap-saved-review-renewal.cjs (archived source): tests 6, pass 6, fail 0
```

| RPC definition checked | Matching production and preview definition MD5 |
| --- | --- |
| `public.roadmap_saved_review` | `14e4e0a2a61078a4d1dd10824631732f` |
| `public.roadmap_b4` | `13d40d207de8b399f6c77d9a490f2e04` |
| `private.roadmap_saved_review_api` | `8b00e55f47ecd0d901710d9b6780cccc` |
| `private.roadmap_saved_review_context` | `82b4799c5f14c12a860abaa1cb69561b` |
| `private.roadmap_alex_review_context` | `6450da8cd62c181323794ddb3c553c58` |
| `private.roadmap_v3_review_context` | `e47e3982b12d1b64d15fb581783f9e16` |
| `private.roadmap_b4_saved_read_owner_api` | `656e7c5d8acfa81c4f74a1b5d5a7e62b` |

**Dry-run stopping point.** Step 2 could identify the deployed artifact but could not obtain its exact staff-review bytes. Steps 3–5 are independent checks and ran. The historical renderer is a source reference only. The instruction to obtain exact deployed staff-review source is the first unmet construction input. Without it there is no reviewed forward migration, isolated candidate or candidate-specific preview acceptance to execute. The first would-be production mutation in a later, separately authorized release is applying that single reviewed forward restoration migration to `voalfpxiyznnqfcqcymd`. No migration, grant operation, Auth fixture write or deploy ran in this handoff.

## Verification and rollback requirements from the scope

These expected results are the acceptance checks for the construction package after the source is recovered and the isolated candidate exists.

| Surface | Input and expected evidence |
| --- | --- |
| Owner session and issuance | With the independent synthetic Owner, record fresh supported authenticator enrollment and the AAL2 assurance label with private enrollment material hidden. Issue once against the designated saved version, approved synthetics, consent, and expiry. Read back exactly the intended grant count, expiry, role and request status. Retry an identical request and verify the original outcome with zero additional grants. |
| Saved Roadmap read | Open the exact synthetic published saved version as its approved reviewer. Capture the title and protected read status. Confirm denial for the other synthetic account, a different document, and the prior session after account switching. Capture denial statuses and zero unrelated disclosures. |
| Cited feedback | Submit valid cited feedback for the same approved version and capture exactly one saved feedback row and request status. Confirm denial without current consent or with the wrong document or session. Capture zero extra feedback rows. |
| Expiry and retry | Record the prospective approved boundary, successful access immediately before it, denial at it, denial for an otherwise valid request expiring while blocked on a lock, and denial for a changed-payload retry. Verify protected browser state is cleared and grant/request counts show no extra rows. |
| Revocation | Use a fresh independent Owner AAL2 session to revoke the exact newly issued synthetic grant IDs. The reviewer must receive denial for both protected operations and the authorized audit path must retain historical and new audit events. |

For a failed issuance, confirm the transaction rolled back and the grant/request counts are unchanged. For reversal after successful authorized issuance, use the same `report_id`, `version_id`, `document_hash`, and exact new `grant_ids`, with a new revocation `request_id`, reason, and fresh independent Owner AAL2 session. Read back the reversal outcome, verify saved read and cited-feedback denial, and verify audit retention. Hold further issuance by disabling the rollout if the application requires rollback. Exact operator invocation remains pending with the unbuilt migration and candidate. [R9-5 rollback and risk](R9-5-FOUNDER-RESTORATION-BUILD.md#effect-rollback-risk-and-timing)

The Round 9 determination found immutable historical grants, no current authority for the expired scopes, and a held generic fresh-issuance path. Misbinding the version, reviewer, consent or deadline can expose protected content or accept misattributed feedback. A stale session can disclose cached data. Reuse the established checks with fresh verification and exact scope before enabling the new operation. [R9-5 determination](R9-5-VERIFICATION.md#renewal-jobs-and-protective-checks)

## Commission and register rows

The restoration build executes ONLY on David's commissioning word. Send `BUILD` to DT in chat to commission the scoped build above. R9-5's work order authorizes source work, isolated preview proof and a draft PR. Production release and exact grant issuance require separate authorization. The commissioning word remains outstanding, and the source and staging findings below independently prevent a one-pass package.

```text
Founder Roadmap restoration build commission; David; send BUILD to DT in chat to commission the scoped build below
Founder restoration source and candidate staging; R10-2; the locked production deploy has no Git commit ref or source ZIP, exact immutable staff-review bytes were unreachable at CONNECT 403, and the inherited and historical sources cannot establish the active staff-review entry. The exact source is required before the forward migration, isolated matched candidate, and synthetic restoration proof can be staged.
```
