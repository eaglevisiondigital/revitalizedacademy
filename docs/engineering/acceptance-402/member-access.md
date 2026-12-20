# Gap 2 · Why Member Home stops at the account gate

**The Owner login and the enrollment use different user IDs and different contacts.** This explains both messages in DT’s December 18 production walk. The waived agreement belongs to the enrollment. A waiver satisfies a document requirement without granting other logins access to that member’s data.

[Production result](member-access.json) · [Read-only comparison](member-access.sql) · [Office counts](production.json)

The query ran at 17:44 UTC on December 18, 2026. Bind the supplied Owner email as `$1` with authorized read access. It requires exactly one confirmed Owner-advocate and one matching CRM enrollment document. Name and local commitment date locate the candidate. Only the ID comparisons establish whether the logins and contacts match. The output omits account identifiers and email addresses.

| Check | Owner login used by DT | CRM enrollment matching DT’s description |
| --- | --- | --- |
| Linked member access | 0 rows | Active, claim complete |
| Membership and activation | No path through member access | Both active, enrollment checks pass |
| Agreement | 0 documents for staff contact, 0 redeemed signer invitations, 0 secondary acceptances | Waived |
| Active Advocate membership | Yes | No |

The CRM login is confirmed and matches its email and profile. March 8, 2027 is the Central time date of `commitment_ends_at`. The separate `ends_at` field is null.

## 1. Both messages explained

- **Member Home.** [The shell](../../../member/app/client-shell.js#L63-L95) checks the authenticated user, then calls `member_paid_access_allowed()`. A successful non-true result produces “Your account will show the remaining steps for member access.” [The lock](../../../member/app/client-shell.js#L50-L61) hides the workspace. The [production access rule](../../../supabase/migrations/20261007224150_production_client_lifecycle_v1.sql#L284-L293) starts with `client_access.user_id = auth.uid()`. Zero matching rows make the existence test false before a waiver can help. Staff session authority is separate.
- **Account page.** The [published onboarding script](https://revitalizedacademy.com/member/onboarding/onboarding.js?v=card-actions-20261214) reads `my_onboarding_context` at line 400 and passes its agreements to the renderer at line 418. Line 102 shows “No issued agreements are available for this account.” for an empty list. Line 35 labels a returned waived document “Signature requirement waived”. The [locked file](../../../config/release-338-inventory.json#L463) matches the published script by SHA-1. The [contact and signer lookup](../../../supabase/migrations/20261205213818_enrollment_verified_payment_gate.sql#L441-L454) uses the contact from the signed-in user’s access row or a qualifying secondary signer relationship. The Owner has neither. [Automatic claim](../../../supabase/migrations/20261212233938_enrollment_terms_and_agreement.sql#L714-L730) requires an existing pending assignment for that user.

Production function definitions were inspected directly. The live onboarding wrappers apply additional offer and supersession filters around the contact lookup in `private.onboarding_context_before_corrections`. The audit used SELECTs on the underlying records and avoided invoking the [claim-capable context](../../../supabase/migrations/20261212233938_enrollment_terms_and_agreement.sql#L1008-L1016).

## 2. Record resolution

The existing member login already satisfies the server rule. Its authorized holder can use that login without changing the membership, payment or waiver.

For the **Owner login itself** to qualify, a verified client enrollment must link its `client_access.user_id` to that login’s Auth ID, with `status = 'active'`, `needs_onboarding_claim = false`, and `membership_id` pointing to the active membership whose activation is active and passes `enrollment_gates_complete`. The matching enrollment’s access row is already assigned to a different confirmed user. If a single login is required, first verify control of both identities and reconcile the CRM email, profile and access binding through an authorized account correction. The [enrollment identity checks](../../../supabase/migrations/20261212233938_enrollment_terms_and_agreement.sql#L612-L638) reject mismatched email and profile links. Reassigning an access row on a name match risks exposing another member’s information.

**Rendering boundary.** Admitted members see the [member dashboard](../../../member/app/index.html#L50-L110) and [More → Advocate Center](../../../member/navigation/member-dock.js#L46). [Advocate Office](../../../portal/affiliate-office/live-office.mjs#L348-L355) loads the task, contact and referral lists separately. No record change alone inserts those widgets into Member Home. The access rule explains the placeholder independently of the 43 Operations clients and zero Office records.

**Scope.** This is the record explanation option. No production data or application code changed in round 3. No new signed-in render was captured. Control of both logins by the same person remains unverified.
