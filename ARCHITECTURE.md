# Holistic Foundations Pricing v2 implementation — 2026-10-10

The approved normalized architecture is now represented by an unapplied forward candidate: `program_product_plans` holds stable product structure, `program_plan_prices` holds market/currency/amount/route, and `payment_merchant_routes` holds isolated provider readiness without secrets. Enrollment stores immutable plan/price/market/route/commitment snapshots and accepts only contact plus plan code from staff. Annual eligibility is derived from authoritative membership history with a separately audited override. Agreement lookup is exact-plan/currency and Payments v1 re-resolves the catalog server-side. All agreement and payment switches remain held. [Detailed implementation](docs/HOLISTIC_FOUNDATIONS_PRICING_V2_IMPLEMENTATION_2026-10-10.md).

# Production Client Lifecycle technical foundation — reconciled 2026-10-08

The production lifecycle candidate is layered on the exact deployed Vitality reliability source. It preserves the existing production content, Vitality, reusable-content sync and RepDB architecture. The lifecycle migration adds normalized/idempotent contact and enrollment-intent contracts, verified account/signing/recovery boundaries, service-only delivery leasing and pre-payment member state. Its legal switch is fail closed: while `production_client_agreement_publication` is `held`, no Holistic Foundations agreement requirement can become active and no contract can be prepared or delivered. Payment satisfaction and paid access remain separate unreleased systems. [Reconciliation report](docs/PRODUCTION_CLIENT_LIFECYCLE_TECHNICAL_FOUNDATION_RECONCILIATION_2026-10-08.md).

# Vitality reliability local candidate — 2026-10-08

The existing secure Edge/private-command architecture remains authoritative. New browser protocol `intake_version=2` delegates the initial Netlify lead mirror to a durable new-draft reservation; old browser protocol preserves its existing ownership during rollout. Exact-email advisory serialization, unique initial-start claim and request-key digest suppress concurrent/replayed notifications and email sends. The private attempt journal stores credential digests, result states and provider IDs. Identical-byte provider retries use an environment-specific idempotency key; uncertain Netlify POST is not blindly retried. This is an at-most-one dispatch design, not a guarantee of delivery after process/network failure.

The prominent Contact confirmation and controlled recovery use the existing endpoint. Latest emailed credentials enter the existing exchange directly, including WebKit same-document fragment navigation. Only an opaque pending credential survives reload during startup; answers and identity never enter browser storage. Read/save/finalization SQL remains byte-identical. No member Auth, second verification API, plaintext mail queue, content/client promotion or provider configuration change. [Full local report and hosted release gate](docs/VITALITY_SAVE_RESUME_RELIABILITY_2026-10-08.md). Not deployed.

# Historical RepDB Exercise Library local candidate — 2026-10-07

## 2026-10-07 — Client lifecycle integrated candidate (NOT RELEASED)

Production-only lifecycle integration is locally prepared, not deployed. Authoritative atomic creation/enrollment/signing RPCs feed a compact pre-payment center. Separate private service-only leased outbox delivery and normal verified Auth/recovery replace legacy privileged identity/signature writes. Existing deferred household validation runs through its existing qualified definer trigger at authenticated COMMIT. Full paid access is held false and full beta member modules/assignments remain excluded. [Current release boundary](docs/PRODUCTION_CLIENT_LIFECYCLE_V1_2026-10-07.md).

# Applied RepDB DELETE contract repair — 2026-10-07

The enabled BEFORE ROW INSERT/UPDATE/DELETE source guard now returns OLD for every DELETE, including privileged cleanup; INSERT/UPDATE still return NEW with existing provenance checks. No trigger or dependency changes. Audit FK retention and workout RESTRICT remain enforced; polymorphic beta sync mappings require deliberate bounded cleanup. Normal UI lifecycle remains Archive, not DELETE. Production and beta applied once; no frontend redeploy. [Verified acceptance](docs/REPDB_DELETE_GUARD_REPAIR_2026-10-07.md). Earlier local/pending notes below are historical.

