# R5-6 Health & Hope Live item 4 preview pack

## Verified source and access

GitHub returned PR #102 at `ad5528e801968154e809905b6218ea22c1405e04` on `codex/rva-r4-2-hosted-portal-20261129` under “R4-2 Hosted portal verification packs.” The Health & Hope Round 4 record is PR #101 at `f86a1017a71c0acb3afdab474a360270baf057f5` on `codex/rva-r4-6-health-hope-closeout`. Its opening record records five passing overlay checks and both packages, with preview publish, rendered evidence and production release still pending. This pack was reviewed against the PR #101 code tree and the direct-upload Netlify baseline `6b09d8ee8167d47c76e6a66b`. [PR #102](https://github.com/eaglevisiondigital/revitalizedacademy/pull/102) · [PR #101](https://github.com/eaglevisiondigital/revitalizedacademy/pull/101)

The staging utility is unchanged from PR #96 at `8094bc952694958ad8f314f50a531672473cf056`. The exact before line “Choose an upcoming session.” comes from the Round 3 bundle. The exact replacement “Register for the next Thursday session.” was reconstructed from the next-Thursday-only picker behavior. The historical source wording was “Choose an upcoming session and join us for free. You’re welcome to register again each week.” The committed staging utility applies the reconstructed replacement to `health-hope-live.html` and preserves the deployed `js/health-hope-live.js`. For staging, check out `8094bc952694958ad8f314f50a531672473cf056` or use the byte-identical utility in this handoff branch. [PR #96](https://github.com/eaglevisiondigital/revitalizedacademy/pull/96)

