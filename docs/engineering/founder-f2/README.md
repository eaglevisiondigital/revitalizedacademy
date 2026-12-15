# F2 · Class visibility and joining

**Founder F2 local preview** ran the staff scheduling and member Events pages in Chromium at the intercepted origin `http://127.0.0.1:4916`. The fixture uses synthetic users, an active household and PostgreSQL in PGlite. The [browser runner](../../../tests/founder-class-access-browser.cjs) passes class saves, schedule reads and registration through the candidate SQL. The [F1 baseline](https://github.com/eaglevisiondigital/revitalizedacademy/commit/f3f2678) shows an unclassified class before staff apply restrictions.

## Set up a kids class

In **Health & Hope Live → Schedule events & group classes → Group classes**, select **Create a class type**, give it a name and choose who can see it and who can register and join. Under 12s and their guardians is the initial choice for a new restricted type. Select that saved type for each additional class or series. To change every class using a type, check the explicit shared change option before saving.

Existing general classes keep their full-member audience. A visible class can be limited to eligible registrants or set to view only. A kids-only listing cannot have a broader joining audience. The Health & Hope Live guest schedule remains separate.

**Eligibility** requires active claimed access and an active household. A child or dependent must have a recorded birth date and be under 12 today and on the Eastern class date. The parent must be the child's explicitly linked guardian in that household, with an active adult relationship. Being the primary contact or sharing the household is insufficient. The current schema records one guardian per child. No guardian links or birth dates were inferred or backfilled.

## Screenshots

| Flow | 390 × 844 | 1440 × 990 |
|---|---|---|
| Manager sets class access | [Before](setup-before-390.png) · [After](setup-after-390.png) | [Before](setup-before-1440.png) · [After](setup-after-1440.png) |
| Other adult in the same household | [Before](adult-before-390.png) · [After](adult-after-390.png) | [Before](adult-before-1440.png) · [After](adult-after-1440.png) |
| Separate eligible registrations | [Child](child-after-390.png) · [Guardian](guardian-after-390.png) | [Child](child-after-1440.png) · [Guardian](guardian-after-1440.png) |

The other adult retained access to Open stretch. Kids movement was absent. Independent sign-ins for the child and guardian each showed a registered occurrence and a Zoom button. No real meeting was opened.

## Checks

Use the project dependencies, `@electric-sql/pglite@0.6.3`, Playwright and Chromium.

```sh
node tests/founder-class-access-db.cjs
node tests/founder-class-access-browser.cjs
node --test tests/health-hope-review.test.mjs
```

The SQL tests cover the twelfth birthday, missing or future dates, inactive people and households, cross-household and revoked links, direct API calls, unfiltered helper permissions, anonymous grants, stale shared edits, and view-only registration. Both registration and Zoom access recheck the authorized schedule. A manager closed registration for one type and both classes using it lost join access. A browser assertion was corrected to inspect the native disabled state of an individual option.

The [HHL migration](../../../supabase/environment-migrations/hhl-preview/20261215171551_hhl_class_access.sql) follows [F1](https://github.com/eaglevisiondigital/revitalizedacademy/pull/364) and [B6](https://github.com/eaglevisiondigital/revitalizedacademy/pull/360). It ran only on disposable data. The paid-access predicate and authentication are simulated. Hosted family records and Zoom delivery were outside the preview.