# RepDB Exercise Library local candidate — 2026-10-07

RepDB is a hash-pinned build-time private dataset and protected in-app Netlify adapter, not a live provider-key dependency. Durable exercise source envelopes and immutable slug identity are separate from local coaching/taxonomy/approval fields. Explicit source refresh preserves canonical workout/program references. The beta receiver accepts the complete previous exercise export format, rejects partial new provenance and preserves unrelated custom/provider rows with colliding names, enabling schema-first beta compatibility without interrupting current production exports. Forward content-sync export/receive contracts include only reviewed exercise fields and reuse an existing beta RepDB slug. Separate environment builds and migrations preserve production authority. [Release report](docs/REPDB_EXERCISE_LIBRARY_V1_2026-10-07.md). Not deployed.

# Live content sync architecture — 2026-10-07

Production-only protected Function/export RPC → beta-only atomic receive RPC. Reviewed 13-table reusable-content contract, dependency remapping, stable UUID mapping, version checks and immutable job retry. Production portal bootstrap now supplies the same public environment configuration as its built runtime. Production wins beta conflicts; no reverse or operational/private-data sync.

[Final hosted acceptance report](docs/FOODDATA_BETA_SYNC_ACCEPTANCE_2026-10-07.md). Earlier candidate entries below are historical.

# Production architecture release notes

2026-10-07 local candidate: FoodData Central is a protected Netlify Function adapter; imports become canonical local Foods with per-100-g composition, FDC/source IDs, source portions and versioned provenance. Recipes load local records and store whole/per-serving nutrition, measured weight, per-nutrient coverage and source-version snapshots. Explicit source refresh records history without recalculating published recipes. Approval is an independent ReVitalized classification. Reusable source envelopes/snapshots can travel in future one-way content sync; client/Auth/diary/target/history-actor data cannot. Preserve separate beta runtime configuration; never deploy a production-configured artifact to beta.

Food composition remains separate from reference and coach targets. The pure nutrient-target contract supports intake, age/sex/life stage, independently sourced/versioned reference and coach targets, and effective provenance without selecting recommendations. No production client-target/diary schema is promoted. [Detailed architecture](docs/FOODDATA_CENTRAL_V1_2026-10-07.md).

The released production application uses Supabase `voalfpxiyznnqfcqcymd` and Netlify site `ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06`. Its runtime origin is `https://revitalizedacademy.com`. Staging uses a separate project, site, configuration and migration history.

The pending durable-content package extends the existing Programs Content Library. Recipes reference Food Library ingredients and store full nutrient JSON plus calculation provenance snapshots. Meal templates compose published recipes; workout templates compose published exercises; fitness programs schedule published workouts by week/day. Nullable program weeks supports the existing ongoing model; no new scheduling architecture is introduced. Foods use active/inactive; reusable parents use draft/published/archived.

Methodology identity and existing production guidance are retained. The editor exposes name, version and philosophy through the existing tables. Dedicated phase editors, phase/program organization, independently modeled meal options, and new clinical logic are not added. Existing hidden phase/guidance fields are preserved on edit.

Authoring uses the shared authenticated production Supabase client. The build manifest explicitly includes both builder scripts. Browser configuration remains production-only; no staging bridges are used. The nutrient catalog is reference metadata, not client targets/diary data.

Vitality Review is already released. Its read RPCs operate on the production secure assessment store and retain private-health/contact-scope gates. The production member/client lifecycle remains an older release and requires a separate coordinated acceptance package. See the current release report for actual deployed versus pending status.

One-way reusable-content sync: production Netlify `reusable-content-sync` verifies the caller and production site, obtains an immutable dependency export, sends it to the fixed beta receiver, then confirms the production audit. The beta receive transaction validates the field contract, remaps foreign keys and cached composition references, uses stable source mappings, and commits content/audit together. Identical job retries return the stored result; stale batches are rejected. The separate environment migration paths must never be applied to the opposite project.


