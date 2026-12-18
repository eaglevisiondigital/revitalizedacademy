# Staff portal workspace controls · December 18, 2026

[Open the read-only preview](https://deploy-preview-398--revitalizedacademy.netlify.app/portal/?shell-preview=1#dashboard) · [Draft PR #398](https://github.com/eaglevisiondigital/revitalizedacademy/pull/398)

The header is now the only workspace switcher on the Operations Dashboard. The three duplicate links and their container are gone. The sidebar, background, header dropdown and access checks are unchanged.

## Switcher proof before removal

Chrome opened each header menu on the hosted preview at 1440 and 390 pixels, verified its current label and single checked link, pressed Escape to check focus return, then navigated in all six directions. All passed before the row was removed in `cb1d7be`. The hosted rerun passed the same checks after removal. Each link below opens a screenshot from the original build.

| Workspace | Header and checked item | Destinations reached from this menu | Desktop | Mobile |
| --- | --- | --- | --- | --- |
| Operations Dashboard | Owner | Health & Hope Live, Advocate Office | [1440](before/account-menu-1440.png) | [390](before/account-menu-390.png) |
| Health & Hope Live | Health & Hope Live | Owner, Advocate Office | [1440](before/health-hope-live-menu-1440.png) | [390](before/health-hope-live-menu-390.png) |
| Advocate Office | Advocate | Owner, Health & Hope Live | [1440](before/advocate-menu-1440.png) | [390](before/advocate-menu-390.png) |

Advocate Office already had the shared switcher. Its shorter current label is intentional. The local pre-removal permission checks and hosted rerun each showed only [Staff for a coach](after/only-account-1440.png), [Health & Hope Live for an event-only account](after/only-health-hope-live-1440.png) and [Advocate for an Advocate-only account](after/only-advocate-1440.png). Event management stayed hidden for read-only access.

## Operations Dashboard comparison

| Width | Before | After | At a Glance moved up | Remaining space below introduction |
| --- | --- | --- | --- | --- |
| 1440px | [Original](before/account-1440.png) | [Updated](after/account-1440.png) | 64px | 24px |
| 390px | [Original](before/account-390.png) | [Updated](after/account-390.png) | 116px | 24px |

At a Glance directly follows the introduction. Both captures have identical header and introduction bounds. All other visible wording, the subtitle, and the size and horizontal position of the metrics section match. The original 24px introduction margin remains. The only dashboard markup change is the removal of the Workspaces navigation block.

![Operations Dashboard after removal](after/account-1440.png)

## Gold outline inventory

**16 distinct labels** = 1 scheduling action + 4 Health & Hope Live tabs + 10 Advocate tabs + 1 mobile setup Sign Out. The 18 non-sidebar measurements include one unchanged desktop Sign Out on cream. The remaining 17 gold borders include the same scheduling action at both widths. The two sidebar measurements are separate references.

The built [sidebar rule](../../../portal/affiliate-office/shell.css) uses a **1px solid #B29349** border and a separate 3px inset left accent in #D7AE4A. The [shared review stylesheet](../../../css/review-standard.css) uses that exact border color at the requested **2px** for the 16 labels below. Chrome read back `2px solid rgb(178, 147, 73)` on all of them. The sidebar kept its original border and accent. The new border contrasts from 3.19∶1 to 4.20∶1 against the emerald background gradient. Each label links to a hosted capture.

| Surface | Controls changed | When and how |
| --- | --- | --- |
| Health & Hope Live | [Schedule events & group classes](after/health-hope-live-1440.png) | Manager action above the panels across all ten sections. Desktop and mobile, 7px radius. |
| Health & Hope Live bottom navigation | [Events](after/health-hope-live-mobile-event-operations-390.png), [Guests](after/health-hope-live-mobile-registered-guests-390.png), [Attendance](after/health-hope-live-mobile-verified-attendance-390.png), [Review Queue](after/health-hope-live-mobile-review-queue-390.png) | Current page only, up to 900px, 8px radius. |
| Advocate Office bottom navigation | [Dashboard](after/advocate-mobile-dashboard-390.png), [Share](after/advocate-mobile-share-center-390.png), [Referrals](after/advocate-mobile-referrals-390.png), [H&H Live](after/advocate-mobile-health-hope-live-390.png), [Account](after/advocate-mobile-profile-settings-390.png), [Campaigns](after/advocate-mobile-campaigns-390.png), [QR Tools](after/advocate-mobile-qr-link-tools-390.png), [Payouts](after/advocate-mobile-payouts-credits-390.png), [Library](after/advocate-mobile-content-library-390.png), [Reports](after/advocate-mobile-reports-390.png) | Current page only, including links that rotate into the fourth slot, up to 900px, 8px radius. |
| Advocate Office agreement setup | [Sign Out](after/advocate-setup-synthetic-390.png) | Only the green setup header up to 900px, 10px radius. Desktop and regular headers keep their original styling. |

## Other surfaces and limits

Separate local Chromium checks used synthetic data and the full available staff scripts. No further green-filled controls on green were found in the following views.

- **Staff portal** — Dashboard and quick actions, People directory, Vitality Assessments, Referrals, Journey, Coaching, Work Desk, Coach Companion, weekly check-in review, Calendar, Messages, Programs, Access Rules, ReFuel, Content Library, Community, Billing & Agreements, Team, Workload, Reports, Help and Account & Settings. Nutrition, Foods, Recipes, Meal Plans, Fitness, Exercises, Workouts and Fitness Programs were also opened through the shortcuts.
- **Health & Hope Live** — Event Operations, Retention & Provider Cleanup, Thursday Drafts, Scheduling, Release Controls, Master Registrants, Next Session Registrants, Registered Guests, Verified Attendance and Review Queue. Additional checks covered read-only access, event details, guest history and review forms.
- **Advocate Office** — All ten navigation destinations above, contacts, tasks, note editors, link and QR controls and agreement review. The separate legacy Team Dashboard, list filters and person drawer also had no qualifying controls.

Family Requests stayed hidden in the sample session and received source review only. Campaigns, Payouts & Credits, Content Library and Reports opened their built-in unavailable views. Their mobile navigation was checked. The preview contains no live accounts, agreement signing, provider actions or database writes. The tests varied synthetic access responses for restricted sessions and agreement setup. They verify the UI and do not establish live backend permissions.

Two existing narrow-screen issues remain outside this change. The separate Advocate Office heading overlaps the switcher at 320–332px, though the switcher remains usable. The mobile menu icons on cream are white. No header or sidebar redesign was made.

## Verification records

- [Before browser run](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/50300186420) · [Recorded routes, dashboard bounds and styles](before/proof.json) · `adbd126`
- [After browser run](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/50300651193) · [Recorded routes, dashboard bounds, permissions and built CSS](after/proof.json) · `cb1d7be`

The runs checked the deployed revision before and after browsing. The linked runs contain the full screenshot sets. Selected PNGs are retained here. The hosted fixture uses a sample session with external connections blocked. The preview hides Netlify’s injected review drawer, which would otherwise cover mobile controls. Local regression checks exercised 64 states across 320, 390, 768 and 1440px. Additional local sweeps compared 90 Health & Hope Live and Advocate Office states per build at 320, 390 and 1440px.
