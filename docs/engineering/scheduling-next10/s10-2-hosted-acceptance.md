# S10-2 hosted scheduling acceptance

**MODE A, hosted proof blocked on exact-candidate Deploy Preview publication.** [The opening gate record](s10-2-hosted-gate.md) contains the R26-1 diagnostic, the full effective Cloud allowlist and all three fresh transport probes. Both corrected Netlify origins returned application status lines. The preview Supabase connection separately failed before reaching the application.

**Hosted totals: 0/18 carried steps and 0/24 total. Pass 0, fail 24, skip 0.** All 24 are recorded below as `FAIL — not run`. The three opening HEAD probes were transport checks. No booking acceptance, fixture authentication, or preview writes began.

## Candidate and prerequisites

The surface required for all 24 steps was HOSTED PREVIEW, on a published immutable Netlify Deploy Preview whose `commit_ref` matched the live PR #160 head. At the close, `git ls-remote origin refs/heads/codex/rva-r12-6 refs/pull/160/head` returned:

```text
93be693f7890cf553fb70293ca43dcef34361ead	refs/heads/codex/rva-r12-6
93be693f7890cf553fb70293ca43dcef34361ead	refs/pull/160/head
```

S10-4 advanced the opening candidate `629210135fc51db2b51797ad941467c0ddf90326` to `93be693f7890cf553fb70293ca43dcef34361ead` for the ruled D10-A timeout, window-scoped settings and the 15-minute Meet and Greet default for untouched seeds. `git show -s --format='%H%n%s' 93be693f7890cf553fb70293ca43dcef34361ead` returned `93be693f7890cf553fb70293ca43dcef34361ead` and `Enforce booking limits for individual availability windows [skip netlify]`. Netlify automatically enqueued the successor build on the candidate update despite that commit marker. The exact successor deployment was unpublished, so there was no eligible immutable origin to test. The fixture runner requires that publication before it opens the anonymous journey. Scheduling Release Engineering owns publication and the build-log diagnosis under S10-4. [Draft PR #160](https://github.com/eaglevisiondigital/revitalizedacademy/pull/160) · [Successor Netlify deploy](https://app.netlify.com/projects/revitalizedacademy/deploys/6b0e7d6e8dbb5c8f46eb8ffa)

S10-4's exact successor provider read returned the following fields.

```text
deploy ID: 6b0e7d6e8dbb5c8f46eb8ffa
build ID: 6b0e7d6e8dbb5c8f46eb8ff8
commit_ref: 93be693f7890cf553fb70293ca43dcef34361ead
state: error
published_at: null
Failed during stage 'building site': Build script returned non-zero exit code: 2
summary: {"status":"unavailable","messages":[]}
```

For the exact opening candidate, S10-4 read the following Netlify fields. This failed deployment is retained as opening evidence. [Opening candidate Netlify deploy](https://app.netlify.com/projects/revitalizedacademy/deploys/6b0e1351a188bf3730108d1c)

```text
deploy ID: 6b0e1351a188bf3730108d1c
build ID: 6b0e1351a188bf3730108d1a
commit_ref: 629210135fc51db2b51797ad941467c0ddf90326
state: error
published_at: null
Failed during stage 'building site': Build script returned non-zero exit code: 2
summary: {"status":"unavailable","messages":[]}
```

S10-4's Netlify Deploy Previews environment read by key name returned `{"listed":38,"matches":[]}` for the site and `No env var found matching key: RVA_R12_PREVIEW_PUBLISHABLE_KEY` on the inherited team read. The Cloud binding is present by name in this execution environment. The Netlify build still requires the preview Supabase publishable key under `RVA_R12_PREVIEW_PUBLISHABLE_KEY`, scoped to Deploy Previews and Builds. The Netlify site administrator with David owns supplying that scoped binding, then triggering an exact-head Deploy Preview and verifying its publication receipt. The failed historical build's provider summary exposes no command-level reason for exit 2.

- The first historical transport host returned `HTTP/2 200` on PR #92. S10-4's GET for its `/scheduling-build.json` reported `http=404 connect=200 exit=0` and `No valid scheduling build marker in the response`. The second historical host returned `HTTP/2 500` on PR #160's prior `b6aa796d5ece46bf8fa55d4ebe032d9bdaa10cf1` build. The standing S9-2 execution record identified the same opening candidate `629210135fc51db2b51797ad941467c0ddf90326` and the same unpublished immutable origin `https://6b0e1351a188bf3730108d1c--revitalizedacademy.netlify.app`. [Gate identities and evidence](s10-2-hosted-gate.md)
- The standing package requires a matching published `/scheduling-build.json`, runtime project `ferlxtisjxdvkjkgkqiy`, synthetic payments and preview Auth transport before authentication. Preview backend HEAD at `01:36:40 CST` returned `curl: (56) CONNECT tunnel failed, response 403`, `http=000 connect=403 redirect= exit=56` and `HTTP/1.1 403 Forbidden`. The Cloud Environment readback excludes the exact hostname. Managed Cloud Environment administration owns allowing `ferlxtisjxdvkjkgkqiy.supabase.co` on the restricted route and verifying the updated enforced policy. [Exact probe and allowlist](s10-2-hosted-gate.md#fresh-confirmation)
- S10-3 reported an open preview migration receipt and missing approved concurrent appointments index source. If a published preview with an accessible backend rejects a second ordinary fixture booking as `SLOT_TAKEN` before the receipt closes, save the normal response and write `FAIL — surface rejection observed, index-backed protection unproven`. The preview Supabase administrator owns the authenticated provider receipt and controls, and the R12-2/R12-5 migration owners hold the approved index source. [S10-3 preview migration receipt](https://github.com/eaglevisiondigital/revitalizedacademy/blob/faacc08cdef436e3c8ea07f925c8e00ac3a36d04/docs/engineering/scheduling-next10/s10-3-preview-migration-receipt.md)
- The verified inherited [S8-2 one-pass package](../scheduling-next8/s8-2-one-pass-hosted-verification.md) remains byte-identical. `sha256sum docs/engineering/scheduling-next8/s8-2-one-pass-hosted-verification.md` returned `f5850842550dbffb713d210f6333adc4a46eb3e3cedfd06ba5b992026f098fd2  docs/engineering/scheduling-next8/s8-2-one-pass-hosted-verification.md`. Next10 places the meeting-type and bookable-population extensions at step 18, adds the request proof at steps 19–23, and places sign-out at step 24. The package's fixture labels and inputs remain the source for the original steps. The designated preview fixture administrator holds the approved account, role, synthetic-recipient and delivery-isolation records needed before sign-in.

## Per-step acceptance record

Every row's required surface is HOSTED PREVIEW. Actual evidence for the common blocker is Netlify's exact-head provider record above. For all 24 rows, the product URL was unopened, HTTP response and fixture record IDs were unavailable, and no product output exists. The table names the intended fixture and evidence so the common blocker does not stand in for an individual result.

| # | Required acceptance and fixture | Result |
| --- | --- | --- |
| 1 | Anonymous landing at `/` and supported sign-in entry. Quote the landing text, route and HTTP status. | FAIL — not run (exact-candidate Deploy Preview publication, S10-4). |
| 2 | Founder J signs in, opens Team Calendar and Scheduling Setup. Record role, route, sign-in response and visible setup text. | FAIL — not run (exact-candidate Deploy Preview publication, S10-4). |
| 3 | J saves the inactive run purpose with duration, hosts, booker roles, participants, location/link, questions, reminders and follow-up tasks. Record response, purpose ID and persisted values. | FAIL — not run (exact-candidate Deploy Preview publication, S10-4). |
| 4 | J saves weekly and dated windows with their own time zone, caps, buffers, notice and horizon. Record both IDs, HTTP results and reloaded values. | FAIL — not run (exact-candidate Deploy Preview publication, S10-4). |
| 5 | Founder E saves a separate limited window. Record both founder labels, window ID, response and reloaded values. | FAIL — not run (exact-candidate Deploy Preview publication, S10-4). |
| 6 | E retains capability with no active windows. A checks zero instant and request slots across the horizon. Quote the empty state and read statuses. | FAIL — not run (exact-candidate Deploy Preview publication, S10-4). |
| 7 | J previews the inactive purpose before activation. A sees active purposes and genuinely open slots after activation. Record purpose/window IDs and both states. | FAIL — not run (exact-candidate Deploy Preview publication, S10-4). |
| 8 | Health Advocate A books an instant Three-way call with J and Client A. Record response, booking record and quoted confirmation. | FAIL — not run (exact-candidate Deploy Preview publication, S10-4). |
| 9 | J and A find the generated Team Calendar entry. Record routes, read response, linked entry ID and visible title. | FAIL — not run (exact-candidate Deploy Preview publication, S10-4). |
| 10 | A submits the second ordinary fixture booking for the same slot. Capture `SLOT_TAKEN`, one surviving booking and zero duplicates, with the provider receipt and index proof. | FAIL — not run (exact-candidate Deploy Preview publication, S10-4; preview receipt and database controls also open, S10-3). |
| 11 | A finds generated follow-up tasks in My Work. Record response, task and booking IDs, assignee, due date and quoted titles. | FAIL — not run (exact-candidate Deploy Preview publication, S10-4). |
| 12 | J sees the appointment in the `Scheduled` appointment-board column. Record route, load response, linked record IDs and one matching card. | FAIL — not run (exact-candidate Deploy Preview publication, S10-4). |
| 13 | A books Meet and Greet and Consultation, and B creates the control booking used for step 16. Record each response, booking/host/purpose IDs and confirmation. | FAIL — not run (exact-candidate Deploy Preview publication, S10-4). |
| 14 | J changes a window. Record the affected booking surfaced by name, its unchanged state and times, and the changed future slot list. | FAIL — not run (exact-candidate Deploy Preview publication, S10-4). |
| 15 | An authorized preview auditor finds the step 14 audit entry. Record read status, audit ID, actor, target ID, operation and timestamp. | FAIL — not run (exact-candidate Deploy Preview publication, S10-4). |
| 16 | A and B verify each can see their own fixture record and cannot see the other in ordinary views. Verify the non-founder configuration restriction on a supported surface. Quote both controls and any supported role denial. | FAIL — not run (exact-candidate Deploy Preview publication, S10-4). |
| 17 | J assigns a fixture Kanban task to A, who finds it alongside the booking follow-up in My Work. Record status, task IDs, assignee and source labels. | FAIL — not run (exact-candidate Deploy Preview publication, S10-4). |
| 18 | A verifies distinct 30- and 60-minute coaching, 15-minute Meet and Greet, a 30–45-minute consultation, and a founder-created private purpose. Check the eligible senior advocate, coach, manager, and executive fixtures within the allowed booking relationships. Record each required booking separately with its host role, response, confirmation, duration and ID. | FAIL — not run (exact-candidate Deploy Preview publication, S10-4; verified role roster also open with Scheduling and authorized staff access administration, S10-5). |
| 19 | A selects a free outside-window request slot with eligible host J. Record the `Request` label, request ID, pending state and zero calendar entries. | FAIL — not run (exact-candidate Deploy Preview publication, S10-4). |
| 20 | J receives both the app push on the approved synthetic device and the website notification for the same request. Quote both IDs and surfaces. | FAIL — not run (exact-candidate Deploy Preview publication, S10-4; native delivery integration also open with the native app and push maintainer, S10-5). |
| 21 | J approves the pending request. Verify the confirmed booking, the linked Team Calendar entry and A’s generated follow-ups in My Work. Record status and IDs for all three. | FAIL — not run (exact-candidate Deploy Preview publication, S10-4). |
| 22 | A tries an ordinary booking in the protecting meeting’s prep interval. Record the refused time, meeting ID, equal duration and buffer, HTTP response and quoted scheduler outcome. | FAIL — not run (exact-candidate Deploy Preview publication, S10-4). |
| 23 | A submits a second outside-window request and J leaves it unanswered. Read the configured 45 minutes, record UTC creation, expiry and actual scheduled-job processing, `auto_declined` status, and the notice and link that return A to J’s open blocks for the same purpose. | FAIL — not demonstrated; not run (exact-candidate Deploy Preview publication, S10-4; preview backend route also blocked). |
| 24 | J, E, A and B sign out, reload protected routes and verify signed-out state. Quote route, result and absence of fixture contents. | FAIL — not run (exact-candidate Deploy Preview publication, S10-4). |

## Step 23 local source evidence

Required surface for this subsection is LOCAL source inspection. These excerpts come from the exact opening candidate’s Git tree, never a hosted DB configuration or wall-clock demonstration. `git show 629210135fc51db2b51797ad941467c0ddf90326:supabase/migrations/20261130202000_d10_booking_policy.sql` showed the nullable original seed and the deadline and expiry worker:

```sql
  request_auto_decline_minutes integer check (request_auto_decline_minutes in (30,45,60))
);
insert into private.scheduling_booking_policy default values;
```

```sql
  select request_auto_decline_minutes from private.scheduling_booking_policy where singleton
```

```sql
    expires_at := current_time_at + make_interval(mins => request_window);
```

```sql
    where b.status = 'requested' and b.request_expires_at <= statement_timestamp()
```

```sql
    perform cron.schedule('rva-d10-expire-booking-requests','* * * * *','select private.scheduling_expire_requests()');
```

`git show 629210135fc51db2b51797ad941467c0ddf90326:supabase/migrations/20261201001949_d10_request_outcome_links.sql` showed these booker copy and route lines:

```sql
      else 'Pick an available time in the host''s open blocks.' end,
```

```sql
        then format('/portal/?open=1&purpose=%s&host=%s#calendar',booking.purpose_id,booking.host_user_id)
      else format('/portal/scheduling.html?open=1&purpose=%s&host=%s',booking.purpose_id,booking.host_user_id) end,
```

D10-A is ruled at **45 minutes**. `git show 708b6a3ba7e1c82f614f32c610d3cb1386580ed0:supabase/migrations/20261201073914_d10a_booking_request_timeout.sql` showed S10-5's configuration change to `private.scheduling_booking_policy.request_auto_decline_minutes`:

```sql
    request_auto_decline_minutes = 45
where singleton;
```

```sql
  alter column request_auto_decline_minutes set default 45,
  alter column request_auto_decline_minutes set not null,
  add constraint scheduling_booking_policy_d10a_timeout
    check (request_auto_decline_minutes = 45);
```

The opening migration's schema accepts 45 minutes and seeds no value. S10-5's forward migration seeds and enforces 45 in source. On the successor pin, `RVA_TEST_PGPORT=25405 RVA_TEST_FILE=d10-scheduling-policy.test.cjs npm run test:backend` returned the following LOCAL output. The local fixture test edits its `request_expires_at` before invoking the expiry function. Hosted step 23 requires an untouched pending request observed through normal expiry or a legitimate provider-hosted job or time-control surface, plus the rendered return path. Preview database administration owns the managed cron and timing evidence. [S10-5 policy and local run](https://github.com/eaglevisiondigital/revitalizedacademy/blob/ec36193f0e04622b15a7aa415b194fa8187a3091/docs/engineering/scheduling-next10/s10-5-d10-booking-policy.md#local-execution-evidence)

```text
✔ D10-A uses the installed 45-minute deadline, releases the request slot, and directs the booker to open availability (1215.045442ms)
ℹ private.scheduling_booking_policy.request_auto_decline_minutes = 45
ℹ tests 16
ℹ pass 16
ℹ fail 0
ℹ skipped 0
```
