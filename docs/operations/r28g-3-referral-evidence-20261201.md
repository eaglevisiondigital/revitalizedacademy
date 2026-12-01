# Round 28 referral proof

## Opening evidence from R28-1

> Round 27 recorded 0 of 27 links attempted, 0 passed, 0 failed, 27 unattempted, and 0 click or touch receipts. The R27-3 record says, "The protected inventory containing the exact current URL, expected Health Advocate attribution, and item-level evidence for each row was unavailable to this task." Share Center Engineering owns the protected 27-row inventory. Private Release Custody owns the exact Archive 3 package, and Netlify Release owns the matched isolated preview with both required functions.

[R28-1 at 2c262c6][opening] was fetched and bound to the GitHub branch head before the production checks.

## Production result

**NOT PROVEN.** Production: 27 required links, 0 attempted, 0 passed, 0 failed, 27 unattempted, and 0 click or touch receipts. The 27 slots below each lack a current protected URL and expected Health Advocate attribution. Share Center Engineering owns the exact return. The production deploy function read and anonymous controls below establish reachable landing paths and the deployed function inventory.

### Production controls

Read-only Netlify management evidence at approximately 02:57 CST on 2026-12-01 for [locked production deploy][production]: `currentDeploy=6b08f18e7db6bef5873e5d1e current=current context=production state=ready locked=true functions=15`. The required function filter was `affiliate-friday-referral` only, digest `6ceb229b34f295c279681fd0945ccf443f462d4ddda1fc5c51d8eecc1b94f123`, with routes `/r/:code` and `/api/affiliate-referral/vitality`. Production builds requiring `social-share` would need a separately authorized package rollout from Netlify Release after isolated acceptance and David's word. There is no per-link production result assigning any canonical row to that missing function.

Fresh signed-out landing GETs were made without referral identifiers, query parameters, or sessions. These controls were excluded from the 27-link arithmetic.

| Surface | Time on 2026-12-01 | Quoted output |
| --- | --- | --- |
| Production | 02:56:52 CST | `/ CONNECT=200 HTTP=200 curl_exit=0 request_id=01M8RD4DBB6N1HHXN3RF7SRNBN` |
| Production | 02:56:52 CST | `/health-hope-live CONNECT=200 HTTP=200 curl_exit=0 request_id=01M8RD4DJ36442ZMV4X6E41XCR` |
| Production | 02:56:52 CST | `/consult.html CONNECT=200 HTTP=200 curl_exit=0 request_id=01M8RD4DSCZJ0TC1DNZ6SN5X9G` |

## Hosted preview release and input custody

Netlify management reads of hosted review deploys at approximately 02:54 and 02:57 CST on 2026-12-01 returned the following. The function filter included only `affiliate-friday-referral` and `social-share`.

