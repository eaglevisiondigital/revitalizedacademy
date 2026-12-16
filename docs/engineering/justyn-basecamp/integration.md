# Integration notes for PR #342

[Signed-in walkthroughs](README.md) · [Recipe inventory](recipe-review.md)

## Scope and dependencies

This draft is stacked on `codex/rva-justyn-review-20261214` at `8359afb`. Netlify builds previews for PRs targeting main on this site. The PR temporarily targeted main for the hosted checks, then returned to the #338 branch for an isolated diff. The hosted application is at [preview 342](https://deploy-preview-342--revitalizedacademy.netlify.app), with [build identity](https://deploy-preview-342--revitalizedacademy.netlify.app/justyn-preview-build.json). A later push to the stacked PR may require a new preview build. The documentation commit has no application changes.

The preview extends #338’s allowlisted build and synthetic migration adapter. It serves the member catalog and recipes omitted from that branch, the coach’s Mission editor, the updated member dashboard and guided profile, and the existing disclaimer. The release builder and production settings are unchanged. Reconcile these assets with the locked release and use the original production access checks if release is separately authorized. Never publish the TEST adapter, browser tooling, private evidence store or preview runtime as production.

- **Course Builder** uses the existing `learning.manage` and database access rules. It updates title, description and order on the same module. The original course, ID and editable values must still match. A stale edit or duplicate order prompts the editor to reload or choose an unused number. Existing lesson actions and links remain intact. The course catalog and Edit Lesson controls were recovered from published assets missing on the #338 branch.
- **Recipes** use the existing member RPCs. The member renderer receives the method only, with no access to import metadata. The forward repair and trigger preserve instructions across nutrition refreshes. Check the [25 changes in ingredient counts](recipe-review.md) before release.
- **40 Day Health Mission** retains four stages, four habits per stage and existing date locks. The member card preserves line breaks. The coach editor resizes with CSS or a JavaScript fallback and counts Unicode characters consistently with Postgres.
- **Health Score** extends #338’s authorized `review_member_profile` and MK4 data paths. The summary exposes completion flags without returning health answers. The guided editor checks verified self-assessment history across eligible drafts and completed workflows. It excludes other users, unverified drafts, proxy and child records. New Roadmap responses go into a private, revision-checked supplement for that member and contact. Intake saves still go through #338. The approved adult questionnaire supplies the generated labels, rules and conditional symptom fields. Run `node scripts/generate-health-questions.cjs` after any authorized question revision and provide a new forward validation migration. The public assessment is unchanged.

**V4 dependency.** Justyn must verify V4 and it must be tested and running before enabling new Health Score calculations. The future calculation needs the saved supplemental answers alongside eligible history and intake. No formula, score writer or release action is included here. Existing coach-assigned, issued and measured scores retain their #338 precedence.

## Database state

Only TEST branch `ferlxtisjxdvkjkgkqiy` received these changes. Hosted ledger versions reflect application time. Do not replay files because the CLI creation timestamps differ.

| Source | TEST ledger | Prerequisite |
|---|---|---|
| [member_health_questions](../../../supabase/environment-migrations/member-profile/20261214201050_member_health_questions.sql) | 20261214202236 | #338 member profile, MK4 intake, verified Vitality history |
| [health_mission_multiline](../../../supabase/environment-migrations/member-app/20261214201110_health_mission_multiline.sql) | 20261214202239 | Installed private Mission schema and matching editor function body |
| [preserve_recipe_instructions](../../../supabase/migrations/20261214201137_preserve_recipe_instructions.sql) | 20261214202245 | Durable recipe and nutrition import columns |

Confirmed that anonymous users cannot execute the new profile RPC and authenticated users cannot directly read the private response table. The security advisor reports RLS without policies on the two new private tables. Both intentionally deny direct client access. Writes require the authorized function and valid applicable question keys. The staff Mission function keeps its existing authorization and row locks. The migration checks the prior source before changing validation.

Before any future release, review applied versions, permissions, the ingredient inventory and the account-specific intake configuration. Retain a protected pre-change copy of eligible recipe IDs and methods. Reverting the interface must preserve collected answers and longer missions. Before narrowing any text limit, check for rows exceeding it. A recipe reversal must protect subsequent edits and compare each method against its restored source.

## Verification

- `npm test` passed 108 tests. `npm run check:js` passed 182 scripts.
- The 24 focused checks below passed with Node 24 and `@electric-sql/pglite@0.6.3` available on `NODE_PATH`. They cover the hosted build restrictions, module edit conflicts, missing and malformed recipe snapshots, Mission sizes and reloads, answer history, conditional questions, stale saves, session changes, cross-member isolation and score precedence.
- [GitHub’s backend and public regression gate](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/49385151599) passed, including PostgreSQL, frozen Deno checks and Edge tests. The local executor had no PostgreSQL listener and could not download a JSR manifest. [Assessment regression](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/49385151823) also passed.
- The local build contained 259 allowlisted source assets. A scan excluded server credentials, scripts, tests and migrations. The hosted runner matched the commit and project before and after each case. No app responses were mocked. One-time Auth verification returned HTTP 200 for the expected synthetic identities.

```sh
node --test tests/course-module-edit.cjs tests/recipe-instructions*.cjs \
  tests/health-mission.cjs tests/member-profile-score*.cjs \
  tests/health-questions.cjs tests/justyn-basecamp-preview.cjs
```

The [hosted runner](../../../scripts/staging/basecamp-342/) is inert without the temporary branch-specific build input. It uses Chromium in a private directory with a clean environment. A short-lived Auth link per actor signs in the browser. A separate signed upload permits one private JSON receipt per case. The case files list the precise synthetic records and expected UI actions. Rerunning the complete Health Score traversal would require a fresh incomplete synthetic profile. The completed profile remains available for after-state review. No existing user’s password changed.
