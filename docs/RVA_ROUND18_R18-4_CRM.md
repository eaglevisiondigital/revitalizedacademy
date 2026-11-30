# R18-4 Health Advocate CRM

**CARRIED.** The hosted preview catalog was readable through the Supabase connector. The portal and Auth endpoints returned CONNECT 403. Items (a) through (e) remain open for signed-in hosted proof. The inherited cache assertion is fixed and verified locally.

## Starting state and draft relationships

Justyn supplied the CRM direction in his November 30 call and the full-contact and follow-up-history input in Basecamp. R18-1 mapped #188 to R15-4, #195 to R16-4 and #199 to R17-4. R17-4 reports "zero rows under both synthetic fixture markers" and "the managed proxy rejected the portal and Auth probes." Its five items were diagnosed-and-owned. The November 29 Staff Referrals Breakdown and Leaderboard State assignment remains a named record gap. Its full record belongs in the originating task and is held by that task's owner. [R18-1 establishment](https://github.com/eaglevisiondigital/revitalizedacademy/blob/codex/r18g-1-reconciliation/docs/operations/r18g-1-reconciliation-20261130.md) · [R17-4 report](https://github.com/eaglevisiondigital/revitalizedacademy/blob/0c40ebe38ef00da4346a11c462a6d12a362e034b/docs/RVA_ROUND17_R17-4_CRM.md)