## 2026-10-07 — Production lifecycle preparation (not released)

Production lifecycle draft reuses secure verified invitation claim/signing and pre-payment enrollment foundation. It is NOT applied. Full paid member access is held false until a separate approved payment integration; UI/Edge assembly remains pending. See docs/PRODUCTION_CLIENT_LIFECYCLE_V1_2026-10-07.md.
## Browser Auth initialization boundary — 2026-10-11

The staff portal treats Supabase `INITIAL_SESSION` as the storage-restoration boundary. The initial `getSession()` read is an optimization, not a final signed-out decision; an empty early read stays in a neutral restore view until the Auth event or bounded final read resolves. Bootstrap work is keyed by user/access token and guarded by a session epoch. Same-user token refresh reauthorizes without blanking the authorized workspace. A different user, logout, inactive staff state, or revocation invalidates pending work and uses the existing fresh-document privacy boundary.

---

# Existing preview architecture

The following sections record the isolated preview branch as it stood before this integration.

# ReVitalized Academy architecture

## Member password recovery

Member Access posts a normalized email to `member-password-reset`. The People contact action submits a contact ID and a staff bearer token to that function. The server verifies the actor and a service-only RPC checks staff authority, resolves the destination, reserves the shared rate limit and journals the attempt. Both routes require a unique normalized contact and matching linked Auth identity. The handler rechecks the identity returned by Auth link generation before calling Resend.

The branded `/member/password-reset.html` page removes the one-time credential from browser history, exchanges it with Supabase, updates the recovered user's password and returns to Member Access. Recovery does not change memberships, entitlements, staff roles or contact associations. The [owner procedure](docs/operations/member-password-recovery.md) describes the current v10 deployment and the candidate release order.

## Membership entitlement origin and member session restore — 2026-10-05

`membership_entitlements` remains the single entitlement model. A constrained `provisioning_source` identifies rows reconciled from `program_entitlement_templates` versus explicitly authorized membership-level overrides. Program-template changes retain their existing reconciliation behavior; overrides are scoped to one membership and are never copied to another membership. Inactive memberships still deactivate every entitlement.

The member app continues to use the one Supabase Auth client with persistent sessions. Startup accepts the SDK's `INITIAL_SESSION` event as authoritative, retries one early empty storage read, and resolves auth events asynchronously outside the SDK callback. Dashboard loads are keyed to user and access token. Refresh, invalid session, logout and account transition invalidate prior request generations and private DOM. [Repair contract](docs/BETA_MEMBER_ACCESS_REPAIR_2026-10-05.md).

## Final Vitality entry/completion presentation — 2026-10-05

Dedicated staging release adds a two-path Start/Resume chooser and shared completed-stage presenter to the existing static assessment. Recovery still uses the single original verified-email endpoint; drafts, typed snapshots, sessionStorage credential, final dispatch and Journey models are unchanged. No migration or Edge release. VITALITY RESUME READY per Primary Chat's accepted capture decision and focused/staging UI verification; BETA NOT READY remains independent. [Release evidence](docs/VITALITY_ENTRY_CLEANUP_2026-10-05.md).

## Free assessment verified-email drafts — 2026-10-05

`consult.html` uses `vitality-resume.js` and the existing assessment adapter. First contact capture remains independent; email ownership is verified before exposing health questions or restoring answers. `vitality-resume` Edge mediates a service-role-only RPC over private RLS-enabled draft/rate-limit tables. No new member accounts. Snapshot includes typed active controls, pathway, conditional/symptom state, section, percentage and revision. Only the opaque session credential is stored in sessionStorage; answers are authoritative on the server.

Completion locks a durable final payload and unique dispatch ticket before sending the existing Netlify form/coach summary. The backend transaction then closes the draft/workflow and records existing Journey events and approved derived tags. External HTTP delivery and PostgreSQL cannot share a transaction: ambiguous delivery locks `delivery_uncertain`, or leaves `submitting` if interrupted, and must be reconciled without automatic resend. Do not equate a successful HTTP response with verified Netlify form capture; hosted acceptance must inspect the actual synthetic form record.

