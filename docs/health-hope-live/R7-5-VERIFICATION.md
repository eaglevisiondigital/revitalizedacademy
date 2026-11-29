# Round 7 Founder Roadmap verification

The Round 6 [final register](https://github.com/eaglevisiondigital/revitalizedacademy/blob/f9b3ebc0b3c01630459e0d7b7e76a372490d696b/docs/health-hope-live-h14/R6-FINAL-BLOCKER-REGISTER.md) lists four Founder-line rows: forced renewal, hosted proof inputs, AAL2 hosted run, and Content Library rendered-tab run. GitHub pull refs identify [#112](https://github.com/eaglevisiondigital/revitalizedacademy/pull/112) at `0d77da75b74470469c26dc7cbaae107a3b5dfe2e` on `codex/rva-round6-founder-roadmap-20261129` and [#106](https://github.com/eaglevisiondigital/revitalizedacademy/pull/106) at `cdc9e9675be542d9dbbb50d430b0b8d647840562` on `codex/rva-round5-founder-roadmap-20261129`. The actual Round 4 Founder predecessor is [#100](https://github.com/eaglevisiondigital/revitalizedacademy/pull/100) at `cc2b913d9fd11e9f022460a876f273c59be8ce39`. [#103](https://github.com/eaglevisiondigital/revitalizedacademy/pull/103) at `f243fb02bf38a1bedea8ab31cc0a17bc2d7e1a64` is the Advocate Office line. [#98](https://github.com/eaglevisiondigital/revitalizedacademy/pull/98) at `cde4d147b33b28e3423812273548eed57f6923b5` supplies the [Thursday rollover specification](THURSDAY_ROLLOVER.md). The excluded Roadmap assignment file was neither opened nor used.

Round 6 proved the local Content Library placement and probed hosted boundaries. It recorded a read-only catalog inspection, with neither an applicable November authority nor a forced renewal. The four native boundary cases in #98 prove the Health & Hope calendar transition, including Thursday December 3, 2026 at 5:30 PM Central, and do not exercise any Roadmap grant. The October replacement-package tests are scoped to October.

## Round 7 configuration inspection

Read-only Supabase SQL inspected the two migration ledger versions, cron job names matching Roadmap or the known Health & Hope job, and public/private routine names matching Roadmap renewal/rollover or the known scheduler. The routine's October timestamp marker was inspected without printing secrets or grant data.

```text
2026-11-29 20:35:47.448437+00 production voalfpxiyznnqfcqcymd
current_database=postgres relevant_versions=["20261124160416"]
jobs=[{"name":"rva-hhl-weekly-schedule","active":true,"schedule":"7 * * * *"}]
2026-11-29 20:35:50.002524+00 preview ferlxtisjxdvkjkgkqiy
current_database=postgres relevant_versions=["20261127222801"] jobs=[]
Both projects returned:
private.hhl_ensure_weekly_sessions(p_now timestamp with time zone) october_cap=false
private.roadmap_saved_review_renew(p_founder_session uuid, p_expires timestamp with time zone, p_operator uuid, p_operator_session uuid, p_reference text) october_cap=true
```

The hosted queries ran at 2:35 PM Central. The existing [rollover specification](THURSDAY_ROLLOVER.md) ties the generator and schedule to event rows. It identifies the two locked production worker schedules, `health-hope-live-retention` and `health-hope-live-worker` at `* * * * *`, as retention and delivery responsibilities. Their current Netlify invocations and preview runtime flags were not re-established by the SQL read-back. A supplemental attempt to query the November cutoff count and recent cron execution from both projects returned `Mcp error: -32603: Internal error`. A separate production information-schema query for Roadmap expiry columns returned the same error. The earlier R6 zero counters remain historical evidence only.

## Monday noon consequence

**Lapse.** Monday, November 30 at noon Central is the end of the verified access window supplied in the bundle. Whether access actually lapses then is undetermined. The production catalog shows an active Health & Hope calendar job and the October-capped `private.roadmap_saved_review_renew`. The R6 inspection found zero November 30 18:00 UTC matches in its inspected grant tables. The code and the accessible records leave the live authority for that Noon Central deadline unidentified. The calendar cutoff advances event eligibility and supplies no evidence of perpetual Founder renewal.

**Breakage.** If an applicable grant expires and is not renewed, the affected grant holder would lose the protected saved Roadmap read and cited-feedback controls that depend on active grant validation. The separately audited [October replacement package](https://github.com/eaglevisiondigital/revitalizedacademy/blob/c93d1ae0bfee91399e289255f61ca38ee937b522/docs/ROADMAP_REVIEW_REPLACEMENT_PACKAGE_2026-10-22.md) documents that expiry purges protected state. The November grant authority, exact affected users and surfaces, visible error text, and whether this behavior occurs at noon or at a Thursday cutoff are undetermined.

**Recovery.** The allowlist step permits a new hosted connection attempt. It changes no grant and does not by itself restore access. R7-5 owns the forced Thursday-boundary renewal on the isolated authority once the actual November control, its preview counterpart, the exact synthetic subject and consent, and any required independent operator are identified. Verify the granted sample and renewed expiry before and at December 3, 5:30 PM Central (23:30 UTC), using that applicable authority. Any production grant extension or deployment of a new perpetual Roadmap authority requires David's separate authorization under the bundle's production gates. A forced run of the October helper would test a fixed-purpose window that ends October 24, and was not executed.

## Content Library placement

`portal/portal-shell.js:35-36` declares the top-level Content Library entry and the Programs route. Lines 137 and 218 map both to `program-content-panel`. `portal/index.html:2590,2600,1779` contains the panel, its **Knowledge Base** control, and the resulting dialog. This verifies the management surface placement. The V4 build/V3 restore ruling remains outside this verification.

```text
$ NODE_PATH=/workspace/revitalizedacademy/node_modules node --test tests/portal-content-library.cjs
✔ Content Library and Programs shortcut open the same courses and knowledge tools (294.979076ms)
ℹ tests 1
ℹ pass 1
ℹ fail 0
```

The [hosted packs](R7-5-AAL2-PROOF.md) retain the rendered check.

## Blocker register

```text
Forced Founder renewal; R7-5; The current live catalog has only October-capped private.roadmap_saved_review_renew and no Roadmap renewal job. The actual November deadline authority, its preview counterpart, exact synthetic subject and consent, and authorized test operator if applicable are unestablished.
AAL2 and Content Library proof inputs; R7-5; No immutable preview candidate and exact sample grant identified, and R7-2 preview Auth alias rva-r4-2-mfa@example.invalid returned zero rows.
Founder Roadmap AAL2 hosted run; R7-5; it is a hosted proof run awaiting the allowlist step
Content Library rendered-tab run; R7-5; it is a hosted proof run awaiting the allowlist step
```
