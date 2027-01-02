# ReVitalized Academy journey audit

## Replacement TEST and staff activation

**Result for DT · January 2, 2027.** Two new synthetic members finished active and signed in through hosted Auth. Each could read only their own membership with all six entitlements. **An actual processor transaction remains UNPROVEN.** The TEST walk used one simulated successful CAD 99 outcome and a separate staff-recorded payment correction. No charge was submitted. Neither the earlier outage nor the earlier local-only grades below describe the restored project. This update takes precedence for the hosted results. [Hosted evidence](docs/engineering/journey-audit-20270101/EVIDENCE.md#replacement-test-evidence)

The previous TEST reference was absent from the Eagle Vision organization list and the management lookup returned “Project not found.” That establishes unavailability to this organization. Deletion was not independently established. One replacement was provisioned with the approved monthly charge. The initial restore used main `33f9112` and the September 26 baseline. All 66 application migrations ran in filename order in three atomic batches. The project had 232 application tables, 209 views, eight private buckets, five programs and no public table without row-level security. Auth, contacts, payments and jobs were empty. On later main `f510abc` the application migration inputs are unchanged. Four separate environment-specific Office and mission scripts were outside this chain.

The main restore supplied three historical offers and no agreement templates. An isolated candidate layer added 19 journey migrations, reviewed billing routines, interval compatibility and TEST fixtures. Checks found eight Foundations prices, two Intensive prices, two coaching shells, 12 synthetic templates and 14 mappings. No customer records, real legal approvals, production credentials or dispatch workers were copied.

### Fresh members and first sign-in

| Leg | Grade | Hosted observation |
|---|---|---|
| 01 Synthetic fixture | PASS | One confirmed synthetic account and a single test-only monthly agreement. The publisher had no login. |
| 02 Enroll | PASS | One enrollment, no signed agreement, no active membership and no staff access. |
| 03 Sign | PASS | One verified signature against the rendered content. Membership stayed inactive. |
| 04 Record successful TEST outcome | PASS at the database | One simulated CAD 99 result and replay yielded one successful ledger entry, one active membership and a CAD 99 installment due one calendar month later. |
| Actual processor transaction | **UNPROVEN** | No verified end-to-end sandbox checkout for the new project. The historical payment preview lacks the Foundations checkout handler. Its isolated bindings and controlled recipient were not confirmed. No live transaction was attempted. |
| 05 Member access | PASS | Onboarding and membership agreed. One welcome was queued. |
| 06 First sign-in | PASS | Zero prior logins. Auth login and identity returned HTTP 200. The access view and onboarding RPC each returned HTTP 200 under that member's credentials. One own enrollment, full access and six entitlements. A fresh session followed the ledger event. |
| 07 Staff correction | PASS | Second member. Staff recorded and replayed a Square receipt before signature. The member signed. Staff reversed the credit and recorded a replacement. Two receipts and one reversal left CAD 99 credited, CAD 198 due and membership active. |
| 08 Member 2 first sign-in | PASS | Zero prior logins. The same four HTTP checks returned 200, with one own enrollment, six entitlements and full access. Both signatures and both active memberships persisted. |
| Credential removal | PASS | Each one-use Vault secret was removed immediately after that member's login. After each deletion the count was zero. A separate exact-name lookup verified both secrets absent. No staff grants remained. |
| 09 Close the temporary approval | PASS | No visible test contracts, active mappings or authorizations remain. Both signed records and both active membership rows remain. The ongoing access check also requires the agreement publication gate, so a new rehearsal needs a fresh synthetic approval. |

Enrollment and signing used application database functions under synthetic roles. First sign-in used the hosted password endpoint and actual member-authorized HTTP reads from inside TEST. These observations do not establish a browser walkthrough, email confirmation or delivered mail. Both welcome messages were queued with no attempts. No receipt reached an inbox. No production site settings, customer data or live payment were changed.

### Hosted matrix by plan and currency

Each cell names a case in the [execution ledger](docs/engineering/journey-audit-20270101/EVIDENCE.md#hosted-case-ledger). **S** means sign, **P** means record previously collected funds and **A** means grant early access or verify ordinary activation if the requirements are already met. PSA and PAS cover payment before signature. SPA and SAP cover signature before payment. ASP and APS start with access. The last column covers replacement of paper evidence, revised terms, installment changes and credits. The credit and balance refer to the initial signing threshold and the outstanding amount before corrections.

| Plan | Credit / due | Automatic or assigned start | ASP | APS | PAS | SAP | PSA | SPA | Edit |
|---|---:|---|---|---|---|---|---|---|---|
| Foundations monthly CAD | 99 / 198 | PASS F01 | PASS F02 | PASS F03 | PASS F04 | PASS F05 | PASS F06 | PASS F07 | PASS C01 |
| Foundations monthly USD | 99 / 198 | PASS F29 | PASS F30 | PASS F31 | PASS F32 | PASS F33 | PASS F34 | PASS F35 | PASS C05 |
| Foundations 3 months CAD | 267 / 0 | PASS F08 | PASS F09 | PASS F10 | PASS F11 | PASS F12 | PASS F13 | PASS F14 | PASS C02 |
| Foundations 3 months USD | 267 / 0 | PASS F36 | PASS F37 | PASS F38 | PASS F39 | PASS F40 | PASS F41 | PASS F42 | PASS C06 |
| Foundations 6 months CAD | 474 / 0 | PASS F15 | PASS F16 | PASS F17 | PASS F18 | PASS F19 | PASS F20 | PASS F21 | PASS C03 |
| Foundations 6 months USD | 474 / 0 | PASS F43 | PASS F44 | PASS F45 | PASS F46 | PASS F47 | PASS F48 | PASS F49 | PASS C07 |
| Foundations annual CAD | 828 / 0 | PASS F22 | PASS F23 | PASS F24 | PASS F25 | PASS F26 | PASS F27 | PASS F28 | PASS C04 |
| Foundations annual USD | 828 / 0 | PASS F50 | PASS F51 | PASS F52 | PASS F53 | PASS F54 | PASS F55 | PASS F56 | PASS C08 |
| Regular coaching† CAD | 400 / 800 | Assigned PASS A10 / A11 | PASS A12 | PASS A13 | PASS A14 | PASS A15 | PASS A16 | PASS A17 | PASS A18 |
| Regular coaching† USD | 400 / 800 | Assigned PASS A28 / A29 | PASS A30 | PASS A31 | PASS A32 | PASS A33 | PASS A34 | PASS A35 | PASS A36 |
| Intensive CAD | 10,000 / 20,000 | Assigned PASS A01 | PASS A03 | PASS A04 | PASS A05 | PASS A06 | PASS A07 | PASS A08 | PASS A09 |
| Intensive USD | 10,000 / 20,000 | Assigned PASS A19 | PASS A21 | PASS A22 | PASS A23 | PASS A24 | PASS A25 | PASS A26 | PASS A27 |

All eight self-service Foundations cases, 72 staff orders and 12 correction cases passed at the hosted database boundary. Each staff order also reversed and restored credit and verified access. The two assigned Intensive invoice cases checked signature, simulated settlement, replay and refund. A separate USD terminal check passed. The CAD-specific negative test correctly refused the USD-only terminal function. The USD example used a synthetic 1.441237 conversion for CAD 14,412.37 against USD 10,000. A current charge-day quote remains unverified.

† Regular coaching is staff-mediated. Its generic 400 and 800 values are fixture amounts. The assigned-start checks used full external receipts on two example programs in each market. No self-service or unattended coaching collection was demonstrated. The assigned Intensive path also starts with staff. For every row, an actual processor request, full browser path, delivered welcome and delivered receipt remain **UNPROVEN**. Real Foundations enrollments remain 0 of 4 observed. The first genuine guest intake and a production-ready meal template remain outside these synthetic results.

### Staff record on replacement TEST

**12/12 additional checks passed** in a separate rollback-only run. The authorized staff role read an existing 101-message synthetic thread in two pages. A retried reply was saved once. After reassignment, the new coach retained the thread, the directory showed one primary, and a client-directed task stayed with the member. A deliberately stale membership and conflicting routing assignment did not override the active primary. This supports using the active assignment for the header and editor. [Results M01–M12](docs/engineering/journey-audit-20270101/EVIDENCE.md#staff-messages-and-primary-coach)

The primary-coach change [#496](https://github.com/eaglevisiondigital/revitalizedacademy/pull/496) was rebased to `1546932` on `f510abc`. The assignment-trigger fix is [#498](https://github.com/eaglevisiondigital/revitalizedacademy/pull/498). The portal cache fix is a single draft, #516 at `685ae01`. The duplicate draft #533 was closed without merging.

### Fixes, incident and release status

- [#499](https://github.com/eaglevisiondigital/revitalizedacademy/pull/499) replaces [#480](https://github.com/eaglevisiondigital/revitalizedacademy/pull/480) and remains first in the release order. The accepted 13-case rollback check passed once. The isolated dispatch check used a simulated mailbox with manual ticks. The installed signed-account issuer rejected the isolated origin. A fixture supplied the invitations for the two subsequent claim checks. The real invitation transport, timed delivery and processor leg are still unproven. Releasing this path also requires verified target mappings and the matching database, portal and Edge components. No merge or production release took place.
- [#501](https://github.com/eaglevisiondigital/revitalizedacademy/pull/501) and [#510](https://github.com/eaglevisiondigital/revitalizedacademy/pull/510) failed because of branch-specific missing dependencies. Hosted TEST was not part of those jobs. [#501](https://github.com/eaglevisiondigital/revitalizedacademy/pull/501) now handles the journal before [#499](https://github.com/eaglevisiondigital/revitalizedacademy/pull/499) installs it. [#510](https://github.com/eaglevisiondigital/revitalizedacademy/pull/510) verifies partial rollout prerequisites and includes the held paths before the signup fixture is available. The corrected heads `0b79744` and `ceb305a` passed push and pull-request gates.
- [#491](https://github.com/eaglevisiondigital/revitalizedacademy/pull/491) was rebased again after main moved. Its new head is `9df1c9a`. [#499](https://github.com/eaglevisiondigital/revitalizedacademy/pull/499) is `9b9344b` with the original eight migration files unchanged. Both target `f510abc` directly. GitHub reported both mergeable with green checks. Local [#499](https://github.com/eaglevisiondigital/revitalizedacademy/pull/499) passed 537 main tests and 709 backend tests. [#491](https://github.com/eaglevisiondigital/revitalizedacademy/pull/491) passed 80 combined checks and an isolated transcript test. A separate locked-deployment check was unavailable.
- [#525](https://github.com/eaglevisiondigital/revitalizedacademy/pull/525) fixes owner agreement selection when the saved interval was missing from the reader. [#526](https://github.com/eaglevisiondigital/revitalizedacademy/pull/526) corrects the enrollment TEST project binding. [#516](https://github.com/eaglevisiondigital/revitalizedacademy/pull/516) corrects the staff portal cache digest. Each is a direct draft into main. The bulk environment request was denied. It returned no variables. No production settings changed.
- [#532](https://github.com/eaglevisiondigital/revitalizedacademy/pull/532) prevents an unsafe recommendation to request another payment when Finance can already see an invoice payment. The correct action is to match the receipt, invoice, agreement and existing credits. A same-contact invoice alone does not establish an enrollment credit. Seven synthetic database and display checks distinguished a matched signing payment from an unrelated invoice. An actual settlement was reported externally. **The live application match, current Messages panel and current primary-coach display remain UNPROVEN.** No authenticated production staff record was available. No speculative credit, coach reassignment or second collection was made.

---

## Original January 1 audit

The remainder preserves the initial local findings, older PR heads and the original TEST outage for comparison. The replacement TEST grades and more recent heads above supersede those historical entries.

**January 1, 2027 · For DT review · Hold publication**

The integrated local candidate took all **eight Foundations price and currency combinations** from verified signup to paid access without staff intervention in the transaction. All **72 combinations of staff order, offer and currency** reconciled twice, once with a portal signature and once with external paper evidence. All **12 correction cases** passed. These results come from isolated databases and simulated external services. **Hosted TEST is UNPROVEN across the matrix. Live Foundations verification remains 0 of 4 offers.** No charge, production form submission, production SQL, data repair, email to a customer, merge to main or deployment was performed.

**Open client incident.** DT reported an approved signing payment showing pending, Messages failing and a conflicting coach on one client record. Do not request a second payment. The December 31 assignment evidence supports the primary recorded in the database. The current live assignment, specific failed request and transaction match remain unverified. [Findings and safe next steps](#client-record-incident).

**Review package.** [26 separate draft PRs](#pull-requests) are open for grading. 25 target `main` directly. #493 is the single authorized exception on #492. #499 replaces the older conflicting #480. Review one implementation of that work. DT accepted the audit and held publication. This custody copy omits personal names and includes the run ledger in the evidence file. The local audit harnesses are outside this documentation-only PR.

## How to read the grades

**PASS** means the named check succeeded at the layer indicated. **FAIL** means an observed defect or unmet requirement. **UNPROVEN** means the evidence cannot establish the result. A PASS for a simulated payment, queue row or local receiver does not establish settlement or inbox delivery. The evidence links in the first column of each table go to individual assertions and observed values. [Local test commands and counts](#verification-ledger) describe the scope of each run.

- **H** applies individually to every hosted stage of every row, including all six manual orders and post-payment edits. RVA TEST could not establish a session or read the database. At approximately 14:40 UTC the project lookup returned “Project not found” and `SELECT 1` timed out. Around 14:44 Auth health and settings returned HTTP 522 after 19.807 and 19.902 seconds. A repeat at 19:05 UTC returned Auth health 522 after 20.075 seconds, the same project error and a SQL connection timeout. A final lookup at 21:13 UTC still returned “Project not found.” The final read-only SQL probe returned “Connection terminated due to connection timeout.” The cause of the outage is unknown.
- **L** applies to real enrollment, actual approved legal copy, real payment, activation and downstream delivery in the deployed product. No authorized production write or synthetic payer was permitted. A verified real enrollment and its correlated records are required.
- **D** applies to welcome delivery and customer receipt issuance on both paths in every currency. No hosted flow could be established for dispatch and recipient confirmation. Local mail uses test recipients and simulated transport. For staff-recorded external money, a stored receipt records the prior collection. A new customer-facing receipt has not been demonstrated.
- **M** means a staff handoff is required. Regular coaching is staff-mediated by design. The Intensive signing invoice requires an assigned agreement and staff confirmation of collection terms. The customer can continue from an invitation. A standalone automated purchase for these plans is UNPROVEN. No unsupervised entry was found in the tested flows.

## Automated path

Local columns cover the actual application code with fixture identities, contracts and settlement events. “Start” for regular coaching and Intensive grades the **invited** signup and claim. “Payment” grades the specific evidence named. “Welcome” grades the queued email. “Receipt” grades the local receipt worker. The last three columns separately grade delivery, hosted behavior and live proof. A successful screen alone never counted as payment.

| Offer and evidence | Start | Present and sign | Payment | Activate | Welcome queued | Receipt in local mailbox | Welcome delivered / real receipt | TEST | Live |
|---|---|---|---|---|---|---|---|---|---|
| [Foundations monthly 99 CAD](docs/engineering/journey-audit-20270101/EVIDENCE.md#f1-cad) | PASS | PASS | PASS sale | PASS | PASS | PASS³ | UNPROVEN D | UNPROVEN H | UNPROVEN L |
| [Foundations monthly 99 USD](docs/engineering/journey-audit-20270101/EVIDENCE.md#f1-usd) | PASS | PASS | PASS sale | PASS | PASS | PASS³ | UNPROVEN D | UNPROVEN H | UNPROVEN L |
| [Foundations 3 mo 267 CAD](docs/engineering/journey-audit-20270101/EVIDENCE.md#f3-cad) | PASS | PASS | PASS sale | PASS | PASS | PASS³ | UNPROVEN D | UNPROVEN H | UNPROVEN L |
| [Foundations 3 mo 267 USD](docs/engineering/journey-audit-20270101/EVIDENCE.md#f3-usd) | PASS | PASS | PASS sale | PASS | PASS | PASS³ | UNPROVEN D | UNPROVEN H | UNPROVEN L |
| [Foundations 6 mo 474 CAD](docs/engineering/journey-audit-20270101/EVIDENCE.md#f6-cad) | PASS | PASS | PASS sale | PASS | PASS | PASS³ | UNPROVEN D | UNPROVEN H | UNPROVEN L |
| [Foundations 6 mo 474 USD](docs/engineering/journey-audit-20270101/EVIDENCE.md#f6-usd) | PASS | PASS | PASS sale | PASS | PASS | PASS³ | UNPROVEN D | UNPROVEN H | UNPROVEN L |
| [Foundations 12 mo 828 CAD](docs/engineering/journey-audit-20270101/EVIDENCE.md#f12-cad) | PASS | PASS | PASS sale | PASS | PASS | PASS³ | UNPROVEN D | UNPROVEN H | UNPROVEN L |
| [Foundations 12 mo 828 USD](docs/engineering/journey-audit-20270101/EVIDENCE.md#f12-usd) | PASS | PASS | PASS sale | PASS | PASS | PASS³ | UNPROVEN D | UNPROVEN H | UNPROVEN L |
| [Regular coaching CAD](docs/engineering/journey-audit-20270101/EVIDENCE.md#rc-cad) | PASS invite · M | PASS | PASS recorded¹ | PASS | PASS | UNPROVEN D | UNPROVEN D | UNPROVEN H | UNPROVEN L |
| [Regular coaching USD](docs/engineering/journey-audit-20270101/EVIDENCE.md#rc-usd) | PASS invite · M | PASS | PASS recorded¹ | PASS | PASS | UNPROVEN D | UNPROVEN D | UNPROVEN H | UNPROVEN L |
| [Intensive 30,000 CAD](docs/engineering/journey-audit-20270101/EVIDENCE.md#in-cad) | PASS invite · M | PASS | PASS invoice² | PASS | PASS | UNPROVEN D | UNPROVEN D | UNPROVEN H | UNPROVEN L |
| [Intensive 30,000 USD](docs/engineering/journey-audit-20270101/EVIDENCE.md#in-usd) | PASS invite · M | PASS | PASS invoice² | PASS | PASS | UNPROVEN D | UNPROVEN D | UNPROVEN H | UNPROVEN L |

¹ For regular coaching, two sample assigned programs completed the browser journey with a replayed external payment record. **UNPROVEN M** for automatic collection on that same enrollment. The independent coaching receipt worker passed a synthetic membership sale and renewal. These are different transactions. The generic staff schedule below is a separate deposit test.

² For Intensive, a simulated NMI invoice sale, replay and refund ran in each currency. A separate USD contract test recorded a terminal payment. **UNPROVEN** for real charge-day conversion and for a self-initiated contract without staff preparation. The signing runs did not demonstrate an eligible receipt webhook or delivery. The invoice itself is not proof of receipt.

³ For each Foundations offer, the self-service test asserted one queued welcome after activation and none at signup or signature. A separate signed request without a linked invoice proved receipt issuance. The synchronous outcome produced zero receipts. A matching signed event produced one receipt addressed to the fixture payer in the selected currency and amount. Replays before and after worker processing gave one acknowledgment. The same check verified access and one queued welcome. This provides local evidence for both steps on matching terms, without claiming one continuous network session or a real inbox. [Receipt assertions](https://github.com/eaglevisiondigital/revitalizedacademy/blob/f1ae1854f404fe2a48b706b36e5289235c1739c5/tests/backend/nmi-receipt-outbox.test.cjs#L484)

### Foundations terms and handoff

| Charge per period in CAD or USD | Minimum | First two renewal offsets | CAD | USD |
|---|---:|---|---|---|
| 99 monthly | 297 over three months | 1 and 2 months | PASS | PASS |
| 267 every three months | 267 | 3 and 6 months | PASS | PASS |
| 474 every six months | 474 | 6 and 12 months | PASS | PASS |
| 828 annually | 828 | 12 and 24 months | PASS | PASS |

Each first-step selection reached signup. A verified primary adult could start without an invitation, check the amount, currency and period, and sign the displayed copy. Unsigned checkout failed. Signing alone kept paid access closed. After the two consents, the local handler processed a simulated sale. Replay left one activation, one acceptance, one ledger entry, the correct net paid amount and one active membership. The browser used synthetic confirmation and in-process transport. The database enforced the account, approval and agreement checks. [Signup assertions](https://github.com/eaglevisiondigital/revitalizedacademy/blob/04e5fd35fbdced92ac503c3860849bd5b5d88580/tests/backend/foundations-signup.test.cjs) · [Browser results](docs/engineering/journey-audit-20270101/EVIDENCE.md#browser-reruns)

A separate owner grant opened access before either obligation. The signed member could still pay. A partial credit blocked reissuing the original amount. After rolling back that test credit, payment retired the exception and ordinary access remained. New requests anchor renewals to the original UTC date and signed interval. **UNPROVEN** for existing due dates, which require review before release.

**PASS** for retiring the old $89 rate from tested new offers, quotes, link recovery and payment attempts. The staff catalog and both checkout markets were included. The $297 monthly minimum is distinct from the quarterly price of $267. **UNPROVEN** for the deployed catalog, saved links and existing subscription schedules. The historical source and immutable financial records still contain old amounts. No change was made to settled evidence or cancellation access. A literal purge of every historical occurrence would conflict with accurate records. [Scope of the retirement](https://github.com/eaglevisiondigital/revitalizedacademy/blob/df641d58de41cf93a0fcd980b957030654765957/docs/engineering/foundations-retired-rate.md)

**Release prerequisites.** All eight combinations require matching published agreements and standing authorization for each exact price and template version. No approvals were created. Reconcile the [market](https://github.com/eaglevisiondigital/revitalizedacademy/blob/8d359360ebecae623620143a5985b8537544e0e0/docs/engineering/foundations-markets.md), [renewal](https://github.com/eaglevisiondigital/revitalizedacademy/blob/125679712476b77626facc70015c6a6bc4d66de6/docs/engineering/foundations-renewals.md) and [signup](https://github.com/eaglevisiondigital/revitalizedacademy/blob/04e5fd35fbdced92ac503c3860849bd5b5d88580/docs/engineering/foundations-signup.md) scripts with installed routines. Include the agreement terms migration before signup. Test email confirmation and its return route on the locked release. The verified adult path has no per-enrollment staff step once the offers have standing approval. Held regions, unverified accounts, conflicting contacts, existing enrollments, guardians and additional signers retain independent checks.

## Staff path

**S** signs a prepared agreement with its current rendered hash in the first run and records synthetic evidence of an external original in the second. **P** records a synthetic external receipt identified as Square. **A** grants access while an obligation is outstanding. In orders ending with A, activation follows from the completed prerequisites and is checked without a redundant grant. Each PASS in the six order columns covers both the portal and external-original runs. The next column verifies balance agreement in the member account and onboarding after a payment and reversal. The amount pair is credited / outstanding in contract currency. [Order tests](https://github.com/eaglevisiondigital/revitalizedacademy/blob/ebcbf8cd047268ef058bda64d31707526e94b83d/tests/backend/enrollment-order.test.cjs) · [Balance tests](https://github.com/eaglevisiondigital/revitalizedacademy/blob/91766a0cf0840346ee9f12325acc083d7ef378a6/tests/backend/enrollment-billing.test.cjs)

| Offer and evidence | Credit / due | ASP | APS | PAS | SAP | PSA | SPA | Balances | TEST | Live |
|---|---:|---|---|---|---|---|---|---|---|---|
| [Foundations monthly 99 CAD](docs/engineering/journey-audit-20270101/EVIDENCE.md#f1-cad) | 99 / 198 | PASS | PASS | PASS | PASS | PASS | PASS | PASS | UNPROVEN H | UNPROVEN L |
| [Foundations monthly 99 USD](docs/engineering/journey-audit-20270101/EVIDENCE.md#f1-usd) | 99 / 198 | PASS | PASS | PASS | PASS | PASS | PASS | PASS | UNPROVEN H | UNPROVEN L |
| [Foundations 3 mo 267 CAD](docs/engineering/journey-audit-20270101/EVIDENCE.md#f3-cad) | 267 / 0 | PASS | PASS | PASS | PASS | PASS | PASS | PASS | UNPROVEN H | UNPROVEN L |
| [Foundations 3 mo 267 USD](docs/engineering/journey-audit-20270101/EVIDENCE.md#f3-usd) | 267 / 0 | PASS | PASS | PASS | PASS | PASS | PASS | PASS | UNPROVEN H | UNPROVEN L |
| [Foundations 6 mo 474 CAD](docs/engineering/journey-audit-20270101/EVIDENCE.md#f6-cad) | 474 / 0 | PASS | PASS | PASS | PASS | PASS | PASS | PASS | UNPROVEN H | UNPROVEN L |
| [Foundations 6 mo 474 USD](docs/engineering/journey-audit-20270101/EVIDENCE.md#f6-usd) | 474 / 0 | PASS | PASS | PASS | PASS | PASS | PASS | PASS | UNPROVEN H | UNPROVEN L |
| [Foundations 12 mo 828 CAD](docs/engineering/journey-audit-20270101/EVIDENCE.md#f12-cad) | 828 / 0 | PASS | PASS | PASS | PASS | PASS | PASS | PASS | UNPROVEN H | UNPROVEN L |
| [Foundations 12 mo 828 USD](docs/engineering/journey-audit-20270101/EVIDENCE.md#f12-usd) | 828 / 0 | PASS | PASS | PASS | PASS | PASS | PASS | PASS | UNPROVEN H | UNPROVEN L |
| [Regular coaching CAD](docs/engineering/journey-audit-20270101/EVIDENCE.md#rc-cad) | 400 / 800 | PASS | PASS | PASS | PASS | PASS | PASS | PASS | UNPROVEN H | UNPROVEN L |
| [Regular coaching USD](docs/engineering/journey-audit-20270101/EVIDENCE.md#rc-usd) | 400 / 800 | PASS | PASS | PASS | PASS | PASS | PASS | PASS | UNPROVEN H | UNPROVEN L |
| [Intensive 30,000 CAD](docs/engineering/journey-audit-20270101/EVIDENCE.md#in-cad) | 10,000 / 20,000 | PASS | PASS | PASS | PASS | PASS | PASS | PASS | UNPROVEN H | UNPROVEN L |
| [Intensive 30,000 USD](docs/engineering/journey-audit-20270101/EVIDENCE.md#in-usd) | 10,000 / 20,000 | PASS | PASS | PASS | PASS | PASS | PASS | PASS | UNPROVEN H | UNPROVEN L |

The monthly balance is the remaining minimum. The regular coaching deposit and balance are **fixture figures only**. No coaching price is proposed. Both runs used a verified, linked adult. The first run began with a prepared agreement. Each transition checked enrollment, membership, account linkage, the member access decision and `my_app_access`. The first run required one portal acceptance. Both required retirement of any early-access exception and matching Square and balance amounts. Reversing and restoring credit closed and reopened access. A separate paid, unclaimed enrollment became ready, then active only upon verified claim. [Additional signing and recovery observations](docs/engineering/journey-audit-20270101/EVIDENCE.md#signing-and-recovery)

**PASS** for all 72 additional [external-original cases](docs/engineering/journey-audit-20270101/EVIDENCE.md#local-run-ledger). Every case started with the selected enrollment before any portal contract was prepared. Staff could begin with a payment, access grant or paper evidence. All six orders preserved any unissued copies, created zero digital acceptances and reconciled the same balance and access after reversal and restoration. Both sets of 72 ran at the database boundary. The portal controls were tested separately. **UNPROVEN** for exercising all 72 through a hosted UI or with every household or multi-signer combination.

A scoped owner or administrator can grant or revoke early access for a verified claimed adult. The grant creates no payment or signature. Unverified, mismatched, restricted and additional-signer cases remain gated. NMI is the only processor for new payments. Square identifies previously collected funds. Local staff tests establish a recorded receipt, with no collection or new email implied. Linked CAD Foundations invoices issued one simulated paid receipt at each of the four tiers and classified a later renewal separately. **UNPROVEN** for an equivalent linked USD invoice in that suite, for automatic production dispatch and for customer delivery on every manual row (D).

## Corrections

| Offer and evidence | Offset / restore payment | Withdraw / replace paper signature | Credit | Revise price / schedule | Recheck access | TEST | Live |
|---|---|---|---|---|---|---|---|
| [Foundations monthly 99 CAD](docs/engineering/journey-audit-20270101/EVIDENCE.md#f1-cad) | PASS | PASS | PASS | PASS | PASS | UNPROVEN H | UNPROVEN L |
| [Foundations monthly 99 USD](docs/engineering/journey-audit-20270101/EVIDENCE.md#f1-usd) | PASS | PASS | PASS | PASS | PASS | UNPROVEN H | UNPROVEN L |
| [Foundations 3 mo 267 CAD](docs/engineering/journey-audit-20270101/EVIDENCE.md#f3-cad) | PASS | PASS | PASS | PASS | PASS | UNPROVEN H | UNPROVEN L |
| [Foundations 3 mo 267 USD](docs/engineering/journey-audit-20270101/EVIDENCE.md#f3-usd) | PASS | PASS | PASS | PASS | PASS | UNPROVEN H | UNPROVEN L |
| [Foundations 6 mo 474 CAD](docs/engineering/journey-audit-20270101/EVIDENCE.md#f6-cad) | PASS | PASS | PASS | PASS | PASS | UNPROVEN H | UNPROVEN L |
| [Foundations 6 mo 474 USD](docs/engineering/journey-audit-20270101/EVIDENCE.md#f6-usd) | PASS | PASS | PASS | PASS | PASS | UNPROVEN H | UNPROVEN L |
| [Foundations 12 mo 828 CAD](docs/engineering/journey-audit-20270101/EVIDENCE.md#f12-cad) | PASS | PASS | PASS | PASS | PASS | UNPROVEN H | UNPROVEN L |
| [Foundations 12 mo 828 USD](docs/engineering/journey-audit-20270101/EVIDENCE.md#f12-usd) | PASS | PASS | PASS | PASS | PASS | UNPROVEN H | UNPROVEN L |
| [Regular coaching CAD](docs/engineering/journey-audit-20270101/EVIDENCE.md#rc-cad) | PASS | PASS | PASS | PASS | PASS | UNPROVEN H | UNPROVEN L |
| [Regular coaching USD](docs/engineering/journey-audit-20270101/EVIDENCE.md#rc-usd) | PASS | PASS | PASS | PASS | PASS | UNPROVEN H | UNPROVEN L |
| [Intensive 30,000 CAD](docs/engineering/journey-audit-20270101/EVIDENCE.md#in-cad) | PASS | PASS | PASS | PASS | PASS | UNPROVEN H | UNPROVEN L |
| [Intensive 30,000 USD](docs/engineering/journey-audit-20270101/EVIDENCE.md#in-usd) | PASS | PASS | PASS | PASS | PASS | UNPROVEN H | UNPROVEN L |

For each row, staff recorded payment and paper evidence, withdrew that evidence, retried, replaced it, revised the total and installments, then credited the balance. Withdrawal closed access and replacement reopened it. The original evidence and agreement hash remained available. Separate tests rejected cross-enrollment changes, stale revisions and a new legacy installment against a settled coaching balance. Replaying the original receipt stayed safe. [Correction tests](https://github.com/eaglevisiondigital/revitalizedacademy/blob/6bc0a7e61290d375d381f96e79cfdc7a81dbe7ba/tests/backend/enrollment-signature-correction.test.cjs) · [Adjusted receipts](https://github.com/eaglevisiondigital/revitalizedacademy/blob/f3e8388973a6d8d218204fa8fc3b6e41c4770cb9/tests/backend/enrollment-adjusted-receipts.test.cjs)

**Limits applying to all 12 rows.** Staff can record a reasoned compensating entry with actor and time. It changes the effective balance without initiating a refund. Paper and power-of-attorney evidence are distinct from a signed portal copy. **FAIL for literal in-place changes to a portal acceptance or processor transaction** if those are required. These remain immutable. The tests explicitly reject withdrawing a portal signature through the paper control. A disputed digital signature needs document review and an approved supersession procedure. **UNPROVEN** for an end-to-end digital replacement on an already activated account. Existing processor subscriptions need independent reconciliation before changing obligations.

## Client record incident

### Signing payment

**FAIL as reported in production. PASS locally for matched receipts. UNPROVEN for the client’s actual transaction and restored access.** The approved signing charge and pending display come from DT’s report. I could not verify a live transaction, its current settlement or its link to the enrollment. The application needs a matching, unreversed ledger credit before it can display the approval as paid.

The local failures were reproducible without customer data. A signed and externally paid enrollment needed a path from verified receipt to credit, activation and account claim. Staff, onboarding and Billing could also show different versions of the balance. #499 integrates recorded signing payments, #501 aligns the staff and onboarding readers, and #504 reads credits directly for the verified member. #505 blocks a stale installment after settlement. The recovered local schema lacks `get_my_member_billing`. The legacy history UI was simulated. The new balance reader ran on PostgreSQL. [Ledger and recovery evidence](docs/engineering/journey-audit-20270101/EVIDENCE.md#signing-and-recovery)

**Next authorized production check.** Keep collection on hold. Have a finance operator match the original transaction reference, amount, currency, date and current settlement or reversal to the correct signed enrollment, invoice, payer, ledger and any existing manual credit. If a valid credit already exists, repair the link or reader and avoid a second credit. If missing, reconcile the verified payment once through the audited path after duplicate checks. Verify the signed copy, claim, activation, paid access and the same net amount and balance on all three screens. Reopen the record to confirm persistence. This work did not change the client’s account.

### Messages

**FAIL as observed by DT** with “Failed to load messages. Please try again.” **PASS locally on an actual client drawer with synthetic data. UNPROVEN for the precise live trigger.** That exact text was absent from the inspected source and publicly served portal scripts. No authenticated trace identified which request or panel failed. The record has two message surfaces.

- Contact history could disappear when optional template, composer or video reads rejected together. A late response could also populate a different record. [#491](https://github.com/eaglevisiondigital/revitalizedacademy/pull/491) isolates those reads, keeps readable history visible and checks the active session and contact before rendering.
- The coaching panel depended on an inbox preview that could be truncated or unavailable. It now resolves the selected contact’s active coach-client conversation with existing row-level access, reads transcript pages in order and offers a retry for a read failure. No grants were widened. The absence of an active thread has a separate explanation.

In [the recorded browser run](docs/engineering/journey-audit-20270101/EVIDENCE.md#staff-record), Chromium opened the real drawer with `portal.js` and five portal modules. An assigned-scope coach saw **105 messages in order** across pages of 100 and 5 and **two contact-history entries** newest first. Markup stayed literal. Closing the drawer cleared both lists. A different authenticated account saw zero selected records. A paid member’s reply appeared and an unpaid account could not post. The two offline cases used authenticated SQL roles with row-level security, a synthetic session and a read adapter. Browser requests were blocked. The separate UI tests forced optional read failures, retry and navigation while requests were outstanding. [Local harness commands](docs/engineering/journey-audit-20270101/EVIDENCE.md#reproduction)

To close the live incident, capture the build, panel, relation or function name, status and redacted error code during an authorized read. Verify both lists on the affected record after release. No transcript, credentials or customer message should be copied into an issue. The separate #521 retry repair affects a legacy member bundle and cannot establish the cause of this staff read error.

### Primary coach

**Best-supported answer — the active primary recorded on December 31.** DT’s database observation of the active primary assignment is stronger evidence than the January 1 conflicting coach label. The source of truth is the contact’s `client_coach_assignments` row with `role = primary` and `status = active`, projected through `admin_client_coaching_summary`. CRM ownership (`contacts.assigned_to`) and the membership’s stored coach (`client_memberships.assigned_coach_id`) can diverge from that assignment. Neither proves who currently coaches the client. **FAIL** for the reported disagreement. **UNPROVEN** for any reassignment since December 31 and the exact origin of that label on that build.

**PASS locally.** [#496](https://github.com/eaglevisiondigital/revitalizedacademy/pull/496) uses the active primary for both coach labels and the editor, keeping the CRM owner separate. With two stale fields pointing to the owner, the drawer showed the primary twice and selected the primary in Manage Coaching. A failed read does not substitute the owner. No live assignment was changed. An authorized operator should confirm the current primary and its effective history before contemplating reassignment.

There was also a distinct assignment defect. An update tried to route an open client-directed task to the new staff assignee, violated `follow_up_tasks_desk_recipient` and rolled back the coach change. [#498](https://github.com/eaglevisiondigital/revitalizedacademy/pull/498) preserves `desk_client` recipients while ordinary follow-ups move. [The database regression](https://github.com/eaglevisiondigital/revitalizedacademy/blob/74fe46f3fe983f54a9c779ae2dc034eb4308260a/tests/backend/coaching-review.sql#L182) verifies the primary and both tasks. **UNPROVEN** whether this ever happened on the client’s record.

## Agreement, collection and activation checks

**#476 — PASS locally.** [The Chromium journey](https://github.com/eaglevisiondigital/revitalizedacademy/blob/c71393a566cfca2d4be4be530265456e5ba79085/tests/backend/agreement-journey-browser.cjs) ran 16 walks across CAD and USD. These cover the four Foundations choices, two regular coaching examples (`vitality-accelerator` and `total-wellness-6`), Intensive and the separate Intensive R2 signing pair. The application claimed the invitation, presented the agreement, blocked incomplete acceptance, signed the exact rendered hash once and reloaded the current state. Signature alone left access closed and created no welcome. CAD and USD text compared exactly after substituting the currency code. Assertions checked amount, minimum, duration and the R2 signing split. #495 fixes stale terms and incorrect monthly labels. Auth, mail, legal templates and mapping data were fixtures. **UNPROVEN H/L** for the deployed confirmation route, every published legal version, all custom agreements and the production signature flow.

**Intensive — PASS locally.** The contract is 30,000 in either currency, billed once for 12 months. The signing obligation is 10,000, leaving 20,000. CAD used par. For the simulated USD contract, 10,000 × 1.441237 gave **CAD 14,412.37** collected and **USD 10,000** credited. The signed invoice and terminal examples rejected duplicates. A simulated refund closed access. The quote requires a staff-confirmed source and date and is rechecked against the Toronto day before collection, including a rollover during processing. No live rate was obtained. **UNPROVEN H/L** for the day’s actual source, amount and settlement. Staff manage the balance with a schedule and verified receipts. The signing invoice cannot collect the full contract or automatically collect the remaining 20,000.

**Coaching access — PASS locally.** #492 corrects what the annual comparison promises. #500 fills missing dashboard, nutrition, workouts, tracking, biometrics and habits benefits while preserving exclusions and custom limits. Authenticated access checks covered both coaching families, suspension and restoration. Entitlement does not populate a meal or workout assignment. **UNPROVEN H/L** for every feature on a deployed account and for migrated exceptions.

### #480 checkpoints

[Original #480](https://github.com/eaglevisiondigital/revitalizedacademy/pull/480) remains a draft. It conflicted with subsequent checkout work. [#499](https://github.com/eaglevisiondigital/revitalizedacademy/pull/499) is the direct-to-main replacement integrating #481 and #482, including the handler dependency that caused a valid invoice to return 503 and the stale FX check. The table grades that integrated behavior together with the related PRs. It does not certify #480 in isolation. [Earlier December 31 evidence](https://github.com/eaglevisiondigital/revitalizedacademy/blob/50b2247476413ff3202c0d4ac11f4993b69f70b8/docs/engineering/enrollment-collection.md) predates the final overrides. A prior hosted rollback or scheduler tick cannot establish this release’s results.

| Checkpoint | Local result | Hosted TEST result and exact blocker |
|---|---|---|
| Open Client Enrollment on the selected record | PASS. Both entry controls survived delayed permission checks. A failed read could retry without writing defaults. | UNPROVEN H. Auth 522 prevented the staff session. |
| Create and assign the intended terms | PASS. Matching prices or validated schedules were required. Missing or stale terms stopped collection. | UNPROVEN H. No staff login or catalog and template read. |
| Present, sign and claim | PASS. The verified member signed the current copy. A separate invitation let an unclaimed signed account finish without issuing the contract twice. | UNPROVEN H. Auth 522 blocked callback and claim. SQL timed out before acceptance readback. |
| Issue and send the signing invoice | PASS for simulated send, agreement binding, amounts and date rollover. | UNPROVEN H. Project lookup failed and SQL timed out. No hosted invoice or mailbox. |
| Record or reconcile, replay, reverse | PASS for invoice and terminal simulations, duplicate suppression, matching credits and refund gating. | UNPROVEN H. Hosted ledger, invoice, event and reversal could not be read. |
| Activate the member and display the balance | PASS for a verified account. Unclaimed payment waited for claim. | UNPROVEN H. SQL timed out and Auth 522 blocked member readback. |
| Grant, revoke, correct and retry | PASS for tested scope, six orders, stale revisions, offsets and paper corrections. | UNPROVEN H. No authorized hosted staff session or audit-history read. |
| Dispatch the right notification and receipt | PASS for local queue eligibility, stale notice suppression and simulated receipt workers in the cases above. UNPROVEN D for actual delivery. | UNPROVEN H. No hosted job inspection, mailbox confirmation, scheduler teardown evidence or issued customer receipt. |

### Recovery and intake

**PASS locally for the following next steps.** [Recovery assertions](docs/engineering/journey-audit-20270101/EVIDENCE.md#signing-and-recovery) · [Dispatch assertions](docs/engineering/journey-audit-20270101/EVIDENCE.md#dispatch-and-reconciliation)

| State | Available next action |
|---|---|
| New eligible Foundations customer without an invitation | Select offer, confirm email and resume agreement. An existing enrollment stays with its own claim path. |
| Unclaimed signed enrollment | Send the separate account invitation, verify and claim the existing copy. |
| Payment arrived before signature | Keep credit, complete the outstanding signature or record authentic paper evidence. |
| Access granted first | Finish signing and pay the outstanding obligation. The grant retires when ordinary requirements are met. |
| Signed and unpaid | Continue to the bound checkout or have staff issue the correct invoice. A partial credit requires a balance review. |
| Failed or delayed request | Retry the selected record, refresh stale revisions or use the original receipt reference to resolve an ambiguous save. |
| Old quote, retired price or invalid installment | Stop collection, review current approved terms and rebuild only the outstanding obligation. |
| Credit reversed or signature evidence withdrawn | Recheck access, suppress obsolete queued notices and correct or replace the evidence with an audit trail. |
| CRM history or coaching thread unavailable | Retry that panel. When no active conversation exists, check membership and the primary assignment. |

**UNPROVEN** for the universal no-dead-end claim. The tests cannot exhaust unusual account states, outstanding household obligations, in-flight mail, historic subscriptions and external service failures. #514 reduced obsolete claimable notices after a refund from two to zero per currency in the local check. Already sent mail cannot be recovered. The #499 scheduler remains disabled by default pending controlled release.

**Guest intake — PASS locally.** [The signed-out browser and storage checks](docs/engineering/journey-audit-20270101/EVIDENCE.md#guest-intake) completed 37 pages and 213 answer keys with no draft before consent. Retrying the same submission after a lost response stored exactly one row. A conflicting retry could not overwrite it. The enrolled profile save and resume walk also passed at 390 and 1440 pixels. **PASS for the production database layer per DT’s #484 evidence only. UNPROVEN L** for the first real guest’s submission and end-to-end readback. No test identity was submitted on the live form.

**Meal plan assignment — blocked, UNPROVEN for a real client.** The only published template identified by DT is disposable QA content. Never assign it to a client. The [baseline assignment function](supabase/baselines/2026-09-26/schema.sql#L5151) checks publication and can replace the current plan. [The isolated beta test](tests/backend/beta-core.test.cjs#L106) rejects empty or unpublished content without replacing the plan. Publication alone cannot establish suitability. A coach needs an approved non-QA template with populated days, meals, portions and usable published recipes, a review against the client’s allergies, preferences and program, and an authorized, entitled recipient. Confirm dates and any existing plan before assignment. Verify the saved schedule from both coach and member views. No assignment was made.

## Pull requests

All 26 heads were integrated **locally** in `codex/journey-audit-20270101`. The review base was `3b349e7`. Every draft targets `main` except #493. Dependencies describe combined verification or release order. Counts refer to passing local checks on the relevant patch or integration and overlap. The PR bodies contain the focused commands. None was published to the live product.

| Draft | Head | Finding and change | Dependencies | Local evidence |
|---|---|---|---|---|
| [#491](https://github.com/eaglevisiondigital/revitalizedacademy/pull/491) | `7881d1c` | Load contact history independently, page the private thread and retry safely. | Independent | 39 UI and release checks |
| [#492](https://github.com/eaglevisiondigital/revitalizedacademy/pull/492) | `f6fe6a5` | Correct annual Intensive full-app wording. | Independent | 6 comparison checks |
| [#493](https://github.com/eaglevisiondigital/revitalizedacademy/pull/493) | `d847551` | Remove the retired monthly offer from the staff catalog editor. | Based on #492, sole exception | 12 catalog checks |
| [#495](https://github.com/eaglevisiondigital/revitalizedacademy/pull/495) | `c71393a` | Render currency, minimum and billing period from saved terms. | Independent. R2 evidence uses #499 | 62 UI, 68 database and browser checks |
| [#496](https://github.com/eaglevisiondigital/revitalizedacademy/pull/496) | `112ee35` | Use the active primary coach for both labels and the editor. | Independent | 38 UI, 1 database scenario |
| [#498](https://github.com/eaglevisiondigital/revitalizedacademy/pull/498) | `74fe46f` | Keep client tasks assigned to their recipient during coach changes. | Independent | 1 database scenario with both task types |
| [#499](https://github.com/eaglevisiondigital/revitalizedacademy/pull/499) | `50b2247` | Replace conflicting #480, including signing collection, journal, claim, contact entry, stale quote and handler fixes. | Choose this or #480, never both | 166 payment, 73 database checks |
| [#500](https://github.com/eaglevisiondigital/revitalizedacademy/pull/500) | `75cbe49` | Supply the six core benefits for coaching without erasing exclusions. | Independent | 1 database scenario plus app assertions |
| [#501](https://github.com/eaglevisiondigital/revitalizedacademy/pull/501) | `5ac4b2a` | Show signing and Square credits consistently on staff and onboarding screens. | #499 | 2 summary, 39 UI checks |
| [#502](https://github.com/eaglevisiondigital/revitalizedacademy/pull/502) | `ebcbf8c` | Grant, revoke and retire audited early access. | #499, #501. Full coaching assertions use #500 | 122 combined database checks |
| [#503](https://github.com/eaglevisiondigital/revitalizedacademy/pull/503) | `6bc0a7e` | Withdraw and replace paper evidence with a preserved history. | #499, #501, #502 | 12 corrections within 122 checks |
| [#504](https://github.com/eaglevisiondigital/revitalizedacademy/pull/504) | `91766a0` | Read net credits in verified member Billing even when legacy history fails. | #499, #501 | 12 balance reversals within 122 checks |
| [#505](https://github.com/eaglevisiondigital/revitalizedacademy/pull/505) | `f3e8388` | Stop duplicate collection through stale installment actions. | #499, #501. Full coaching assertions use #500 | 122 combined checks including stale receipts |
| [#506](https://github.com/eaglevisiondigital/revitalizedacademy/pull/506) | `fae9a95` | Keep 99 per installment distinct from the 297 minimum after overrides. | #499, #501, #502 | 122 combined checks including repricing |
| [#507](https://github.com/eaglevisiondigital/revitalizedacademy/pull/507) | `8d35936` | Keep the verified payer through checkout and honor both markets. | Independent, requires compatible billing routines | 136 focused checks |
| [#508](https://github.com/eaglevisiondigital/revitalizedacademy/pull/508) | `1256797` | Schedule renewals at the saved interval. | #507 | 9 database checks |
| [#510](https://github.com/eaglevisiondigital/revitalizedacademy/pull/510) | `04e5fd3` | Allow verified primary adults to start a preapproved offer without an invitation. | #492, #495, #507, #508 and standing approvals | 23 signup checks, all eight welcome jobs |
| [#511](https://github.com/eaglevisiondigital/revitalizedacademy/pull/511) | `7f1b3f2` | Let a signed early-access member complete payment without double collection. | #502, #510 and their prerequisites | 41 combined database checks |
| [#512](https://github.com/eaglevisiondigital/revitalizedacademy/pull/512) | `df641d5` | Block the withdrawn rate on new quotes, links and checkout. | Independent | 147 UI and handler checks |
| [#513](https://github.com/eaglevisiondigital/revitalizedacademy/pull/513) | `f1ae185` | Recognize valid linked Foundations invoice receipts and suppress duplicate events. | Independent. Review installed receipt routines | Linked invoices improved from 0/4 to 4/4. Eight self-service receipt cases |
| [#514](https://github.com/eaglevisiondigital/revitalizedacademy/pull/514) | `ac866f6` | Recheck notification eligibility before dispatch after access changes. | Independent. Automatic scheduling uses #499 | 64 database and 40 UI checks |
| [#515](https://github.com/eaglevisiondigital/revitalizedacademy/pull/515) | `0977227` | Run isolated pricing checks without workstation-specific paths or shared fixture state. | Independent | 107 checks across three restores |
| [#516](https://github.com/eaglevisiondigital/revitalizedacademy/pull/516) | `5224f48` | Refresh the source staff script version used during account recovery. Preserve the separately locked core. | Independent | 27 portal and 15 release checks |
| [#519](https://github.com/eaglevisiondigital/revitalizedacademy/pull/519) | `6a65a89` | Serve the reviewed preferences module in the intake browser test. | Independent | 390 and 1440 pixel walks |
| [#520](https://github.com/eaglevisiondigital/revitalizedacademy/pull/520) | `1f45719` | Replace retired browser expectations and test current price, consent, retry and cancellation. | #507, #512 | 449 Chromium checks |
| [#521](https://github.com/eaglevisiondigital/revitalizedacademy/pull/521) | `f289643` | Reuse message and attachment IDs after an uncertain response in the shipped legacy member bundle. | Independent | 27 message and release checks |

**Release sequence for DT.** Review #499 in place of #480, then the dependent balance, override and checkout work. Apply database changes in migration order on an authorized TEST environment and review the separate [billing scripts](https://github.com/eaglevisiondigital/revitalizedacademy/blob/8d359360ebecae623620143a5985b8537544e0e0/docs/engineering/foundations-markets.md) and [receipt upgrade](https://github.com/eaglevisiondigital/revitalizedacademy/blob/f1ae1854f404fe2a48b706b36e5289235c1739c5/scripts/billing/nmi-receipt-outbox.md) against what is installed there. The PR set alone cannot establish a deployed catalog, approvals, hosted functions or active scheduling. Keep dispatch disabled until duplicate suppression, the controlled mailbox and teardown have been verified. Rebuild and verify the locked application after integrating all changes. All 26 proposed heads were present in the local candidate and individually merged cleanly in `git merge-tree` against the pinned base. This says nothing about future main revisions or required GitHub checks.

## Verification ledger

[Selected test output by matrix cell](docs/engineering/journey-audit-20270101/EVIDENCE.md) · [Aggregate results and command details](docs/engineering/journey-audit-20270101/EVIDENCE.md#local-run-ledger)

The first combined run used `65463e029589eab1e660e8716af824dbb60c1c15`. Final integration `7167865ec13627d57dd2ee788d01593324791500` added #516, #519, #520 and #521. Those four affected the staff shell version, a legacy sender and browser tests. The second run added the 72 paper cases and repeated the default, browser, portal, message, release, payment and syntax checks on that final tree. Database routines and Edge functions were unchanged. No totals are added across overlapping suites.

| Verification | Local outcome |
|---|---|
| `npm test` | PASS twice. Python pretests 12 and 7, Node pretests 16, main suite 529, zero skipped. |
| `npm run test:backend` | PASS 803 across the component runners, 0 failed or skipped. Recovered schema with 83 migrations and separate preview fixture with 36. |
| Payments and pricing | PASS 175 payment tests and 73 database tests. Pricing 7 plus 107 database checks. |
| Focused staff and Foundations database tests | PASS 122 staff plus 72 external-original cases, 41 Foundations, 12 agreement and Intensive tests including 16 Chromium walks, 40 receipt and coaching checks. Each targeted restore used 81 migrations. |
| Portal and UI | PASS 130 manual UI and packaging, 135 other checkout, notification and coaching checks, 27 portal, 31 message, isolation and release checks, 45 lifecycle. |
| Browser | PASS 449 payment assertions, 390 and 1440 pixel intake and agreement editor checks, 6 guest tests and 2 staff drawer scenarios. |
| Notification dispatch | PASS SQL safeguards and 3 stale-claim checks. No external emails. |
| Syntax and Edge | PASS 372 JavaScript files and 15 lifecycle Edge tests. 25 entry points checked and 78 Edge tests passed with the declaration substitution below. |
| Office recovery | PASS 100, **UNPROVEN** 2 skipped because the complete verified locked deployment snapshot was unavailable. These cover the recovered portal, NDA and Office composition and the recovered staff onboarding walk. |

**Tooling limits.** Node 24.22.3, Chromium 156, PostgreSQL 17.12 with pgvector 0.8.0 and Deno 2.9.6 ran locally. CI specifies pgvector 0.8.2. The targeted payment restore excludes two Affiliate Office migrations. The full backend runner includes them. The unmodified frozen Edge check, Edge test and lifecycle check could not download the JSR manifest for the runtime type package. **UNPROVEN** with the original dependency resolution. A temporary import map pointed only the declaration import to the repository’s `supabase/functions/_shared/runtime.d.ts`. The same handler code then passed. No release configuration changed.

## What remains unproven and why

1. **Hosted TEST for every row, every #480 checkpoint and both staff issues.** Project lookup, Auth and SQL failed. Restore reachability, identify the correct deployment and schema, then repeat from a real TEST session with isolated identities, sandbox money, controlled mail and a recorded cleanup check. No hosted audit identities or transactions were created during this run.
2. **Production Foundations, 0/4 live offers.** For each term and applicable currency, the first legitimate payer must establish the chosen terms, signed copy, one settled credit, active access, accurate balances, one welcome delivered and one matching receipt. Real renewals and inherited due dates also need observation. Do not generate synthetic live payers.
3. **Hosted legal text, checkout and delivery.** Confirm the deployed price and template approvals, published text, account return route, worker versions and signature path. Verify actual mail and receipt arrival separately. Recorded external money and simulated acknowledgments cannot prove customer delivery.
4. **Regular coaching and Intensive.** No unaided start was established. Regular coaching intentionally uses staff. Verify the assigned checkout through actual collection, current charge-day FX where applicable, terminal evidence, outstanding balance, full feature access and receipt delivery. Synthetic examples cannot establish every bespoke coaching contract.
5. **The client’s live payment, Messages and primary coach.** Current private records and a sanitized failed-request trace were unavailable. Follow the [incident checklist](#client-record-incident) before considering any corrective action. No duplicate collection or speculative coach reassignment.
6. **Exceptional states and overrides.** In-place changes to signed digital history are unsupported. Supersession, all household and multi-party combinations, existing subscriptions and races with in-flight delivery have no exhaustive proof.
7. **First genuine guest and meal assignment.** A real guest has yet to close the production intake proof. Real meal assignment needs an approved client-ready template and a deliberate review of any current plan. The disposable QA template is excluded.
8. **Exact build parity.** Obtain the verified locked deployment, run the two omitted Office tests, restore normal JSR resolution and confirm the CI extension version. The local evidence supports review. Production readiness remains unverified.
