# Round 9 Holistic Clarity transport and population

The [44-row transport ledger](holistic-clarity-import-ledger.csv) gives each original file’s name, Basecamp ID, retrieval URL, order and current state. The [pinned source inventory](holistic-clarity-source-inventory.json) independently supplies the 44 identities and the verified Welcome file checksum. File slot 39 is the 20,303,996-byte record `10454240767`. Open its exact Basecamp file page in the ledger and download the original file there. Keep all original source bytes and course mappings in the private intake directory.

The original course outline and the original placement of each resource supply the destination. Slot 2 identifies **Welcome To Holistic Clarity** and still needs source-verified module and lesson coordinates. The other 43 slots require the exact destination lesson from those original records. Retrieve all 44 originals from the ledger, then pair each file with the exact outline or placement entry before submitting the intake. The order in the Basecamp file list is the `sourceOrder` field. The course outline supplies the separate `moduleOrder` and `lessonOrder` fields.

## Intake

Place the original bytes at `.staging-private/holistic-clarity/archive/<exact filename>`. Supply a UTF-8 JSON manifest at `.staging-private/holistic-clarity/manifest.json` with a top-level `records` array of exactly 44 objects. Each row supplies the following fields.

| Field | Source value |
| --- | --- |
| `sourceId`, `sourceOrder`, `filename` | The original ID, positive file-list position and exact original filename from the ledger |
| `sha256` | Lowercase SHA-256 digest of the exact archive bytes, including the pinned digest for Welcome |
| `moduleOrder`, `moduleTitle`, `lessonOrder`, `lessonTitle` | Original positive coordinates and verbatim titles from the ordered course outline or resource placement |
| `kind: "lesson"` | `contentHtml` with all verbatim written content and source order, `mediaUrl` with the exact original HTTPS recording link or JSON `null`, `questions` as an ordered array of `{id, prompt}` and `resources` as an ordered array of `{title, url}`. Use empty arrays where the original has none. The existing default for an omitted `kind` is `lesson`. |
| `kind: "resource"` | `resourceTitle` and `resourceUrl` with the exact original title and HTTPS link, assigned to the lesson at the recorded coordinates |

Preserve Mighty Networks links and any existing YouTube recording links. Supply written lesson content for every lesson even when there is a video. For a repeated title and URL on the same lesson, the intake retains the existing resource and records that destination. A separate resource must name an existing lesson at the same coordinates and with the same titles.

## One-pass population

Run `node scripts/populate-holistic-clarity.cjs` from the repository root after the complete private intake lands. The script checks all 44 identities, filenames, positions and file checksums, orders each module and its lessons and attaches separate resources. It writes the three outputs to `.staging-private/holistic-clarity/drafts/` together after successful validation.

- `course-draft.json` contains the draft lessons with original titles, text, questions, media and resources.
- `holistic-clarity-import-ledger.csv` is the updated private ledger with exact destination, original retrieval URL, state and draft location for each source. Module 1 rows are `complete draft` after the full intake validates. Subsequent modules are `structured draft`.
- `population-record.json` records `populated: true`, source ID, file checksum and exact draft location for every input row.

The dry-run command `node scripts/populate-holistic-clarity.cjs --dry-run` exercises the same population entry point with 44 synthetic stand-ins in a temporary directory and prints the evidence quoted in the [Round 9 record](HOLISTIC_CLARITY_R9_EVIDENCE.md). A failed validation leaves the final output absent. A repeat successful run preserves the existing draft and acceptance record by stopping before any write.

The only input the Holistic Clarity transport and local population line still needs is the transported content itself, arriving through DT. That is a supply state, not a register blocker. It includes the original 44-file archive, complete course outline and resource placements in the exact intake format above.
