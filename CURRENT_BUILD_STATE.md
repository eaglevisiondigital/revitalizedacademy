
## Draft candidate — RVA client migration workspace — 2026-12-04

Draft PR #277 includes `main` through `feb6c96`, which merged PR #275. Existing member sign-in routes a claimed, active client with the staff-managed `client` tag to `/member/app/`. Assigned courses and lesson work, nutrition and the assigned meal plan, private file sharing, care-team messages, and daily habit check-in use the same authenticated account. The five forward migrations and the client-file Edge entry were exercised with isolated local services. The pre-merge Netlify Deploy Preview built successfully. Hosted Auth, the seeded walkthrough, and comparison to the original target board remain pending. [Finish record](docs/RVA_CLIENT_MIGRATION_FINISH_2026-12-04.md)

The December 7 Client File Space upload fix scopes the #277 origin to `client-file-upload` on the isolated preview Supabase project. The handler still accepts configured origins and requires authenticated client-workspace access. Local regression tests cover the exact preview origin, the existing configured origin, other origins, other Supabase projects and production. Hosted upload still requires a signed-in client walkthrough.

The #277 Deploy Preview registers isolated payment summary, card preparation, refresh and NMI webhook Functions. The runtime requires the exact unpublished review host, the isolated Supabase project and explicit sandbox NMI bindings. The enrollment sale remains on the #295 checkout. Hosted payment verification is tracked with the payment proof.
