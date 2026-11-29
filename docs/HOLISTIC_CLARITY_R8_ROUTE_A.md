# Holistic Clarity engineer proof

Round 8 re-verified the player files on the Round 7 input head `868022b4c3a0a816a4762737ea35aa4c88c9add5`. Netlify deploy `6b0c1db9d084eddf86eb6790` is ready at `5016efd66f064ad8b1610a205ee75e5563233aec` and serves the member player candidate at `https://6b0c1db9d084eddf86eb6790--revitalizedacademy.netlify.app/member/`. The three player source files are identical between those commits. Supabase preview readback found no Holistic Clarity course and no historical synthetic client. This procedure fails the one-pass hosted standard until it has the matching original Module 1 content and the synthetic enrollment. The recorded Netlify candidate establishes the player build.

1. Run the local staging preflight and record the tracked paths, the focused test counts, the build file count, the synthetic intake results and the exact preview URL.

   ~~~sh
   git ls-files --error-unmatch member/index.html member/course-workspace.js member/course-workspace.css
   node --test tests/course-workspace.cjs tests/course-integration.cjs tests/member-deferred-modules.cjs
   RVA_ENVIRONMENT=local RVA_SUPABASE_URL=https://abcdefghijklmnopqrst.supabase.co RVA_SUPABASE_PUBLISHABLE_KEY=sb_publishable_synthetic RVA_APP_ORIGIN=https://rva-local.invalid RVA_PAYMENT_MODE=synthetic npm run build
   node scripts/populate-holistic-clarity.cjs --dry-run
   node -e 'const url = new URL(process.argv[1]); if (url.protocol !== "https:" || url.hostname !== "6b0c1db9d084eddf86eb6790--revitalizedacademy.netlify.app" || url.pathname !== "/member/") process.exit(1); console.log("READY",url.href);' https://6b0c1db9d084eddf86eb6790--revitalizedacademy.netlify.app/member/
   ~~~

2. The network boundary is the first HTTPS GET below. Capture curl's exit code, CONNECT response, origin HTTP status and exact URL. Expect an HTTP response from the preview origin before continuing.

   ~~~sh
   curl --max-time 12 -sS -o /dev/null -w 'CONNECT=%{http_connect} HTTP=%{http_code} URL=%{url_effective}\n' https://6b0c1db9d084eddf86eb6790--revitalizedacademy.netlify.app/member/
   ~~~

3. The ordered [browser checks](HOLISTIC_CLARITY_R8_ROUTE_B.md) are the render proof. Use the verified original Module 1 manifest and active enrolled synthetic client when those are established. Capture the private per-lesson acceptance record defined there.
