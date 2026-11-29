# Founder Roadmap and Content Library Round 5 evidence

GitHub lists [PR #103](https://github.com/eaglevisiondigital/revitalizedacademy/pull/103) as open and draft at `f243fb02bf38a1bedea8ab31cc0a17bc2d7e1a64` on `codex/r4-1-office-acceptance`. Its contents are the Advocate Office acceptance, release and RepDB records. The applicable Founder Roadmap predecessor is [PR #100](https://github.com/eaglevisiondigital/revitalizedacademy/pull/100), open and draft at `cc2b913d9fd11e9f022460a876f273c59be8ce39` on `codex/rva-round4-r4-5`. It records the prior live catalog check, forced renewal and hosted AAL2 gaps, and passing local Content Library regression. This branch builds on #100. [PR #98](https://github.com/eaglevisiondigital/revitalizedacademy/pull/98) is open and draft at `cde4d147b33b28e3423812273548eed57f6923b5` on `codex/rva-r3-5-founder-roadmap`. Its [Thursday specification](THURSDAY_ROLLOVER.md) records four passing event calendar boundary cases and no forced Founder renewal. The flagged Roadmap assignment file was excluded.

## Rollover configuration

Read-only Supabase SQL responses on November 29, 2026, before the stated November 30 noon Central deadline:

| Project and time (CST) | Migration result | Enabled weekly schedule rows | Matching scheduled job | Renewal routine |
| --- | --- | ---: | --- | --- |
| Production `voalfpxiyznnqfcqcymd`, 1:07:28 PM | `["20261124160416"]` | 1 | `rva-hhl-weekly-schedule`, `7 * * * *`, active | `private.roadmap_saved_review_renew` |
| Isolated preview `ferlxtisjxdvkjkgkqiy`, 1:07:32 PM | `["20261127222801"]` | 0 | null | `private.roadmap_saved_review_renew` |

The catalog filter selected the two migration versions, cron names matching `rva-hhl-weekly-schedule` or containing `roadmap`, and procedure names matching `roadmap.*(renew|rollover)`. A separate read at 1:07:46 PM (production) and 1:07:48 PM (preview) returned the same signature in both projects:

```text
p_founder_session uuid, p_expires timestamp with time zone, p_operator uuid, p_operator_session uuid, p_reference text
has_october_cap=true
```

Aggregate read-back returned zero in both projects for active saved-review grants, saved-review grants expiring at `2026-11-30 18:00:00+00`, active V3 review grants, and V3 review grants with that expiry. Preview read time was 1:08:17 PM CST and production read time was 1:08:19 PM CST.

Forced Founder renewal remains open. The observed saved-review routine is scoped to the October renewal and requires an exact Founder session, an independently authorized operator session, and retained consent, per #100. The exact missing inputs are the implemented authority entry point governing the stated November 30 deadline, the matching operation in the isolated preview, and an authorized synthetic subject and operator for that operation. Once identified, the proof must read the authority before and after the December 3 5:30 PM Central cutoff, show the renewed expiry, and successfully read the sample under the renewed authority. No production, fixture, or cleanup writes were made.

## Content Library placement

Inspection at `cc2b913d9fd11e9f022460a876f273c59be8ce39` closed the placement check. `portal/portal-shell.js:35-36` declares the existing Programs shortcut and the top-level Content Library entry. Line 137 assigns the same `program-content-panel` to that workspace, and line 218 routes the shortcut into it. `portal/index.html:2590` defines the panel, line 2600 places the Knowledge Base control inside that panel, and line 1779 declares its `companion-knowledge-modal` target. This is the existing management surface.

```text
$ NODE_PATH=/workspace/revitalizedacademy/node_modules node --test tests/portal-content-library.cjs
✔ Content Library and Programs shortcut open the same courses and knowledge tools (483.116072ms)
ℹ tests 1
ℹ suites 0
ℹ pass 1
ℹ fail 0
```

The hosted rendered-tab check and AAL2 checks are tracked in [R5-5-AAL2-PROOF.md](R5-5-AAL2-PROOF.md).
