# F3 · Client wins and testimonials

**RVA Founder F3** is a local development preview. Chromium used the application HTML, CSS and Community modules on the intercepted origin `https://rva-founder-f3.test` with synthetic sessions and a simulated API. The comparison uses the same sample walking group on base `48d0a0d` and the candidate. The API fixture retains new posts across reloads. The database checks below run separately on real PostgreSQL. No hosted site, account or database was changed.

## What changed

In **Community → Wins** (`/member/community/?tab=wins`), a member chooses **Client win** or **Testimonial** and a group where they can post. The audience is that group and authorized community managers. Existing wins retain their group and move out of the discussion feed without copying any records. This change grants no permission for public reuse.

In **Portal → Community → Wins & testimonials** (`/portal/#community`), managers can read the full posts, pin a result or hide and restore it with a reason. The SQL migration is required for the member view, testimonial type, permission checks and audit records. The existing release packages are unchanged. A future deployment would need to include the changed member and portal assets.

## Screenshots

| View | 390 × 844 | 1440 × 1000 |
| --- | --- | --- |
| Member feed before, with a win between discussions | [Mobile](before-390.png) | [Desktop](before-1440.png) |
| Member feed after, with discussions only | [Mobile](feed-390.png) | [Desktop](feed-1440.png) |
| Writing a testimonial for the walking group | [Mobile](compose-390.png) | [Desktop](compose-1440.png) |
| Wins after posting and reloading | [Mobile](after-390.png) | [Desktop](after-1440.png) |
| Portal before, with mixed posts | [Mobile](staff-before-390.png) | [Desktop](staff-before-1440.png) |
| Portal after, with both result types | [Mobile](staff-after-390.png) | [Desktop](staff-after-1440.png) |

## Verification

- `node --test tests/community-wins-browser.cjs` exercises both screen sizes, group choices, posting, reload, search, switching sections, staff moderation, sign-out and horizontal overflow. To regenerate the comparison, keep the base commit locally and set `RVA_F3_PROOF=docs/engineering/founder-f3` and `RVA_CHROMIUM_EXECUTABLE` to the Chromium executable path.
- `node --test tests/backend/community-wins.test.cjs` passed in a disposable loopback PostgreSQL 17.12 database restored with the repository platform fixture, full schema and migrations. The test runs within a rolled-back transaction. It supplies synthetic paid eligibility and manager permissions while exercising real database roles, views, row security, triggers and RPCs. It verifies that 102 later discussion posts cannot bury either result type, rejects unauthorized reading and posting, and checks pinning, reason-required moderation, audit entries and closed groups. The repository backend runner provisions this test environment.
