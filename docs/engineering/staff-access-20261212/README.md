# Staff access audit · E1–E4

**12 December 2026 · Signed-in preview · TEST records only**

All four workflows passed in Chromium. The branch's staging build ran on loopback against the isolated Supabase preview project `ferlxtisjxdvkjkgkqiy`. The browser used real password sign-in, scoped database reads, writes and permission checks. Only the staff-management endpoint was routed locally to the branch's Deno handler, using the same preview database and the caller's token. No responses in these four workflows were mocked. This evidence covers the branch build and preview backend. No hosted web or Edge deployment was made.

The Owner was **TEST Dave Fowler**, a synthetic account on example.com. **TEST E14 Coach** had assigned-only access. **TEST E14 Member** had a pending membership. No real account was changed or linked. No invitations were sent, no agreement was signed and no payment was made. Screenshots are crops of the indicated controls. Counts reflect the isolated preview at test time.

## E1 · Keep Owner and add Coach

| Step | Result | Read-back |
| --- | --- | --- |
| 1. Sign in as the TEST Owner and open Team → Manage. | PASS | The role was Owner, the row showed Owner · All People, and the Coaches count was 11. |
| 2. Select Also a Coach, enter a reason and use Save Coach. | PASS | The save returned HTTP 200 and true. The row showed Owner · Coach · All People. Coaches rose to 12. |
| 3. Reload Team and reopen Manage. Toggle off and back on to check reversibility. | PASS | The primary role stayed Owner. Coaches moved from 12 to 11 and back to 12. The final flag was true. The database recorded three flag changes including the initial save. |
| 4. Open the member's person record and coaching manager. Inspect the actual option and its disabled state in both selectors. | PASS | CRM showed TEST Dave Fowler · Coach. The primary and session selectors both contained an enabled TEST Dave Fowler · Coach option. |
| 5. Save TEST E14 Coach as primary, then save TEST Dave Fowler. Close and reopen the member. | PASS | Both saves returned HTTP 204. The reopened selector showed TEST Dave Fowler · Coach. The database showed one active primary assignment for that Owner and two matching activity entries from these saves. |
| 6. Attempt to change the Owner flag as TEST E14 Coach. | PASS | HTTP 403. The Owner still had the flag. |

The first assignment run exposed a partial save. The membership changed while the separate browser activity write returned HTTP 403. The final version saves both in one transaction. The table above reports the signed-in rerun. A disposable database test also forced the activity insert to fail and verified that the assignment rolled back.

![Team after reload with Owner and Coach on the same TEST row](e1-team.png)
![Team counts after the flag was saved](e1-counts.png)
![Primary Coach selector after reopening the member](e1-reopened.png)

## E2 · Save a nutrition override as Owner and Coach

| Step | Result | Read-back |
| --- | --- | --- |
| 1. As Owner, before enabling the secondary Coach flag, open Nutrition Review on TEST E14 Member. | PASS | Coach Override Enabled appeared. Protein was 50 g. The field and Save Override button were enabled. |
| 2. Save 118 g, leave the person record and reopen it. | PASS | Protein was 118 g with source Coach Override. |
| 3. Sign in separately as the member's assigned TEST E14 Coach. Change 118 g to 122 g and reopen. | PASS | The Coach saw 118 g before saving and 122 g after reopening. The source remained Coach Override. |
| 4. Read the target again as Owner and check the stored row. | PASS | The response returned 122 g, source `coach` and `can_override = true`. The stored target was active. Neither staff account had global `plan.override`. |
| 5. Try a write outside the Coach's scope. | PASS | HTTP 403. The member's active target remained 122 g. |

The new permission is specific to nutrition. It requires an active, onboarded staff session, contact scope and private-health access. Explicit denials take precedence. The previous scoped plan-override path remains available.

