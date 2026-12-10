# Holistic Clarity production cleanup and video ledger

Dec 10, 2026. Production holds 88 records and 86 distinct titles. The catalog now has 86 published lessons, including 37 authored bodies. Two duplicate capture records remain drafts. The 49 newly published titles retain their bundle order and display an availability message in place of lesson text. No authored body was added to those rows.

## Mighty Networks removal

Production had 37 imported source-link lines in the published bodies. The cleanup removed those lines, preserved the remaining HTML, and scrubbed legacy URLs in 81 capture metadata records. Production readback after video binding and catalog publication found zero matches across the course, modules, lessons and lesson resources. The served catalog, lesson and program-library routes contained no legacy link, embed or redirect. Course text lives in the Academy lesson backend and video bindings use Bunny library 838059.

## Playback and source status

Nine published records have Bunny video IDs stored as bare GUIDs. The previous production player treated full Bunny URLs as external recording links. The bare GUIDs preserve the mapping for the signed player and suppress that fallback on the live release. The production signer POST still returns 404. All nine remain pending David's signed-in mobile acceptance and are labeled mapped in the ledger. Slots 62 (Movement Rehabilitation Targets) and 74 (Daily Regimen Targets) are mapped. Slot 74 has a source-reported runtime of 116 seconds.

The served catalog JavaScript was exercised with all 86 production lesson IDs in a 390px Chromium touch fixture. All 86 outline links resolved to the Academy lesson route. Fixture taps for the nine mapped lessons opened the draft player, loaded the corresponding simulated Bunny embed and restored 42 seconds after pause and reload. The media panel stayed fixed above the scrollable notes and content. A tap on Welcome opened the pending panel and its fixture PDF returned HTTP 200. No Mighty Networks destination was rendered for the tested lessons. The production course had zero attached resource rows at this check. Real PDF accessibility and real signed-in video playback remain unverified.

The verified KB V4 `04-health-library` source and the completed lesson transcript queue were unavailable. Zero Health Library articles were imported and zero transcripts were added. The Basecamp Knowledge Base includes Living Diet, General Knowledge, Morning Encouragement, Controlled Breathing, Functional Fitness, Gut Health and Video Transcripts. These source sets are not independent courses in the production catalog. Holistic Clarity is the only published course. It has zero active program mappings. The live catalog uses enrollment-based access; tag-based access remains pending an integration with the live member catalog.

## Lesson-by-lesson production status

