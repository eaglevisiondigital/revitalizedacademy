# Holistic Clarity Module 1 engineer acceptance

The checked course runtime is the source at `81246444fdd45d01709ba353d4865b8af51b65c9`. The two approved historical URLs below are connectivity candidates. Neither has a verified binding to a Module 1 deploy. The real course manifest, exact deployed SHA and deploy ID, and active enrolled preview client remain missing. One-pass hosted acceptance therefore remains unverified.

1. Dry run locally from this branch. Verify the player JS, player CSS and member entry are tracked. Run the focused tests at both the desktop and mobile fixture widths and build using synthetic local configuration. Validate both historical candidate URL shapes before making any request.

   ```sh
   git ls-files --error-unmatch member/index.html member/course-workspace.js member/course-workspace.css
   node --test tests/course-workspace.cjs tests/course-integration.cjs tests/member-deferred-modules.cjs
   RVA_ENVIRONMENT=local RVA_SUPABASE_URL=https://abcdefghijklmnopqrst.supabase.co RVA_SUPABASE_PUBLISHABLE_KEY=sb_publishable_synthetic RVA_APP_ORIGIN=https://rva-local.invalid RVA_PAYMENT_MODE=synthetic npm run build
   node -e 'for (const input of process.argv.slice(1)) { const url = new URL(input); if (url.protocol !== "https:" || !url.hostname.endsWith("--revitalizedacademy.netlify.app") || url.pathname !== "/member/") process.exit(1); console.log("READY", url.href); }' https://6b0c1db9d084eddf86eb6790--revitalizedacademy.netlify.app/member/ https://deploy-preview-81--revitalizedacademy.netlify.app/member/
   ```

2. Probe the wired member preview using a bounded HTTPS GET. This is the first network operation. Record `curl` exit, proxy response, origin HTTP code and exact URL, without cookies or credentials. On the two historically approved candidates this round returned the following.

   ```text
   curl: (56) CONNECT tunnel failed, response 403
   403 000 https://6b0c1db9d084eddf86eb6790--revitalizedacademy.netlify.app/member/
   curl: (56) CONNECT tunnel failed, response 403
   403 000 https://deploy-preview-81--revitalizedacademy.netlify.app/member/
   ```

3. After reaching a verified exact preview, apply the ordered [render checks](HOLISTIC_CLARITY_R6_ROUTE_B.md) using its already-enrolled synthetic client and source-verified manifest. Neither a connectivity probe nor the synthetic local tests satisfy this step.
