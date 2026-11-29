# Health & Hope Live Thursday rollover

## Calendar and cutoff

The production definition of `private.hhl_ensure_weekly_sessions(timestamptz)` uses `America/New_York`. It takes the supplied time's local date, finds the Thursday on or after that date with ISO weekday arithmetic, and converts 18:30 on that Thursday to an absolute instant. If that instant is less than or equal to the supplied time, the first regular date advances by seven local calendar days. The end of the scheduled program is 19:00 Eastern.

New regular occurrences close registration at their own start time. With the standard schedule, the transition is exactly Thursday at 6:30 PM Eastern, or 5:30 PM Central. In UTC it is 23:30 during Eastern Standard Time and 22:30 during Eastern Daylight Time. The upcoming filter uses strict comparisons `starts_at > now()` and `closes_at > now()`. If an authorized exception has an earlier close or is cancelled, availability follows the eligible published rows.

The generator computes the UTC instant separately for each of the 12 local dates. It preserves existing published rows and explicit cancellations, publishes eligible drafts, and preserves valid overrides. The generator uses the same advisory transaction lock as registration and privacy retention and locks the singleton configuration and existing date rows. The next-session eligibility cutoff uses existing rows at the request's database transaction time, independently of the hourly generator's minute-7 cadence.

## Deployment inventory

| Component | Production `voalfpxiyznnqfcqcymd` | Preview `ferlxtisjxdvkjkgkqiy` |
| --- | --- | --- |
| `private.hhl_ensure_weekly_sessions`, `private.hhl_weekly_schedule` and existing publication configuration | Live function and enabled config. Ledger `20261124160416` (`hhl_perpetual_thursday_schedule_20261124`). Active `rva-hhl-weekly-schedule` pg_cron entry at `7 * * * *`. At the Round 3 read it last ran at `2026-11-29 17:07:00.015646+00` and had next regular date `2026-12-03`. | Generator definition exists. No enabled weekly config or matching pg_cron job was observed. |
| Feed and registration | `public.hhl_service_command` dispatches through `private.hhl_service` and `private.hhl_service_before_replay` to `private.hhl_service_guest_core`. The live core orders future eligible rows by start time and selects up to 12. It validates the requested registration's own occurrence. The live core lacks the next-session ID comparison. Twelve future published, unexpired rows were present, with the earliest start and close both at `2026-12-03 23:30:00+00`. | Ledger `20261127222801` (`hhl_preview_next_session_only`, stored statement MD5 `9a3d2eb50b745d0aded0fc1cbfc2787d`) limits the feed to one future published row with open registration, ordered by start and ID. The registration path additionally checks provider readiness and that the requested ID is the first eligible row. This ledger entry is absent from production. |
| Retention and event delivery | The locked production Netlify manifest at `6b08f18e7db6bef5873e5d1e` lists `health-hope-live-retention` and `health-hope-live-worker`, each scheduled `* * * * *`. Retention was enabled and had reported health in the observed DB config. | `private.hhl_maintain` and `private.hhl_expires_at` definitions exist. Retention was disabled in the observed DB config. The isolated preview's active Netlify worker schedule and runtime flag values remain undetermined. |

The matched worker sources are `netlify/functions/health-hope-live-retention.mjs`, `netlify/functions/health-hope-live-worker.mjs`, and `netlify/functions/_shared/health-hope-live.mjs` on `codex/hhl-weekly-replay` at `4ab83d276d37ea56b424e78644b42605cf1ee408`. The deploy manifest is tracked on `codex/rva-h14-hhl-release-prep` at `487aa6606b4fc45572d3e118291dcd37f4e332f1` under `docs/health-hope-live-h14/production-functions-baseline.json`.

The retention worker is gated by `RVA_HHL_RETENTION_ENABLED`. It invokes `privacy-maintain` through the service RPC. `private.hhl_maintain` updates retention health under the shared advisory lock, expires event data in bounded batches, and holds related features when provider cleanup is overdue. `private.hhl_expires_at` converts the event start plus 30 minutes to local time, adds 12 calendar months, then converts it back using `America/New_York`. The service wrapper returns an empty feed and holds new registrations when the retention readiness checks fail, including a five-minute freshness limit. The replay wrapper removes expired replay versions without outstanding notice or confirmation references. `private.hhl_previous_replay` resolves the preceding local regular date and requires that its event end has passed and that its retention period remains open. The delivery worker polls for due jobs and checks separate Zoom and notification flags. Neither worker advances the next eligible date.

## Native boundary check

A read-only query on the preview PostgreSQL project evaluated the extracted calendar expression with explicit input timestamps. All four comparisons passed.

| Input UTC | Next occurrence UTC | Check |
| --- | --- | --- |
| `2026-12-03 23:29:59.999999` | `2026-12-03 23:30:00` | One microsecond before cutoff |
| `2026-12-03 23:30:00` | `2026-12-10 23:30:00` | Exact cutoff |
| `2026-03-05 23:30:00` | `2026-03-12 22:30:00` | Spring-forward week |
| `2026-10-29 22:30:00` | `2026-11-05 23:30:00` | Fall-back week |

## Founder Roadmap applicability in Round 3

The claimed Monday, November 30, 2026 noon Central expiration did not match an incumbent Roadmap authority in the inspected catalog. The production ledger and live Roadmap routine source had no matching dated entry. Aggregate scans found zero Roadmap expiry or review-window rows dated November 29 or later across the accessible `private.roadmap_*` authority, grant, scope and timing tables. The isolated preview had zero saved-review and V3 review grants. The repository's `codex/roadmap-review-renewal-authority` branch defines a separately audited, fixed-purpose saved-review replacement. Its grant issuance and every read revalidate the exact context, session, consent and expiry. Its scope and October deadline differ from the Round 3 description.

An identified incumbent control, its scoped authority and an approved synthetic preview subject are needed to connect scheduled renewal to the actual Roadmap entry path. The calendar boundary query establishes the timing rule, while forced grant renewal and end-to-end AAL2 opening are unverified. Preview Supabase SQL catalog reads were available. Shell requests to the preview Auth URL and the two examined Netlify preview portal URLs were blocked by the allowlist gap with `curl: (56) CONNECT tunnel failed, response 403` and HTTP `000`. No grant, cron entry, or Auth fixture was written to either project during these checks.
