# RVA Community and Messaging Design Contract

November 30, 2026 · Round 1 · C-1

## Candidate scope

Messages contains private care conversations, opt-in peer conversations, household chat and explicitly joined group chat. Community contains group discussions and a staff report queue. This round uses only Supabase preview project `ferlxtisjxdvkjkgkqiy` and a matched unpublished web preview. Draft pull requests are the delivery artifact. Production is excluded.

The checked-in baseline contains staff and client messaging and community code, and preview catalog reads confirm the corresponding legacy objects exist. Legacy data and the existing agreement, payment, notice and contact-consent rules constrain the candidate. Hosted operation requires the acceptance run below.

## Access and conversation types

All interactions use the authenticated account. Client eligibility derives from the canonical active, claimed client lifecycle and current active membership. Staff must have current authorization through the existing staff identity. RLS checks current access on all tables and RPCs. Role, contact or household values supplied by a browser cannot grant access.

| Conversation | Who can open or send | Who can read |
| --- | --- | --- |
| Staff and client | Both authenticated accounts of the pair. Staff role `owner`, `admin` or `support` must be active and have `messaging.manage` and current access to the named client contact. | The same two explicitly recorded participants, each subject to current eligibility. Even a staff owner cannot browse a thread they do not participate in. |
| Coach and client | Both accounts of the pair. The coach must be active and currently cleared for onboarding and have an active exact client coach assignment for the current membership. | The same two participants while the assignment and access remain current. A replacement coach starts their own thread. |
| Health Advocate and client | Both accounts of the pair. The Health Advocate must have an active eligible staff identity and a current owner/admin-authorized lane assignment to that exact client. | The same two participants while the assignment and access remain current. Generic staff contact scope or a browser label cannot grant Health Advocate access. |
| Client to care team | The client can select eligible assigned/scoped care recipients and initiate the relevant two-person thread. The choice lists only eligible recipients. | Care threads stay private to the exact pair. The label “care team” does not make a conversation visible to all roles. |
| Client and client | Both eligible clients must opt in explicitly. Discovery is off by default, suppresses blocked accounts in both directions and exposes only a display name and account ID. | The exact pair while both remain eligible and opted in. Opt-out immediately hides discovery and thread history in both directions. History is retained and can reappear after bilateral opt-in. |
| Household family space | Eligible authenticated household accounts can open their own current active household space. Membership comes from canonical client access and active household membership. The open action takes no arbitrary household target. | Eligible members of that household only, with removal or household changes checked live. A signer or dependent contact without its own eligible Auth access receives no chat permission. |
| Group chat and group discussions | Privately created by an authorized staff owner/admin. Explicit invitation and acceptance of both the invitation and current terms are required. Access ends when group membership ends. | Current group members only, including moderators who are not automatically readers. A pending invite reveals the minimal invitation details. Threads, posts and participant data are restricted until membership becomes active. |

A family account can reach an account from another household only through bilateral peer opt-in or shared membership in a private group. Both households retain their own boundaries. Staff, coaches and Health Advocates can join assigned group spaces via the same explicit membership mechanism as clients. All group and peer paths preserve the care participant rules.

## Data and interaction

- Use the `rva_community_*` namespace for the forward-only preview schema. Conversations declare care, peer, household, group chat or discussion scope. Care and peer pairs are canonicalized and unique. Household and group scope uses durable existing or candidate IDs. Participant records track engagement/read state without allowing callers to change other participants' authority.
- Use the trusted `client_access`, `client_memberships`, `households`, `household_members`, `staff_access` and `client_coach_assignments` records. The lane's explicit Health Advocate mapping references real staff and client identities. It conveys Community messaging scope alone.
- Messages carry a server-verified sender, body, time and scope, plus a stable client request ID for retry. Accept repeated requests only for the exact authenticated sender, thread and payload. Read state is per participant. Derive last-message previews and unread counts from currently readable content. Clear cached private results on account changes and ignore stale requests. Render user text as text.
- Group discussions use chronologically ordered top-level posts and replies. Group chat uses the same scoped message service. Keep stable group, conversation and actor IDs available for future challenge/check-in links. The existing challenge and progress systems own scheduling, records and completion.
- Group membership uses invite, acceptance and revocation state. Moderation uses the reported object ID, reporter, status and action audit. Block records are directional actions with bilateral access effects. Terms acceptance is recorded by user and version with a server timestamp.
- Notifications for this candidate are in-product unread state. Existing notification preferences, dispatch queues, lifecycle email, outreach and referral behavior remain independent.

