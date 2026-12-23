# Member food search preview

Only Netlify deploy previews for `codex/rva-food-search-20261223` build this sample. The builder installs the locked PGlite dependency in temporary storage, and packages the public USDA sample. Each browser opens an in-memory PostgreSQL database. Both versions use the same rows, synthetic member and original USDA migration. Only the second includes the new search migration. The browser runs the selected search as `authenticated` in read-only mode. It intercepts the diary’s lookup locally. There is no hosted database, provider fallback, personal history or account access.

Open `/before/` and `/member/nutrition/` to compare results. The manifest at `/preview.json` identifies the PR, commit, SQL hashes, catalog size and file checksums. For a shallow checkout, `f7def17.json.gz` holds the exact four baseline nutrition files in the order in `baseline()`. The builder verifies the same digest for Git and the fallback.

The gzip fixture contains normalized USDA FoodData Central records from 395 Foundation, 7,793 SR Legacy and 3,185 sampled Branded foods. The brand sample includes ordinary search terms and barcode examples. This is a relevance comparison on a subset. It cannot establish full-catalog latency or coverage. The fixture preserves names, brands, codes, serving information, nutrition and source versions. Provenance metadata retains provider, FDC ID, type, basis and publication date. The manifest distinguishes the full input digest from the compacted subset digest.

Run `node --test scripts/staging/food-search/guard.test.cjs` for the local deployment guard checks.
