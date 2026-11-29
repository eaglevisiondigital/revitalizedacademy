# Round 4 verification for Founder Roadmap and Content Library

[PR #98](https://github.com/eaglevisiondigital/revitalizedacademy/pull/98) was open and draft at `cde4d147b33b28e3423812273548eed57f6923b5`. Its [Thursday rollover specification](THURSDAY_ROLLOVER.md) recorded four passing Health & Hope calendar boundary checks, including both DST transitions. Its PR record says “The specified incumbent Founder Roadmap authority was not identified” and records no forced grant renewal or hosted AAL2 proof. Its Content Library branch added a top-level tab and kept the Programs shortcut.

## Rollover configuration and forced renewal

Read-only Supabase SQL catalog checks ran Sunday, November 29, 2026 from 12:22:26 to 12:23:25 PM Central.

| Observed | Production `voalfpxiyznnqfcqcymd` | Isolated preview `ferlxtisjxdvkjkgkqiy` |
| --- | --- | --- |
| Health & Hope migration in scope | `20261124160416` | `20261127222801` |
| Health & Hope weekly generator | Present, one enabled config row, active `rva-hhl-weekly-schedule` at `7 * * * *` | Present, zero enabled config rows, no matching cron entry |
| Roadmap-named cron entries | 0 | 0 |
| Active saved-review grants | 0 | 0 |
| Saved-review grant matching November 30 noon Central | 0 | 0 |
| Roadmap renewal or rollover routines matching the catalog search | `private.roadmap_saved_review_renew` | `private.roadmap_saved_review_renew` |

The observed saved-review function accepts an explicit expiry, caps the replacement at October 24, 2026 at 13:00 UTC, and requires an independently authorized operator, exact Founder session, and retained consent. This scope cannot issue a November or December synthetic renewal. The Health & Hope generator advances the event calendar. A call to it would exercise event scheduling rather than Founder access.

Forced Founder renewal remains unverified. The exact missing input is the implemented November 30 Founder authority entry point and its preview counterpart with an approved synthetic Founder subject. Once identified, a test must show the actual authority before and after crossing Thursday, December 3 at 5:30 PM Central (December 3 at 23:30 UTC), including the renewed expiry and a successful access read under the renewed grant. A direct insertion of a grant would skip the renewal behavior under test.

## Content Library placement

`portal/portal-shell.js` registers Content Library as a top-level staff workspace, maps it to `program-content-panel`, and routes the Programs shortcut to the same panel. `portal/index.html` puts the Knowledge Base control inside that panel and points it to the existing dialog. The preview Supabase function catalog lists `coach-companion-knowledge` as active.

`node --test tests/portal-content-library.cjs` ran with the repository's installed jsdom and passed 1/1. It exercised the direct Content Library workspace, the Programs shortcut and top-level click, the single Knowledge Base control and its dialog target, and the Courses control inside the same panel. Evidence covers code, configuration and local DOM behavior. Hosted rendering for the top-level tab remains open. PR #90's ready [preview](https://deploy-preview-90--revitalizedacademy.netlify.app/portal/) is from parent commit `abcf446d05fd4c100af3cb9300ba4252c3284e79`, before the top-level tab was added.

## AAL2

See [AAL2 proof routes](R4-5-AAL2-PROOF.md). No database, authentication, or production state was changed. The named Roadmap access assignment file was excluded.
