Production serves deploy 6b08f18e, which predates the PR #163 fix, because the production build of bb35770 failed on the missing locked static sources.

# RVA General Round 36 R36-4 referral links

The opening line quotes the bundle's established blocker. GitHub `git ls-remote --heads origin` independently returned `main` at `bb35770b986bfd8a01601103818adabda407f8ca`, the Round 33 referral branch at `a4843411c732a042a990a2082840d1941a3a6a4f`, and the Round 35 referral branch at `99aae588d38941d0953cac7b900c9161ab563568`, all in `eaglevisiondigital/revitalizedacademy`. These branches carry the position inventory, counting template and named custody. [Round 33 referral record][r33] [Round 35 referral record][r35]

## Production release gate

Netlify's production project read for the bundle's ID `3e04f7d9-7ba8-4cc9-97ed-4b5d2cfc7d31` returned `Failed to fetch API: 404`. The Round 35 record's alternate project ID `ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06` returned site `revitalizedacademy`, primary URL `https://revitalizedacademy.com`, and current deploy `6b08f18e7db6bef5873e5d1e`. The same site's deploy record returned `state=ready context=production locked=true commit_ref=null published_at=2026-11-27T03:02:06.229Z`, with 15 functions. The required-name filter returned `affiliate-friday-referral` digest `6ceb229b34f295c279681fd0945ccf443f462d4ddda1fc5c51d8eecc1b94f123`. `social-share` was absent. Netlify Release owns confirming any project identifier discrepancy for release operations. [Current production deploy][prod] [Round 35 Netlify evidence][r35]

The production deploy record for build `6b0ecbcc88bebad999b2a669` on the same project returned deploy `6b0ecbcc88bebad999b2a66b`, `context=production state=error commit_ref=bb35770b986bfd8a01601103818adabda407f8ca published_at=null`. Its raw API error is `Failed during stage 'building site': Build script returned non-zero exit code: 2`. The source error when the production build variable is absent is `RVA_LOCKED_STATIC_DIR is required. Recover the locked deploy with npm run recover:locked-static; the historical public-file manifest is not a safe recovery build input.` R36-1 owns recovery and R36-2 owns the build. The failed build never became current. DT owns publishing an eligible build and returning its immutable deploy ID, verified commit and publication confirmation. [Failed production deploy][failed] [Production build script][build]

The following read-only GET controls at 2026-12-01 08:48:38 CST ran against the currently served production origin. Each had `curl_exit=0`. The three public landing controls and signed-out input retrieval are reachability and gate evidence. They yielded zero referral attempts, attributions, eligibility or touch receipts.

| Surface | GET path | Quoted response |
| --- | --- | --- |
| Production | `/` | `CONNECT=200 HTTP=200 request_id=01M8S18GQNW9RCHQPN9FKEYR5Q` |
| Production | `/health-hope-live` | `CONNECT=200 HTTP=200 request_id=01M8S18GR1FMMGR6QSK96N38AX` |
| Production | `/consult.html` | `CONNECT=200 HTTP=200 request_id=01M8S18GQQZB8972S7PVTYQFE5` |
| Production | `/api/affiliate-office/session` | `CONNECT=200 HTTP=401 request_id=01M8S18GQ74CEPGTPCT9BG3EMB {"error":"sign_in_required"}` |
| Production | `/api/affiliate-office/links` | `CONNECT=200 HTTP=404 request_id=01M8S18GPB2SZPNRA4NDDH44M8 {"error":"not_available"}` |

## Isolated hosted preview and protected inputs

Netlify's two authorized referral preview checks returned the following inventory and root availability. The shell probes ran at 2026-12-01 08:48:38 CST. Each candidate lacks at least one of the two required functions. Netlify Release owns the preview with both functions, approved source and function/route digests, preview-only data binding, and ready immutable deploy ID. Preview Policy owns the eligible fictional touch fixture. Managed Environment Engineering owns the `CONNECT tunnel failed, response 403` on preview #218 if an eligible deployed candidate requires a new allowlist entry. Neither tested preview qualifies for visitor or touch writes.

| Surface | Deploy and inventory | Root GET |
| --- | --- | --- |
| Hosted Deploy Preview #92 | `6b0c1f0ebd18819b88c1e767`, `af1070f8b969960141b0183fce98e1b403f8b9b2`, ready, unpublished, 15 functions. Required-name filter returned `affiliate-friday-referral` only, digest `157fb51d0720331aa5c98909450b1725e24e1511ad46e7223ccdcfe7eae01674`. [Deploy][prev92] | `CONNECT=200 HTTP=200 request_id=01M8S18GWG2HQTA84A3TQJ343M curl_exit=0` |
| Hosted Deploy Preview #218 | `6b0e3309723e98137e463846`, `212e1a623134832a28746992172358b852b73b3e`, ready, unpublished, six functions. The required-name filter returned `[]`. [Deploy][prev218] | `CONNECT=403 HTTP=000 curl_exit=56`, `curl: (56) CONNECT tunnel failed, response 403` |

