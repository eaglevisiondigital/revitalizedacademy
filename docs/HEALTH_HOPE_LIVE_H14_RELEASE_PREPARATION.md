# Health & Hope Live H14 release preparation

The release package is held pending the approved item 4 wording and its immutable preview URL. This branch contains the release record. The deployable copy delta and acceptance evidence will be attached after verification.

| Evidence | Value |
| --- | --- |
| Repository baseline | `79debed92925b920f9052d9c522a796bbf929223` |
| Locked production deploy observed on November 29, 2026 | [6b08f18e7db6bef5873e5d1e](https://app.netlify.com/projects/revitalizedacademy/deploys/6b08f18e7db6bef5873e5d1e) |
| Production source provenance | Netlify `commit_ref` is null for the API deploy |
| Production function inventory | 15 functions, including Health & Hope Live, its retention function, and its worker |
| Historical Health & Hope Live source checks | `42bfbd0cbd95b28ea5d27c17b3aecaf9fa99c8f9`, 36 passing tests and a 448-file local build |
| Item 4 expected text and preview fingerprint | Pending the acceptance checklist or preview and approved wording |

The historical test command was `node --test tests/health-hope-live.test.mjs tests/health-hope-live-scope.cjs tests/health-hope-live-release-integrity.cjs`, followed by `npm run build:production-vitality`. These checks cover the historical source only.

## Package assembly

1. Record the approved wording, page and element, the exact preview deploy ID, and the source commit. Read the rendered copy and verify the affected page at desktop and mobile widths. Capture the evidence without submitting registration or contacting participants.
2. Snapshot the production deploy that is current at package assembly. Diff the approved preview copy against that deploy. Package only the file changes needed for item 4 and record each original and candidate SHA-256.
3. Compare the resulting full manifest against the live snapshot. Every file outside the copy delta must retain its digest. Compare all 15 function digests, route metadata and schedules against that snapshot. Reconcile against any Advocate Office incident release that supersedes the recorded baseline.
4. Attach the immutable candidate manifest, copy evidence, collateral smoke tests, and rollback deploy ID. Keep the release package unpublished.

The older website release package is a reference for artifact layout. Its file and function inventory predates the current production baseline.
