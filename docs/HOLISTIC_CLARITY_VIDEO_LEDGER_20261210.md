# Holistic Clarity production cleanup and video ledger

**Dec 10, 2026.** Production holds 88 rows across 12 modules, representing 86 distinct lesson titles. `Welcome To Holistic Clarity` and `Mentality Targets` each have two records. The list retains both records with their original publication status.

## Mighty Networks removal

The production update removed the imported source-link line from 37 published bodies. All remaining HTML, including the lesson text, byline and date, was preserved byte-for-byte. It also removed legacy URLs from 81 source-capture metadata records and updated one archival mention of the retired player. Readback found zero legacy references across the course, modules, and lessons. The course had zero separate lesson-resource rows. The served course catalog, lesson, and program-library entry routes and their course scripts had no hard-coded legacy destination.

## Lesson player

Production already serves the member lesson route and its two-pane stylesheet. It positions embedded video to the left on desktop, above the teaching pane at widths up to 700px, and lets the teaching pane scroll independently. The current production course has zero video bindings. Draft PR #315 adds a fixed panel for an unwired Holistic Clarity lesson, rejects retired-platform destinations, and supplies member-authorized Bunny playback. The draft is based on the Academy route and preserves its own auth, progress and lesson-work RPCs. Champion Life’s Dream Track and Getting a Grip on the Basics course source were inspected as layout references. No Champion Life course content or credentials were reused.

## Bunny status by lesson

Production readback after cleanup found **0 wired and 88 unwired records**. Upload readiness could not be checked from this workspace. A title in this ledger identifies a course record, and the status reports its production media binding. The draft player accepts the confirmed library 838059 video ID through the existing lesson media field. Duplicate titles must be matched by lesson ID before updating a row.

