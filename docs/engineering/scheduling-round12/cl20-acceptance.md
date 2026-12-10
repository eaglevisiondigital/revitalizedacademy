# CL-20 hosted scheduling acceptance

CL-20 extends the [PR #160 scheduling line](https://github.com/eaglevisiondigital/revitalizedacademy/pull/160). Use the [standing 24 acceptance steps and fixture inputs](https://github.com/eaglevisiondigital/revitalizedacademy/blob/c0622a645d2a51bd04ff4b03dbda03ea82787637/docs/engineering/scheduling-next11/s11-2-one-pass-verification.md#ordered-24-steps) and the [latest continuation](https://github.com/eaglevisiondigital/revitalizedacademy/blob/3a2b2b178f80177bb7932cd24564cfef5e99be72/docs/engineering/scheduling-next18/s18-2-one-pass-verification.md). The [original 16-row preflight plan](hosted-acceptance.md) verifies environment and fixture prerequisites for the longer walkthrough.

1. Read the review ID, source SHA, state and immutable permalink from the Netlify Deploy Preview record for the candidate. The Deploy Preview must carry the isolated Supabase project `ferlxtisjxdvkjkgkqiy` and synthetic payments. Run the exact-head preflight from the candidate checkout.

   ```sh
   node scripts/staging/r12-acceptance.cjs --check-preview "$PREVIEW_ORIGIN" "$CANDIDATE_SHA"
   ```

2. The preflight verifies the served build marker and configured runtime, then checks preview Auth transport. Confirm the preview migration receipts, approved synthetic founder and Health Advocate roles, closer roster, synthetic clients, and outbound-delivery isolation against the same project before using the fixture accounts. Use separate fresh contexts and preserve the private account records in their approved store.
3. Record the 24 hosted items in order with their result, actor, route, UTC time, safe fixture IDs and observed response. A blocked item carries its unmet prerequisite and owner. The hosted totals and the local check totals are recorded separately on the CL-20 Draft PR so the evidence can cite a stable source SHA.

Step 10 requires both normal slot-conflict rejection and a provider migration or catalog receipt, with a single surviving booking. Step 20 requires both the website notice and matching receipt on the approved preview device. Step 23 requires an actual 45-minute expiry and return to open availability for the Health Advocate. Record the hosted scheduler outcome and UTC timestamps for request, deadline and decline.

The December 10 release decision allows the native receipt half of check 20 to remain owed with DT and David. The website notice and every other check require a pass. Apply the Three-way assignment migration and the Health Advocate availability migration in order on the isolated project. Verify each provider receipt and the installed functions. Record a hosted booking for each Three-way assignment path, all three client purpose types on eligible Health Advocate availability, and the signed-in D2 screen. DT verifies the evidence and publishes through the approved release route.
