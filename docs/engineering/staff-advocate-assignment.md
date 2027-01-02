# Assign or change a lead's advocate

## Assign a lead

1. Open **People → Referrals → Leads without an advocate**. If prompted, select **Verify identity**, enter the six-digit code from your existing authenticator and select **Verify and load leads**. Verification reloads the list. It never saves an assignment.
2. Enter a name or email and select **Search leads**. Search covers all pages. **Clear search** returns to the full list. **Recorded referrals** below the list is a separate history.
3. Match the lead's name and email. Check how the lead was added and what the person reported. **Link visit** shows the recorded touch ID, date, destination and referring advocate when available. **Referral** shows any separate CRM referral. **Not recorded** means there is no corresponding evidence. A typed name alone cannot establish a link visit.
4. Choose an eligible advocate. The referral code helps distinguish similar names. Select **Assign advocate**, check both names and select **Confirm assignment**.
5. Check the staff name, advocate and time on the receipt. The lead leaves the waiting list and appears in **Advocate Office → My contacts** for the selected advocate. If a response is lost, check **View staff assignments** before acting again.

## If you cannot select an advocate

**Active Referral Profiles** counts everyone with an active referral profile. The lead list shows how many of those profiles can currently receive leads. Open **Why some profiles are unavailable** for names, referral codes and the reason each unavailable profile cannot receive a lead. The same profiles appear disabled in the picker. On a change, the existing advocate appears next to the lead and cannot be selected again.

A person named under **Recorded referrals** can be an ordinary CRM contact. Recording a referral by hand does not create an advocate account. If the person has no profile, have the account owner review advocate setup first. A profile also needs a matching user, contact and authorized Office membership before staff can choose it.

## Correct an assignment

1. Under **People → Referrals**, select **View staff assignments**. Search for the same lead. Check the lead, current advocate, staff name and time.
2. Choose a different advocate. Select **Change advocate**. Review the lead and both advocates before selecting **Confirm change**.
3. Check the receipt for who made the change, the previous advocate, the new advocate and the time. The previous advocate loses Office access to this lead. The new advocate gains it. Both staff receipts remain in the audit. Select **View unassigned leads** to return to the waiting list.

Only staff decisions appear here. An advocate's own manually created contact and an automatic referral both stay outside this tool. The change moves Office access only. The contact, staff assignee, Sales Rep, referral, touch, draft, pin, conversion and rewards retain their original values. No invitation or notification is sent.

## Review the history

Open **People → Referrals → View staff assignments**, find the lead and select **Assignment history**. The newest receipt is first. Each row shows who acted, the previous advocate, the new advocate and the local time with its time zone. The first assignment starts at **Unassigned**. Missing details read **Not recorded**. You can review the history even when there is no other eligible advocate to choose.

**Assigned staff** in the People Directory names the CRM staff member who follows up with the contact. The directory reads `admin_people_directory.assigned_name` from `staff_directory.display_name` using `contacts.assigned_to`. A blank staff ID displays **No staff assigned**. A saved ID without a display name shows **Staff name unavailable**. The filter, quick view and export refer to staff. A lead can have no assigned staff and still have an advocate in Referrals. The current advocate comes from `private.affiliate_lead_owners.affiliate_user_id`. Assigning an advocate leaves CRM staff responsibility unchanged.

## Release order

After DT grades this change, verify the Office assignment and picker migrations are already installed. Apply only `supabase/environment-migrations/advocate-office/20270102044334_staff_advocate_assignment_history.sql`. Verify that the new read function is present and only authenticated API callers can execute it. This change requires no data backfill. The migration creates one function and sets its grants. It leaves both save functions, receipts and existing assignments intact.

DT publishes the updated portal with the People directory, Referrals script and stylesheet. Verify an existing assignment using the steps above. Viewing history does not change the lead.

## Permission and data checks

The public operations restrict execution to the authenticated role. They check active Owner or Admin status, onboarding, a current account and session, CRM view, CRM management, referral management and contact scope. Privacy holds still apply. An enrolled staff member at the first sign-in level gets a specific verification prompt only after passing the staff checks. That prompt never enrolls or removes a factor. An expired or revoked grant cannot be restored by entering a code.

- `staff_get_affiliate_assignment_history(p_contact_id)` requires a currently visible staff assignment. It reads only the two Office decision actions for that contact, checks that each actor and destination agree with the recorded receipt, and returns the action, names and audit timestamp. It exposes no raw audit documents. Earlier receipts are readable even when they predate reassignment support.
- `staff_list_assignable_affiliate_leads(p_after, p_limit, p_search, p_assigned)` searches by name or email before paging. The portal displays 25 rows per page. The original two-argument `staff_list_unassigned_affiliate_leads` remains available to the older page.
- The lead page size does not limit the profile list. The `advocates` array still contains only eligible destinations, so older pages keep their existing behavior. The new `unavailable_advocates` array includes only display name, referral code and reason. It contains no user IDs.
- The waiting list includes CRM leads and unowned CRM contacts with a Vitality draft or assessment workflow, even after a change in lifecycle stage. No enrollment, staff assignee, click or pin is needed. Staff see the stage, assessment status and existing referral evidence. Health answers and credentials stay private. An unowned conversion needs review.
- `staff_assign_existing_affiliate_contact(p_contact_id, p_affiliate_user_id)` uses the advocate's auth user ID. It only creates an owner for an eligible unowned contact. The first audit action is `affiliate_lead_assigned`.
- `staff_reassign_existing_affiliate_contact(p_contact_id, p_affiliate_user_id, p_previous_affiliate_user_id, p_expected_revision)` verifies the current staff receipt, owner and revision under lock. It updates the owner in place, increments the revision and records `affiliate_lead_reassigned` in the same transaction. A stale confirmation or failed audit leaves the owner unchanged. A later conversion marked `existing_owner` stays on file.
- Both operations check the destination advocate is currently eligible. Only the staff member signed in can be named as the actor. Each receipt records the lead, the advocate before and after the action and the time.

## Local proof

Run `npm test`, `npm run check:js`, `npm run test:backend` with disposable PostgreSQL and `npm run test:office-recovery`. The synthetic portal-to-Office test uses the real SQL routines with simulated authentication. It checks both Office lists and both receipts, with and without referral evidence. The Office fixture belongs only in the disposable local database. Run `node --test tests/advocate-assignment-browser.cjs` with Playwright and Chromium for desktop and phone walks with a simulated Auth provider.
