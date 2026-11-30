# Round 11 Holistic Clarity transport and population

The [transport ledger](holistic-clarity-import-ledger.csv) lists every source record by ID, exact filename, original order, retrieval location, destination status and ledger state. The [source inventory](holistic-clarity-source-inventory.json) independently pins all 44 identities. Verified 44 of 44 ledger rows against it. All 44 remain `content-not-in-repo`. Slot 2 identifies **Welcome To Holistic Clarity** and still needs its source-verified placement. The original course outline and resource placements supply the destination for the other 43 records. Slot 39 identifies `10454240767 / M.O.M.E.N.T.U.M._Plan_Builder_Worksheet_MK3_Fillable.pdf`.

## Transport through DT

1. Deliver the original files under `.staging-private/holistic-clarity/archive/<exact filename>` and retain the original course outline and placements as private provenance.
2. Deliver `.staging-private/holistic-clarity/manifest.json` in the [committed intake format](HOLISTIC_CLARITY_R9_TRANSPORT_AND_POPULATION.md#intake). Every record needs its ledger ID, source order, filename and SHA-256 of the exact bytes plus its source-verified module and lesson coordinates and titles. Lesson rows carry verbatim written content, original HTTPS recording or null, ordered questions and resources. Resource rows carry the original title and HTTPS link and the exact lesson coordinates. Preserve original YouTube and Mighty Networks URLs.

## Population after intake

From the repository root, execute `node scripts/populate-holistic-clarity.cjs` once. It validates all 44 inputs before writing a course draft, updated private ledger and population record together under `.staging-private/holistic-clarity/drafts/`. The ledger records complete-draft status for Module 1 and structured-draft status for subsequent modules. The population record identifies each source, file digest and structured draft placement. The private outputs hold the original materials.

The same entry point ran with `--dry-run` in Round 11 on 44 synthetic stand-ins. See the [execution record](HOLISTIC_CLARITY_R11_EVIDENCE.md#transport-and-module-1). The only input the Holistic Clarity transport and local population line still needs is the transported content itself, arriving through DT. That is a supply state, not a register blocker.
