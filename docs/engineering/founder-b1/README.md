# B1 · Completed Vitality Roadmaps

**RVA B1 local** used a synthetic member with a completed, verified adult self-assessment, a sent report and a released score of **78**. The same account had only three historical assessment fields, missing profile measurements and an unfinished Basic Info section.

## Why the questions returned

The Roadmap showed the completed assessment. Member Home also received `roadmap_state = completed` and the released score, but built its invitation from `roadmap_missing`, pending or skipped profile items and `next_section`. Those track coverage of today’s catalog and profile. A completed assessment can still have gaps in both.

Home now checks verified completion first. A current recorded score retains priority and the starting score stays visible. The Roadmap shows the authorized starting score and its source. Without a score, Home acknowledges completion and offers a coach contact. Both old Health Score links respect completion. Members can still edit their profiles independently. Unfinished assessments retain the guided flow.

## Browser proof

The before build uses [48d0a0d](https://github.com/eaglevisiondigital/revitalizedacademy/commit/48d0a0d3059b3a5a099b7fbee091875a9bbc12aa). The after build uses the files in this PR. Chromium loaded the same member in both builds.

| Route | 390 × 844 | 1440 × 960 |
| --- | --- | --- |
| Member Home · score 78 and the old question prompt replaced by View your Roadmap | [Before](home-before-390.png) · [After](home-after-390.png) | [Before](home-before-1440.png) · [After](home-after-1440.png) |
| Vitality Roadmap · Completed and the same starting score | [Before](roadmap-before-390.png) · [After](roadmap-after-390.png) | [Before](roadmap-before-1440.png) · [After](roadmap-after-1440.png) |

The browser also checked that the old `/member/intake/?health-score` bookmark opened the questionnaire before and the completed Roadmap afterward. The `/member/app/?health-score#member-intake` bookmark keeps profile editing available without asking for score questions, including on reload.

### Reproduce

From the repository root, use Node 24, the project dependencies, Playwright, Chromium and `@electric-sql/pglite@0.6.3` on the module path. Set `CHROMIUM_PATH` if Chromium is installed elsewhere. The browser test runs the after build alone when the screenshots variable is omitted.

```sh
node --test tests/member-profile-score.cjs tests/health-questions.cjs
node tests/member-profile-score-db.cjs
RVA_B1_SCREENSHOTS=docs/engineering/founder-b1 node tests/founder-roadmap-browser.cjs
```

The browser uses the app’s Supabase client with intercepted requests and disposable PGlite. The authenticated role runs the repository’s profile, Health Score and issued-result SQL. Synthetic adapters supply Auth, the MK4 store, paid-access response, dashboard metadata and the overview from the same workflow and report. The database checks also cover denied access, cross-contact reads, proxy assessments, future and draft scores. There was no hosted sign-in, founder account inspection, data change outside the disposable fixture, migration, merge or deployment.
