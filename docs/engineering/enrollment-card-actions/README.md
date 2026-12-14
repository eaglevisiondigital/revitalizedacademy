# Enrollment & Signature Center actions

These screenshots use the release files with synthetic member accounts in an isolated browser. No live member information, checkout tokens or card details appear in them.

| Tested state | Desktop | Mobile |
| --- | --- | --- |
| Unsigned agreement | [Review and Sign Agreement](01-unsigned-1152.png) | [Review and Sign Agreement](01-unsigned-390.png) |
| Same agreement after clicking | [Signing form](02-signing-form-1152.png) | [Signing form](02-signing-form-390.png) |
| Outstanding payment with a supplied sandbox link, agreement already signed | [Pay Now](03-pay-now-1152.png) | [Pay Now](03-pay-now-390.png) |
| Destination after clicking Pay Now | [Sandbox checkout](04-checkout-1152.png) | [Sandbox checkout](04-checkout-390.png) |
| Outstanding payment without a link | [Awaiting payment](05-awaiting-link-1152.png) | [Awaiting payment](05-awaiting-link-390.png) |

## Agreement

Selecting **Review and Sign Agreement** opens the selected agreement and focuses the legal-name field. The acceptance checkbox starts unchecked and the member must press **Sign Agreement** to submit. The test compared the rendered agreement to its stored content hash. Opening, closing and reopening the form by keyboard did not submit it. Signed cards retain **Agreement Signed** and **Review Full Agreement**.

## Payment

**Production limitation.** The member API currently returns a blank payment URL. Staff see a private checkout link when it is issued. The service stores a one-way hash, which the member page cannot turn back into the link. An outstanding card with no URL says “Awaiting Payment. ReVitalized Academy will send you a payment link.” Staff-issued links will need secure delivery to the member API before they can appear automatically.

The linked example tests the card with an existing sandbox checkout. The test harness supplied the URL on the matching enrollment in the browser response after checking the enrollment ID, signed-in checkout summary, pending status, amount and currency. The page opened that exact checkout and the existing payment handler returned a successful summary. This test covers rendering and navigation. It does not demonstrate production link delivery. No payment was submitted.

Only a same-site RVA checkout URL supplied on an eligible outstanding enrollment can appear on that card. The card never generates or replaces a payment link. The release leaves prices, billing and access rules, agreement content, checkout and database unchanged. The two entry documents only update references to the shared enrollment script and stylesheet.
