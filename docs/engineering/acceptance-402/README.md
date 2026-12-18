# RVA acceptance · PR #402

## Gap 2 · Dave Fowler, Owner viewing as Advocate

[Round 3 · Member Home gate, agreement visibility and record resolution](member-access.md)

On December 18, 2026 at 16:49:03 UTC, a read-only production query matched one confirmed account by the supplied email, active Owner role, name and active Advocate membership. [Aggregate output](production.json) · [Reproducible query](counts.sql). Bind the Owner email as `$1` with authorized read access. An unmatched or ambiguous identity returns no row.

| Production measure | Records |
| --- | ---: |
| Operations · Active clients | 43 |
| Of those, owned by this Advocate | 0 |
| Advocate Office · Follow-up tasks | 0 |
| Advocate Office · My contacts | 0 |
| Advocate Office · Referrals list | 0 |
| Independent check · referrals by referrer or code | 0 |

These are counts from production records. The reported empty states match the eligible rows. Round 3 documents the separate member access decision in the linked record review. No access rules or client assignments changed.

The [deployed Operations script](https://revitalizedacademy.com/portal/portal.js?v=ed05179d727dcf09) reads and displays the client count at lines 145, 871, 887–892 and 906. Its [locked version](../../../config/release-338-inventory.json#L644) differs from the working tree. The live database function `public.affiliate_friday_operation` checks `private.affiliate_lead_owners` for contacts and additionally requires `private.affiliate_task_links` for tasks. Giving every Owner-visible client to the Office would change that authorization boundary.

### Why the Operations count differs from Advocate Office

**Active clients** [displays the clients metric](../../../portal/portal.js#L154-L155) from [admin_dashboard_metrics](../../../portal/portal.js#L888-L910). The production view counts visible contacts with `lifecycle_stage = 'client'`, matching the [schema definition](../../../supabase/baselines/2026-09-26/schema.sql#L18005-L18010). A client’s lifecycle stage does not assign that person to an advocate. No widget change is indicated by the difference in totals.

Public production downloads of the [request client](../../../portal/affiliate-office/affiliate-api-transport.mjs#L117-L158), [response parser](../../../portal/affiliate-office/live-operations.mjs#L40-L49) and [Office renderer](../../../portal/affiliate-office/live-office.mjs#L252-L266) matched the repository byte for byte.

- The [dashboard](../../../portal/affiliate-office/live-office.mjs#L348-L355) requests `contacts?limit=50` and `tasks?limit=50` under `/api/affiliate-office/`. Referrals requests contacts again. The [server](../../../netlify/functions/affiliate-friday-office.mjs#L110-L145) uses the same authenticated identity for both operations. Switching from Owner keeps that identity. The Office RPC selects owned CRM leads and tasks linked to those leads, created by and assigned to the advocate, excluding journey tasks.
- [Member Home](../../../member/app/index.html#L137) has no Office contact, referral or task list. It links to the separate [Advocate Center](https://revitalizedacademy.com/member/ambassador/ambassador.js?v=2), which reads `my_ambassador_center.total_referrals`. Its [task board](https://revitalizedacademy.com/member/ambassador/tasks/tasks.mjs) calls `get_my_advocate_project_tasks`. [Staff Referrals](../../../portal/portal-referrals.js#L116-L128) uses administrative views. These totals do not feed Office. No profile-completion request appeared in the reviewed Advocate tools.
- [List controls](../../../portal/affiliate-office/live-office.mjs#L124-L160) default to all statuses and show five rows per page. Search applies to loaded records. [Load more](../../../portal/affiliate-office/live-office.mjs#L487-L510) requests the next server cursor. A result of 43 eligible rows fits in the initial request and takes nine display pages. Pagination cannot explain an initial zero for that result.

## Gap 3 · Profile prompts

### Health & Hope Live

**No profile-completion request found.** Public GETs of the [staff workspace](https://revitalizedacademy.com/portal/health-hope-live), its [v14 script](https://revitalizedacademy.com/portal/health-hope-live.js?v=14) and the [shared switcher](https://revitalizedacademy.com/portal/portal-dashboard-switcher.js) matched `be1106c` byte for byte. PR #402 changes [when the switcher appears](../../../portal/health-hope-live.js#L153-L197) and [loads v15](../../../portal/health-hope-live.html#L8-L11). This check used public assets.

The [access check](../../../portal/health-hope-live.js#L665-L670) opens [event operations, participation and review](../../../portal/health-hope-live.html#L41-L61) according to staff permissions. [Skip to event workspace](../../../portal/health-hope-live.html#L18) moves keyboard focus. [Account search](../../../portal/health-hope-live.html#L196-L213) manages class groups and [Connect & Follow-Up](../../../portal/health-hope-live.html#L379-L390) schedules a task. The [public event form](../../../health-hope-live.html#L56-L67) collects registration details. None asks staff to complete their own profile, so no dismissal control was added here.

### Clients workspace

**The staff Clients workspace has no dismissible profile-completion prompt.** The [coach view](https://revitalizedacademy.com/portal/portal-coach-workspace.js?v=1#L21-L48) removes interactive controls and [displays intake status](https://revitalizedacademy.com/portal/portal-coach-workspace.js?v=1#L145-L168).

A client answers profile questions in [Member Home on preview #402](https://deploy-preview-402--revitalizedacademy.netlify.app/member/app/). Staff can review a selected client’s progress under **People → Clients**. Only the signed-in member controls their reminders.

| Surface | Verified behavior |
| --- | --- |
| Member Home | [The page](../../../member/app/index.html#L18-L25) loads the intake and client scripts. [The client shell](../../../member/app/client-shell.js#L15-L22) connects the intake and photo controls. It [checks the authenticated user and paid member access](../../../member/app/client-shell.js#L63-L92), reveals `#client-workspace` and passes that member’s ID and account preferences to both controls. This runs [on page load and return](../../../member/app/client-shell.js#L175-L182). |
| Incomplete profile | [The intake view](../../../member/app/member-intake.js#L367-L383) shows **Dismiss profile reminders** for an incomplete profile, missing items or unanswered Roadmap questions. [Dismiss and resume](../../../member/app/member-intake.js#L119-L148) update the [member’s display preference](../../../member/profile-preferences.js#L5-L25). [Prompt](3-prompt.png) · [Fresh browser context](3-fresh-browser.png) · [Resumed](3-resumed.png) · [Full intake](3-intake.png) |
| Staff and Advocate Office | [Clients](../../../portal/portal-people-directory.js#L222) filters the directory by client stage. [Client profile](../../../portal/portal-starting-score.js#L181) retrieves the selected contact for the coach. [Operations Account settings](../../../portal/index.html#L237-L263) edits staff details. [Advocate Account](../../../portal/affiliate-office/live-office.mjs#L274-L275) displays identity and referral code. |

**Production source check, December 18.** Public GETs returned HTTP 200. The [production coach workspace](https://revitalizedacademy.com/portal/portal-coach-workspace.js?v=1) copies the Member Home layout and removes scripts, forms and buttons (lines 21–48). It renders intake statuses from the coach-authorized contact query (lines 145–168 and 186–194). That explains why staff can see a familiar dashboard without the member’s dismissal controls.

The [published client shell](https://revitalizedacademy.com/member/app/client-shell.js?v=review-20261214) loads intake with the user ID alone (line 89). The [published intake script](https://revitalizedacademy.com/member/app/member-intake.js?v=profile-1217) offers **Skip for now** for one item (lines 264–270 and 317–318). The [#402 release candidate](production-static.sha256#L3-L9) includes the updated shell, preference helper and intake assets. Signed-in screenshots above come from TEST. Production verification here used public source only.
