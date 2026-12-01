# S18-2 hosted scheduling acceptance

**MODE A. NOT PRODUCTION READY.** The exact PR #160 Netlify preview served the matching build marker. The required direct preview Supabase Auth route refused at preflight. **0/18 carried and 0/24 total. 0 pass, 24 fail, 0 skip.** Step 1 was exercised in part. Steps 2–24 were unrun. [Gate and full probes](s18-2-gate.md)

## Required surface and exact candidate

The required surface for every row is HOSTED PREVIEW on `https://6b0ed26456a14862ba9b02d2--revitalizedacademy.netlify.app` with isolated Supabase project `ferlxtisjxdvkjkgkqiy`. GitHub provider evidence and S18-4's conflict and staleness check established that `bb35770b986bfd8a01601103818adabda407f8ca` is the sole parent of `a51a4f00c229375c6ad8835dae93aa49a1dcdc56`. No refresh occurred. The provider's Get Deploy re-read returned these fields immediately before the preview checks.

```json
{"id":"6b0ed26456a14862ba9b02d2","state":"ready","published_at":null,"context":"deploy-preview","review_id":160,"commit_ref":"a51a4f00c229375c6ad8835dae93aa49a1dcdc56","updated_at":"2026-12-01T13:58:14.417Z"}
```

The immediate pre-run direct marker recheck used `curl -sS --max-time 15 -o <body> -w 'connect=%{http_connect} HTTP=%{http_code}\n' https://6b0ed26456a14862ba9b02d2--revitalizedacademy.netlify.app/scheduling-build.json` and returned the following.

```text
connect=200 HTTP=200
curl exit 0
{"head":"a51a4f00c229375c6ad8835dae93aa49a1dcdc56","projectRef":"ferlxtisjxdvkjkgkqiy"}
```

The same exact checkout and host were passed to the standing preflight.

```sh
node scripts/staging/r12-acceptance.cjs --check-preview https://6b0ed26456a14862ba9b02d2--revitalizedacademy.netlify.app a51a4f00c229375c6ad8835dae93aa49a1dcdc56
```

```text
PRE-01 PASS plan=16 steps project=ferlxtisjxdvkjkgkqiy origin=https://6b0ed26456a14862ba9b02d2--revitalizedacademy.netlify.app candidate=a51a4f00c229375c6ad8835dae93aa49a1dcdc56
NET-01 PASS HTTP 200; staging, exact preview project, declared origin and synthetic payments verified
NET-02 BLOCKED curl 56: CONNECT tunnel failed, response 403
preflight exit 1
```

The preflight's `NET-01` result verified staging runtime, synthetic payments and the provider-named origin without recording the runtime payload. `NET-02` directly checked `https://ferlxtisjxdvkjkgkqiy.supabase.co/auth/v1/health`. The opening `/rest/v1/` direct route check independently returned `connect=403 HTTP=000` and curl exit 56. The Managed Cloud Environment admin owns restoring the direct backend route, publishing the applicable environment settings, and verifying an origin response from that exact host. The current Netlify host already responds.

The checked-in acceptance plan requires authenticated work to stop before sign-in when route, fixture, migration or delivery-isolation prerequisites lack readback. The approved private exact-project Auth, enrollment, recipient-isolation and device evidence was unavailable to this run. The preview fixture administrator owns the private receipt. No credential was entered and no fixture row or outbound notification was created. [Standing continuation](s18-2-one-pass-verification.md)

## Anonymous read-only evidence

In a fresh headless Chromium context set to America/Chicago, the Playwright browser check navigated in order to `/`, `/portal/` and `/portal/scheduling.html`. The test used the existing Cloud egress configuration and pinned its installed environment CA for Chromium. It allowed the exact preview hosts and the declared jsDelivr script dependencies and blocked unrelated destinations. It reported HTTP status, visible sign-in controls and absence of fixture scheduling data. The first browser launch stopped with `net::ERR_CERT_AUTHORITY_INVALID` before navigation. Pinning the installed Cloud CA corrected Chromium's trust configuration. An initial route guard also omitted the page's static script CDN, which kept the staff sign-in form in `Restoring your session…`. The final guard admitted GET script requests to the declared CDN and rendered both forms.

