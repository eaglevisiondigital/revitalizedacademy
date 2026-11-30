# Round 10 Holistic Clarity Module 1 engineer procedure

Round 10 verified the player and intake source at `f35575ace543343bca22c869c1fb42719b3be2de`. The three player paths have zero diff from the migration source `5016efd66f064ad8b1610a205ee75e5563233aec`. That migration source is what Netlify advertises for ready Deploy Preview #81, ID `6b0c1db9d084eddf86eb6790`, with no available Netlify Functions. Its frozen default points to `bvooallokgfktssadsrv`. The acceptance project is `ferlxtisjxdvkjkgkqiy`. Treat the current candidate as a connectivity target.

1. From the R10-7 worktree root, run this local preflight. Capture the source identity, file parity, test totals, build count and population output. The build uses synthetic configuration and excludes the private intake.

   ```sh
   git merge-base --is-ancestor f35575ace543343bca22c869c1fb42719b3be2de HEAD &&
   git ls-files --error-unmatch member/index.html member/course-workspace.js member/course-workspace.css &&
   git diff --exit-code 5016efd66f064ad8b1610a205ee75e5563233aec HEAD -- member/index.html member/course-workspace.js member/course-workspace.css &&
   NODE_PATH=/workspace/revitalizedacademy/node_modules node --test tests/course-workspace.cjs tests/course-integration.cjs tests/member-deferred-modules.cjs &&
   npm run check:js &&
   RVA_ENVIRONMENT=local RVA_SUPABASE_URL=https://abcdefghijklmnopqrst.supabase.co RVA_SUPABASE_PUBLISHABLE_KEY=sb_publishable_synthetic RVA_APP_ORIGIN=https://rva-local.invalid RVA_PAYMENT_MODE=synthetic npm run build &&
   node scripts/populate-holistic-clarity.cjs --dry-run &&
   node -e 'const u = new URL(process.argv[1]); if (u.protocol !== "https:" || u.hostname !== "6b0c1db9d084eddf86eb6790--revitalizedacademy.netlify.app" || u.pathname !== "/member/") process.exit(1); console.log("READY", u.href);' https://6b0c1db9d084eddf86eb6790--revitalizedacademy.netlify.app/member/
   ```

2. The first network boundary is an anonymous HTTPS GET of the immutable member URL. Capture curl exit, CONNECT and origin status. An origin response here establishes reachability only.

   ```sh
   curl --max-time 12 -sS -o /dev/null -w 'CONNECT=%{http_connect} HTTP=%{http_code} URL=%{url_effective}\n' https://6b0c1db9d084eddf86eb6790--revitalizedacademy.netlify.app/member/
   ```

3. Apply the identity and fixture gates in step 1 of [the DT proof](HOLISTIC_CLARITY_R10_ROUTE_B.md) before entering credentials. Stop at the first mismatch. If the gates clear on a verified candidate, execute that document's remaining ordered render steps and save the same per-lesson evidence.

The [Round 10 run record](HOLISTIC_CLARITY_R10_EVIDENCE.md) quotes the preflight and boundary. The known candidate fails the acceptance binding, and the original Module 1 manifest, an isolated matching candidate and active enrollment for `rva-r4-2-client@example.invalid` are unverified. Hosted staging remains below one-pass.