## Community safety

- Require explicit per-account acceptance of the current version of the zero-tolerance conduct terms before Community participation and sending user-generated content. Introduce a new version when text changes. Removing access or blocking a user must remain possible even when the terms have changed.
- Filter message and discussion writes on the server at submit time. A maintained phrase rule set with normalized matching must have a working deny path and support authorized updates. Validate length and render as plain text. A blocked user cannot bypass the filter or scope checks by calling Supabase directly.
- Any readable new message, discussion post or reply can be reported. The server rechecks visibility before recording the item and reason. Active authorized staff owner/admin can work the queue and inspect only the reported content through that path. Review records carry actor, time, disposition and reason. Removal suppresses the item for ordinary readers. A report does not open the rest of a conversation to staff.
- Blocking severs private contact and prevents new group invitations between the affected pair. In a shared group or household it hides each party's authored content from the other while preserving other participants' access. The actor can unblock from a dedicated control without needing to reopen the thread. No block exposes one household or care thread to another account.
- Surface the published `contact@revitalizedacademy.com` in Community as an independent support route. The public site footer prints this address. Filtering, reporting and response, blocking, and published contact information satisfy the functional scope requested from Apple App Review Guideline 1.2. Hosted operation and accepted terms still require C-6 evidence. [Public site footer](https://github.com/eaglevisiondigital/revitalizedacademy/blob/79debed92925b920f9052d9c522a796bbf929223/index.html#L463) · [Apple App Review Guideline 1.2](https://developer.apple.com/app-store/review/guidelines/#user-generated-content)

## Surfaces and hosted proof

| Surface | Candidate wiring |
| --- | --- |
| Staff portal | Use the established Messages navigation slot and existing Community navigation slot. Route the Coach Inbox entry into the scoped inbox, with the moderation queue under Community. Keep contact SMS consent, text-app handoff and personal-video tools in the existing contact drawer. Keep announcements in the Community navigation. |
| Coach and Health Advocate offices | Link to the same authenticated Messages service, using current role/client eligibility. Use an existing office entry if present in the verified base. The scope adds no changes to the separate Advocate Office workflow. |
| Client space and app shell | Use the authenticated member dashboard's Messages and Community sections as entry points. Present care, peer, household and group scopes within Messages, and group discussions and safety actions in Community. The preview is web acceptance evidence. The future native shell uses these same sections and scoped APIs. |
| Legacy access | Preserve the existing protected attachments, documents, notification settings and announcements. Use one canonical candidate inbox entry. Keep existing protected legacy history readable by an authorized history path only if its authorization is established. Do not indiscriminately bridge old data or expose a second live inbox. A missing protected history bridge or migration is a record gap with an owner. |

C-6 checks exact preview project binding and real Auth sessions representing staff, coach, Health Advocate, two unrelated clients and two members of one household. The proof records both directions for staff and client, exchanges with a coach and Health Advocate, bilateral peer chat, household exchange, group chat with all roles, report and queue disposition, block effect, cross-household denial and unrelated participant denial. Report the source and preview deployment used, test outcomes and any unproven item with its owner.

## Established record

### PR #84 and Package A

[PR #84](https://github.com/eaglevisiondigital/revitalizedacademy/pull/84) was `open`, `draft: true`, `merged: false`, `merged_at: null` with an empty discussion when checked. `refs/pull/84/head` and `refs/heads/codex/rva-h7-client-space` both returned `a5a60c74ea9db97d89c63a8698c665ff37023f6f`. Its base branch is `codex/rva-client-migration-20261128`, with baseline `3f4b112e5a91a2129394333128c47a9dd9516ded` used for H7. The entire PR diff has one new 12-line document. Its two commits were recorded as follows.

```text
4db18520ff9e5a564a34964169bf530674c7654f [skip netlify] Record migration client-space acceptance evidence
a5a60c74ea9db97d89c63a8698c665ff37023f6f [skip netlify] Record staging upload inventory and cleanup sequence
```

The complete GitHub PR description follows.

> Documents the existing Package A implementation and verifies its contract without duplicating application code. [H2 migration preview](https://deploy-preview-81--revitalizedacademy.netlify.app), Netlify deploy `6b0c1db9d084eddf86eb6790`, source `5016efd66f064ad8b1610a205ee75e5563233aec`.
>
> 12 focused source/contract checks passed for file signatures, uploads, messaging, retries, and account isolation. Isolated staging reports both upload Edge Functions active at v13. The hosted synthetic upload and message round-trip remains pending access to the preview and approved member/staff sessions. The current environment proxy returned HTTP 403 to CONNECT before the site answered.

The complete committed PR addition is quoted below. [Committed file](https://github.com/eaglevisiondigital/revitalizedacademy/blob/a5a60c74ea9db97d89c63a8698c665ff37023f6f/docs/RVA-H7-CLIENT-SPACE.md)

```markdown
# H7 · Client space, uploads and messaging

Package A is present in the application baseline `3f4b112e5a91a2129394333128c47a9dd9516ded` on `codex/rva-client-migration-20261128`. Continue through the existing authenticated member workspace and staff inbox.

| Path | Verified contract |
| --- | --- |
| Member document upload | Paid member authentication; allowed category, size, MIME and signatures; idempotent retry and compensating metadata deletion when the object upload fails |
| Member message attachment | Authenticated ownership and conversation participation; file size, MIME and signature; idempotent retry and cleanup for failed row insertion |
| Private message send | Same ID is accepted only for the same sender, conversation and body; form preserves message and attachment IDs on retry; repeat submit is prevented while a request is pending |
| Account isolation | Member dashboard clears cached goals before loading another account; sign-out replaces the member document |

`node --test tests/member-document-upload.cjs tests/member-message-attachment-upload.cjs tests/member-message-idempotency.cjs tests/member-state-isolation.cjs` passed 12 checks. These are source/contract checks. The isolated staging project reports `member-document-upload` and `member-message-attachment-upload` active, both version 13. The current preview still needs a file upload and a message round-trip using approved synthetic staging members and staff, followed by an account switch proving the second member cannot see the first member's private content.
```

I ran the quoted command again from a detached checkout of the exact PR head. It exited 0 after resolving an initial wrong-working-directory run whose relative reads targeted `main`. The corrected run printed the following.

```text
✔ member document upload requires authenticated paid member access
✔ member document upload enforces category size type and signatures
✔ member document upload is idempotent and compensates partial failure
✔ message attachment upload requires authenticated ownership and conversation participation
✔ message attachment upload enforces bucket limits and file signatures
✔ message attachment upload is idempotent and cleans orphaned storage on row failure
✔ member message send uses explicit client-generated idempotency keys
✔ duplicate message IDs are accepted only for the same sender conversation and body
✔ message and attachment IDs persist through retry and clear after success or close
✔ message submit is disabled while send is active
✔ dashboard refresh clears cached vNext goal state before new member data loads
✔ signout performs a clean member-page reload to clear rendered private state
ℹ tests 12
ℹ pass 12
ℹ fail 0
ℹ skipped 0
```

The implementation is inherited from Package A. The client drawer opens current conversations, reads the separately scoped `member_messages` and attachment rows, marks read on open and inserts text with sender/body and retry identity. The staff Coach Inbox is a list, unread status, thread reader and composer. The member upload functions are outside the community work, and the new candidate replaces the care messaging path with narrower access and preserves H7's idempotency and account-isolation behaviors. No candidate imports PR #84's inherited branch tree. [Client implementation](https://github.com/eaglevisiondigital/revitalizedacademy/blob/a5a60c74ea9db97d89c63a8698c665ff37023f6f/member/member110.js) · [Staff implementation](https://github.com/eaglevisiondigital/revitalizedacademy/blob/a5a60c74ea9db97d89c63a8698c665ff37023f6f/portal/portal-member-messaging.js)

`member_conversations` records kind, contact, household, membership, creator, status and activity times. `member_conversation_participants` records identity, participant type, membership separation times, mute and per-user read timestamp. `member_messages` records conversation, sender and body with edit/delete time. `member_message_attachments` records the message ID, storage path, file name, type and size. The checked-in legacy coach trigger creates/maintains a `coach_client` conversation for the current assignment and marks the prior coach as left. The same schema has `family` conversation scaffolding for Auth users on active members of the household. There is no evidence in PR #84 of a staff uploads PDF → client views PDF → messages exchanged each way walkthrough. The inherited tests do not cover that sequence, and the PR explicitly leaves the client upload/message round trip and account switch open. The H2 preview infrastructure reports a 200 for the portal and configuration, which is separate from authenticated acceptance. [Schema at PR base](https://github.com/eaglevisiondigital/revitalizedacademy/blob/3f4b112e5a91a2129394333128c47a9dd9516ded/supabase/baselines/2026-09-26/schema.sql#L1393-L1440) · [H2 draft PR #81](https://github.com/eaglevisiondigital/revitalizedacademy/pull/81)

### Committed role equivalent

**RECORD GAP** — `rva-client-space-messaging-assignment-20261129.md` was absent from the main, Package A base and preview, H6/H7, and app-platform Git trees examined. The repository code search returned `{"results":[]}`. Closest committed role contract is the H7 document and its pinned baseline schema; the file itself and its complete approved role matrix are not available. Lane lead owns locating the original. The role model above resolves the gap conservatively and can be checked against a subsequently recovered assignment.

The complete legacy conversation-read policy follows.

```sql
CREATE POLICY "member_conversations_access" ON "public"."member_conversations" AS PERMISSIVE FOR SELECT TO "authenticated" USING (((EXISTS ( SELECT 1
   FROM member_conversation_participants mcp
  WHERE ((mcp.conversation_id = member_conversations.id) AND (mcp.user_id = ( SELECT auth.uid() AS uid)) AND (mcp.left_at IS NULL)))) OR (private.staff_has_permission(( SELECT auth.uid() AS uid), 'messaging.manage'::text) AND (contact_id IS NOT NULL) AND private.staff_can_access_contact(( SELECT auth.uid() AS uid), contact_id))));
```

New care threads require actual participation as well as current staff/coach/Health Advocate scope. The legacy sender policy includes `OR private.staff_has_permission(( SELECT auth.uid() AS uid), 'messaging.manage'::text)`. That broad branch is not in the candidate model. The base `staff_access` check enumerates `'owner'::text, 'admin'::text, 'coach'::text, 'financial'::text, 'support'::text`. The legacy coach participant builder writes `owner`, `admin`, `support` or falls back to `coach`. The baseline does not define a Health Advocate staff role. The household builder joins active household member contacts to active Auth client accounts. [Care policies and exact predicates](https://github.com/eaglevisiondigital/revitalizedacademy/blob/3f4b112e5a91a2129394333128c47a9dd9516ded/supabase/baselines/2026-09-26/schema.sql#L25564-L25605) · [Legacy staff role check](https://github.com/eaglevisiondigital/revitalizedacademy/blob/3f4b112e5a91a2129394333128c47a9dd9516ded/supabase/baselines/2026-09-26/schema.sql#L15248-L15252) · [Legacy assignment helper](https://github.com/eaglevisiondigital/revitalizedacademy/blob/3f4b112e5a91a2129394333128c47a9dd9516ded/supabase/baselines/2026-09-26/schema.sql#L5831-L5900) · [Legacy household helper](https://github.com/eaglevisiondigital/revitalizedacademy/blob/3f4b112e5a91a2129394333128c47a9dd9516ded/supabase/baselines/2026-09-26/schema.sql#L6004-L6059)

### Staff Messages and the deployed asset record

`portal/portal-shell.js` defines `{key:"messages",label:"Messages",subs:[["Coach Inbox",".staff-inbox-panel"]]}` and resolves `messages:[content.querySelector(".staff-inbox-panel")]`. The actual private portal thread implementation is `portal/portal-member-messaging.js`, which reads `admin_staff_inbox`, `admin_contact_conversations` and `member_messages`, marks the operator's read timestamp via `member_conversation_participants`, inserts text and creates scoped attachment URLs. The staffed Community section already exists as Announcements and includes publishing, pinning and moderation of existing legacy posts. Its own source also calls the `admin_community_*` projections. [Portal shell](https://github.com/eaglevisiondigital/revitalizedacademy/blob/79debed92925b920f9052d9c522a796bbf929223/portal/portal-shell.js#L34-L36) · [Staff Messages](https://github.com/eaglevisiondigital/revitalizedacademy/blob/79debed92925b920f9052d9c522a796bbf929223/portal/portal-member-messaging.js#L148-L197) · [Legacy Community manager](https://github.com/eaglevisiondigital/revitalizedacademy/blob/79debed92925b920f9052d9c522a796bbf929223/portal/portal-community.js#L84-L155)

The distinct `portal/portal-messaging.js?v=107` module handles outreach. Its source says `client.from("contact_sms_preferences")`, `client.from("communication_channel_settings").select("*").eq("channel", "sms")`, `client.from("message_templates")`, `client.from("contact_messages")`, `client.from("personal_video_messages")` and `.from("personal_video_views")`. It handles contact consent, SMS text templates and draft/copy/device text-app handoff, contact outreach history, and personal-video upload, share link and view tracking. The module is present in the October 7 candidate manifest. The source and manifest have the same SHA-256 digest.

```text
700b1d90bc9f07afb07c7fe88f2075d492ff621ff21fa00b61807e379daec7b8  portal/portal-messaging.js
```

The Package A preview branch's version hashes to `bff97e45254a99e1c17e96eab074cf273d73df5532ecffe16617ce864f119349`. The locked deploy’s current asset bytes remain unverified. [Checked-in asset](https://github.com/eaglevisiondigital/revitalizedacademy/blob/79debed92925b920f9052d9c522a796bbf929223/portal/portal-messaging.js#L201-L232) · [October candidate manifest](https://github.com/eaglevisiondigital/revitalizedacademy/blob/79debed92925b920f9052d9c522a796bbf929223/docs/deployment-evidence/2026-10-07-production-client-lifecycle/candidate-manifest.json#L316-L318)

**RECORD GAP** — no November 30 recovered Netlify archive pathname or archive-derived hash for `portal/portal-messaging.js` was present in the supplied files, default branch, Package A branch or read-only PR #92 Netlify function recovery tree. GitHub commit search for `Netlify archive recovery` returned `{"commits":[]}`. The related [Round 8 record](https://github.com/eaglevisiondigital/revitalizedacademy/blob/4c780069278bd3130d33d7883a6f0f4876ea73dd/docs/round8-r8-1-office-evidence.md) says the earlier deploy has `locked:true`, `has_source_zip:false` and `commit_ref:null` and that the request for its static files received CONNECT 403. That prior result does not substitute for the November 30 archive. Lane lead owns obtaining the recovery receipt and archived bytes or exact checksum. Use the committed taxonomy above for integration in the meantime.

### Legacy object and surface inventory

This inventory covers the checked-in portal/member runtime at `79debed92925b920f9052d9c522a796bbf929223`, the read-only Package A schema and functions at `5016efd66f064ad8b1610a205ee75e5563233aec`, and adjacent notification functions changed by the main lifecycle migration. “Catalog” denotes a checked-in schema snapshot; “preview metadata” denotes presence from `information_schema`, without reading live message rows or proving behavior.

| Domain | Tables and views | Functions, storage and surfaces | Established state |
| --- | --- | --- | --- |
| Care & family chat | `member_conversations`, `member_conversation_participants`, `member_messages`, `member_message_attachments`, `my_conversations`, `my_message_threads`, `my_message_attachments`, `admin_contact_conversations`, `admin_staff_inbox` | `send_my_message`, `mark_my_conversation_read`, `current_user_is_conversation_participant`, `sync_member_message_metadata`, `ensure_coach_client_conversation`, `sync_coach_client_conversation`, `repair_coach_conversation_participants`, `ensure_household_conversation`, `sync_household_conversation`, `member-message-attachments` storage. `member110.js` Messages drawer, daily attention and unread views. `portal-member-messaging.js` Coach Inbox and contact drawer. | Legacy catalog and wired code. Core chat/attachment tables and participant/client projections are present in preview metadata. Broad legacy staff-policy clauses need care when preserving history. Hosted exchange unknown. |
| Package A upload | `member_documents` and `member_message_attachments` | Edge `member-document-upload` and `member-message-attachment-upload` and Member Documents/Files and private attachment surfaces. | Inherited from Package A. PR #84 states active v13 in its isolated staging inventory. C-1 verified 12 source checks. The approved synthetic upload and access walkthrough remains open. |
| Contact outreach | `contact_sms_preferences`, `communication_channel_settings`, `message_templates`, `personal_video_messages`, `personal_video_views`, `contact_messages`, `message_events`, `sms_consent_events` | `log_sms_consent_event`, `personal-videos` storage, legacy Edge `video-message-view`, `/v/` video recipient page, journey contact next-step SMS and contact drawer Messages & Personal Videos. | Catalog and runtime wired, plus matched October candidate outreach asset. Some tables observed in preview metadata. Current hosted/static archive verification remains open. |
| Household scope | `households`, `household_members`, `client_access`, `client_memberships`, `family_change_requests`, `my_household`, `my_family_requests`, `admin_family_requests`, `my_family_hub_summary` and associated summary views | Household activation/composition/validation and member record functions, `ensure_household_conversation`, `sync_household_conversation`, `request_my_family_change`, `cancel_my_family_change_request`, `review_family_change_request`, `create_family_change_request`, `apply_family_change_request`, `notify_family_request_status`. Member Family hub, staff family queue and lifecycle agreement workflow. | Canonical identity and related workflows. Household membership alone does not imply care access or ownership of a secondary Auth login. |
| Groups / Community | `community_spaces`, `community_memberships`, `community_posts`, `community_comments`, `community_reactions`, `community_moderation_events`, `my_community_spaces`, `my_community_feed`, `admin_community_spaces`, `admin_community_metrics`, `admin_community_feed` | `ensure_program_community_space`, `sync_member_community_access`, `sync_member_community_access_record`, `sync_access_to_community`, `current_user_is_community_member`, `moderate_community_post`, `toggle_community_post_pin`. `portal-community.js` staff Announcements, metrics, publishing, moderation. `member110.js` spaces/feed, publishing, reactions and comments. | Legacy catalog and all listed objects present in preview metadata. Both portal and member flows are coded. No verified hosted workflow for the new private-group join/chat, reports, blocks or terms acceptance. |
| Challenges and accountability | `wellness_challenges`, `challenge_enrollments`, `challenge_activity`, `program_challenge_access`, `my_challenges`, `admin_client_challenge_summary`, related progress/habit and achievement data | `enroll_client_in_challenge`, `recalculate_challenge_enrollment`, `sync_progress_to_challenges`, `sync_program_challenge_to_existing_members`, `sync_program_challenges_from_membership`, `reconcile_membership_challenge_access`, `notify_member_challenge`, `notify_member_challenge_completion`. Member Challenges and staff `portal-challenges.js`. | Legacy source/catalog. Reusable independently of group participation. No new challenge or accountability flow in Round 1. |
| In-app notices / delivery | `member_notifications`, `notification_preferences`, `notification_delivery_jobs`, `notification_route_rules`, `my_notifications`, `my_notification_preferences`, `my_notification_preferences_v2`, `my_notification_routes`, `admin_notification_delivery_queue` | `update_my_notification`, `mark_all_my_notifications_read`, `ensure_notification_preferences`, `update_my_notification_preferences`, `notification_scheduled_for`, `queue_notification_delivery`, `emit_notification_sync_event`, Edge `notification-delivery` and `client-lifecycle-delivery`. Member Notifications and settings, dashboard bootstrap, lifecycle agreement and notification flows. | Catalog and application/Edge code. Current main lifecycle migration extends existing notices, roles and queue for agreement delivery. This lane does not broaden access or dispatch externally. |
| Notification event emitters and related scope | Catalog covers contacts, assignments, access, billing, course, appointments, referrals, achievements and resource sources. `my_app_bootstrap` and versioned bootstrap projections expose eligible member data. | `notify_refuel_invitation`, `notify_client_assignment`, `notify_client_assignment_completion`, `notify_member_course_access`, `notify_member_course_completion`, `notify_member_access_activation`, `notify_member_appointment`, `notify_program_resource_members`, `notify_program_resource_access`, `notify_resource_publish`, `notify_client_agreement_status`, `notify_billing_invoice_status`, `notify_member_goal_completion`, `notify_referrer_status_change`, `notify_referral_reward_status`, `notify_member_achievement`, `notify_member_companion_answer`. Current lifecycle migration also adds private/public `claim_production_agreement_delivery` and `finish_production_agreement_delivery` for queue delivery. | Existing producers tied to their own lifecycles. Presence in committed sources does not establish current deployment or delivery. |

The C-2 metadata query on `ferlxtisjxdvkjkgkqiy` was `select table_name from information_schema.tables where table_schema='public' and table_name ~ 'commun|messag|conversation';`. It returned `my_message_threads`, `communication_channel_settings`, `message_templates`, `personal_video_messages`, `contact_messages`, `message_events`, `member_conversations`, `member_conversation_participants`, `member_messages`, `member_message_attachments`, `my_conversations`, `admin_contact_conversations`, `my_message_attachments`, `community_spaces`, `community_memberships`, `community_posts`, `community_comments`, `community_reactions`, `community_moderation_events`, `my_community_spaces`, `my_community_feed`, `admin_community_metrics`, `admin_community_spaces`, `admin_community_feed`. C-2 also observed no `staff_access` rows and no advocate-named tables in preview at the time of that read. The committed schema contains the remaining name/purpose entries above. This confirms a prior Community and Messages implementation footprint. The new behavior has a separate hosted proof requirement. [Legacy schema snapshot](https://github.com/eaglevisiondigital/revitalizedacademy/blob/5016efd66f064ad8b1610a205ee75e5563233aec/supabase/baselines/2026-09-26/schema.sql) · [Legacy notification routing](https://github.com/eaglevisiondigital/revitalizedacademy/blob/5016efd66f064ad8b1610a205ee75e5563233aec/docs/NOTIFICATION_ROUTING_VNEXT.md) · [Main lifecycle migration](https://github.com/eaglevisiondigital/revitalizedacademy/blob/79debed92925b920f9052d9c522a796bbf929223/supabase/migrations/20261007224150_production_client_lifecycle_v1.sql)
