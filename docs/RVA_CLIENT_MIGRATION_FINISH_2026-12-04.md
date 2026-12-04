# RVA client migration finish record

December 4, 2026

The draft branch starts at `d9bcd419ca8ea489dd320491cd6d5eedc72e91f5`, the main revision after #276. The verified Netlify build is from `35aaf56e620f61da7c25df864917af4c389441aa`, with deploy ID `6b12d03be77202ca1f5232eb`. Netlify reports a ready, unpublished Deploy Preview for #277 with zero Netlify functions. [Draft PR #277](https://github.com/eaglevisiondigital/revitalizedacademy/pull/277) · [Hosted preview entry](https://6b12d03be77202ca1f5232eb--revitalizedacademy.netlify.app/member/)

| Must-have | Finish status | Walkthrough evidence |
| --- | --- | --- |
| Courses | **BUILT-UNPROVEN** | In local Chromium, the seeded client opened the written Holistic Clarity Welcome, saved a private note, and completed the lesson. The approved Welcome PDF matched its pinned source checksum. The video frame stayed fixed on the left at 1440×920 and above the lesson at 390×844 while the teaching area scrolled. The video fixture checked placement. Hosted YouTube playback and the full approved written curriculum remain unverified. |
| Nutrition | **BUILT-UNPROVEN** | The seeded client logged two servings. The diary reloaded with the saved entry and the client’s assigned plan. SQL checks confirmed the staff view uses the same diary rows and effective targets. An unrelated client could access only their own diary and plan. |
| File space | **BUILT-UNPROVEN** | The seeded client uploaded a synthetic PDF through the Edge handler, listed it, and downloaded it from private Storage. The assigned coach could read it. An unrelated client and unrelated coach were denied. |
| Messaging | **BUILT-UNPROVEN** | The seeded client sent a text message through the existing assigned Coach Inbox thread. The assigned coach received it. An unrelated client and coach could not read the thread. Database checks covered authorized coach replies and idempotent sends. |

## Member access and boundaries

The local browser used real GoTrue, PostgREST, PostgreSQL, Storage, and the Deno upload handler. The normal `/member/` sign-in handed the tagged account to `/member/app/` using the same session. The untagged account stayed in enrollment and was redirected there from a direct client-home URL. An assigned daily habit check-in persisted. The migration grant requires an authenticated account linked to an active primary client membership, completed account claim, and the staff-managed `client` tag. The paid lifecycle continues under its existing rules. [Redacted local walkthrough receipt](../deployment-evidence/2026-12-04-client-migration/local-walkthrough.json)

The approved target board `rva-app-target-board-20261127.jpg` was unavailable at the specified path. The client workspace uses the tracked RVA brand guide and recovered member components. Comparison to the original board remains open. [Tracked RVA brand guide](../brand-guide/index.html)

## Regression verification

On the preview code, GitHub Actions passed the assessment regression and the backend and public regression gate, including frozen Deno checking and tests. The isolated local runs passed 423 PostgreSQL checks, 54 public tests, and 60 migration checks. JavaScript syntax checks passed for 125 files. [Assessment run](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/47355976838) · [Backend and public gate](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/47355977118)

## Hosted acceptance

The deployment metadata confirms the preview is ready. The Cloud environment returned CONNECT 403 for the immutable preview and for the isolated Supabase Auth host. Both managed access requests failed before changing settings. The isolated project still needs these forward migrations, the new upload Edge entry with the exact preview origin, and a controlled synthetic client fixture with an assigned coach. An isolated Auth Admin binding is needed for fixture creation. The hosted client walkthrough is blocked until those are available.

The hosted walkthrough starts at the preview’s `/member/` route. Sign in with the seeded client, open Courses and the Holistic Clarity lesson, verify the video remains fixed while the lesson scrolls, log nutrition, upload and reopen a PDF under Files, and send a Messages check-in. Confirm the assigned coach receives the message and can open the file. Repeat the reads as an unrelated client and coach, and check that an untagged account returns to enrollment. Record the immutable deploy URL and the result of each action.

Production remains on locked Netlify deploy `6b12a2469d7be62c85611dff`. The preview build uses a separate Supabase reference. Validation wrote only to the disposable local fixtures and left hosted data untouched.
