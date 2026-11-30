# Round 9 Founder Roadmap determination

## Predecessor statement

GitHub resolved [PR #128](https://github.com/eaglevisiondigital/revitalizedacademy/pull/128) and `codex/rva-r8-5-founder-20261129` to `5cb73e74801a5b92b67fafb5d1b5b89494a83ed5`. The [PR #123 final register and staging inventory](https://github.com/eaglevisiondigital/revitalizedacademy/tree/71c6fb125692e97054f402aae5444371f85c8b88/docs/health-hope-live-h14) assigned the authority/renewal determination, preview prerequisites, and two hosted checks to this line. [PR #117](https://github.com/eaglevisiondigital/revitalizedacademy/pull/117) was `92bba5b08dd7d108c9100b9bf742ff5a88cc2740`. [PR #103](https://github.com/eaglevisiondigital/revitalizedacademy/pull/103) was `f243fb02bf38a1bedea8ab31cc0a17bc2d7e1a64` and held the Advocate Office release record. [PR #98](https://github.com/eaglevisiondigital/revitalizedacademy/pull/98) was `cde4d147b33b28e3423812273548eed57f6923b5` and provides the [calendar specification](THURSDAY_ROLLOVER.md), including its four preview SQL cases. The excluded Roadmap assignment file was never used.

R8-5 used Monday, November 30 at 12:00 PM CT as the supplied verified-through marker. It found zero active direct Founder grants, left the live authority unidentified and outlined a future build. Its final statement is reproduced verbatim from [R8-5-VERIFICATION.md](https://github.com/eaglevisiondigital/revitalizedacademy/blob/5cb73e74801a5b92b67fafb5d1b5b89494a83ed5/docs/health-hope-live/R8-5-VERIFICATION.md#final-consequence-statement).

> The production grant records inspected show no new lapse at Monday, November 30, 12:00 PM Central. The latest identified Founder grants expired November 13 at 5:00 PM Central. No inspected grant was active immediately before noon, and none can be renewed by the Thursday calendar job. The authority behind any separate verified Monday window remains unidentified. Resolving it requires the exact deployed protected entry point mapped to its live grant predicate and a redacted, timestamped read-back of the authority and affected roles.
>
> The two historical Founder reviewers are already outside the known grants' windows. The live context checks deny protected reads and cited-feedback writes after expiry with SQLSTATE 42501. The October renderer evidence records a purge of protected state. The specific browser display for a separate November authority needs a preview equivalent of that route and fixture.
>
> The allowlist step permits network access for staged evidence runs. It does not extend access and does not supply the missing deployment and fixture inputs. R8-5 owns exact preview matching and sample proof with R8-2's fixture work. No executable extension or build authorization row is supported by the current evidence.

## Production determination

Supabase read-only transactions ran on production `voalfpxiyznnqfcqcymd` at `2026-11-30 01:12:17.894004+00` (Sunday 7:12 PM CT). The read used `starts_at <= timestamp AND expires_at > timestamp` and the V3 `active` flag, evaluated both at query time and at `2026-11-30 17:59:59.999999+00`. It grouped historical reviewers by role and latest expiry without returning their identities.

```text
authority                           rows expired active_now active_before_noon future_starts noon_boundary latest_expiry (UTC)
private.roadmap_saved_review_grants    3       3          0                  0             0             0 2026-10-27 17:00:00+00
private.roadmap_alex_review_grants     4       4          0                  0             0             0 2026-11-13 23:00:00+00
private.roadmap_v3_review_grants       0       0          0                  0             0             0 —
historical Founder reviewers: 2; both have zero active direct grants and latest expiry 2026-11-13 23:00:00+00
private.roadmap_b6_grant_events: 3 rows, 0 active, last expiry 2026-10-22 13:45:00+00
private.roadmap_processing_grants: 4 rows, 0 active, last expiry 2026-10-31 16:00:00+00
42 Roadmap/Founder authority timing columns (starts, expires, approved windows, revoke_by, generation_until, review_until):
exactly_noon=0 at_or_after=0
```

There is no Monday-noon authority in the live production Roadmap grant, review-scope and contract timing records. The source of that date is the supplied window carried in the [Round 5](R5-5-VERIFICATION.md), [Round 6](R6-5-VERIFICATION.md), [Round 7](R7-5-VERIFICATION.md), and [Round 8](R8-5-VERIFICATION.md) records. The scoped routine definitions contained no deadline literal and no production cron command named a Roadmap/Founder authority or the noon deadline. The direct predicates evaluate live time on request and the records contain neither a noon expiry nor a noon start. The only recurring rollover is for the Health & Hope event calendar.

Both Founder reviewer roles lost their latest exact-document authorization at the exclusive end instant on November 13 at 5:00 PM CT. These are expired, recorded grants. The older saved-review replacement and restoration records also expired at their October caps. This inspection concerns the protected Roadmap read and cited-feedback permissions. General portal login and other academy roles are outside these grant predicates.

| Protected operation | Production predicate and visible evidence |
| --- | --- |
| Saved Roadmap read/list | `public.roadmap_saved_review` delegates through `private.roadmap_saved_review_api` to the applicable context. `private.roadmap_saved_review_context` rejects `g.expires_at<=clock_timestamp()` as SQLSTATE `42501`, `Saved report review unavailable`; expiry during validation returns `Saved report review expired`. The list filters denied grants. The [October runner source](https://github.com/eaglevisiondigital/revitalizedacademy/blob/c93d1ae0bfee91399e289255f61ca38ee937b522/portal/portal-roadmap-saved-review.js#L86-L98) displays `No active saved-review authorization for this account.` when the list is empty or `Saved review unavailable. Check the current session and separate review window. No processing was requested.` when authorization fails. |
| Cited-feedback submission | The `review` operation calls the same saved context with `p_write=true` and rechecks it before persisting. Exact-document review uses `private.roadmap_alex_review_context`: `Independent exact-document review denied`, or `Review expired during validation`, both `42501`. The wrapper masks denied requested reads/reviews as `Saved report review unavailable` with the same SQLSTATE. The [October renderer](https://github.com/eaglevisiondigital/revitalizedacademy/blob/c93d1ae0bfee91399e289255f61ca38ee937b522/portal/portal-roadmap-processing.js#L38) clears the protected document and unsaved feedback at expiry. No cited feedback can be saved through the expired grants. |
| V3 saved read and cited feedback | `private.roadmap_v3_review_context` rejects missing/inactive/out-of-window grants as `42501`, `Independent exact V3 saved review denied`. No direct V3 grant row exists. |

The exact screen served by the locked production build is unverified. Its Netlify deploy metadata had `commit_ref=null`, and no authorized Founder browser session was used. A read-back of the deployed `/portal/` entry and its actual protected module bytes, plus a hosted synthetic equivalent with the same predicate, would settle the live browser wording. The October source and the local renderer regression establish the UI behavior for that source.

## Renewal, jobs and protective checks

Read-only audit lookup on production returned the latest grants issued by the October-only routines.

```text
private.roadmap_saved_review_renew
grant audit 2026-10-23 12:49:19.407685+00 -> expires 2026-10-24 13:00:00+00
requires original expiry 2026-10-22 22:00:00+00; proposed expiry > clock_timestamp() and <= 2026-10-24 13:00:00+00
private.roadmap_saved_review_restore_tuesday
grant audit 2026-10-26 12:09:42.653475+00 -> expires 2026-10-27 17:00:00+00
requires the October replacement and proposed expiry exactly 2026-10-27 17:00:00+00, still in the future
```

The replacement's source migration is `20261023012739_roadmap_saved_review_replacement_window.sql` on `c93d1ae0bfee91399e289255f61ca38ee937b522`. Its production ledger records `20261023023401`. The audit proves successful issuance times. No separate later unsuccessful invocation history was returned. The catalog returned two active immutable triggers on each of the three direct grant tables. The exact-document table has `CHECK (expires_at = '2026-11-13 23:00:00+00')`. The only variable-expiry direct writer was `public.roadmap_b4('saved_review_issue',…)` → `private.roadmap_b4_saved_read_owner_api`. Its independent Owner guard checks AAL2, the operation rejects replacement or renewal of an existing grant, and production's `canonical_owner_authority_enabled=false` plus zero active fictional scopes holds issuance. Preview had no processing control row and zero fictional scopes. A November forced renewal is inapplicable. The predecessor four Thursday-boundary checks cover only the event calendar. The [build commission](R9-5-FOUNDER-RESTORATION-BUILD.md) packages a scoped successor.

Production pg_cron reported appointment reminders `*/15 * * * *`, journey automation `*/5 * * * *`, and `rva-hhl-weekly-schedule` at `7 * * * *`, all active. The weekly calendar job's latest read-back was `2026-11-30 01:07:00.015744+00`, `succeeded`. On production the weekly config returned `rows=1 enabled=1`, ledger `20261124160416`. Preview `ferlxtisjxdvkjkgkqiy` returned `rows=0 enabled=0`, ledger `20261127222801`, two inactive reminder/journey jobs and no weekly job. `private.hhl_ensure_weekly_sessions` is installed on both projects and advances event dates under the specification's Thursday rules.

Netlify metadata confirmed production deploy `6b08f18e7db6bef5873e5d1e` and Office preview `6b0c1f0ebd18819b88c1e767` both list `health-hope-live-worker`, `health-hope-live-retention` and `payment-worker` at `* * * * *`. Candidate `6b0c1db9d084eddf86eb6790` and isolated Health & Hope deploy `6b09d8ee8167d47c76e6a66b` list zero schedules. Production request logs in `[01:00,01:10)` UTC returned 10 worker and 10 retention invocations, all `has_function_invocation=true` with `200`. Request status establishes invocation. The [worker source contract](THURSDAY_ROLLOVER.md#deployment-inventory) covers event delivery and retention. None of these jobs extends a Founder grant.

Preview's no-grant equivalent was exercised in four separate read-only SQL transactions on `ferlxtisjxdvkjkgkqiy`. Calls to the saved and exact-document contexts with a nonexistent fictional identifier and each of `p_write=false` and `p_write=true` all returned `42501: Founder review unavailable`, at `roadmap_b4_actor` during context initialization. This is the unauthorized entry denial. An enrolled synthetic reviewer with an expired grant, the exact deployed screen, and the authenticated error are covered by the still-open hosted inputs. The October renderer suite from the archived Git commit passed all six synthetic cases, including `expiry clears private report and denied roles have no launcher` and the cited-feedback-only case.

## Final consequence statement

> Nothing changes at Monday, November 30, 12:00 PM CT for the protected Founder Roadmap permissions. Both historical Founder reviewer roles are already outside the windows of their recorded grants. The latest grant for each expired November 13 at 5:00 PM CT. The read and cited-feedback guards reject expired grants with SQLSTATE 42501. The saved-review renderer code omits denied rows and clears private reports and unsaved feedback at expiry. The exact currently deployed browser wording still needs the deployed module bytes and a matching authenticated synthetic run.
>
> No live production Roadmap authority governs Monday noon. The date comes from the round's verification record. Production read-back found zero matching timing records across 42 authority columns, no Founder renewal job and no active direct grant. The Thursday schedule runs the Health & Hope calendar. The October helpers cannot renew either historical review scope, and V3 fresh issuance is held.
>
> `BUILD` to DT commissions R9-5's scoped restoration build. Access can return through a separately authorized release and exact grant issuance for the two approved reviewer roles after the preview proof. Adding the preview host to the allowlist allows requests to that host. R9-5 still needs an exact isolated candidate, synthetic authenticated identity and sample grant to run the two hosted checks. Neither proof itself changes production access.

## Content Library placement and tests

`portal/portal-shell.js:35–36` exposes the top-level **Content Library** and the **Programs > Content Library** shortcut. Lines 137 and 218 target `program-content-panel` for both entries. The heading, Knowledge Base button and dialog are in `portal/index.html:2590`, `2600` and `1779`. This closes management placement by inspection. The knowledge content source remains an independent product decision. Both [hosted steps](R9-5-AAL2-PROOF.md) include the rendered tab.

```text
node --test tests/portal-content-library.cjs
✔ Content Library and Programs shortcut open the same courses and knowledge tools
tests 1, pass 1, fail 0
node --test tests/roadmap-saved-review-renewal.cjs (archived historical review source)
tests 6, pass 6, fail 0
npm run build (explicit local configuration)
{ files: 321, environment: 'local' }
built top-level Content Library: true
npm run check:js
81 JavaScript files pass syntax checks.
```

## Remainders

```text
Codex environment host allowlist; David; add host 6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app to the revitalizedacademy Codex environment's restricted HTTP custom host list
Founder AAL2 and Content Library proof inputs; R9-5; no matching immutable deploy, preview Auth fixture, or synthetic saved grant was verified. Both alias reservations returned zero matches. Supported Auth Admin and deploy transport are unavailable and the approved candidates lack the required source.
Founder Roadmap AAL2 hosted run; R9-5; it is a hosted proof run awaiting the allowlist step
Content Library rendered-tab run; R9-5; it is a hosted proof run awaiting the allowlist step
```

The proof inputs are an independent staging gap. `BUILD` commissions future work and carries no production extension authorization row in this register. The handoff remains open on hosted readiness.
