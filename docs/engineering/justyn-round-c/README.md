# Justyn Round C, draft #427

## Signed in on Netlify, Dec 26

**C4, C5 and C6 passed** on the #427 preview with its own Supabase TEST project. [Hosted results, nine screenshots and the receipt](hosted-signed-in/README.md) cover the comment byline and photo, the coach's saved roster and member denial, and the private Core Content feeds. C1 through C3 remain blocked for hosted sign-in.

## Signed in on the local draft, Dec 26

All six checks passed in Chromium 156 on `http://127.0.0.1:7427` with Supabase TEST. The [receipts](local-draft/receipts.json) record the origin, commit, roles, times and image hashes. The app is from `f7d42c9`, after resolving the conflicts with main through #455. The server used the preview's HTML transforms, the pinned Supabase browser client, local assets and synthetic payment mode. It served 225 files. The checkout lacked 46 assets from Netlify's locked inventory. All direct script, stylesheet and image references on the seven app pages resolved locally.

The assigned coach and two synthetic members signed in using one-use TEST codes in separate browser contexts. Auth verified each identity. The browser used the real TEST APIs and storage. It did not intercept any responses with fixtures. Run `locc1e8fc2f` exercised all six items. The C2 pictures come from a second successful run, `loc935dd5df`, so B's photo prompt no longer obscures the dashboard. All three roles signed out after each run.

| Item | Local result and evidence |
| --- | --- |
| C1 Detox history | **PASS**. [Last 7 days](local-draft/c1-member-week.png) shows [two dated entries](local-draft/c1-member-history.png) beside Nutrition adherence. The values match A's Dec 23 and Dec 25 diary rows. |
| C2 Ping | **PASS**. The [coach sent one reminder](local-draft/c2-coach-sent.png) to [A](local-draft/c2-coach-addressed.png) and the endpoint returned 204. [A saw it directly under the greeting](local-draft/c2-member-a-dashboard.png). [B's dashboard](local-draft/c2-member-b-dashboard.png) returned zero pings with HTTP 200. The unrelated profile panel on B's page could not load. |
| C3 Biometrics | **PASS**. The [first card](local-draft/c3-member-biometrics.png) centered 92. All [12 driver segments](local-draft/c3-member-drivers.png) were empty. See score sources below. |
| C4 Comments | **PASS**. A posted [a comment](local-draft/c4-community-comment.png) through the form. “Justyn” matched the first name returned by `my_community_comments`. The browser decoded the signed private JPEG for A. The blue A is the test avatar uploaded through the member account. |
| C5 Groups | **PASS**. The coach [created a group](local-draft/c5-coach-created.png), [added A](local-draft/c5-coach-added.png), reopened the saved group after reload and [removed A](local-draft/c5-coach-removed.png). The [roster was empty](local-draft/c5-coach-empty.png). [Member A could not manage groups](local-draft/c5-member-a-denied.png). The controls stayed hidden and `my_managed_groups` returned HTTP 403 with SQLSTATE 42501. |
| C6 Core Content | **PASS**. The [coach tagged the discussion](local-draft/c6-coach-tagged.png) for A. The write returned HTTP 204. [A's feed](local-draft/c6-member-a-content.png) included the exact discussion once. [B's feed](local-draft/c6-member-b-content.png) returned HTTP 200 with zero items. |

### Which behavior is intentional

C2 and C6 restrict the reminder and tag to the intended recipient. Each read checks the signed-in identity and member access. Tagging a post does not change who can read the original discussion.

C3 takes the center from `get_my_client_dashboard(p_date).health_score`, backed by the latest `wellness_score_snapshots.score` of type `revitalized_health_score` through the day. A received HTTP 200 and 92. The separate `member_health_questions` summary returned HTTP 403 / 42501. This TEST branch restricts `private.review_member_profile` to four earlier fixtures. A falls outside that list. A separate eligible fixture returned HTTP 200 and zero driver values. This is an expected TEST restriction. An ordinary entitled member should not need a fixture ID.

The driver reader requires the approved and sent self-assessment and the latest released Roadmap's calibrated chart. TEST had zero released `v4-calibrated` versions. No score was inferred from the denial. The regression in `tests/member-progress-accuracy.cjs` checks the 92 center, all 12 blank segments and no retry through the older profile reader on denial.

The test diary entries, reminder, group and roster, discussion, comment, tag, private image and photo reference were removed. B's original photo prompt preference was restored.

## Earlier Cloud browser attempt

**The Cloud browser was blocked before sign-in.** The requested four-host grant was submitted once. The earlier confirmation said “The confirmation did not complete. No settings changed.” This attempt returned “The exec runtime was replaced. Stored values and running cells were lost. Prior external tool operations may have completed; inspect their results before retrying.” The running environment remained at revision 1 without the preview hostname. No additional grant was requested.

The 14:42 UTC retry failed on the preview build receipt and before [member sign-in](hosted-attempt/network-error-a.png) or [coach sign-in](hosted-attempt/network-error-coach.png). The proxy returned `curl: (56) CONNECT tunnel failed, response 403`. Chromium reported `page.goto: net::ERR_TUNNEL_CONNECTION_FAILED`. [Route checks](hosted-attempt/navigation-1798296148076.json) cover each destination. No account signed in during this Cloud attempt. The later Actions run above reached the preview.

This draft uses TEST project `ferlxtisjxdvkjkgkqiy`. The alternate TEST project in the requested grant belongs to the #455 invoice preview. The draft's binding was left intact.