[Full contract, limitations and acceptance matrix](docs/VITALITY_RESUME_BETA_GATE.md).


2026-10-05 additional beta requirement: secure free Vitality answer save/resume is now required, but **not implemented**. Current architecture remains separate initial/final Netlify Forms plus Supabase progress/Journey metadata. No existing free-user answer restore contract was found. [Audit, proposed constraints and pending identity/private-storage decision](docs/VITALITY_RESUME_BETA_GATE.md). Do not mistake this approved capability requirement for an applied schema, new endpoint or deployed feature.

Beta Readiness Core is now coordinated on existing staging: scoped assignment policies/RPCs and triggers, staff-managementv5 and frontend86a0bf3. Existing models and APIs are retained. A real hosted optional workout-duration defect was repaired by sending NULL for unspecified duration, preserving the database constraint. [Release evidence and remaining configuration/acceptance blockers](docs/BETA_HOSTED_ACCEPTANCE_2026-10-04.md).

Beta Readiness Core v1 (2026-10-04), **local candidate / release held**: [package contract](docs/BETA_READINESS_CORE_V1.md). Existing reusable library content → meal template/workout composition → client assignment → own member detail. New frontend modules use `meal_plan_template_items`, `workout_template_exercises`, `fitness_program_workouts` and existing assignment RPCs; no parallel tables/services. Two own-assignment invoker RPCs expose safe member instructions. Existing calculator remains authoritative. Staff-management handler extraction enables isolated Edge request tests. Staff account/permission transitions restart a cleared document, while individual content/client reads use request generations. The forward migration and Edge/frontend form one undeployed package; hosted acceptance is required.

Member Health & Progress v1 (2026-10-04): [contract inventory and module ownership](docs/MEMBER_HEALTH_PROGRESS_V1.md). The base Health workspace composes existing self-scoped contracts without replacing bootstrap v2 or adding database objects. A shared-client lazy module owns the premium overview, reads optional sections independently, honors configured visibility/source order and existing vNext flags, and handshakes safely if it loads after core bootstrap. Core preflight/results and optional section callbacks use context generations. No accepted staff Nutrition architecture changed.


Nutrition Targets + Trends frontend repair (2026-10-04): the three unchanged secure read RPCs run concurrently as one context-owned UI snapshot. Rendering waits for all three valid responses; any failure clears the entire private view. Context includes generation, contact, date, range and panel/permission state. Target set/clear callbacks capture the rendered context and cannot reload another review. Successful mutations reload the complete snapshot. Date-only labels are local to this module; target rendering has no numeric cap. No database, RPC signature, provider or unrelated architecture changed. See [validation history and repair](docs/NUTRITION_TARGETS_TRENDS_VALIDATION.md). The following held-candidate note is historical.


Nutrition Targets + Trends validation (2026-10-04): [candidate architecture and held-release findings](docs/NUTRITION_TARGETS_TRENDS_VALIDATION.md). The already-applied staging SQL resolves methodology defaults through the active client meal plan's template, gives coach overrides precedence, and provides permission/scope-checked target set/clear and actual-day trend RPCs. Database tests pass. The new frontend loaders are not fully wired and do not preserve the existing private-DOM/request ownership guarantees for targets/trends; do not treat this candidate as deployed functionality. The previous day-review release remains live.

Coach Nutrition Review update (2026-10-04): the [read-only drawer module](docs/COACH_NUTRITION_REVIEW.md) is now implemented as an independent private-health section using the existing scoped admin RPC. It does not depend on Wellness-plan membership or management controls. Request generation/contact/date checks isolate asynchronous renders; no backend contract changed. This supersedes the earlier drawer-UI deferral below.