| Surface | Exact deploy and source | Quoted function inventory |
| --- | --- | --- |
| Hosted preview | [#92][preview92], `6b0c1f0ebd18819b88c1e767`, GitHub head `af1070f8b969960141b0183fce98e1b403f8b9b2` | `state=ready`, `functions=15`, matched `affiliate-friday-referral` only, digest `157fb51d0720331aa5c98909450b1725e24e1511ad46e7223ccdcfe7eae01674`. The [Round 26 binding record][r26] also identifies production data binding. |
| Hosted preview | [#218][preview218], `6b0e3309723e98137e463846`, GitHub head `212e1a623134832a28746992172358b852b73b3e` | `state=ready`, `functions=6`, matched `[]`. |
| Hosted preview | Five most recent ready PR deploys on the production-linked Netlify project | `checked=5`, `both_required_functions=0`, matched `[]` in each. IDs: `6b0e6c25cfb85dae439a0f23`, `6b0e6181c0eb627aacc1bb7d`, `6b0e3ec0b9aa16cd48aefe72`, `6b0e34f73715a538a2642a35`, `6b0e3353814431a6a32dbd79`. |
| Hosted beta | Five most recent ready builds on the staging Netlify project | `checked=5`, `both_required_functions=0`, `functions=0` in each. IDs: `6b0ad81ef4fc0d27e3300010`, `6b0ad8074d52b5a1c0a36d71`, `6b0ad6ec62b22da7f690f260`, `6b0ad5e5b92afcdc80e78ad5`, `6b0ad5b515f4886f46b28180`. |

The hosted preview #92 root control at 02:57:13 CST returned `preview #92 / CONNECT=200 HTTP=200 curl_exit=0`. Local inspection of the five documented deployment input paths found only the top-level referral handler at #163 and none of those paths at the #218 head. The hash-bound recovered shared module is absent from both of those GitHub trees. [#163 incident record][recovery] [#218 source][candidate218]

- **Netlify Release, isolated hosted preview BLOCKED.** Return an approved isolated candidate with pinned branch and full SHA, immutable Netlify deploy and verified preview-only data binding, observed egress and landing controls, live route and function inventories for both required functions, and digests reconciled to the approved archive. An authorized fictional touch with a correlated receipt on that exact candidate closes the hosted acceptance. Each of the 27 inventory positions lacks this hosted coverage. The required complete package depends on the archive return below. [R27-3 inventory][r27] [R26-3 release contract][r26]
- **Share Center Engineering, production slots 01 through 27 BLOCKED.** Return the existing `r21-3-canonical-inventory.json` through protected custody with 27 distinct current URLs, each row's expected Health Advocate and destination, the current applicability and issuance record, and whether a click or touch receipt is required. Bound receipts stay in protected custody. The historic `rows=27 uniqueUrls=27 matching_issuance_receipts=11` record supplies counts and prior provenance. [R21-3 inventory][r21] [R27-3 receipt run sheet][r27]
- **Private Release Custody, archive for isolated preview slots 01 through 27 BLOCKED.** Return the exact authorized Archive 3 source ZIP, SHA-256 `4685cb240df80fadcac32dd7f69e7f4cbf8ab571f86f7ebe3365b65ca8283c8a`, and its matched release package and manifest to Netlify Release via protected custody. The original shared module is pinned at SHA-256 `101d34fb05c7a6b7abd1c9f2a636a9ed83f8d4843306113580811d84a98fc9d9` and the repaired module at `a79a724da84563d2dc7c3c1a2cef3692ddb2b36f5020ae2cab9a731cc4f970f9`. This is a release artifact blocker for hosted preview, separate from the per-link production inventory blocker. [Exact source and package record in #163][recovery]

Fresh custody discovery at approximately 02:54 CST on 2026-12-01 returned `scoped filename candidates=0` in the available local attachments, library, shared and scratch paths, excluding tool caches. Connected Drive metadata returned `results=0` for the exact inventory filename, `canonical inventory`, `Archive 3`, and `referral-repair`. Connected Basecamp search returned `results=0` for the exact inventory filename, `canonical inventory`, and `Archive 3`. These results cover the task's accessible surfaces. The custodian returns above remain open.

## Production link reconciliation

The numbered positions and destination classes follow the committed [R27-3 run sheet][r27]. Its manual harness contains the navigation, receipt and counting steps. R28-1's standalone executable harness record gap remains historical. The production attempt needs each protected URL and expected attribution under either execution format. Each production row explicitly records the missing input and holder. When a row is supplied, run the committed signed-out navigation in its own fresh context and record the status chain, observed destination, expected versus observed attribution, and click or touch receipt if required by that row's design. Referral Engineering owns execution and receipt correlation.

| Inventory position | Roster slot | Expected landing path | Production disposition | Exact blocker and owner |
| --- | --- | --- | --- | --- |
| 01 | 1 | `/` | Unattempted | Exact approved URL, expected Health Advocate, and touch applicability missing. Share Center Engineering owns the protected row. |
| 02 | 1 | `/health-hope-live` | Unattempted | Exact approved URL, expected Health Advocate, and touch applicability missing. Share Center Engineering owns the protected row. |
| 03 | 1 | `/consult.html` | Unattempted | Exact approved URL, expected Health Advocate, and touch applicability missing. Share Center Engineering owns the protected row. |
| 04 | 2 | `/` | Unattempted | Exact approved URL, expected Health Advocate, and touch applicability missing. Share Center Engineering owns the protected row. |
| 05 | 2 | `/health-hope-live` | Unattempted | Exact approved URL, expected Health Advocate, and touch applicability missing. Share Center Engineering owns the protected row. |
| 06 | 2 | `/consult.html` | Unattempted | Exact approved URL, expected Health Advocate, and touch applicability missing. Share Center Engineering owns the protected row. |
| 07 | 3 | `/` | Unattempted | Exact approved URL, expected Health Advocate, and touch applicability missing. Share Center Engineering owns the protected row. |
| 08 | 3 | `/health-hope-live` | Unattempted | Exact approved URL, expected Health Advocate, and touch applicability missing. Share Center Engineering owns the protected row. |
| 09 | 3 | `/consult.html` | Unattempted | Exact approved URL, expected Health Advocate, and touch applicability missing. Share Center Engineering owns the protected row. |
| 10 | 4 | `/` | Unattempted | Exact approved URL, expected Health Advocate, and touch applicability missing. Share Center Engineering owns the protected row. |
| 11 | 4 | `/health-hope-live` | Unattempted | Exact approved URL, expected Health Advocate, and touch applicability missing. Share Center Engineering owns the protected row. |
| 12 | 4 | `/consult.html` | Unattempted | Exact approved URL, expected Health Advocate, and touch applicability missing. Share Center Engineering owns the protected row. |
| 13 | 5 | `/` | Unattempted | Exact approved URL, expected Health Advocate, and touch applicability missing. Share Center Engineering owns the protected row. |
| 14 | 5 | `/health-hope-live` | Unattempted | Exact approved URL, expected Health Advocate, and touch applicability missing. Share Center Engineering owns the protected row. |
| 15 | 5 | `/consult.html` | Unattempted | Exact approved URL, expected Health Advocate, and touch applicability missing. Share Center Engineering owns the protected row. |
| 16 | 6 | `/` | Unattempted | Exact approved URL, expected Health Advocate, and touch applicability missing. Share Center Engineering owns the protected row. |
| 17 | 6 | `/health-hope-live` | Unattempted | Exact approved URL, expected Health Advocate, and touch applicability missing. Share Center Engineering owns the protected row. |
| 18 | 6 | `/consult.html` | Unattempted | Exact approved URL, expected Health Advocate, and touch applicability missing. Share Center Engineering owns the protected row. |
| 19 | 7 | `/` | Unattempted | Exact approved URL, expected Health Advocate, and touch applicability missing. Share Center Engineering owns the protected row. |
| 20 | 7 | `/health-hope-live` | Unattempted | Exact approved URL, expected Health Advocate, and touch applicability missing. Share Center Engineering owns the protected row. |
| 21 | 7 | `/consult.html` | Unattempted | Exact approved URL, expected Health Advocate, and touch applicability missing. Share Center Engineering owns the protected row. |
| 22 | 8 | `/` | Unattempted | Exact approved URL, expected Health Advocate, and touch applicability missing. Share Center Engineering owns the protected row. |
| 23 | 8 | `/health-hope-live` | Unattempted | Exact approved URL, expected Health Advocate, and touch applicability missing. Share Center Engineering owns the protected row. |
| 24 | 8 | `/consult.html` | Unattempted | Exact approved URL, expected Health Advocate, and touch applicability missing. Share Center Engineering owns the protected row. |
| 25 | 9 | `/` | Unattempted | Exact approved URL, expected Health Advocate, and touch applicability missing. Share Center Engineering owns the protected row. |
| 26 | 9 | `/health-hope-live` | Unattempted | Exact approved URL, expected Health Advocate, and touch applicability missing. Share Center Engineering owns the protected row. |
| 27 | 9 | `/consult.html` | Unattempted | Exact approved URL, expected Health Advocate, and touch applicability missing. Share Center Engineering owns the protected row. |

`27 = 0 attempted + 27 unattempted` and `0 attempted = 0 passed + 0 failed`. The production proof remains **NOT PROVEN** pending the protected inventory and the resulting item-level execution receipts. Production attribution and click or touch cannot be assessed for any slot from the available inputs.

[opening]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/2c262c675073e500df5b293a812ce35cf754a1ac/docs/operations/r28g-1-record-20261201.md#referral-links
[candidate218]: https://github.com/eaglevisiondigital/revitalizedacademy/tree/212e1a623134832a28746992172358b852b73b3e
[r27]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/46b92adcf0896242d34ca3c9a1be8e0a5e3bb4a1/docs/operations/r27g-3-referral-evidence-20261201.md
[r26]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/de4233440dd49e8881157ef26c61b4eff9d96ae6/docs/operations/r26g-3-referral-evidence-20261201.md
[r21]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/1fd12c2925edd8331a94fc749776a302e5f8227f/docs/RVA_ROUND21_R21-3_REFERRAL_READINESS.md#hosted-acceptance-staging
[recovery]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/d4598c5e01c2bdf9abdbc5ae9ff50830ab98e557/docs/deployment-evidence/2026-11-30-office-recovery/referral-repair.md
[production]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b08f18e7db6bef5873e5d1e
[preview92]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b0c1f0ebd18819b88c1e767
[preview218]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b0e3309723e98137e463846
