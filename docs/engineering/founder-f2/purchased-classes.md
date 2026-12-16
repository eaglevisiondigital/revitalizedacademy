# Separate purchases for group classes

**Production proof is still open.** The deployed family rules cover visibility and registration. The new [migration](../../../supabase/environment-migrations/hhl-preview/20261216105621_hhl_class_entitlements.sql) and user interface are local candidates. No production class was reclassified, no access was granted, and no purchase was made.

## How access works

1. A manager opens **Health & Hope Live → Group classes**, creates a class type or explicitly edits all classes of an existing type, and selects **Require a separate purchase for this class type**. Other types and general classes retain their existing behavior. Use a distinct type for a separately sold class. Classes using one type share its entitlement.
2. The member opens **Events → Group classes**. A full member must first meet the existing audience and registration rules for that occurrence. The age and household checks still apply. A member outside the audience sees no listing. A member limited to viewing sees neither a sales offer nor joining details.
3. A member with verified access sees the regular class details and can register for an occurrence. The Zoom lookup still requires that occurrence's registration. A grant must be active now and remain valid through the start of the class.
4. An eligible member without access can select **View class sales page**. That page fetches the authorized schedule again and matches the exact class ID and start time. Only owner-approved sales copy and a valid same-site destination can appear with **Buy this class**. An absent destination leaves registration and buying unavailable. Old registrations cannot bypass revocation.

## Inputs required before release

The current production schema has no verified per-class purchase source. A class registration or course enrollment cannot stand in for a purchase. This candidate deliberately contains **no offers, destination records or grants**.

- Reconcile the HHL environment ledger before considering the migration, which follows `20261215171551_hhl_class_access.sql`. Release the schema before the staff and member assets. The staff control stays hidden until the server advertises support.
- The owner must supply each class type's approved sales copy and same-site purchase path. The corresponding fields on `private.hhl_class_types` are `sales_summary` and `approved_buy_path`. Paths must be root-relative, with no host, query, fragment, dot segments or escaped characters. The staff save operation cannot write these inputs.
- A separately authorized source must bind verified purchases to `private.hhl_class_entitlements` by class type ID and Auth user ID and maintain `granted_at`, optional `expires_at` and `revoked_at`. Browser roles have no table access. No provider integration or payment handler changes are included.
- Before switching a real class to this rule, validate the mapping and grants with the owner. Then verify the intended member and a nonbuyer independently in the hosted product. Check the approved link without transacting. Removing the link pauses new purchases and keeps registration gated.

## Local evidence

The [database checks](../../../tests/class-entitlements-db.cjs) run the HHL migrations against disposable PostgreSQL with synthetic identities. They exercise active, future, expired, revoked and wrong-type access, direct registration and Zoom calls, family boundaries, invalid links, anonymous denial and unauthorized writes.

The [Chromium check](../../../tests/class-entitlements-browser.cjs) uses the same database and simulated authentication. A manager saved and reopened the rule. At 390 and 1440 pixels, an eligible nonbuyer saw the local fixture's **Buy this class** link. An entitled member registered and retained the Zoom action after reload. Neither link was followed. The captures below are from a disposable fixture.

| Manager | Nonbuyer | Entitled member |
| --- | --- | --- |
| [Purchase setting](staff-390.png) | [Sales page](sales-390.png) | [Registered after reload](entitled-390.png) |

Run with project dependencies, `@electric-sql/pglite@0.6.3`, Playwright and Chromium available. Set `CLASS_PROOF_DIR` to capture new screenshots.

```sh
node tests/class-entitlements-db.cjs
node tests/class-entitlements-browser.cjs
node --test tests/health-hope-review.test.mjs tests/release-338-assets.cjs
npm run check:js
```
