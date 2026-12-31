# Nutrition data audit | December 30, 2026

**96 of the 101 active Diary fields have at least one value.** Each of those fields is missing on some foods. No field covers every food. Five fields have no stored food values. The separate taurine extension has 12 values. The TEST Diary did not list it among its 101 active fields.

The [TEST import](detox-tracking.md) contains 355,000 different USDA FoodData Central IDs. This audit used the exact files sent to TEST and the December 28 database receipt. It matched all 3,437 additional upload batches by SHA-256, every stored nutrient in both source files, and the hosted count and ordered ID digest. This was an offline replay. It did not query a live production database.

### What the fixes recover

The revised converter recovered **73,276 missing nutrient values on 73,276 foods** in the replay. Existing numbers stayed unchanged, including reported zeros. The rightmost column below shows the replay result. Existing TEST rows have not been refreshed. The USDA import function skips IDs already present.

| Nutrient | Stored foods | Added values | Of those, reported zero | After replay |
| --- | ---: | ---: | ---: | ---: |
| Total Fat | 350,391 | 8 | 0 | 350,399 |
| Folate | 15,307 | 2 | 0 | 15,309 |
| Lutein + Zeaxanthin | 5,335 | 8 | 2 | 5,343 |
| Vitamin D | 7,101 | 73,208 | 62,679 | 80,309 |
| Vitamin E | 5,838 | 50 | 8 | 5,888 |

