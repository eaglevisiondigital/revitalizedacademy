# R14-4 Health Advocate CRM evidence

**Verdict — CARRIED.** All five of Justyn’s November 30 CRM requests still require signed-in hosted acceptance. The branch stacks on the People and Referrals candidate in draft PR #177 at `80f38cbd8e99314fd7938255025132f38de122df`, which carries reporting code from H10 draft PR #87. The November 29 Staff Referrals Breakdown and Leaderboard State assignment remains a named record gap with its task holder. The Share Center profile-data owner holds the authoritative display label for the blank roster profile identified in Round 13. [R14-1 establishment](https://github.com/eaglevisiondigital/revitalizedacademy/blob/2d7974f3eb0f91f1a3da9401fb447901a3afbaaa/docs/RVA_ROUND14_R14-1_RECONCILIATION.md) · [R13-4](https://github.com/eaglevisiondigital/revitalizedacademy/pull/177) · [H10 reporting candidate](https://github.com/eaglevisiondigital/revitalizedacademy/pull/87)

## Hosted and catalog evidence

The fresh hosted probes reproduce **the allowlist gap**. Managed Environment Engineering owns verifying egress for the exact preview hosts. The CRM engineer owns pinning a preview build and its runtime to `ferlxtisjxdvkjkgkqiy` before creating synthetic records. The inherited Netlify build command packages the production configuration, and the portal script contains a production Supabase binding. This branch keeps the prior `[skip netlify]` convention while that preview binding is outstanding.

```text
$ curl -sS --max-time 15 -o /dev/null -w 'connect=%{http_connect} HTTP=%{http_code} %{url_effective}\n' "$url"
curl: (56) CONNECT tunnel failed, response 403
connect=403 HTTP=000 https://deploy-preview-177--revitalizedacademy.netlify.app/portal/
curl: (56) CONNECT tunnel failed, response 403
connect=403 HTTP=000 https://deploy-preview-87--revitalizedacademy.netlify.app/portal/
curl: (56) CONNECT tunnel failed, response 403
connect=403 HTTP=000 https://ferlxtisjxdvkjkgkqiy.supabase.co/auth/v1/health
```

The Supabase `execute_sql` connector could inspect preview catalog metadata. Its `to_regprocedure` and `information_schema.columns` checks returned `{"server_version":"17.12","attribution_installed":false,"lead_page_installed":false,"people_has_advocate_field":false}`. The `pg_views` inspection returned `private.affiliate_activity_rankings` and `private.affiliate_earnings_rankings`. The note and access catalog returned `crm_notes_table=true`, `private_office_notes_table=true`, `authenticated_private_usage=true`, `existing_staff_contact_gate=true`, and the exact private note table `private.affiliate_lead_notes`. The database changes are reviewed SQL artifacts in `supabase/preview-plans`. Database and deployment operations for this handoff were read-only.

## Per-item closure

| Justyn’s direction | Evidence and closing form |
|---|---|
| (a) Original lead attribution | **Diagnosed-and-owned.** The preview People projection omits original attribution and the reporting functions are absent. The candidate already reads the accepted touch → pinned form → first assigned conversion for tracked leads and the server-side `contacts.create` receipt for Office leads. The local synthetic People list reported `[["Unassigned","Synthetic Advocate A"],["Unassigned","Unassigned"]]` before reassignment and `[["Other Staff","Synthetic Advocate A"]]` afterward. The local database fixture preserved original attribution through reassignment and excluded the organic and wrong-touch records. CRM Engineering owns capturing the hosted before state, applying the reviewed projection to a verified isolated preview, and quoting the hosted Office, tracked, organic and reassigned cases. |
| (b) Profile order | **Diagnosed-and-owned.** The previous portal placed coaching, enrollment and payment sections before details and notes. Candidate lead and client DOM fixtures both returned `["contact-details-section","contact-notes-section"]` as the first two sections, with a location and a note rendered. The fixture checks that coaching access, enrollment, payment requests, agreements and secure files remain below those sections. CRM Engineering owns validating both signed-in hosted profiles. |
| (c) Per-advocate leads and notes | **Diagnosed-and-owned.** The existing candidate groups leads newest first and opens the same People drawer. The isolated database returned a tracked-lead row for Synthetic Advocate B and an Office-lead row for Synthetic Advocate A, and returned only the assigned Office lead to the scoped staff fixture. The advocate-only fixture returned `42501 / 42501 / 42501` for staff report, attribution and private origin helper. CRM Engineering owns a hosted run with two synthetic advocates, distinct counts, an advocate-role cross-advocate denial and the authorized profile and CRM notes. The separate private Office notes are owned by CRM Permissions, which must establish a staff access rule before any change to that boundary. |
| (d) Leaderboard | **Diagnosed-and-owned.** Current state is **partial**. Preview has legacy activity and earnings rankings, and the new lead page RPC is absent. The candidate adds original lead counts, Today, This week, This month and a custom date range, plus a session-level named competition with start, end and tracked metric. The local fixture returned `A rank 1 score 2, B rank 1 score 2, C rank 3 score 1` and the tracked-link competition returned `A rank 1 score 1`. CRM Engineering owns verifying the time windows, competition and tie in the hosted preview. |
| (e) Founder and staff wording | **Diagnosed-and-owned.** The local CSV regression is fixed and the notification-copy patch is ready for review. CRM Engineering owns hosted text and export verification. Office Notifications owns completing preview migration review and validating one synthetic notification and blocked delivery job. The Office release and Portal CRM owners hold the recovered workspace surfaces listed below. The Founder restoration owner holds the unavailable Founder assets needed for the remaining rendered inventory. |

