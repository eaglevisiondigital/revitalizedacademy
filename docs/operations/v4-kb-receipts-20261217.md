# Knowledge Base byte receipts · December 17, 2026

The [December 16 inventory](../../config/roadmap-v4-inventory.json) remains pinned at 130 complete records and 37 metadata-only records. I independently matched the original commitments for all 107 complete uploads, 23 HTML documents and two separately indexed comments. The [supplement](../../config/roadmap-v4-kb-receipts.json) binds all 37 remaining upload identities to their expected file names and exact byte counts. One newly verified ZIP matched its sole current version and passed the archive integrity check. **131 of 167 records now have content hashes.** The remaining 36 were located. The connector truncated 33 texts, returned no bytes for two PDFs and reported one oversized PDF. The direct file host was inaccessible.

An independently retrieved PDF matched the expected length of two records and 13 embedded image files in Git history. Without a full-file comparison against each original, those records remain outstanding. Identical titles and file sizes alone cannot prove equality.

## Offline intake

Run from the repository root on Node 24. The first command prints pinned counts only. The second verifies a local export and prints one-way commitments for candidate additions. The tool does not change the repository, contact a service, assign a score or grant access.

```sh
node scripts/backend/v4-kb-receipts.cjs
node scripts/backend/v4-kb-receipts.cjs /absolute/private/export
node --test tests/v4-kb-receipts.cjs tests/v4-source-inventory.cjs
```

1. Keep the private intake template, source files and transport checksums outside the repository and any served directory. In a private working copy of the template, retain only rows with a verified original export. Save the resulting UTF-8 JSON array as `manifest.json`. The template covers all 36 outstanding uploads. A subset is accepted.
2. For each retained item, copy the exact unmodified file as `<n>.raw` in the same directory. Use its one-based original inventory position `n`, including separate files for duplicate titles. Compare the source version ID and length with the export. Populate `sha256` with the 64-character lowercase hexadecimal digest of that file from the trusted exporter. A self-generated digest of an untrusted copy cannot authenticate its origin.
3. The private fields are `n`, `id`, `folder`, `type`, `version`, `created`, `updated`, `basis`, `filename`, `byte_size` and `sha256`. Preserve the exact original timestamps, filename characters and metadata basis. The type is `Upload`. A newer upload version requires a separate evidence review.
4. Read `intake.confirmed` as the count of files already pinned and verified again. Each `intake.candidates` entry identifies a newly checked byte commitment. Verify the export's provenance and compare each returned `ref` to the supplement before accepting its `byteRef`. A reviewed update needs a new supplement hash and expected test counts. The tool leaves the original inventory, candidate adoption and scoring status unchanged.

The [verifier](../../scripts/backend/v4-kb-receipts.cjs) binds each original version through the exact tuple in [the indexer](../../scripts/backend/v4-source-inventory.cjs). It additionally checks the SHA-256 of the UTF-8 JSON array `[ref, id, filename, byte_size]` against `metadataRef`. A matching payload replaces the final two fields in the original tuple with `upload-bytes` and its SHA-256 to derive `byteRef`. No private filenames, original content hashes, upload links or record IDs are published in the supplement. These checks establish file integrity only.
