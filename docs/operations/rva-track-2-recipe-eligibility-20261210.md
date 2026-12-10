# RVA Track 2 recipe eligibility

On December 10, 2026, the production audit verified that the disposable QA recipe was archived. A guarded update published The Living Diet at 10:34:14 UTC only after verifying the archive and that the methodology had no published child recipes. A separate read-back confirmed the published parent and archived QA record.

Member-eligible recipes before and after the update: **0 / 0**. All 116 authoring records were drafts under now-published methodologies. The Living Diet accounts for 115 and the ReVitalized Nutrition Methodology for one.

| Records | Content required before recipe publication |
| ---: | --- |
| 30 | Exact cookbook photo |
| 1 | Method and exact cookbook photo |
| 85 | Ingredients, method and exact cookbook photo |

The instructions field held serving notes or reference text without a preparation method on 13 records. Missing text recovery requires the specified KB V4 text export. Photo recovery requires visual verification of the exact recipe image and a stable HTTPS asset URL usable by members. No recipe status, recipe content, nutrition, application code or database schema was changed.

The hosted Recipes route loaded in the browser without a member session. The served client calls the production list and detail functions. Their definitions require both recipe and parent publication, and detail returns the stored photo and ingredient rows. The database had no published recipes at read-back. A signed-in populated render is pending.

## December 10 continuation

Production still shows 116 drafts, zero stored recipe photos, and one archived QA record under published methodologies. Visual inspection of the Main Dishes cookbook recovered six exact finished-dish photos for drafts with staff-side ingredients and methods. Five other recipe pages showed individual ingredients. The six verified images need durable member-readable URLs before those records can be published. The available production database connection cannot upload Storage objects, and the Storage dashboard was unreachable from the Cloud browser. The specified KB V4 text export was still unavailable for recovery of missing ingredients and methods. The continuation made no production writes.

## Cookbook recovery and asset deploy

The supplied KB V4 export includes post transcriptions and references to separate cookbook attachments. The production data recovery restored ingredient rows and methods for three name-matched drafts. The photo source was the original Main Dishes and Soups PDF. Each asset below is the embedded image from its named recipe page. Several of those pages illustrate an ingredient rather than the finished dish.

Netlify asset deploy `6b1a91adb076499842bbafdc` contains these images only. The locked production site deploy was preserved.

| Recipe | PDF page | Asset |
| --- | ---: | --- |
| Butternut Squash Soup | 3 | `assets/images/living-diet-recipes/d368d26b-670e-4c73-9ba5-7ecb516678f8-39155d81a575.jpg` |
| Mung Bean Soup | 4 | `assets/images/living-diet-recipes/7f0d5212-8492-48b3-979b-3ade55d13d38-43906d1fc57d.jpg` |
| Raw Tomato Soup | 5 | `assets/images/living-diet-recipes/c94fa4bb-628b-4d58-b299-322323dbfc35-7aa26e920a5e.jpg` |
| Cabbage Lentil Soup | 6 | `assets/images/living-diet-recipes/45ea6ce0-90a6-43b8-baa0-8758ddadd18a-e614ff6dd281.jpg` |
| Ginger Potato Soup | 7 | `assets/images/living-diet-recipes/6adf9252-6bab-4bd4-9615-fe6dcc8f9b43-8da52b4c1c7e.jpg` |
| Raw Mushroom Soup | 8 | `assets/images/living-diet-recipes/6af59d92-d3e7-4ee0-a135-95448203c9f8-e3c7e35d9fcb.jpg` |
| Veggie Broth | 9 | `assets/images/living-diet-recipes/68d7b923-2f84-4bf3-aaab-63b647d305b0-5dc4e1347c1e.jpg` |
| Almost Raw Chili | 12 | `assets/images/living-diet-recipes/25f49943-369b-45f1-8603-79c3531a1b65-a38507f3a5b7.jpg` |
| Ultimate Chili | 13 | `assets/images/living-diet-recipes/af803ad3-721d-45d6-bfe3-3d14df22ca7a-0aef395fd0ed.jpg` |
| Pineapple Chicken | 14 | `assets/images/living-diet-recipes/3702f332-e291-4ffc-b368-20ceb5e77345-3e16afe425f4.jpg` |
| Brown Onion Soup | 15 | `assets/images/living-diet-recipes/bfba0fe2-fd74-4576-a110-149bfbbd520d-f4fb467fffb9.jpg` |
| Homemade Pizza | 19 | `assets/images/living-diet-recipes/132509d1-6f90-41e1-b3c3-eb957154e948-a3ad4b201404.jpg` |
| Chicken Pear Pot Pie | 21 | `assets/images/living-diet-recipes/f277adaa-0253-4497-bc4c-e1b4fc28c78f-3a43ad5eac71.jpg` |

## Urgent production publication

David waived photos as a publication gate for recipes with ingredients and a method. Production read-back verified 33 published recipes, 83 drafts, and the archived QA record. The 33 published records all have ingredients and a method and currently use the existing text-forward rendering. Breakfast has 4, Lunch 2, Dinner 11, Snacks 4, Beverages 5, Desserts 5, and Other 2. Main Dishes and Soups cookbook matches were filed under Dinner. For the remaining records, meal categories were assigned by dish type. The hosted page currently has All, Breakfast, Lunch, and Dinner filters. Browser sign-in was required for verification of recipe cards and details. The asset deploy registered all 13 images, but the Cloud environment denied direct HTTPS verification of that deploy hostname. No production image URLs were added.

## Round 2

Production published Veggie Broth under Dinner after recovering its cookbook method and 11 ingredient rows. Production now shows 34 published recipes and 82 drafts, with the QA recipe archived. Cabbage Lentil Soup has its method and 11 identified ingredient rows. Page 6 contains an unlabeled “1.5 Tbsp” entry, so the record stays draft pending confirmation of what it measures. The other 80 incomplete records had no ingredient rows or preparation method. Tropic Thunder has six staff ingredients and needs Elle's confirmation of the formula and matching method.

The Recipes candidate adds Snacks, Beverages, Desserts and Other and extends the existing same-origin cookbook image allowlist. The offline renderer check exercised all eight filters against the production list payload, including All (34), and rendered 12 matched cookbook image elements using the candidate URLs. The deployed photo allowlist's seven paths all returned 404. Production URLs remain empty.

The locked production snapshot has 647 files, 21 functions, one Edge Function route and five schedules. The scoped draft deploy rehearsal preserved existing static file digests in its request, but Netlify required fresh uploads for all 21 function artifacts. The exact bundles are needed to publish the candidate without removing or changing existing production functions. The live deploy was preserved.