The other bundle-supplied preview host `6b0dbeff3a693f25d01bec26` returned `CONNECT=200 HTTP=500` at 08:47:18 CST before Netlify metadata identified `review_id=160`. It belongs to the separate Scheduling line and was excluded as soon as its identity was known. The repository's `build:office-preview` entry is an Office-only build with `affiliateReferralsEnabled: false`. It cannot supply this handoff's isolated two-function deployment. The handoff's shell exposed no `NETLIFY_AUTH_TOKEN` or `NETLIFY_ACCESS_TOKEN` and no Netlify CLI. The connected deploy tools exposed deploy metadata reads. [Office-only builder][preview-build] [Round 35 exact-release prerequisites][r35]

- Share Center Engineering owns the protected `r21-3-canonical-inventory.json` or a current approved export, with the actual URL, expected destination and Health Advocate, issuance status, and click or touch applicability for each position 01-27. The local attachments, Library, shared and scratch filename check returned no matching inventory, archive, or manifest files. Google Drive metadata for the exact filename and related names returned `results=[]`. The Round 21 custody record contains the aggregate `rows=27 uniqueUrls=27 matching_issuance_receipts=11`, and says that the file and selection query were saved in its protected handoff workspace. The inspected trees at the Round 21 head and current main did not expose that file. The signed-out Office retrieval controls above provided no production rows. [Round 21 protected custody][r21] [Round 35 referral record][r35]
- Private Release Custody owns approved Archive 3 (SHA-256 `4685cb240df80fadcac32dd7f69e7f4cbf8ab571f86f7ebe3365b65ca8283c8a`), its matched release manifest, and its protected transfer to Netlify Release. The located #163 contract expects exact shared source SHA-256 `101d34fb05c7a6b7abd1c9f2a636a9ed83f8d4843306113580811d84a98fc9d9` and repaired SHA-256 `a79a724da84563d2dc7c3c1a2cef3692ddb2b36f5020ae2cab9a731cc4f970f9`. Its GitHub Actions run `46503747509` returned `artifacts=[]`. The local filename and Drive metadata checks returned no archive or manifest. The exact-source test's raw skip reason was `Set RVA_RECOVERED_REFERRAL_ROOT to the verified private source`. This blocks the isolated preview for positions 01-27. [PR #163 exact-source contract][release] [GitHub Actions run][workflow]
- Referral Engineering owns linking canonical rows to `social-share` once the protected rows are delivered, then correlating attribution and applicable click or touch on the isolated and production surfaces. The authenticated Netlify inventory alone does not establish that a canonical row exercises that function. The standing reconciliation carries this as a record gap. [Round 33 owning record][r33]

## Local harness checks

The verified Round 27 run sheet specifies each protected row's fresh signed-out path, deploy ID, attempt timestamp, redirect statuses, HTML landing, expected and observed Health Advocate, and a correlated click or touch identifier where required. The counting script at the GitHub-verified Round 32 referral branch head `1988a77e06d2f060b1206e1cfb3681b5d073f64c` returned `Local reconciler syntax and 11 assertions passed, including 27 fictional successful rows. No network requests or actual receipts.` It exercised empty data, fully reconciled fictional arrivals, four failed-evidence classes, preview or wrong-deploy rejection, invalid timestamp rejection, and absent or duplicate approved input rejection. [Run sheet][run] [Counting script][reconcile]

The local command `node --test tests/affiliate-friday-referral.test.mjs tests/recovered-referral-repair.test.mjs` at `bb35770` returned `tests 18, pass 5, fail 0, skipped 13`. Private Release Custody owns the exact source needed by all 13 skips. The five local passes cover the reconstructed handler and source-hash guard. [Referral repair verification contract][release]

## Production referral disposition

**FAILED AT THE PUBLICATION AND APPROVED INVENTORY GATES.** `27 required = 0 attempted + 27 individually blocked before attempt`; `0 attempted = 0 passed + 0 failed`; zero attribution receipts and zero click or touch receipts. The locked production pointer, failed build and signed-out input evidence are quoted above. No eligible DT publish confirmation was supplied. All rows have a named block and exact return. There are no production attempt timestamps because none executed. Referral Engineering owns the ordinary visits once the blockers clear.

Each row below requires the DT publish confirmation for an eligible immutable deploy and Share Center Engineering's corresponding approved row with URL, expected destination, expected Health Advocate, issuance status and click or touch applicability. Private Release Custody and Netlify Release own the exact-source and isolated preview inputs for all 27 rows as described above.

