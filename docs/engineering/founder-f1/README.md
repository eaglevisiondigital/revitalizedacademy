# F1 · Recurring events and Zoom

**Founder F1 local preview** uses the staff scheduling page and member Events in Chromium at `http://127.0.0.1:4916`. Playwright intercepts all traffic. The preview supplies synthetic identities and routes class reads, registration and saves to the isolated HHL database. No meeting request leaves the browser.

This draft builds on [B6](https://github.com/eaglevisiondigital/revitalizedacademy/pull/360). In Staff Portal, choose **Health & Hope Live → Schedule events & group classes → Group classes**. Use a separate series for each class type so a change in one class does not change the others.

* **Tuesday rotation** — Pick the first Tuesday as the first class and choose **Monthly on the same weekday**. Save the next three classes with their respective second, third and fourth Tuesdays. A fifth Tuesday stays empty unless explicitly scheduled.
* **Monthly on the same date** — Dates missing in shorter months are skipped. The optional last date is inclusive.
* **Custom weekdays** — Pick the first class date, then select Monday, Wednesday and Saturday. All occurrences stay on Eastern time. The existing eight-week member schedule window still applies.
* **Zoom link** — Managers can add a Zoom meeting or personal room URL. The member schedule carries only an availability flag. **Join on Zoom** resolves the URL on request after rechecking access, the published occurrence and that member’s registration. Health & Hope Live retains its dedicated Thursday scheduling, guest consent and email workflow.

## Visual comparison

The comparison uses [the B6 card and form](https://github.com/eaglevisiondigital/revitalizedacademy/commit/dc2b893) and this candidate. For the schedule comparison the first browser registers through B6 and the second reopens that saved registration. All URLs are synthetic.

| Flow | 390 × 844 | 1440 × 990 |
|---|---|---|
| Class setup | [Before](setup-before-390.png) · [Custom days and Zoom](setup-after-390.png) · [Monthly slot](monthly-after-390.png) | [Before](setup-before-1440.png) · [Custom days and Zoom](setup-after-1440.png) · [Monthly slot](monthly-after-1440.png) |
| Registered member | [Before](class-before-390.png) · [After](class-after-390.png) | [Before](class-before-1440.png) · [After](class-after-1440.png) |

## Reproduce

Use the project dependencies plus `@electric-sql/pglite@0.6.3`, Playwright and Chromium. Set `CHROMIUM_PATH` if the executable is elsewhere.

```sh
node tests/founder-recurrence-db.cjs
node tests/founder-class-browser.cjs
node --test tests/health-hope-review.test.mjs
```

The SQL checks cover four Tuesday slots, monthly edge dates, custom weekdays, duplicate prevention in the schedule, out-of-scope and anonymous callers, stale edits, unsafe URLs, occurrence-specific authorization and canceled classes. The browser checks form validation, saving, reopening, clearing custom selections, registering and the outbound URL. The first browser check caught stale weekday controls after reset. Reset now clears that state explicitly.

The [forward migration](../../../supabase/environment-migrations/hhl-preview/20261215170727_hhl_class_recurrence.sql) depends on the B6 registration table. It was applied only to disposable PostgreSQL. A hosted rollout would require separate review of the HHL migration history and asset inventory. No provider registration, external Zoom or email delivery was tested.
