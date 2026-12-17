# Audit follow-on verification

[Draft #394](https://github.com/eaglevisiondigital/revitalizedacademy/pull/394) is an isolated review. Keep it unmerged. The only eligible project is `ferlxtisjxdvkjkgkqiy`. The parent is production and remains read-only. The [preview configuration](../../scripts/staging/config.cjs) validates the site, review, project, branch, deploy context and origins. The application uses the usual access checks. The Netlify build publishes a separate directory and bundles one function without Edge functions or schedules.

## Signed-in observations

| Area | Observed in TEST | Remaining checks |
| --- | --- | --- |
| Courses | Six entitled enrollments and lesson reads. Learn and Program Library agree on 65 distinct recording references. A second member was denied another learner’s URL. | Reconcile the full provider list and failed records. Check signed playback and resume through the hosted origin. Do not infer video availability from a lesson read. |
| Mobile | Ten protected page checks with a second tab holding the older SDK lock. A non-entitled control was denied. | Real mobile OS suspension and production release. |
| Dates | Eight member and owner views refreshed across local midnight in Brisbane. A late write was rejected, and prior dates remained available. | Confirm the deployed readers on any separate release target. |
| Scheduling | Coach moved one session and its original reminder. An owner set two windows and approved and declined requests. Two simultaneous claimants produced one success. A historic expiration was visible after sign-in, and alternate slots were available. | Real staff rosters and delivery are outside the synthetic walk. |
| Advisor | Member asked free-form questions, received exact attributed excerpts, and selected topic suggestions. Unsupported and medical prompts were declined. | Exact eight guidance criteria, full corpus coverage and production availability. |
| Plans | Assigned coach built and replaced workouts and meals. Member progress, diary and prior data survived replacement. Another member could not read them. | Real roster and account histories. |

## TEST installation history

Do not replay these changes. Match actual schema, function definitions and migration history separately for any future release. Previous TEST plan migrations are recorded in [#382](personalized-plans/README.md).

| TEST version | Scope |
| --- | --- |
| 20261217134319 | Existing #384 preparation-task trigger |
| 20261217134439 | TEST lesson reads, progress and workspace contract |
| 20261217134441 | Local-day wrappers with owner progress and nutrition prerequisites |
| 20261217134732 | TEST-only paid habit reader for the synthetic member |
| 20261217134745 | Indexed knowledge retrieval with attributed excerpts |
| 20261217140608 | Entitled course enrollment |
| 20261217141020 | Catalog read without implicit enrollment |

The dedicated TEST habit fixture and course provisioning do not belong in a production migration. No payment workflow, weekly replacement, founder calibration or report generation changes are part of this review.

## Repeating playback checks

Verify the build marker against the candidate commit and the public configuration against TEST and synthetic mode before signing in. Use an enrolled synthetic member on the immutable review or its alias. [The browser runner](../../scripts/staging/course-playback-walk.cjs) accepts an authenticated Playwright page and a private output directory. It checks the course, lesson, matching signed URL, decoded frames, uninterrupted time, fixed position, pause and reload. It records failure stages without printing tokens. Its fourteen defaults cover the nine known Holistic Clarity mappings and one per other group. Supply the original six C-058 cases separately when available.

The [signer](../../scripts/staging/course-playback.mjs) requires a Functions-scoped preview embed secret. Only the public TEST key is supplied during the build. Missing credentials, unsupported origins, mismatched lessons and unauthorized sessions fail closed. Keep tokens, detailed learner evidence and recording mappings out of the public tree.

For rollback, withdraw only the draft preview. Preserve learner history and existing deployments. Review TEST data dependencies before retiring fixtures or functions. No production rollback is required.

## Integrated preview readback

Netlify reported draft #394 ready for `8f7ea0e` with only `course-playback` and zero schedules. A browser on the Cloud computer could not reach that origin through its network policy. The integrated check rebuilt that revision with its preview configuration, then served the resulting files on loopback with only the local origin configuration replaced and the same content security policy. The synthetic members reached Learn, Program Library, workout and nutrition replacements, the Advisor invitation and booking decisions. The assigned coach could reopen the plan editor. The readback also showed unrelated unavailable or scope-restricted resources on member and staff screens.

The mobile runner initially attempted to read a previous document's background authentication response after navigation. It now counts only requests begun in the destination document. The repeated walk passed all ten protected views and local sign-out with the other tab holding a lock. A separate nonmember control remained blocked. This change affects only the verification script. No authenticated hosted signer result has been established.
