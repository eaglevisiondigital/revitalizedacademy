# Client care messaging acceptance

December 7, 2026

## Candidate and hosted readiness

[Draft PR #277](https://github.com/eaglevisiondigital/revitalizedacademy/pull/277) at `b931134a22bb326a724afec070cee860955aa802` has a ready, unpublished Netlify Deploy Preview. Its `/member/` sign-in hands an active, tagged client to `/member/app/#messages`. Staff use the existing Coach Inbox at `/portal/#messages`. [Immutable Netlify deployment](https://app.netlify.com/projects/revitalizedacademy/deploys/6b12ee57f1184fb0e7716847)

[Draft PR #283](https://github.com/eaglevisiondigital/revitalizedacademy/pull/283) at `71d2d18c23a4a0eb00bc9bc13c4e1e18564c7222` adds a standalone paid-member Messages route. Its assessment and both regression checks passed. No ready hosted artifact for that revision was found in the Netlify and GitHub deployment records checked.

Read-only Supabase catalog verification on the designated preview project `ferlxtisjxdvkjkgkqiy` confirmed the installed #277 client access and migration messaging RPCs and the #283 ownership view. The three migration ledger statements match the source file bytes.

| Source | Preview ledger version | MD5 |
| --- | --- | --- |
| `20261204143329_client_migration_access.sql` | `20261204185951` | `a71917b91d571aad8b4a8251d98916a0` |
| `20261204143334_client_migration_messaging.sql` | `20261204190742` | `fc0c87df1dadb925264763891bbe2d56` |
| `20261205074320_member_coach_messaging_ownership.sql` | `20261206012621` | `0c868a24ac98c78ba4a32f3f03f49660` |

The catalog returned zero active `coach_client` conversations, zero confirmed `@example.invalid` clients with the required active tagged access, and zero confirmed `@example.invalid` coaches with cleared onboarding. The managed Cloud allowlist omitted the exact immutable #277 preview and preview Auth hosts.

## Acceptance

| Item | Hosted result | Local or control-plane evidence |
| --- | --- | --- |
| Signed-in client opens the assigned care thread | **BLOCKED** | Ready #277 deploy metadata and installed access and message RPCs. The required synthetic client and coach assignments are absent. |
| Client sends and the assigned coach reads in Coach Inbox | **BLOCKED** | The combined PostgreSQL replay passed the send, deterministic retry, and assigned inbox-read assertions. |
| Assigned coach replies and the client reads it after refresh | **BLOCKED** | The combined PostgreSQL replay proved the reply and client readback through the #277 RPC. |
| Another signed-in client cannot read the first client’s message | **BLOCKED** | The combined replay passed direct row denial and inbox isolation for separate clients, including two clients who share a coach. |
| #283 standalone Messages route | **BLOCKED** | No exact hosted artifact found. All 15 member UI tests passed locally and the ownership SQL is installed on preview. |

## Staff defects and verification

Three synthetic tests reproduced existing defects at exact #277. A slow thread response could replace the selected client’s transcript. A duplicate submit produced two inserts, and the attachment path used the live selection after the original send started. Staff access reset left cached inbox and thread content in the DOM. The candidate keeps pending transcript and send work scoped to the original selection and staff session. It clears cached content when staff access resets.

- All three new regressions passed with the fix. The portal suite passed 30/30 and 125 JavaScript files passed syntax checks.
- The #277 client messaging and access fixtures passed 4/4. The #283 standalone member UI suite passed 15/15.
- The combined PostgreSQL replay passed 13/13 with the #277 migrations and the exact #283 ownership migration installed together in disposable PostgreSQL. The replay covered the message round trip, participant denial, dual-role scoping, reassignment, unread state, and private attachments.

Hosted acceptance has zero observed passes. No hosted migration, fixture write, message, deploy, merge, or production publication occurred during this check.
