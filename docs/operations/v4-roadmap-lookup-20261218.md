# Roadmap assessment lookup · Preview and TEST

The [Roadmap page](../../member/roadmap/route.js) previously used only `get_my_client_roadmap()` to locate an assessment. The [enrolled questionnaire](../../supabase/environment-migrations/member-profile/20261214201050_member_health_questions.sql) can be complete without a linked free assessment. Each save advances its own revision. The [profile summary](../../supabase/environment-migrations/member-profile/20261214173540_member_profile_starting_score.sql) derives `roadmap_state` from workflow records. A fully answered enrolled questionnaire can therefore coexist with `not_started`.

## Preview behavior

In local and staging builds, a paid member whose overview lacks a completed assessment gets one additional self-scoped `member_health_questions('summary')` read. The page accepts an explicit completed workflow or both `profile_complete = true` and `roadmap_missing = false`. The fallback displays completion alone. It preserves the existing report and journeys without inventing a completion date, progress percentage or score. The original path for a completed workflow still uses the release-checked starting score. Production does not run the fallback.

## Private Founder input

The [TEST reader](../../scripts/backend/v4-roadmap-lookup.cjs) runs inside the [Founder runtime](../../scripts/backend/v4-founder-runtime.cjs). An authorized operator can provision one time-limited assessment snapshot in the isolated TEST database after [the review schema](../../scripts/backend/v4-founder-store.sql) and [the snapshot schema](../../scripts/backend/v4-roadmap-snapshot.sql) are available. Neither file runs as an application migration.

1. Use an authorized TEST export of the enrolled member's `member_health_questions('read')` projection. It must carry independently verified `member_user` and `contact_id`. Bind the linked source UUID or explicit null, the intake revision and the questionnaire revision to the exact private request. A name, email or revision alone cannot establish identity.
2. Pin the SHA-256 digest of the exact UTF-8 JSON bytes on that request. Store the corresponding projection bytes, digest and expiry under the same report and revision in `rva_v4_test.member_snapshots`. Activation is explicit. Keep the export, IDs, request, grant and member responses outside the repository and browser. The digest checks integrity. The export custodian must establish its origin.
3. The runtime checks the session and generation grant, latest active request, expiry, matching digest, identities, source, revisions, applicable questions, consent, final accuracy and complete intake. Changes to the original data require withdrawing the old snapshot and provisioning a new revision. Reading a pinned export cannot detect changes that have yet to reach TEST.

This reader covers the enrolled revision path. It requires a positive questionnaire revision, as does the existing pinned V4 mapper. The page continues to recognize legacy completions without any supplement. The lookup has no member release or approval action.

## Reproduction

Run from the repository root with Node 24, project dependencies, Playwright, Chromium and `@electric-sql/pglite@0.6.3` on the module path.

```sh
node --test tests/v4-roadmap-lookup.cjs tests/roadmap-lookup-db.cjs
node tests/founder-roadmap-browser.cjs
```

The fictional enrolled member completed eight intake revisions and 36 questionnaire revisions through the repository's profile and health SQL on disposable PGlite with a synthetic MK4 store. All 150 applicable assessment fields were found. The separate member's issued score stayed private. Denials covered expired or inactive records, mismatched grants, stale revisions, wrong identities, substituted bytes, anonymous, authenticated and service-role table access, and late read completion after sign-out.

Chromium at 390 and 1440 pixels showed **Completed** without an issued report or score. The second fixture retained its previously released score of 78 with gaps in the current catalog. The browser intercepted all network requests and modeled the external legacy overview RPC. These checks establish the reproducible lookup case. They do not verify any real account or a personal V4 report.
