# Health Score, coach teams and People stages

The draft builds on the Wave 2 lifestyle branch. The Roadmap+ implementation runs in the isolated migration sequence. An approved issuer must supply a released Roadmap version, the approved base score and an intake receipt. The score engine does not copy the intake answers. An assessment-only score does not create a Roadmap+ anchor.

Each qualifying save refreshes the same contact's current UTC-day snapshot. The record stores the base score, signed daily adjustment, bounded score and factor evidence separately. The migration listens for habit and streak changes, Progress measurements, nutrition and workout logging, and check-ins and 40 Day Mission activity. Mission adherence follows the configured milestone schedule and saved non-negotiables. If the mission schema is installed afterward, the database owner runs the idempotent `private.install_roadmap_plus_score_triggers()` to attach its hooks.

The local model uses a seven-day window and a provisional point budget of 5, 4, 3, 2 and 1 in Justyn's priority order. The category sign comes from the saved values. Progress uses distance toward or away from a same-unit personal target with a recorded baseline. A measurement lacking a comparable target has no contribution. The numerical coefficients and time window are preview implementation defaults.

Two decisions remain open. Justyn has not selected the intake fields that feed the Roadmap+ anchor. The client-facing change display also remains open. DT's recommendation is to show a change such as “up 3 points.” The new snapshots stay private until that policy is resolved.

In **People**, staff can select Member or Customer as a stage and filter the list by either stage. Existing stages remain valid. The stage change does not grant membership or course access, and purchase-only contacts can be classified by staff. Checkout classification is outside this draft.

The People table shows the coaching team separately from CRM ownership. The Coach filter includes **My coaching clients**. In the client record, **Manage Coaching → Coaching team** can add or remove secondary and support coaches. The primary assignment stays distinct. Staff assign each spouse separately. Each relationship uses the existing scoped contact-access rules.

Disposable PostgreSQL verification covered scoped team reads and writes, two coaches on one contact and independent assignment of a second contact, stage validation, all five score inputs on save and score isolation. The hosted permissions and screen walkthrough remain unverified.
