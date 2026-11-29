# R7-6 Health & Hope Live item 4 preview

## Verified opening state

| Record | GitHub head | State established |
| --- | --- | --- |
| [PR #111](https://github.com/eaglevisiondigital/revitalizedacademy/pull/111), `codex/rva-r6-6-health-hope` | `f9b3ebc0b3c01630459e0d7b7e76a372490d696b` | Draft R6-6. The committed [blocker register](R6-FINAL-BLOCKER-REGISTER.md) lists both the preview publish and rendered verification. R6 publish stopped at manifest export with CONNECT 403. Render returned CONNECT 403 before loading the page. Netlify metadata was readable. The [DT pack](R6-6-DT-REQUEST-PACK.md) and [release package](R6-6-PRODUCTION-RELEASE.md) were committed. |
| [PR #105](https://github.com/eaglevisiondigital/revitalizedacademy/pull/105) | `67671394a9b926b1be460b9c5d9d2e149e672fe8` | R5-6 refresh, five local assertions and the same publish boundary. |
| [PR #101](https://github.com/eaglevisiondigital/revitalizedacademy/pull/101) | `f86a1017a71c0acb3afdab474a360270baf057f5` | Actual R4-6 package and preview record. |
| [PR #102](https://github.com/eaglevisiondigital/revitalizedacademy/pull/102) | `ad5528e801968154e809905b6218ea22c1405e04` | R4-2 portal verification. The supplied mapping names this as R4-6 but GitHub identifies PR #101 as R4-6. |
| [PR #96](https://github.com/eaglevisiondigital/revitalizedacademy/pull/96) | `8094bc952694958ad8f314f50a531672473cf056` | Canonical [copy overlay](stage-registration-copy.cjs), byte-identical at the inspected R6 head. |

The original exact line is “Choose an upcoming session.” from the Round 3 bundle. The new exact line is “Register for the next Thursday session.” The PR #96 record flags it as a reconstruction from the next-Thursday-only picker behavior. The staged overlay changes `health-hope-live.html` alone and retains the original `js/health-hope-live.js` digest.

## Round 7 preview publish attempt and staging

At 2:37 PM CST on November 29, 2026, Netlify project metadata reported that the isolated site `a50104d8-243f-425a-a096-257ed1aca170` still serves `6b09d8ee8167d47c76e6a66b` in state `ready`. The deploy detail returned source `api`, null build/branch/commit, no source ZIP, 3 functions, 11 function routes, 0 schedules, 2 redirect rules and 1 header rule. The restricted Codex environment reported `allowed_hosts=[]` and the `package_managers` preset. `NETLIFY_AUTH_TOKEN` was absent. [Isolated deploy](https://app.netlify.com/projects/rva-affiliate-friday-20261124/deploys/6b09d8ee8167d47c76e6a66b)

The publish pipeline stopped at the full baseline export GET `https://api.netlify.com/api/v1/sites/a50104d8-243f-425a-a096-257ed1aca170/files`. A separate GET of the registration URL below stopped before origin. Both returned the same output.

```text
curl: (56) CONNECT tunnel failed, response 403
origin=000 connect=403
curl_exit=56
```

No candidate upload was reached. The current published preview still points to the same baseline, with no corrected deploy verified. Adding the isolated preview host to the list would let the browser start the public check, but the first publish boundary is on the separate `api.netlify.com` host and export/upload also need authorized API access. The Netlify connector exposed deploy reads and had no file-manifest export or upload operation. The corrected immutable deploy ID and full effective parity remain unestablished, so both render routes fail the one-pass input check.

The overlay dry run against synthetic HTML reached the intended pre-export boundary. The input fixture was independent of the hosted baseline.

```text
PASS exact copy delta, BOM and CRLF preserved, source intact
fixture baseline SHA-256 5ddf61fd1ad7a298e8fe22e9428e74d3d718a503f88482ed56cd0a0e97a4c45f
fixture candidate SHA-256 871fd33fad755446f05d6491ad53eb58d63956f865e75cdc62f82e6885e4146b
PASS mismatched digest rejected
PASS existing output protected
PASS duplicate original sentence rejected
PASS invalid UTF-8 rejected
```

## DT browser publish and render

1. Open the [isolated Netlify project’s Deploys tab](https://app.netlify.com/projects/rva-affiliate-friday-20261124/deploys). Verify project ID `a50104d8-243f-425a-a096-257ed1aca170` in **Project configuration → General → Project details**. In **Environment variables** verify effective preview Supabase hostname `ferlxtisjxdvkjkgkqiy.supabase.co`. Capture the hostname only. Under **Deploys** confirm the current deploy is `6b09d8ee8167d47c76e6a66b`, open it and capture the baseline ID. Stop if these checks disagree.
2. Use that deploy’s **Deploy file browser** and steps 2–4 of the committed [digest upload procedure](R5-6-DT-REQUEST-PACK.md#steps-15--publish-the-isolated-preview) to build the ready draft. The source is the pinned PR #96 overlay above. The procedure requires a local authenticated Netlify API client for the manifest export and upload; the dashboard can download HTML and publish a verified draft but cannot produce the complete parity-preserving draft by itself. Capture candidate ID and permalink, the old/new HTML digests, intact JS digest and matching functions, routes, schedules, redirects and headers.
3. Run the ordered render checks below on the draft permalink with `/health-hope-live#register` appended. In the isolated project's **Deploys** list, reopen the same evidence-pinned ready candidate, verify the isolated project and candidate ID, choose **Publish deploy**, confirm and capture the old/current IDs. If the control is absent or any earlier parity or render check fails, stop and record that exact result. Run the ordered render checks again on the alias.

### Ordered public render checks

1. Open DevTools **Network**, enable **Preserve log**, filter for `/api/health-hope-live/sessions` and load the [preview registration view](https://rva-affiliate-friday-20261124.netlify.app/health-hope-live#register) or the draft permalink from step 2. The form is public and requires no fixture account. Record the GET status, time and request ID when available. Expect a successful response.
2. At 1280 px verify that the registration section visibly contains “Register for the next Thursday session.” and there are zero visible matches for “Choose an upcoming session.” Capture the section, viewport and URL.
3. After the feed loads, open **Choose your session**. Expect exactly one enabled option with a nonempty value, for the next eligible Thursday at 6:30 PM Eastern. On November 29, 2026, this is December 3, 2026 at 6:30 PM ET (5:30 PM CT). Capture the open picker or DOM options, exact date label, enabled count and any cutoff state.
4. Repeat the copy and picker checks at 390 px. Capture the evidence, URL, candidate deploy ID, timestamp and per-check pass/fail. Leave the form unsubmitted.

```text
Run time/timezone:
Site ID and preview Supabase hostname:
Baseline, candidate and current deploy IDs:
Branch/overlay source SHA and candidate URL:
Before/after HTML digests and unchanged JS digest:
Function, route, schedule, redirect and header comparison:
Desktop copy visible/old line absent:
Desktop enabled options/count and exact label:
Mobile copy visible/old line absent:
Mobile enabled options/count and exact label:
GET status/request ID:
Screenshots and pass/fail:
```
