# V4 next steps for a non-client

## Staff path

1. In **Action Center**, open the Journey's report review. For a linked V4 assessment the panel shows the version. **Approve Report** checks the two Founder votes on that version. This is the staff delivery decision. It cannot create either Founder vote. Legacy PDF approval stays separate.
2. On the report delivery step, select email or text. The action includes the **Secure client journey link**. Choose **Assign** or **Do Now**. The action remains pending until completion. The existing email app or text composer handles the message.
3. Mark the action or its linked follow-up task complete. The database records the approved next steps on this transition. The recipient opens **Your Vitality Roadmap → Recommended next steps** on that exact Journey link.

The app records staff confirmation. It cannot confirm delivery by an email or SMS provider. Treat the link as a private credential. The existing composer saves the message body. The new receipt contains only the link ID, both votes and the approved steps.

## Which reviews qualify

The private importer uses `private.import_v4_journey_lead` for a **new** non-client original. It takes a fresh review UUID, the existing public report UUID from assessment completion, the contact, completed workflow and Journey UUIDs, a title and the V4 document. It checks the association in the database and creates the original in the existing Founder queue with member release held. The importer returns the original document hash. Existing review grants are managed separately. No browser or API role can call the importer or write the private tables.

Only assessment-first and coaching-application Journeys without client access or a member Roadmap qualify. Direct membership, proof cases, existing held reviews, PDFs and unlinked records never qualify through this import. There is no name match or automatic backfill. Only use the new import for a record authorized for non-client delivery. The draft does not activate a live importer, grant access or issue any real links.

## What the server saves

* `private.journey_lead_sources` binds the exact assessment, contact, Journey, public report and Founder review. A new Founder save updates the current version and clears a pending staff approval. An action prepared on an older version cannot complete. A later edit after delivery hides the old result while preserving the sent history. It does not resend the message or reopen a completed Journey.
* The server reads the latest saved document under the review lock. It requires settled review items and two different authorized actors with matching grant, seat, version, sequence and time in the review history. Only Justyn Oliver and Elle Sherwood count. Owner votes and test votes cannot substitute.
* The server extracts the numbered recommendations from the reviewed text. It ignores cached steps and checks the 12 headings, scores, review boundaries, limits of 1 to 3 actions per Driver and all 40 private days. It rejects copied daily actions, links, markup and private headings.
* The send workflow checks staff scope, current step, recipient, version and one exact message URL. It hashes the token and checks the link ID, creator, contact, Journey, expiry and active status. No browser-provided vote, identity or steps are accepted.
* On completion, `private.journey_lead_receipts` stores one immutable row per report and version. Its `approved_snapshot` contains `lead_preview`, `journey_link_id` and `founder_approvals`. The existing triggers advance the Journey and mark the report sent. A final read through `public.journey_lead_roadmap` must return those exact steps or the whole transaction rolls back. Manual status changes, skipped steps and replays cannot issue a second receipt.
* Only the service role can call the read function. The existing `journey-link` GET verifies the token and rechecks the recipient and current delivery. The only report fields returned are availability, Driver names and steps. A different link, a held or incomplete case, a newer version or a member record gets no report. The GET cannot sign a PDF or fetch the private plan. Member views use their separate store.

## Reproduce the synthetic proof

Use a clean checkout, Node 24, Python 3.11 or later, Playwright and Chrome or Chromium. Run `npm ci --ignore-scripts` first. Keep the evidence directory outside the checkout. The browser test binds only to 127.0.0.1.

```sh
export PRIVATE_EVIDENCE_DIR="$(mktemp -d)"
export JOURNEY_ACTION="$PRIVATE_EVIDENCE_DIR/fictional-action.json"
node --test tests/v4-journey-action.cjs
JOURNEY_SEND_RESULTS="$PRIVATE_EVIDENCE_DIR/send-proof.json" node --test tests/v4-journey-send.mjs
JOURNEY_RESULTS="$PRIVATE_EVIDENCE_DIR/server-proof.json" node --test tests/v4-journey-server.mjs
node --test tests/nmi-release-lock.cjs tests/release-338-assets.cjs
deno check --frozen --config=supabase/functions/deno.json supabase/functions/journey-link/index.ts
COMMIT_REF="$(git rev-parse HEAD)" node scripts/staging/v4-journey/build.mjs
node tests/v4-journey-local.mjs "$PRIVATE_EVIDENCE_DIR"
```

The UI test captures the versioned staff review, assigned email and **Do Now** text from Action Center. The send test replays those writes in disposable PostgreSQL. It imports a fictional original, saves two revisions and uses separate test identities to approve version 3 through the Founder queue function in both orders. It also checks that a version 3 approval cannot complete version 4. The seven Journey functions and triggers match the repository baseline. Staff sessions, permissions, link issuance, provider handoff and surrounding Journey data are simulated. No message is transmitted.

The default fixture uses the source generator from #454 and independently checks every fictional answer. To repeat the full offline test with the pinned 518-record edition, run `scripts/backend/v4_lead_example.py` as described in its help, choose `synthetic-non-client`, and export `JOURNEY_HELD` as the absolute path to the generated `held.json` before the tests. Only the known synthetic file hash is accepted. Keep the input and feedback files private.

The browser uses the real Journey reader on a completed synthetic send. It opens every Driver on desktop and mobile, checks every response and header, and tests requests for private files. The server test changes all 40 days, sends through the other channel and compares the full response bytes. Both responses must match the browser response. Commits marked `[skip netlify]` use this loopback proof in CI. Hosted checks require a separate authorized preview.
