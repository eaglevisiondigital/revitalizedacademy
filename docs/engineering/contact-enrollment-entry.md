# Contact enrollment entry verification

31 December 2026

## Finding

The Action Center shortcut labeled **Open Client Enrollment** and the **Start Enrollment / Choose Program** button in **Program & Next Steps** should open the program picker on the same contact. Two timing defects can prevent an authorized staff member from reaching it.

* **Program & Next Steps** lost the open contact if the contact event arrived before the Finance permission response. The later grant had no contact to load. The corrected handler retains the contact for the current staff session, waits for permission, and clears the selection on contact close or identity reset.
* **Open Client Enrollment** in the Action Center stayed hidden after the initial permission check. The permission module added both a visibility class and an accessibility flag while waiting for permissions. It never removed them after Finance access was confirmed. The corrected module updates both directions. Journey, contact, finance and signed-term checks still apply.

A failed catalog or enrollment read leaves editing disabled and offers a retry for the same authorized contact. Opening the picker does not save an enrollment or initiate a payment.

## Offline Chromium results

The check used Chromium 156, display widths of 1,440 and 390 pixels, synthetic staff and contact data, and an offline browser with network requests blocked. Both versioned portal scripts were tested with the saved public HTML and Action Center. The original permissions module and styles matched the pinned deployment inventory. The test called the same contact and permission events as the portal and used real browser clicks.

| Entry path | Width | Before | Patched candidate |
|---|---:|---|---|
| Contact before permissions | 1,440 | Section hidden | Program selector focused |
| Action Center after initial permission check | 1,440 | Button hidden | Program selector focused |
| Contact before permissions | 390 | Section hidden | Program selector focused |
| Action Center after initial permission check | 390 | Button hidden | Program selector focused |

Each successful open issued exactly two mocked enrollment reads for the chosen contact. No writes occurred. Revoking access hid the controls again. Delayed responses could not reopen a closed contact.

## Release checks

The enrollment scripts already appeared on the page once each. The historical release builder preserved a locked permissions module and copied only selected pricing sections of the lifecycle script. The candidate explicitly packages the permissions update and the related enrollment handlers together. It preserves the deployed waiver and replacement-agreement logic.

The original 52,132-byte lifecycle input was reconstructed offline using the saved public file and pre-pricing source from commit `d09ad71`. Its SHA-256 matched the pinned release value `f165233db0075addf261f875eca9d5b3bd1ffae2f8d4768339d224dc94aec409`. Running the unmodified release reconciler from `69fed31` recreated the saved public lifecycle script byte for byte. A separate GET of the public permissions module `portal-permissions.js?v=content-library-136` matched the pinned input byte for byte. Both SHA-256 values were `bf3e1a1eb4b7c5839f80dc9d47eddac917a50012aa4a079ee7e17d1a148448be`.

The first-parent diffs for #475 and #476 did not change the enrollment, Action Center or permissions handlers. These checks identify reproducible failures. They cannot establish the sequence in a specific staff member's browser.

## Invoice packaging

The active release allowlist already includes the invoice module. The candidate copies it byte for byte and versions the browser reference alongside enrollment and permission controls. The Netlify directory remains private. Local module imports resolved the production payment API and scheduled worker with all four changed shared dependencies. All six invoice and reversal calls in the browser matched registered routes. Ordinary PR previews retain their existing isolation. Supabase Edge Functions and database migrations require separate release steps.

## Repeatable tests

Run from the repository root.

```sh
node --test tests/program-enrollment-choices.cjs tests/production-client-lifecycle.cjs
node --test tests/release-338-assets.cjs
```

* Source lifecycle and enrollment tests passed 64 of 64.
* Release builder and private payment route tests passed 15 of 15.
* The two new permission-ordering tests failed on the saved public inputs. The patched release module passed all 28 enrollment tests on the same saved shell. Those 28 tests overlap the source suite.

No hosted account, payment processor or production database was used for this diagnosis. No deployment was performed.
