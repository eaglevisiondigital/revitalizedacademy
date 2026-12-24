# Staging lesson recordings · December 23, 2026

**14 of 91 published lessons have a verified Bunny binding.** Five are new. Three signed-in playback captures are still pending.

## Staging changes

The Dec 20 synthetic fixture on `bvooallokgfktssadsrv` contains 86 published Holistic Clarity lessons and one published lesson in each of five other courses. Two duplicate drafts in [slots 2 and 9](https://github.com/eaglevisiondigital/revitalizedacademy/blob/c6d3624a40787823e0b8508c5ff4d7f5f4a2fffb/docs/HOLISTIC_CLARITY_VIDEO_LEDGER_20261210.md) remain untouched.

| Slot | Course | New recording |
| ---: | --- | --- |
| 89 | TGIM | TGIM 1 Consistency Is the Key to Winning |
| 90 | Matcha Mornings | Matcha Mornings 001 How To Regulate Your Emotions |
| 91 | Establish Her | Introduction To Establish Her - July 6th 2024 |
| 92 | Partners and spouses | What Do You Appreciate Most About Your Partner - Nov 5th 2025 |
| 93 | Additional classes | How To Poop Healthy - Nov 12th 2025 |

The [original walk](https://github.com/eaglevisiondigital/revitalizedacademy/blob/ea6528bc0c35e78b6f56cefdd6767de842ca1413/scripts/staging/course-playback-walk.cjs) identifies those five course and title pairs. The read-only TEST inventory yielded 65 unique IDs in library 838059 across 121 placements. The dedicated series and their repeated TEST placements agreed on each new ID. All nine earlier bindings matched. The other 51 recordings have no matching published staging title.

All 77 unbound rows are Holistic Clarity content lessons. The Drive register identifies `the-4ds-of-detoxification.mp4` for slot 29, **The 4D's of Detoxification**. There is no matching Bunny ID. The other 76 have no verified recording match. The owner's private table gives each title, slot, course, module, staging row ID and either a Bunny ID or a reason. Keep the full inventory and playback evidence out of public assets and logs.

## Data verification

The staging update filled five null `media_url` fields in the existing player format and refreshed their timestamps. Readback at 20:09 UTC showed five changed rows, 14 distinct bindings and no changes to the other 88 records. No schema, credentials, access policies, course assignments, production data or site release changed.

- [Read-only TEST extract](../../../scripts/staging/bunny-recordings.sql) selects the five dedicated series rows. Its JSON is private.
- [Staging data repair](../../../scripts/staging/bunny-lessons.sql) is a replayable version of the applied change. It requires five distinct IDs, matching original and series placements, exact titles and courses, and the staging fixture metadata. It refuses to run with the empty inventory checked in here. The change is already applied. For an isolated repeat check, supply the extract as the JSON array in a private copy, using only project `bvooallokgfktssadsrv`. Never commit the populated copy or put this script in migrations.
- Repeating with verified input changed zero rows. Empty input, a duplicate, a changed title and two transposed recording IDs each raised the expected error. A full readback matched the prior result.
- Under the authenticated database role, each of two synthetic members passed the paid access check and saw six courses, 91 distinct lessons, all five new mappings, no drafts and no other user's rows. A user ID without enrollment saw zero courses and lessons.

## Playback acceptance remains open

The Cloud network blocked the staging Supabase and Bunny hosts. The workspace then failed to restart. Database access tests cannot establish that a browser decodes a recording. No playback screenshots are claimed.

The [capture script](../../../scripts/staging/bunny-lesson-walk.cjs) uses the existing [staging preview](https://deploy-preview-411--revitalizedacademy.netlify.app/member/courses/?view=mine) at `ba63c4ea664ece9a7d9f53b6ecc9fa8c3e696b83`. Its lesson script matches the draft base. Save the five-row TEST JSON array privately as `.staging-private/recordings.json`. Run `node scripts/staging/bunny-lesson-walk.cjs` in a private desktop session with Playwright and Chromium installed. Sign in through the member page with an enrolled synthetic staging account. No provider key or service role is needed.

The walk opens My Courses, selects each new lesson and checks the title and exact embed against that private inventory. It requires at least five seconds of advancing time, increasing rendered frame counts and nonzero video dimensions. It stops after three successful captures and fails if it cannot verify three. A fresh directory under ignored `.staging-private/` holds the report and PNGs. Inspect the images privately before accepting playback. Do not attach them to public CI artifacts.