At 1:07 PM CT on November 29, the environment reported restricted networking, revision 1 enforced, with custom hosts `[]` and preset `package_managers`. The isolated preview host and the Netlify files API both returned `curl: (56) CONNECT tunnel failed, response 403`. The authenticated connector could read the ready deploy with site ID `a50104d8-243f-425a-a096-257ed1aca170`, null `build_id`, null `branch` and null `commit_ref`. Its operations cover deploy reads. The shell has no Netlify credential binding. Preview assembly stopped at the file export prerequisite, so no candidate upload or rendered check ran. The shell requires HTTPS to the isolated preview for render, plus API connectivity and Netlify authorization for export and upload. [Baseline deploy](https://app.netlify.com/projects/rva-affiliate-friday-20261124/deploys/6b09d8ee8167d47c76e6a66b)

## Executed local evidence

```text
PASS exact copy delta and byte preservation including BOM and CRLF
  fixture baseline SHA-256 91df5b37e25396b1201c8386c249b9da87f7492f9a6e5b4604718422dddb57c7
  fixture candidate SHA-256 5f1418656c6a0615ff6f5398d4adb486a25b91e8ecfd2ff6ffedb0274fe52c84
PASS reviewed baseline digest mismatch rejected
PASS existing output protected
PASS repeated source sentence rejected
PASS invalid UTF-8 rejected
```

## Inputs and one-pass status

The rendered segment is an ordered public browser pass for a published candidate, using the exact alias below and requiring no fixture. The immutable candidate ID and its output URL come from the publish segment. The prior pack combined deploy assembly with rendering. These remain separate execution segments: the published corrected deploy does not exist yet, so the rendered segment cannot pass the existing-input check today. The dashboard can identify the baseline and publish a verified ready draft. Creating that draft needs an authenticated Netlify API client to preserve the direct-upload site's full deploy manifest. The same controls and evidence apply if DT performs those operations in its own session.

## Steps 1–5 · Publish the isolated preview

Route A performs these steps through an authenticated, approved Netlify pipeline, then runs steps 6–9 in its browser. Route B uses DT’s Netlify browser session for the dashboard actions and a local authenticated Netlify API client for the digest upload. The latter needs Netlify API authorization in addition to the signed-in dashboard. Because the baseline is an API deploy with null commit, retrying a Git build or dropping a static-only ZIP would skip the function inventory.

1. Open the [isolated Netlify project](https://app.netlify.com/projects/rva-affiliate-friday-20261124). Open **Project configuration → General → Project details** and verify project ID `a50104d8-243f-425a-a096-257ed1aca170`. In **Environment variables**, verify that the effective API URL resolves to `ferlxtisjxdvkjkgkqiy.supabase.co`; record only the hostname. Keep this project open. On **Deploys**, confirm the current deploy is `6b09d8ee8167d47c76e6a66b` and select it. A baseline change stops this run until the new deployment is reviewed.
2. Use the deploy’s **Deploy file browser** to download `health-hope-live.html` verbatim. Export the complete current file path/SHA-1 map using authenticated `GET /api/v1/sites/a50104d8-243f-425a-a096-257ed1aca170/files` on `api.netlify.com`, following pagination. Cross-check the deploy file browser/export, including the routing/header inputs and any generated config. Save the response from `GET /api/v1/sites/a50104d8-243f-425a-a096-257ed1aca170/deploys/6b09d8ee8167d47c76e6a66b` alongside it. Require the three function names and fingerprints below, eleven function routes and zero schedules. Preserve the header and redirect inventory from the deploy. If required deployment inputs are missing from the export, stop before upload and record exactly which inputs could not be recovered.
3. Check the downloaded HTML SHA-1 against the file list. From the handoff checkout, run the following with paths to your reviewed baseline and a fresh candidate path. Record both SHA-256 values emitted by the script. The original exact sentence must occur once. Preserve the fingerprint of `js/health-hope-live.js` from the file list.

   ```bash
   sha256sum preview-baseline/health-hope-live.html
   node docs/health-hope-live-h14/stage-registration-copy.cjs \
     preview-baseline/health-hope-live.html '<reviewed SHA-256>' candidate/health-hope-live.html
   sha1sum candidate/health-hope-live.html
   ```

4. Create a draft with authenticated `POST /api/v1/sites/a50104d8-243f-425a-a096-257ed1aca170/deploys?title=R5-6%20HHL%20item%204`. Send JSON with `draft: true`, the complete `files` path-to-SHA-1 map copied from step 2 with only the HTML entry replaced, the complete `functions` name-to-digest map below, `function_schedules: []`, and `functions_config` based on the reviewed function metadata. In each function’s config map the recorded route keys `p/l/e/m/ps` to `pattern/literal/expression/methods/prefer_static`, and preserve the memory and priority. Preserve additional deployment configuration and routing inputs from the export. Require the returned site ID and a single required file digest matching the staged HTML, with zero required function or edge bundles. Upload the exact HTML bytes using `PUT /api/v1/deploys/<candidate ID>/files/health-hope-live.html` and content type `application/octet-stream`. Poll `GET /api/v1/deploys/<candidate ID>` until ready. If the API requires additional files or bundles, stop before publishing and capture that diff. Open the candidate in the isolated project’s **Deploys** list. Confirm its manifest and processing summary match the baseline except for the intended HTML change. Capture the draft ID, permalink, file diff, function/route comparison and header/redirect check. [Netlify API definitions](https://github.com/netlify/open-api/blob/master/swagger.yml)
5. Run steps 6–9 against the candidate permalink first. Return to the candidate’s deploy detail under **Deploys**, confirm the isolated project name and the captured candidate ID, choose **Publish deploy** and confirm there. If the dashboard does not offer that control, record that absence and retain the verified draft. Confirm the candidate is marked current in the isolated project's deploy list. Record the old and new deploy IDs, then repeat steps 6–9 against the public preview URL.

| Baseline function | SHA-256 |
| --- | --- |
| `affiliate-friday-office` | `e2a944e0548a74d856e0fc2fdf89ec906b801a4052f435cf4b4e92b817f415d5` |
| `affiliate-friday-referral` | `2696b2b4cd3caa11746bd195669f8c0000c6554977fdd4d7f5eef962c74b80a8` |
| `health-hope-live` | `7e5cd02ef25056283da7ba4bc8d2e6d69c168f83bf64a5e290a9dde21755b060` |

## Steps 6–9 · Rendered verification

6. On the isolated alias open [the Health & Hope Live registration view](https://rva-affiliate-friday-20261124.netlify.app/health-hope-live#register). For the draft check use `https://<candidate-ID>--rva-affiliate-friday-20261124.netlify.app/health-hope-live#register`. The form is public and requires no fixture account. Before navigating or refreshing, open DevTools **Network**, enable **Preserve log**, and filter for `/api/health-hope-live/sessions`. Expect a successful GET. Record HTTP status, timestamp and ID if present. Capture only public session fields.
7. At desktop width (1280 px), the registration section must visibly show “Register for the next Thursday session.” Search visible text for “Choose an upcoming session.” and require zero matches. Capture the registration section and address bar.
8. Open **Choose your session** after the availability check finishes. Count selectable non-placeholder options. Exactly one enabled option must represent the next eligible Thursday at 6:30 PM in `America/New_York`. At the round’s November 29 timestamp, that is December 3, 2026 at 6:30 PM ET (5:30 PM CT). For later runs, use the next Thursday at 6:30 PM Eastern whose start time is still in the future, subject to the registration cutoff in the running preview. Capture the offered date and any displayed cutoff state. Record the visible option and time, and capture a screenshot of the open picker or its DOM if the native options are outside the screenshot. Optional Console evidence:

   ```js
   Array.from(document.querySelectorAll('select#hhl-session option'))
     .filter(option => option.value && !option.disabled)
     .map(option => option.textContent.trim())
   ```

9. Repeat both visual checks at mobile width (390 px). End the run after capturing the screenshots. Leave the registration form unsubmitted.

| Evidence field | Result |
| --- | --- |
| Run time and timezone | |
| Isolated site ID and preview Supabase hostname | |
| Previous, candidate and published deploy IDs | |
| Candidate and public preview URLs | |
| HTML SHA-256 before and after, JS fingerprint | |
| Function, route, schedule, header and redirect parity | |
| Correct sentence present and old sentence absent, desktop/mobile | |
| Sessions status, request ID if available | |
| Pickable count, exact date/label and Eastern time | |
| Screenshot links and per-check PASS/FAIL | |