| Surface | Relationship and risk |
| --- | --- |
| People source and attribution, contact profile, Referrals, leaderboard, CSV, preview bundle and cache check | **STACKS-UNVERIFIED** on R17-4 [#199](https://github.com/eaglevisiondigital/revitalizedacademy/pull/199) at `0c40ebe38ef00da4346a11c462a6d12a362e034b`, R16-4 [#195](https://github.com/eaglevisiondigital/revitalizedacademy/pull/195) at `29ceaa7700ca5ce2438eb4177061d6004fe1088b` and R15-4 [#188](https://github.com/eaglevisiondigital/revitalizedacademy/pull/188) at `3041e9864e0c000b330168b19be45bc2a3474412`. That ancestry carries the CRM implementation from [#177](https://github.com/eaglevisiondigital/revitalizedacademy/pull/177) and the terminology work from [#182](https://github.com/eaglevisiondigital/revitalizedacademy/pull/182). Runtime behavior on hosted preview remains open. R18 corrects the cache assertion in the test. |
| Office owned-contact, history and wrapper | **STACKS-UNVERIFIED** on the R16 #195 and R17 #199 review overlays for recovery candidate [#163](https://github.com/eaglevisiondigital/revitalizedacademy/pull/163) at `d4598c5e01c2bdf9abdbc5ae9ff50830ab98e557`. **INDEPENDENT** of the R15 #188 runtime package for these overlays. Signed-in CRM acceptance for the separate Office surface remains open. |
| Notification copy, private Office notes, payout configuration and Founder assets | **INDEPENDENT** of #188, #195 and #199 for changes in this handoff. The #182 notification copy plan is an inherited preview review artifact. Its hosted application and delivery-blocked check remain open. |

The R15 focused local command `node --test tests/staff-advocate-crm.cjs tests/staff-session-runtime.cjs` recorded `13 pass / 0 fail / 0 skip`. With `tests/post-logout-module-guards.cjs` added, the R15 local run recorded `17 pass / 1 fail / 0 skip`. R17 quotes the same failure and records `16 pass / 0 fail / 0 skip` for local tests on the recovered Office candidate with its two overlays. The R17 hosted evidence was restricted to catalog and aggregates. [R15-4 report](https://github.com/eaglevisiondigital/revitalizedacademy/blob/3041e9864e0c000b330168b19be45bc2a3474412/docs/RVA_ROUND15_R15-4_CRM.md) · [R17-4 report](https://github.com/eaglevisiondigital/revitalizedacademy/blob/0c40ebe38ef00da4346a11c462a6d12a362e034b/docs/RVA_ROUND17_R17-4_CRM.md)

## Hosted preview entry and records

The required surface for (a) and (b) is the signed-in People portal. Item (c) requires signed-in staff Referrals and the Advocate Office with separate fictional identities. Item (d) requires the signed-in Referrals leaderboard and item (e) requires rendered portal wording, exports and a delivery-blocked notification. Each requires hosted preview project `ferlxtisjxdvkjkgkqiy`.

```text
$ curl -sS --connect-timeout 8 --max-time 12 -o /dev/null -w 'CONNECT=%{http_connect} HTTP=%{http_code} %{url_effective}\n' "$target"
curl: (56) CONNECT tunnel failed, response 403
CONNECT=403 HTTP=000 https://deploy-preview-188--revitalizedacademy.netlify.app/portal/
curl: (56) CONNECT tunnel failed, response 403
CONNECT=403 HTTP=000 https://deploy-preview-195--revitalizedacademy.netlify.app/portal/
curl: (56) CONNECT tunnel failed, response 403
CONNECT=403 HTTP=000 https://deploy-preview-199--revitalizedacademy.netlify.app/portal/
curl: (56) CONNECT tunnel failed, response 403
CONNECT=403 HTTP=000 https://ferlxtisjxdvkjkgkqiy.supabase.co/auth/v1/health

$ curl -sS --connect-timeout 8 --max-time 12 -o /dev/null -w 'http=%{http_code} connect=%{http_connect}\n' https://ferlxtisjxdvkjkgkqiy.supabase.co/rest/v1/
curl: (56) CONNECT tunnel failed, response 403
http=000 connect=403
```

The following calls were read-only on the exact preview project via `supabase.execute_sql`. The connector returned catalog and aggregate counts without exposing record contents.

```sql
select to_regprocedure('public.staff_advocate_attribution(uuid[])') is not null as attribution_installed,
       to_regprocedure('public.staff_advocate_lead_page(date,date,timestamptz,uuid)') is not null as lead_report_installed,
       (select count(*) from information_schema.columns where table_schema='public'
        and table_name='admin_contact_overview' and column_name in ('source','first_source')) as people_source_columns,
       (select count(*) from pg_views where schemaname='public'
        and viewname in ('affiliate_activity_rankings','affiliate_earnings_rankings')) as legacy_ranking_views,
       (select count(*) from auth.users where email ilike '%@example.test') as example_test_auth_users,
       (select count(*) from public.referral_profiles where display_name ilike 'Synthetic%') as synthetic_label_profiles;
```

```text
attribution_installed=false lead_report_installed=false people_source_columns=1
legacy_ranking_views=0 example_test_auth_users=0 synthetic_label_profiles=0
```

The first ranking-view count filters to the public schema. The second query resolves both legacy views in the private schema.

```sql
select array(select format('%I.%I', schemaname, viewname) from pg_views
             where viewname in ('affiliate_activity_rankings','affiliate_earnings_rankings') order by 1) as legacy_ranking_views,
       array(select column_name::text from information_schema.columns where table_schema='public'
             and table_name='admin_contact_overview' and (column_name in ('source','first_source')
             or column_name ~ '(advocate|affiliate|brought)') order by 1) as people_attribution_columns,
       (select count(*) from private.affiliate_memberships) as advocate_memberships_total,
       (select count(*) from public.contacts where record_kind='crm') as crm_contacts_total,
       (select count(*) from private.affiliate_conversions where state='assigned') as assigned_conversions_total,
       (select count(*) from private.affiliate_request_receipts where action='contacts.create') as office_intake_receipts_total,
       (select count(*) from private.affiliate_lead_notes) as office_notes_total,
       (select count(*) from private.affiliate_touches) as recorded_touch_rows;
```

```text
legacy_ranking_views=["private.affiliate_activity_rankings","private.affiliate_earnings_rankings"]
people_attribution_columns=["first_source"]
advocate_memberships_total=9 crm_contacts_total=16 assigned_conversions_total=2
office_intake_receipts_total=1 office_notes_total=2 recorded_touch_rows=6
```

```sql
select table_name,
       array_agg(column_name order by ordinal_position) filter (
         where column_name in ('source','first_source','last_source','assigned_to','assigned_name')
            or column_name ~ '(advocate|affiliate|brought)'
       ) as source_assignment_attribution_columns
from information_schema.columns
where table_schema='public' and table_name in ('admin_people_directory','admin_contact_overview')
group by table_name order by table_name;
```

```text
admin_contact_overview {assigned_to,first_source,last_source}
admin_people_directory {assigned_to,assigned_name,first_source,last_source}
```

**Diagnosed-and-owned.** The allowlist gap precedes an app response and blocks supported Auth and intake for the fictional set. Managed Environment Engineering owns effective egress verification for the selected preview hosts. CRM Engineering owns the verified isolated package, the staff actor, two fictional advocates with distinct counts, tracked and Office intakes, organic control, client, tie period, and cleanup. The existing records have no verified fictional provenance. No fixture, schema, role, notification or production writes ran.

## CRM closing states

| Item | Closing form |
| --- | --- |
| **(a) Original attribution** | **Diagnosed-and-owned.** The hosted catalog shows the actual People directory exposes assignment and source but lacks the advocate projection. The existing #177-based draft reads the accepted touch, pinned form and original assigned conversion for a tracked lead, or the server-side `contacts.create` receipt for Office intake. The local fixture quotes separate staff assignment and original advocate, including reassignment and an organic control. CRM Engineering owns the signed-in hosted reproduction under People’s Source filter **before** applying the reviewed projection, then the list and record comparisons across tracked, Office, organic and reassigned leads. |
| **(b) Contact profile** | **Diagnosed-and-owned.** The local lead and client fixture shows details and notes first, including their areas. It verifies that coaching access, enrollment, payment requests, coaching agreements and secure files are lower in the same drawer. CRM Engineering owns hosted lead and client render captures. |
| **(c) Per-advocate lead views and history** | **Diagnosed-and-owned.** The hosted catalog shows the report RPC absent. Locally the candidate groups attributed contacts most recent first and opens the same People drawer under the existing staff permissions and scope. The R17 Office overlay readout includes the owned lead's existing contact response and paginated follow-up history. Location, staff CRM notes, billing, client access, agreements and files are absent from that authorized response. No R18 field grants or cross-advocate row expansion were introduced. CRM Engineering owns hosted counts for separate advocates, same-profile and notes evidence, the authorized own-contact history render, and denial across advocate scopes. CRM Permissions owns mapping any additional fields Justyn's full-record input would require to a reviewed visibility decision before implementation. |
| **(d) Leaderboard** | **Diagnosed-and-owned.** Hosted state is **partial**. The connector confirms both legacy rankings views and the absence of the candidate lead report. The draft uses original intake attribution and configures Today, This week, This month and custom range, and a named session-level competition with start, end and tracked metric. The local fixture outputs scores `2, 2, 1` at ranks `1, 1, 3`. CRM Engineering owns hosted time-window, tied-rank and competition checks. Justyn’s 15% / 20% / 25% client-count tiers conflict with his 10% sales-commission cap. Payout terms sit with Justyn’s consult with David. Rate changes were outside this handoff. |
| **(e) Founder and staff wording** | **Diagnosed-and-owned.** The inheritance and remaining surfaces appear below. The hosted catalog confirms four old notification phrases. Office Notifications owns the reviewed copy plan and a delivery-blocked acceptance check. CRM Engineering owns rendered People, Referrals and CSV evidence. Office Release owns the recovered wrapper and Founder Restoration owns the inventory of the remaining Founder assets. |

## Naming inventory

| Surface | Before and after |
| --- | --- |
| People Source filter, drawer, CSV import and export | #177 and #182 present `Affiliate Office` / `affiliate_office` as `Health Advocate Office` and `affiliate` as `Health Advocate`. Local CSV preserves the internal keys. |
| Referrals report headings, program dialog and profile count | #177 changes `REFERRALS & AMBASSADORS` to `HEALTH ADVOCATE REFERRALS`, the program action to `Create Health Advocate referral program` and `Active Ambassadors` to `Active referral profiles`. |
| Recovered Office dashboard, links and contact history | #195’s review overlay uses `Your Health Advocate Dashboard`, `Health Advocate links`, `Follow-up note` and `Follow-up history`. |
| Recovered footer, landmark, denial and account-switch copy | #199’s review overlay changes `Affiliate Office`, `Affiliate Office access is unavailable.` and `Your previous Affiliate Office has been cleared.` to the corresponding `Health Advocate Office` text. R17 reports that the internal footer route remains `/portal/?workspace=affiliate`. |
| Assignment in-app notice and email | The catalog returned `matches=1 old_subjects=2 old_body_phrases=2`. The reviewed #182 plan replaces `New affiliate lead assigned` with `New Health Advocate lead assigned` and `Affiliate Office` with `Health Advocate Office`. Hosted acceptance remains open with Office Notifications. |
| Remaining Founder surfaces | Founder Restoration owns supplying the recovered assets and the rendered text and export sweep. |

The preview notification read was `supabase.execute_sql` with this query.

```sql
select count(*) as matches,
       coalesce(sum((length(def) - length(replace(def,'New affiliate lead assigned','')))
         / length('New affiliate lead assigned')),0) as old_subjects,
       coalesce(sum((length(def) - length(replace(def,'Affiliate Office','')))
         / length('Affiliate Office')),0) as old_body_phrases
from (
  select pg_get_functiondef(oid) as def from pg_proc
  where oid=to_regprocedure('public.staff_assign_existing_affiliate_contact(uuid,uuid)')
) routine;
```

## Local checks

**Diagnosed-and-fixed locally.** Commit `83ad058` originally pinned the core and onboarding scripts to `193` and `145`. Main commit `79debed` moved them to `nda-onboarding-20261015` and `146`, and CRM draft commit `80f38cb` moved the core to `nda-onboarding-20261015-crm`. The test still asserted the first two values. This handoff advances those two test expectations to the candidate's actual versioned script URLs. The application scripts keep their draft versions.

```text
$ NODE_PATH=/workspace/revitalizedacademy/node_modules node --test tests/post-logout-module-guards.cjs
AssertionError [ERR_ASSERTION]: The input did not match the regular expression /portal\.js\?v=193/.
tests 5 / pass 4 / fail 1 / skip 0

$ git diff -- tests/post-logout-module-guards.cjs
-    /portal\.js\?v=193/,
+    /portal\.js\?v=nda-onboarding-20261015-crm"/,
-    /portal-staff-onboarding\.js\?v=145/
+    /portal-staff-onboarding\.js\?v=146"/

$ NODE_PATH=/workspace/revitalizedacademy/node_modules node --test tests/staff-advocate-crm.cjs tests/staff-session-runtime.cjs tests/post-logout-module-guards.cjs
✔ cache versions publish the guarded core and all five repaired modules
People before reassignment: [["Unassigned","Synthetic Advocate A"],["Unassigned","Unassigned"]] after: [["Other Staff","Synthetic Advocate A"]]
Profile: lead Austin, TX, US Synthetic Advocate A ["contact-details-section","contact-notes-section"]
Profile: client Hamilton, ON, CA Unassigned ["contact-details-section","contact-notes-section"]
Leaderboard ranks / score / today / yesterday / period: [["Synthetic Advocate A","1","2","1","1","2"],["Synthetic Advocate B","1","2","1","0","2"],["Synthetic Advocate C","3","1","1","0","1"]]
Competition result: [["Synthetic Advocate A","1","1","1","1","1"]]
People CSV preview labels: ["Health Advocate Office","Health Advocate"] stored keys: ["affiliate_office","affiliate"]
CRM preview package: {"environment":"staging","projectRef":"ferlxtisjxdvkjkgkqiy","appOrigin":"https://crm-fixture--revitalizedacademy.netlify.app"} bound auth clients: 1 invalid bindings: 0
tests 18 / pass 18 / fail 0 / skip 0
```

A local static asset check also read the generated preview shell and resolved its embedded resource paths.

```sh
preview_out=$(mktemp -u /workspace/work/r18g-4-preview.XXXXXX)
RVA_CRM_PREVIEW_PUBLISHABLE_KEY=sb_publishable_fixture node scripts/build-crm-preview.cjs "$preview_out" https://crm-fixture--revitalizedacademy.netlify.app
NODE_PATH=/workspace/revitalizedacademy/node_modules node - "$preview_out" <<'NODE'
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const root = process.argv[2];
const origin = 'https://crm-fixture--revitalizedacademy.netlify.app';
const html = fs.readFileSync(path.join(root, 'portal/index.html'), 'utf8');
const dom = new JSDOM(html, { url: origin + '/portal/' });
const refs = [...dom.window.document.querySelectorAll('script[src],link[rel="stylesheet"],img[src],link[rel="icon"]')];
const missing = refs.map(node => new URL(node.getAttribute('src') || node.getAttribute('href'), origin + '/portal/'))
  .filter(url => url.origin === origin && !fs.existsSync(path.join(root, url.pathname)))
  .map(url => url.pathname);
console.log(JSON.stringify({ references: refs.length, missing }));
NODE
```

```text
{"environment":"staging","projectRef":"ferlxtisjxdvkjkgkqiy","appOrigin":"https://crm-fixture--revitalizedacademy.netlify.app"}
{"references":87,"missing":[]}
```
