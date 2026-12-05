# Direct messaging handoff

The Community care inbox replaces the narrow Package A messaging candidate with a care-thread interface backed by the C-2 Community functions. One eligible client and one currently scoped care-team member can start and reply in their private thread. The recipient picker presents only people returned by the scoped server function. The interface shows server-calculated unread counts and marks a thread read through the newest fetched message ID. Sending preserves the request UUID when the same body is retried.

## Package A record

PR #84 and `codex/rva-h7-client-space` resolved to `a5a60c74ea9db97d89c63a8698c665ff37023f6f`. The PR head's `member/member110.js` reads `member_messages` and `my_message_attachments`, and updates `member_conversation_participants.last_read_at` using the browser clock. Its retry check accepts an existing ID when its conversation, sender and body match. The staff code in `portal/portal-member-messaging.js` starts from `admin_contact_conversations` with `conversation_type = 'coach_client'`. The current implementation retains the participant and safe retry rules. It uses the C-2 functions for both sides of the exchange, including all three care-team roles and the server-side read cursor.

`git diff 79debed...a5a60c74 --shortstat` showed `436 files changed, 246865 insertions(+), 814 deletions(-)`. The PR head also contains course, account, recipe and enrollment changes. This branch carries the direct-message functionality through the Community data contract and uses the existing production allowlist as the publication boundary. Import of legacy inbox history and file attachments into Community needs a separate migration record and an access review.

The H7 record `docs/RVA-H7-CLIENT-SPACE.md` states, “The current preview still needs a file upload and a message round-trip using approved synthetic staging members and staff, followed by an account switch proving the second member cannot see the first member's private content.” H7 lists 12 source and contract checks. Its text supplies no completed hosted exchange evidence for this round. [PR #84](https://github.com/eaglevisiondigital/revitalizedacademy/pull/84)

## C-3 verification

`node --test tests/rva-community-direct.cjs` with the repository dependencies available reported `tests 12`, `pass 12`, `fail 0`. Tests exercise the recipient picker, unread cursor, exact retry identity, pagination, stale requests, safety actions, and member-account isolation with browser and RPC fixtures. The role-by-role hosted exchanges and preview entry points are verified in C-6.
