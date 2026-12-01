# S11-1 scheduling establishment · December 1, 2026

**MODE L: the gate still stands closed and this round closes the non-hosted remainder.**

The S11-2 gate ran first. Its required surface was the Netlify provider and the direct preview Supabase route from this managed environment. Netlify returned the following fields for the latest PR #160 Deploy Preview at the live GitHub head. The error build exposes its summary and publication state. [S11-2 gate record][gate11] · [Netlify deploy][deploy]

```json
{
  "id": "6b0e7d6e8dbb5c8f46eb8ffa",
  "build_id": "6b0e7d6e8dbb5c8f46eb8ff8",
  "review_id": 160,
  "commit_ref": "93be693f7890cf553fb70293ca43dcef34361ead",
  "context": "deploy-preview",
  "state": "error",
  "published_at": null,
  "error_message": "Failed during stage 'building site': Build script returned non-zero exit code: 2",
  "summary": {"status":"unavailable","messages":[]}
}
```

GitHub's exact-head status had context `netlify/revitalizedacademy/deploy-preview`, state `failure` and target deploy `6b0e7d6e8dbb5c8f46eb8ffa`. The latest Netlify site listing surfaced the same deploy with `hasActiveDeploys:false`. S11-4's current Netlify project lookup returned `{"listed":38,"matches":[]}` after an exact name filter for `RVA_R12_PREVIEW_PUBLISHABLE_KEY`. Its fresh team lookup returned `No env var found matching key: RVA_R12_PREVIEW_PUBLISHABLE_KEY`. The deploy record itself exposes no variable-binding field. Cloud Environment reported `{"environment_variable":"RVA_R12_PREVIEW_PUBLISHABLE_KEY","optional":false,"state":"ready"}` for the separate runtime binding by name. The unpublished candidate had no eligible build receipt, so S11-2 made no `/scheduling-build.json` request. [S11-2 gate record][gate11] · [Cloud runtime and Netlify deployment scope][key]

With the normal direct preview route, S11-2 ran the following command.

```sh
curl --silent --show-error --head --max-time 12 --output /dev/null \
  --write-out 'HTTP %{http_code}\n' https://ferlxtisjxdvkjkgkqiy.supabase.co
```

```text
curl: (56) CONNECT tunnel failed, response 403
HTTP 000
```

curl exited `56`. Managed Cloud Environment administration owns restoring the exact restricted route to `ferlxtisjxdvkjkgkqiy.supabase.co`, publishing the managed configuration, and verifying the enforced rule and an origin response. The preview Supabase administrator owns the subsequent provider ledger, applies, index readback and fixture evidence. [Current direct probe][gate11] · [Prior receipt and owners][s103]

## Record surfaces and provenance

