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

Use Node 24 after `npm ci --ignore-scripts`. Set `PRIVATE_EVIDENCE_DIR` to a private working directory and `DRAFT_ORIGIN` to this isolated draft preview.

```sh
export JOURNEY_ACTION="$PRIVATE_EVIDENCE_DIR/fictional-action.json"
node --test tests/v4-journey-action.cjs
JOURNEY_SEND_RESULTS="$PRIVATE_EVIDENCE_DIR/send-proof.json" node --test tests/v4-journey-send.mjs
JOURNEY_RESULTS="$PRIVATE_EVIDENCE_DIR/server-proof.json" node --test tests/v4-journey-server.mjs
node --test tests/nmi-release-lock.cjs tests/release-338-assets.cjs
deno check --frozen --config=supabase/functions/deno.json supabase/functions/journey-link/index.ts
python3 -B tests/v4_journey_hosted.py "$DRAFT_ORIGIN" "$PRIVATE_EVIDENCE_DIR"
```

The UI test captures the actual Action Center insert with a fictional staff session and link issuer. The database test starts with no receipt, imports an original, saves two revisions and records two independent decisions through the queue function. The seven copied Journey functions and triggers are checked against the repository baseline. Email completion and SMS task completion run as separate trials. All database work uses disposable PostgreSQL. Staff identities, permissions, unrelated services and surrounding activity data are simulated.

The hosted preview accepts GET only. It runs the same review and send flow inside the fixture. The checks compare desktop and mobile responses against two separate sends with entirely different 40-day plans and the exact fictional steps from draft #452. No provider is contacted and no live credentials or private reports are needed.
