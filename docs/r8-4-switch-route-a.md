# R8-4 Workspace Switch engineer proof

The runtime source is `dcb24cf58d143264c666c551555d28f3233f3a73`. Round 8 checked the two runtime paths against Round 7 PR #120 at `2f150ae313566c374014de01f0a894fd8dbe96a0`. The proof-pack commit and observed output are in the [Round 8 handoff record](r8-4-switch-release.md).

1. Run `bash scripts/check-r7-4-switch-preview.sh` from the Round 8 checkout. The first HTTPS request is `GET https://r4-workspace-switch--revitalizedacademy.netlify.app/portal/`. Preserve source SHA, pack checkout SHA, patch digest, time, curl exit, HTTP code and final URL. Require HTTP 200 at that exact URL.
2. Perform steps 1 through 6 of the [Round 8 browser proof](r8-4-switch-route-b.md) in order. They specify the deployment and Supabase binding checks, fixture identities, both viewports, expected states, request evidence and per-case record.
3. Attach the complete passing record from one verified immutable deployment to the [Round 8 handoff record](r8-4-switch-release.md) before entering the release procedure.

Use `bash scripts/check-r7-4-switch-preview.sh --dry-run` from the same checkout for the mechanical local check. It checks source ancestry, unchanged runtime paths and the patch digest before stopping at the first HTTPS GET. Round 8 reviewed the refreshed browser procedure and independently tested the existence of its inputs. The immutable deployment was unestablished, and the four named Auth identities were absent on preview. This route remains incomplete under the one-pass standard.
