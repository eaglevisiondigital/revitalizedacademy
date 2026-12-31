# Contact edits and Canadian checkout · 31 December 2026

## Diagnosis

The production API logs for the preceding 24 hours showed six POST requests to
`/rest/v1/rpc/edit_contact_details`, all HTTP 404. Two OPTIONS requests returned
200. Read-only catalog checks found neither the public nor private
`edit_contact_details(uuid,timestamptz,jsonb)` function and no
`scoped_contact_details` migration by name. The three staff helpers, SMS
preferences table and authenticated private schema usage were present.
No production contact queries or writes were needed.

In portal/portal-contact-details.js the submit handler trims and diffs the
inputs, cancels an empty diff and sends every other patch to the same RPC.
A missing endpoint prevents all changes through this editor before row checks.
The canonical [migration](../../supabase/migrations/20261218124013_scoped_contact_details.sql)
checks active staff, crm.view and crm.manage, contact scope, CRM kind,
version, allowed fields, identity, email, phone and SMS consent. It has no
journey or enrollment condition. It stores trimmed state text up to 100
characters and audits only changed keys.

The dialog in portal/portal-payment-requests.js checks for blank state in
loadEnrollment and on submit. The server uses private.coaching_province
(20261203150000_coaching_membership_nmi.sql) and rejects missing, unknown
and QC regions for Canadian checkout (20261207133229_nmi_enrollment_monthly_billing.sql).
Codes are AB BC MB NB NL NS NT NU ON PE QC SK YT. Names such as Ontario
also work. No changes to eligibility or payments.

## Targeted repair for a separately authorized release

Run `node scripts/backend/prepare-contact-editor.cjs` to print the repair SQL.
Submit the entire output as one transactional Supabase migration named
`scoped_contact_details` only where the migration and both functions are absent.
It includes the original migration verbatim, checks signatures and grants,
and requests a PostgREST schema refresh. Do not replay the migration directory.
Publishing portal assets alone will only improve the error message.
Run scripts/backend/check-contact-editor.sql as a read-only release check.
TEST already has the migration under version 20261218125617. Both function
bodies matched the repository exactly, the check passed, and the preflight
rejected a duplicate install. No migration applied in this investigation.

## Repeat on hosted TEST ferlxtisjxdvkjkgkqiy

1. With authorized synthetic staff open synthetic CRM contact
   38b69822-4465-4ae6-972b-8cda663b6929 with a Canadian three-month plan.
   Clear state, save and reopen the payment dialog. Verify the province warning.
2. Close the dialog. Edit details, enter Ontario, save, reload and reopen.
   Check state and the payment dialog again. Stop before creating any link.
3. Repeat with ON, Yukon, then Toronto and Ontario. Check a phone-only edit
   on a synthetic record without SMS consent. Preserve consent safeguards.
4. Compare with unenrolled synthetic contact 940c40ea-b33c-48a3-9d52-89af081deb58.
5. Run `node --test tests/coaching-review.cjs` for editor regression coverage.

Hosted TEST proof used local Chromium with the repository editor and payment
dialog. A test bridge passed form arguments to the hosted public RPC under
the authenticated role with synthetic staff claims and returned its UUID.
Each reload rebuilt the page from an independent hosted contact read and
production_client_enrollment_state result. This did not exercise a hosted
browser login or PostgREST transport. No payment request was submitted.

| Change | Fresh read | Dialog |
|---|---|---|
| Clear state | CA, null state | Province warning |
| Ontario | Ontario | Normal terms |
| ON | ON | Normal terms |
| Yukon | Yukon | Normal terms |
| City and province | Toronto, Ontario | Normal terms |
| Phone only | Phone matched, Ontario retained | Normal terms |
| Unenrolled control | NT, normalized NT | No plan |

Final enrolled state normalized to ON. The activity audit separately recorded
the city/state and phone-only patches. No production release or settings change.
