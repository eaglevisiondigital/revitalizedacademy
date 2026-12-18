# RVA acceptance corrections · December 18

[Draft PR #401](https://github.com/eaglevisiondigital/revitalizedacademy/pull/401) · [Hosted TEST preview](https://deploy-preview-401--revitalizedacademy.netlify.app/portal/) · [Successful Chromium run](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/50330961900)

The browser checked the deployed commit `12d9516` and the isolated TEST project before signing in as three synthetic users. These are the nine original captures from [the run artifact](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/50330961900/artifacts/17241542772). The gray strip at the bottom of several captures is a blocked frame. The browser allowed only the preview and the TEST backend.

## 1. Standalone Health & Hope Live · Fixed

Previously a signed-in Owner could open the menu while Advocate access was still pending. With that request delayed in a regression test, the old page showed two options. The corrected page waits for the checks to finish and shows only verified destinations. The timing of the original production session is unknown.

On the [standalone page](https://deploy-preview-401--revitalizedacademy.netlify.app/portal/health-hope-live), the TEST Owner saw Owner, Health & Hope Live and Advocate Office. Chromium followed the links in both directions and verified the signed-in identity on each Office session response. The return capture matches the first menu because the browser returned to the same state.

[Operations](1a-owner.png) → [Health & Hope Live](1b-hhl.png) → [Advocate Office](1c-advocate.png) → [Health & Hope Live again](1d-hhl-return.png). A separate [denial check](1e-hhl-denied.png) simulated a 403 response in the browser after the successful round trip.

![Open menu on standalone Health & Hope Live](1b-hhl.png)

## 2. Advocate widgets · Expected empty state

The [TEST Owner](1c-advocate.png) had empty lists and saw both empty-state messages. Jamie TEST Advocate had one linked task and one contact in the read-only review fixture from #397. The dashboard showed **Follow up after Health & Hope Live** and **Jamie Testgarden**. Referrals fetched the contact list again and displayed the same record. The check matched the visible results to successful responses for Jamie's account.

[Advocate dashboard](2a-advocate-dashboard.png) · [Referrals](2b-advocate-referrals.png)

This verifies loading and display with seeded TEST records. The production Owner's private record counts were not inspected. No widget code changed.

## 3. Member profile · Existing control verified

[Member Home](https://deploy-preview-401--revitalizedacademy.netlify.app/member/app/) shows **Complete your profile** when a member has outstanding information. The first TEST member had completed the profile. The second had Height and Weight pending.

[Height with Skip for now](3-prompt.png) → [Weight with the dismissal confirmation](3-dismissed.png)

Clicking **Skip for now** made no write request. The deferred field was stored for that member in the tab. Reload showed Weight, a fresh tab showed Height again, and both reads returned unchanged profile item states.

The [production member page](https://revitalizedacademy.com/member/app/) served the same member-intake.js as the specified baseline. Chromium rendered the production assets with a simulated incomplete profile. Real sign-in was tested on the hosted preview only. No profile code changed.

No production data, migrations or production deployment were part of these checks.
