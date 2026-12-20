# RVA Day 1 audit · draft 410

[TEST preview](https://deploy-preview-410--revitalizedacademy.netlify.app/portal/) · [Enrollment Center](https://deploy-preview-410--revitalizedacademy.netlify.app/member/onboarding/)

## Enrollment handoff

The application receipt, Member Home and Roadmap check the signed-in account through `my_onboarding_context`. A pending primary or secondary signature takes the member to the Enrollment Center, which independently reloads the agreement. Already signed and waived copies remain in history. A newly verified account may still need its original private link. The original tab can redeem the in-memory claim after verification in another tab. No token is saved to browser storage.

Email similarity alone never establishes ownership. An empty account and a missing invitation need different guidance. See the [prior identity review](acceptance-402/member-access.md). Do not reassign an enrollment to a staff login for this check.

Both Enrollment Center routes use the shared review standard. Member opens Member Home under the current login. Member Home still checks entitlement. More → Staff portal returns to staff authentication and authorization.

## People → Clients review rules v1

The Owner sees a review hint on qualifying rows loaded by the existing directory query. Each hint carries the row ID in `data-review-id`, the rule version and all matching reasons. It is recomputed from the current page. Nothing is saved, selected, hidden, exported, archived or deleted by the rules.

| Code | Evidence | Example |
| --- | --- | --- |
| R1 | Reserved example domain or reserved suffix | member@example.invalid |
| R2 | Exact placeholder mailbox, optionally qualified by an identifier or role | test+12@example.invalid |
| R3 | Two-part placeholder name, optionally numbered | Demo Client |

A substring in an ordinary name or mailbox, missing phone, missing payment and inactivity do not qualify on their own. Even an exact match can belong to a person. Review the identity, account links and history before any separately authorized cleanup. No bulk action is part of this review.

## Proof boundary

The audit workflow checks the preview commit and TEST project, then runs Chromium against the hosted pages. It supplies synthetic authentication and intercepts the SDK. One pass tests presentation, sorting, access gates and three directory records. A second pass uses a newly issued contract and the real onboarding SQL functions in a disposable PostgreSQL transaction. Browser requests cannot select SQL, a user ID or a backend. The transaction rolls back. The checks do not verify live Supabase authentication, deliver email or change hosted client data.
