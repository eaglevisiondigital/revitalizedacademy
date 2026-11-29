# Holistic Clarity source transport and draft population

GitHub currently identifies PR #101 as Health & Hope at `f86a1017a71c0acb3afdab474a360270baf057f5`. The Holistic Clarity Round 4 record is PR #99 at `6c43557e6b1f5c4df93fdc94ecfcc54e2726f270`. Its branch head was independently read using `git ls-remote`. PR #99 added the two browser procedures and transport notes. Its base, PR #95 at `ef03f033f7567b9663a6f47a456d0339afe15aa9`, contains the 44-slot ledger.

The [existing ledger](holistic-clarity-import-ledger.csv) contains 44 rows marked `content-not-in-repo`, zero complete drafts, and zero structured drafts. Every row lacks the original source ID, filename, and destination title. The [earlier source receipt](HOLISTIC_CLARITY_MODULE_1_IMPORT.md) cannot identify a specific ledger row without the original ordered inventory. The attachments and available shared transfer directories contained the engineer bundle and no archive. Module 1 and the other 43 source slots remain open because the original ordered inventory and files were unavailable.

## File transport

The ledger covers slots 1 through 44. Transport the original ordered Basecamp inventory and the original source bytes for every record. Provide a UTF-8 JSON file at `.staging-private/holistic-clarity/manifest.json` with one top-level `records` array of exactly 44 objects. Place each original file at `.staging-private/holistic-clarity/archive/<filename>` alongside the manifest. Keep the entire intake directory private.

| Field | Required value for each slot |
| --- | --- |
| `sourceId` | Exact Basecamp record ID from the original inventory |
| `filename` | Exact original single-component filename, unique in the intake |
| `sourceOrder` | Position 1 through 44 from the recovered ordered inventory |
| `sha256` | Lowercase SHA-256 of the original archive file |
| `moduleOrder`, `moduleTitle` | Positive original module order and title from the recovered outline |
| `lessonOrder`, `lessonTitle` | Positive original order within the module and original lesson title |
| `contentHtml` | UTF-8 HTML transcription preserving all authored text and instruction order |
| `mediaUrl` | Original HTTPS recording URL or JSON null |
| `questions` | Ordered array of objects with stable string `id` and verbatim string `prompt`. Use an empty array if the record has no questions. |
| `resources` | Ordered array of objects with original `title` and HTTPS `url`. Preserve Mighty Networks URLs. Use an empty array if the record has no linked resources. |

The on-branch slot table remains the unaltered ledger. Exact names and destination lessons are unavailable for all 44 slots and must come from the transported inventory. Source order is taken from the supplied inventory. For the Welcome export, compare the archive file checksum with the receipt if the original inventory identifies the matching file.

## Run and evidence

From the repository root, run `node scripts/populate-holistic-clarity.cjs` once when the archive and manifest are present. The script validates the complete set and the original file checksums. On success, it creates `.staging-private/holistic-clarity/drafts/` containing:

- `course-draft.json` with ordered modules and lessons, authored content, media links, questions and resources. The draft uses the existing course-player fields, including `content_html`, `media_url`, and `metadata.questions`.
- `holistic-clarity-import-ledger.csv` with source identifiers, order, destinations and structured-draft status.
- `population-record.json` with the status, source ID, checksum and draft location for each record.

The script produces local drafts. Preview publication and enrollment use the preview project and require the actual course material and fixture.

Round 5 `node scripts/populate-holistic-clarity.cjs --dry-run` output:

```text
PASS synthetic population {"sourceOrder":1,"sourceId":"synthetic-r5-3","filename":"test-record.txt","sha256":"ee5e9ba15bc9dccbef2d1376cdecd3bd49f51a85e7af54f3e1dd4b2f60f5aeb0","state":"structured draft","draftLocation":"course-draft.json#module-1/lesson-1","lessonTitle":"Synthetic lesson","moduleTitle":"Synthetic module"}
PASS rejects mismatched original file checksum
```

The focused course player and member integration command returned `tests 14`, `pass 14`, `fail 0`. Synthetic authenticated lessons opened, saved and reopened at 390px and 1440px. The local site build returned `{ files: 321, environment: 'local' }`. These checks cover the existing player and synthetic fixtures. Real Holistic Clarity lessons were unavailable.
