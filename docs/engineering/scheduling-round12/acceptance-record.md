# Round 12 acceptance record

The [release package](release-package.md) records release and rollback steps. Hosted acceptance runs in a single ordered sequence documented in [the preview pack](hosted-acceptance.md).

## Starting state and access

Cloud network control plane, observed November 29, 2026 at 11:17 p.m. CST. Policy restricted and enforced, spec version 1 desired and observed, observations current, package-manager preset enabled, and custom allowed hosts empty. No approved preview host appeared in the custom allowlist. These values were read without modifying the environment.

- The two PR #89 Netlify Deploy Preview host probes and the approved Supabase preview host probe returned `curl: (56) CONNECT tunnel failed, response 403` with HTTP `000`.
- The connector's project metadata lookup returned `NotFoundException: Project not found`. Its project URL and read-only ledger commands confirmed the exact preview ref and returned 213 historical migration entries.
- Read-only preview aggregate checks observed zero eligible staff or advocates, zero active future appointments and zero existing overlap pairs. No eligible fixture identities or secret/runtime variable bindings were observed. The actual recipient allowlist was inaccessible.
- No hosted Auth operation, fixture mutation, notification or production check was attempted.

## Executed local and boundary evidence

| Scope | Command | Observed output |
| --- | --- | --- |
| Preview preflight | `node --test tests/r12-preview-preflight.cjs` | `tests 6`, `pass 6`, `fail 0` |
| Ordered dry run | `node scripts/staging/r12-acceptance.cjs --dry-run https://deploy-preview-89--revitalizedacademy-staging.netlify.app 61c74e40c5eada1af0c095514f9d47a091c6267a` | `PRE-01 PASS plan=16 steps` followed by `NET-01 BOUNDARY first outbound request is GET /runtime-config.js from the exact preview origin; no request or sign-in made` |
| Read-only boundary request | Same origin and SHA, `--check-preview` | `NET-01 BLOCKED curl 56: CONNECT tunnel failed, response 403` |
| H9 baseline backend regression | `npm run test:backend` in isolated local PostgreSQL 17, before Round 12 SQL | `Restored live baseline + forward migrations into an empty local database`. `tests 242`, `pass 242`, `fail 0` |
| Existing Edge regression attempt | `deno test --frozen --config supabase/functions/deno.json tests/edge/` | `error: JSR package manifest for '@supabase/functions-js' failed to load`, no suite result |

The PR #89 origin and SHA identify the opening diagnostic. The integrated [draft PR #160](https://github.com/eaglevisiondigital/revitalizedacademy/pull/160) had initial GitHub-verified candidate `7f1ba83ed21537762cdf2777f27163e9ee4ef142`. The ordered plan also ran against its bound staging alias `https://deploy-preview-160--revitalizedacademy-staging.netlify.app`:

```text
PRE-01 PASS plan=16 steps
NET-01 BOUNDARY first outbound request is GET /runtime-config.js from the exact preview origin; no request or sign-in made
NET-01 BLOCKED curl 56: CONNECT tunnel failed, response 403
```

The first two lines are from the dry run. The last line is from a separate read-only request. The future hosted run requires the final candidate's matching immutable deploy record and exact SHA.



## Integrated frontend and build

| Command or artifact | Output |
| --- | --- |
| `TZ=America/Chicago npm test` | `tests 567`, `pass 540`, `fail 0`, `skipped 27`. The same 27 historical snapshot cases were skipped at the starting line |
| Focused booking, founder setup, calendar, work, sign-in and preflight cases | `tests 29`, `pass 29`, `fail 0` |
| `npm run check:js` | `85 JavaScript files pass syntax checks.` |
| Isolated deploy-preview build test with PR alias and immutable origin | `{ files: 327, environment: 'staging' }` |

Focused output included the first founder's purpose and recurring week with a closure, the second founder's first limited window, a named conflict warning, all three advocate purpose submissions and stale-slot rejection, one booking appearing in both calendar modes, and a task and booking follow-up appearing together with source labels. The one-call integration test that loads the actual founder UI against disposable PostgreSQL separately verified these cases with the real scheduling RPCs.

## Scheduling permission and booking transaction cases

The focused permission suite ran on disposable PostgreSQL 17 with the baseline and both scheduling migrations. The tested SQL digests were `315feef9094a89874f647a4289d1c7ea3096fe4bfb81e23e9862d02283990fe1` (rules) and `5e2afa3c4be4db4238b2deaacaf33118bce9b1c7ce220c383e4a9282fb091800` (calendar and tasks). Command was `RVA_TEST_FILE=r12-permissions.test.cjs npm run test:backend` with the repository test runner's loopback connection.

```text
Restored live baseline + forward migrations into an empty local database.
✔ RLS denies an advocate raw availability reads, inserts and full-table maintenance
✔ RLS gives advocates their own and participant appointments only on both calendar and base reads
✔ RLS gives advocates their assigned project tasks and booking follow-ups only
✔ RLS denies signed-out routes for configuration, calendar, appointments and project tasks
✔ Anonymous Auth sessions cannot see appointments or project task assignments
✔ All three seeded purposes produce scoped calendar, participant, notification and follow-up records atomically
✔ Both founders and authorized admin can configure, with host ownership and matching audit actors
✔ Advocates see only active, bookable purposes, with no raw configuration access
tests 8
pass 8
fail 0
```

