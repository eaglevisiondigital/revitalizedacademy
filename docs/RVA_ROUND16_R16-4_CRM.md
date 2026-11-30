# R16-4 Health Advocate CRM

**CARRIED.** All five items from Justyn’s November 30 CRM direction require signed-in hosted preview evidence. R16 checked the preview database catalog and fixture inventory and exercised the own-contact presentation overlay locally. The preview portal and Auth endpoints remain blocked by the managed proxy. [R16-1 evidence](https://github.com/eaglevisiondigital/revitalizedacademy/pull/193)

The People, Referrals, leaderboard, CSV and preview package are **STACKS-UNVERIFIED** on R15-4 draft [#188](https://github.com/eaglevisiondigital/revitalizedacademy/pull/188) at `3041e9864e0c000b330168b19be45bc2a3474412`. That candidate includes reviewed work from drafts [#177](https://github.com/eaglevisiondigital/revitalizedacademy/pull/177) and [#182](https://github.com/eaglevisiondigital/revitalizedacademy/pull/182). Its hosted application and SQL acceptance remain open. The Office presentation overlay is **INDEPENDENT** of R15. It applies to the separate recovery candidate [#163](https://github.com/eaglevisiondigital/revitalizedacademy/pull/163) at `d4598c5`. Both candidates remain in draft review.

R15-4’s focused command, `node --test tests/staff-advocate-crm.cjs tests/staff-session-runtime.cjs`, reported **local** Node and DOM fixtures with `13 pass / 0 fail / 0 skip`. Its wider run added `tests/post-logout-module-guards.cjs` and reported `17 pass / 1 fail / 0 skip`. The failing cache assertion expected `/portal\.js\?v=193/` while inherited HTML referenced `portal.js?v=nda-onboarding-20261015-crm`. Portal Runtime owns reconciling the cache manifest. The November 29 Staff Referrals Breakdown and Leaderboard State assignment remains a named record gap with the original task holder. [R15-4 report](https://github.com/eaglevisiondigital/revitalizedacademy/blob/3041e98/docs/RVA_ROUND15_R15-4_CRM.md)

## Preview access and records

Required surface for all five items is the hosted preview bound to Supabase `ferlxtisjxdvkjkgkqiy`. The read-only database connector reached that exact project. It reported `has_memberships=true`, `has_contacts=true`, `has_attribution=false` and `has_activity=false`. Aggregate counts confirmed existing advocates, CRM contacts, assigned conversions, Office intake receipts and Office notes. The fixture-marker checks returned `example_test_auth_users=0` and `synthetic_label_profiles=0`. Existing rows are unsuitable as a known fictional acceptance set. The project metadata endpoint separately returned `Project not found`.

```text
$ curl -sS --max-time 15 -o /dev/null -w 'CONNECT=%{http_connect} HTTP=%{http_code} %{url_effective}\n' "$target"
curl: (56) CONNECT tunnel failed, response 403
CONNECT=403 HTTP=000 https://deploy-preview-188--revitalizedacademy.netlify.app/portal/
curl: (56) CONNECT tunnel failed, response 403
CONNECT=403 HTTP=000 https://ferlxtisjxdvkjkgkqiy.supabase.co/auth/v1/health
```

**Diagnosed-and-owned.** The allowlist gap blocks the portal and supported Auth provisioning before reaching either service. Managed Environment Engineering owns confirming effective egress. CRM Engineering owns binding the draft package to a verified isolated host, provisioning two fictional advocate actors with different lead counts and the synthetic staff actor through preview Auth with delivery disabled, then creating the tracked, Office, organic and client fixture records through their corresponding preview paths. CRM Engineering also owns the before snapshot and cleanup of the synthetic records and sessions. R16 performed catalog and aggregate reads only.

## Justyn’s five CRM items

| Item | Closing form and evidence |
|---|---|
| (a) Original attribution | **Diagnosed-and-owned.** Hosted database catalog reported `people_has_source=true` and `people_has_advocate=false`. Original attribution in the draft reads the recorded touch, pinned form and first assigned conversion, or the server-side Office `contacts.create` receipt. The disposable database fixture kept each source through staff reassignment and excluded organic and mismatched intakes. CRM Engineering owns the signed-in hosted before/after for both intake paths, the organic control and reassignment. |
| (b) Profile ordering | **Diagnosed-and-owned.** The inherited local lead and client snapshots place `contact-details-section` and `contact-notes-section` first, with coaching access, enrollment, payment, agreements and secure files below. CRM Engineering owns the signed-in hosted lead and client renders with their details, location and notes. |
| (c) Per-advocate and own-lead views | **Diagnosed-and-owned.** The new Office overlay displays the owned lead’s existing contact response and paginated history above the edit controls. The source supplies name, email, phone, lead stage, follow-up stage and next time, source, and created/updated times. Location, staff CRM notes and client access, billing, agreement and file data are absent from that response. The overlay leaves the endpoint, role and row scope intact. The founder/staff report remains scoped by its existing contact gate. CRM Engineering owns signed-in preview counts for two synthetic advocates, same-profile rendering, own-lead history and the cross-advocate denial. Any further field expansion requires a visibility decision and preview evidence. Justyn’s input requests full records and history. David’s confirmation of any expanded access remains open. |
| (d) Leaderboard | **Diagnosed-and-owned.** Hosted state is **partial**. Preview catalog reports both legacy ranking views and `has_activity=false` for the new original-attribution report. The stacked candidate has Today, This week, This month and a custom range, plus session-level competition settings for name, start, end and tracked metric. Its local tie rows scored `2, 2, 1` at ranks `1, 1, 3`. CRM Engineering owns the hosted tie and competition run. The existing commission configuration is present and outside this change. Justyn’s conflicting payout directions are held for his consult with David. |
| (e) Terminology | **Diagnosed-and-owned.** The People and Referrals candidate has the R13/R14 wording changes recorded below. The Office overlay adds source, follow-up, dashboard, navigation and account wording. Preview database inspection reported four remaining legacy phrases in the assignment notification routine. Office Notifications owns the reviewed copy-only preview patch and a delivery-blocked synthetic notification. CRM Engineering owns rendered and CSV evidence. Founder Restoration and Office Release own the remaining unrecovered or separately deployed surfaces. |

### Wording inventory

| Surface | Before and after |
|---|---|
| People filters, drawer, CSV import and export | `Affiliate Office` and `affiliate_office` display as `Health Advocate Office`. `affiliate` displays as `Health Advocate`. The inherited CSV fixture preserves the stored source keys. |
| Referrals headings, program creation, count | `REFERRALS & AMBASSADORS` became `HEALTH ADVOCATE REFERRALS`. The create dialog uses `Create Health Advocate referral program` and counts `Active referral profiles`. |
| Office contact, dashboard, shell, navigation and account | The overlay presents `Follow-up note`, `Follow-up history`, `Your Health Advocate Dashboard`, `Health Advocate Office`, `Health Advocate links` and `Health Advocate` for the role. It maps the legacy source value to `Health Advocate Office`. |
| Assignment email and in-app notification | Preview still has two `New affiliate lead assigned` subjects and two `Affiliate Office` body phrases. The reviewed R14 copy plan changes these to `New Health Advocate lead assigned` and `Health Advocate Office`. The plan remains pending on hosted preview. |
| Recovered wrapper and Founder assets | Office Release and Portal CRM own the footer, workspace landmark and old access/reset wording outside the overlay files. Founder Restoration owns recovering the remaining Founder assets for a rendered inventory. |

## Local evidence

With dependencies installed, run the command below in the CRM draft checkout. It repeats the inherited source checks for the carried candidate. The release gate remains open.

```text
$ node --test tests/staff-advocate-crm.cjs tests/staff-session-runtime.cjs
tests 13 / pass 13 / fail 0 / skip 0
```

The disposable PGlite fixture loaded `tests/backend/staff-advocate-crm.sql` and `supabase/preview-plans/r13g-4-advocate-lead-report.sql`. Querying `public.staff_advocate_lead_page('2026-11-30','2026-11-30')` returned the `Tracked` intake for Synthetic Advocate B and `Office` intake for Synthetic Advocate A in that order. The synthetic tracked intake at `2026-12-01 01:00+00` counted for November 30 Central time. December 1 returned `[]`. The same November 30 results survived changing the assigned staff member. The scoped staff fixture received `Office` only. The advocate-only staff report and attribution calls returned `42501 / 42501`. This is local storage and role fixture evidence.

Apply the [Office review overlay](../release-overlays/round16-health-advocate-crm.patch) to a disposable checkout of #163 at `d4598c5`, using `git apply --check` first. Run these local tests in that checkout. The mocked adapter exercises the existing contact response and the second notes page. It never connects to either hosted environment.

```text
$ node --test tests/advocate-own-contact-readout.cjs tests/affiliate-office-client.test.mjs
Own-contact sections ["Synthetic Lead","Follow-up history","Edit contact"] source Health Advocate Office notes ["Latest follow-up","Earlier follow-up"]
tests 9 / pass 9 / fail 0 / skip 0
```

The recovered Office preview receipt established NDA eligibility and rendering. This CRM acceptance requires its own hosted record and visibility checks. [R16-1 evidence](https://github.com/eaglevisiondigital/revitalizedacademy/pull/193)
