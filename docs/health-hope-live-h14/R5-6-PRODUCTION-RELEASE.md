# Health & Hope Live item 4 production release record

The release artifact is a single exact replacement in `health-hope-live.html`, applied by [the PR #96 staging utility](stage-registration-copy.cjs). Preserve the deployed bytes of `js/health-hope-live.js` and use the existing registration routing and Thursday schedule. The replacement “Register for the next Thursday session.” was reconstructed from the next-Thursday-only picker. The exact before line is “Choose an upcoming session.”

## Release order after David authorizes release

1. Attach the [isolated preview proof](R5-6-DT-REQUEST-PACK.md), including both rendered checks and the new isolated deploy ID. The R5-6 environment verified the baseline deploy metadata and received a CONNECT 403 on both the isolated preview and Netlify files API. The candidate and live acceptance records therefore still require execution.
2. Read production project `ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06`, then pin the immediately previous deploy ID, state, lock status and deploy permalink. The locked production baseline read in R5-6 was [6b08f18e7db6bef5873e5d1e](https://app.netlify.com/projects/revitalizedacademy/deploys/6b08f18e7db6bef5873e5d1e). This package uses the fresh current inventory, including any separately approved changes shipped after that observation. Capture the complete manifest, deployed routing/headers, function digests and schedules, and the effective production Supabase hostname `voalfpxiyznnqfcqcymd.supabase.co`. [Recorded function baseline](production-functions-baseline.json)
3. Export the pinned production HTML and run the staging utility with its reviewed SHA-256. Retain the baseline HTML and both digests. The candidate must change exactly one path. Compare the full manifest, including the original JavaScript digest, all function digests, all routes, the three recorded schedules or their reviewed successors, headers and redirects. Any additional diff stops the release. Use production’s current files and functions for this artifact.
4. Create a draft against the production site using its reviewed full manifest and verify in Netlify that the new HTML is the sole changed file. Review the candidate’s public registration section and sessions feed using the rendered checks from the request pack without submitting a registration. Capture the candidate ID and proof before publishing.
5. Publish the verified candidate after authorization and capture the live deploy ID, the actual lock status and the public page and picker evidence. Recheck function and routing metadata against the approved candidate. A failed unpublished deploy leaves the live alias on its previous deploy.

## Recovery

If the published candidate needs to be rolled back, use the pinned previous deploy ID from step 2 as the rollback source of truth. Create a forward-revert draft from the current production manifest with the previous deployment’s original `health-hope-live.html` bytes. Require an HTML-only diff, reconcile any intervening approved deploy before release, and re-verify production’s registration page and API after recovery. Record the bad deploy ID, previous deploy ID, recovery deploy ID and the restored HTML SHA-256.

The production release requires a passing isolated preview record and David’s release authorization. R5-6 made no production changes.
