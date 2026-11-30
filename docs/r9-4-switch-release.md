# R9-4 Workspace Switch production release order

The supplied release record, carried in [PR #97](https://github.com/eaglevisiondigital/revitalizedacademy/pull/97) and the [Round 8 record](r8-4-switch-release.md), dates application of the Switch package to November 28, 2026 at approximately 12:15 AM CT. The package never published. The release inventory protects later work if the live deployment moves.

1. Verify that Netlify project `ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06` currently publishes `6b08f18e7db6bef5873e5d1e`. Capture project, ID, primary and immutable URL, context, state, lock and publication time. Save that exact current deploy ID as the rollback reference. If the current ID differs, stop and reconcile against the now-live release before building or publishing.
2. In the complete original release checkout, preserve all production static files, Office and authenticator modules, deployed configuration, routing and function bundles. Generate the two-path patch and check its digest before applying it. From the release checkout, run `git apply --check /absolute/path/switch.patch`, then apply it with `git apply /absolute/path/switch.patch` and use the original build process. If the patch check fails, retain the exact hunk failure and stop.

   ```sh
   git diff 79debed92925b920f9052d9c522a796bbf929223 dcb24cf58d143264c666c551555d28f3233f3a73 -- portal/index.html portal/portal.js > switch.patch
   sha256sum switch.patch
   ```

   Expected SHA-256 `2a8b85f75081929548104184ea37f04b46f5c7dd7f5b2a7ad6519181d954336f`.

3. Apply the same checked patch to the separate isolated preview release source and maintain the preview binding for all three workspaces. Require either [Route A](r9-4-switch-route-a.md) or [Route B](r9-4-switch-route-b.md) to pass on one verified immutable preview. Attach that complete proof before moving forward.
4. Stage the production candidate as a ready unpublished deploy of the same site. Record its deploy ID. Export the actual deploy objects for the currently published deploy and exact candidate. Enumerate every published file from the authoritative deploy file inventories and hash the returned bytes, preserving relative paths. Export the full effective redirect, header and edge rules in precedence order from the deployed release configuration for both deploys. The committed frozen metadata records the function inventory and expects seven redirects, 23 headers and no edge rules. Reconfirm the live ID just before running the comparator.

   ```sh
   node scripts/verify-r5-4-switch-release.cjs live-deploy.json candidate-deploy.json frozen-files.json candidate-files.json frozen-rules.json candidate-rules.json
   ```

   Retain the JSON and process exit code. Require `result=PASS`, `failures=[]`, and the exact changed paths `portal/index.html` and `portal/portal.js`. Require the frozen digests, routes, schedules and ordered effective routing rules to match. Stop on missing source, metadata, file or rule inventories or any comparison failure.
5. With both the hosted proof and exact parity gate recorded, confirm site and unpublished candidate IDs and publish that exact compared candidate. Capture before and after IDs, context, state, lock, publish time, primary URL and immutable URL. Verify the public staff portal script revision and unchanged Office route availability. If Netlify Git CD is active, subsequent pushes to the production branch can replace a manual publish. Check the current lock and record the final state.
6. If verification fails after a publish, use the previous deploy ID captured in step 1 as the rollback target via the same site's deploy record. Preserve both IDs, the restored state and timestamp, and recheck the public portal and Office route.

The [Round 9 evidence](r9-4-switch-evidence.md) records the verified live rollback reference, package inputs and release state. No production publish was attempted.
