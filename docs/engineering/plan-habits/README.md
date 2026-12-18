# Plan habits · December 17, 2026

Open [Content Library](https://deploy-preview-395--revitalizedacademy.netlify.app/portal/#content-library) in the TEST preview and choose **Habits**. The same draft includes [class groups](../class-groups/README.md) and [before and after dashboard captures](../emerald-contrast/README.md).

## How to set up a plan

1. Check several standards. Choose **Assign selected → Plan**, select the plan and review the recipients. **Add** sets defaults even when nobody has joined yet.
2. Open **Plan matrix**. Each row is a habit. Check the defaults in the column for a plan or whole program, then choose **Save & sync** in that column. A whole-program default applies across its plans.
3. **Sync members** fills gaps for the current roster. Unchecking a default stops future automatic assignments from that column. It leaves existing assignments, customizations and history intact.

**Earlier plans need a one-time review.** The previous implementation saved individual assignments without recording which ones were intended as defaults. Confirm those selections in the matrix once. Guessing from the roster could assign a person's custom habit to an entire plan.

Owners and admins with full contact scope and the required content, coaching and CRM permissions can change defaults. Scoped coaches keep one-time assignments to their permitted roster. The server rejects a roster or column that changed during review. A new active membership, a plan change or activation of the member's access triggers the same missing-habit check.

## Signed-in TEST walkthrough

The owner saved **Daily routines · TEST** before the new synthetic account existed. The fixture then created a Supabase Auth account and activated its synthetic membership and access. No habit was inserted manually. Each receipt below came from the member's own authenticated `get_my_scheduled_habit_details` call. The member could not read the owner matrix or change its defaults.

| Action | Evidence | Result |
| --- | --- | --- |
| Select 15 habits in one operation | [Checkboxes](01-selected.png) · [Plan with zero members](02-add.png) · [Saved](03-assigned.png) | 15 defaults saved, zero assignments before enrollment |
| Activate the new member on that plan | [First schedule](receipt-15.json) | 15 distinct assigned habits |
| Check **Record a reflection** in the matrix and save | [New selection](04-matrix-edited.png) · [Sync confirmation](05-synced.png) | One missing habit added for the existing member |
| Resubmit four existing habits and sync again | [Four selected](11-existing.png) · [Repeat sync](06-idempotent.png) · [Final schedule](receipt-16.json) | Zero duplicates, 16 distinct habits including **Record a reflection** |

The first sync capture shows the earlier wording “1 missing assignment added”. The final interface says “1 assignment added”. The repeat check used the final wording and returned “No missing habits”.

## Test boundaries

Chromium ran the static preview locally and forwarded authenticated requests only to the verified Supabase TEST branch `ferlxtisjxdvkjkgkqiy`. The reference in the brief omitted one character. The member used the existing migration-member schedule reader. Paid checkout, paid signup and the paid Habit Tracker screen for that account were outside this walkthrough. The [TEST roster adapter](../../../scripts/staging/habits-groups/20261217153656_hpg_test_habit_roster.sql) adds only the review plan to the existing owner fixture.

The [PR build](../../../scripts/staging/habits-groups/preview.cjs) serves selected pages only. Its [post-deploy check](../../../scripts/staging/habits-groups/index.js) reads the immutable Netlify build marker, TEST configuration and feature assets. The workspace could not open the hosted preview directly. The signed-in screenshots above come from the local build with the TEST backend. Advocate Office reads are enabled for preview. Office writes are disabled. Unrelated initial requests for article and content source data, challenge access and recovery summaries returned 403 or 404 on TEST. They did not block the habit or class checks.

See the [database change](../../../supabase/migrations/20261217152457_plan_habit_defaults.sql), [transactional tests](../../../tests/backend/plan-habits.sql) and [local mobile checks](local.md). The database checks cover pending memberships, changes of plan or membership, one-time batches, stale submissions, paused, completed and cancelled habits, and repeated syncs.
