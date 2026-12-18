# Agreement Library acceptance candidate

## Where staff work

In the Staff Portal open **Billing & Agreements → Agreements → Agreement Library & Signatures**. With the existing finance view permission, staff can see the library and its requirements. The proposed editor checks the enrollment Owner or Admin role, completed onboarding and both finance view and manage permissions. It does not grant any permissions.

The existing **New Agreement** form published a generic template and then made a second, program-only insert. A failed insert could leave a published orphan. The enrollment picker requires a published client contract tied to the actual plan terms. The existing form lacked plan selection, a draft revision action and a way to attach an existing contract.

1. Choose **New Agreement** and select **Enrollment contract**. Enter approved wording, a key and a version. Include `{{client_name}}`, `{{program_name}}` and `{{appendix_a_plan_structure}}` in the intended places so the client, program and terms appear in the rendered copy. General agreements remain separate from enrollment.
2. Choose **Save draft**. To revise, use **Edit as new version**, provide a different version and save. Each save inserts a new draft. Prior versions, issued copies, signatures and acceptances remain unchanged.
3. Choose **Publish & attach** on a draft or **Attach to plan** on an unattached published contract. Review the read-only text, select the program, plan and currency, then check the confirmation. The editor identifies the earlier requirement if one will be superseded. The application cannot lift the existing publication hold.
4. Reopen the library and inspect the active requirement. **People → client record → Program & Next Steps → Prepare Agreement** remains the separate assignment step. Editing a template never contacts a client.

## Release boundaries

The forward file `20261215130454_staff_agreement_library.sql` installs three authenticated RPCs. It supplies no legal terms, releases no gate and maps no plan at install. The attachment function resolves plan and currency on the server, checks the content hash and prior requirement, rechecks the choice under lock, then publishes, supersedes the old requirement if applicable and attaches the new one in one transaction. Draft and attachment audits record actor, version and references without copying contract text. Stale direct browser writes to enrollment contracts and requirements are rejected.

An exact product price or a currency-qualified catalog rate is required. Existing interval-specific, ambiguous, complimentary and trial arrangements need their separate reviewed workflows. The editor refuses to replace terms for existing enrollments or when the historical backfill could reach a pending or active membership, including a sibling plan. Current access checks consult active requirements dynamically. Replacing those requirements without binding the previous version to the existing enrollment could change a signed client's access. Such plans require an approved version transition that preserves existing obligations. No automatic conversion or mass reassignment is included.

The current hosted portal contains additional cadence handling, complimentary offers, session guards and waiver controls absent from the checkout. To reproduce the candidate, use `node scripts/prepare-agreement-library.cjs LOCKED_STATIC_ROOT NEW_OVERLAY_DIR` on a complete matching snapshot. This outputs two overlay files and rejects changed inputs. Do not publish that directory alone. Reconcile any newer releases and review the installed triggers, catalog choices, permissions and billing interval schema before a separately authorized TEST rollout.

## Evidence and remaining work

- `npm run test:client-lifecycle` covers draft revisions, one submit, held options, confirmation, explicit predecessor, account reset and coach restrictions. Local Chromium (`node tests/agreement-library-browser.cjs NEW_OVERLAY_DIR`) exercised the overlay editor with fixture responses at 1440 × 1000 and 390 × 844, including library refresh, dialog width and page errors.
- `PGOPTIONS='-c timezone=UTC' npm run test:backend` uses an isolated PostgreSQL database. The added lifecycle tests cover the existing publication hold, direct browser write rejection, draft hash and plan changes, exact attachment, supersession, audit and retention of a previously signed copy. The recovered schema lacks some hosted interval-specific additions.
- **Hosted TEST and live use remain unproven.** A release owner must first authorize staging the reviewed migration and matching static overlay. Walk an authenticated Owner or Admin through draft, revision, review and attachment on an unused synthetic plan, check denial as a coach and client, verify correct plan-only assignment with email disabled and confirm the earlier signed copy and access remain unchanged. Preserve all production approvals and legal holds.
