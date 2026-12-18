# Public gift card checkout and balance

**Local TEST evidence · December 18, 2026.** Chromium ran the built preview with the [gift card handler](../../../netlify/gift-card-preview-functions/gift-cards.mts), the [NMI webhook handler](../../../netlify/gift-card-preview-functions/nmi-payment-webhook.mts) and a disposable PostgreSQL database. A local adapter executed the actual RPCs as the service role. The test intercepted all network traffic and simulated Collect.js, the NMI sale, signed events and email delivery. Hosted payment confirmation and receipt in both inboxes remain unverified.

## Acceptance walk

1. Open **Programs → Gift cards** or `/gift-cards.html`. The [desktop form](purchase-cad.png) defaults to $100 CAD. Select $267, enter the approved TEST buyer and recipient addresses, add a note and authorize the one-time payment.
2. Select **Continue to payment**. Review the amount and addresses. Pay once using the TEST card fields. Check the status while waiting for confirmation. The local sale returned `pending` with zero cards issued.
3. Verify the event at `/api/payments/nmi-webhook`. The handler rejected an invalid signature with HTTP 401. Two simultaneous valid deliveries and a later replay produced one card, one `issue_purchase` ledger entry linked to the order and a $267 CAD balance. The browser displayed **Gift card issued**.
4. Check both emails. The local transport captured exactly two messages. The recipient copy included the code, value, note and balance link. Neither the URL nor the buyer receipt contained the code.
5. Open `/gift-card-balance.html` and enter the recipient code. Lowercase letters and spaces worked. The [mobile result](balance-cad.png) showed **$267 CAD · Active**. The response contained only balance, currency and status. The page cleared the field and left browser storage empty.

**USD limitation.** Selecting USD kept the same figure. The preview handler returned HTTP 503 (`provider_not_configured`) before any sale. The page explained the limitation and kept USD selected. The existing merchant TEST route supports CAD purchases only.

Separate layout checks used simulated API responses at 320, 390, 768, 840, 1024 and 1440 pixels. Purchase, review, confirmation and balance fit all six widths without horizontal overflow. The [public regression tests](../../../tests/gift-cards-public.cjs) cover amount limits, consent, preview restrictions, uncertain payments and code privacy.