## Terminology inventory

| Surface | Before and after evidence |
|---|---|
| People Source filter and drawer, People CSV export | PR #177 replaced “Affiliate Office” or `affiliate_office` with “Health Advocate Office.” It renders the bare legacy export source as “Health Advocate.” |
| People CSV import preview and submission | The Round 14 regression fixture reproduced `['affiliate_office', 'Health Advocate']` on #177. The revised preview shows `["Health Advocate Office","Health Advocate"]`. It sends `["affiliate_office","affiliate"]` to the existing import RPC, so reimport preserves stored source values. |
| Referrals kicker, new program dialog and profile count | PR #177 replaced “REFERRALS & AMBASSADORS” with “HEALTH ADVOCATE REFERRALS,” “Create referral / ambassador program” with “Create Health Advocate referral program” and “Active Ambassadors” with “Active referral profiles.” The last label reflects all profiles counted by that metric. |
| In-app assignment notice and email | The preview `pg_proc` inspection found four occurrences in `public.staff_assign_existing_affiliate_contact(uuid,uuid)`. Both “New affiliate lead assigned” subjects become “New Health Advocate lead assigned,” and both “Affiliate Office” body phrases become “Health Advocate Office.” The local database check inverted the three literal substitutions and matched the prior function definition, owner, ACL, definer setting and search path. The route, recipient gate and existing data contract are retained. The fixture email delivery job stayed `blocked`. |
| Recovered Office wrapper and account links | Readback of PR #175 at `180f081ccdfd77a578c6f78f8e42ff4f54a48a15` shows “Affiliate Office access is unavailable,” “Affiliate Office” in the footer and workspace landmark, “Your previous Affiliate Office has been cleared,” and “Affiliate links” for the account tab. The same candidate contains “Affiliate access ended” and “Your Affiliate Dashboard.” The Office release and Portal CRM owners own replacement strings and hosted checks against the recovered Office build, which has a separate release inventory. |

## Local checks

```text
$ NODE_PATH=/workspace/revitalizedacademy/node_modules node --test --test-name-pattern='People CSV' /workspace/work/r14g-4-baseline/tests/staff-advocate-crm.cjs
tests 1, pass 0, fail 1, skipped 0
actual: [ 'affiliate_office', 'Health Advocate' ]
expected: [ 'Health Advocate Office', 'Health Advocate' ]

$ NODE_PATH=/workspace/revitalizedacademy/node_modules node --test tests/staff-advocate-crm.cjs
People before reassignment: [["Unassigned","Synthetic Advocate A"],["Unassigned","Unassigned"]] after: [["Other Staff","Synthetic Advocate A"]]
Profile: lead Austin, TX, US Synthetic Advocate A ["contact-details-section","contact-notes-section"]
Profile: client Hamilton, ON, CA Unassigned ["contact-details-section","contact-notes-section"]
Leaderboard ranks / score / today / yesterday / period: [["Synthetic Advocate A","1","2","1","1","2"],["Synthetic Advocate B","1","2","1","0","2"],["Synthetic Advocate C","3","1","1","0","1"]]
Competition result: [["Synthetic Advocate A","1","1","1","1","1"]]
People CSV preview labels: ["Health Advocate Office","Health Advocate"] stored keys: ["affiliate_office","affiliate"]
tests 5, pass 5, fail 0, skipped 0

$ NODE_PATH=/workspace/revitalizedacademy/node_modules npm test
tests 54, pass 54, fail 0, skipped 0

$ node /workspace/work/r14g-4-local-db.cjs
Original intakes: [{"first_name":"Tracked","advocate_name":"Synthetic Advocate B","intake_type":"tracked_link"},{"first_name":"Office","advocate_name":"Synthetic Advocate A","intake_type":"office"}]
Original attribution survived reassignment; organic and wrong-touch rows absent
Scoped staff: [{"first_name":"Office","advocate_name":"Synthetic Advocate A","intake_type":"office"}]
Advocate-only report, attribution, private helper: 42501 / 42501 / 42501
Template delta reverted exactly to the prior definition; owner / ACL / definer / path matched
Template result: {"notification":"New Health Advocate lead assigned","email":"New Health Advocate lead assigned","status":"blocked"}
Changed baseline refused; applied function stayed unchanged
Database fixture groups: 7 pass / 0 fail / 0 skip
```

The database command used disposable PGlite `0.6.1` with `tests/backend/staff-advocate-crm.sql`, the two versioned preview SQL plans, the preview catalog function with a fictional destination and recipient, and synthetic database rows. No outbound delivery or live SQL changes were exercised.
