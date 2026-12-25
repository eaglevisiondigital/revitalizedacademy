# V4 generator and Founder review tests

The generator runs offline. The working tree contains no private feedback bundle, client submission, saved report, login or service credential. The worker accepts injected storage and knowledge base adapters. This package contains no deployment, migration, external client, live job or release operation. The tests use in-memory adapters.

## V4 output checks

The shared private generator runs these checks on every call to `HeldReview.finish`, independent of the case, KB batch or audience. The source lists and plan remain part of the held Founder document. The worker reads the formatted text again and checks the receipt before accepting the generation stage.

* `HeldReview.card` requires one to three distinct, single-line steps. The finished document must have exactly 12 named, scored cards with sequential step numbers. A missing, extra or nested numbered step stops the run.
* The Whole Person snapshot is built from the intake and placed first in Source answers. Primary goals and the 90-day goal must be present. Optional fields are included when supplied. The generator rejects a supplied snapshot if it differs from the intake. Multiline values are quoted on one line to keep an answer from becoming a report heading. In the current Founder viewer the snapshot is expanded above the 12 Driver disclosures.
* Write emergency instructions directly wherever needed. The generator rejects references to missing or removable safety text in the overview, other sections and plan. Tests cover the former Functional Training pointer, differences in case, punctuation and spacing, and a direct emergency response.
* `v4_output.lead_preview` builds a new object with only `drivers`, each with `driver` and `steps`. It rechecks the actual document and rejects plan headings, day labels and direct copies of daily instructions. It never serializes the private report, history, assessment, coach plan or notes to that preview. The generator includes the preview digest, step counts and snapshot digest in the private receipt. This is a local preview, with no grant or release operation.

The staff save service accepts subsequent text edits. Any eventual serving integration needs to verify the final approved revision and audience on the server and run the checks again on the saved text. No public service for these V4 previews is part of this branch. The existing public sample, assessment completion and paid member route keep their existing behavior.

The default test command includes synthetic output, Founder viewer and public route checks. For full generator and private worker regressions, set `RVA_FEEDBACK_DIR` to the private directory with the two pinned attachments and verified question receipt, then run `npm run test:roadmap-outputs`. The private-input exercises use fictional responses. Never commit the attachments, intake, held reports or private job receipts.

### Coaching and safety

`v4_output.check_safety` checks for routine medical directions as well as references to instructions elsewhere. `HeldReview.card` checks findings, explanations, steps and review text. `HeldReview.plan` checks all phases and the coaching text. `HeldReview.finish` checks the whole authored document before returning a receipt. The learning worker checks again against the actual text. An unsupported direction stops generation for revision. The check never rewrites or deletes a sentence.

“Consult your doctor before beginning this routine.” fails. “For sudden or severe trouble breathing, chest pain or pressure, or fainting, call emergency services.” passes unchanged. The rules match wording and specific safety reasons. They cannot interpret every possible phrase or determine whether a person needs care. Reviewers must still check the evidence and meaning. The source answers remain verbatim.

### Run the fictional example

Use Node 24, npm and Python 3.12. The first three commands exercise the questionnaire mapping, reference checks and viewer tests on a clean checkout. The tests that use the private feedback files run separately below.

```sh
npm ci --ignore-scripts
python3 -B tests/v4_sources_test.py Sources
npm run test:roadmap-outputs
```

For the additional integration tests, set `RVA_FEEDBACK_DIR` to the verified private input directory outside the checkout. It holds the two source files, prompt receipt and signed-off local loader for the 16 additional records. Keep the private knowledge base and all generated artifacts outside the repository and the site. The optional learning manifest path requires a trusted `RVA_ROADMAP_KB_PAGE_ID` for a non-simulated load.

```sh
npm run test:roadmap-outputs
PRIVATE=$(mktemp -d)
python3 -B scripts/backend/v4_lead_example.py --feedback-dir "$RVA_FEEDBACK_DIR" --destination "$PRIVATE/example" --audience synthetic-non-client
python3 -B tests/verify_v4_driver_sources.py "$PRIVATE/example"
node tests/v4-driver-cards.cjs < "$PRIVATE/example/held.json"
```