The fixture test verified two independent founder saves and the authorized admin's purpose edit, with matching audit actors. A founder's attempt to edit the other founder's time, an admin with an explicit permission denial, both advocate configuration access and unauthenticated access returned SQLSTATE `42501` or empty reads under RLS as specified by the test. Three actual booking RPCs on separate engine-returned slots wrote three calendar records, seven participants, four follow-ups and six in-app notification rows. Each replay returned `23P01 SLOT_TAKEN` and left all four counts unchanged. The separate two-connection PostgreSQL race is in the rules handoff.



## Combined database and release-port results

The final combined database run executed `npm run test:backend` on integrated source `09badf9d540b2453ebb2ae4af333f23fcec3f7de` with R12-5 fixture isolation `587eb30c69e5c8189d77ccf33a1cca61ba704f8e` included. The prior aggregate run had 11 failures from synthetic test data and mocked authority leaking across suites. The fixture isolation rolls back those changes, and role fixtures now distinguish founder-only authority from an admin grant.

```text
✔ slot generation applies each host time zone, both buffers, overrides, exceptions, effective dates, notice and horizon
✔ spring-forward gaps do not generate fake slots and fall-back wall minutes map to both real ranges
✔ two simultaneous attempts on one last slot yield exactly one booking, with zero duplicate consequences
✔ confirmations and reminders link Health Advocates, hosts and verified clients to their own portals
tests 266
pass 266
fail 0
skipped 0
```

The PostgreSQL concurrency assertion used two sessions competing for the only slot. It required one success and one `23P01 SLOT_TAKEN`, then checked one booking with three participants, two follow-ups and two notifications.

The offline port from `57ce41a88b4645d1c7f046a61218f15b7c7df2f8` onto current main `79debed92925b920f9052d9c522a796bbf929223` built 401 files and passed 46 frontend regressions with zero failures. Patch SHA-256 `b4bd74a5001736c10ac9e895ffd81dc3980c73e7917abc3ef6b715d203ad4b07`. The portal, migration, rollback and port helper files were byte-identical between that source and `09badf9d540b2453ebb2ae4af333f23fcec3f7de`.

## Populated rollback rehearsal

The populated rollback rehearsal ran from `09badf9d540b2453ebb2ae4af333f23fcec3f7de`. Disposable local PostgreSQL loaded the recovered baseline, inserted a legacy availability rule, applied both forwards, edited that rule, and created a synthetic scheduling booking and project task. It then applied the two packaged downs in reverse order and asserted API removal, private archive isolation, legacy function restoration and retention of the prior availability and task record. The database was dropped by the rehearsal cleanup.

```text
PASS forward order rules -> calendar and project tasks
PASS reverse rollback order calendar and project tasks -> rules
PASS legacy calendar/reminder function and original availability preserved
PASS private booking archive and owner-only project task retained
```


| SQL in the tested release | SHA-256 |
| --- | --- |
| Rules forward | `6b9e36ed313e0cbf0c346ae19fbc7cdf4cf9195b4d2d3900c81c74599400a3d2` |
| Calendar and projects forward | `557a2fb85e73ae982c8dbee7b48a881e651948f92c316fb3d568d856eaa6c5d7` |
| Rules rollback | `e239d244399ce203b3cacc62c3aa74f901dfaad9002a7d98d90f8882a7294fdc` |
| Calendar and projects rollback | `b0ac93898db019a98ac31ef53d129f9b629a019d7006fd8e66600cd8532e5997` |

## Hosted evidence status

| Steps | Required observation | State |
| --- | --- | --- |
| PRE-01 | Ordered plan and safety preflight to network boundary | Executed locally |
| NET-01 | Hosted runtime bound to the approved preview ref | Blocked at preview transport |
| NET-02 and PRE-02 | Approved Auth host alive, exact deploy and migration, fixture and outbound controls confirmed | No hosted result |
| RLS-01 | Anonymous browser and API denial | No hosted result |
| FOUNDER-01 and FOUNDER-02 | Two founders configure purpose and availability, with audit | No hosted result |
| RLS-02 | Authorized admin configures, advocates cannot access configuration | No hosted result |
| BOOK-01, BOOK-02 and BOOK-03 | Seeded purpose bookings, participants, follow-ups and duplicate prevention | No hosted result |
| CAL-01 | The same booking appears in the calendar and correct status column | No hosted result |
| FOUNDER-03 | Conflict warning names the booking and preserves it | No hosted result |
| WORK-01 | Assigned project task and generated follow-up appear together in My Work | No hosted result |
| RLS-03 | Advocates only see their own and participant bookings and their own tasks | No hosted result |
| CLOSE-01 | Run evidence and fixture row inventory | No hosted result |

## Verdict

NOT PRODUCTION READY

The hosted run is the round's single remaining proof item. R12-6 owns execution of the staged sequence and capture of founder configuration, booking, calendar and My Work evidence on the exact preview.

| Hosted proof prerequisite | Owner | Current evidence |
| --- | --- | --- |
| Matching immutable candidate deploy and working preview transport | R12-6 | The PR #160 alias stopped at NET-01 with CONNECT 403. No exact immutable runtime could be verified. |
| Approved preview forward migration application and receipt | R12-2 and R12-5 | Two managed applications of the pinned rules migration to `ferlxtisjxdvkjkgkqiy` ended when the execution runtime reset before returning a provider receipt. The subsequent read-back at 1:49 a.m. CST on November 30 found the same 213 ledger entries ending at `20261128142526`. Both Round 12 tables and both configuration/task RPCs were absent. The dependent calendar and task migration awaits the rules migration. Both forward files passed with their reversals in disposable PostgreSQL. |
| Preview Auth fixtures and notification isolation | R12-6 | The opening catalog had zero eligible staff and Health Advocates. The supported Auth route and preview notification recipient controls could not be verified. |
