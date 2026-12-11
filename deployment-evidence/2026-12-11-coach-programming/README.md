# Production coaching workspace verification

Netlify published and locked deploy `6b1c210c296ecbec38b3800d` on December 11, 2026 at 16:16:18.812 UTC. At 16:17 UTC, the production portal and member home returned HTTP 200. The browser replay used 62 files downloaded from the public site, including the coaching modules linked by the production HTML. The asset receipt records canonical URLs, SHA-256 hashes and Netlify request IDs. [Production deploy](https://app.netlify.com/projects/revitalizedacademy/deploys/6b1c210c296ecbec38b3800d) · [Staff portal](https://revitalizedacademy.com/portal/) · [Member home](https://revitalizedacademy.com/member/app/) · [Asset receipt](public-assets.json)

## Browser results

Chromium rendered the downloaded production HTML, styles and coaching modules with a **simulated coach sign-in**, a fictional client and an in-memory service. The exercise began with the selected client's record, opened Manage Coaching and performed the following actions in one session.

| Item | Observed result |
| --- | --- |
| Meals and nutrition | The fictional client's meal plan and empty diary loaded. Adding a custom meal returned it in the plan's visible list. |
| Habits | Assign habit saved a titled habit and displayed it in the selected client's active list. |
| Workouts | Schedule workout saved a published workout template with instructions and displayed it in the scheduled list. |
| Files | Upload accepted a PDF. The UI reserved a document, uploaded the file and marked it visible to the member. |
| Top actions | Habits, Meals, Workouts, Message and Upload appeared on the record. Message opened the selected client's composer. The run sent zero messages. |
| Desktop and mobile | The 1,440-pixel desktop capture shows the widened record in two columns. The 390-pixel mobile capture shows one column with all five actions visible. |
| Mirrored dashboard | The coach record rendered the member dashboard's health score, streak, level, Health Mission and Today's Journey alongside coach controls. Both surfaces reference the same dashboard renderer. |

**Desktop, simulated sign-in and fictional data**

![Desktop coaching record showing five shortcuts and a two-column layout](desktop.png)

**Mobile, simulated sign-in and fictional data**

![Mobile coaching record showing five shortcuts and the member dashboard](mobile.png)

## Live access checks

At 16:17 UTC three unauthenticated requests to production Supabase used a random, nonexistent contact identifier. The following read endpoints each returned HTTP 401 and PostgreSQL code `42501`.

| Endpoint | Supabase request ID |
| --- | --- |
| `get_coach_client_dashboard` | `01a265e4-c88b-7305-8410-191c9ca4da18` |
| `coach_get_client_meals` | `01a265e4-cae4-725e-9d6a-ef9832c09b5f` |
| `get_coach_activity_programming` | `01a265e4-cbd2-7aca-8be9-12e0abb4a550` |

A read-only check of production logs found zero recorded requests from active, onboarded coach accounts to the selected dashboard and programming endpoints between 16:16:18.812 and 16:17:18 UTC. A normal production coach sign-in, four persisted production writes and member-side readback remain unverified. That acceptance requires an authorized coach session and an eligible, designated test client assigned to that coach.

## Reproduce the browser verification

The replay downloads and hashes the public assets before opening an isolated Chromium session. All service calls inside that session use the fictional fixture. It requires Python 3, Playwright, ReportLab and Chromium. Run it from this directory in an environment with access to the public site.

```sh
python -m pip install playwright reportlab
python -m playwright install chromium
python replay.py
```

If a later production release changes a recorded file, use `python replay.py --immutable` with access to the Netlify deployment permalink. [Replay source](replay.py)