Current staging addition (2026-10-04): [Nutrition Diary contract](docs/NUTRITION_DIARY.md) adds a shared-client member module and six checked RPCs over existing diary, catalog and target tables. It preserves bootstrap v2 and Nutrition entitlement visibility. Full numeric snapshots, local-calendar trends and coach/program target precedence are implemented; the coach drawer UI remains a separate next package. Earlier sections retain their original dated scope.

Status: observed production architecture plus IMPLEMENTED, undeployed engineering changes, 2026-09-26. This document does not authorize a redesign.

## Product target

One connected member experience spanning coaching, education, nutrition, recipes, workouts, progress, community, family, notifications, ReFuel, referrals and Ask ReVitalized. The four Longevity Matrix pillars are Energized, Athletic, Refined and Organized. Technology supports the coach/member relationship.

The blueprint's Dashboard, Progress, Family Hub and Coach Dashboard images were visually inspected. Preserve daily actions, health/progress charts, energy/sleep/mood/body measurements, achievements, photos, goals, household profiles, shared goals/calendar/challenges and coach operations. Sample scores, percentages, names and health targets in artwork are illustrative, not measured results or approved scoring formulas. [Sources](docs/baseline/SOURCES.md).

## Observed system

```mermaid
flowchart TD
  Public[Public website on Netlify] --> Forms[Netlify Forms]
  Public --> Intake[Supabase public-intake]
  Staff[Staff portal] --> Auth[Supabase Auth]
  Member[Member web app] --> Auth
  Staff --> RLS[PostgREST views and RPCs with RLS]
  Member --> RLS
  Staff --> Edge[Privileged Edge Functions]
  Member --> Edge
  Intake --> DB[Dedicated ReVitalized PostgreSQL project]
  RLS --> DB
  Edge --> DB
  Edge --> Providers[Resend and Twilio adapters]
  RLS --> Storage[Private Supabase Storage]
```

- Plain static HTML/CSS/JavaScript; no package manifest or application bundler in the inspected `main` tree. `netlify.toml` publishes `.`. The `site-build/` directory is an older partial copy, not the configured publish root.
- Staff application: `portal/index.html` and `portal/portal-*.js`; member application: `member/index.html`, `member/member110.js`; member activation under `member/activate/`; tokenized journey and video routes under `journey/` and `v/`.
- Frontend and inspected Edge Functions use Supabase JS 2.57.4. Browser configuration contains a publishable key; privileged keys are read inside Edge Functions from environment variables.
- All three compared repositories have `main` as default; only the application repository has the present Supabase wiring and operational portals. No evidence supports replacing this with the older presentation repositories or a fresh ABP/.NET platform.

## Environments and deployment boundary

| Environment | Verified evidence | Limit |
|---|---|---|
| `https://revitalizedacademy.com` | Public GETs return 200 with Netlify headers; member HTML and four sampled JS files match pinned source | Exact Netlify site ID, deploy SHA, branch binding and account settings not exposed here |
| `https://revitalizedacademy.netlify.app` | Same inspected public responses as the custom domain | An alias of the observed site, not an established staging environment. Inspected Edge Function origin allowlists omit this host |
| Supabase `voalfpxiyznnqfcqcymd` | Frontend URLs and active project metadata agree; dedicated ReVitalized project, PostgreSQL 17, us-east-1 | Treat as live. No development branches were returned; no separate staging project verified |
| Other presentation hosting | READMEs describe static deployment; no application integration references | Actual deployed URLs/site bindings remain unverified |

Public HTML differences observed were internal URL rewriting and removal of Netlify form declaration attributes. Those transformations are consistent with hosting post-processing; byte differences alone are not proof of source drift. Public GitHub deployment records and commit statuses do not identify the Netlify deploy SHA.

## Core data domains

