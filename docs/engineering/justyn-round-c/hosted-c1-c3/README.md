# Draft #427 · C1, C2 and C3 signed in on Netlify

**3 PASS, 0 FAIL, 0 BLOCKED** on Dec 26, 2026, 20:57:26 to 20:58:21 UTC. [GitHub Actions run 52007569078](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/52007569078/job/160802035802) checked the open draft and [its head df75785](https://github.com/eaglevisiondigital/revitalizedacademy/commit/df75785152bdf2ea01004b36c4db489a2f44c754) before and after the walk. [Netlify deploy 6b301dc7](https://app.netlify.com/projects/revitalizedacademy/deploys/6b301dc7e6c509f8c5f74115) served that commit at `https://deploy-preview-427--revitalizedacademy.netlify.app` with Supabase TEST `ferlxtisjxdvkjkgkqiy`.

| Check | Hosted observation | Screenshots |
| --- | --- | --- |
| C1 · Detox history | **PASS**. In Last 7 days, Detox history appeared beside Nutrition adherence. Two entries on two days matched the diary response (HTTP 200). Dec 25 showed Bristol type 3 and Dec 23 showed type 4. | [Week](c1-member-week.png) · [History](c1-member-history.png) |
| C2 · Coach ping | **PASS**. Both dashboards started empty. The coach sent one reminder to A (HTTP 204). A saw it once below the greeting without scrolling. B saw no reminder. Both reads returned HTTP 200 with one and zero rows respectively. A dismissed the same reminder (HTTP 204). B’s separate profile panel reported that details could not load. | [Addressed to A](c2-coach-addressed.png) · [Sent](c2-coach-sent.png) · [A](c2-member-a-dashboard.png) · [B](c2-member-b-dashboard.png) |
| C3 · Biometrics | **PASS**. The first card centered Health Score 92. All 12 driver segments were blank. TEST had zero released calibrated versions for A. The walk verifies the case with no driver scores. It did not exercise a populated chart. | [First card](c3-member-biometrics.png) · [12 segments](c3-member-drivers.png) |

## C3 score sources

`get_my_client_dashboard` returned HTTP 200 with `health_score` 92. A separate check on the synthetic member in TEST confirmed that the latest `wellness_score_snapshots` record for `revitalized_health_score` through Dec 26 had `score` 92.00.

This account is outside the TEST profile allowlist. `member_health_questions` for the summary returned HTTP 403 with code 42501. The browser made no request to the older profile reader. The chart showed no individual driver numbers. A separate TEST query counted **0** releases marked `v4-calibrated` for A at the time of the walk. Only the approved, sent Roadmap’s released calibrated chart can supply those scores.

## Evidence and cleanup

The [test code](https://github.com/eaglevisiondigital/revitalizedacademy/tree/0b72b0634582d94a610e4839bb31a1c76a3145c6/tests/round-c) ran on an isolated verification branch so the PR and Netlify preview stayed at `df75785`. The browser used real Supabase Auth, REST and storage endpoints on TEST. Two synthetic members and their assigned coach signed in separately with one-use codes. Auth returned HTTP 200 and matched all three identities. The runner verified the deployment receipt before sign-in, before each item and at the end.

The [receipt](receipt.json) records the two commit IDs, Netlify request IDs, account checks, routes, times, image hashes and three sign-outs. The eight PNGs and JSON match the [original Actions archive](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/52007569078/artifacts/17934708824). The ZIP SHA-256 is `10ee2457c86cc9bcf87dd35bfc7b4679a72fe2e97adeb68591d9ebb7ada13eea`.

A removed only the two temporary diary rows and dismissed the test ping. B’s photo prompt preference was restored after choosing “Skip for now”. A follow-up check confirmed the original diary and ping counts and prompt settings. No app, permission or production changes were needed.
