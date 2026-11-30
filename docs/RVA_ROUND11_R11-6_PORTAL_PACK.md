# Round 11 portal acceptance

Frozen migration source `5016efd66f064ad8b1610a205ee75e5563233aec` is the GitHub head of [PR #81](https://github.com/eaglevisiondigital/revitalizedacademy/pull/81). Netlify readback pins that source to `https://6b0c1db9d084eddf86eb6790--revitalizedacademy.netlify.app` and alias `https://deploy-preview-81--revitalizedacademy.netlify.app`. The immutable deploy is a diagnostic target. Its frozen source selects `bvooallokgfktssadsrv` and its function inventory is empty. The source with the tested correction is [R10-6 `20e27ed1`](https://github.com/eaglevisiondigital/revitalizedacademy/commit/20e27ed1a10ec47efefe48f9a7e1c52cd0717f61). The fixture aliases below have zero Auth matches. Both routes currently stop before any fixture uses the target. [Fresh readback and missing inputs](RVA_ROUND11_R11-6_EVIDENCE.md).

## Route A environment steps

1. From the handoff worktree run `bash -n scripts/rva-r9-2-portal-preflight.sh` then `bash scripts/rva-r9-2-portal-preflight.sh --dry-run`. Confirm it reports the frozen source object by full SHA, prepares seven named GETs, and stops before `GET https://6b0c1db9d084eddf86eb6790--revitalizedacademy.netlify.app/portal/`.
2. Run `bash scripts/rva-r9-2-portal-preflight.sh --probe`. Record transport and origin status for the seven targets. This round all seven reported `curl_exit=56 origin_http=000 connect_http=403`. Mark every browser case `NOT REACHED` if the target is unreachable.
3. Apply the same remote entry checks as Route B. Verify a ready immutable review build of the corrected source, preview-only runtime and synthetic payment mode, matching origins, registered Office session path and the exact fixtures with named application inputs. The historical targets in this pack fail those prerequisites independently of transport.
4. After verified inputs exist and this record can pin them, execute the nine ordered browser cases under Route B using the reviewed candidate. Populate the evidence form after each case.

## Route B browser steps

1. Read the [historical deployment metadata](https://app.netlify.com/projects/revitalizedacademy/deploys/6b0c1db9d084eddf86eb6790), the [immutable runtime](https://6b0c1db9d084eddf86eb6790--revitalizedacademy.netlify.app/runtime-config.js) and the [review alias runtime](https://deploy-preview-81--revitalizedacademy.netlify.app/runtime-config.js). Record the verified source SHA, deploy ID, `deploy-preview` context, origins, project ref, and registered `/api/affiliate-office/session`. The required ref is `ferlxtisjxdvkjkgkqiy`. The evidence includes the classified historical mismatch. Stop before sign-in while an exact compatible candidate is unavailable.
2. At the [approved preview Auth project](https://supabase.com/dashboard/project/ferlxtisjxdvkjkgkqiy/auth/users), read back the [exact synthetic fixtures and required roles, grants and application inputs](RVA_ROUND11_R11-6_EVIDENCE.md#fixtures-and-preview-data). Verify normal live AAL1 and AAL2 where specified. Stop before the browser cases when a required fixture does not resolve or lacks a required role, account, workspace or course enrollment.
3. Use the [nine ordered case procedures](RVA_ROUND9_R9-2_PORTAL_CASES.md#ordered-browser-cases), which pin the exact review alias paths, named synthetic accounts, actions, expected screens and capture instructions. Capturing the user-facing UI and the Office response status and `x-nf-request-id` suffices for the Office result. Keep synthetic passwords, authenticator secrets, QR codes and passcodes private.
4. Complete the [evidence form](RVA_ROUND9_R9-2_PORTAL_CASES.md#evidence-form) in sequence. Use `r11-6-portal-<case>-<viewport>-<step>.png` to identify screen captures. Report the pass, failure or first entry precondition that prevented execution in each row.

| Case | Opening fixture | Round 11 hosted disposition |
| --- | --- | --- |
| 1. Staff routing | `rva-r4-2-staff@example.invalid` | NOT REACHED |
| 2. Health Advocate routing | `rva-r4-2-advocate@example.invalid` | NOT REACHED |
| 3. Client routing | `rva-r4-2-client@example.invalid` | NOT REACHED |
| 4. Three-role My Work | `rva-r4-2-multi@example.invalid` | NOT REACHED |
| 5. Top-level Content Library and Programs → Content Library → Courses | `rva-r4-2-staff@example.invalid` | NOT REACHED |
| 6. Course player desktop and mobile | `rva-r4-2-client@example.invalid` | NOT REACHED |
| 7. Office direct query route | `rva-r4-2-advocate@example.invalid` | NOT REACHED |
| 8. Office via Workspaces | `rva-r4-2-multi@example.invalid` | NOT REACHED |
| 9. Staff dropdown and authenticator overflow | `rva-r4-2-multi@example.invalid`, `rva-r4-2-mfa@example.invalid` | NOT REACHED |

The re-verification confirms the named historical source and browser steps. Both routes remain below the one-pass standard because the exact compatible immutable candidate and live fixture inputs have yet to be verified. [R11-6 evidence and register](RVA_ROUND11_R11-6_EVIDENCE.md).
