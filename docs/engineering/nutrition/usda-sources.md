## Local USDA input evidence

USDA Agricultural Research Service, [FoodData Central](https://fdc.nal.usda.gov/download-datasets), public domain (CC0). The Cloud proxy denied direct downloads from the USDA host. This local run uses pinned third-party mirrors. The SHA-256 values below identify local inputs. They are not USDA signatures.

| Release | Provenance and local handling | Local archive SHA-256 |
| --- | --- | --- |
| Foundation, 2026-04-30 | [CSV mirror](https://github.com/simlfilh/kursovaya-7-semestr/tree/176d84b60187519c5cb958b1bf1c1f5b3e5a5953/FoodData_Central_foundation_food_csv_2026-04-30/FoodData_Central_foundation_food_csv_2026-04-30). Repacked the CSVs unchanged. | `d407414e48bbfae3ff4c697c8cb234e1c8f4da6b2e6eb87425270a21dbc651f5` |
| SR Legacy, 2018-04 | [ZIP mirror](https://github.com/HiathanNguyen/InfoChallenge/blob/b7aa21a5ed078300bcf5993398eae893e9fee994/FoodData_Central_sr_legacy_food_csv_2018-04.zip). Original archive from the mirror. | `b80817294b8850530aaedf2e515c02593b1824f763a0ff356e5c2081643e6fd0` |
| Branded, 2026-04-30 | [Trophe SQLite mirror](https://github.com/dexiadigi-cloud/trophe-api/tree/ade932d3fdd54e1444ef2825fa7387e25384ba26/data/dist) and [source mapping](https://github.com/dexiadigi-cloud/trophe-api/blob/ade932d3fdd54e1444ef2825fa7387e25384ba26/scripts/build_db.py). Exported retained USDA fields to four CSVs. | `cb4f8575298f2325b2d6ccdd9a9e16620c2b7a1ea888d3fd67c0a89578c74e67` |

The 18 SQLite chunks matched their Git object hashes. Concatenation in filename order gave SHA-256 `5b571ca4360f2576cdbf42c7a380efb24d1b6b1088fa1564fa8789986e1c2cc9`. The export retains FDC IDs, descriptions, brand and owner, GTIN/UPC strings, publication dates, serving sizes, serving units, household text, nutrient IDs and all numeric amounts in the mirror. It restores the USDA data type `branded_food` and writes `mcg` as `ug`, without scaling. The mirror stores real numbers, one amount per FDC ID and nutrient ID, without explicit rounding. Modification and availability dates are absent. No values were filled in from earlier revisions, other foods, Daily Values or AI.

- Foundation has 395 entries in `foundation_food.csv`, with 16,974 numeric nutrient amounts. Filtering `food.csv` by type alone would return 469 rows including historical versions.
- SR Legacy has 7,793 entries with 644,125 numeric amounts.
- Branded has 1,999,950 FDC IDs, 26,027,437 numeric amounts and 465,110 distinct unnormalized GTIN/UPC strings. This includes label revisions, malformed codes and 103,700 FDC IDs with no numeric amounts. Source counts are not counts of unique scannable products or imported records.
- Cross-checking the two CSV mirrors against Trophe matched all 469 Foundation and 7,793 SR Legacy food IDs, descriptions and publication dates, plus all 665,550 numeric amounts across those releases, including historical Foundation rows. The five checked-in USDA API fixtures also matched Trophe on all 292 amounts. These checks establish agreement between copies, not independent USDA certification of the entire Branded mirror.

### Reference rows for checking the imported data

All values are per 100 g. Parentheses contain USDA nutrient IDs. The source contains multiple energy methods for some foods. Each row identifies the one used in the check.

| Data type | USDA food and FDC ID | Energy, kcal | Additional source value |
| --- | --- | ---: | --- |
| Foundation | [Fuji apple, raw with skin, 1750340](https://fdc.nal.usda.gov/food-details/1750340/nutrients) | 58.20306 (2048) | Fiber 2.075 g (1079) |
| Foundation | [Almonds, whole, raw, 2346393](https://fdc.nal.usda.gov/food-details/2346393/nutrients) | 583.597022 (2048) | Magnesium 257.6 mg (1090) |
| Foundation | [Broccoli, raw, 747447](https://fdc.nal.usda.gov/food-details/747447/nutrients) | 31 (1008) | Vitamin C 91.3 mg (1162) |
| Foundation | [Farm-raised Atlantic salmon, raw, 2684441](https://fdc.nal.usda.gov/food-details/2684441/nutrients) | 203.10632 (2048) | DHA 0.585 g (1272) |
| SR Legacy | [Bananas, raw, 173944](https://fdc.nal.usda.gov/food-details/173944/nutrients) | 89 (1008) | Potassium 358 mg (1092) |
| SR Legacy | [White bread, commercially prepared, 174924](https://fdc.nal.usda.gov/food-details/174924/nutrients) | 266 (1008) | Sodium 490 mg (1093) |
| SR Legacy | [Avocados, raw, 171705](https://fdc.nal.usda.gov/food-details/171705/nutrients) | 160 (1008) | Fat 14.66 g (1004) |
| SR Legacy | [Lentils, boiled without salt, 172421](https://fdc.nal.usda.gov/food-details/172421/nutrients) | 116 (1008) | Protein 9.02 g (1003) |
| Branded | [Treecrisp 2 Go APPLE, 454004](https://fdc.nal.usda.gov/food-details/454004/nutrients), `867824000001` | 52 (1008) | Sugars 10.39 g (2000) |
| Branded | [Tuttorosso Italian diced tomatoes, no salt added, 750854](https://fdc.nal.usda.gov/food-details/750854/nutrients), `00072940755050` | 33 (1008) | Sodium 12 mg (1093) |

The tomato code demonstrates why the date matters. FDC 344604 from 2019-04-01 reports a 123 g serving and 24 kcal per 100 g. FDC 750854 from 2020-02-27 reports a 121 g serving and 33 kcal per 100 g. At the latter serving size, the energy total is 39.93 kcal. The newer record has no protein amount, so the older record's protein value does not transfer.
