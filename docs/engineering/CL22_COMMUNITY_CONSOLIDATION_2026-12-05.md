# CL-22 Community consolidation finish record

December 5, 2026

| Delivery | Revision |
| --- | --- |
| Current main at branch creation | `feb6c96ca8a46febcab54e946eda27a38114c373` |
| Branch | `codex/rva-cl22-community-consolidation` |
| Tested implementation | `be679d7` |
| Consolidated Draft PR | To be recorded on opening |

The branch uses source-attributed cherry-picks in dependency order, C-1, C-2, C-3, C-5, C-4, and C-6. All picks applied cleanly. The generated preview needed changes to use current main’s staff authentication and asset list. The consolidation supersedes the source drafts as the proposed delivery vehicle. Their disposition stays with DT and David.

## Per-PR carry

| Source | Carried | Adapted for consolidation | Dropped |
| --- | --- | --- | --- |
| C-1 [#168](https://github.com/eaglevisiondigital/revitalizedacademy/pull/168) | The full [Community and Messaging Design Contract](../RVA_COMMUNITY_DESIGN_CONTRACT.md), unchanged. | The current portal supplies the established Messages and Community slots. The contract governs candidate access and safety inside those slots. | None. |
| C-2 [#167](https://github.com/eaglevisiondigital/revitalizedacademy/pull/167) | The 14-table foundation migration, platform fixture, Docker test driver and 54-assertion suite, unchanged. | Added a separate forward preview hold so C-5 can coexist with the C-2 posting closure. The original migration remains byte-identical. | None. |
| C-3 [#169](https://github.com/eaglevisiondigital/revitalizedacademy/pull/169) | Scoped care conversations, recipient discovery, unread state, safe retries, styles, documentation and direct test suite. | The integrated inbox and standalone member lane hide the composer. Added a regression for the paused composer. | Omitted empty commit `1942455`, an old deploy-skip marker. |
| C-5 [#171](https://github.com/eaglevisiondigital/revitalizedacademy/pull/171) | Private group chat and discussions, terms, phrase filtering, reports, staff moderation, bilateral blocking and published support. The safety migration, SQL assertions, styles and safety controller are unchanged. | Put discussion and group-chat composers behind the preview hold. Added a DOM regression for reading and reporting with the composer absent. | None. |
| C-4 [#170](https://github.com/eaglevisiondigital/revitalizedacademy/pull/170) | Peer opt-in, family-space controls, styles, DOM tests and SQL isolation assertions. | Propagated read-only mode to peer and family composers. | None. |
| C-6 [#172](https://github.com/eaglevisiondigital/revitalizedacademy/pull/172) | Both unique integration commits, including the isolated build, account-scoped routes, browser fixture and seven-role acceptance scenario. | Reconciled the builder with current main’s environment scripts, auth binding, MFA and dashboard assets. Revalidated the Community role on staff access renewal. Added locked-preview browser checks and restricted the hosted CLI to reads against existing synthetic fixtures on the exact immutable staging artifact. The full write scenario uses an explicit fixture transport. | Omitted eight copies of the C-1 through C-5 commits and obsolete transforms that inserted a second environment binding or targeted the old auth marker. |

### Current-main behavior and contract decisions

- Current main already loads the runtime config and environment resolver. The candidate uses those scripts once, restricts the staff client to the isolated preview project and exact origin, and retains the existing MFA and session machinery. The integration clears private controllers during staff access refresh or loss and rechecks the role on successful renewal.
- The generated preview replaces the legacy live Coach Inbox and mail composer with one scoped inbox. The separate staff Announcements path and the contact drawer’s SMS consent, text-app handoff, history and personal-video outreach are retained. The main source files and the normal site manifests retain their existing paths.
- The new inbox scopes care to the exact participants under the contract. Legacy access to protected message history and attachments needs its own authorization and migration decision by the Community lane lead. Existing storage and documents integrations remain on their existing paths.

## Acceptance

| Item | Result | Evidence |
| --- | --- | --- |
| 1. C-1 contract | **PASS** | [Design contract](../RVA_COMMUNITY_DESIGN_CONTRACT.md). A single authenticated account resolves access from current permissions, staff eligibility, client membership and exact assignments. Care threads stay private to the pair. Peer opt-in is bilateral, family membership is canonical, and groups require an explicit invitation, current terms and acceptance. The safety tests cover terms, filtering, reporting, authorized moderation, bilateral blocks and published support. |
| 2. C-2 foundation | **PASS** | `rva-community-data.sql` passed **54/54** in disposable PostgreSQL. Verified all 14 tables and RLS, household isolation and Health Advocate assignment revocation cascading to thread access. Preview catalog showed **14/14** with RLS enabled. |
| 3. C-3 care messaging | **PASS** | `rva-community-direct.cjs` passed **13/13**, including the new composer regression. The PostgreSQL foundation assertions cover staff, coach, Health Advocate and client scopes. Direct tests cover scoped discovery and safe retry and unread behavior. The repository’s `npm test` is C-3’s original full-suite command. See the standard results below. |
| 4. C-5 groups and S-13 | **PASS locally** | `rva-community-safety.sql` passed **44/44** and `rva-community-groups.cjs` passed **8/8**. Disposable PostgreSQL proved terms, normalized phrase filtering, reporting a message and post, authorized moderator queue access, hide and restore, and bilateral blocking. Positive writes ran in a disposable safety fixture. The candidate posting hold was separately verified with C-5 installed. Hosted workflow is owed. |
| 5. C-4 peer and household | **PASS** | `rva-community-peer.sql` passed **7/7** and `rva-community-peer.cjs` passed **5/5**. The SQL checks confirmed bilateral opt-in, non-participant peer denial and denial of another household’s family space and message history. |
| 6. C-6 integration | **PASS locally** | `rva-community-preview.cjs` passed **10/10**, including shared Coach and Health Advocate inbox routes and staff-access renewal. `rva-community-preview-runner.cjs` passed **3/3**. Exact-built Chromium against an isolated API fixture passed staff inbox, announcements and moderation, mobile member Messages and Community, private discussion feed and chat, closed composers and sign-out. All Community Node tests passed **39/39**. |
| 7. Posting activation | **PASS locally** | `rva-community-posting-hold.sql` passed **9/9** with C-5 active. It denied new care, peer, family, group chat and discussion content under authenticated participant roles. Authorized reads remained available and denied writes created zero rows. The same assertions passed with the hold installed before C-5. The generated preview also hides the composers. No posting flag, toggle or permission grant was enabled. |
| 8. Repository checks | Pending final standard suite receipt. | See the standard results below. |
| 9. Hosted walkthrough | **OWED** | Preview catalog and migration receipts were verified. The nominated PR #277 account exists and is confirmed but has no Community client role. The preview project had zero eligible Community clients and zero Community groups. The runner’s connection to preview Auth also returned `curl: (56) CONNECT tunnel failed, response 403`. No hosted walkthrough was performed. |

## Preview migrations

Only project `ferlxtisjxdvkjkgkqiy` was queried. Both historical migrations were already applied there. The exact SQL bytes matched each existing ledger statement, resolving the earlier C-5 approval item without a new application.

| Preview migration source | Observed state |
| --- | --- |
| `supabase/environment-migrations/preview/20261130131523_rva_community_data.sql` | Applied before this round as `20261130133342 rva_community_data`. Single ledger statement MD5 `a48302ac06c0ef042a9dfc5d751b11be` matched the file. |
| `supabase/environment-migrations/preview/20261130131531_rva_community_safety.sql` | Applied before this round as `20261130144118 rva_community_safety`. Single ledger statement MD5 `e8e9d02de41ec4cfff2825ff3439a830` matched the file. The two private safety tables and authenticated RPC wrappers were present. |
| `supabase/environment-migrations/preview/20261205144106_rva_community_posting_hold.sql` | Tested locally only. An approved application and verification on the dedicated preview database is required before hosting this branch there. Where only C-2 exists, install the hold before C-5 to preserve the posting closure across the safety upgrade. |

## Standard checks

Standard suite results are pending.

## Hosted proof owed

The dedicated staging artifact for this branch has no hosted walkthrough. The older PR #277 preview is from another branch and deployment. Run the following with approved synthetic identities and an isolated fixture. Keep the shared preview posting hold in place.

1. Verify the immutable draft deploy serves the consolidated code and points to the approved preview project. Confirm the posting hold rejects new content on the consolidated preview. Use the designated PR #277 synthetic client once it has the required Community role and working preview access.
2. Sign in at `/member/messages/`, open Community, select an explicitly joined private discussion and verify that the feed displays its permitted posts and replies. Open private group chat in the same Messages workspace. Confirm a pending invite reveals the invitation but no content.
3. On a separately approved disposable hosted fixture with only synthetic participants and the exact candidate assets, post in a dedicated synthetic test group as a permitted fixture account. Report the post as a second eligible member. Sign in as an authorized owner or admin, open `/portal/#community`, locate the report in the Moderation queue and hide the post. Reopen the member feed to verify removal and verify the disposition and moderator record in the resolved queue. Keep any write allowance confined to the disposable fixture.
4. In that fixture block a synthetic peer and check denial of reads and sends in both directions. Check that a separate non-participant has no peer-thread inbox, row or direct-message access. Check that a client in a different household cannot reach the family space or read its messages.
5. Record the immutable deploy, source SHA, roles, and observed PASS or FAIL for feed, groups, moderation, blocking, peer isolation and family isolation. Keep secrets and private user identifiers out of the receipt.

## Open items and release boundary

- Hosted walkthrough and verification of the posting hold on the shared preview database remain owed.
- Integrated CL-22 challenges remain open. C-1 inventories the legacy Challenges surface and scheduling system, and the six drafts contain no new CL-22 challenge integration.
- CL-22 activation also depends on S-11. Client-facing Vitality Roadmap delivery is still awaiting production acceptance.
- Production Netlify deploy `6b12a2469d7be62c85611dff` is current and locked. Nothing was merged or published to production. Production data and the production Supabase project were untouched. Community posting remains inactive in this consolidation while safety proof is outstanding.
