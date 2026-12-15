# Justyn review · December 14, 2026

**[Hosted preview](https://deploy-preview-338--revitalizedacademy.netlify.app)** · [Draft PR #338](https://github.com/eaglevisiondigital/revitalizedacademy/pull/338) · [Screenshot receipts](proof/receipts.json)

The 28 links below open the paths exercised in hosted Chromium, with 85 signed-in screenshots. Each capture names the role, route and preview commit. All captures were taken December 14, 2026 UTC. Each SHA-256 in the receipt list was verified against the PNG. The checks ran serially on the same Netlify preview alias across several commits. A prior state, such as a missing height or an unissued starting score, is recorded at the point where it was exercised. The alias shows the latest deployment.

## What the preview proves

- **Staff.** Alex Testgarden signed in as Owner and was the assigned coach. This exercises coach actions under Owner permissions. A separate coach-only sign-in was unavailable pending onboarding.
- **Members.** Rowan and Morgan Testgarden used synthetic migration accounts. They signed in at [the member entry](https://deploy-preview-338--revitalizedacademy.netlify.app/member/) and continued to [Member Home](https://deploy-preview-338--revitalizedacademy.netlify.app/member/app/) in the same authenticated session. The preview’s scoped TEST services recheck those identities and their migrated membership. Paid-account checks remain with DT.
- **Advocate.** Sage Testgarden used a synthetic, authenticated [Advocate Office](https://deploy-preview-338--revitalizedacademy.netlify.app/portal/?workspace=affiliate) with isolated contacts and personal TEST links. An approved advocate binding and live conversion tracking were not tested.
- **Attendance.** The guest clicked **Check in and join Zoom** from a private link in the captured registration email. The test stopped before external delivery and Zoom. The check-in establishes intent to join. It cannot establish Zoom presence or repair earlier attendance automatically.
- **Evidence.** Dark green masks hide account addresses and unrelated directory records in some screenshots. The optional Netlify review toolbar was suppressed on follow-up runs. No application data was replaced in the browser. The preview is scoped to this review. Unrelated routes and integrations may be unavailable.
- **Release.** No merge or production deployment. No changes to payment providers, agreements, activation rules or the live Program Library. Deployment needs separate review of schema dependencies, production asset packaging and the DT-provisioned roles.

## Review notes

[Coaching](coaching.md) · [Habits](../habit-review.md) · [Health & Hope Live](../health-hope-review.md) · [Reports](../reports-review.md) · [Profile and starting scores](../member-profile-score.md) · [Nutrition](../nutrition-review.md) · [Hosted check runner](../../../scripts/staging/justyn-338/README.md)

[Program Library option A](option-a.png) and [option B](option-b.png) are design concepts for David and Justyn.

## Bundle results

| Item | State | Signed-in path and screenshots |
|---:|:---:|---|
| 1 | DONE | [Personal QR codes and share images](proof/01.md) |
| 2 | DONE | [Guest session history](proof/02.md) |
| 3 | DONE | [Email link attendance](proof/03.md) |
| 4 | DONE | [Habit streak and level](proof/04.md) |
| 5 | DONE | [Client file upload and retrieval](proof/05.md) |
| 6 | DONE | [Two-way coaching history](proof/06.md) |
| 7 | DONE | [Coach capacity limits](proof/07.md) |
| 8 | DONE | [Active membership reconciliation](proof/08.md) |
| 9 | DONE | [Add Contacts](proof/09.md) |
| 10 | DONE | [Work Desk task creation](proof/10.md) |
| 11 | DONE | [Task History](proof/11.md) |
| 12 | DONE | [Calendar appointments and new leads](proof/12.md) |
| 13 | DONE | [Plan and course filters](proof/13.md) |
| 14 | DONE | [Report drill-downs and check-ins](proof/14.md) |
| 15 | DONE | [Event guest directory](proof/15.md) |
| 16 | DONE | [Guest speakers](proof/16.md) |
| 17 | DONE | [QR & Link Tools](proof/17.md) |
| 18 | DONE | [One next-step profile card](proof/18.md) |
| 19 | DONE | [Recurring and custom meeting links](proof/19.md) |
| 20 | DONE | [Water and food search](proof/20.md) |
| 21 | DONE | [Full nutrient panel](proof/21.md) |
| 22 | DONE | [Undated and recurring meals](proof/22.md) |
| 23 | DONE | [Edit an assigned habit](proof/23.md) |
| 24 | DONE | [Reusable habit library](proof/24.md) |
| 25 | DONE | [Roadmap answers in the profile](proof/25.md) |
| 26 | DONE | [Health Score guidance](proof/26.md) |
| 27 | DONE | [Starting score and replacement](proof/27.md) |
| 28 | DONE | [Member Events](proof/28.md) |