![Owner's saved protein target after reopening](e2-nutrition.png)
![Assigned Coach's saved protein target after reopening](e2-coach.png)

## E3 · List active advocates and open a person

| Step | Result | Read-back |
| --- | --- | --- |
| 1. As TEST Owner, open Referral Growth and compare the Active Advocates metric with every rendered row. | PASS | The metric was 48. The list contained 48 names and no blank name cells. TEST Dave Fowler appeared with code RVA-4AEF0D1AEA. |
| 2. Choose Open person on that exact row. | PASS | The system badge showed Advocate Office · Not Granted · Referral code RVA-4AEF0D1AEA (Active). |
| 3. Reopen the same person directly and query the marker as Owner. | PASS | The label matched. The response returned `office_status = not_granted`, `referral_status = active` and the same code. |

The existing growth metric counts active referral profiles, including people with zero referrals. The Office grant is a separate fact. This TEST profile had an active code and no Office grant. No grant was fabricated for the screenshot. Active, suspended and revoked Office states were also exercised in disposable database tests. Linked records require a verified account relationship and access to both contacts. Similar names or email addresses alone never link records.

![Active Advocates metric at verification](e3-count.png)
![Named TEST row and Open person action](e3-advocate.png)
![CRM badge for the same referral code](e3-badge.png)

## E4 · Block duplicate staff invitations

| Step | Result | Read-back |
| --- | --- | --- |
| 1. As TEST Owner, open Team → Invite Staff. Enter the existing TEST Owner email in uppercase with surrounding spaces. | PASS | The form warned that the email already has a staff record. The submit button was disabled. |
| 2. Replace it with the existing TEST member email in the same format. | PASS | The form warned about a member account or record. The submit button remained disabled. |
| 3. Enter an unused synthetic address. | PASS | Preflight enabled the button. The form was never submitted for that address. |
| 4. Bypass the form and submit the two duplicates directly to the branch handler with the signed-in Owner token. | PASS | Each returned HTTP 409 with the correct category. No provider call or invitation was needed. |
| 5. Repeat both requests using the Coach token. Compare records before and after. | PASS | Both returned HTTP 403. All counts below were unchanged. |

| TEST address | Auth accounts | Staff rows | Member rows | CRM rows | Invitations |
| --- | --- | --- | --- | --- | --- |
| Owner | 1 → 1 | 1 → 1 | 0 → 0 | 1 → 1 | 0 → 0 |
| Member | 1 → 1 | 0 → 0 | 1 → 1 | 1 → 1 | 0 → 0 |

![Existing staff email blocked in the invitation form](e4-owner.png)
![Existing member email blocked in the invitation form](e4-member.png)

## Verification and limits

After the read-backs, the two signed-in TEST accounts were signed out globally and login was disabled for all three temporary identities. Auth showed zero sessions for each. The synthetic records remain in the isolated preview for inspection.

| Check | Result |
| --- | --- |
| Staging build and JavaScript syntax | PASS · 372 build files and 121 JavaScript files checked for syntax |
| Public tests, portal and habit coaching | PASS · 58, 34 and 5 tests respectively |
| Backend with disposable PostgreSQL 17 and pgvector | PASS · 445 tests across the recovered and preview migration paths |
| Nutrition review, targets and trends | PASS · 131 tests |
| Office recovery including these staff workflows | PASS · 223 passed, 2 skipped because the locked deployment snapshot was unavailable |
| Frozen Deno check for staff-management and five Edge test files | PASS · 67 tests, including the staff invitation and onboarding handlers |
| Full local Edge suite | BLOCKED · The JSR registry returned 403 for the locked functions-js dependency required by the remaining authorization test file. |
| Additional historical beta-core runtime suite | FAIL · 14 passed and 9 failed. The same nine tests failed on base 7e67ba0. Three need a missing member asset and six exercise the older staff authentication fixture. |

The loopback build also logged unrelated missing static resources, pre-sign-in requests, unavailable Netlify-only handlers and denied enrollment reads. The results above cover the four requested workflows. No assertion is made about the rest of the application or delivery of a new invitation.

## Migration record

The isolated preview ledger assigned its own timestamps on application. Match by name and definition before any subsequent migration work. Do not replay these files against that branch.

| Repository version | Preview ledger version | Migration |
| --- | --- | --- |
| 20261212202621 | 20261212203147 | staff_coach_identity |
| 20261212202632 | 20261212203151 | nutrition_target_override |
| 20261212202633 | 20261212203155 | staff_contact_advocate |
| 20261212202644 | 20261212203158 | staff_invitation_duplicate_guard |
| 20261212203806 | 20261212204031 | staff_coach_assignment_activity |

The nutrition migration is under `supabase/environment-migrations/habit-preview`. It needs the existing nutrition engine, targets and trends functions, plus the Coach flag. The four shared migrations are under `supabase/migrations`. The assignment migration uses the preview's three-argument assignment contract. Coordinate any other changes to that function before release. The portal and staff-management handler must use the same database contracts. No production migration, deployment, merge or real staff update is part of this verification.