| Domain | Observed objects / consumers |
|---|---|
| Identity and permissions | Auth users, profiles, contacts, staff_access, role defaults, explicit overrides, contact scope, client_access |
| Acquisition and journeys | workflow_records/answers, question_mappings, canonical_facts, webinar_events/registrations, contact_journeys/steps/events, automation jobs/tasks |
| Membership and household | program_catalog, client_memberships, entitlements, households, household_members, family_change_requests |
| Coaching and daily activity | coach assignments, sessions, assignments, check-ins, goals, habits, progress entries |
| Wellness and learning | nutrition/fitness methodology and assignment tables, meal plans, recipes, courses/modules/lessons/resources, challenges |
| Commercial and agreements | activations, billing plans/subscriptions/invoices/payment records, versioned client/staff agreements and acceptance records |
| Communication/community | conversations/messages/attachments, notification preferences and outboxes, personal video, community membership/posts/moderation |
| Progress and health | metric catalogs, health providers/connections/consents/observations, sync batches, wellness-score snapshots, progress photos, achievements |
| AI | approved knowledge sources/chunks, ingestion/revisions, retrieval requests, source provenance, coach review, feedback, usage/context/personalization |
| Mobile and privacy | device registry, runtime configuration, deep-link routes, push jobs, mutation receipts, sync events, privacy requests/actions/exports |

The model uses a dedicated Supabase project and contact/household membership boundaries. A tested cross-organization tenancy model for Global Propel is not established by this baseline. “GLOBAL/HYBRID/REVITALIZED” in historical planning describes intended reuse, not implemented shared tenancy.

## Protected acquisition paths

1. **Assessment-first:** contact capture → approved assessment → Longevity Matrix video/thank-you → reviewed report → coach outreach → consultation → enrollment → onboarding.
2. **Enrollment-first:** initial contact/application → assessment when needed → interview → agreed program/payment → health onboarding. The approved self-guided membership target includes upfront payment and access after payment plus assessment, with the documented agreement/readiness checks also preserved. Precedence should be confirmed before changing activation rules.
3. **Webinar:** currently priority pre-registration for 50 seats; $50 reservation intent recorded, payment acceptance not verified. Do not interpret the old roadmap's 30–40 seats as permission to change the current approved 50.

Assessment contact and full response submission use separate Netlify forms. `js/revitalized-data.js` mirrors contact/progress/completion into Supabase and derives a limited set of concern/goal tags. It does **not** transfer the full adult/child answer bank. Its comment saying it does not read health answers is too broad: the code reads selected values/free text to derive tags. The detailed onboarding health profile uses its own bridge. Do not assume `workflow_answers` means all public assessment answers already live in Supabase.

## Bootstrap and backend drift

`my_app_bootstrap_v2` is the live member frontend contract. Database views through `my_app_bootstrap_v27` add health cards, progress photos, wellness/family scores, achievements, coaching momentum, AI governance, calendar, next actions, device/runtime/sync, privacy, enrollment readiness and signatures. Some health datasets are fetched separately in Build 192. The later view's existence does not establish complete UI integration.

The migration ledger ends at 185 entries on `20260926051441`; a read-only search of stored statements found no v20–v27 view references. Later objects exist, but their deployment path is not documented. No SQL migration files, Supabase config or Edge Function source are tracked in the inspected application tree. Recover source and reconcile provenance before adding migrations; never recreate live objects simply because files are missing.

## Integration maturity

- **Health:** backend consent/normalization/sync foundation, including `sync_my_mobile_health_batch`, exists. Apple Health and Health Connect require native client implementation; no native project was found. Provider registry entries for Oura/Fitbit/Garmin/Withings are not proof of OAuth connections.
- **AI:** embedding/retrieval and human escalation exist. The inspected request service stops at retrieval/draft readiness and declares no generation provider. Approved content/ingestion and isolated end-to-end validation remain prerequisites.
- **Email/SMS:** Resend and Twilio code exists; SMS configuration is disabled/setup required. Branded password reset targets `/portal/password-reset.html`. Provider success is unverified.
- **Push/offline:** backend tables/RPCs and settings exist; native client retry/sync and a working APNs/FCM delivery path were not demonstrated.
- **Payments/ReFuel:** provider-neutral records and readiness foundations exist. Merchant integration, checkout, callbacks, refunds and commerce fulfillment were not verified.

