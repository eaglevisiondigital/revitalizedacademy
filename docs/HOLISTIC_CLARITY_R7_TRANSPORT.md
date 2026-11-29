# Round 7 Holistic Clarity transport and population

The [existing ledger](holistic-clarity-import-ledger.csv) and [pinned Basecamp inventory](holistic-clarity-source-inventory.json) identify all original source records by position, ID, original filename and file-page URL. The ledger carries the destination evidence for each row. Slot 2 identifies the **Welcome To Holistic Clarity** lesson from its verified source. Its module and lesson positions and the other destinations require the original course outline and resource mappings. The file order does not establish course order or tell which lesson owns an attachment. Slot 39 requires the Basecamp file-page download because the connector cannot return its 20,303,996 bytes.

DT supplies the complete original 44-file archive and the original course outline and resource placements in the private intake. Follow the [Round 5 field contract](HOLISTIC_CLARITY_R5_TRANSPORT_AND_POPULATION.md) for each record's original source ID, filename, file order, SHA-256, destination module/lesson positions and titles. Save UTF-8 JSON at `.staging-private/holistic-clarity/manifest.json` and original bytes at `.staging-private/holistic-clarity/archive/<filename>`. Preserve the original ordering, text, questions and URLs. The [Round 6 transport record](HOLISTIC_CLARITY_R6_TRANSPORT.md) carries the verified Welcome checksum.

Each manifest row also accepts:

| Kind | Fields in addition to source identity and destination |
| --- | --- |
| `lesson` (default if omitted) | `contentHtml` with the verbatim text and order, `mediaUrl` with the original HTTPS recording or null, and the authored `questions` and `resources` arrays |
| `resource` | `resourceTitle` and `resourceUrl`, the exact original title and HTTPS resource link for the lesson at the specified module and lesson coordinates |

A resource-only file attaches to the destination lesson without creating a second lesson. If its source repeats an existing link with the same title, the record points to that entry. A destination without a lesson row fails validation. Two lesson rows at the same destination fail validation. Hold any use of a source spanning several lessons until the original outline establishes the mapping and it can be represented without duplicating archive identity.

From the repository root execute `node scripts/populate-holistic-clarity.cjs` once after the complete manifest and archive arrive. The command validates the pinned record identity and each archive checksum, then publishes the private draft directory as a unit containing `course-draft.json`, the generated final `holistic-clarity-import-ledger.csv`, and `population-record.json` with a source ID, state and precise draft location per row. Preserve the output as private working material. The synthetic dry run is `node scripts/populate-holistic-clarity.cjs --dry-run`.

Transport inventory and receipt validation are complete for the known file identities. The transport list cannot give the exact lesson mapped to each of the 44 files until the source-confirmed outline is supplied. The only input the transport and local population line still needs is the transported content itself, arriving through DT. It includes the source-confirmed mapping and manifest. That is a supply state, not a register blocker. The Module 1 preview deployment and fixture are separate proof inputs.