```text
2026-12-01T14:54:57.104423+00:00 https://6b0ed26456a14862ba9b02d2--revitalizedacademy.netlify.app/ HTTP 200
title='ReVitalized Academy | The Roadmap to a Healthy You'; visible_headings=['Chronic Health\nStruggles Don’t\nHave to Define YourFamily’s Future', 'When Chronic Health Issues Become Your Family’s Normal, It’s Time for a New Approach.', 'The ReVitalized\nLongevity Matrix', 'Transformation, made personal.', 'Why ReVitalized\nIs Different', 'Compare our programs and coaching options.']; password_fields=0; sign_in_links=[]; sign_in_buttons=[]; scheduling_view_labels=[]; known_fixture_labels=0
2026-12-01T14:55:04.287730+00:00 https://6b0ed26456a14862ba9b02d2--revitalizedacademy.netlify.app/portal/#dashboard HTTP 200
title='ReVitalized Academy | Staff Portal'; visible_headings=['Welcome back.']; password_fields=1; sign_in_links=[]; sign_in_buttons=['Sign In']; scheduling_view_labels=[]; known_fixture_labels=0
2026-12-01T14:55:06.502451+00:00 https://6b0ed26456a14862ba9b02d2--revitalizedacademy.netlify.app/portal/scheduling.html HTTP 200
title='Health Advocate Scheduling | ReVitalized Academy'; visible_headings=['Health Advocate Scheduling']; password_fields=1; sign_in_links=[]; sign_in_buttons=['Sign in']; scheduling_view_labels=[]; known_fixture_labels=0
browser exit 0
```

The public root showed the public landing and no public sign-in entry. The scheduling sign-in route rendered when opened directly, as did the staff sign-in route. The [original Step 1][s8] requires the visitor to follow a public sign-in entry from the root into `/portal/scheduling.html`. Directly opening the known route established the rendered signed-out state. The link-following criterion remains unmet and makes Step 1 a partial FAIL. No protected fixture data appeared on these views.

## Ordered results

Every route below uses the exact preview origin above. The action details are carried from the [standing 24-step sequence][ordered], with S18-3's current receipt dependency applied to Step 10. A response appears only where the named surface returned it. All rows show no created fixture IDs. Steps 2–24 have no action timestamp because they were unrun after the preflight. The anonymous observations above carry their exact UTC timestamps.