| Module | Lesson | Record status | Bunny binding |
| --- | --- | --- | --- |
| Enrollment | Welcome To Holistic Clarity | published | Unwired |
| Enrollment | Welcome To Holistic Clarity | draft | Unwired |
| Enrollment | The 4 Cornerstones Of Your Success | published | Unwired |
| Enrollment | The 4 Core Principles Of A Longevity Lifestyle | published | Unwired |
| Enrollment | The Health Spectrum: Peace or Chaos | published | Unwired |
| Enrollment | Your Health Bank | published | Unwired |
| Enrollment | Course Support | published | Unwired |
| Enrollment | Supplies & Equipment | published | Unwired |
| Enrollment | Mentality Targets | draft | Unwired |
| Step 1 - The Grateful White Belt | Mentality Targets | draft | Unwired |
| Step 1 - The Grateful White Belt | Psychological Homeostasis | draft | Unwired |
| Step 1 - The Grateful White Belt | Learn To Learn Better | draft | Unwired |
| Step 1 - The Grateful White Belt | Gratitude Is A Superpower | published | Unwired |
| Step 1 - The Grateful White Belt | The White Belt Mentality | draft | Unwired |
| Step 1 - The Grateful White Belt | Multiplied Community Learning | draft | Unwired |
| Step 1 - The Grateful White Belt | Start Your Gratitude Log | published | Unwired |
| Step 2 - Rehydration | Rehydration Targets | published | Unwired |
| Step 2 - Rehydration | The Dangers Of Chronic Dehydration | published | Unwired |
| Step 2 - Rehydration | The Ultimate Drinking Water | published | Unwired |
| Step 2 - Rehydration | Water Is The Most Important Nutrient | published | Unwired |
| Step 2 - Rehydration | Water's Electrical Roles Inside The Cell | draft | Unwired |
| Step 2 - Rehydration | The Sodium-Potassium Cellular Pump | published | Unwired |
| Step 2 - Rehydration | Daily Rehydration Equation | published | Unwired |
| Step 3 - Open Drainage Pathways | Drainage Targets | draft | Unwired |
| Step 3 - Open Drainage Pathways | Toxemia A Root Cause of Disease | draft | Unwired |
| Step 3 - Open Drainage Pathways | The Colon Is The Biggest Drain | draft | Unwired |
| Step 3 - Open Drainage Pathways | A Clean Gut-Brain Is Needed For Peace | draft | Unwired |
| Step 3 - Open Drainage Pathways | Natural Detoxification Pathways | draft | Unwired |
| Step 3 - Open Drainage Pathways | The 4D's of Detoxification | published | Unwired |
| Step 3 - Open Drainage Pathways | Keep A Neutral Bowel Transit Rate | draft | Unwired |
| Step 3 - Open Drainage Pathways | Drainage Markers Assessment | published | Unwired |
| Step 3 - Open Drainage Pathways | Holistic Detox Cheatsheet | published | Unwired |
| Step 3 - Open Drainage Pathways | Barley Grass: Natural Gut Healing | published | Unwired |
| Step 3 - Open Drainage Pathways | Gut Friendly Foods List | draft | Unwired |
| Step 3 - Open Drainage Pathways | Raw Cacoa: Powerful Anti-Oxidant Loading | published | Unwired |
| Step 3 - Open Drainage Pathways | Nano Silver: Immune Supporting Anti-Parasitic | published | Unwired |
| Step 4 - Enhance Digestion | Digestion Enhancement Targets | published | Unwired |
| Step 4 - Enhance Digestion | All Diets Are Limited By Digestion Efficiency | draft | Unwired |
| Step 4 - Enhance Digestion | The Living Diet Simplified | published | Unwired |
| Step 4 - Enhance Digestion | Longevity Friendly Recipes | published | Unwired |
| Step 4 - Enhance Digestion | Holistic Food Sourcing Guide | published | Unwired |
| Step 4 - Enhance Digestion | The 4-Meal Eating Window | published | Unwired |
| Step 4 - Enhance Digestion | Pre-Meal Smile Test | published | Unwired |
| Step 4 - Enhance Digestion | Raw Food with Every Meal | draft | Unwired |
| Step 5 - De-Stress The Brain | De-Stressed Brain Targets | draft | Unwired |
| Step 5 - De-Stress The Brain | The Root Factors Of Cognitive Decline | draft | Unwired |
| Step 5 - De-Stress The Brain | Brain Health Simplified | published | Unwired |
| Step 5 - De-Stress The Brain | Understand Your Cognitive Ability | draft | Unwired |
| Step 5 - De-Stress The Brain | History Of Stress | draft | Unwired |
| Step 5 - De-Stress The Brain | 5-Minute Stress Pattern Breaking Protocol | published | Unwired |
| Step 6 - Calm Hormone Disruption | Hormone Calming Targets | draft | Unwired |
| Step 6 - Calm Hormone Disruption | The Stages Of Hormone Collapse | draft | Unwired |
| Step 6 - Calm Hormone Disruption | Stabilize The Circadian Rhythm | draft | Unwired |
| Step 6 - Calm Hormone Disruption | Cleansing Out The Interference | draft | Unwired |
| Step 6 - Calm Hormone Disruption | Circadian Anchoring | draft | Unwired |
| Step 6 - Calm Hormone Disruption | The Endocrine Network | draft | Unwired |
| Step 6 - Calm Hormone Disruption | The Stages of Restful Sleep | draft | Unwired |
| Step 6 - Calm Hormone Disruption | Morning Priming Routine | draft | Unwired |
| Step 6 - Calm Hormone Disruption | Nightly Rest Routine | draft | Unwired |
| Step 6 - Calm Hormone Disruption | Hormone Imbalance Symptom Chart | draft | Unwired |
| Step 6 - Calm Hormone Disruption | Remove Hormone Disruptors | draft | Unwired |
| Step 7 - Movement Rehabilitation | Movement Rehabilitation Targets | published | Unwired |
| Step 7 - Movement Rehabilitation | You Are An Athlete! | draft | Unwired |
| Step 7 - Movement Rehabilitation | Movement Is Medicine | draft | Unwired |
| Step 7 - Movement Rehabilitation | Components Of Functional Fitness | draft | Unwired |
| Step 7 - Movement Rehabilitation | Daily Walk: Lifestyle Health Habit | published | Unwired |
| Step 7 - Movement Rehabilitation | Range Of Motion Training Routine | draft | Unwired |
| Step 7 - Movement Rehabilitation | 5x15 Workout Full Body Workout | draft | Unwired |
| Step 8 - Correct Negative Self Talk | Self Talk Targets | draft | Unwired |
| Step 8 - Correct Negative Self Talk | Your Words Have Power! | draft | Unwired |
| Step 8 - Correct Negative Self Talk | Positivity Instead of Negativity | draft | Unwired |
| Step 8 - Correct Negative Self Talk | Words Dictate Our Behavior | draft | Unwired |
| Step 8 - Correct Negative Self Talk | Make Your Life Affirmations | published | Unwired |
| Step 9 - Your Daily Health Regimen | Daily Regimen Targets | published | Unwired |
| Step 9 - Your Daily Health Regimen | Break Out From The Perfectionist Prison | draft | Unwired |
| Step 9 - Your Daily Health Regimen | Fail To Plan, Plan To Fail | draft | Unwired |
| Step 9 - Your Daily Health Regimen | Make Progress Every Month | draft | Unwired |
| Step 9 - Your Daily Health Regimen | M.O.M.E.N.T.U.M. Plan Builder Worksheet | published | Unwired |
| Step 9 - Your Daily Health Regimen | 9 First Steps | published | Unwired |
| Graduation | Holistic Clarity Graduation Exam | draft | Unwired |
| Bonus Education | Gut-Brain Health Training | draft | Unwired |
| Bonus Education | Longevity Matrix Overview | draft | Unwired |
| Bonus Education | The Principles Of ReVitalized Gut Health Are Simple! | published | Unwired |
| Bonus Education | The Principles Of Brain Health Are Simple! | draft | Unwired |
| Bonus Education | The Principles Of Hydration Are Simple! | published | Unwired |
| Bonus Education | The Principles Of The Living Diet Are Simple! | draft | Unwired |
| Bonus Education | Bonus Education | draft | Unwired |
| Bonus Education | The 4 Rs To Breaking Bad Habits | draft | Unwired |
