# Test account markers

## Staff workflow

Open People, select the contact and choose **Mark as test account** or **Remove test marker**. Give a reason and confirm. If the portal requests your authenticator code, verify it and confirm the change again. A stale edit requires reopening the record.

An active Owner or Admin needs CRM view and management permissions and access to the contact. The marker belongs to the CRM contact ID, so it follows the linked member and referral profile without changing sign-in or membership. Two people with the same name have independent markers. No process marks accounts from a name or email pattern as they arrive.

Each decision appends one revision to `private.contact_test_marker_history`. It records the prior and new value, reason, source, time and actor. Staff changes use the signed-in user ID. A workbook import records the actual database role, the workbook row and the corroborating evidence. It does not claim a human staff login. Only the latest revision counts. Removing a marker keeps both decisions.

## What changes

- People retains all rows and badges the contact and panel. Lead filters and dashboard lead totals exclude marked contacts. The unfiltered directory size includes everyone for pagination.
- Referrals badges the lead and advocate independently. Referral totals exclude rows with either party marked. Active advocate totals exclude marked profiles. Test profiles appear separately without a selectable destination ID. The database rejects an old selection if the advocate has since been marked.
- Advocate Office retains existing ownership and shows a separate test count in filtered contact lists. Task counts, historical rewards, member access, financial records, draft data and attribution evidence are unchanged.

## Release after DT grades

1. Verify the Office picker migration `20270102030212` is in place. Install only `supabase/environment-migrations/advocate-office/20270102042540_contact_test_markers.sql`. The migration checks the four Office function bodies and stops on unexpected versions. It makes no initial selections.
2. Review the separate private batch with DT. Generate it offline with Python 3.10 or later and openpyxl. Use a new output path outside the repository. Never copy the workbook, generated batch, personal data or receipt exports into Git, CI artifacts or deploys.

   ```sh
   python3 -B scripts/backend/prepare-test-marker-review.py "$RVA_MARKER_WORKBOOK" "$PRIVATE_MARKER_BATCH"
   ```

   The compiler pins the workbook bytes, the two review groups and the digest of the 35 approved candidate IDs. Of 40 test signals, 24 had a reserved domain and 11 had corroborating aliases. Rows 42, 49, 55, 61 and 62 remain undecided. All other contacts are outside this initial decision.

3. Once approved, run that reviewed batch once in a single transaction using the authorized database operator. Stop on any error. ID, creation date, name, email signal, privacy holds, prior decisions, repeat runs and receipt counts are checked. Reconcile drift with DT before trying again. The batch inserts marker receipts only.
4. Verify the batch using the following private read. The expected result is 35 decisions, all marked, and digest `e937283f9f62e0faefa7a40fd68db42bfc0046c5e2888f3392f1906a5d4d2e6a`.

   ```sql
   select count(*) as decisions, bool_and(is_test_account) as all_marked,
          encode(sha256(convert_to(string_agg(contact_id::text, ',' order by contact_id::text collate "C"), 'UTF8')), 'hex') as set_digest
   from private.contact_test_marker_history where source = 'workbook';
   ```

5. DT publishes the portal. Check one marked and one unmarked record in People and Referrals, and verify the picker and lead totals. Correct any subsequent decision in People with a reason. Preserve the complete audit.

## Local checks

Run `npm test`, `npm run test:backend` on a disposable local PostgreSQL instance, and `npm run check:js`. The staff assignment suite exercises the portal and database together. The browser checks cover desktop and mobile.

For private reconciliation use a fresh loopback database restored to the backend test baseline with the same environment as the Office tests. Set `PGHOST=127.0.0.1`, match `PGDATABASE` and `RVA_TEST_DATABASE` to the disposable name `rva_gate_<digits>_<digits>`, and provide `RVA_MARKER_WORKBOOK` privately. Run `node --test tests/backend/test-marker-review.cjs`. This separate check reconstructs the expected selection from both workbook tabs, uses placeholder email addresses, checks every receipt by ID, compares contact rows before and after and rejects a changed ID, changed identity and repeated batch. It needs no hosted database connection.