| # | Result | Actor and ordinary action | Route and observed status | Fixture IDs | Missing prerequisite and owner |
| --- | --- | --- | --- | --- | --- |
| 1 | FAIL — executed in part | Anonymous visits `/` and follows the sign-in entry. | `/`, `/portal/`, `/portal/scheduling.html`: HTTP 200 | None | All three pages returned HTTP 200. The anonymous home rendered no public Sign in entry to the scheduling route. Scheduling Release Engineering owns reconciliation of the required navigation path with the exact preview. |
| 2 | FAIL — not run | J signs in at `/portal/` and opens Team Calendar and `#staff-scheduling-setup`. | `/portal/`: anonymous page HTTP 200. No sign-in response | None | Preview Auth transport refused at NET-02. The Managed Cloud Environment admin owns direct route restoration. The preview fixture administrator owns the exact-project J Auth and founder enrollment receipt. |
| 3 | FAIL — not run | J saves and reopens inactive `PURPOSE_NEW`. | `/portal/` → Scheduling Setup. No action response | None | Step 2 and dependent hosted fixture state. No preview fixture session was established. |
| 4 | FAIL — not run | J saves and reloads the weekly D and dated F windows. | `/portal/` → Scheduling Setup. No action response | None | Step 2 and dependent hosted fixture state. No preview fixture session was established. |
| 5 | FAIL — not run | E saves the separate limited D window and reloads both founder views. | `/portal/` → Scheduling Setup. No action response | None | Step 2 and dependent hosted fixture state. No preview fixture session was established. |
| 6 | FAIL — not run | E removes only the new window and retains configuration capability; A lists all eligible E dates over the configured horizon. | `/portal/`, `/portal/scheduling.html`. No action response | None | Steps 2 and 5. The preview fixture administrator also owns the empty-baseline receipt for E. |
| 7 | FAIL — not run | J previews `PURPOSE_NEW` as a Health Advocate before activation. A confirms it is absent, then J activates, E restores the fixed D window and A reloads. | `/portal/`, `/portal/scheduling.html`. No action response | None | Step 2 and dependent hosted fixture state. No preview fixture session was established. |
| 8 | FAIL — not run | A opens the selected J slot on D in two tabs, enters `CLIENT_A` and confirms only in the first. | `/portal/scheduling.html`. No action response | None | Step 2 and dependent hosted fixture state. No preview fixture session was established. |
| 9 | FAIL — not run | J and A locate the linked calendar item. | `/portal/`, `/portal/scheduling.html` → Team Calendar. No action response | None | Step 2 and dependent hosted fixture state. No preview fixture session was established. |
| 10 | FAIL — not run | A submits the second ordinary tab. Apply the current S18-3 receipt rule. | `/portal/scheduling.html`. No action response | None | Steps 8 and 9 plus S18-3 preview apply and catalog receipt. Direct Supabase route restoration belongs to the Managed Cloud Environment admin, followed by exact-project provider apply and readback by the preview Supabase administrator. Neither ordinary application rejection nor index-backed preview protection was observed. |
| 11 | FAIL — not run | A locates the automatic My Work follow-up, and J checks any seeded host follow-up. | `/portal/scheduling.html` → My Work. No action response | None | Step 2 and dependent hosted fixture state. No preview fixture session was established. |
| 12 | FAIL — not run | J switches the Team Calendar to the appointment board. | `/portal/` → Team Calendar. No action response | None | Step 2 and dependent hosted fixture state. No preview fixture session was established. |
| 13 | FAIL — not run | A books fixed Meet and Greet and Consultation, and B books the separate control. | `/portal/scheduling.html`. No action response | None | Step 2 and dependent hosted fixture state. No preview fixture session was established. |
| 14 | FAIL — not run | J closes D, observes the named conflict and uses Keep bookings and save. A reloads booking and slot views. | `/portal/`, `/portal/scheduling.html`. No action response | None | Step 2 and dependent hosted fixture state. No preview fixture session was established. |
| 15 | FAIL — not run | An authorized preview auditor finds the step-14 entry by J, time and target ID. | Authorized preview audit surface. No action response | None | Steps 2 and 14 plus the authorized preview audit fixture receipt, owned by the preview fixture administrator. |
| 16 | FAIL — not run | A and B read their own scheduling lists and boards; A checks ordinary configuration navigation. | `/portal/scheduling.html`, `/portal/`. No action response | None | Steps 2, 8 and 13 plus the approved A and B enrollments and separate fixture bookings. The preview fixture administrator owns enrollments. |
| 17 | FAIL — not run | J creates `TASK_TITLE` and assigns it to A; A opens My Work. | `/portal/`, `/portal/scheduling.html` → My Work. No action response | None | Step 2 and dependent hosted fixture state. No preview fixture session was established. |
| 18 | FAIL — not run | Use the designated closer fixtures and the additional meeting-type inputs. | `/portal/`, `/portal/scheduling.html`. No action response | None | Step 2 plus the approved synthetic closer roster, availability and active booker relationships owned by Preview Scheduling and authorized staff access administration. |
| 19 | FAIL — not run | A selects the F request slot for J and submits normally. | `/portal/scheduling.html`. No action response | None | Step 2 and dependent hosted fixture state. No preview fixture session was established. |
| 20 | FAIL — not run | J retrieves both the website notice and device notification for the same request. | Preview website and approved native device. No action response | None | Step 19 plus website read and matching native delivery. The native app and push maintainer owns the authenticated preview registrar, approved native sender and matching synthetic device receipt. |
| 21 | FAIL — not run | J approves the same request. A checks My Work and both check the linked Team Calendar item. | `/portal/`, `/portal/scheduling.html`. No action response | None | Step 19. No request was available for approval, calendar verification or My Work verification. |
| 22 | FAIL — not run | A inspects or attempts the listed 15-minute-inside conflict slot through ordinary scheduling. | `/portal/scheduling.html`. No action response | None | Step 21. No hosted protecting meeting or qualifying request attempt exists from this execution. |
| 23 | FAIL — not run | A submits the second outside-window request on G and leaves it unapproved. | `/portal/scheduling.html` and preview scheduler. No action response | None | Steps 2 and 19. No second preview request was created, no scheduler processing was observed, and no hosted return to open availability was demonstrated. D10-A remains 45 minutes. |
| 24 | FAIL — not run | Sign out all active fixture contexts and reload protected views. | `/portal/`, `/portal/scheduling.html`. No action response | None | Step 2. No signed-in managed fixture context existed to sign out. |

The next complete attempt requires the restored direct Auth and data route, privately verified preview fixtures and delivery isolation, the ordinary public sign-in entry required by the runbook, the provider migration receipt or recorded Step 10 fallback, and both Step 20 channel receipts. Step 23 requires the scheduler's own hosted firing at 45 minutes and the rendered return to open availability. No hosted production action forms part of this record.

[s8]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/c6acbdcc141775add328e18b30c49d52d14d46d4/docs/engineering/scheduling-next8/s8-2-one-pass-hosted-verification.md#ordered-execution-and-evidence
[ordered]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/c0622a645d2a51bd04ff4b03dbda03ea82787637/docs/engineering/scheduling-next11/s11-2-one-pass-verification.md#ordered-24-steps
