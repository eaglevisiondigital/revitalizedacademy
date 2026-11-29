# Round 6 Founder Roadmap verification

[PR #106](https://github.com/eaglevisiondigital/revitalizedacademy/pull/106) is the Round 5 predecessor at `cdc9e9675be542d9dbbb50d430b0b8d647840562` on `codex/rva-round5-founder-roadmap-20261129`. It added a timed catalog inspection and an AAL2 proof outline, with neither forced renewal nor hosted acceptance. Its base is [PR #100](https://github.com/eaglevisiondigital/revitalizedacademy/pull/100) at `cc2b913d9fd11e9f022460a876f273c59be8ce39`, which records the same gaps and the passing Content Library regression. The cited #103 at `f243fb02bf38a1bedea8ab31cc0a17bc2d7e1a64` is the Office line. The current [PR #98](https://github.com/eaglevisiondigital/revitalizedacademy/pull/98) head is `cde4d147b33b28e3423812273548eed57f6923b5`; its existing [specification](THURSDAY_ROLLOVER.md) records four event-calendar boundary cases and supplies no forced Founder renewal result. The excluded Roadmap assignment file was neither opened nor used.

## Live configuration read-back

Read-only Supabase catalog inspection on Sunday, November 29, 2026. The UTC timestamps below correspond to 2:03 PM Central.

```text
2026-11-29 20:03:11.868494+00 preview ferlxtisjxdvkjkgkqiy
versions=["20261127222801"] weekly_enabled=0 jobs=null
2026-11-29 20:03:14.748111+00 production voalfpxiyznnqfcqcymd
versions=["20261124160416"] weekly_enabled=1
jobs=[{"name":"rva-hhl-weekly-schedule","active":true,"schedule":"7 * * * *"}]

Both projects, matching private Roadmap renewal/rollover routines:
roadmap_saved_review_renew(p_founder_session uuid, p_expires timestamp with time zone, p_operator uuid, p_operator_session uuid, p_reference text)
has_october_cap=true

2026-11-29 20:03:45.558508+00 preview
saved_unexpired=0 saved_deadline=0 v3_active=0 v3_deadline=0 scoped_review_deadline=0
2026-11-29 20:03:48.350688+00 production
saved_unexpired=0 saved_deadline=0 v3_active=0 v3_deadline=0 scoped_review_deadline=0
```

The query filtered the migration ledger to the two versions above, pg_cron to the weekly job or a Roadmap name, and private routine names to `roadmap.*(renew|rollover)`. The deadline counters match expiry `2026-11-30 18:00:00+00` in the saved-review, V3 review, and separately scoped review grant tables. The observed production schedule advances the Health & Hope calendar. The only matched Roadmap renewal entry point has the October cap identified in Round 4 and cannot validate a November or December Founder grant.

## Forced renewal remainder and Monday risk

Founder access is verified only through Monday 2026-11-30, 12:00 PM CT, as stated in the task. Access continuity after that time remains at risk and unverified. The live reads found no matching expiry in the inspected authority tables, no Roadmap cron job and no applicable renewal routine. They give no evidence that access automatically continues and do not predict whether a lockout will occur.

The forced call requires three missing inputs: the actual authority governing that deadline and its isolated preview counterpart, an authorized synthetic Founder subject with its exact scope and consent, and an independently authorized synthetic operator if the identified call requires one. Run that implementation against the same synthetic grant before and at Thursday December 3, 5:30 PM CT (`23:30:00Z`), then record the renewed expiry and read the granted sample. Running the October function or inserting a stand-in grant would exercise a different authority path. No forced renewal, production or preview authorization write, or cleanup ran.

## Local Content Library placement

`portal/portal-shell.js:35-36` exposes both entry points. Line 137 maps the workspace to `program-content-panel` and line 218 maps the Programs shortcut there. `portal/index.html:2590` declares that panel, line 2600 places **Knowledge Base** inside it, and line 1779 declares the corresponding management dialog. The rendered hosted check remains in the proof pack.

```text
$ NODE_PATH=/workspace/revitalizedacademy/node_modules node --test tests/portal-content-library.cjs
✔ Content Library and Programs shortcut open the same courses and knowledge tools (645.854855ms)
ℹ tests 1
ℹ pass 1
ℹ fail 0
```

## Blocker register

Forced Founder renewal; R6-5; The observed October-scoped renewal cannot exercise the November authority. The actual authority and preview equivalent, scoped synthetic subject/consent, and any independent test operator are required.

AAL2 and Content Library proof input verification; R6-5; The applicable immutable isolated deployment, verified synthetic fixture, and authorized sample URL and grant have not been established.

Founder Roadmap AAL2 hosted run; R6-5; it is a hosted proof run awaiting the allowlist step

Content Library rendered-tab run; R6-5; it is a hosted proof run awaiting the allowlist step
