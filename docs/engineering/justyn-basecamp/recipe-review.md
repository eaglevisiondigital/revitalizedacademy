# Recipe directions and ingredient review

A read-only check on December 14 found all 126 published recipes with an empty instructions field following the Cronometer nutrition import. The member view omitted empty methods and used the heading “Preparation” for saved methods. The importer retained the earlier text in the same recipe’s `nutrition_calculation_meta.cronometer_import.previous_record.instructions`.

The migration restores the exact nonblank method for **48 published rows** that passed the same-record and import checks. Four additional snapshots contain only an amount label and 74 have no saved method. Those 78 need original content before instructions can appear. The migration leaves drafts, archived content, ingredients, servings, nutrition and existing instructions alone. A trigger protects saved directions on a subsequent blank nutrition import. An editor can still replace directions or explicitly clear the instructions field.

## Editorial checks before release

The table lists the 25 recoverable recipes where the archived ingredient count differs from today's ingredient count. Please compare the method with the listed ingredients, quantities and serving yield, especially where the original list is empty or the yield changed. Equal counts alone do not confirm identical ingredients. The other 23 methods also warrant a content check before publishing. This inventory contains only published recipe titles and aggregate counts. It records the production read at review time. Only the three synthetic catalog copies were recovered on TEST.

| Recipe | Earlier ingredients | Current ingredients | Earlier servings | Current servings |
|---|---:|---:|---:|---:|
| Almost Raw Chili | 11 | 14 | 4 | 4 |
| Apple Cinnamon Overnight Oats | 8 | 10 | 1 | 1 |
| Apple Crumble with Olive Oil | 0 | 6 | 6 | 6 |
| Apricot Oatmeal Cookies | 0 | 12 | 12 | 12 |
| Better Bread | 9 | 8 | 16 | 16 |
| Breakfast Cookies | 11 | 13 | 24 | 24 |
| Bug Zappers | 6 | 5 | 10 | 10 |
| Butternut Squash Soup | 11 | 12 | 5 | 5 |
| Cabbage Lentil Soup | 11 | 13 | 6 | 6 |
| Chocolate Cake | 10 | 11 | 20 | 20 |
| Chocolate Power Balls | 7 | 8 | 15 | 15 |
| Crunchy Granola | 9 | 10 | 12 | 4 |
| Ginger Carrot Muffins | 15 | 16 | 12 | 12 |
| Gorilla Juice | 9 | 8 | 1 | 1 |
| Homemade Pizza | 12 | 13 | 2 | 2 |
| Living Bowl | 4 | 11 | 2 | 2 |
| Loaded Granola | 13 | 14 | Unknown | 12 |
| Mung Bean Soup | 11 | 12 | 6 | 6 |
| Pineapple Chicken | 11 | 12 | 4 | 4 |
| Raw Oatmeal Cranberry Cookies | 10 | 9 | 1 | 12 |
| Raw Tomato Soup | 11 | 12 | 2 | 2 |
| Sauerkraut | 7 | 3 | 15 | 15 |
| Tropic Thunder | 6 | 9 | 1 | 1 |
| Ultimate Chili | 11 | 13 | 5 | 5 |
| Veggie Broth | 11 | 12 | 16 | 16 |
