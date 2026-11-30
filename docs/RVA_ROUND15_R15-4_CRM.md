# R15-4 Health Advocate CRM

**CARRIED.** All five items from Justyn’s November 30 call require signed-in hosted evidence. R15-1 established that Round 14 carried items (a)–(e) on local DOM and disposable database evidence. GitHub returned draft PR #182 at `f7a5b6f502052ad6e7b033bb579af7dbb6066598` and its parent PR #177 at `80f38cbd8e99314fd7938255025132f38de122df`. This branch adds an isolated build path to that candidate. The original November 29 Staff Referrals Breakdown and Leaderboard State assignment remains a record gap owned by its task holder. [R15-1 reconciliation](https://github.com/eaglevisiondigital/revitalizedacademy/blob/codex/r15g-1-reconciliation/docs/RVA_ROUND15_R15-1_RECONCILIATION.md) · [Round 14 consolidation](https://github.com/eaglevisiondigital/revitalizedacademy/blob/ac85f05/docs/RVA_ROUND14_R14-6_CONSOLIDATION.md) · [PR #182](https://github.com/eaglevisiondigital/revitalizedacademy/pull/182) · [PR #177](https://github.com/eaglevisiondigital/revitalizedacademy/pull/177)

## Hosted access and package

```text
$ curl -sS -o /dev/null --max-time 15 -w 'CONNECT=%{http_connect} HTTP=%{http_code} %{url_effective}\n' "$target"
curl: (56) CONNECT tunnel failed, response 403
CONNECT=403 HTTP=000 https://deploy-preview-182--revitalizedacademy.netlify.app/portal/
curl: (56) CONNECT tunnel failed, response 403
CONNECT=403 HTTP=000 https://ferlxtisjxdvkjkgkqiy.supabase.co/auth/v1/health
```

**Diagnosed-and-owned.** The proxy denies both CONNECT requests before an application response. Managed Environment Engineering owns verifying the enforced allowlist for the exact preview origin and preview database host. CRM Engineering owns binding the candidate to a verified isolated static deployment, capturing the before state, reviewing and applying the two preview-only SQL plans, and completing signed-in acceptance with synthetic preview identities and outbound delivery disabled.

The separate Supabase management connector could read catalog metadata from preview project `ferlxtisjxdvkjkgkqiy`. Its `to_regprocedure`, `information_schema.columns`, `pg_views`, and `pg_proc` probes returned the following values.

```text
server_version=17.12
attribution_installed=false
lead_page_installed=false
people_has_advocate_field=false
people_has_source=1
contact_gate=true
private_office_notes=true
legacy_rankings={affiliate_activity_rankings,affiliate_earnings_rankings}
notification_rpc=true
legacy_notification_rpcs=1
staff_assign_existing_affiliate_contact legacy_phrases=4
```

**Diagnosed-and-fixed locally.** The inherited build selected the production project and the portal initialized a hard-coded production client. `scripts/build-crm-preview.cjs` now packages the candidate portal for one configured RVA preview origin. The marked portal requires the resolved staging configuration for `ferlxtisjxdvkjkgkqiy` and creates no client if that binding is missing or the origin differs. The package limits browser connections to that project, disables the reset action, and omits the recovery page. The package fixture verified one preview client for a valid origin and zero clients for absent or mismatched binding. The command takes an unused output directory and the approved preview origin. Supply the project's publishable key in `RVA_CRM_PREVIEW_PUBLISHABLE_KEY` and run `node scripts/build-crm-preview.cjs "$output" "$origin"`. This round built a local fixture with a synthetic key. Hosted packaging, deployment, schema and data writes have yet to run.

## Justyn’s CRM requests

