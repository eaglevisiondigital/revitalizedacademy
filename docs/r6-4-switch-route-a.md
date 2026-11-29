# R6-4 Workspace Switch engineer proof

The runtime source is `dcb24cf58d143264c666c551555d28f3233f3a73`. Run from the Round 6 proof branch against the isolated `r4-workspace-switch--revitalizedacademy.netlify.app` host.

1. From the checkout run `bash scripts/check-r6-4-switch-preview.sh`. It checks the runtime source ancestry, tracked files, patch digest and browser proof document before the first HTTPS request. Retain the source, checked-out head, patch digest, timestamp, curl exit, HTTP status, and effective URL printed by the script. Advance on HTTP 200 at the exact URL.
2. In the engineer browser execute steps 1–6 of the [browser proof](r6-4-switch-route-b.md) using the listed fixtures. Use a fresh isolated browser context per identity and save the specified evidence. Stop before credentials if deployment identity, preview bindings, or fixture state is unverified.
3. Record one per-step result and the common immutable deploy ID. Require all cases to pass on that deployment before authorizing the release comparison.

## Mechanical staging dry run

Run `bash scripts/check-r6-4-switch-preview.sh --dry-run`. The expected boundary is the first HTTPS GET to `https://r4-workspace-switch--revitalizedacademy.netlify.app/portal/`. The dry run validates the local staging steps and deliberately stops before that request.

The managed environment reported enforced restricted networking with `allowed_hosts=[]` and `presets=["package_managers"]` at the start. Both the intended alias and historical PR #104 preview probe returned curl exit 56, HTTP 000 and proxy CONNECT 403. Netlify's five latest site deploys show unrelated branches, led by Office recovery deploy `6b0c1f0ebd18819b88c1e767`. That record does not establish an immutable Switch candidate. Preview Auth lookup by R6-2 found zero identities for the four planned aliases. The pack has exact URLs, expected results, and evidence fields. The exact matching immutable preview and provisioned fixtures remain independent inputs, so the pack does not meet the one-pass input-existence standard.
