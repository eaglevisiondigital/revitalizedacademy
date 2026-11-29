# R6-6 Health & Hope Live item 4 preview

## Source and executed evidence

GitHub identifies PR #105 at `67671394a9b926b1be460b9c5d9d2e149e672fe8` as Round 5 Health & Hope Live, based on PR #101 at `f86a1017a71c0acb3afdab474a360270baf057f5`. The supplied PR #102 is the portal handoff at `ad5528e801968154e809905b6218ea22c1405e04`. The copy overlay was committed in PR #96 at `8094bc952694958ad8f314f50a531672473cf056` and inherited by the Round 6 branch. Its exact delta is “Choose an upcoming session.” → “Register for the next Thursday session.” The new sentence was explicitly reconstructed from the next-Thursday-only registration behavior. The committed overlay changes the HTML and preserves the deployed JavaScript. [PR #105](https://github.com/eaglevisiondigital/revitalizedacademy/pull/105) · [PR #101](https://github.com/eaglevisiondigital/revitalizedacademy/pull/101) · [PR #102](https://github.com/eaglevisiondigital/revitalizedacademy/pull/102) · [PR #96](https://github.com/eaglevisiondigital/revitalizedacademy/pull/96)

Round 5 delivered the browser and production packages, five passing local checks, and a preview publish attempt that stopped at the file export prerequisite with CONNECT 403. The corrected preview candidate and rendered acceptance evidence were outstanding.

In Round 6 the Netlify connector returned the isolated site `a50104d8-243f-425a-a096-257ed1aca170` with current deploy `6b09d8ee8167d47c76e6a66b` in state `ready`. Its deploy metadata identified no Git branch or commit and three functions, eleven routes, and zero schedules. The environment reported custom hosts `[]` with preset `package_managers`. At the publish pipeline's first network step (complete baseline manifest export), GET `https://api.netlify.com/api/v1/sites/a50104d8-243f-425a-a096-257ed1aca170/files` returned exit 56, `CONNECT tunnel failed, response 403`, `origin=000 connect=403`. No upload was attempted. At the browser run's first network step, GET `https://rva-affiliate-friday-20261124.netlify.app/health-hope-live#register` returned the same proxy denial. The connector exposes read operations for the isolated deploy; it cannot export or upload the manifest. [Current isolated deploy](https://app.netlify.com/projects/rva-affiliate-friday-20261124/deploys/6b09d8ee8167d47c76e6a66b)

## DT publish procedure

1. In the authenticated Netlify session open the isolated project's [Deploys](https://app.netlify.com/projects/rva-affiliate-friday-20261124/deploys). In **Project configuration → General → Project details** confirm `a50104d8-243f-425a-a096-257ed1aca170`. In **Environment variables** verify effective preview Supabase hostname `ferlxtisjxdvkjkgkqiy.supabase.co`, recording only the hostname. In Deploys open `6b09d8ee8167d47c76e6a66b` and confirm it is current. Capture project, hostname and baseline deploy ID. A different current deploy requires a new baseline reconciliation.
2. Assemble a ready draft using steps 2–4 in [the committed digest-upload procedure](R5-6-DT-REQUEST-PACK.md#steps-15--publish-the-isolated-preview). Use the overlay inherited from the pinned Round 5 source tree above. The dashboard supplies the HTML download and shows deploy status. The manifest export and digest upload require an authenticated Netlify API client. A signed-in browser alone cannot create this complete draft from the recorded direct-upload baseline. Record the new draft ID, file and function parity evidence, and the input/output HTML digests before continuing.
3. Open the ready draft's permalink with `/health-hope-live#register` appended and run the rendered checks below. Back in **Deploys**, open that exact ready draft, confirm the isolated project and candidate ID, select **Publish deploy**, then confirm. Capture previous and current deploy IDs and repeat the rendered checks against the alias.

## Rendered checks

Run these steps on the [isolated preview registration page](https://rva-affiliate-friday-20261124.netlify.app/health-hope-live#register). The form is public and requires no fixture.

1. Open DevTools **Network** with **Preserve log** and filter for `/api/health-hope-live/sessions`. Load the exact URL and capture the GET status, time and request ID when present. Expect a successful response.
2. At a 1280 px viewport, verify the registration section visibly contains exactly “Register for the next Thursday session.” and has zero matches for “Choose an upcoming session.” Capture the registration section and URL.
3. Open **Choose your session** once sessions load. Count the selectable options with nonempty values. Expect exactly one enabled option for the next eligible Thursday at 6:30 PM Eastern. For the Round 6 November 29 anchor, expect December 3, 2026, 6:30 PM ET (5:30 PM CT). Capture the open picker or the DOM options, exact date label, enabled count and evidence of any cutoff state.
4. Repeat steps 2–3 at 390 px. Record each check's pass/fail, evidence URL, candidate deploy ID and timestamp. Leave the registration form unsubmitted.

The ordered public render segment is staged, but its corrected published deploy does not exist. The Route B publish procedure additionally requires the Netlify API export and upload path, so this package has not passed one-pass verification.

## Local staging verification

The isolated baseline is a direct upload with no Git reference. This local run exercised the PR #96 overlay inherited unchanged by source head `67671394a9b926b1be460b9c5d9d2e149e672fe8` with a synthetic HTML file. The live overlay input and candidate manifest could not be staged because the file export stopped at the network boundary recorded above.

```text
PASS exact copy delta, BOM and CRLF preserved, source intact
fixture baseline SHA-256 05f7de7d30c783eb743e0eae0480dbec0670be377e542c3bf0449be08bd56161
fixture candidate SHA-256 bf45d09ffc715a996776dca755aa950963654850fbe2353a439be55996953c96
PASS mismatched digest rejected
PASS existing output protected
PASS duplicate original sentence rejected
PASS invalid UTF-8 rejected
```
