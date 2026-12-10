# Contact assignment

The contact drawer's **Care team** section lets staff with `crm.manage` and scope over the record set the Health Advocate and Coach independently. Current assignments are backed by history that records the assignee, assigning staff member, and time of each change. A login with both roles is eligible for both slots. Existing work ownership and secondary-coach agreements retain their own access rules. An explicit slot supersedes legacy ownership for that role, including legacy primary-coach access derived solely from that assignment.

Health Advocates read their assigned records and their permitted follow-up history in the Office CRM. Coaches open their assigned records from **Coaching → My Clients**. The assignment views use narrow read endpoints. Existing Office follow-up controls stay available to legacy record owners under their existing permissions.

The assignment transaction queues the existing notification and Resend email. The drawer invokes the delivery worker for that specific assignment after commit. The server verifies the original assigning staff member and current recipient. An atomic claim and a provider idempotency key fence repeated requests. The original assigner can retry a current, unsent email from the drawer while the retry window is available. Hosted deployment of the migration precedes deployment of the notification worker and portal bundle.

## Isolated preview

Build from a clean candidate commit using `node scripts/build-contact-assignment-preview.cjs`. Set the following through the environment.

- `RVA_CONTACT_ASSIGNMENT_PREVIEW_PROJECT_REF` and `RVA_CONTACT_ASSIGNMENT_PREVIEW_PUBLIC_KEY` from the dedicated Supabase preview project.
- `RVA_CONTACT_ASSIGNMENT_PREVIEW_ORIGIN` to the exact unpublished Netlify origin, such as `https://rva-contact-assignment--revitalizedacademy.netlify.app`.
- `RVA_CONTACT_ASSIGNMENT_PREVIEW_OUTPUT_DIR` to a fresh directory outside the checkout. For a Git-connected Deploy Preview origin, also set `RVA_CONTACT_ASSIGNMENT_PREVIEW_PR` to the draft PR number.

Use the generated directory's `public/`, its bundled `netlify/functions/`, and its generated `netlify.toml` for a Netlify draft deploy. Preserve `office-preview-manifest.json` with the deploy ID to link the exact source and file hashes to the proof. Verify the deploy is unpublished and the project's locked production deploy still points to the prior release.

Prepare the isolated Supabase project with the tracked staff, CRM, Coach, and Office schema plus the required existing Office RPCs and role grants. Apply the contact assignment migration and deploy the existing `notification-delivery` function from the same candidate. Configure the exact preview origin, a preview Resend credential, and an authorized preview sender. The assignment worker accepts test addresses matching `delivered+rva-assignment-…@resend.dev` outside production. Seed confirmed synthetic accounts directly in preview Auth with roles and onboarding enabled as appropriate. Use separate sessions for the two assignees, the dual-role user, the assigning staff member, and the unassigned controls.

| Proof item | Required evidence |
| --- | --- |
| Distinct assignees | In `/portal/#people`, assign a synthetic contact to two distinct people and reopen the contact to verify both values. |
| Dual-role assignee | On a second contact, set both slots to the dual-role login. Verify both values on the staff record and one row in each relevant assignee view. |
| Assignee notice emails | Verify a `sent` timestamp and distinct Resend provider receipt for each assignment event. Check that each email names its synthetic contact. |
| Advocate scope and full record | In `/portal/?workspace=affiliate#referrals`, open the assigned contact and permitted follow-up history. Confirm the unassigned advocate cannot list or open the same record. |
| Coach scope | In `/portal/#my-clients`, open the assigned client's record. Confirm the unassigned coach cannot list or open the same record. |
| Reassignment | Move each slot and refresh the respective old and new assignee views. Verify the old holder loses the slot-derived record and the new holder gains it. |

## PR #298 preview readiness and assignment evidence

Use only the dedicated Supabase branch `xwhfxihilkgmkauazqkf`. Its original migration ledger ended at `20260925013531`. The preview has the scoped assignment migration, its missing staff scope/session prerequisites, the self-only staff lookup, and the synthetic Advocate membership adapter in `supabase/environment-migrations/pr298-preview/`. The adapter opens the isolated Office assignment reads. Legacy task and referral operations require their original services.

The unpublished Netlify deployment `6b1aa14f25f92254dbb7af41` serves the portal with HTTP 200. Without a session the Office endpoint returns HTTP 401. The preview contains three confirmed synthetic accounts and two active Advocate grants. Managed Auth egress returned CONNECT 403 with the browser sign-in proof still open.

| Fixture | Contact ID | Current assignment ID |
| --- | --- | --- |
| RVA #298 QA Lead | `5a38f018-18ae-4732-a0cd-11a34cfdbfe9` | `86386ef1-47c0-47fa-8d23-74b90093e524` |
| RVA #298 QA Client | `01ed4273-c7de-4ff9-b784-73a86d07abf1` | `c01c1430-f3a2-4b6c-827c-bfdd39b6b4cf` |

Both assignments were written by `staff_set_contact_assignment` in the hosted database under a simulated synthetic staff identity. Use the staff fixture at `/portal/#people` and the Advocate and control fixtures at `/portal/?workspace=affiliate#referrals` for browser readback.
