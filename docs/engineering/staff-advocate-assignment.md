# Assign an existing lead to an advocate

## Staff steps

1. Open **People → Referrals → Leads without an advocate**. Use **Next leads** and **Previous leads** to move through the list.
2. Match the name and email. Check how the lead was added and what the person reported. A link visit includes the recorded touch ID, date, destination and referring advocate when available. A separate CRM referral shows its recorded details. **Not recorded** means no matching referral evidence is on file. A name someone typed is not proof of a link visit.
3. Choose the advocate from the list of currently eligible accounts. The list includes a referral code to distinguish similar names. No advocate is selected for you.
4. Select **Assign advocate**. Check the lead and the advocate in the dialog. Choose **Confirm assignment** to grant Office access, or **Cancel** to leave the lead unchanged.
5. Check the receipt for the staff name, advocate and time. The lead leaves the waiting list. The selected advocate can see the lead in **Advocate Office → My contacts**. If the response is lost, refresh the list before acting again.

## Release and permissions

The named staff operation was documented on a hosted preview. Production had no matching function, grants or current caller on the inspected staff pages. This migration creates a new function. It deliberately stops if the same signature already exists in a target environment. Inspect that environment's operation before any installation. Never infer parameter order or ID types from a preview.

Install `supabase/environment-migrations/advocate-office/20270101211000_staff_advocate_lead_assignment.sql` on the approved Office database before packaging the staff page, referral script and stylesheet. Review the updated paths in the release manifest. The migration does not run a placement, alter existing contacts or create an assignment notification. No change to the automatic intake path is required for this control.

Only the authenticated role has execute access to the two public operations. Both check an active Owner or Admin, onboarding, a current session, MFA when enrolled, CRM view, CRM management, referral management and contact scope. The list uses the People directory stages Lead, Assessment Lead and Webinar Lead, across follow-up statuses. It excludes existing Office owners and records on a Health and Hope privacy hold. A prior conversion without an owner is held for review.

- `staff_list_unassigned_affiliate_leads(p_after, p_limit)` reads up to 100 records. The portal requests 25. The evidence comes from the original Roadmap draft pin, the first Health and Hope registration pin and existing CRM referrals. The response omits health answers, cookies and credential hashes.
- `staff_assign_existing_affiliate_contact(p_contact_id uuid, p_affiliate_user_id uuid)` uses named inputs. The advocate value is the active membership's **auth user ID**. It rechecks eligibility and locks the lead before writing an Office owner with source `manual` and a `staff_access_audit` entry with action `affiliate_lead_assigned`. The audit and the receipt share the actor, lead, advocate and timestamp.
- The operation neither replaces an owner nor generates a click, conversion, sales attribution, message, reward or payment. Staff can make a new routing decision without claiming the lead arrived through any specific link. Existing referral evidence remains unchanged.

## Local checks

Run `npm test`, `npm run test:backend` with disposable PostgreSQL, and `npm run test:office-recovery`. The staff-to-Office test invokes the real SQL commands behind a synthetic staff screen and reads the advocate's authorized contact list. The test fixture restores the missing Office contracts only in the local database. Never install it on a hosted project. Run `node --test tests/advocate-assignment-browser.cjs` with Playwright and Chromium to exercise the keyboard flow at desktop and phone widths.
