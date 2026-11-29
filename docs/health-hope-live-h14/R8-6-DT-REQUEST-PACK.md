# Round 8 Health & Hope Live item 4 preview

## Opening record

The opening register at the GitHub-verified R7-6 tip listed two open items. Render verification was awaiting the allowlist. The isolated preview publish stopped on the full baseline manifest export before an exact draft existed. Netlify could identify the baseline, and Round 7 committed the browser pack, release order and inventory.

| Record | GitHub head | Finding |
| --- | --- | --- |
| [PR #119](https://github.com/eaglevisiondigital/revitalizedacademy/pull/119) | `765a88bbfbb9e3ba60b77e5a4edeaf2b600c6bc4` | `codex/rva-r7-6-health-hope`, verified against the PR ref and branch ref. [Round 7 pack](R7-6-DT-REQUEST-PACK.md) and [register](R7-FINAL-BLOCKER-REGISTER.md). |
| [PR #111](https://github.com/eaglevisiondigital/revitalizedacademy/pull/111) | `f9b3ebc0b3c01630459e0d7b7e76a372490d696b` | Round 6 register and digest upload boundary. |
| [PR #105](https://github.com/eaglevisiondigital/revitalizedacademy/pull/105) | `67671394a9b926b1be460b9c5d9d2e149e672fe8` | Round 5 acceptance shape and full [digest upload procedure](R5-6-DT-REQUEST-PACK.md#steps-15--publish-the-isolated-preview). |
| [PR #102](https://github.com/eaglevisiondigital/revitalizedacademy/pull/102) | `ad5528e801968154e809905b6218ea22c1405e04` | The PR named in the bundle contains the R4-2 portal packs. |
| [PR #101](https://github.com/eaglevisiondigital/revitalizedacademy/pull/101) | `f86a1017a71c0acb3afdab474a360270baf057f5` | Actual R4-6 Health & Hope preview and release lineage. |
| [PR #96](https://github.com/eaglevisiondigital/revitalizedacademy/pull/96) | `8094bc952694958ad8f314f50a531672473cf056` | The canonical overlay and exact wording. |

Before is “Choose an upcoming session.”, as supplied by the Round 3 bundle. After is “Register for the next Thursday session.”, flagged in the PR #96 record as reconstructed from next-Thursday-only picker behavior. The historical tracked wording in that record was “Choose an upcoming session and join us for free. You’re welcome to register again each week.” The deliverable is the copy overlay to apply to the pinned deploy’s `health-hope-live.html`, preserving `js/health-hope-live.js` byte for byte. GitHub PR #96 and the R7-6 copy of the utility both returned SHA-256 `abc973919b9c109e36fa81a314c7500f1c8bf728434a97da2df4c655cfa31426`. [Overlay](stage-registration-copy.cjs)

## Executed preview attempt

On November 29, 2026, around 3:31 PM CT, the Netlify project lookup returned site `a50104d8-243f-425a-a096-257ed1aca170` with deploy `6b09d8ee8167d47c76e6a66b` current and ready. Deploy detail returned source `api`, null build, commit and branch, no source ZIP, 3 functions, 11 routes, zero schedules, 2 processed redirects and 1 header rule. A second deploy-list read returned the same baseline first, four older ready deploys, and no active deploy. The bundle specifies Supabase preview project `ferlxtisjxdvkjkgkqiy`. Live wiring was unverified at the shell boundary. [Netlify baseline](https://app.netlify.com/projects/rva-affiliate-friday-20261124/deploys/6b09d8ee8167d47c76e6a66b)

The Round 8 opening environment observation showed restricted networking, revision 1 current and enforced, `allowed_hosts=[]` and the `package_managers` preset. The shell pipeline attempted the required manifest GET at `https://api.netlify.com/api/v1/sites/a50104d8-243f-425a-a096-257ed1aca170/files`. The separate public render probe attempted `https://rva-affiliate-friday-20261124.netlify.app/health-hope-live#register`. Both emitted:

```text
curl: (56) CONNECT tunnel failed, response 403
origin=000 connect=403
curl_exit=56
```

The candidate upload remained beyond the failed export step. The shell has no `NETLIFY_AUTH_TOKEN` binding. The Netlify connector exposes authenticated deploy metadata reads but lacks manifest export and draft creation/upload. The render host is the isolated preview listed in the bundle’s supply note. The manifest lives on a separate host, `api.netlify.com`, and needs an authenticated deployment pipeline. The exact ready corrected deploy ID, permalink and full effective inventory parity remain unestablished. The hosted run cannot qualify as one-pass until those inputs exist.

An independent staged-fixture run executed the canonical utility locally:

```text
PASS exact copy delta; BOM, CRLF and source bytes preserved
fixture baseline SHA-256 5ddf61fd1ad7a298e8fe22e9428e74d3d718a503f88482ed56cd0a0e97a4c45f
fixture candidate SHA-256 871fd33fad755446f05d6491ad53eb58d63956f865e75cdc62f82e6885e4146b
PASS mismatched digest rejected
PASS existing output protected
PASS duplicate original sentence rejected
PASS invalid UTF-8 rejected
```

## Route B isolated preview publish

1. Open the [isolated project Deploys tab](https://app.netlify.com/projects/rva-affiliate-friday-20261124/deploys). In **Project configuration → General → Project details**, confirm project ID `a50104d8-243f-425a-a096-257ed1aca170`. In **Environment variables**, verify effective preview project hostname `ferlxtisjxdvkjkgkqiy.supabase.co`. Record the hostname only. On **Deploys**, confirm current deploy ID `6b09d8ee8167d47c76e6a66b`, open it and capture the baseline ID. Stop if any check disagrees.
2. On the baseline detail, use **Deploy file browser** for the original HTML. Execute steps 2–4 of the [pinned digest upload procedure](R5-6-DT-REQUEST-PACK.md#steps-15--publish-the-isolated-preview) against the isolated site. Use the pinned PR #96 overlay source above. The baseline is an API deploy with no Git build to retry. The dashboard can download HTML and publish a ready draft. Creating a draft with full parity requires an authorized Netlify API client for complete export and upload. Capture candidate ID and permalink, both HTML hashes, intact JS digest and parity evidence for functions, routes, schedules, redirects and headers.
3. Run the ordered render checks below on the candidate's immutable permalink, adding `/health-hope-live#register`. After a full pass, return to the same candidate in the isolated site's **Deploys** list. Confirm the isolated site and candidate IDs, choose **Publish deploy**, confirm, and record baseline and current IDs. Stop and capture the precise gap if the control is missing or an earlier check fails.
4. Run the same render checks on the alias after publishing. Save both render records.

## Ordered render checks for Routes A and B

Route A runs the same ordered public checks from the engineer’s browser. Its first network step is GET `/health-hope-live#register` on the isolated preview, after the candidate IDs and URLs are pinned. Route B uses DT's browser. This form is public. No fixture account is needed.

1. At desktop width (1280 px), open DevTools **Network**, enable **Preserve log**, filter for `/api/health-hope-live/sessions`, and open the [registration view](https://rva-affiliate-friday-20261124.netlify.app/health-hope-live#register) after publishing, or the verified draft permalink during the draft check. Expect a successful sessions GET. Record HTTP status, request ID when present and local timestamp.
2. In the registration section, verify “Register for the next Thursday session.” is visible and there are zero visible matches for “Choose an upcoming session.” Capture the URL, viewport and section.
3. After the feed loads, open **Choose your session**. Expect exactly one enabled option with a nonempty value for the next eligible Thursday at 6:30 PM Eastern, subject to the site's registration cutoff. On November 29, 2026, the expected date is Thursday, December 3, 2026, 5:30 PM CT. Capture the exact label, count and any cutoff state with the open picker or DOM options.
4. Repeat the copy and picker checks at mobile width (390 px). Capture the section and option state, URL, candidate ID, timestamp and per-check pass/fail. Leave the form unsubmitted.

| Evidence field | Result |
| --- | --- |
| Time and timezone, viewport widths | |
| Site ID and preview Supabase hostname | |
| Previous, draft and published deploy IDs and URLs | |
| Overlay GitHub SHA and both HTML hashes | |
| JS fingerprint and functions, routes, schedules, redirects and headers comparison | |
| Sessions GET status and request ID if present | |
| New sentence present and old line absent at desktop and mobile | |
| Enabled picker count, date and exact label at desktop and mobile | |
| Screenshots and per-check PASS/FAIL | |
