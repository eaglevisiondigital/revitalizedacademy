# Round 11 Module 1 preview proof

The R11-7 source inherits the player at `f35575ace543343bca22c869c1fb42719b3be2de`. The exact migration source `5016efd66f064ad8b1610a205ee75e5563233aec` has identical bytes for the three player paths. Netlify resolves that migration SHA to ready [deploy #81](https://app.netlify.com/projects/revitalizedacademy/deploys/6b0c1db9d084eddf86eb6790) with zero functions. The [immutable member URL](https://6b0c1db9d084eddf86eb6790--revitalizedacademy.netlify.app/member/) is the connectivity target and the [PR alias](https://deploy-preview-81--revitalizedacademy.netlify.app/member/) is a comparison address. The frozen source selects `bvooallokgfktssadsrv`. Acceptance requires `ferlxtisjxdvkjkgkqiy`, the reserved preview-only client `rva-r4-2-client@example.invalid` with active enrollment, and the original privately transported Module 1 manifest.

## Route A engineer procedure

1. From this worktree, record its full SHA. Verify the inherited player and run the local preflight.

   ```sh
   git rev-parse HEAD &&
   git merge-base --is-ancestor f35575ace543343bca22c869c1fb42719b3be2de HEAD &&
   git diff --exit-code 5016efd66f064ad8b1610a205ee75e5563233aec HEAD -- member/index.html member/course-workspace.js member/course-workspace.css &&
   node --test tests/course-workspace.cjs tests/course-integration.cjs tests/member-deferred-modules.cjs &&
   npm run check:js &&
   RVA_ENVIRONMENT=local RVA_SUPABASE_URL=https://abcdefghijklmnopqrst.supabase.co RVA_SUPABASE_PUBLISHABLE_KEY=sb_publishable_synthetic RVA_APP_ORIGIN=https://rva-local.invalid RVA_PAYMENT_MODE=synthetic npm run build &&
   node scripts/populate-holistic-clarity.cjs --dry-run
   ```

2. Send the first anonymous HTTPS GET to the immutable member URL. Record curl exit, CONNECT and origin status.

   ```sh
   curl --max-time 12 -sS -o /dev/null -w 'CONNECT=%{http_connect} HTTP=%{http_code} URL=%{url_effective}\n' https://6b0c1db9d084eddf86eb6790--revitalizedacademy.netlify.app/member/
   ```

3. Apply the preview binding and fixture gates in Route B step 1 and execute the rest of the ordered procedure on a candidate that clears them. Record the same evidence per lesson.

## Route B DT browser procedure

1. Navigate anonymously to the same immutable member URL. Capture final URL, Central Time and document status. Before signing in, verify the immutable deploy binds to the exact acceptance project, the private manifest matches the original Module 1 outline and the exact preview fixture has active enrollment. Stop at the first mismatch. The historical candidate currently fails the binding check.
2. At 1440 × 900, use the pre-provisioned synthetic client through the private fixture channel, open **Courses** and **Holistic Clarity**, then compare the full outline to the source-verified module title and order. Capture the full module list.
3. In manifest order open each lesson via **Open Lesson** or **Resume Lesson**. Capture the course and lesson titles, original written content, any original questions and the video area left of the information pane.
4. For original YouTube recordings verify the original video ID in the `youtube-nocookie.com` embed. For original Mighty Networks recordings capture **Open recording** and its original URL. For lessons without recordings capture **Written lesson** and the written content.
5. Scroll the information pane through the written lesson, **Lesson Q&A** when supplied and **Personal notes**. Capture top and scrolled states with the video area stationary.
6. Repeat steps 3–5 at 390 × 844 with the media area above the scrolling pane.
7. For each observation retain Central Time, final URL, deploy ID, source SHA, preview project, synthetic fixture alias, lesson title, viewport, expected result, actual result and evidence pointer. Keep original-content screenshots private.

The Route A dry run completed its local preflight and hit CONNECT 403 before origin on step 2. Route B's first boundary is anonymous navigation. Both packs still need a matched deploy and eligible synthetic fixture with read-back. Current preview SQL found zero matching fixture rows and no lesson workspace relation or routine. Only the original outline, text, recording targets and questions at the two layouts are credited here. R11-6 owns generic course enrollment, workspace access and generic playback.
