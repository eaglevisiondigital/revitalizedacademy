# R7-4 Workspace Switch engineer proof

The Switch runtime source is `dcb24cf58d143264c666c551555d28f3233f3a73` on the line of Round 6 PR #114 at `b27dc1397f5afbdf90f1bb5c4227d2852b490d71`. The intended preview host is `r4-workspace-switch--revitalizedacademy.netlify.app`.

1. Run `bash scripts/check-r7-4-switch-preview.sh` from this checkout. Retain the reported runtime source, checked-out pack head, patch digest, probe time, exit code, HTTP status and effective URL. Require HTTP 200 at the exact Staff Portal URL.
2. In the engineer browser, execute [browser proof steps 1–6](r7-4-switch-route-b.md). Verify the immutable deployment and its preview bindings before entering fixture credentials. Record every case result and the common immutable deploy ID.
3. Carry the full passing record into the [release gate](r7-4-switch-release.md). The hosted proof passes only when every case passes on one verified deployment.

For the mechanical dry run, execute `bash scripts/check-r7-4-switch-preview.sh --dry-run`. Its first network step is the HTTPS GET to `https://r4-workspace-switch--revitalizedacademy.netlify.app/portal/`. The dry run checks ancestry, unchanged runtime paths, the exact two-path patch digest and the browser procedure before stopping at this boundary. See the release record for its Round 7 output and the independent input gaps.
