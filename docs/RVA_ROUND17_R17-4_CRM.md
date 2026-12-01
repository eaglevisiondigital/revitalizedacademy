# R17-4 Health Advocate CRM

**CARRIED.** Justyn’s November 30 CRM requests require signed-in hosted preview evidence. The preview database connector confirmed the candidate RPCs are absent and found zero rows under both synthetic fixture markers. The managed proxy rejected the portal and Auth probes. The recovered Office wrapper terminology patch has local evidence.

## Starting position and draft relationships

R17-1 mapped R15-4 to [#188](https://github.com/eaglevisiondigital/revitalizedacademy/pull/188) at `3041e9864e0c000b330168b19be45bc2a3474412` and R16-4 to [#195](https://github.com/eaglevisiondigital/revitalizedacademy/pull/195) at `29ceaa7700ca5ce2438eb4177061d6004fe1088b`. The latter’s committed report carries all five items, documents the read-only preview catalog and fixture inventory, and supplies an Office overlay. The title of the original November 29 Staff Referrals Breakdown and Leaderboard State assignment is known. Its full record remains a named gap with the original task holder. [Round 17 reconciliation branch](https://github.com/eaglevisiondigital/revitalizedacademy/tree/codex/r17g-1-reconciliation) · [R16-4 record](https://github.com/eaglevisiondigital/revitalizedacademy/blob/29ceaa7700ca5ce2438eb4177061d6004fe1088b/docs/RVA_ROUND16_R16-4_CRM.md)

| Surface | Relationship |
| --- | --- |
| People attribution and profile, Referrals breakdown and rankings, CSV, and the isolated CRM package | **STACKS-UNVERIFIED** on #195 and its ancestor #188, including the CRM implementation begun in [#177](https://github.com/eaglevisiondigital/revitalizedacademy/pull/177) and the copy work in [#182](https://github.com/eaglevisiondigital/revitalizedacademy/pull/182). The candidate has local tests and still needs an isolated hosted build and setup. |
| Office own-contact and history, plus recovered wrapper copy | **STACKS-UNVERIFIED** on the #195 Office overlay for review and **INDEPENDENT** of #188. Apply the disjoint overlays to recovery candidate [#163](https://github.com/eaglevisiondigital/revitalizedacademy/pull/163) at `d4598c5e01c2bdf9abdbc5ae9ff50830ab98e557`. The recovered wrapper copy is separate from the Office release candidate and its earlier hosted receipt. |
| Assignment notifications, private Office notes, commission configuration and other Founder assets | **INDEPENDENT** of #188 and #195 as implementation surfaces in R17-4. #182’s notification plan remains reviewed draft SQL awaiting preview acceptance. |

R15’s focused CRM and staff-session fixture run was local, `13 pass / 0 fail / 0 skip`. The wider local run was `17 pass / 1 fail / 0 skip`. Its failing assertion expected `/portal\.js\?v=193/`, while the candidate contains `portal.js?v=nda-onboarding-20261015-crm`. R16 repeated the focused run locally and extended the recovery candidate with a separate owned-contact overlay checked locally at `9 pass / 0 fail / 0 skip`. [R15-4 record](https://github.com/eaglevisiondigital/revitalizedacademy/blob/3041e9864e0c000b330168b19be45bc2a3474412/docs/RVA_ROUND15_R15-4_CRM.md) · [R16-4 record](https://github.com/eaglevisiondigital/revitalizedacademy/blob/29ceaa7700ca5ce2438eb4177061d6004fe1088b/docs/RVA_ROUND16_R16-4_CRM.md)

## Hosted preview access and fixture state

The required surface for items (a)–(e) is the signed-in portal and Office hosted preview bound to `ferlxtisjxdvkjkgkqiy`. Before local rendering work, the following unauthenticated reachability probes ran against the prior recorded portal origin, the R16 draft portal origin and the preview project’s Auth endpoint.

```text
$ curl -sS --max-time 12 -o /dev/null -w 'CONNECT=%{http_connect} HTTP=%{http_code} %{url_effective}\n' "$target"
curl: (56) CONNECT tunnel failed, response 403
CONNECT=403 HTTP=000 https://deploy-preview-188--revitalizedacademy.netlify.app/portal/
curl: (56) CONNECT tunnel failed, response 403
CONNECT=403 HTTP=000 https://deploy-preview-195--revitalizedacademy.netlify.app/portal/
curl: (56) CONNECT tunnel failed, response 403
CONNECT=403 HTTP=000 https://ferlxtisjxdvkjkgkqiy.supabase.co/auth/v1/health
```

The Supabase connector `get_project` for this project returned `NotFoundException: Project not found`. The connector’s `execute_sql` read-only calls separately returned aggregate and catalog data for the exact project. The candidate’s four-argument report signature was read from the draft SQL before looking it up on preview.

```text
to_regprocedure('public.staff_advocate_attribution(uuid[])') -> installed: false
to_regprocedure('public.staff_advocate_lead_page(date,date,timestamptz,uuid)') -> installed: false
information_schema.columns -> people_has_source: true; people_has_advocate: false
pg_views -> legacy_activity_rankings: true; legacy_earnings_rankings: true
count(*) on the Auth test-domain and referral profile synthetic-label markers
  -> example_test_auth_users: 0; synthetic_label_profiles: 0
count(*) on CRM contact, membership, assigned conversion, Office intake receipt and Office note tables
  -> reported existing rows in each category; existing records have no verified fictional provenance
pg_get_functiondef phrase counts for public.staff_assign_existing_affiliate_contact(uuid,uuid)
  -> matching_routines: 1; old_subjects: 2; old_body_phrases: 2
```

**Diagnosed-and-owned.** HTTP `000` with CONNECT `403` is the allowlist gap for this environment. Managed Environment Engineering owns checking effective egress for the correct preview origin and Auth endpoint. Once a verified isolated candidate is reachable, CRM Engineering owns capturing the before runnable state, applying the reviewed projection and notification copy plans on preview and provisioning the minimal fictional acceptance set via supported preview Auth and the normal intake paths with outbound delivery disabled. The fixture needs a staff actor, two advocates with different activity, tracked and Office intake, an organic control, a client, and a tie period. CRM Engineering owns session and fixture cleanup. The connector provided catalog and aggregate evidence. Fixture creation and signed-in rendering remain open.

## Per-item status

| Item | Closing form |
| --- | --- |
| (a) Original lead attribution | **Diagnosed-and-owned.** Hosted database evidence confirms a source projection without advocate attribution. The #177-derived code reads the accepted touch, pinned form, and original assigned conversion for tracked intake and the server-side `contacts.create` receipt for Office intake. Local fixtures preserve `Synthetic Advocate A` through reassignment and render organic `Unassigned`. CRM Engineering owns hosted People before/after for tracked and Office intake, the organic control and reassignment. |
| (b) Contact profile order | **Diagnosed-and-owned.** Local synthetic lead and client render `contact-details-section` and `contact-notes-section` first with location and notes, with client operations still below. CRM Engineering owns the lead and client captures on a signed-in hosted preview. |
| (c) Per-advocate lead views | **Diagnosed-and-owned.** The lead report is absent from the hosted catalog. The candidate uses existing staff permissions and contact scope, and opens the same People profile from the activity view. The Office overlay reads the authorized owned-contact response and paginated follow-up history. The response lacks location, staff CRM notes, billing, client-access, agreements and file fields. Justyn requested full contact and history as his input. Cross-advocate scope was not widened. CRM Engineering owns preview staff counts, profile opening, own-contact history and cross-advocate denial using fictional identities. CRM Permissions owns any decision on expanding fields or row scope, with David’s confirmation required for any widening. |
| (d) Leaderboard | **Diagnosed-and-owned.** The hosted feature remains **partial**. The legacy views exist and the candidate attribution report is missing. The draft includes Today, This week, This month and custom range, plus session-level competition name, dates and a tracked activity metric. Local scores `2, 2, 1` receive ranks `1, 1, 3`. CRM Engineering owns rerunning the time windows, ties and competition on preview. Justyn’s payout figures of 15%, 20% and 25% by client count conflict with his stated 10% sales-commission cap and remain held for his consult with David. |
| (e) Founder and staff terminology | **Diagnosed-and-owned.** The local People, Referrals and recovered wrapper evidence appears below. The catalog counts two legacy subjects and two body phrases. Office Notifications owns applying the reviewed copy-only plan to preview and checking it with synthetic delivery blocked. CRM Engineering owns signed-in wording and CSV evidence. Office Release owns verifying the wrapper overlay on preview. Founder Restoration owns the inventory of separately recovered Founder assets and their rendered surfaces. |

### Naming inventory

| Surface | Before and after evidence |
| --- | --- |
| People filter, record and CSV | R13/R14 candidate rendering displays `Health Advocate Office` for `Affiliate Office` and `affiliate_office`, and `Health Advocate` for `affiliate`. The local CSV imports preserve stored keys `affiliate_office` and `affiliate`. |
| Referrals report, program and metrics | R13 changed `REFERRALS & AMBASSADORS` to `HEALTH ADVOCATE REFERRALS`, the create control to `Create Health Advocate referral program`, and `Active Ambassadors` to `Active referral profiles`. |
| Office owned contact, dashboard and nav | R16’s overlay uses `Follow-up note`, `Follow-up history`, `Your Health Advocate Dashboard`, `Health Advocate Office`, and `Health Advocate links`. The local owned-contact fixture still renders those labels and two history pages. |
| Recovered portal footer, workspace landmark and access denial | R17’s local DOM check reads `Affiliate Office` as the old footer and landmark, and `Affiliate Office access is unavailable.` in the old denial card. The new DOM reads `Health Advocate Office`, `Health Advocate Office` and `Health Advocate Office access is unavailable.` respectively. The link continues to route through `/portal/?workspace=affiliate`. |
| Recovered account switch | R17 changes `Your previous Affiliate Office has been cleared.` to `Your previous Health Advocate Office has been cleared.` The cache key changes to `portal.js?v=account-mfa-affiliate-c404e21ae08af8a2-r17-copy` to load the copy update. The local source check isolated the one phrase substitution in `portal.js`. |
| Assignment email and in-app notice | Preview still has two `New affiliate lead assigned` subjects and two `Affiliate Office` body phrases. The reviewed R14 copy plan proposes `New Health Advocate lead assigned` and `Health Advocate Office`. |

## Local evidence

The following command ran in the #195-based CRM worktree with local dependencies. It confirms the inherited candidate and re-observes the cache assertion. Portal Runtime owns reconciling the existing cache manifest.

```text
$ node --test tests/staff-advocate-crm.cjs tests/staff-session-runtime.cjs tests/post-logout-module-guards.cjs
People before reassignment: [["Unassigned","Synthetic Advocate A"],["Unassigned","Unassigned"]] after: [["Other Staff","Synthetic Advocate A"]]
Profile: lead Austin, TX, US Synthetic Advocate A ["contact-details-section","contact-notes-section"]
Profile: client Hamilton, ON, CA Unassigned ["contact-details-section","contact-notes-section"]
Leaderboard ranks / score / today / yesterday / period: [["Synthetic Advocate A","1","2","1","1","2"],["Synthetic Advocate B","1","2","1","0","2"],["Synthetic Advocate C","3","1","1","0","1"]]
Competition result: [["Synthetic Advocate A","1","1","1","1","1"]]
People CSV preview labels: ["Health Advocate Office","Health Advocate"] stored keys: ["affiliate_office","affiliate"]
CRM preview package: {"environment":"staging","projectRef":"ferlxtisjxdvkjkgkqiy","appOrigin":"https://crm-fixture--revitalizedacademy.netlify.app"} bound auth clients: 1 invalid bindings: 0
AssertionError [ERR_ASSERTION]: The input did not match the regular expression /portal\.js\?v=193/.
tests 18 / pass 17 / fail 1 / skip 0
```

In the detached #163 checkout, `git apply --cached --check` against the clean index and `git apply --reverse --check` against the working tree each succeeded for the [R16 CRM overlay](../release-overlays/round16-health-advocate-crm.patch) and the [R17 wrapper copy supplement](../release-overlays/round17-health-advocate-wrapper-copy.patch). `node --check portal/portal.js` returned exit 0. With both overlays applied, the local client, readout and staff-session command returned the following result.

```text
$ node --test tests/advocate-own-contact-readout.cjs tests/affiliate-office-client.test.mjs tests/staff-session-runtime.cjs
Own-contact sections ["Synthetic Lead","Follow-up history","Edit contact"] source Health Advocate Office notes ["Latest follow-up","Earlier follow-up"]
tests 16 / pass 16 / fail 0 / skip 0
```

The local wrapper-specific DOM check compared the three named elements in `git show HEAD:portal/index.html` and the patched file using `JSDOM` with scripts disabled. It also compared the footer target and core script cache key, and checked that the sole JavaScript change was the account-transition wording. The observed output was:

```text
Before {"denial":"Affiliate Office access is unavailable.","footer":"Affiliate Office","landmark":"Affiliate Office","route":"/portal/?workspace=affiliate","cacheKey":"portal.js?v=account-mfa-affiliate-c404e21ae08af8a2"}
After {"denial":"Health Advocate Office access is unavailable.","footer":"Health Advocate Office","landmark":"Health Advocate Office","route":"/portal/?workspace=affiliate","cacheKey":"portal.js?v=account-mfa-affiliate-c404e21ae08af8a2-r17-copy"}
Account-switch source has exactly one wording substitution.
```
