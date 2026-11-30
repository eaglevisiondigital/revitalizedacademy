# Round 10 Advocate Office release procedure

The production pointer and previous deploy reference are `6b08f18e7db6bef5873e5d1e` on site `ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06`. Netlify returned ready and locked, `has_source_zip: false` and `commit_ref: null`. The staged procedure has two unresolved gates: an exact unpublished release artifact and the full hosted acceptance. [Round 10 evidence](round10-r10-5-office-evidence.md)

## Preparation and parity

1. Read the [project pointer](https://app.netlify.com/projects/revitalizedacademy) and [immutable production deploy](https://app.netlify.com/projects/revitalizedacademy/deploys/6b08f18e7db6bef5873e5d1e). Record UTC, pointer, site ID, origin, status and lock in `r10-5-production-before`. A moved pointer requires the new baseline to be established and verified.
2. Obtain the locked deploy's full static manifest and bytes, including the deployed Office modules, and all immutable function bundles or a canonical archive that reproduces their deployed hashes. Preserve the effective headers and redirects and deployment settings. Replace only `netlify/functions/affiliate-friday-office.mjs` with the PR #92 implementation at `af1070f8b969960141b0183fce98e1b403f8b9b2`. The other 14 bundles, 19 function route entries, three schedules and all static bytes must match the production baseline.
3. Verify an immutable, unpublished, ready candidate and read back its production runtime configuration without exposing credentials. Build the [comparison manifests](round6-r6-1-office-release-package.md#ordered-preparation) from both immutable artifacts. Run `node scripts/compare-round6-office-release.cjs baseline.json candidate.json`. Record both deploy IDs, the command output, archived inputs, and independent read-back of effective headers and redirects in `r10-5-release-parity`. Require one changed Office digest and exact parity everywhere else.

## Release gate and verification

4. Require a full same-round hosted PASS from [Route A](round10-r10-5-office-route-a.md) or [Route B](round10-r10-5-office-route-b.md), alongside the passing artifact comparison. Attach the acceptance record. Read the production pointer and lock immediately before publishing the exact compared candidate under the standing incident authorization.
5. Capture UTC, new deploy ID, previous deploy ID, lock, origin and production binding in `r10-5-production-after`. Read the pointer again. Collect both approved production pattern results with redacted Office render, session status and matched request ID. Use the existing read-only grant proof for migration `20261129005439`. The grant holders' own sign-in stays their action.
6. Keep `6b08f18e7db6bef5873e5d1e` as the captured previous deploy ID for rollback. If a published regression requires owner rollback, record the trigger, rejected candidate ID, restored pointer, lock, timestamps and repeated smoke outcome. If verification stops while the candidate is unpublished, confirm the baseline is still current.

## Root-cause evidence

The predecessor records link an uncached production Office session HTTP 403 to the Office function operation. The production log does not identify the historical predicate that rejected complete records. The replacement forwards the signed-in session to the database Office operation and preserves authorization denials as HTTP 403. Repository `portal/portal-staff-onboarding.js` calls `my_staff_agreements` and filters required agreements for NDA gating. Confirmation of the exact deployed text source and historical reject predicate requires the locked deployed bytes or equivalent production evidence. [Round 4 evidence](round4-r4-1-office-release-stage.md#root-cause-evidence)
