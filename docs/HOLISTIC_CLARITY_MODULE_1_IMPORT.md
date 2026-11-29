# Holistic Clarity Module 1 import checkpoint

The requested input is the complete Module 1 draft with 44 ledgered records. The exact draft and its item ledger were unavailable in the checked-out workspace, Git branch history, and connected Drive, Gmail and Pages searches. The closest repository source receipt describes the Welcome export and course outline. It records the Welcome export SHA-256 as `a95081bde6af4cbd4bd008fee0ff5c5f876368ef8b7dc8a80e5aeb43d6e6f761` and leaves the full curriculum inventory unverified. [Prior source receipt](https://github.com/eaglevisiondigital/revitalizedacademy/blob/fc67374/docs/orchestration/issue-57/REPORT.md)

## Import mapping

| Source record | Destination | Draft access |
| --- | --- | --- |
| Course header, title and version | `learning_courses` | Set status to `draft` and leave publication date empty. |
| Module title and order | `learning_modules` | Link to the course and set `active` false for import review. |
| Lesson title, content, media and order | `learning_lessons` | Set status to `draft` and leave publication date empty. |
| Worksheet, reference or companion asset | `learning_lesson_resources` | Link to its exact draft lesson and verify the asset has appropriate access. |

Preserve source record IDs and source locators. Reconcile all 44 source records to destination rows or explicit dispositions. Check duplicate source IDs, missing parent links, asset authenticity and stable lesson order before import. Import the draft transactionally in the isolated preview database and verify the 44 ledger outcomes on readback. Keep enrollment and publication out of the draft import.

Required input is the Module 1 export with its 44-record ledger and linked materials. No course or ledger rows were written in this checkpoint.
