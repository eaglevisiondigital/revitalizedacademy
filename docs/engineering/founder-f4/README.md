# F4 · Articles in Learn

**RVA Founder F4 local preview** ran in Chromium at `https://rva-founder-f4.test`. Playwright served the checked-out pages on that intercepted origin. The comparison uses `48d0a0d` for the before views. This was an isolated development run with synthetic accounts and content. No hosted deployment, remote migration or live publication took place.

## Where to find it

- In **Content Library → Articles → New Content** at `/portal/#content-library`, staff with `learning.manage` can enter a title, optional description and plain-text article. Save Draft keeps it private to authorized editors. Publish adds it to Learn. Edit keeps the same link and publication date. Archive removes the entry from member results and makes its link unavailable.
- In **Learn → Articles** at `/member/courses/?view=articles`, full members can read newest first, load ten more at a time, and bookmark each article. Articles are independent of course enrollment, lesson progress and Community. Course-only trials retain the course views.

## Evidence

| Screen | 390 × 844 | 1440 × 960 |
| --- | --- | --- |
| Learn | [Before](learn-before-390.png) · [After](learn-after-390.png) | [Before](learn-before-1440.png) · [After](learn-after-1440.png) |
| Content Library | [Before](staff-before-390.png) · [After](staff-after-390.png) | [Before](staff-before-1440.png) · [After](staff-after-1440.png) |
| New article editor | [Mobile](editor-390.png) | [Desktop](editor-1440.png) |
| New article reader | [Mobile](reader-390.png) | [Desktop](reader-1440.png) |

The browser test saved “A weekly reset in ten minutes” as a draft and published it inside a disposable PostgreSQL 17 database. A separate member saw it first, opened it and read the full body. The editor changed the text. The member reloaded the same link and saw literal HTML characters. After the editor archived the article, reloading that link returned the unavailable state. All captures passed a horizontal overflow check.

Article reads and writes used Supabase JS and local PostgREST 13 with authenticated test claims. To isolate this flow from enrollment and billing, the test supplied a positive paid-access predicate for one synthetic reader. Sign-in, unrelated portal data and the course list used fixtures. Hosted sign-in and billing were outside this run. The application migration uses the existing member access function unchanged.

## Verification

- `node --test tests/learn-articles.cjs tests/course-module-edit.cjs` passed nine tests covering pagination, empty/error states, sign-out, trial exclusion, editor permission loss and existing course editing.
- `node --test tests/backend/learn-articles.test.cjs` passed on the disposable backend gate schema with [the forward migration](../../../supabase/migrations/20261215171241_learn_articles.sql). This rollback-only test checks draft and archive isolation, identity and timestamp protection, invalid content, unpaid and inactive users, unauthorized writes, revoked access and deletion denial. The standard `npm run test:backend` gate discovers this file.
- `node --test tests/learn-articles-browser.cjs` exercises the staff and member flow. It requires a disposable loopback PostgreSQL server, `psql`, PostgREST, Chromium and the project dependencies. Set `RVA_TEST_PGPORT` (default 55439), `RVA_POSTGREST` and `RVA_CHROMIUM_EXECUTABLE` as needed. To capture both revisions, set `RVA_F4_PROOF=docs/engineering/founder-f4` with the baseline commit available locally. The runner creates and drops its own database.
