# R20-4 Health Advocate CRM

**CARRIED.** The five items below are Justyn’s direction from the November 30 call. His November 30 Basecamp input asks for the full contact record and follow-up history for advocates. David’s confirmation is required for any proposed permission expansion. The bundle attributes these statements to Justyn. The original November 29 Staff Referrals Breakdown and Leaderboard State assignment remains a named record gap held by the original task owner. The published CRM draft reports provide the continuity available to this handoff. [R20-1 reconciliation](https://github.com/eaglevisiondigital/revitalizedacademy/blob/codex/r20g-1-reconciliation/docs/operations/r20g-1-reconciliation-20261201.md) · [R19-4 report](https://github.com/eaglevisiondigital/revitalizedacademy/blob/9c3d03fe8f9fdd796bd09c109a0c197b568a7f49/docs/RVA_ROUND19_R19-4_CRM.md)

## Starting record

GitHub branch and PR head refs identify the lineage from #177 and #182 through R15 #188 at `3041e98`, R16 #195 at `29ceaa7`, R17 #199 at `0c40ebe`, R18 #203 at `40c7362`, and R19 #212 at `9c3d03fe8f9fdd796bd09c109a0c197b568a7f49`. R19 carried all five items. It found existing CRM rows without established fictional provenance, zero conventional fixture markers and neither candidate RPC. R19 reported using the existing own-lead gate with zero added field or row grants. R19's report supplies that handoff's evidence and limitations. [R19-1 register](https://github.com/eaglevisiondigital/revitalizedacademy/blob/91c0da7/docs/operations/r19g-1-reconciliation-20261130.md) · [R19-4 draft #212](https://github.com/eaglevisiondigital/revitalizedacademy/pull/212)

R15-4's **LOCAL** `node --test tests/staff-advocate-crm.cjs tests/staff-session-runtime.cjs` reported `13 pass / 0 fail / 0 skip`. Its wider command added `tests/post-logout-module-guards.cjs` and reported `17 pass / 1 fail / 0 skip`. The inherited test expected `portal.js?v=193` and `portal-staff-onboarding.js?v=145`. R18-4 reported aligning those expectations with the draft URLs `nda-onboarding-20261015-crm` and `146`, then recording `18 pass / 0 fail / 0 skip` locally. R19-4 reported `19 pass / 0 fail / 0 skip` with the same three Node files. That run covered synthetic People attribution before and after reassignment, lead and client profile order, period and tie ranking, competition, stale rows and validation on overlapping requests, CSV labels, preview isolation, session and post-logout guards. Its added regression reported `"loading":[0,0],"rejected":[0,0,"Enter a competition name."]`. The separate disposable database run reported `4 pass / 0 fail / 0 skip` for attribution, scope, the pagination cursor and advocate-only report denials. These are historical local checks. [R15-4 report](https://github.com/eaglevisiondigital/revitalizedacademy/blob/3041e98/docs/RVA_ROUND15_R15-4_CRM.md) · [R18-4 report](https://github.com/eaglevisiondigital/revitalizedacademy/blob/40c7362/docs/RVA_ROUND18_R18-4_CRM.md) · [R19-4 report](https://github.com/eaglevisiondigital/revitalizedacademy/blob/9c3d03f/docs/RVA_ROUND19_R19-4_CRM.md)

## Required surface and opening probes

The required surface for (a) and (b) is signed-in People on **HOSTED PREVIEW**. Item (c) requires signed-in staff Referrals and separately authenticated fictional Office actors. Item (d) requires the signed-in Referrals leaderboard. Item (e) requires hosted staff and Founder rendering, exports and a delivery-blocked synthetic notification. All are bound to the isolated preview and Supabase project `ferlxtisjxdvkjkgkqiy`. The historical portal used by R19 and the draft #212 portal URL were both probed. The result leaves deploy availability and project binding of each portal unverified.

```text
$ curl -sS --connect-timeout 8 --max-time 12 -o /dev/null -w 'CONNECT=%{http_connect} HTTP=%{http_code} %{url_effective}\n' "$URL"
curl: (56) CONNECT tunnel failed, response 403
CONNECT=403 HTTP=000 https://deploy-preview-203--revitalizedacademy.netlify.app/portal/
curl: (56) CONNECT tunnel failed, response 403
CONNECT=403 HTTP=000 https://deploy-preview-212--revitalizedacademy.netlify.app/portal/
curl: (56) CONNECT tunnel failed, response 403
CONNECT=403 HTTP=000 https://ferlxtisjxdvkjkgkqiy.supabase.co/auth/v1/health
```

The two R19 targets reproduce its reported proxy result. This round adds the #212 portal probe and the function ACL catalog check below. **Diagnosed-and-owned** by Managed Environment Engineering for the hosted route. Verify the enforced allowlist with fresh portal and Auth probes and identify the isolated portal deploy and bound project before CRM Engineering provisions fictional fixtures. `HTTP=000` means the proxy rejected CONNECT before origin response.

### Records and schema

The Supabase management connector independently reached the **HOSTED PREVIEW DATABASE**. Read-only aggregate queries counted conventional fixture markers and the types of supporting records. The marker results leave provenance unverified. Existing records were excluded from the acceptance set. This is database inventory evidence.

```sql
SELECT
 (SELECT count(*) FROM auth.users WHERE email ILIKE '%@example.test') AS fixture_auth_users,
 (SELECT count(*) FROM public.referral_profiles WHERE display_name ILIKE 'Synthetic %') AS fixture_referral_profiles,
 (SELECT count(*) FROM private.affiliate_memberships) AS memberships,
 (SELECT count(*) FROM public.contacts WHERE record_kind='crm') AS crm_contacts,
 (SELECT count(*) FROM private.affiliate_conversions WHERE state='assigned') AS assigned_conversions,
 (SELECT count(*) FROM private.affiliate_request_receipts WHERE action='contacts.create') AS office_intake_receipts,
 (SELECT count(*) FROM private.affiliate_touches) AS touches;
```

```text
fixture_auth_users=0 fixture_referral_profiles=0 memberships=9 crm_contacts=16
assigned_conversions=2 office_intake_receipts=1 touches=6
```

A separate catalog query used `to_regprocedure` for `public.staff_advocate_attribution(uuid[])`, `public.staff_advocate_lead_page(date,date,timestamptz,uuid)` and `public.affiliate_friday_operation(text,jsonb,text)`. It used `to_regclass` for `private.affiliate_activity_rankings` and `private.affiliate_earnings_rankings`.

```text
attribution_rpc=false activity_rpc=false legacy_activity=true legacy_earnings=true office_operation=true
```

The next query used `pg_proc.prosecdef` and `has_function_privilege(role,p.oid,'execute')` for `public.affiliate_friday_operation(text,jsonb,text)` and `public.staff_assign_existing_affiliate_contact(uuid,uuid)`. This advances the evidence from routine presence to entry-point grants.

```text
routine                                  security_definer  authenticated_execute  anon_execute  service_role_execute
affiliate_friday_operation               true              true                   false         false
staff_assign_existing_affiliate_contact  true              true                   false         false
```

These ACLs describe permission to enter the existing routines. Row and field behavior inside the routines still requires separately authenticated fictional actors. A privileged catalog read provides schema evidence. CRM Engineering owns creating the qualified synthetic acceptance set on the isolated preview and removing those fixtures and sessions after the checks. The proxy prevents provisioning through the supported Auth route from this environment. No fixtures were created.

## Per-item disposition

| Justyn’s item | State and closing action |
| --- | --- |
| (a) Original attribution in People | **CARRIED, diagnosed-and-owned.** The hosted preview database lacks the candidate projection. The draft uses `private.advocate_lead_origins` in both attribution and reporting. Tracked intake joins the assigned conversion with the pinned form and recorded touch. Office intake uses the `contacts.create` receipt. The earliest per-contact origin survives changes to staff assignment in the reported local fixture. CRM Engineering owns the before state for a source-filtered fictional tracked lead, then the post-change People list and record for tracked and Office intakes, an organic lead and a reassigned lead. Hosted signed-in path blocked by the allowlist gap. |
| (b) Contact profile order | **CARRIED, diagnosed-and-owned.** The published draft's local rendering places `contact-details-section` and `contact-notes-section` first. CRM Engineering owns the signed-in isolated lead and client rendering that demonstrates area and notes first and keeps coaching access, enrollment, payments, agreements and files reachable. Hosted signed-in path blocked by the allowlist gap. |
| (c) Staff breakdown, own-lead contact and follow-up history | **CARRIED, diagnosed-and-owned.** Preview catalog confirms the staff lead report RPC is absent. In the unverified candidate each staff record reads through the existing staff CRM and contact checks, and reporting also requires Referrals permission. The #195 Office overlay presents the existing own-contact fields and paginated Office notes. Its field inventory includes contact name, email, phone, lifecycle, follow-up stage and time, source and timestamps. Area, staff CRM notes, billing, agreements and files are outside that reviewed payload. CRM Engineering owns distinct counts and newest-first rows for two fictional advocates, the staff open into the People profile and notes, and the owner read plus cross-advocate row and note denial in separate Advocate Office sessions. Hosted signed-in path blocked by the allowlist gap. CRM Permissions owns mapping exactly what extra fields or rows Justyn’s input would add and bringing any proposed widening to David for confirmation. R20-4 added zero grants and did not exercise an expanded view. |
| (d) Lead activity leaderboard | **CARRIED, diagnosed-and-owned.** Preview state is **partial** on catalog evidence. Both legacy ranking views exist and the draft lead-activity RPC is absent. The candidate's local source and R19 output describe the shared intake source, Today, This week, This month, Custom range and a session-level competition with name, dates and metric. Local scores `2, 2, 1` produced ranks `1, 1, 3`. CRM Engineering owns signed-in range, ranking and competition verification on the isolated preview. Justyn's proposed 15% / 20% / 25% tiers conflict with his stated 10% sales-commission cap. Payout terms remain held for his consult with David. This handoff contains only evidence and leaves commission settings untouched. |
| (e) Founder and staff wording | **CARRIED, diagnosed-and-owned.** The hosted signed-in sweep is blocked by the allowlist gap. The source inventory below carries the draft changes and records the live preview database copy still present. CRM Engineering owns rendered People, Referrals, Share Center and CSV acceptance. Office Release owns the recovered Office and account wrapper. Office Notifications owns the copy-only preview plan and a delivery-blocked synthetic notification. Founder Restoration owns the remaining archive and rendered Founder sweep. |

### Naming inventory

| Surface | Before and candidate after strings, by evidence surface |
| --- | --- |
| People source filter, drawer, record and CSV import/export | **LOCAL historical draft source and fixture.** `Affiliate Office` or `affiliate_office` to `Health Advocate Office`. `affiliate` to `Health Advocate`. #177 and #182 carry the presentation changes while CSV import maps back to the stored keys. |
| Referrals report, create-program dialog and profile counts | **LOCAL repository source.** Main has `REFERRALS & AMBASSADORS`, `Create referral / ambassador program` and `Active Ambassadors`. #177's candidate uses `HEALTH ADVOCATE REFERRALS`, `Create Health Advocate referral program` and `Active referral profiles`. |
| Recovered Office, account and Share Center navigation | **LOCAL historical overlays.** #195 and #199 carry `Your Affiliate Dashboard` to `Your Health Advocate Dashboard`, `Affiliate links` to `Health Advocate links`, `Affiliate notes` to `Follow-up history` and `Affiliate Office` to `Health Advocate Office` in the wrapper, denial and account copy. The deployed render awaits the identified isolated Office build. |
| Assignment email and in-app notification | **HOSTED PREVIEW DATABASE.** `pg_get_functiondef` string counts for `public.staff_assign_existing_affiliate_contact(uuid,uuid)` returned `old_subject=2 old_body=2` for `New affiliate lead assigned` and `Affiliate Office`. The reviewed #182 preview plan proposes `New Health Advocate lead assigned` and `Health Advocate Office`. No notification ran. |
| Remaining Founder screens, filters, empty states and exports | **Named record gap.** The restored archive/build and rendered inventory live with Founder Restoration. That team owns supplying the isolated deploy and recording its visible wording. |

## Relationship and continuation

| Surface | R20-4 relationship |
| --- | --- |
| People attribution, profile order, Referrals and leaderboard, CSV, portal scripts, packaging and cache tests | **INDEPENDENT** of R15 #188, R16 #195, R17 #199, R18 #203 and R19 #212. This evidence-only commit starts from verified main. Follow-on hosted acceptance should use the existing #212 candidate with #177 and #182 lineage as unverified draft input. That inherited candidate's hosted acceptance remains open. |
| Office contact readout, notes and wrapper | **INDEPENDENT** of all five rounds. The continuation references the #195 and #199 review overlays targeting the separate recovered Office candidate #163. Their field behavior and render remain open on hosted preview. |
| Assignment notices | **INDEPENDENT** of all five rounds. The read-only query examined existing preview catalog text. Follow-on acceptance should use the #182 copy-only review plan after confirming preview isolation and blocked delivery. |

For the preview fixture session, CRM Engineering should make the two advocates’ today/yesterday totals different while including a tie in a custom range. Include an organic lead and a client, prove both tracked and Office origin paths, reassign one attributed lead, and compare the two signed-in Office sessions against each other’s contact and follow-up rows. Record only fictional assertions and quoted statuses. The access boundary, two attribution RPCs, isolated package and delivery restrictions require verification before any preview fixture writes. [R19-4 fixture and catalog record](https://github.com/eaglevisiondigital/revitalizedacademy/blob/9c3d03f/docs/RVA_ROUND19_R19-4_CRM.md)

R20-4 made no schema, fixture, permission, delivery or deploy changes. Production was untouched.
