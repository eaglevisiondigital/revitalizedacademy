# RVA · December 17 founder review

[PR #397](https://github.com/eaglevisiondigital/revitalizedacademy/pull/397) · [TEST portal](https://deploy-preview-397--revitalizedacademy.netlify.app/portal/) · [Founder document](https://app.basecamp.com/6255808/buckets/48467554/documents/10614847189)

**Hosted acceptance remains unproven for all eleven requests.** Cloud's HTTP proxy denied the preview hostname at CONNECT with HTTP 403. Chromium reported ERR_TUNNEL_CONNECTION_FAILED. The links below are the intended review routes. The observations are from local Chromium copies of the TEST build with loopback origins, synthetic accounts and real TEST authentication. No production publication or production SQL was performed.

## Acceptance record

| Item | Review route | Local signed-in observations and limits |
| --- | --- | --- |
| 1 | [Classes](https://deploy-preview-397--revitalizedacademy.netlify.app/portal/health-hope-live#classes) · [Team meetings](https://deploy-preview-397--revitalizedacademy.netlify.app/portal/health-hope-live#team-meetings) · [Member events](https://deploy-preview-397--revitalizedacademy.netlify.app/member/events/) | Owner opened Manage groups, checked the Walking circle roster and class selection, scheduled a published team meeting, viewed it and cancelled it. Under Group classes a linked member saw Balance and movement, Registered and Join on Zoom. A different paid member saw zero matching classes. New membership, removal and advocate meeting visibility were exercised with disposable data. TEST has no eligible advocate meeting grant. |
| 2 | [Master Registrants](https://deploy-preview-397--revitalizedacademy.netlify.app/portal/health-hope-live#master-registrants) | Owner saw five registrants. Connect & Follow-Up opened the guest dialog and email link in place. Entered title and due date, clicked Schedule follow-up and received HTTP 200. SQL confirmed one open task assigned to the owner for the selected guest. No email sent. |
| 3 | [Advocate dashboard](https://deploy-preview-397--revitalizedacademy.netlify.app/portal/?workspace=affiliate#dashboard) | Completed and reopened a task, filtered completed and open tasks, searched contacts, opened a referral, saved Contacted, added a note and created a task. Used the preview function with an in-memory store. Netlify persistence remains unverified. |
| 4 | [Profile](https://deploy-preview-397--revitalizedacademy.netlify.app/portal/?workspace=affiliate#profile-settings) | Read Jamie TEST Advocate on the [dashboard](advocate.png), welcome panel and profile. The test identity used a synthetic name. The staff fallback remains unverified in a live session. |
| 5 | [Content Library](https://deploy-preview-397--revitalizedacademy.netlify.app/portal/?workspace=affiliate#content-library) | Advocate opened [Content Library](library.png), previewed and downloaded all three 1254 × 1254 graphics for the website, Health & Hope Live and Vitality Roadmap. The library contains approved share assets. Private member resources remain separate. |
| 6 | [Member Home](https://deploy-preview-397--revitalizedacademy.netlify.app/member/app/) | Member chose Skip for now at Height, saw the skip confirmation and returned to Weight after reload. Deferred standalone prompts are scoped to the member and tab. No fabricated measurement, score credit or enrollment skip. |
| 7 | [People](https://deploy-preview-397--revitalizedacademy.netlify.app/portal/#people) | Assigned Coach searched for a client, opened [Client profile](coach.png) and clicked Refresh. Both requests returned HTTP 200. Read age, height, weight, blood pressure, resting pulse, wearable, before and after pictures and goals. Only weight had a value (165.25 lb). Populated examples of the other fields and photo downloads were tested with fixtures. A second coach with waived onboarding encountered the agreement prompt. |
| 8 | [Coaching](https://deploy-preview-397--revitalizedacademy.netlify.app/portal/#coaching) | Owner opened Team Work and filtered 15 items to Unassigned (1), Owner (6) and another staff member (0). An advocate-specific assignment was not available for the signed-in walkthrough. |
| 9 | [Enrollment](https://deploy-preview-397--revitalizedacademy.netlify.app/member/intake/) | Member opened Update your profile and selected pages using Go to profile page. See the six checks below. |
| 10 | [People](https://deploy-preview-397--revitalizedacademy.netlify.app/portal/#people) | Owner found Rowan Testgarden, clicked Edit details, changed City, saved and reopened. Restored the original blank city and reopened again. Both saves returned HTTP 200. The other six fields were not individually saved in this session. |
| 11 | [Content Library](https://deploy-preview-397--revitalizedacademy.netlify.app/portal/#content-library) | Owner opened Resources → New Content → Other, chose guide.png and saved a draft. After reload Download file returned all 68 original bytes. Member permissions, file validation and failure cleanup were checked in automated tests. |

## Enrollment Form Changes Part 1

The six entries below were read in the signed-in TEST member form. [Executable text assertions](../../../tests/founder-enrollment.cjs) compare the wording and answer keys. The final two template rows in the document have no text to replace.

1. On the first Health Diagnostic ratings page, read **past 30 days**, the honesty sentence, **1= Weak. Rarely doing it, with minimal results** and **10= Strong. Very consistent, with clear, reliable results**.
2. Read 1a covering hydration, whole foods, physical activity, restful sleep, comfortable regular bowel movements and urination.
3. Checked the visible order **1b, 1a, 1d, 1e, 1c, 1f**. Existing answer identifiers were retained.
4. On the 1g–1l page read 1g covering plant foods, fermented foods and fibers the member digests well, plus digestion, stool quality and regularity.
5. On that page read 1h covering hormone disruptors, physique, energy, mood and libido, followed by sleep, nutrition, exercise, recovery and stress management. The supplied wording includes “a athletic physique”.
6. On the 9–14 page read the end of question 10, “around the time the health symptoms started?”

## Release dependencies for DT

Reconcile statements and existing ledger entries before any release. The group files overlap the earlier group work. Install the group schema only once after class registration, recurrence and class access. Keep the TEST-only adapter under scripts/staging out of production. The isolated preview function uses synthetic data and belongs only to the preview.

| SQL file under supabase | Recorded TEST version |
| --- | --- |
| environment-migrations/hhl-preview/20261217152413_hhl_class_groups.sql | 20261217152857, already present |
| migrations/20261218123123_resource_uploads.sql | 20261218123420 |
| environment-migrations/member-profile/20261218123233_coach_member_profile_read.sql | 20261218123426 |
| environment-migrations/hhl-preview/20261218123135_hhl_team_meetings.sql | 20261218123431 |
| migrations/20261218124013_scoped_contact_details.sql | 20261218125617 |
| environment-migrations/hhl-preview/20261218125854_hhl_registrant_follow_up.sql | 20261218125943 |

The dedicated Netlify review command is `node scripts/build-justyn-preview.cjs --founder-round`. It checks the site, branch, review, commit and TEST binding before writing founder-review-dist. Keep the production publish lock in place for DT.
