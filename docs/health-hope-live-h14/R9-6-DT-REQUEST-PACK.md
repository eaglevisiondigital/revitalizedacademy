# Round 9 Health & Hope Live item 4 preview request

## Exact inputs and readiness

- The [isolated Netlify project](https://app.netlify.com/projects/rva-affiliate-friday-20261124/deploys) is `a50104d8-243f-425a-a096-257ed1aca170`, current ready deploy `6b09d8ee8167d47c76e6a66b`. Verify the effective hostname is `ferlxtisjxdvkjkgkqiy.supabase.co` before issuing a draft upload.
- The [public registration URL](https://rva-affiliate-friday-20261124.netlify.app/health-hope-live#register) requires no fixture account. The immutable corrected draft URL will be the returned deploy `deploy_ssl_url` with `/health-hope-live#register` appended. The baseline permalink serves as the provenance record. [Baseline](https://6b09d8ee8167d47c76e6a66b--rva-affiliate-friday-20261124.netlify.app/health-hope-live#register)
- The checked dispatch base is PR #123 at `71c6fb125692e97054f402aae5444371f85c8b88`. Use branch `rva-round9-r9-6`; record the exact checkout with `git rev-parse HEAD`. The [copy utility](stage-registration-copy.cjs) matches PR #96 at `8094bc952694958ad8f314f50a531672473cf056`, SHA-256 `abc973919b9c109e36fa81a314c7500f1c8bf728434a97da2df4c655cfa31426`.
- The current isolated deploy is an API upload with no source ZIP, build, branch or commit. A compatible corrected draft, full manifest export and preview binding readback are still missing. Stage and verify the exact draft before the alias render acceptance. [Executed boundary and local staging](R9-6-EVIDENCE.md)

## Isolated preview publish

Route A uses the engineer's authorized Netlify API access for the same exact site, then runs the ordered browser segment. Its dry run reached step 2's first live export request. Route B uses DT's signed-in Netlify project session for dashboard operations and the authenticated Netlify API client for the exact manifest export and digest upload. An authenticated dashboard session can open the baseline file browser and publish a ready draft. Draft assembly additionally requires the authorized API client. Use case-sensitive deploy and site IDs throughout.

1. Open the [isolated deploy list](https://app.netlify.com/projects/rva-affiliate-friday-20261124/deploys). Confirm **Project configuration → General → Project details** shows `a50104d8-243f-425a-a096-257ed1aca170`. Under **Environment variables** confirm the effective API hostname `ferlxtisjxdvkjkgkqiy.supabase.co`. Record the host only. Return to **Deploys**, confirm current deploy ID `6b09d8ee8167d47c76e6a66b`, and open the detail. If any identity differs, capture the mismatch and stop.
2. From the baseline's **Deploy file browser**, download `health-hope-live.html` verbatim. Execute [the pinned manifest export in Round 5 step 2](R5-6-DT-REQUEST-PACK.md#steps-15--publish-the-isolated-preview), keeping the complete published public-file map, effective redirects and headers, function digests, routes and schedules. The export call is GET `/api/v1/sites/a50104d8-243f-425a-a096-257ed1aca170/files` at `api.netlify.com`. The three function digests are pinned in the referenced procedure. Require 11 function routes, zero schedules, two processed redirects, one header rule and no edge functions. If any effective deployment input cannot be recovered, capture that missing input and stop before upload.
3. Verify the baseline HTML SHA-1 against the exported map. Execute the [pinned overlay and hash procedure in Round 5 step 3](R5-6-DT-REQUEST-PACK.md#steps-15--publish-the-isolated-preview), recording both HTML SHA-256 values and the unchanged `js/health-hope-live.js` fingerprint. Build the candidate digest map by replacing only the HTML entry.
4. Execute the [pinned draft upload and readiness procedure in Round 5 step 4](R5-6-DT-REQUEST-PACK.md#steps-15--publish-the-isolated-preview), changing only the title to `R9-6 HHL item 4`. Create a draft on the isolated site. Require a single required HTML file digest and zero required function or edge bundles. Upload that file, wait for its immutable ID and `ready` state, then confirm file, function, route, schedule, redirect and header parity. The HTML digest is the sole expected difference.
5. Run the ordered render segment against the ready draft permalink. After every check passes, return to the same isolated project's **Deploys** list, open the verified candidate ID, select **Publish deploy**, and confirm. Record the previous and current ID and both public URLs. Repeat the same render segment on the public registration URL after the alias shows the candidate as current. If the control is missing or the current deploy has changed, capture the exact state before any further operation.

## Ordered render segment

1. Open DevTools **Network**, enable **Preserve log**, and filter for `/api/health-hope-live/sessions`. At 1280 px navigate to the URL identified by the publish record. Capture a successful sessions GET, status, request ID if present, time and the public session details. The first network step is GET `/health-hope-live#register`.
2. In the registration section require visible “Register for the next Thursday session.” and zero visible matches for “Choose an upcoming session.” Capture the section with URL and viewport.
3. After the sessions feed loads, open **Choose your session**. Record the exact enabled non-placeholder option count, option text and cutoff state. Require one enabled option for the next eligible Thursday at 6:30 PM Eastern. On November 29, 2026, the expected date is December 3, 2026 at 5:30 PM CT. On a later run apply the live registration cutoff to the upcoming Thursday dates; capture the calculation and displayed option. Capture an open-picker screenshot or its rendered option DOM.
4. Repeat steps 2 and 3 at 390 px, capturing the same fields. Leave the form unsubmitted. Record pass or fail for each check and note the immutable candidate ID, observed URL, timestamp and screenshot references.

```text
Time and timezone:
Pack SHA:
Isolated project, approved preview hostname:
Baseline, draft and current deploy IDs:
Draft and alias URLs:
Original/candidate HTML SHA-256 and unchanged JS digest:
Effective file/function/route/schedule/redirect/header comparison:
Sessions GET status and request ID:
Copy present and original absent, desktop/mobile:
Enabled picker count and exact date, time and label, desktop/mobile:
Screenshots or rendered option DOM and result per check:
```
