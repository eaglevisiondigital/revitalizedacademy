# R9-4 Workspace Switch engineer acceptance

The [handoff record](r9-4-switch-evidence.md) identifies the checkout verified in this round. The runtime source is `dcb24cf58d143264c666c551555d28f3233f3a73`. The expected project is Netlify `ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06` and the known probe URL is `https://r4-workspace-switch--revitalizedacademy.netlify.app/portal/`. This alias has no verified immutable Switch deploy in the current record. The expected fixture project is `ferlxtisjxdvkjkgkqiy`.

1. From the handoff checkout run `test -s docs/r9-4-switch-route-b.md && bash scripts/check-r7-4-switch-preview.sh`. The checker verifies the runtime-source ancestry, both checked-in runtime paths and the patch checksum `2a8b85f75081929548104184ea37f04b46f5c7dd7f5b2a7ad6519181d954336f`, then sends the first network request, `GET https://r4-workspace-switch--revitalizedacademy.netlify.app/portal/`. Retain the source SHA, checkout SHA, patch digest, UTC probe time, curl exit status, HTTP status and final URL. Require origin HTTP 200 at the exact URL.
2. Complete [browser acceptance](r9-4-switch-route-b.md) steps 1 through 7 in order in this same run. Retain the immutable deploy ID, the three project-binding observations, four fixture readbacks, and each case's evidence. If a prerequisite cannot be verified, end the run there and record the specific blocker.
3. Preserve the combined record, quoting the evidence for each case. The [production release order](r9-4-switch-release.md) requires this passing record from one immutable preview deployment and a separate frozen-inventory comparison.

For the mechanical staging check, run `test -s docs/r9-4-switch-route-b.md && bash scripts/check-r7-4-switch-preview.sh --dry-run`. The first HTTPS request is the exact boundary. The staging check verifies artifacts on disk. It does not confirm an immutable deploy or Auth accounts.

The historical alias and four intended aliases are exact inputs but cannot be verified as usable. This pack remains incomplete under the one-pass standard until the candidate and fixtures are available and verified.