| Slot | Module | Lesson | Catalog | Authored body | Bunny binding |
| --- | --- | --- | --- | --- | --- |
| 1 | Enrollment | Welcome To Holistic Clarity | Published | Present | Unwired |
| 2 | Enrollment | Welcome To Holistic Clarity | Duplicate draft | Pending | Unwired |
| 3 | Enrollment | The 4 Cornerstones Of Your Success | Published | Present | Unwired |
| 4 | Enrollment | The 4 Core Principles Of A Longevity Lifestyle | Published | Present | Unwired |
| 5 | Enrollment | The Health Spectrum: Peace or Chaos | Published | Present | Unwired |
| 6 | Enrollment | Your Health Bank | Published | Present | Unwired |
| 7 | Enrollment | Course Support | Published | Present | Unwired |
| 8 | Enrollment | Supplies & Equipment | Published | Present | Unwired |
| 9 | Enrollment | Mentality Targets | Duplicate draft | Pending | Unwired |
| 10 | Step 1 - The Grateful White Belt | Mentality Targets | Published | Pending | Unwired |
| 11 | Step 1 - The Grateful White Belt | Psychological Homeostasis | Published | Pending | Unwired |
| 12 | Step 1 - The Grateful White Belt | Learn To Learn Better | Published | Pending | Unwired |
| 13 | Step 1 - The Grateful White Belt | Gratitude Is A Superpower | Published | Present | Mapped · 18410511-443e-48df-a73e-46c2d0f903e2 |
| 14 | Step 1 - The Grateful White Belt | The White Belt Mentality | Published | Pending | Unwired |
| 15 | Step 1 - The Grateful White Belt | Multiplied Community Learning | Published | Pending | Unwired |
| 16 | Step 1 - The Grateful White Belt | Start Your Gratitude Log | Published | Present | Unwired |
| 17 | Step 2 - Rehydration | Rehydration Targets | Published | Present | Mapped · ce2f78a4-c174-4cb3-bd5b-7ca5b9f3a0c3 |
| 18 | Step 2 - Rehydration | The Dangers Of Chronic Dehydration | Published | Present | Unwired |
| 19 | Step 2 - Rehydration | The Ultimate Drinking Water | Published | Present | Unwired |
| 20 | Step 2 - Rehydration | Water Is The Most Important Nutrient | Published | Present | Unwired |
| 21 | Step 2 - Rehydration | Water's Electrical Roles Inside The Cell | Published | Pending | Unwired |
| 22 | Step 2 - Rehydration | The Sodium-Potassium Cellular Pump | Published | Present | Unwired |
| 23 | Step 2 - Rehydration | Daily Rehydration Equation | Published | Present | Unwired |
| 24 | Step 3 - Open Drainage Pathways | Drainage Targets | Published | Pending | Mapped · 3f4e5242-ff12-4348-aa92-638d431cbdd0 |
| 25 | Step 3 - Open Drainage Pathways | Toxemia A Root Cause of Disease | Published | Pending | Unwired |
| 26 | Step 3 - Open Drainage Pathways | The Colon Is The Biggest Drain | Published | Pending | Unwired |
| 27 | Step 3 - Open Drainage Pathways | A Clean Gut-Brain Is Needed For Peace | Published | Pending | Unwired |
| 28 | Step 3 - Open Drainage Pathways | Natural Detoxification Pathways | Published | Pending | Unwired |
| 29 | Step 3 - Open Drainage Pathways | The 4D's of Detoxification | Published | Present | Unwired |
| 30 | Step 3 - Open Drainage Pathways | Keep A Neutral Bowel Transit Rate | Published | Pending | Unwired |
| 31 | Step 3 - Open Drainage Pathways | Drainage Markers Assessment | Published | Present | Unwired |
| 32 | Step 3 - Open Drainage Pathways | Holistic Detox Cheatsheet | Published | Present | Unwired |
| 33 | Step 3 - Open Drainage Pathways | Barley Grass: Natural Gut Healing | Published | Present | Unwired |
| 34 | Step 3 - Open Drainage Pathways | Gut Friendly Foods List | Published | Pending | Unwired |
| 35 | Step 3 - Open Drainage Pathways | Raw Cacoa: Powerful Anti-Oxidant Loading | Published | Present | Unwired |
| 36 | Step 3 - Open Drainage Pathways | Nano Silver: Immune Supporting Anti-Parasitic | Published | Present | Unwired |
| 37 | Step 4 - Enhance Digestion | Digestion Enhancement Targets | Published | Present | Unwired |
| 38 | Step 4 - Enhance Digestion | All Diets Are Limited By Digestion Efficiency | Published | Pending | Unwired |
| 39 | Step 4 - Enhance Digestion | The Living Diet Simplified | Published | Present | Mapped · 699c54d1-6819-4d3d-a315-f342b4ae9369 |
| 40 | Step 4 - Enhance Digestion | Longevity Friendly Recipes | Published | Present | Unwired |
| 41 | Step 4 - Enhance Digestion | Holistic Food Sourcing Guide | Published | Present | Unwired |
| 42 | Step 4 - Enhance Digestion | The 4-Meal Eating Window | Published | Present | Mapped · 57e34513-8bf0-45e8-b4cb-6d48ed370220 |
| 43 | Step 4 - Enhance Digestion | Pre-Meal Smile Test | Published | Present | Unwired |
| 44 | Step 4 - Enhance Digestion | Raw Food with Every Meal | Published | Pending | Unwired |
| 45 | Step 5 - De-Stress The Brain | De-Stressed Brain Targets | Published | Pending | Mapped · 0fda1c54-458c-42e9-a14d-1217842659fd |
| 46 | Step 5 - De-Stress The Brain | The Root Factors Of Cognitive Decline | Published | Pending | Unwired |
| 47 | Step 5 - De-Stress The Brain | Brain Health Simplified | Published | Present | Unwired |
| 48 | Step 5 - De-Stress The Brain | Understand Your Cognitive Ability | Published | Pending | Unwired |
| 49 | Step 5 - De-Stress The Brain | History Of Stress | Published | Pending | Unwired |
| 50 | Step 5 - De-Stress The Brain | 5-Minute Stress Pattern Breaking Protocol | Published | Present | Unwired |
| 51 | Step 6 - Calm Hormone Disruption | Hormone Calming Targets | Published | Pending | Mapped · b8becbf8-1ca5-4370-83b2-93be89d871d0 |
| 52 | Step 6 - Calm Hormone Disruption | The Stages Of Hormone Collapse | Published | Pending | Unwired |
| 53 | Step 6 - Calm Hormone Disruption | Stabilize The Circadian Rhythm | Published | Pending | Unwired |
| 54 | Step 6 - Calm Hormone Disruption | Cleansing Out The Interference | Published | Pending | Unwired |
| 55 | Step 6 - Calm Hormone Disruption | Circadian Anchoring | Published | Pending | Unwired |
| 56 | Step 6 - Calm Hormone Disruption | The Endocrine Network | Published | Pending | Unwired |
| 57 | Step 6 - Calm Hormone Disruption | The Stages of Restful Sleep | Published | Pending | Unwired |
| 58 | Step 6 - Calm Hormone Disruption | Morning Priming Routine | Published | Pending | Unwired |
| 59 | Step 6 - Calm Hormone Disruption | Nightly Rest Routine | Published | Pending | Unwired |
| 60 | Step 6 - Calm Hormone Disruption | Hormone Imbalance Symptom Chart | Published | Pending | Unwired |
| 61 | Step 6 - Calm Hormone Disruption | Remove Hormone Disruptors | Published | Pending | Unwired |
| 62 | Step 7 - Movement Rehabilitation | Movement Rehabilitation Targets | Published | Present | Mapped · 87f40ea5-1735-48f0-9901-776940df4dc1 |
| 63 | Step 7 - Movement Rehabilitation | You Are An Athlete! | Published | Pending | Unwired |
| 64 | Step 7 - Movement Rehabilitation | Movement Is Medicine | Published | Pending | Unwired |
| 65 | Step 7 - Movement Rehabilitation | Components Of Functional Fitness | Published | Pending | Unwired |
| 66 | Step 7 - Movement Rehabilitation | Daily Walk: Lifestyle Health Habit | Published | Present | Unwired |
| 67 | Step 7 - Movement Rehabilitation | Range Of Motion Training Routine | Published | Pending | Unwired |
| 68 | Step 7 - Movement Rehabilitation | 5x15 Workout Full Body Workout | Published | Pending | Unwired |
| 69 | Step 8 - Correct Negative Self Talk | Self Talk Targets | Published | Pending | Unwired |
| 70 | Step 8 - Correct Negative Self Talk | Your Words Have Power! | Published | Pending | Unwired |
| 71 | Step 8 - Correct Negative Self Talk | Positivity Instead of Negativity | Published | Pending | Unwired |
| 72 | Step 8 - Correct Negative Self Talk | Words Dictate Our Behavior | Published | Pending | Unwired |
| 73 | Step 8 - Correct Negative Self Talk | Make Your Life Affirmations | Published | Present | Unwired |
| 74 | Step 9 - Your Daily Health Regimen | Daily Regimen Targets | Published | Present | Mapped · b0d2f7cb-7de5-42e1-8bb2-9de4b67bfdc9 |
| 75 | Step 9 - Your Daily Health Regimen | Break Out From The Perfectionist Prison | Published | Pending | Unwired |
| 76 | Step 9 - Your Daily Health Regimen | Fail To Plan, Plan To Fail | Published | Pending | Unwired |
| 77 | Step 9 - Your Daily Health Regimen | Make Progress Every Month | Published | Pending | Unwired |
| 78 | Step 9 - Your Daily Health Regimen | M.O.M.E.N.T.U.M. Plan Builder Worksheet | Published | Present | Unwired |
| 79 | Step 9 - Your Daily Health Regimen | 9 First Steps | Published | Present | Unwired |
| 80 | Graduation | Holistic Clarity Graduation Exam | Published | Pending | Unwired |
| 81 | Bonus Education | Gut-Brain Health Training | Published | Pending | Unwired |
| 82 | Bonus Education | Longevity Matrix Overview | Published | Pending | Unwired |
| 83 | Bonus Education | The Principles Of ReVitalized Gut Health Are Simple! | Published | Present | Unwired |
| 84 | Bonus Education | The Principles Of Brain Health Are Simple! | Published | Pending | Unwired |
| 85 | Bonus Education | The Principles Of Hydration Are Simple! | Published | Present | Unwired |
| 86 | Bonus Education | The Principles Of The Living Diet Are Simple! | Published | Pending | Unwired |
| 87 | Bonus Education | Bonus Education | Published | Pending | Unwired |
| 88 | Bonus Education | The 4 Rs To Breaking Bad Habits | Published | Pending | Unwired |