| Item | Required surface | Actual surface and evidence |
| --- | --- | --- |
| Next10 task-only messages, timing, and interim work | Original Codex task | Direct read returned `http=403 connect=200 exit=0` and `Domain forbidden`. [Original task][task10] |
| Prior six handoff heads, files, PR searches, description and main | GitHub | Direct provider connector metadata and Git transport. Immutable source blobs quoted below. [Draft PR #160][pr] |
| Prior local check outcomes and SQL evidence | Historical LOCAL and CI run records | Quoted from the original engineering records. [Checks][s104] · [Migration package][sql10] |
| Historical and live preview publication | Netlify provider | The original S10-4 read and the current scoped S11-2 read. [Prior preview report][s104] · [Current deploy][deploy] |
| Preview Supabase route | HOSTED PREVIEW transport | S10-2's historical read and S11-2's new direct `CONNECT 403`. [Prior probe][gate10] · [Current probe][gate11] |

The original task was requested read-only with `curl -sS --connect-timeout 8 --max-time 15 --output <scratch-file> --write-out 'http=%{http_code} connect=%{http_connect} exit=%{exitcode}\n' https://chatgpt.com/codex/tasks/6b0e78ab-7960-83ea-97c3-0dae13b4b039`. The following lines give the status and body.

```text
http=403 connect=200 exit=0
Domain forbidden
```

The direct Codex transcript, standalone final reply, task-only handoff messages, exact close time, duration and completed-agent count are named record gaps. The historical task submitter and DT, the courier sweep owner, hold these records at the original Codex task. The same holders own the exact interim per-window progress wording and the cited next-10-scheduling-days ruling (and its previous 90-day context). The latter wording was also absent from the scheduling policy source search documented below. GitHub supplies the committed close and the six handoff records. [Original task][task10] · [Prior consolidation][s106]

## GitHub readback

`git ls-remote origin refs/heads/main refs/heads/codex/rva-r12-6 'refs/heads/codex/rva-sn10-*' refs/pull/160/head` returned the following lines.

```text
93be693f7890cf553fb70293ca43dcef34361ead	refs/heads/codex/rva-r12-6
70ca2a665abeaa03deca9e8ab1218e236106ebe9	refs/heads/codex/rva-sn10-1
241f766f7a04307d3c4d91b085d61f108daf2501	refs/heads/codex/rva-sn10-2
faacc08cdef436e3c8ea07f925c8e00ac3a36d04	refs/heads/codex/rva-sn10-3
7b58101ecc8b0c343eb09ce3d3e5bc4049827e46	refs/heads/codex/rva-sn10-4
ec36193f0e04622b15a7aa415b194fa8187a3091	refs/heads/codex/rva-sn10-5
a2142dc256b3964edbcd044381d580dc91f8abb2	refs/heads/codex/rva-sn10-6
1c685b61afc511e24e4e410a9ade2608c8790c0c	refs/heads/main
93be693f7890cf553fb70293ca43dcef34361ead	refs/pull/160/head
```

All six heads match the supplied sweep. Six GitHub searches with `repo:eaglevisiondigital/revitalizedacademy is:pr head:codex/rva-sn10-N` and `state:all`, with `N` separately set to 1 through 6, each returned `{"issues":[]}`. The repository returned the exact S10-1 through S10-6 source files listed below. [Prior consolidation][s106] · [Draft PR #160][pr]

The GitHub PR metadata returned `state=open`, `draft=true`, `merged=false`, `mergeable=true`, `head_sha=93be693f7890cf553fb70293ca43dcef34361ead`, and `updated_at=2026-12-01T08:04:39Z`. The 40,458-byte UTF-8 description reads back with SHA-256 `c1e6a6eb3381bfe398852ef0b94f2f104961bfb6565a68348a9fe964cbdf08c8`, equal to the original S10-6 readback. Its scheduling headings open with “Next scheduling round · D10-A ruled” and “Scheduling Next Round 10 proof · MODE A”. [Live description][pr] · [Prior exact readback][s106]

The connector's PR payload carried `base_sha=79debed92925b920f9052d9c522a796bbf929223`. The live GitHub main ref above and the server's generated merge ref establish the actual comparison against `1c685b61afc511e24e4e410a9ade2608c8790c0c`. Fetching `refs/pull/160/merge` and running `git show -s --format='%H%n%P%n%s' FETCH_HEAD` returned the following lines.

```text
18dcd66181b7578791d6327e08201fec1a2afe77
1c685b61afc511e24e4e410a9ade2608c8790c0c 93be693f7890cf553fb70293ca43dcef34361ead
Merge 93be693f7890cf553fb70293ca43dcef34361ead into 1c685b61afc511e24e4e410a9ade2608c8790c0c
```

This is GitHub's comparison object. S11-1 made no merge. [Live main][main] · [GitHub comparison object][comparison]

## Next10 as recorded by its six handoffs

The following outcomes come from the handoffs' published Markdown and release evidence. The direct task gap above prevents confirming any alternate or interim wording in that task's transcript.

### S10-1 · Establishment

> GitHub independently establishes the committed engineering close and branch evidence.

> The ready Cloud input and the Netlify Deploy Preview Builds binding are distinct. S10-4 owns the provider readback and resulting build receipt. The next9 Netlify absence is a historical provider observation.

The original S10-1 record establishes the prior scheduling finish, the provisional candidate `629210135fc51db2b51797ad941467c0ddf90326`, the prior SQL and count reconciliation, historical source gaps and the ruled 45-minute setting. [S10-1 establishment][s101]

### S10-2 · Hosted acceptance and one-pass package

> **MODE A, hosted proof blocked on exact-candidate Deploy Preview publication.**

> **Hosted totals: 0/18 carried steps and 0/24 total. Pass 0, fail 24, skip 0.** All 24 are recorded below as `FAIL — not run`. The three opening HEAD probes were transport checks. No booking acceptance, fixture authentication, or preview writes began.

S10-2's original gate sentence reads as follows.

> MODE A, hosted work CAN run now (the readback is non-empty and both corrected Netlify preview probes return origin status lines).

The historical Mode A label reflects the previous round's transport gate. Its opening probe quoted the following lines.

```text
6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app
http=200 connect=200 redirect= exit=0
HTTP/1.1 200 OK
HTTP/2 200
x-nf-request-id: 01M8R8HHDGAW5NQRSHH7MN4HWB

6b0dbeff3a693f25d01bec26--revitalizedacademy.netlify.app
http=500 connect=200 redirect= exit=0
HTTP/1.1 200 OK
HTTP/2 500
x-nf-request-id: 01M8R8HJ29446M5MFBNA78ES4K

ferlxtisjxdvkjkgkqiy.supabase.co
curl: (56) CONNECT tunnel failed, response 403
http=000 connect=403 redirect= exit=56
HTTP/1.1 403 Forbidden
```

The first historical transport host was a different candidate. S10-4 recorded `http=404 connect=200 exit=0` for its `/scheduling-build.json` and `No valid scheduling build marker in the response`. The last PR #160 deploy attempt failed at exact candidate `93be693`. [S10-2 gate and probe][gate10] · [S10-2 acceptance][s102]

The one-pass package is `docs/engineering/scheduling-next8/s8-2-one-pass-hosted-verification.md` with the `docs/engineering/scheduling-next10/s10-2-hosted-acceptance.md` extension at `241f766f7a04307d3c4d91b085d61f108daf2501`. The original states:

> Next10 places the meeting-type and bookable-population extensions at step 18, adds the request proof at steps 19–23, and places sign-out at step 24. The package's fixture labels and inputs remain the source for the original steps. The designated preview fixture administrator holds the approved account, role, synthetic-recipient and delivery-isolation records needed before sign-in.

`git show 241f766f7a04307d3c4d91b085d61f108daf2501:docs/engineering/scheduling-next8/s8-2-one-pass-hosted-verification.md | sha256sum` returned the following lines.

```text
f5850842550dbffb713d210f6333adc4a46eb3e3cedfd06ba5b992026f098fd2  -
```

[Inherited package][onepass] · [Next10 extension][s102]

### S10-3 · Preview migration receipt and pinned SQL

> **MODE A · Diagnosed-and-owned.** Both corrected Netlify probes reached their origins. The enforced route to preview Supabase rejected CONNECT. The preview Supabase administrator owns the provider migration receipts, current ledger and index read-back, and fixture controls after Managed Cloud Environment administration restores the approved preview Supabase route. The R12-2 and R12-5 migration owners hold the separate approved concurrent-index source gap. Step 10 has no index-backed preview evidence.

> Preview migration receipts acquired 0, failed applies 0, applies executed 0. Database fixture results 0 executed. The D10-A configuration, window-controls and untouched Meet and Greet seed migrations each require separate preview receipts.

> All nine forward-and-rollback pairs in the release package match the closing GitHub-verified candidate, including the three S10-5 additions.

The pinned originals are `20261130051859_round12_scheduling_rules.sql` and `20261130051918_round12_calendar_and_project_tasks.sql`. The separate appointments criterion quoted in the receipt is `CREATE UNIQUE INDEX CONCURRENTLY` on `public.appointments (start_at, client_id) WHERE deleted_at IS NULL`. The recorded gap stands at the following wording:

> **Named record gap:** the approved old index name, exact `DROP`, complete concurrent replacement SQL, migration filename or version, and paired rollback are absent from the inspected branches and packages. The R12-2 and R12-5 migration owners hold the source and must supply it or reconcile the separate index criterion with the shipped exclusion constraint. The evidence leaves open whether the underlying discrepancy originated in the record, in a file, or in packaging. The historical SF-2 catalog response `"configured_project_ref":null` and `"appointments":null,"appointment_indexes":[]` had no verified preview binding.

S10-6 records `18/18`, `12/12` and `4/4` for the candidate, package and original pinned SQL comparison. Those byte checks continue to stand alongside the separate index gap. [S10-3 source and receipt][s103] · [SQL and rollback package][sql10] · [S10-6 comparison][s106]

### S10-4 · Draft and preview publication

> **S10-4 closing, MODE A.** GitHub verified the draft successor as conflict-free against live main and its required code checks passed. The Netlify Deploy Preview check failed. Preview publication remains diagnosed and owned by the Netlify project maintainer, with the preview-only Builds binding and exact-head publication receipt outstanding. S10-6 records that proof state on the draft PR. The handoff leaves the merge readiness gate open on preview publication.

> Site (revitalizedacademy): {"listed":38,"matches":[]}
>
> Team: No env var found matching key: RVA_R12_PREVIEW_PUBLISHABLE_KEY

For the older `dfc729005e94b2665d1a5fa3d4d613b2dc9fb56c` deploy `6b0de8fe8b8f006bc8804f55`, S10-4 recorded `state: error`, `published_at: null`, and `Failed during stage 'building site': Build script returned non-zero exit code: 2`. It placed the detailed failed command and first exception with the Netlify project maintainer. The same initial exception remains unavailable for the successor build, whose provider summary is quoted above. [S10-4 scope, checks and publish evidence][s104]

### S10-5 · D10 policy and window-controls close

> **MODE A. D10-A is set to 45 minutes in the candidate and verified in the local database fixture. Policy completeness remains open on hosted behavior, native app delivery and approved closer configuration.**

The GitHub close reports that `93be693` completed the per-window controls. It includes both forward migrations `20261201074308_scheduling_window_booking_controls.sql` and `20261201075104_scheduling_meet_and_greet_default.sql` and their paired rollbacks. The package states:

> Configured daily exceptions take priority in their covered time. The existing purpose-level daily cap still applies. Copied destination windows preserve their local hours in the destination host's calendar. Existing configs with omitted values still inherit the purpose's rules.

The scheduling-source search `git grep -n -i -E 'next (10|ten) scheduling days|prior 90|90-day|90 days' origin/codex/rva-sn10-5 -- docs/engineering/scheduling-next10 'portal/*scheduling*' 'portal/*booking*' 'supabase/migrations/*scheduling*' 'supabase/migrations/*_d10_*'` returned no matching lines. This leaves the stand-alone task-only interim wording with the historical task submitter and DT. The committed closing table follows verbatim. [S10-5 policy and evidence source][s105] · [Exact window-controls commit][candidate]

| Policy element and S9-5 starting state | Required and observed evidence | Closing form |
| --- | --- | --- |
| 1a. Instant open-block booking, first come first served. S9-5 (a) verified locally. | LOCAL DB `✔ D10 accepts the first instant booking inside a host open block`. It confirms the first appointment, its Calendar/task rows and `SLOT_TAKEN` for the second local fixture. LOCAL rollback rehearsal retained `✔ two simultaneous attempts on one last slot yield exactly one booking, with zero duplicate consequences`. | Local verification closed. HOSTED PREVIEW steps 8–10 await exact-head publication and S10-3's database receipt. |
| 1b. Outside-window requests stay pending. S9-5 (b) verified locally. | LOCAL DB `✔ D10 request stays separate until its host approves, then generates one calendar entry and follow-up`. LOCAL browser `✔ request-mode selection and receipt stay distinct from a confirmed appointment`. The pending fixture carried zero Calendar and task rows before approval. | Local verification closed. HOSTED PREVIEW step 19 awaits the published preview and fixture backend. |
| 2a. Host approval and booker status. S9-5 (c) verified locally. | LOCAL DB `✔ D10 manual decline returns the slot and creates no calendar entry or follow-up` and the approval case above. LOCAL browser `✔ booker sees approval and expiry and can return to open slots for the affected host`. | Local verification closed. HOSTED PREVIEW steps 19–21 await the published preview and fixture backend. |
| 2b. Website and native app notification. S9-5 (d) open. | LOCAL DB `✔ D10 new request creates one private website notice and routes push only to the host’s registered device`. LOCAL browser `✔ staff host receives a website request notice, can approve or decline, and can disable a structural booker`. The fixture assertion reads a delivery job with `status: "queued"`, `attempt_count: 0`, `sent_at: null`. The filename-scoped sender read returned `result=job.channel==="email"?await sendResend(job):await sendTwilio(job);`, while the only D10 runtime `push_delivery_jobs` matches were the migration constraint lines. | Website and queue behavior verified locally. Native delivery remains diagnosed-and-owned. The native app and push integration maintainer owns supplying the approved signed-in device registrar and provider, connecting the existing queue to a provider sender and recording acknowledgment and receipt on the same preview request as the website notice. HOSTED PREVIEW step 20 remains open. |
| 2c. The manual 20–30 minute follow-up is team practice. | LOCAL source. `git grep -nEi 'manual follow.?up\|20.?30.minute(s)?\|20 to 30 minute(s)?\|call or text' 6292101 -- portal/portal-scheduling-requests.js portal/portal-scheduling-setup.js supabase/migrations/20261130202000_d10_booking_policy.sql supabase/migrations/20261201001949_d10_request_outcome_links.sql` returned no matches, exit 1. The notification routine routes request, approval and decline events. The website offers the host's decision and the booker's proposed new open time. | Source verification closed. The 20–30 minute target remains a call or text by the booker. |
| 3. D10-A expiry and return to open booking. S9-5 (e) knew the handler, and its production-expiry row was open. | LOCAL DB `ℹ private.scheduling_booking_policy.request_auto_decline_minutes = 45` and `✔ D10-A uses the installed 45-minute deadline, releases the request slot, and directs the booker to open availability`. LOCAL browser `✔ expiry notification link opens the fresh booking page filtered to instant slots`. The fixture observes an unexpired request, makes it due in loopback, runs the actual expiry routine, checks the resulting `auto_declined` state, verifies one notice with the correct host-and-purpose link, and checks that a second run expires zero requests. | Named configuration and expiry wiring closed locally on the ruled 45. HOSTED PREVIEW step 23 is `FAIL — not demonstrated; not run`. Preview database administration owns managed cron registration and timing evidence with the S10-2 fixture. |
| 4. Structure, host toggle, and founder coach access. S9-5 (f) verified locally. | LOCAL DB `✔ D10 rejects ineligible bookers at the coach RPC, honors the coach toggle, and allows both founders`, `✔ D10 grants a client an allowed call after verified membership and a current coach assignment`, and `✔ explicit coach approval tightens booker scope and preserves the structural rule and founder access`. | Local verification closed. HOSTED PREVIEW role evidence awaits step 16 and the verified role fixtures. |
| 5. Matching-length prep buffer. S9-5 (g) verified locally. | LOCAL DB `✔ D10 matching preparation blocks a 30-minute instant slot and a 60-minute request slot`. The new per-window helper takes `greatest(purpose.duration_minutes, coalesce(w.buffer_before_minutes,purpose.buffer_before_minutes))` for instant bookings. Outside-hours requests use the purpose fallback. | Local verification closed for both booking modes. HOSTED PREVIEW step 22 awaits the published preview with the fixture reservation. |
| 6a. Editable meeting types. S9-5 (h1) verified locally. | LOCAL browser `✔ founder saves editable coaching, Meet and Greet, health consultation and private meeting templates as inactive purposes`. LOCAL DB `✔ configured Meet and Greet and consultation lengths carry through slots and confirmed bookings`; the three-purpose DB case reads the default Meet and Greet through the normal purposes RPC and asserts 15. The seed migration updates only the proven untouched 20-minute seed, retaining audited founder duration edits and booked dates and durations. | Local verification closed. HOSTED PREVIEW step 18 needs the 30- and 60-minute coaching bookings, 15-minute Meet and Greet, 30–45-minute consultation and customized private booking. |
| 6b. Bookable closers and progressively narrower eligibility. S9-5 (h2) open. | LOCAL DB `✔ configured team host rosters can narrow across synthetic closer tiers`, `✔ an explicitly provisioned Health Advocate can host without unrelated staff access` and `✔ provisioned team hosts apply individual booker approval to host lists, slots and bookings`. | Local model verified. Scheduling ownership and the authorized staff access administrator own supplying approved host identities and configured individual/tier permissions. HOSTED PREVIEW step 18 requires those role fixtures. |
| 6c. Monday–Saturday availability. S9-5 (h3) verified locally. | LOCAL browser `✔ Justyn fixture previews and creates a purpose, saves Monday–Saturday windows and closes one date`. LOCAL rollback rehearsal exercises time-zone, override, date and horizon behavior. | Local verification closed. HOSTED PREVIEW step 4 awaits the published preview. |
| 7a. Weekly and date-specific window controls, copy and legacy fallback. | LOCAL browser `✔ weekly and date-specific openings retain window limits, including zero, while closures omit them` and `✔ copy day and week preserve local hours through daylight changes and leave the source in place`. LOCAL DB `✔ window-specific timezone, buffers, and capacity agree in listing and booking and keep conflicts by name` and `✔ weekly notices and horizons replace inherited limits without turning ineligible openings into requests`. | Diagnosed and fixed locally. The opening editor and database persisted time zones on weekly rules but placed count, buffer, notice and horizon on purposes. The candidate adds typed per-window controls, an editable date-specific time zone and a common selection rule for listing and booking. Blank controls inherit the purpose settings. HOSTED PREVIEW step 4 awaits evidence on a published candidate. |
| 7b. Purpose fields, conflict names, audit and empty capability. | LOCAL browser covers preview, eligibility, participants, location, links, prep, reminders and follow-ups, and reports `✔ named conflict warning blocks silent edits, supports cancel and requires confirmation of a new conflict`. LOCAL DB reports `✔ founder saves recurring windows, empty host remains valid, purpose and availability changes are audited` and `✔ configuration warns with affected booking names, requires matching acknowledgement and preserves existing dates/status`. LOCAL policy fixture verifies the audit row after an acknowledged capacity change and confirms the affected appointment remains scheduled. | Local verification closed. HOSTED PREVIEW steps 3–7 and 14–16 await the published preview and isolated fixtures. |

### S10-6 · Consolidation, counts and historical David list

> **MODE A: NOT PRODUCTION READY**

> **Hosted proof: 0/18 carried steps, 0/24 overall.** S10-2 records **Pass 0, fail 24, skip 0**. Each of the 24 steps is **FAIL — not run**. The origin responses in the gate record are transport evidence.

> Local counts are **282/0/0 database**, **124/0/0 focused frontend**, **40/0/0 Edge**, **20/0/0 assessment**, **14/0/0 rollback**. GitHub regression run **46602393204** and assessment run **46602393299** returned **status: completed, conclusion: success**. The regression job independently passed the frozen Edge type check.

The historical check-count reconciliation is established at **280 database / 123 focused frontend / 40 Edge / 20 assessment / 14 rollback** for the previous candidate and **282 / 124 / 40 / 20 / 14** at the Next10 close. S10-1 quotes the broader R12 frontend selector `node --test tests/*.cjs` producing `540 pass, 0 fail, 27 skipped`. Next4 onward used the focused `npm run test:scheduling` selector. The Next10 table carries both counts against their own surfaces. [Prior reconciliation][counts10] · [Regression job][regression] · [Assessment job][assessment]

S10-4 and S10-6 issued the same David-owned Netlify action. The list reads as follows.

> 1. In Netlify, open **Projects → revitalizedacademy → Project configuration → Environment variables**.
> 2. In Supabase, open **PREVIEW** project `ferlxtisjxdvkjkgkqiy` → **Project Settings → API Keys** and use that project's enabled **Publishable key**. Keep the value within the provider dashboards.
> 3. Add `RVA_R12_PREVIEW_PUBLISHABLE_KEY` on the Netlify site with the **Builds** scope and a value only for **Deploy Previews** (`deploy-preview`). Save the variable.
> 4. Return only the by-name readback showing the variable, **Deploy Previews**, and **Builds**.
> 5. Rebuild PR #160 with the changed input and return a successful exact-head Netlify deploy record plus the HTTP response and `/scheduling-build.json` for that published deployment. Match the head and preview project before S10-2 uses the surface.

The published prior release package states `Status in Next10: unexecuted.` It records production deploy `6b08f18e7db6bef5873e5d1e`, `state: ready`, `locked: true`, on the November 26 baseline. It records nine SQL and rollback pairs as packaged and unapplied. [S10-6 consolidation][s106] · [Published prior release package][release10]

## Base for the Next11 handoffs

- **Candidate and hosted proof.** PR #160 is pinned to `93be693f7890cf553fb70293ca43dcef34361ead`, with main at `1c685b61afc511e24e4e410a9ade2608c8790c0c`. The bundle-designated receipt host is `6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app`; its candidate identity still requires the matching provider publication and build receipt. S11-2 carries the standing package and Mode L table. [Current git state][pr] · [Current gate][gate11]
- **Provider and database.** The exact-head deploy remains unpublished. The preview database route returned CONNECT 403. The route restoration belongs to Managed Cloud Environment administration. The preview database administrator owns the subsequent migration receipts and index-backed fixture controls. The R12-2 and R12-5 owners hold the approved index source or written reconciliation. [Route and receipt][s103] · [Current deploy][deploy]
- **Policy.** The starting table above is S10-5's committed table. D10-A was ruled at 45 minutes. Completed per-window code, prior localhost status-change coverage and queue creation are historical evidence. The prior expiry fixture changed its expiry timestamp in loopback, so S11-2 and S11-5 need the round's stronger scheduler-trigger evidence. The native app integration maintainer owns provider dispatch/device receipt. Scheduling ownership and the authorized staff access administrator own approved real roster and permissions. The designated preview fixture administrator owns authenticated preview fixture account, role, seed and recipient-isolation records. [S10-2 acceptance][s102] · [S10-5 policy][s105]
- **Publication action.** The Next11 charter identifies this as David's existing action-board item 11. Its presence on the board is drawn from the supplied charter, while its outstanding provider state is evidenced above. The build-log first exception belongs to the Netlify project maintainer and is expected under build `6b0e7d6e8dbb5c8f46eb8ff8`. [Current provider deploy][deploy] · [Prior scoped action][key]

The Next11 charter gives the packaged action.

> 1. Open the revitalizedacademy project in Netlify.
> 2. Under Builds > Deploy Previews, add the variable named exactly RVA_R12_PREVIEW_PUBLISHABLE_KEY, with the same preview publishable key value David entered in the Codex environment.
> 3. Rebuild the PR #160 deploy preview.
> 4. The published deploy receipt, with a matching /scheduling-build.json at the candidate head, is the evidence the gate has lifted.

[task10]: https://chatgpt.com/codex/tasks/6b0e78ab-7960-83ea-97c3-0dae13b4b039
[pr]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/160
[main]: https://github.com/eaglevisiondigital/revitalizedacademy/commit/1c685b61afc511e24e4e410a9ade2608c8790c0c
[candidate]: https://github.com/eaglevisiondigital/revitalizedacademy/commit/93be693f7890cf553fb70293ca43dcef34361ead
[comparison]: https://github.com/eaglevisiondigital/revitalizedacademy/commit/18dcd66181b7578791d6327e08201fec1a2afe77
[s101]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/70ca2a665abeaa03deca9e8ab1218e236106ebe9/docs/engineering/scheduling-next10/s10-1-establishment.md
[gate10]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/3749c8ee33ee297a5f273d051a21929f8112a2c5/docs/engineering/scheduling-next10/s10-2-hosted-gate.md#fresh-confirmation
[s102]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/241f766f7a04307d3c4d91b085d61f108daf2501/docs/engineering/scheduling-next10/s10-2-hosted-acceptance.md
[onepass]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/241f766f7a04307d3c4d91b085d61f108daf2501/docs/engineering/scheduling-next8/s8-2-one-pass-hosted-verification.md
[s103]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/faacc08cdef436e3c8ea07f925c8e00ac3a36d04/docs/engineering/scheduling-next10/s10-3-preview-migration-receipt.md
[sql10]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/faacc08cdef436e3c8ea07f925c8e00ac3a36d04/docs/engineering/scheduling-next10/s10-3-production-migration-set.md
[s104]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/7b58101ecc8b0c343eb09ce3d3e5bc4049827e46/docs/engineering/scheduling-next10/s10-4-merge-readiness.md
[key]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/7b58101ecc8b0c343eb09ce3d3e5bc4049827e46/docs/engineering/scheduling-next10/s10-4-merge-readiness.md#preview-publishable-key-and-failed-publication
[s105]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/ec36193f0e04622b15a7aa415b194fa8187a3091/docs/engineering/scheduling-next10/s10-5-d10-booking-policy.md
[s106]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/a2142dc256b3964edbcd044381d580dc91f8abb2/docs/engineering/scheduling-next10/s10-6-consolidation.md
[release10]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/a2142dc256b3964edbcd044381d580dc91f8abb2/docs/engineering/scheduling-next10/release-package.md
[counts10]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/70ca2a665abeaa03deca9e8ab1218e236106ebe9/docs/engineering/scheduling-next10/s10-1-establishment.md#s9-1--opening-establishment-and-count-reconciliation
[regression]: https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46602393204/job/142486620484
[assessment]: https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46602393299/job/142486621126
[deploy]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b0e7d6e8dbb5c8f46eb8ffa
[gate11]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/6330a5bab064eeeab498fa807b98bab4deaf0d41/docs/engineering/scheduling-next11/s11-2-gate.md
