# RVA • Hosted evidence still missing

**28 December 2026 CST · Draft #456 · H5, H7 and H10 BLOCKED**

DT’s accepted baseline is [37b7181](https://github.com/eaglevisiondigital/revitalizedacademy/commit/37b7181d1743768ef19bbf962835f19913063123). This review compares archived TEST evidence, held source files and preview metadata only. All three grades remain unchanged. No hosted action or permission is included.

| Item | Outside fact still missing | What the archive establishes |
|---|---|---|
| H5 | Seven distinct arrivals at the single designated TEST inbox with explicit #456 authorization, including a day 7 failure notice separate from the terminal notice | No inbox Message-ID for these events |
| H7 | Verified final settlement and the full original refundable CAD balance on one eligible unvoided TEST sale outside the protected six | The archived CA$3.00 sale was voided and has no refundable balance |
| H10 | A funded order and a durable, single credit on an isolated hosted TEST gift service | The archived catalog lacked a gift service. Neither of the offline invoice debits establishes funding |

## H5 · Designated inbox

**0 of 7 arrivals verified.** All seven branded #456 messages must be present in one designated TEST inbox. The archive supplies neither current authorization for a destination nor evidence of actual arrival. The December 26 archive at 16:32:19 UTC contained five cancelled jobs, one queued receipt and no message IDs. The original checkout receipts belong to different events.

| Expected inbox event | Archived evidence |
|---|---|
| Case A renewal receipt | No day 0 success job in this rehearsal |
| Case B initial decline | Automatic day 0 failure job cancelled |
| Case B day 3 decline | Automatic day 3 failure job cancelled |
| Case B day 7 decline | No separate day 7 failure job |
| Case B terminal past-due notice | Only day 7 job, cancelled |
| Case B staff resend | Resend tied to the day 0 decline, cancelled |
| Case B recovery receipt | Queued, linked to the invoice, no message ID |

The [outbox logic](../../scripts/staging/recovery/schema.sql#L422-L435) queues only `past_due` for a final decline. The held [delivery rules](../../scripts/staging/recovery/phase-a.sql#L508-L516) permit a failure notice in grace on day 0, day 3 or a manual retry. Day 7 has only the terminal slot. The unchanged SQL cannot establish two distinct day 7 arrivals, even with a designated inbox. Both SQL overlays remain uninstalled.

**Day 7 requires a separate failure email. The terminal past-due notice does not satisfy it.** The [message template](../../scripts/staging/recovery/mail.mjs#L36-L41) mentions the failed charge and the access pause in one terminal message. The [uniqueness rule](../../scripts/staging/recovery/schema.sql#L169-L173) distinguishes message kinds, but the queue creates no second failure event and the [available permissions](../../scripts/staging/recovery/phase-a.sql#L96-L101) include only `mail_terminal` for day 7. There is no `mail_day7` permission. A second copy, a staff resend or a manual decline cannot count as that event. This is a separate gap from authorization and delivery. Neither SQL overlay changed.

Every job needs a [signed event and independently reconciled CA$99 attempt](../../scripts/staging/recovery/phase-a.sql#L479-L494). The [staff resend](../../scripts/staging/recovery/phase-a.sql#L516-L520) also needs a completed staff action on that same earlier decline. Both [message permissions](../../scripts/staging/recovery/mail.mjs#L76-L99) must identify the same exercise, invoice, attempt, job and message kind.

The [unpaid notice check](../../scripts/staging/recovery/phase-a.sql#L508-L521) ties every notice to the current version 1 decline and the same UTC queue date. A later decline or version 2 recovery cannot retroactively supply evidence for a missed notice.

Four cancelled jobs and the queued recovery receipt correspond to five of the seven expected events. The fifth cancellation was a manual failure in slot 3, outside the seven. Neither the Case A receipt nor a distinct day 7 failure job appears in the rehearsal. This leaves **zero verified arrivals**. Each event needs one distinct inbox Message-ID, receipt time with time zone, sender, sole recipient, amount and matching invoice, attempt, job and message type. For declines, the evidence also lacks same-day receipt and the branded sign-in path.

**Distinguishing the two receipts.** The [receipt renderer](../../scripts/staging/recovery/mail.mjs#L18-L29) uses the same CA$99 renewal template for both cases and includes the due date. The [posting check](../../scripts/staging/recovery/phase-a.sql#L499-L506) distinguishes Case A’s day 0 payment from Case B’s recovery. The [transport request](../../scripts/staging/recovery/mail.mjs#L89-L109) uses the job ID for duplicate prevention. Matching subject lines, amounts or due dates alone cannot tie each arrival to its own posting. The evidence must connect each invoice and attempt to its own job, transport result and distinct inbox message.

The [sender and sole recipient](../../scripts/staging/recovery/mail.mjs#L56-L67) must match the complete approved settings. A newly named address alone does not establish a match. Under the [held eligibility rules](../../scripts/staging/recovery/phase-a.sql#L500-L521), a decline notice belongs to the current unpaid attempt on its UTC queue date. [Recovery cancels queued notices](../../scripts/staging/recovery/schema.sql#L409-L410). Each success receipt needs a linked CA$99 posting for the correct invoice, attempt and version 2 payment method.

**What counts as an arrival.** The [transport result](../../scripts/staging/recovery/mail.mjs#L106-L114) records an acknowledgement as `message_id`. Only independent inbox evidence supplies the RFC Message-ID and arrival time for that exact message. An [unresolved earlier release](../../scripts/staging/recovery/phase-a.sql#L463-L477) blocks later jobs in the exercise. An uncertain transport result establishes neither receipt nor permission to send again.

The earlier #350 destination is personal and carries no current #456 authorization. [G1 delivery and G2 inbox verification](recovery-test-20261226.md#L87-L88) remain separate holds. The archived jobs are unchanged.

## H7 · Refund

**Missing fact.** Independent final settlement of a specific eligible, unvoided TEST sale with the full original CAD amount still refundable. The necessary record links the final settlement event and timestamp to that sale, TEST account, original CAD amount and all prior reversals. An empty list of unsettled transactions cannot establish settlement of that sale.

The [recovery adapter](../../scripts/staging/recovery/gateway.mjs#L286-L310) can report `paid` while settlement is pending. Even a `complete` label can accompany a single sale action. Neither label proves final settlement without the matching settlement evidence.

The [reversal claim](../../supabase/migrations/20261203010000_nmi_payment_outcomes.sql#L200-L219) requires active `finance.manage` authority for the original contact, uses the full original amount and excludes an earlier reversal unless it failed. The [payment handler](../../netlify/functions/_shared/payments.mjs#L85-L97) uses the claimed amount. A positive partial remainder alone would therefore be insufficient. A [matched reversal event](../../supabase/migrations/20261203010000_nmi_payment_outcomes.sql#L244-L259) and corresponding ledger evidence are separate from settlement.

The [six protected originals](recovery-test-20261226.md#L21) remain excluded. The separate CA$3.00 void left CA$0.00 net. The [ledger](../../supabase/migrations/20261203010000_nmi_payment_outcomes.sql#L40-L57) records both a successful void and a successful refund as negative amounts. A zero net balance alone cannot establish which action occurred. Refund proof requires a matched refund event, a successful ledger entry with purpose `refund` linked to that reversal attempt, and the reconciled remaining balance. The archive contains neither an eligible settled original nor that refund evidence. The separate refund decision remains held.

## H10 · Gift cards

**Missing fact.** One funded hosted TEST gift order on an isolated gift service with a matching sale, signed funding event and exactly one stored-value credit. The [funding rules](gift-live.md#L15-L19) also require independent transaction confirmation and a single cash posting. No service was present in the archived TEST catalog. The [current issuance logic](../../netlify/functions/_shared/gift-live.mjs#L65-L76) can accept an independently confirmed pending sale. Issuance alone cannot prove final funding. Confirmation of a [completed sale](../../netlify/functions/_shared/gift-query.mjs#L130-L149) requires a matching successful settlement action. An order ID, generic transaction acknowledgement or an offline balance cannot establish that event. The [documented release](gift-live.md#L31-L33) is live-only and has no TEST fallback.

The existing [gift service](../../netlify/functions/_shared/gift-workflow.mjs#L23-L42) requires published production. The [gift event handler](../../netlify/functions/_shared/nmi-webhook.mjs#L89-L96) is restricted to live mode. Neither is an isolated TEST path. An [HTTP 202](../../netlify/functions/_shared/gift-workflow.mjs#L155-L167) records a pending review only. A Ready preview cannot establish funding, credit or delivery.

| Evidence for the same order | What remains unproven |
|---|---|
| Delivery | [Buyer receipt and recipient notice](gift-live.md#L7-L9) at two distinct, approved synthetic destinations. The [notice dispatcher](../../netlify/functions/_shared/gift-live.mjs#L160-L192) tracks acceptance separately by order and notice kind. Those records alone cannot establish either inbox arrival. |
| Redemption | Durable balance, invoice and ledger records after partial use and at zero. Each debit must fully cover its eligible one-time invoice without a second cash posting. |
| Controls | Denial of duplicate funding, duplicate redemption, wrong recipient and overspend. [Unspent eligibility and locking](gift-live.md#L25-L27) remain separate from refund approval. |

The [refund rule](../../netlify/functions/_shared/gift-live.mjs#L124-L137) requires a separate settled order whose full credit remains unspent. A frozen balance only reserves the card. The [refund notice conditions](../../netlify/functions/_shared/gift-live.mjs#L181-L186) also require a reversal linked to the original sale, its full negative amount and a voided card at zero. Reaching zero by redemption cannot establish a refund.

The [buyer and recipient](gift-live.md#L7-L9) must be distinct eligible accounts. A [duplicate event](gift-live.md#L15-L19) can finish an unclaimed notice. It cannot establish another funded order or justify a second credit.

The funding transaction, signed event, credit and invoice debits must reconcile to one order and currency. The hosted opening balance, both post-redemption balances and the corresponding ledger entries are missing.

The [CA$10.01 fixture](gift-live.md#L47) reconciled CA$10.00 and CA$0.01 debits with one cash posting. Those debits paid two invoices in full. They do not demonstrate split tender. The archived 24/24 database and 19/19 UI and workflow checks were offline only. H9 retains DT’s prior grade by number and grants no hosted gift credit.

## Evidence limits

This offline review checked eight retained file digests. Three archived TEST snapshots matched apart from the read time. The last snapshot was December 26 at 16:36:32 UTC. Six of eight first payments remain proven at CA$2,716.00 TEST. The CA$3.00 void remains net zero.

The [preview inventory](../../scripts/staging/recovery/check/preserved-456.json) covers 39 ordinary #456 deployments through `6b3257f04d8b1d51ad2cf6dd` and excludes five confirmed sibling previews. The [offline comparison](recovery-456-continuity.md#preview-history) covers the previous 38 pairs plus the separately preserved metadata for `37b7181`, totalling 117 Netlify checks and 78 commit statuses. Preview ownership supplies no delivery, settlement or gift funding event.

The local tests use synthetic reader responses. A local receipt represents only a nonbilling decision. It cannot count as a delivered renewal receipt. **Hosted cross-process enforcement, existing preview reader binding and complete deployment and reservation history remain unproven.** An unlisted build or abandoned reservation absent from every retained source cannot be detected by comparing those sources. Decisions 01–04, prerequisite B and Phase B remain held for David. No new transaction or delivery occurred.
