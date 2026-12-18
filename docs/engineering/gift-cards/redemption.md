# Redeeming a gift card in the TEST preview

1. Open the private enrollment or invoice link. Signed-in members can also choose **Member Home → More → Billing & gift cards** and [paste their invoice link](member-invoice.png). This action sits beside the existing billing link.
2. Enter the code and choose **Apply**. Review the gift card amount, any payment card remainder and the projected gift card balance. Changing the enrollment payment option clears the quote and consent.
3. Confirm the payment terms. A split payment opens NMI card entry for the remainder. If the gift card covers the installment, choose **Pay with Gift Card**. Future installments still follow the signed agreement.
4. Check the [confirmation](member-receipt.png) for the amount used and the balance left on the gift card.

## Local verification

Chromium ran the built preview with synthetic sign-in and simulated checkout responses. At widths of 320, 390 and 1440 pixels, all 33 Member Home checks passed. The menu retained its billing link and icon, refused an external invoice URL and opened the valid link on the same preview. A CAD 100 gift card covered a CAD 89 invoice without a payment token. The receipt showed CAD 11 remaining.

Separate browser checks covered a CAD 25 gift card applied to a CAD 89 enrollment with CAD 64 due by card, and a fully covered USD invoice. All 48 checks passed at 320, 390, 768 and 1440 pixels. The [12 automated redemption tests](../../../tests/gift-card-redemption.cjs) also cover stale quotes, currency mismatch, consent and code clearing. These UI checks made no hosted or provider requests.
