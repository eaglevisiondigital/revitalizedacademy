# Founder TEST reproducibility check

December 23, 2026 · Draft PR #424

**Keep generation and member release on hold.** The hosted corpus check verifies a single excerpt. It accepts one synthetic identity and cannot take a case ID. The private case page opens a saved original and handles Founder edits. Reading it again cannot establish that the API reproduced it.

## Compare one case without spending

Run the [operator check](../../scripts/backend/v4-reproducibility.mjs) only inside the private TEST service. It has no HTTP route. The [query](../../scripts/backend/v4-reproducibility.sql) needs the isolated Founder TEST schema plus the separate original draft and receipt tables. It reads one pinned original and checks for a matching runtime request, generation grant, input snapshot and saved revision. It never fetches answers, edits the original, invokes a writer, lists members or starts jobs.

1. Obtain the original report ID, document hash, input hash and provisional method hash from the trusted private record. Use the frozen original even when corrections arrive during review. Keep identifiers, scores and all returned data outside Git and application logs.
2. Call the operator check with an existing server-owned connection. The first four fields in the example identify the reference. If a draft exists, the last two are required. The operator must independently bind the original export to its normalized runtime input. These hashes cover different byte sequences. Do not copy the candidate's claimed source digest to establish that relationship.

```js
const result = await compareFounderTest(
  {mode: 'TEST', project: testProjectRef, pool: privateTestPool},
  {reportId, documentHash, sourceSha256, methodSha256, calibrationDigest, runtimeSourceDigest},
  verifiedFounderSession
);
```

3. A missing candidate returns `NO_API_DRAFT`. The thirteen API values, differences and parity stay null. The arithmetic bounds describe the scorer with no reported concern. Never use those endpoints as personal scores. An existing candidate must pass the normal live TEST session and grant checks, current runtime and writer checks, source binding, model and provider receipt checks.
4. Compare all thirteen numbers by stable Driver key. The signed difference is API minus original at the stored precision. For each difference, verify both methods and the underlying answer versions before assigning a cause. Distinguish a missing rule from a different adopted calculation or absent evidence. A changed hash alone does not establish a numerical cause.
5. Review the four ten-day blocks, daily regimen and tracker, milestones and end goal. Check the order of priorities, evidence for each action, practical follow-up, safety language and voice against the original. The checks establish structure and field membership. A human must assess the wording and clinical boundaries.

Even an exact numerical match returns a review requirement. The comparison has no release action. Keep the batch held until the standard is reproduced or every difference has been explained and accepted. Review of the original continues independently. Approval of that draft cannot accept a different API revision.

## What changed in TEST

The private draft insert now computes the request digest required by the hosted TEST schema. It uses the same grant, report, revisions, identities and source commitments as the TEST assessment status function. A second Founder can read the saved version under a separate valid grant. The read checks the original generation binding again.

The candidate writer keeps the two summary phases and four review dates. It adds a separate daily schedule, an end goal, a tracker, six regimen entries and a follow-up for each Driver. Each day cites a selected direction and its supporting fields. The private plan digest covers those additions. The reader still supports earlier plans. The new implementation and schema fingerprints remain unapproved. The historical adoption and recovery files are unchanged.

## Before a live run

The operator needs the original private intake and assessment, their independently verified revisions, the applicable question editions and a time-limited generation grant. Recover and verify the provisional scorer and policy. Resolve concern calculations, duplicate ownership, perceived limitations, stage and rounding rules with the Founders. A positive finding currently blocks scoring and both supported stage patterns require a positive finding.

Bind the approved runtime to the verified source bodies, reusable directions and authenticated correction replays. The December 22 manifest commitment alone supplies no retrieval service. Route a single authorized request through the private runtime with the required provider and a permitted cost arrangement. Keep the result separate from the original and its corrections. Read the saved result through the granted Founder session before comparison.

## Local verification

```sh
npm run test:v4
node --test tests/v4-test-corpus-preview.test.mjs tests/roadmap-founder-presentation-browser.cjs
```

The tests use fictional records, a disposable database and intercepted provider responses. The browser check uses local, intercepted navigation. These checks cannot establish personal score or narrative parity.
