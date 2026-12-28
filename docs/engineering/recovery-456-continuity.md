# Draft #456 · Nonbilling checks · 28 December 2026

Offline review of the changes based on `37b7181`. The [held evidence](recovery-held-evidence.md) records the three outstanding hosted items. No hosted proof, SQL installation or permission change is included.

## Preview history

The [minimum](../../scripts/staging/recovery/check/preserved-456.json) covers 39 earlier ordinary previews, including `6b3257f04d8b1d51ad2cf6dd`. The earlier inventory contained 38. Two read-only metadata captures agreed on 117 Netlify checks, 78 statuses and all 39 commit and deployment pairs. The SHA-256 of the reviewed projection is `cf5636a810adb48753c879e4a748aa066c90c397b7e88cd8be231909dd585637`. The [offline comparison](../../scripts/staging/recovery/check/preview-review.mjs) also verifies that all earlier commits, checks, statuses and deployment rows match the saved archive plus the separately retained parent observation. Its strict comparison requires the same row order and exact projection at both reads. The review fixes the fingerprints of the prior archive, its separate tip, and both new captures in the comparison code. This prevents a newly computed fingerprint from replacing historical evidence. Matching files still cannot rule out omissions by the source services.

A disposable deployment is bound to one authenticated exercise in the loaded module before the first decision read. An abandoned attempt or stop cannot free its deployment for reassignment. Caller rejection alone cannot reserve a deployment. An empty or incomplete response confers no grant.

## Successive reviews

The [offline audit](../../scripts/staging/recovery/check/proof-evidence.mjs) compares two independently retained reviews. Each has a separate fingerprint covering the exercise records, partial observations, full registers and worker traces. The later review must include a new exercise and retain the earlier files in their original order. A later export can be internally consistent after losing an observation. Nine synthetic cases passed an isolated review but failed the comparison with the earlier evidence. They include a missing unlisted deployment observation, a lost abandoned reservation observation and a reassigned transport identifier. This comparison cannot establish what a source never recorded.

## Reader evidence

Each handler binds its worker ID before the first asynchronous decision read. A change retires pending receipts from that handler. An interrupted read or stop never frees the ID for another handler in that module. The reader and offline audit both reject the five known sibling deployment IDs as transport identifiers.

A trusted local stop or unavailable stop setting on a bound handler closes that exercise across handlers, including pending reads. Other local input faults still retire the affected handler. The module retains up to 1,024 exercise and deployment pairs. It can accept at most 256 distinct transport identifiers per exercise. Its single set of at most 262,144 digests also retains identifiers rejected beyond an exercise limit, so they cannot count as fresh on another exercise. A full set denies further observations without eviction.

After trusted input and deadline checks, a response identifier is retained before checking the remaining response metadata, including scope changes during streaming. The reader excludes the reviewed preview IDs and commits as well as digests of observed exercises, deployments, heads, worker IDs, requests, nonces and policy digests. These exclusions apply even to pending or interrupted requests. Their separate budget covers the reviewed minimum plus 1,024 bindings and up to four new identities per read for 256 reads each. Capacity exhaustion denies further observations. Independently recorded transport digests in the offline audit must differ from the digests of all supplied worker, request, decision, deployment, commit and reservation identifiers. These exclusions apply across earlier and later exercises, unlisted builds and abandoned reservations in the supplied records. The audit rejects byte arrays with shadowed length, offset or backing storage fields.

The request checks both transport observations against known identities again before returning a nonbilling success. Earlier observations can become ineligible during an overlapping read. The final handoff belongs to one handler and one original receipt. A copy or a second consumption fails. A valid stop or later revision still counts even when transport evidence is inconsistent.

Each response freezes its envelope, trace, read list and individual observations. At final consumption the handler rechecks the local reader, operator, site, exercise and preview plus the stop setting. A change invalidates the outstanding response. A failed delivery check consumes that handoff. The check makes no additional remote request.

## Local process comparison

The [process tests](../../scripts/staging/recovery/proof-process.test.mjs) use synthetic digests and independent Node processes with empty environments and network access disabled. All three processes considered the same transport ID fresh in memory. The [local journal](../../scripts/staging/recovery/check/transport-journal.mjs) recorded it just once. Restart and exit before acknowledgment left the recorded ID spent. A receipt pins the reader, generation, capacity, slot count and ordered prefix for later comparisons. Swapping, truncating or replacing a retained slot fails that comparison.

The test fixture writes a reservation in a separate sibling directory before creating either of the two primary files. During a restart, it reconciles the count, order, generation and content of both directories. A preserved reservation detects loss of both primary files even before the worker acknowledges an append. An interrupted append blocks further acceptance. No worker repairs or frees a slot.

Each retained checkpoint now binds file identity as well as contents for both directory bindings and each recorded slot. The next claim also covers the preceding slot. Recreating a covered file with identical bytes fails the comparison. The most recent slot has no independent file identity anchor until a checkpoint is retained or a later claim covers it.

Both directories share a local filesystem. If all three files disappear, a receipt saved after the append can detect the loss. Without that receipt, the remaining empty history is indistinguishable from a genuinely empty generation. No hosted request uses this local fixture. It cannot issue a grant.

## Evidence limits

The offline build requires at least 1,467 focused checks and 41 other recovery and UI checks. The tests use synthetic decisions with networking disabled. The deployed code still has only process-local memory. Cross-process prevention on hosted workers is unproven. An offline comparison cannot establish the source of a digest or detect a reservation missing from every record. Complete deployment history and hosted reader binding remain unproven.

H5 still requires a separate day 7 failure email. The terminal past-due notice cannot satisfy it. H7 still lacks verified settlement and a reconciled refund. H10 still lacks a funded isolated TEST gift service. Both SQL overlays remain unchanged and uninstalled. Decisions 01–04, prerequisite B and Phase B remain held for David.
