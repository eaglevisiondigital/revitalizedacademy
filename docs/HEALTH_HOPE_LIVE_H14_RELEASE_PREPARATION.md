# Health & Hope Live item 4 release package

## Copy delta

| Evidence | Value |
| --- | --- |
| Before, as recorded in the Round 3 bundle | `Choose an upcoming session.` |
| After, reconstructed to describe the next-Thursday-only picker | `Register for the next Thursday session.` |
| Deployable path | `health-hope-live.html` |
| Other assets | Reuse the exact deployed bytes of `js/health-hope-live.js` and all other paths. |
| Copy staging utility | [stage-registration-copy.cjs](health-hope-live-h14/stage-registration-copy.cjs) |

The exact corrected sentence was unavailable in the in-repo H&H sources and tests. The branch inventory included the dedicated H&H source `42bfbd0cbd95b28ea5d27c17b3aecaf9fa99c8f9`, weekly replay source `4ab83d276d37ea56b424e78644b42605cf1ee408`, and H14 preparation source `487aa6606b4fc45572d3e118291dcd37f4e332f1`. The historical page uses “Choose an upcoming session and join us for free. You’re welcome to register again each week.” and its fixture tests cover registration cutoff and Thursday rollover. The source on GitHub main and H14 lacks the current deployed HTML. The published isolated preview is an API deploy without a Git commit reference, so the one-sentence overlay uses the exact exported deploy HTML as input.

## Preview and production baselines

| Evidence | Value |
| --- | --- |
| Isolated preview | [rva-affiliate-friday-20261124.netlify.app](https://rva-affiliate-friday-20261124.netlify.app/health-hope-live) |
| Preview Netlify site ID | `a50104d8-243f-425a-a096-257ed1aca170` |
| Current preview deploy and rollback reference | [6b09d8ee8167d47c76e6a66b](https://app.netlify.com/projects/rva-affiliate-friday-20261124/deploys/6b09d8ee8167d47c76e6a66b) |
| Preview functions | `affiliate-friday-office`, `affiliate-friday-referral`, `health-hope-live`. No function schedules on this deploy. |
| Preview Supabase project | `ferlxtisjxdvkjkgkqiy` |
| Production Netlify site ID | `ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06` |
| Current production deploy and rollback reference | Locked deploy [6b08f18e7db6bef5873e5d1e](https://app.netlify.com/projects/revitalizedacademy/deploys/6b08f18e7db6bef5873e5d1e) |
| Production function baseline | [15 functions, route metadata and three schedules](health-hope-live-h14/production-functions-baseline.json) |
| Production Supabase project | `voalfpxiyznnqfcqcymd` |

The Netlify connector confirmed both current deploy IDs. The managed environment reported restricted policy, enforced, with an empty custom allowlist and the package-manager preset. Direct HTTPS to the isolated preview failed with `curl: (56) CONNECT tunnel failed, response 403` and HTTP status `000`. The exact-host environment request returned `Could not verify the selected instance. No settings changed.` with error code `INVALID_ARGUMENT`. The follow-up check reported revision `1`, state `enforced`, and custom hosts `[]`. The authenticated Netlify connector exposes deploy reads and lacks deploy upload or publish operations. The shell has no Netlify credential binding. As a result, the new preview deployment, its exact HTML digests, and rendered acceptance are pending the allowlist gap and an authenticated publish path scoped to the isolated site.

## Preview execution order

1. Export the full current isolated-site deploy, including its function payloads, route metadata, schedules, headers and redirects. Capture the immutable deploy ID and a digest manifest. Verify that the baseline uses the preview Supabase project.
2. Use the utility to stage the only intended public-file change. Pass the HTML SHA-256 from the reviewed export. It requires the before sentence exactly once and writes to a fresh output path.

   ```sh
   node docs/health-hope-live-h14/stage-registration-copy.cjs \
     preview-baseline/health-hope-live.html "${preview_html_sha256}" candidate/health-hope-live.html
   ```

3. Compare the complete candidate and baseline inventories. Require one differing file digest and equality for all other public files, three function digests, routes, redirects, headers and schedules. Preserve the original bytes for recovery. Create a draft deploy bound to the isolated site ID, check it is ready and compare its deploy metadata, then publish to that isolated site.
4. Open the rendered page on desktop and mobile. Verify the new intro exactly and record the immutable deploy URL. Wait for `GET /api/health-hope-live/sessions` and count the picker options with a nonempty value. Require exactly one and confirm that its date and start time are the next eligible Thursday at 6:30 PM Eastern. Save the session feed status, offered date and screenshot. Use the picker without submitting a registration.

## Production execution order after explicit release approval

1. Capture the current locked production deploy ID immediately before assembly and preserve it as the rollback reference. If another incident release superseded the baseline listed above, refresh the full inventory and carry forward its exact bytes and function digests.
2. Re-apply the copy delta only against the verified production export. Check that the exact preview-approved sentence is the sole rendered copy delta. Require the same complete manifest comparison as above, including all 15 functions, route definitions and three schedules. The published production JavaScript, routing and runtime configuration supply the rollover behavior. The copy package contains no migration, environment edit, payment change, provider activation or contact action.
3. Create an unpublished candidate for the existing production site and capture the available-file and function manifests. Verify the candidate and the next-Thursday-only picker as in preview, then publish the verified candidate and record the deploy ID and permalink. Recheck the public page, picker and function metadata after publication.
4. If a published candidate needs recovery, use the pinned previous deploy inventory to package and verify the exact original public HTML with the same functions, routes, schedules and remaining public files. Release that forward-revert candidate and recheck its live page and API. A failed unpublished candidate leaves the live deployment in place.

## In-environment verification

- Historical source `42bfbd0cbd95b28ea5d27c17b3aecaf9fa99c8f9`. The H&H feature, scope and integrity suite passed 36 of 36 tests after restoring the lockfile dependencies from the offline npm cache. The historical production-vitality build generated 448 files locally.
- The new copy utility passed syntax checking and five fixture checks covering rendered DOM text, byte preservation with UTF-8 BOM and CRLF, exact-one matching, invalid encoding, baseline digest mismatch and existing output protection.
- The fixture and historical tests provide local evidence. The isolated preview remained on its original deploy and production release was held.