## Implemented engineering package (not deployed)

The application now tracks recovered backend definitions and original Edge deployments under `supabase/baselines/2026-09-26`, editable functions under `supabase/functions`, and one normal forward migration. [Recovery boundaries and workflow](supabase/SOURCE_RECOVERY.md) distinguish observed live structure from the test platform and proposed release. Earlier statements about missing repository source describe the pre-package baseline.

Privileged companion and journey operations ask a JWT-scoped permission RPC before using their administrative data client. An atomic export API selects the permitted ordinary fields and records its audit in one transaction. Signing now uses narrow private database helpers invoked by public invoker RPCs: caller identity, ownership, content hash, acceptances, aggregate agreement state and onboarding changes are handled transactionally. A shared readiness predicate checks payment totals/waivers and required agreements/signatures. Link-based member account creation rechecks it. Existing active records are not mass-modified.

Database changes precede compatible Edge/frontend releases. Member bootstrap remains v2, with additive signing hashes in the existing agreement views. [Compatibility plan](docs/BOOTSTRAP_COMPATIBILITY.md) specifies consumed fields, privacy/auth checks, performance measurement and gradual upgrades.

APPROVED: ReVitalized owns the system of record; GoodBarber can be a shell; Mighty Networks does not own core data; unfinished Global Propel work is not a runtime dependency. Adult health is private by default and guardian/minor access is relationship-aware. Score methodology requires Justyn/Elle approval. Payment and required agreements are independent gates, each complete or explicitly waived. The assessment's Netlify flow remains in place.

## Approved client lifecycle extension (implemented, not deployed)

The user approved restricted authenticated onboarding, independently authenticated secondary adults and payment suspension/restoration. The existing membership/access/activation/ledger/agreement system remains authoritative. `client_access` adds `onboarding` and `payment_suspended`; membership and enrollment statuses map to the same state machine. Payment totals and per-agreement distinct-account signatures remain independent gates.

`/member/onboarding/` consumes a narrow authenticated RPC; the paid dashboard checks access before the existing v2 bootstrap. The secondary signer relationship is a private, expiring agreement invitation, not household/member access. Invitation delivery extends the existing outbox to support not-yet-registered recipients; no parallel notification service exists. Financial reconciliation updates current access without deleting historical data. [Full state machine and rollout contract](docs/CLIENT_ACCESS_LIFECYCLE.md). Statements above about unimplemented lifecycle behavior describe the earlier security branch.

The paid dashboard's preflight is also the rendering boundary for restricted accounts. When `member_paid_access_allowed()` is not exactly true, the dashboard clears all member-private DOM and renders a local restricted-access view with an Enrollment & Signature Center link and Sign Out. This avoids relying on a cross-page redirect to explain a successful authentication that does not grant paid access; `/member/onboarding/` remains the lifecycle detail and support surface.


## Isolated staging configuration (implemented, not hosted)

The lifecycle branch is extended by codex/staging. Browser environment resolution is in js/environment.js; production public mapping lives in config/production.json; build-time staging values are explicit. Every active frontend caller uses the resolved environment. Edge runtime isolation/CORS/callback and synthetic-recipient checks live in supabase/functions/_shared/environment.ts. Public/member/onboarding/Auth/notification origins derive from one explicit environment origin; v2 stays unchanged.

netlify.toml now builds dist through scripts/build-site.cjs and the exact config/public-files.json manifest. Backend, engineering evidence, private legal inputs and dev tools cannot enter that artifact. The observed live root publish configuration above is historical production evidence, not the new branch configuration.

Fresh staging uses the catalog baseline and two original forward files, followed by safe configuration/legal seeds and staging-only constraints. A private hash receipt tracks actual components without pretending to recover managed schemas or historical migrations. Hosted resources/settings are separate and still need validation. See docs/STAGING_ENVIRONMENT.md and docs/STAGING_RELEASE_RUNBOOK.md.
