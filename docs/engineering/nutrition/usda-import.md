# Import FoodData Central reference foods

This is a local rehearsal for the existing RVA Food Database. Hosted imports in this review total **zero**. The private reference table is separate from staff-authored foods and recipes. An import neither publishes a draft nor updates a diary. The existing USDA API path stays available.

## Reproduce the conversion

Use the three [USDA CSV ZIP releases](https://fdc.nal.usda.gov/download-datasets). Keep the release date in each filename. Record the download URL and SHA-256 before conversion. The [local source manifest and ten checks](usda-sources.md) document the specific mirrors used when the USDA host was unavailable. A repacked or newer archive will have a different hash.

Use Node.js 22 or later and Python 3 with its standard CSV, ZIP and SQLite libraries. Run from the repository root. Keep data and output outside the site and source tree. Allow several GB of temporary storage for the on-disk joins. The importer reads ZIP members without extracting paths or making network requests to a provider.

```bash
node --test tests/usda-import.cjs
data=../usda
set -- "$data"/FoodData_Central_foundation_food_csv_2026-04-30.zip \
       "$data"/FoodData_Central_sr_legacy_food_csv_2018-04.zip \
       "$data"/FoodData_Central_branded_food_csv_2026-04-30-mirror.zip
node scripts/import-usda.cjs "$@"
node scripts/import-usda.cjs --output "$data"/review.ndjson "$@"
```

Replace the Branded filename with the actual download when using an original USDA ZIP. The first invocation reports counts only. The second writes one normalized record per line to a **new** file with owner-only permissions. Both report one JSON summary per release on stdout with `inserted: null`. Check the exit status before using an output file. A failed run can leave a partial file.

## Rehearse the insert

Use a dedicated local PostgreSQL test cluster and the repository's `pg` dependency. This minimal setup installs test-only auth contracts. It exercises the import and source checks. Member authorization requires the separate application migrations and tests.

```bash
export PGHOST=127.0.0.1 PGPORT=55439 PGUSER=postgres
db=rva_usda_test_rehearsal
createdb "$db" &&
psql -X -v ON_ERROR_STOP=1 -d "$db" -f tests/backend/platform.sql \
  -c 'CREATE SCHEMA IF NOT EXISTS private' \
  -f supabase/migrations/*usda_reference_foods.sql &&
node scripts/import-usda.cjs --apply-local "$db" --port "$PGPORT" "$@" &&
psql -X -v ON_ERROR_STOP=1 -d "$db" -f tests/backend/usda-import-checks.sql &&
psql -X -v ON_ERROR_STOP=1 -d "$db" \
  -c 'SELECT source_data_type, count(*) FROM private.usda_foods GROUP BY 1 ORDER BY 1'
```

The loader uses literal IPv4 loopback, verifies the server address and current database and only accepts `rva_usda_test_` followed by 1–40 lowercase letters, digits or underscores. Each call to `public.import_usda_foods` is parameterized and commits up to 100 records. If a later batch fails, successful batches remain. Replaying the same reviewed archive is safe because repeated FDC IDs are ignored. A two-row Branded replay in the pilot inserted zero rows. Use a fresh rehearsal database for a changed source or mapping.

## Local evidence

| Release | FDC IDs considered | Inserted locally | Skipped foods | Excluded measurements |
| --- | ---: | ---: | ---: | ---: |
| Foundation 2026-04-30 | 395 | 395 | 0 | 10 |
| SR Legacy 2018-04 | 7,793 | 7,793 | 0 | 0 |
| Branded 2026-04-30 | 1,999,950 | 1,896,246 | 103,704 | 23,518 |
| Total | 2,008,138 | 1,904,434 | 103,704 | 23,528 |

A separate dry-run of all three archives produced identical eligible counts and exclusions. The importer joins each release's membership file to `food.csv`. This excludes 74 prior Foundation versions plus acquisition samples. An independent count over the Branded mirror found 103,700 entries without numeric nutrients, three more with no usable mapped nutrient and one blank description. One UPC may identify multiple dated revisions. The completed local table contains **430,258 distinct check-digit-valid GTINs** across 1,845,772 Branded rows. This count accepts nonzero 8, 12, 13 or 14 digit codes, left-pads to 14 digits, then checks the GS1 checksum. Barcode lookup selects the most recent eligible revision.

The table counts each dataset once. Fresh local databases verified the 395 Foundation and 7,793 SR Legacy inserts after two corrections. Three additional phytosterol mappings exposed 469 measurements across 19 Foundation and 139 SR Legacy foods. A household-unit correction retained both the unit and qualifier for 63 portions across 37 Foundation foods. FDC 321611 now shows “cup, drained” with its 129 g weight. Comparing the normalized exports showed no other changes to the food values. Branded has a separate label format and none of the 26,027,437 Branded amounts use these three IDs. Branded counts use the first full load. The two Branded regression rows repeated in later rehearsals are counted only once.

Excluded measurements are counted separately from skipped foods. Ten negative Foundation amounts and 23,518 out-of-range Branded amounts fail the conversion bounds. The loader accepts up to 100 g or the corresponding mass in mg or µg per 100 g, and up to 1,000 kcal or 4,184 kJ. Skipped measurements remain in `source_metadata.excluded_nutrient_amounts` on retained foods. These bounds catch clear outliers. They do not establish the accuracy of every submitted label.

[The SQL regression check](../../../tests/backend/usda-import-checks.sql) passed on ten named foods. It verifies the raw FDC IDs and amounts, food names, mapped values, both Branded UPCs and a 121 g serving. FDC 750854 scales from 33 kcal per 100 g to 39.93 kcal. Its protein remains unknown.

## Reading a profile

- The source metadata records provider, FDC ID, release, archive hash, publication date, original units and amounts, portions, mapping version and unmapped IDs. The source version hashes that metadata. The importer keeps branded codes as text, including leading zeros.
- The [normalizer](../../../netlify/lib/fooddata.cjs) and [archive converter](../../../scripts/import-usda.cjs) share the mappings in the [nutrient coverage audit](nutrient-coverage.md). The archive supports 97 distinct panel keys, including taurine in grams, FDC 1234. Taurine appears in 54 Branded source rows across the full mirror and 12 records in the TEST subset. Source amounts always use the 100 g basis. A reported zero stays zero. Unknown values stay absent.
- Energy selection prefers 1008, then 2048, 2047 and finally 1062 with kJ conversion. Fatty acid IDs include ALA 1404, EPA 1278, DHA 1272, DPA 1280, LA 1316, GLA 1321, DGLA 1406 and AA 1408. The 2026 Foundation nutrient dictionary resolves older inconsistent names for 1406 and 1408. Generic fatty acid names cannot establish a specific isomer or a complete omega-3 or omega-6 total.
- No net carbohydrate, oxalate or phytate value is inferred. Stigmasterol 1285, campesterol 1286 and beta-sitosterol 1288 retain their individual measurements. Total phytosterols use ID 1283 when present.
- Generic portions require an actual gram weight and amount. Branded portions use explicit gram units including GRM and GM. Household text and source units are retained even when conversion is unavailable. A liquid volume alone provides no gram weight.

## Future approved hosted run

After separate owner approval, use the existing RVA Food Database project, review its storage and index capacity, take a backup and apply the reviewed reference migration through the normal release process. Obtain the original USDA downloads and repeat the conversion, local insert and ten checks. Investigate count, version or source differences before proceeding.

Use the [hosted load runbook](usda-load.md) from a trusted server-side job to stream the reviewed NDJSON into batches of 1–100 objects. Invoke `public.import_usda_foods(p_foods jsonb)` through the service role with `{"p_foods":[…]}`. Keep the project service credential server-side. Record the returned insert and replay totals alongside each archive hash. Compare totals by dataset and reconcile any existing IDs. Verify paid-member search, duplicate UPC selection and denial for anonymous or ineligible users. Stop on any discrepancy. Preserve the pre-import backup for recovery. The local CLI has no hosted mode.
