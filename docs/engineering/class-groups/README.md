# Class groups · December 17, 2026

## Signed-in TEST walkthrough

The owner created **Walking circle · TEST**, added a synthetic account and linked **Balance and movement · TEST** in [Scheduling](https://deploy-preview-395--revitalizedacademy.netlify.app/portal/health-hope-live.html#scheduling). The two member accounts already had paid eligibility in TEST. Chromium ran the static preview locally with authenticated requests to the hosted TEST database. The [access checks](group-checks.json) include direct registration and meeting requests.

| Check | Result |
| --- | --- |
| [Owner roster](07-roster.png) and [class restriction](08-group-linked.png) | The saved class and the new group had the same group ID. |
| [Group member](09-member.png) | The member opened the class, registered and could retrieve the dummy meeting URL. |
| [Nonmember](10-outsider.png) | The class was absent. Direct registration was denied and no meeting URL was returned. |
| [Removal and restoration](group-checks.json) | Removing the registered account denied all three operations. Adding it back restored the existing registration. |

The TEST branch needed the existing registration, recurrence and class access migrations before the class group migration and TEST schedule guard. No real meeting or invitation was used.

## Owner walkthrough

1. Open **Health & Hope Live → Scheduling → Group classes → Manage groups** in the preview (`/portal/health-hope-live.html#scheduling`).
2. Create a named group. Search by name or contact ID, check the ID suffix and select **Add** for each account. Add both partners separately for a couples class.
3. Choose **Use group in class form**, or edit a class and choose a group under **Class access**. Review the class type rules and select **Save class**. Check the saved row for **Group only**.
4. Return to **Manage groups**, choose the group and check its linked classes. Confirm **Remove** to revoke an account's access across all those classes. To open a class beyond the group, choose **No group restriction**, confirm the change and save.

Each class or repeating series can have one group. A group can cover multiple classes. The roster is explicit. Group names do not select members by sex, pregnancy, age or household. Existing paid access and class type requirements still apply, including child and guardian eligibility. A guardian has to be added separately. A group with no members keeps its linked classes private.

## Local verification

The [browser test](../../../tests/class-groups-browser.cjs) used real scheduling and membership SQL in disposable PostgreSQL through PGlite. Chromium intercepted every request. Test doubles supplied staff and member sessions, eligibility and unrelated event dashboard fields. These captures document local results only.

| Check | 390 × 844 | 1440 × 990 |
|---|---|---|
| Manager creates a group and adds Riley | [Roster](roster-390.png) | [Roster](roster-1440.png) |
| Manager limits Balance for kids to this group | [Selection](link-390.png) | [Selection](link-1440.png) |
| Saved class reopens with its restriction intact | [Saved](saved-390.png) | [Saved](saved-1440.png) |
| Jordan sees only Open stretch | [Nonmember](nonmember-390.png) | [Nonmember](nonmember-1440.png) |
| Riley opens Balance for kids and registers | [Member](member-390.png) | [Member](member-1440.png) |
| Manager removes Riley and the next schedule read excludes the class | [Removal](removed-390.png) | [Removal](removed-1440.png) |

The [database test](../../../tests/class-groups-db.cjs) also verifies direct registration and Zoom URL denial for nonmembers and removed members, blocked self-assignment, scoped management, group isolation from ordinary Community feeds, expired access, and class type eligibility. An existing registration cannot retrieve a new Zoom link after removal. A previously copied external link cannot be recalled by changing the roster. No real Zoom meeting was opened.

The [UI regression suite](../../../tests/health-hope-review.test.mjs) checks manager-only controls, safely rendered names, missing group restrictions and late responses after sign-out. With the project dependencies, `@electric-sql/pglite@0.6.3`, Playwright and Chromium available, run the following from the repository root.

```sh
node tests/class-groups-db.cjs
node tests/class-groups-browser.cjs
node --test tests/health-hope-review.test.mjs tests/release-338-assets.cjs
```

## Implementation

The [group migration](../../../supabase/environment-migrations/hhl-preview/20261217152413_hhl_class_groups.sql) follows the HHL registration, recurrence and class access migrations. It reuses Community spaces and memberships, with restrictive policies to keep class groups separate from discussion feeds and self-service membership changes. The [TEST guard](../../../scripts/staging/class-groups/20261217152537_hhl_test_class_group_guard.sql) keeps restricted classes out of the older walkthrough's separate schedule.

The manager dialog uses the signed-in staff account with `hhl_event_operations`. The static TEST build also uses that RPC for schedule reads and class saves. The group picker is unavailable when the manager's overview lacks the groups projection. Membership edits take effect immediately. The class link uses the existing versioned class save, preserving an unsaved class draft while the owner manages the roster.