| Item | Closing form |
| --- | --- |
| (a) Original lead attribution | **Diagnosed-and-owned.** The preview catalog has a source column and omits the original advocate projection. PR #177 reads the accepted touch, pinned form and first assigned conversion for tracked leads, or the server-side `contacts.create` receipt for Office leads. Earlier disposable database proof preserved attribution on reassignment and excluded organic and wrong-touch records. The current local DOM again returned `[["Unassigned","Synthetic Advocate A"],["Unassigned","Unassigned"]]` before reassignment and `[["Other Staff","Synthetic Advocate A"]]` afterward. CRM Engineering owns hosted before/after rows for a tracked lead, an Office lead, an organic lead and reassignment. |
| (b) Contact profile ordering | **Diagnosed-and-owned.** Previous markup put client operations above details and notes. The PR #177 candidate rendered both synthetic lead and client with `["contact-details-section","contact-notes-section"]` first and retained coaching access, enrollment, payment requests, agreements and secure files lower in the drawer. CRM Engineering owns signed-in hosted evidence for the lead and client profiles. |
| (c) Advocate lead views | **Diagnosed-and-owned.** The preview report RPC is absent. The candidate uses the existing staff session, CRM and Referrals permissions and per-contact scope to open the same People profile and CRM notes. The existing fixture evidence reports advocate-only staff report, attribution and origin-helper denials `42501 / 42501 / 42501`. The local list rendered `Office Lead` before `Previous Lead`. CRM Engineering owns the hosted two-advocate counts, profile and notes, and advocate-role cross-advocate denial. CRM Permissions owns the existing separate boundary for private Office notes and any decision about additional staff access. |
| (d) Leaderboard | **Diagnosed-and-owned.** Hosted state remains **partial**. The preview catalog has legacy rankings but lacks the candidate lead report. PR #177 adds Today, This week, This month and custom dates, plus a session-level competition configured with name, dates and metric. The local evidence returned `A rank 1 score 2, B rank 1 score 2, C rank 3 score 1` and `A rank 1 score 1` for the tracked-link competition. CRM Engineering owns hosted range, tie and competition checks using attributed synthetic leads. |
| (e) Founder and staff terminology | **Diagnosed-and-owned.** The candidate People filter, drawer and CSV use the updated labels shown below. The preview notification routine still contains four legacy phrases, so Office Notifications owns completing the reviewed copy plan and verifying a synthetic job with delivery blocked. CRM Engineering owns the signed-in wording and export sweep. Office Release and Portal CRM own the recovered Office wrapper and account surfaces. The Founder restoration owner holds the unavailable Founder assets required for the rest of the rendered inventory. |

### Terminology inventory

| Surface | Before and after evidence |
| --- | --- |
| People source filter, record and CSV export | PR #177 mapped `Affiliate Office` and `affiliate_office` to `Health Advocate Office`, and `affiliate` to `Health Advocate`. The current local candidate still rendered both labels. |
| People CSV import preview | PR #182 repaired the prior raw `affiliate_office` preview. Current local output is `["Health Advocate Office","Health Advocate"]` with original stored keys `["affiliate_office","affiliate"]`. |
| Referrals heading, create program and profile count | PR #177 changed `REFERRALS & AMBASSADORS` to `HEALTH ADVOCATE REFERRALS`, `Create referral / ambassador program` to `Create Health Advocate referral program`, and `Active Ambassadors` to `Active referral profiles`. |
| Assignment notification and email | The live preview catalog shows the four legacy phrases remain. PR #182's reviewed SQL changes the two `New affiliate lead assigned` subjects to `New Health Advocate lead assigned` and both `Affiliate Office` body phrases to `Health Advocate Office`. Round 14's disposable job returned `status=blocked`. |
| Recovered Office wrapper and account | Round 14 identified `Affiliate Office access is unavailable`, `Your previous Affiliate Office has been cleared`, `Affiliate links`, `Affiliate access ended`, `Your Affiliate Dashboard` and the `Affiliate Office` footer and workspace landmark. The recovered build is a separate release inventory held by Office Release and Portal CRM. |

## Local verification

```text
$ NODE_PATH=/workspace/revitalizedacademy/node_modules node --test tests/staff-advocate-crm.cjs tests/staff-session-runtime.cjs
People before reassignment: [["Unassigned","Synthetic Advocate A"],["Unassigned","Unassigned"]] after: [["Other Staff","Synthetic Advocate A"]]
Profile: lead Austin, TX, US Synthetic Advocate A ["contact-details-section","contact-notes-section"]
Profile: client Hamilton, ON, CA Unassigned ["contact-details-section","contact-notes-section"]
Leaderboard ranks / score / today / yesterday / period: [["Synthetic Advocate A","1","2","1","1","2"],["Synthetic Advocate B","1","2","1","0","2"],["Synthetic Advocate C","3","1","1","0","1"]]
Competition result: [["Synthetic Advocate A","1","1","1","1","1"]]
People CSV preview labels: ["Health Advocate Office","Health Advocate"] stored keys: ["affiliate_office","affiliate"]
CRM preview package: {"environment":"staging","projectRef":"ferlxtisjxdvkjkgkqiy","appOrigin":"https://crm-fixture--revitalizedacademy.netlify.app"} bound auth clients: 1 invalid bindings: 0
tests 13 / pass 13 / fail 0 / skip 0
```

**Diagnosed-and-owned.** Including `tests/post-logout-module-guards.cjs` yielded `tests 18 / pass 17 / fail 1 / skip 0`. The failed cache-version assertion expects `portal.js?v=193`. The inherited #182 HTML has `portal.js?v=nda-onboarding-20261015-crm`. Portal Runtime owns reconciling the unrelated cache manifest across the existing branches. The four runtime behavior checks passed.
