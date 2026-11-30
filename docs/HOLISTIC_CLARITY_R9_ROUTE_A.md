# Round 9 Holistic Clarity engineer proof

The Round 9 runtime and population input head is `780f436c0e1884aab95836e3a4eab28986b95178`. Netlify identifies historical preview deploy `6b0c1db9d084eddf86eb6790` as ready at source `5016efd66f064ad8b1610a205ee75e5563233aec`. Its player paths match the Round 9 head. The source preview configuration names Supabase project `bvooallokgfktssadsrv`. The required isolated acceptance is on `ferlxtisjxdvkjkgkqiy`. The exact immutable player candidate URL is `https://6b0c1db9d084eddf86eb6790--revitalizedacademy.netlify.app/member/`. This candidate is usable for an unauthenticated connectivity probe. The original Module 1 manifest, a matching isolated deploy and the enrolled synthetic account are unresolved hosted inputs. The mandatory exact source/binding preflight below does not clear on the known candidate. See the [Round 9 evidence record](HOLISTIC_CLARITY_R9_EVIDENCE.md).

1. Run the local preflight from the repository root. Record the input SHA, the three tracked source paths, focused test results, build count, population dry-run output and URL. The `.staging-private` intake stays outside the site build and out of Git.

   ~~~sh
   git merge-base --is-ancestor 780f436c0e1884aab95836e3a4eab28986b95178 HEAD
   git ls-files --error-unmatch member/index.html member/course-workspace.js member/course-workspace.css
   git diff --exit-code 5016efd66f064ad8b1610a205ee75e5563233aec HEAD -- member/index.html member/course-workspace.js member/course-workspace.css
   NODE_PATH=/workspace/revitalizedacademy/node_modules node --test tests/course-workspace.cjs tests/course-integration.cjs tests/member-deferred-modules.cjs
   RVA_ENVIRONMENT=local RVA_SUPABASE_URL=https://abcdefghijklmnopqrst.supabase.co RVA_SUPABASE_PUBLISHABLE_KEY=sb_publishable_synthetic RVA_APP_ORIGIN=https://rva-local.invalid RVA_PAYMENT_MODE=synthetic npm run build
   node scripts/populate-holistic-clarity.cjs --dry-run
   node -e 'const u = new URL(process.argv[1]); if (u.protocol !== "https:" || u.hostname !== "6b0c1db9d084eddf86eb6790--revitalizedacademy.netlify.app" || u.pathname !== "/member/") process.exit(1); console.log("READY",u.href);' https://6b0c1db9d084eddf86eb6790--revitalizedacademy.netlify.app/member/
   ~~~

2. The network boundary is the first HTTPS GET. Capture curl exit status, proxy CONNECT response, origin HTTP response and URL. Record the member document response when it originates from Netlify.

   ~~~sh
   curl --max-time 12 -sS -o /dev/null -w 'CONNECT=%{http_connect} HTTP=%{http_code} URL=%{url_effective}\n' https://6b0c1db9d084eddf86eb6790--revitalizedacademy.netlify.app/member/
   ~~~

3. Require verified immutable deploy identity, source SHA, preview binding to `ferlxtisjxdvkjkgkqiy`, original Module 1 lesson manifest and exact active enrollment for the synthetic preview user `rva-r4-2-client@example.invalid`. The browser proof uses these verified identities and the ordered render/evidence steps in [Route B](HOLISTIC_CLARITY_R9_ROUTE_B.md). Record a staging failure if any input is absent. The current release evidence does not identify an immutable candidate satisfying these inputs.
