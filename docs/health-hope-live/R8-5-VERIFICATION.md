# Round 8 Founder Roadmap verification

## Opening record

GitHub refs and branch ancestry identify #117 at `92bba5b08dd7d108c9100b9bf742ff5a88cc2740`, `codex/rva-r7-5-founder`. The R7 final register is `765a88bbfbb9e3ba60b77e5a4edeaf2b600c6bc4:docs/health-hope-live-h14/R7-FINAL-BLOCKER-REGISTER.md`. The actual Founder lineage is #112 `0d77da75b74470469c26dc7cbaae107a3b5dfe2e`, #106 `cdc9e9675be542d9dbbb50d430b0b8d647840562`, #100 `cc2b913d9fd11e9f022460a876f273c59be8ce39`, and #98 `cde4d147b33b28e3423812273548eed57f6923b5`. GitHub resolves #103 to `f243fb02bf38a1bedea8ab31cc0a17bc2d7e1a64`, outside the Founder ancestry. The excluded Roadmap assignment file was neither opened nor used.

The R7 register left forced renewal, exact AAL2 and Content Library inputs, and the two hosted runs open. The consequence statement from [the committed Round 7 record](R7-5-VERIFICATION.md) is quoted below.

> ## Monday noon consequence
>
> **Lapse.** Monday, November 30 at noon Central is the end of the verified access window supplied in the bundle. Whether access actually lapses then is undetermined. The production catalog shows an active Health & Hope calendar job and the October-capped `private.roadmap_saved_review_renew`. The R6 inspection found zero November 30 18:00 UTC matches in its inspected grant tables. The code and the accessible records leave the live authority for that Noon Central deadline unidentified. The calendar cutoff advances event eligibility and supplies no evidence of perpetual Founder renewal.
>
> **Breakage.** If an applicable grant expires and is not renewed, the affected grant holder would lose the protected saved Roadmap read and cited-feedback controls that depend on active grant validation. The separately audited [October replacement package](https://github.com/eaglevisiondigital/revitalizedacademy/blob/c93d1ae0bfee91399e289255f61ca38ee937b522/docs/ROADMAP_REVIEW_REPLACEMENT_PACKAGE_2026-10-22.md) documents that expiry purges protected state. The November grant authority, exact affected users and surfaces, visible error text, and whether this behavior occurs at noon or at a Thursday cutoff are undetermined.
>
> **Recovery.** The allowlist step permits a new hosted connection attempt. It changes no grant and does not by itself restore access. R7-5 owns the forced Thursday-boundary renewal on the isolated authority once the actual November control, its preview counterpart, the exact synthetic subject and consent, and any required independent operator are identified. Verify the granted sample and renewed expiry before and at December 3, 5:30 PM Central (23:30 UTC), using that applicable authority. Any production grant extension or deployment of a new perpetual Roadmap authority requires David's separate authorization under the bundle's production gates. A forced run of the October helper would test a fixed-purpose window that ends October 24, and was not executed.

## Production and preview read-back

At 3:33 PM Central on November 29, read-only SQL returned the following direct grant summary on production `voalfpxiyznnqfcqcymd`.

```text
rows_at_or_after_noon=0 rows_active_before_noon=0 historical_founders=2
saved        UTC 2026-10-22 22:00; 1 grant
saved        UTC 2026-10-24 13:00; 1 grant
saved        UTC 2026-10-27 17:00; 1 grant
Alex review  UTC 2026-11-13 23:00; 4 grants; 2 distinct Founder reviewers
V3 review    0 grants
```

The boundary count used the union of saved review, Alex review and active V3 grants. A broader count across 27 discovered expiry, deadline and end columns on Roadmap/Founder authorities returned zero records at or beyond `2026-11-30 18:00:00+00`. B6 and processing grants also all expired in October. The preview project `ferlxtisjxdvkjkgkqiy` returned zero matching saved, Alex, V3, B6 and processing grant rows.

`private.roadmap_saved_review_renew(uuid,timestamptz,uuid,uuid,text)` is the fixed-purpose October helper documented by migration `20261023012739_roadmap_saved_review_replacement_window.sql` on `c93d1ae0bfee91399e289255f61ca38ee937b522`. Its live guard requires an original expiry at October 22 22:00 UTC and rejects `p_expires<=clock_timestamp()` or `p_expires>'2026-10-24T13:00:00Z'`. The replacement grant's audit entry is `2026-10-23 12:49:19.407685+00` and its expiry is `2026-10-24 13:00:00+00`. The later `private.roadmap_saved_review_restore_tuesday` issued a grant on `2026-10-26 12:09:42.653475+00` constrained to `2026-10-27 17:00:00+00`. The read-back records issuance audit times and contains no separate later invocation log.

All three production pg_cron jobs were active: appointment reminders at `*/15 * * * *`, journey automation at `*/5 * * * *`, and `rva-hhl-weekly-schedule` at `7 * * * *`. None of their commands referenced Roadmap, Founder or renewal. The weekly job most recently returned `start_time=2026-11-29 21:07:00.016741+00 status=succeeded`. Production had an enabled weekly config row and ledger `20261124160416`; preview had no config row or matching job and had ledger `20261127222801`. The [rollover specification](THURSDAY_ROLLOVER.md) identifies the calendar-only generator `private.hhl_ensure_weekly_sessions`, present in both catalogs. Netlify's deploy metadata reported these schedules:

```text
Locked production 6b08f18e7db6bef5873e5d1e:
  payment-worker                  * * * * *
  health-hope-live-worker         * * * * *
  health-hope-live-retention      * * * * *
Office preview 6b0c1f0ebd18819b88c1e767: same three schedules
Migration preview 6b0c1db9d084eddf86eb6790: []
Isolated Health & Hope deploy 6b09d8ee8167d47c76e6a66b: []
```

Netlify function request logs for 3:00–3:32 PM Central on November 29 returned 32 delivery worker invocations and 32 retention worker invocations on the production site. All 64 had `has_function_invocation=true` and HTTP `200`. The same named log query on the isolated Health & Hope site returned `list=null`. Runtime flag values are unestablished by request status.

### Failure shape

Both read and cited-feedback operations call the applicable context checks. `private.roadmap_saved_review_context` rejects expired grants with PostgreSQL SQLSTATE `42501`, message `Saved report review unavailable`. Expiry during validation instead returns `Saved report review expired` with the same SQLSTATE. `private.roadmap_alex_review_context` uses `Independent exact-document review denied`, or `Review expired during validation` when expiry passes during validation, also `42501`. The saved-review list can omit denied rows, and the audited October renderer purges protected report and feedback state on expiry. The protected operations stop at the grant's expiry. There were zero qualifying affected accounts at Monday noon in these tables and two historical Founder reviewers. The exact browser display for the claimed November window requires the actual hosted path and equivalent synthetic subject.

## Protective actions and extension review

The two-project configuration and Netlify schedule inspection are above. The earlier four PostgreSQL calendar checks prove the Thursday event boundary, independently of Founder renewal. No relevant forced renewal is in the predecessor records. The available preview authority has zero candidate grants and the live helper requires a historical October grant and a proposed future expiry capped in October. It cannot exercise a November boundary.

The three direct-grant tables have enabled immutable update/delete triggers backed by `private.roadmap_b4_immutable`. The saved-review constraints cap the three fixed windows in October. The Alex review constraint requires exactly `2026-11-13 23:00:00+00`. There are zero V3 review grants. A reversible date update against a proven Monday grant cannot be packaged from these results.

A separate, authorized build would need the exact existing deployment route, its authentication and grant authority, a private list of approved account and document/version bindings and consent, and a signed-off expiry. Start an isolated branch from this evidence line. Develop a forward, append-only issuance migration that preserves the historical rows and validates the exact operator, reviewer session, document hash, consent, and new expiry at issuance and each protected operation. Test with synthetic preview subjects immediately before and at expiry, including cited-feedback denial, expiry during lock waits, and revocation. Roll back any failed issuance transaction and use a grant-specific audit revocation for any issued new grant, preserving the history. Revalidate both protected surfaces against that exact candidate before seeking separate production authorization. Those inputs are missing from the available route and datasets, so the effect, covered accounts, and a latest viable authorization moment cannot be calculated. Monday November 30 at noon Central is the supplied deadline for continuity. No production or preview grant was modified.

## Final consequence statement

> The production grant records inspected show no new lapse at Monday, November 30, 12:00 PM Central. The latest identified Founder grants expired November 13 at 5:00 PM Central. No inspected grant was active immediately before noon, and none can be renewed by the Thursday calendar job. The authority behind any separate verified Monday window remains unidentified. Resolving it requires the exact deployed protected entry point mapped to its live grant predicate and a redacted, timestamped read-back of the authority and affected roles.
>
> The two historical Founder reviewers are already outside the known grants' windows. The live context checks deny protected reads and cited-feedback writes after expiry with SQLSTATE 42501. The October renderer evidence records a purge of protected state. The specific browser display for a separate November authority needs a preview equivalent of that route and fixture.
>
> The allowlist step permits network access for staged evidence runs. It does not extend access and does not supply the missing deployment and fixture inputs. R8-5 owns exact preview matching and sample proof with R8-2's fixture work. No executable extension or build authorization row is supported by the current evidence.

## Content Library placement

`portal/portal-shell.js:35-36` declares the top-level Content Library entry and Programs shortcut. Lines 137 and 218 point both to `program-content-panel`. `portal/index.html:2590,2600,1779` supplies the panel and Knowledge Base management control and dialog. The [hosted routes](R8-5-AAL2-PROOF.md) both include the rendered check. This inspection covers management placement. Knowledge content source is pending the V4 build/V3 restore decision.

```text
$ NODE_PATH=/workspace/revitalizedacademy/node_modules node --test tests/portal-content-library.cjs
✔ Content Library and Programs shortcut open the same courses and knowledge tools
ℹ tests 1
ℹ pass 1
ℹ fail 0
```

## Blocker register

```text
Founder Monday window authority and forced renewal; R8-5; Production catalog has zero matching November authorities and preview has zero applicable grants, so no active authority and synthetic grant can be exercised.
AAL2 and Content Library proof inputs; R8-5; Neither checked deploy contains the top-level Content Library source, and preview fixture rva-r4-2-mfa@example.invalid has zero Auth matches and no identified synthetic sample grant.
Founder Roadmap AAL2 hosted run; R8-5; it is a hosted proof run awaiting the allowlist step
Content Library rendered-tab run; R8-5; it is a hosted proof run awaiting the allowlist step
```
