# Health Score, coach teams and People stages

The draft builds on the Wave 2 lifestyle branch. The Roadmap+ implementation runs in the isolated migration sequence. An approved issuer must supply a released Roadmap version, the approved base score and an intake receipt. The score engine does not copy the intake answers. An assessment-only score does not create a Roadmap+ anchor.

The released Roadmap+ anchor is the initial score for everyone who receives it. It stands alone until an active client first opens the authenticated client workspace. That opening records the start against the client's own contact, membership and login. Repeat openings retain the first timestamp. Enrollment and Roadmap completion do not trigger daily movement.

After activation, each qualifying save refreshes the same contact's current UTC-day snapshot. The calculation window starts at or after the workspace start and anchor approval. Timestamped activity from before that point is excluded, including activity earlier on the activation day. The record stores the base score, signed daily adjustment, bounded score and factor evidence separately. The migration listens for habit and streak changes, Progress measurements, nutrition, detox and workout logging, check-ins, and 40 Day Mission activity. Mission adherence follows the configured milestone schedule and saved non-negotiables. If the mission schema is installed afterward, the database owner runs the idempotent `private.install_roadmap_plus_score_triggers()` to attach its hooks.

The preview uses a provisional seven-day window and provisional point allocations in Justyn’s priority order.

| Rank | Factor | Preview points |
| --- | --- | ---: |
| 1 | 40-day Mission adherence | 7 |
| 2 | Habits completed vs missed | 6 |
| 3 | Nutrition logging | 5 |
| 4 | Detox logging | 4 |
| 5 | Workout logging | 3 |
| 6 | Progress measurements toward target | 2 |
| 7 | Check-ins | 1 |

Mission adherence uses only mission records. Missing nutrition logs contribute zero. Nutrition entries from either diary source count once per date. Detox logging uses its own dated completion record through the member-scoped preview save RPC. A missing detox log contributes zero. The draft supplies the backend save path and refresh trigger. The category sign comes from the saved values. Progress uses distance toward or away from a same-unit personal target with a recorded baseline. A measurement lacking a comparable target has no contribution. The numerical coefficients and time window are preview implementation defaults.

Two decisions remain open. Justyn has not selected the intake fields that feed the Roadmap+ anchor. The client-facing change display also remains open. DT's recommendation is to show a change such as “up 3 points.” The new snapshots stay private until that policy is resolved.

In **People**, staff can select Member or Customer as a stage and filter the list by either stage. Existing stages remain valid. The stage change does not grant membership or course access, and purchase-only contacts can be classified by staff. Checkout classification is outside this draft.

The People table shows the coaching team separately from CRM ownership. The Coach filter includes **My coaching clients**. In the client record, **Manage Coaching → Coaching team** can add or remove secondary and support coaches. The primary assignment stays distinct. Staff assign each spouse separately. Each relationship uses the existing scoped contact-access rules.

Disposable PostgreSQL verification covered scoped team reads and writes, two coaches on one contact and independent assignment of a second contact, stage validation, all seven score inputs on save and score isolation. The hosted permissions and screen walkthrough remain unverified.
