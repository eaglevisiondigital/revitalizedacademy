# Verification for the external-payment change

[Five-step TEST report](README.md) · [Overlay SHA-256 values](checksums.txt) · [Database and screen evidence](complete.json)

The implementation commit is `fd5101e`, based on `ee33c9f` from PR #329. The changes use four forward migrations. No migration was applied to a remote database.

| Check | Result |
| --- | --- |
| `npm run test:backend` | 471 passed on disposable PostgreSQL 17, including 62 lifecycle tests. The final run included all four migrations. |
| `npm test` | 102 passed. The four relevant UI files were rerun after the final invitation copy change. |
| `node --test tests/enrollment-banner.cjs tests/program-enrollment-choices.cjs tests/production-client-lifecycle.cjs tests/portal-intake.cjs` | 56 passed, including error feedback, duplicate prevention, price disambiguation, sign-in priority and contact changes while an intake read is pending. |
| `npm run check:js` and `node tests/enrollment82.cjs` | 128 scripts passed syntax checks. Enrollment static checks passed. |
| `test:client-lifecycle`, `test:pricing-v2`, `test:portal` and `test:payments` | 28, 7, 27 and 41 passed respectively. Some suites overlap. |
| `test:office-recovery` | 104 passed. Two optional historical Office and staff onboarding tests skipped because the complete locked static snapshot was unavailable. |
| Deno | The original frozen check for the production delivery function and its 16 lifecycle tests passed. The full check and 78 Edge tests passed with the declaration substitution described below. |
| Signed-in UI | All five steps passed in the isolated run. The [permission checks](permissions.json) include two allowed reads and seven denials. A separate fully hosted run remains outstanding. |

The full frozen Deno suite could not load the JSR manifest for `@supabase/functions-js`. An external temporary import map redirected only `jsr:@supabase/functions-js/edge-runtime.d.ts` to the repository's `supabase/functions/_shared/runtime.d.ts`. The Deno configuration, lockfile and Edge sources are unchanged.

## Negative cases

- The price RPC resolves options under the existing contact and market permissions. Invalid, wrong-market and wrong-plan IDs fail. An ambiguous legacy request fails before any save. The regression switches from monthly to quarterly and back and compares both activation and membership snapshots.
- Fully paid terms override submitted charge fields. A positive charge embedded in fixed text or special conditions blocks the agreement. A revised unsigned contract invalidates the earlier hash. Later payments leave the signed terms intact. Processor link requests are denied even when local gateway controls are enabled.
- With the invitation selected, the assignment retains one in-app notification and creates one dedicated invitation job. With it cleared, the assignment retains the in-app notice and creates no invitation or generic ready email. A failed assignment leaves existing delivery rows unchanged. The tests distinguish pre-existing account notifications from agreement invitations.
- A missing MK4 installation yields an unavailable status. A missing target or inadequate permissions cannot expose a profile. The coach route validates the contact and never falls back to a different record on a malformed target.
