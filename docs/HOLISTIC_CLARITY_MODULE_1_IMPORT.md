# Holistic Clarity Module 1 import

Round 3 audited 119 GitHub branch heads, plus their reachable history, for Holistic Clarity curriculum, lesson files, and course seed data. The Basecamp recovery count in the Round 3 bundle is 44 file records. The audit found the course player, prior source receipts, and program marketing references. The original files, ordered record list, and Module 1 lesson text were unavailable. Imported and previewed lessons total 0.

## Repository inventory

The [branch inventory](./holistic-clarity-branch-inventory.tsv) pins each audited branch head and lists the matching text references and course-related path candidates. Its archive lesson paths column records zero matches throughout. The scan combined title and known Welcome hash text searches, recursive tree path searches for learning/course/lesson/seed assets, and a reachable-history scan for title/hash changes and historical archive/document filenames.

| Branch or source | Evidence |
| --- | --- |
| `codex/rva-h03-holistic-clarity` at `776e8212da63e686ec34170c2ada3e8b71965960` | The earlier version of this document recorded source mapping and the missing transfer. It contained no lesson text. |
| `codex/rva-client-migration-20261128` at `5016efd66f064ad8b1610a205ee75e5563233aec` | `member/course-workspace.js` (`4a2930be`), `member/course-workspace.css` (`9743cb93`), and `tests/course-workspace.cjs` (`3a421fa9`) are the initial player changes. `tests/course-integration.cjs` exercises the authenticated member flow with fixtures. `supabase/migrations/20261129015432_member_lesson_workspace.sql` supplies lesson workspace persistence. These paths carry no Holistic Clarity source record. |
| `codex/rva-master-orchestration-20261101`, `codex/rva-wave2-integration-20261101`, and `codex/rva-wave8-integration-20261101` | `docs/orchestration/issue-57/REPORT.md` and `handoff.json` record the Welcome export and course outline, with the prior recorded SHA-256 `a95081bde6af4cbd4bd008fee0ff5c5f876368ef8b7dc8a80e5aeb43d6e6f761`. The report gives locators for the principles on page 1 and the nine-step outline on pages 1–3. The original export bytes, outline steps, and titles are absent. No archive file record could be matched to this receipt. |
| Public program references and course infrastructure on other branches | `plans.html` and `js/enrollment88-family.js` mention Holistic Clarity in program descriptions. `portal/portal-learning.js`, `portal/portal-learning.css` and `config/staging-seeds.json` are staff UI and environment scaffolding. The branch inventory lists exact occurrences. |

[Welcome source receipt](https://github.com/eaglevisiondigital/revitalizedacademy/blob/fc67374/docs/orchestration/issue-57/REPORT.md)

## Import ledger and disposition

The [import ledger](./holistic-clarity-import-ledger.csv) has 44 transport slots, each marked `content-not-in-repo`. Slot numbers track the recovery count supplied in the bundle. Source IDs, filenames, source order and lesson titles require the ordered original inventory and remain blank until verified.

DT transports the original 44-file Basecamp source archive and ordered file-record inventory by file transport. Match each supplied ID and path to a slot, preserve the original title and order, and reconcile duplicates and linked assets before creating a draft. The existing course schema maps course headers to `learning_courses`, ordered modules to `learning_modules`, lesson text and media to `learning_lessons`, and worksheet or companion assets to `learning_lesson_resources`. Verify the draft import transactionally in isolated preview before recording a lesson URL.

## Verification

- `node --test tests/course-workspace.cjs tests/course-integration.cjs tests/member-deferred-modules.cjs` passed 14/14 with zero failures, skips, or cancellations. The synthetic authenticated flow opens, saves, and reopens the course at 390px and 1440px, preserving an answer, notes, video position, and progress. The player tests also cover accepted YouTube embed links.
- `npm run build` with explicitly configured local synthetic settings generated 321 public files. This verifies the course-player branch build. It contains no imported Holistic Clarity lessons.
- The environment returned Envoy `HTTP/1.1 403 Forbidden` and `curl: (56) CONNECT tunnel failed, response 403` for both `6b0c1db9d084eddf86eb6790--revitalizedacademy.netlify.app` and `deploy-preview-81--revitalizedacademy.netlify.app`. This is the hosted access failure for those two hosts. The PR #92 recovery host and its allowlist gap are outside this import path. The source transfer is an independent prerequisite for Module 1 and every remaining import.
