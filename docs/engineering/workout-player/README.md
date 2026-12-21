# Member Workouts and the 5x15 player

[Draft #419](https://github.com/eaglevisiondigital/revitalizedacademy/pull/419) · [Tested application](https://github.com/eaglevisiondigital/revitalizedacademy/commit/cb584bda91d3a621975a971cf3995dccc4d944d9) · December 21, 2026

In **My Program → Workouts**, open an assignment under **For You** or choose a published workout under **Library**. The same player shows one exercise at a time, with a video, the prescribed work and the coach's notes. Previous, Next exercise and the numbered list change the active exercise. Only an assigned workout has a Mark complete button. Completion still writes through `complete_my_client_workout` and links to Progress.

[![Desktop player showing the squat alongside all five exercises](06-player-1280.png)](06-player-1280.png)

## What the search found

The initial search covered 649 remote branches and their reachable history, including documents, migrations, tests and library sources. The next two merged branches added navigation and tracking work. **No complete 5x15 player was found.**

| Source | Finding |
| --- | --- |
| `main` at `5ecbd94b`, [release inventory](../../../config/release-338-inventory.json) | Four locked files under `member/workouts/` were listed without their source. The new overlay replaces all four together. |
| `codex/rva-track4-workout-taxonomy`, [build notes](https://github.com/eaglevisiondigital/revitalizedacademy/blob/c1c091cc/CURRENT_BUILD_STATE.md#L1037-L1041) and [library fixture](https://github.com/eaglevisiondigital/revitalizedacademy/blob/c1c091cc/tests/member-published-workouts.cjs) | **5x15 At Home Bodyweight Workout** was a published template with five ordered exercises and no video URLs at that audit. **5x15 4 Week Bodyweight Workout** was a separate beta draft with no scheduled workouts. The title supplies no universal set or rep count. |
| `codex/rva-acceptance-evidence-20261215`, [inventory, item 49](https://github.com/eaglevisiondigital/revitalizedacademy/blob/750c4fe8/docs/engineering/acceptance-20261215/inventory.md#L103) | The dedicated whiteboard workout was marked incomplete. |
| `codex/rva-personalized-plans-20261216`, [member code](https://github.com/eaglevisiondigital/revitalizedacademy/blob/9bb6d0aa/member/workouts/client-workouts.js) and [#382 evidence](https://github.com/eaglevisiondigital/revitalizedacademy/blob/codex/rva-personalized-plans-20261216/docs/engineering/personalized-plans/README.md) | The member plan had a shared frame above the list. TEST had no 5x15 listing. The assignment, For You, calendar and completion code were reused. |
| `codex/rva-track7-player-app`, [video ledger, row 68](https://github.com/eaglevisiondigital/revitalizedacademy/blob/codex/rva-track7-player-app/docs/HOLISTIC_CLARITY_VIDEO_LEDGER_20261210.md#L92) | A separate course lesson lacked a Bunny identifier. |
| `codex/repdb-exercise-library` and `codex/repdb-exercise-library-beta`, [source notes](../../REPDB_EXERCISE_LIBRARY_V1_2026-10-07.md) and [adapter](../../../netlify/lib/repdb.cjs) | The pinned 609 exercises use free WebP stills. No RepDB paid animation, republished dataset or external asset was used to make the clips. |

## Data and video

The route retains the sign-in and paid-member checks. Published browsing uses the same published templates, exercise links and exercises as [#314](https://github.com/eaglevisiondigital/revitalizedacademy/pull/314). Its optional catalog RPC was absent on TEST. The client reads published rows under existing row-level security and orders them by sort order and ID. Assignment details remain behind the existing member RPC. The catalog cannot mark a template complete. A failed catalog request leaves the member's assignments available.

The player uses the exercise's `video_url` first. It supports direct MP4, M4V and WebM files, YouTube, standard Vimeo IDs and Bunny embeds. It never embeds an arbitrary web page. For five exact exercise names with a blank URL, the draft supplies original six-second silent 3D examples. A different name with no media keeps its own instructions and an unavailable message. Please have a coach review the five animations before release. The draft makes no claim that an instructor recorded them.

## Signed-in staging walk

Chromium loaded the 415-file staging build over local HTTPS. The non-default Supabase TEST branch handled Auth and all member data requests. One existing synthetic account from #382 signed in and signed out locally. No user responses were mocked. No Netlify or production frontend was deployed. TEST initially had five published workouts, no 5x15 template and no exercise video URLs.

| Step | Result and evidence |
| --- | --- |
| Open Workouts | **Pass.** [For You](01-workouts.png) showed the existing two-week plan and 1 of 2 complete. |
| Start the assigned workout | **Pass.** [Start Workout](02-start.png) opened the scheduled walking session. **Video unavailable for this session.** The library has no clip for Synthetic Walk. |
| Play the completed assignment | **Pass.** [Bodyweight Squat](03-completed-squat.png) used the local example with 3 sets, 8 reps and 45 seconds of rest from the existing assignment. |
| Start the five-exercise workout | **Pass.** [Library](04-library.png) opened a temporary TEST template. Its exercise order followed the #314 fixture. Its training values were synthetic. |
| Play all five and move between them | **Pass.** [Squat](05-1-squat.png), [pull-up](05-2-pull-up.png), [hollow hold](05-3-hollow-hold.png), [push-up](05-4-push-up.png) and [calf raise](05-5-calf-raise.png) each played inline. The squat had a blank URL. Four supplied library URLs pointed to the other four clips. [Playback measurements](playback.json) show time advancing, playing state and video frame counts. The selected exercise changed without leaving the page. |
| Change width | **Pass.** No horizontal overflow at [320](06-player-320.png), [390](05-1-squat.png), [768](06-player-768.png) or [1280](06-player-1280.png) pixels. |
| Open Progress quick start | **Pass.** [The shortcut](07-quick-start.png) opened the same upcoming assignment. The saved plan remained at 1 of 2. Automated tests exercised completion, failed saves, retries, account changes and the Progress link. The browser did not complete another session. |

The deletion confirmation for the temporary TEST data expired. The template and its four new exercise rows were archived instead. Their five links remain attached to the archived template. A fresh read confirmed five published workouts, no visible fixture, one completed assignment and one scheduled assignment. The existing squat and plan were unchanged. No migration, access change, enrollment, agreement, pricing or payment work was needed.

## Verification

The [regression gate](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/50901083616) and [assessment checks](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/50901083753) passed for the tested application commit. GitHub ran both frozen Deno commands because the Cloud computer could not access the JSR registry.

| Suite | Result |
| --- | --- |
| Full default test command | 288 passed. Includes the 13 member workout tests and the staging and release file checks. |
| PostgreSQL and row-level security | 518 passed, including cross-database sync, on disposable PostgreSQL 17 databases. |
| Edge | Frozen type check passed. 78 tests passed. |
| Office recovery | 99 passed. Two existing checks require the full locked static snapshot and were skipped. |
| Assessment | 20 passed separately. These also run in the default suite. |
| RepDB | 16 passed with the pinned dataset and the restored, verified library assets in an isolated copy. |
| JavaScript | 225 files passed syntax checks. |
| Staging | 415 files built. The release overlay tests verified the four player files and the five MP4 files. |