- Vitamin D uses the D2 + D3 microgram value first. When only D2 + D3 international units are available, 40 IU equals 1 microgram. [NIH vitamin D fact sheet](https://ods.od.nih.gov/factsheets/VitaminD-HealthProfessional/).
- Total fat can use USDA 1085. Vitamin E can use 2068 in milligrams. Direct values have priority. Carbohydrate by summation is available as an alternative where the standard carbohydrate field is absent.
- Lutein plus zeaxanthin and total folate can be added only when both measured parts are present. Dietary folate equivalents stay separate. The converter treats mcg, µg and μg as micrograms.
- The live lookup and archive importer now share 17 USDA IDs that previously worked only on import. The archive also retains taurine for catalogs with the [taurine extension](../../../supabase/environment-migrations/client-nutrition/20261216002220_member_nutrition_taurine.sql). The older staff catalog cannot accept taurine.
- Net carbs need an agreed calculation. Individual fatty acids cannot establish total omega-3 or omega-6. The source acid fields do not establish equivalent oxalate or phytate amounts. The audit leaves these five fields blank. It found no missing fields that depend on a founder-supplied file in this USDA set.

### Every field in the TEST Diary

Each number counts foods per 100 g. “Stored” includes explicit zeros. “Missing” counts foods with no numeric value. The two columns add to 355,000 on every row. “After replay” shows how many records the corrected converter covers locally.

| Nutrient | Unit | Stored | Of those, zero | Missing | After replay |
| --- | --- | ---: | ---: | ---: | ---: |
| Added Sugars | g | 43,314 | 1,140 | 311,686 | 43,314 |
| Alanine | g | 5,140 | 103 | 349,860 | 5,140 |
| Alcohol | g | 5,401 | 5,327 | 349,599 | 5,401 |
| Alpha-Carotene | µg | 5,390 | 4,649 | 349,610 | 5,390 |
| Arginine | g | 5,192 | 104 | 349,808 | 5,192 |
| Ash | g | 9,711 | 155 | 345,289 | 9,711 |
| Aspartic Acid | g | 4,986 | 101 | 350,014 | 4,986 |
| Beta-Carotene | µg | 5,496 | 3,130 | 349,504 | 5,496 |
| Beta-Cryptoxanthin | µg | 5,379 | 4,573 | 349,621 | 5,379 |
| Beta-Sitosterol | mg | 157 | 46 | 354,843 | 157 |
| Beta-Tocopherol | mg | 1,949 | 1,093 | 353,051 | 1,949 |
| Betaine | mg | 2,118 | 66 | 352,882 | 2,118 |
| Biotin | µg | 395 | 20 | 354,605 | 395 |
| Caffeine | mg | 5,420 | 4,972 | 349,580 | 5,420 |
| Calcium | mg | 287,684 | 88,698 | 67,316 | 287,684 |
| Calories | kcal | 354,827 | 16,405 | 173 | 354,827 |
| Campesterol | mg | 156 | 36 | 354,844 | 156 |
| Carbohydrates | g | 353,019 | 36,777 | 1,981 | 353,019 |
| Cholesterol | mg | 296,273 | 171,962 | 58,727 | 296,273 |
| Choline | mg | 4,719 | 163 | 350,281 | 4,719 |
| Chromium | µg | 87 | 6 | 354,913 | 87 |
| Copper | mg | 11,501 | 282 | 343,499 | 11,501 |
| Cystine | g | 4,991 | 121 | 350,009 | 4,991 |
| Delta-Tocopherol | mg | 1,931 | 1,087 | 353,069 | 1,931 |
| Fiber | g | 293,044 | 105,996 | 61,956 | 293,044 |
| Fluoride | µg | 542 | 42 | 354,458 | 542 |
| Folate | µg | 15,307 | 1,077 | 339,693 | 15,309 |
| Fructose | g | 1,908 | 617 | 353,092 | 1,908 |
| Galactose | g | 1,657 | 1,455 | 353,343 | 1,657 |
| Gamma-Tocopherol | mg | 1,947 | 535 | 353,053 | 1,947 |
| Glucose | g | 1,903 | 445 | 353,097 | 1,903 |
| Glutamic Acid | g | 5,142 | 100 | 349,858 | 5,142 |
| Glycine | g | 5,140 | 104 | 349,860 | 5,140 |
| Histidine | g | 5,204 | 105 | 349,796 | 5,204 |
| Hydroxyproline | g | 1,458 | 199 | 353,542 | 1,458 |
| Insoluble Fiber | g | 4,104 | 798 | 350,896 | 4,104 |
| Iodine | µg | 1,441 | 34 | 353,559 | 1,441 |
| Iron | mg | 288,106 | 84,824 | 66,894 | 288,106 |
| Isoleucine | g | 5,210 | 105 | 349,790 | 5,210 |
| Lactose | g | 1,884 | 1,460 | 353,116 | 1,884 |
| Leucine | g | 5,207 | 104 | 349,793 | 5,207 |
| Lutein + Zeaxanthin | µg | 5,335 | 3,227 | 349,665 | 5,343 |
| Lycopene | µg | 5,350 | 4,968 | 349,650 | 5,350 |
| Lysine | g | 5,224 | 105 | 349,776 | 5,224 |
| Magnesium | mg | 19,258 | 447 | 335,742 | 19,258 |
| Maltose | g | 1,872 | 1,175 | 353,128 | 1,872 |
| Manganese | mg | 10,560 | 1,561 | 344,440 | 10,560 |
| Methionine | g | 5,223 | 109 | 349,777 | 5,223 |
| Molybdenum | µg | 200 | 9 | 354,800 | 200 |
| Monounsaturated Fat | g | 54,866 | 13,684 | 300,134 | 54,866 |
| Net Carbs | g | 0 | 0 | 355,000 | 0 |
| Omega-3 | g | 0 | 0 | 355,000 | 0 |
| Omega-3 ALA | g | 2,037 | 47 | 352,963 | 2,037 |
| Omega-3 DHA | g | 5,835 | 4,165 | 349,165 | 5,835 |
| Omega-3 DPA | g | 5,818 | 4,020 | 349,182 | 5,818 |
| Omega-3 EPA | g | 5,863 | 4,120 | 349,137 | 5,863 |
| Omega-6 | g | 0 | 0 | 355,000 | 0 |
| Omega-6 AA | g | 166 | 11 | 354,834 | 166 |
| Omega-6 DGLA | g | 1,339 | 401 | 353,661 | 1,339 |
| Omega-6 GLA | g | 1,730 | 758 | 353,270 | 1,730 |
| Omega-6 LA | g | 1,923 | 9 | 353,077 | 1,923 |
| Oxalate | mg | 0 | 0 | 355,000 | 0 |
| Phenylalanine | g | 5,206 | 104 | 349,794 | 5,206 |
| Phosphorus | mg | 19,808 | 350 | 335,192 | 19,808 |
| Phytate | mg | 0 | 0 | 355,000 | 0 |
| Phytosterols | mg | 489 | 175 | 354,511 | 489 |
| Polyunsaturated Fat | g | 54,775 | 14,214 | 300,225 | 54,775 |
| Potassium | mg | 112,378 | 10,111 | 242,622 | 112,378 |
| Proline | g | 5,132 | 103 | 349,868 | 5,132 |
| Protein | g | 354,155 | 90,659 | 845 | 354,155 |
| Retinol | µg | 6,845 | 3,835 | 348,155 | 6,845 |
| Saturated Fat | g | 303,196 | 109,044 | 51,804 | 303,196 |
| Selenium | µg | 9,107 | 452 | 345,893 | 9,107 |
| Serine | g | 5,140 | 105 | 349,860 | 5,140 |
| Sodium | mg | 351,688 | 49,670 | 3,312 | 351,688 |
| Soluble Fiber | g | 4,253 | 1,121 | 350,747 | 4,253 |
| Starch | g | 1,261 | 227 | 353,739 | 1,261 |
| Stigmasterol | mg | 156 | 68 | 354,844 | 156 |
| Sucrose | g | 1,894 | 612 | 353,106 | 1,894 |
| Sugar Alcohols | g | 3,091 | 571 | 351,909 | 3,091 |
| Sugars | g | 331,999 | 62,997 | 23,001 | 331,999 |
| Theobromine | mg | 5,170 | 4,939 | 349,830 | 5,170 |
| Threonine | g | 5,207 | 105 | 349,793 | 5,207 |
| Total Fat | g | 350,391 | 105,942 | 4,609 | 350,399 |
| Trans Fat | g | 289,449 | 281,333 | 65,551 | 289,449 |
| Tryptophan | g | 5,156 | 121 | 349,844 | 5,156 |
| Tyrosine | g | 5,162 | 106 | 349,838 | 5,162 |
| Valine | g | 5,210 | 105 | 349,790 | 5,210 |
| Vitamin A (RAE) | µg | 7,671 | 2,686 | 347,329 | 7,671 |
| Vitamin B1 (Thiamin) | mg | 29,041 | 11,602 | 325,959 | 29,041 |
| Vitamin B12 | µg | 17,289 | 4,004 | 337,711 | 17,289 |
| Vitamin B2 (Riboflavin) | mg | 28,173 | 895 | 326,827 | 28,173 |
| Vitamin B3 (Niacin) | mg | 29,982 | 698 | 325,018 | 29,982 |
| Vitamin B5 (Pantothenic Acid) | mg | 11,058 | 391 | 343,942 | 11,058 |
| Vitamin B6 | mg | 21,268 | 717 | 333,732 | 21,268 |
| Vitamin C | mg | 220,693 | 137,189 | 134,307 | 220,693 |
| Vitamin D | µg | 7,101 | 4,717 | 347,899 | 80,309 |
| Vitamin E | mg | 5,838 | 364 | 349,162 | 5,888 |
| Vitamin K | µg | 7,027 | 1,146 | 347,973 | 7,027 |
| Water | g | 9,744 | 109 | 345,256 | 9,744 |
| Zinc | mg | 16,696 | 422 | 338,304 | 16,696 |

### Reproduce this audit

Use the December 30 TEST catalog of keys, names, categories and units, the verified 11,373-food JSON import, the 343,627-food NDJSON expansion and the [pinned USDA mirror](usda-sources.md). The receipts directory contains manifest.json, hosted-count.json, import.json and batches.ndjson from the December 28 TEST import. Use Node 24 from the repository root.

```sh
node scripts/audit-usda-nutrients.cjs catalog.json initial.json branded.ndjson trophe.db receipts audit
node --test tests/nutrient-coverage.cjs tests/usda-import.cjs tests/usda-load.cjs tests/usda-lookup.cjs
```

The [audit script](../../../scripts/audit-usda-nutrients.cjs) verifies the source identity and stored amounts before writing coverage.csv, coverage.json and review-only.ndjson. The last file contains proposed additions tied to original FDC IDs, source versions, nutrient IDs, units and values. It contains no customer data. The script opens the mirror read-only and makes no network requests.

### Repair existing TEST foods

The [TEST repair script](../../../scripts/backfill-usda-test.cjs) checks the exact SHA-256 digest and 73,276 unique IDs of the December 30 correction file. Run this check offline with the review file generated above.

```sh
node scripts/backfill-usda-test.cjs audit/review-only.ndjson
node --test tests/nutrient-repair-db.cjs
```

The offline simulation matched the proposed additions to the original import files. Local PostgreSQL tests covered rollback, source checks, version history and repeat attempts. No hosted writes ran.

When TEST SQL access is available, the script accepts only a TLS connection to project `ferlxtisjxdvkjkgkqiy`. Supply `RVA_TEST_DATABASE_PASSWORD` through the trusted runtime. Append `--verify-test` to the first command for a transaction that rolls back. An explicit `--apply-test` commits the same changes in TEST. A missing food, a changed version or an existing value aborts the whole transaction.

Each updated row retains the original metadata and records the prior version, original measurements, file digests and added values. The script assigns a new source version and leaves prior Diary snapshots alone.
