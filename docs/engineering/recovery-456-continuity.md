# Draft #456 · Nonbilling checks · 28 December 2026

Offline review of the changes based on `58391ab`. The [held evidence](recovery-held-evidence.md) records the three outstanding hosted items. No hosted proof, SQL installation or permission change is included.

## Preview history

The [minimum](../../scripts/staging/recovery/check/preserved-456.json) covers 36 earlier ordinary previews, including `6b323c15251cd76179fd05e8`. The earlier inventory contained 35. Two read-only metadata captures agreed on 108 Netlify checks, 72 statuses and all 36 commit and deployment pairs. The SHA-256 of the reviewed projection is `305e9c1537e3fe1e036c0a75d95eff122e826c30e86a7b1c747ad05fc0fb9d65`. It retains the earlier archive and its separate parent observation.

A disposable deployment is bound to one authenticated exercise in the loaded module before the first decision read. An abandoned attempt or stop cannot free its deployment for reassignment. Caller rejection alone cannot reserve a deployment. An empty or incomplete response confers no grant.

## Reader evidence

A trusted local stop or unavailable stop setting on a bound handler closes that exercise across handlers, including pending reads. Other local input faults still retire the affected handler. The module retains up to 1,024 exercise and deployment pairs. It can accept at most 256 distinct transport identifiers per exercise. Its single set of at most 262,144 digests also retains identifiers rejected beyond an exercise limit, so they cannot count as fresh on another exercise. A full set denies further observations without eviction.

After trusted input and deadline checks, a response identifier is retained before checking the remaining response metadata, including scope changes during streaming. The reader excludes the reviewed preview IDs and commits as well as digests of observed exercises, deployments, heads, worker IDs, requests, nonces and policy digests. These exclusions apply even to pending or interrupted requests. Their separate budget covers the reviewed minimum plus 1,024 bindings and up to four new identities per read for 256 reads each. Capacity exhaustion denies further observations. Independently recorded transport digests in the offline audit must differ from the digests of all supplied worker, request, decision, deployment, commit and reservation identifiers. These exclusions apply across earlier and later exercises, unlisted builds and abandoned reservations in the supplied records. The audit rejects byte arrays with shadowed length, offset or backing storage fields.

## Local process comparison

The [process tests](../../scripts/staging/recovery/proof-process.test.mjs) use synthetic digests and independent Node processes with empty environments and network access disabled. All three processes considered the same transport ID fresh in memory. The [local journal](../../scripts/staging/recovery/check/transport-journal.mjs) recorded it just once. Restart and exit before acknowledgment left the recorded ID spent. A receipt pins the reader, generation, capacity, slot count and ordered prefix for later comparisons. Swapping, truncating or replacing a retained slot fails that comparison.

The journal is a test fixture only. It uses one private local directory and exclusive slot creation. It assumes a trusted coordinator retaining the latest receipt and a filesystem with exclusive creation semantics. Losing the directory and the receipt together, or omitting an observation from every source, defeats historical verification. It has no role in a hosted request and cannot issue a grant.

## Evidence limits

The offline build requires at least 1,276 focused checks and 41 other recovery and UI checks. The tests use synthetic decisions with networking disabled. The deployed code still has only process-local memory. Cross-process prevention on hosted workers is unproven. An offline comparison cannot establish the source of a digest or detect a reservation missing from every record. Complete deployment history and hosted reader binding remain unproven.

H5 still requires a separate day 7 failure email. The terminal past-due notice cannot satisfy it. H7 still lacks verified settlement and a reconciled refund. H10 still lacks a funded isolated TEST gift service. Both SQL overlays remain unchanged and uninstalled. Decisions 01–04, prerequisite B and Phase B remain held for David.
