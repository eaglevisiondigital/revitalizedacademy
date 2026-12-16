# TEST plan verification

Use only the isolated Supabase project `ferlxtisjxdvkjkgkqiy` and [PR 382](https://deploy-preview-382--revitalizedacademy.netlify.app/portal/). The [review record](../../../docs/engineering/personalized-plans/README.md) describes the retained synthetic fixtures.

## Database checks

The hosted regression runs in a single transaction. Begin with `BEGIN` and set the following transaction-local settings to the five TEST Auth UUIDs through the private test runner. Use `SET LOCAL rva.member = '<fixture UUID>'` and the equivalent for each setting. Append [verify.sql](verify.sql) in the same request. The file ends with a rollback.

| Setting | Synthetic fixture |
|---|---|
| `rva.member` | A, owner of the two active TEST 382 plans |
| `rva.second` | B, separately entitled member with no assigned plans |
| `rva.coach` | A’s active assigned coach |
| `rva.other` | B’s coach, unassigned to A |
| `rva.owner` | Active owner with People access to all clients |

The preflight requires synthetic addresses. The assertions run under the authenticated database role. The test checks plan progress, access from a second account, direct writes, duplicate receipts, staff scope, invalid items and stale edits. It never resets passwords, sends email or commits staff changes.

To repeat the all-client admin case, run the full transaction a second time with `SET LOCAL rva.test_admin = 'yes'` after `BEGIN` and before the script. This temporarily narrows the synthetic owner to an admin. It requires all-client scope, no individual overrides and no extra admin grants. The script rolls the role and test writes back together. Afterward confirm the synthetic actor still has the owner role in both `staff_access` and `staff_directory`, and the original plan is still active.

## Signed-in browser check still pending

[Browser check](browser.cjs) is an opt-in read-back for the retained fixtures. It needs Chromium, playwright-core, a private absolute output path that does not yet exist in `RVA_PLANS_PROOF_DIR`, and the deployed SHA in `RVA_PLANS_COMMIT`. Provide each synthetic member’s expected Auth UUID and one-time email token hash as private inputs `RVA_PLANS_A_USER`, `RVA_PLANS_A_OTP`, `RVA_PLANS_B_USER`, `RVA_PLANS_B_OTP`. Use existing TEST fixture tooling to generate one-use verification links without sending mail. Never put links or hashes in source, screenshots, logs or the PR.

Run `node --test scripts/staging/personalized-plans/browser.cjs` from a trusted runner with access to the PR origin. Each browser context verifies the project, environment, synthetic mode and identity. A should see one completed workout and the assigned meal on December 16. B should see neither. This reader avoids logging duplicates.

For full UI acceptance, use fresh synthetic fixtures with active memberships, workout entitlements and distinct assigned coaches. Create both plans in the contact drawer, sign in as A, choose Start Workout and Mark complete, log the recipe with Add to Diary, and reload both screens. Sign in separately as B and verify A’s plans remain unavailable. Capture the signed-in states and compare them with the database checks. Also repeat the staff flow as an admin with existing all-client scope.

## Coach workout regression

Use only the non-default TEST project above. See [the TEST evidence](../../../docs/engineering/personalized-plans/workout-access/README.md). The SQL file requires an active synthetic Intensive client and a group-only control (both synthetic Auth addresses matching `rva-workout-%@example.invalid`), one active assigned coach for both and a second unrelated coach. Start a transaction, provide `SET LOCAL rva.coach` and `rva.other` with the two Auth IDs plus `rva.target` and `rva.control` with the two contact IDs, then append [coach-access.sql](coach-access.sql) in the same request. It ends in rollback.

Run `node --test scripts/staging/personalized-plans/coach-browser.cjs` using the existing one-use TEST Auth workflow. Provide `RVA_PLANS_COMMIT` from the verified deploy, a fresh absolute `RVA_PLANS_PROOF_DIR`, `RVA_PLANS_CONTACT`, `RVA_PLANS_NO_PLAN` and the two coach pairs `RVA_PLANS_COACH_USER` / `RVA_PLANS_COACH_OTP` and `RVA_PLANS_OTHER_USER` / `RVA_PLANS_OTHER_OTP`. Both contacts must use synthetic addresses. Keep token hashes out of logs and files. For a save proof start with a fresh client with no existing plan. A retry with the same runner-created plan only reopens the record. The runner checks both sets of RPCs and refuses to replace an existing unrelated plan. Omit `RVA_PLANS_ORIGIN` for the hosted #382 check. Only the diagnostic mode accepts `http://127.0.0.1:3098` with explicit local configuration, the same TEST backend, synthetic mode and a matching preview build receipt. It records `hosted: false`.