| Position | Protected roster position | Landing class | Row-level blocking return |
| --- | --- | --- | --- |
| 01 | 1 | `/` | BLOCKED. Share Center Engineering owns approved row 01 with the fields above. DT owns publication confirmation. |
| 02 | 1 | `/health-hope-live` | BLOCKED. Share Center Engineering owns approved row 02 with the fields above. DT owns publication confirmation. |
| 03 | 1 | `/consult.html` | BLOCKED. Share Center Engineering owns approved row 03 with the fields above. DT owns publication confirmation. |
| 04 | 2 | `/` | BLOCKED. Share Center Engineering owns approved row 04 with the fields above. DT owns publication confirmation. |
| 05 | 2 | `/health-hope-live` | BLOCKED. Share Center Engineering owns approved row 05 with the fields above. DT owns publication confirmation. |
| 06 | 2 | `/consult.html` | BLOCKED. Share Center Engineering owns approved row 06 with the fields above. DT owns publication confirmation. |
| 07 | 3 | `/` | BLOCKED. Share Center Engineering owns approved row 07 with the fields above. DT owns publication confirmation. |
| 08 | 3 | `/health-hope-live` | BLOCKED. Share Center Engineering owns approved row 08 with the fields above. DT owns publication confirmation. |
| 09 | 3 | `/consult.html` | BLOCKED. Share Center Engineering owns approved row 09 with the fields above. DT owns publication confirmation. |
| 10 | 4 | `/` | BLOCKED. Share Center Engineering owns approved row 10 with the fields above. DT owns publication confirmation. |
| 11 | 4 | `/health-hope-live` | BLOCKED. Share Center Engineering owns approved row 11 with the fields above. DT owns publication confirmation. |
| 12 | 4 | `/consult.html` | BLOCKED. Share Center Engineering owns approved row 12 with the fields above. DT owns publication confirmation. |
| 13 | 5 | `/` | BLOCKED. Share Center Engineering owns approved row 13 with the fields above. DT owns publication confirmation. |
| 14 | 5 | `/health-hope-live` | BLOCKED. Share Center Engineering owns approved row 14 with the fields above. DT owns publication confirmation. |
| 15 | 5 | `/consult.html` | BLOCKED. Share Center Engineering owns approved row 15 with the fields above. DT owns publication confirmation. |
| 16 | 6 | `/` | BLOCKED. Share Center Engineering owns approved row 16 with the fields above. DT owns publication confirmation. |
| 17 | 6 | `/health-hope-live` | BLOCKED. Share Center Engineering owns approved row 17 with the fields above. DT owns publication confirmation. |
| 18 | 6 | `/consult.html` | BLOCKED. Share Center Engineering owns approved row 18 with the fields above. DT owns publication confirmation. |
| 19 | 7 | `/` | BLOCKED. Share Center Engineering owns approved row 19 with the fields above. DT owns publication confirmation. |
| 20 | 7 | `/health-hope-live` | BLOCKED. Share Center Engineering owns approved row 20 with the fields above. DT owns publication confirmation. |
| 21 | 7 | `/consult.html` | BLOCKED. Share Center Engineering owns approved row 21 with the fields above. DT owns publication confirmation. |
| 22 | 8 | `/` | BLOCKED. Share Center Engineering owns approved row 22 with the fields above. DT owns publication confirmation. |
| 23 | 8 | `/health-hope-live` | BLOCKED. Share Center Engineering owns approved row 23 with the fields above. DT owns publication confirmation. |
| 24 | 8 | `/consult.html` | BLOCKED. Share Center Engineering owns approved row 24 with the fields above. DT owns publication confirmation. |
| 25 | 9 | `/` | BLOCKED. Share Center Engineering owns approved row 25 with the fields above. DT owns publication confirmation. |
| 26 | 9 | `/health-hope-live` | BLOCKED. Share Center Engineering owns approved row 26 with the fields above. DT owns publication confirmation. |
| 27 | 9 | `/consult.html` | BLOCKED. Share Center Engineering owns approved row 27 with the fields above. DT owns publication confirmation. |

[prod]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b08f18e7db6bef5873e5d1e
[failed]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b0ecbcc88bebad999b2a66b
[prev92]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b0c1f0ebd18819b88c1e767
[prev218]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b0e3309723e98137e463846
[build]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/bb35770b986bfd8a01601103818adabda407f8ca/scripts/build-production-vitality.cjs
[preview-build]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/bb35770b986bfd8a01601103818adabda407f8ca/scripts/build-office-preview.cjs
[r33]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/a4843411c732a042a990a2082840d1941a3a6a4f/docs/operations/r33g-3-referral-evidence-20261201.md
[r35]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/99aae588d38941d0953cac7b900c9161ab563568/docs/operations/r35g-3-referral-evidence-20261201.md
[r21]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/1fd12c2925edd8331a94fc749776a302e5f8227f/docs/RVA_ROUND21_R21-3_REFERRAL_READINESS.md#hosted-acceptance-staging
[release]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/bb35770b986bfd8a01601103818adabda407f8ca/docs/deployment-evidence/2026-11-30-office-recovery/referral-repair.md
[workflow]: https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46503747509
[run]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/46b92adcf0896242d34ca3c9a1be8e0a5e3bb4a1/docs/operations/r27g-3-referral-evidence-20261201.md#staged-receipt-run-sheet
[reconcile]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/1988a77e06d2f060b1206e1cfb3681b5d073f64c/scripts/reconcile-referral-proof.cjs
