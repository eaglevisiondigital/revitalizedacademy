# Signed-in acceptance on Netlify · Draft #427

**C4, C5 and C6 passed** on Dec 26, 2026, from 20:02:10 to 20:02:42 UTC. The [GitHub Actions job](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/52000969767/job/160780873074) used [Netlify deploy 6b301d03](https://app.netlify.com/projects/revitalizedacademy/deploys/6b301d033651d5ef9fe612f2) for [commit 6abc732](https://github.com/eaglevisiondigital/revitalizedacademy/commit/6abc7321b173c042f31cdf4136266e73a3eba660). The [receipt](receipt.json) records the deployment checks, sign-ins, results, screenshot hashes and sign-outs.

| Check | What happened on the preview | Screenshots |
| --- | --- | --- |
| C4 · Comment name and photo | **PASS**. A posted a comment and received HTTP 201. The byline read “Justyn”, matching the saved author name. Chromium decoded the blue A image and verified its signed storage path against A's own private profile photo. | [Comment and byline](c4-community-comment.png) |
| C5 · Coach group controls | **PASS**. The coach created a walking group, added A, reloaded the document, reopened the group and found A as the sole member. Removing A left zero members. At the same URL, A saw no controls and received the expected HTTP 403 with code 42501. | [Creation](c5-coach-created.png) · [A added](c5-coach-added.png) · [Removal](c5-coach-removed.png) · [Empty roster](c5-coach-empty.png) · [Member denied](c5-member-a-denied.png) |
| C6 · Private Core Content | **PASS**. The coach tagged the C4 discussion for A and received HTTP 204. Both feeds loaded with HTTP 200. The screen and full member-scoped query each showed the post once for A and zero times for B. This is the intended recipient restriction. | [Coach](c6-coach-tagged.png) · [A](c6-member-a-content.png) · [B](c6-member-b-content.png) |

## How to verify the evidence

The [runner](../../../../tests/round-c/signed-walk.cjs) checked the commit and project at [the preview](https://deploy-preview-427--revitalizedacademy.netlify.app/round-c.json) before sign-in, before each check and at the end. The TEST project was `ferlxtisjxdvkjkgkqiy`. The preview used staging settings and synthetic payment mode. The test browser allowed the preview and that project's Auth, REST and Storage endpoints. No responses were mocked.

The assigned coach and synthetic members A and B used separate Chromium contexts. Each completed a one-use Supabase Auth verification from the hosted page with HTTP 200. The [checks](../../../../tests/round-c/signed-checks.cjs) confirmed the signed-in identity after each navigation. All three signed out. The screenshots are browser captures of the relevant controls or full pages. The [signed-in artifact](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/52000969767/artifacts/17933060191) contains the nine PNG files and receipt copied here. Its ZIP SHA-256 is `30ab2291b169e2e13608be5ce3da8464191f10232be1b88269c038ede42c91ac`.

The [first attempt](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/52000523157) passed C4 and C6. C5 stopped after adding A because navigating to the same URL with `#groups` returned no new HTTP response. The test now reloads the document and verifies both the response and roster. The successful run repeated all three checks with fresh data. No application code changed.

After each run the temporary discussion, comment, tag, group, membership, photo and storage object were removed. Follow-up TEST queries found zero matching records. C1 through C3 were outside this hosted run.
