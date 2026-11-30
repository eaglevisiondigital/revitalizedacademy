# Round 10 predecessor establishment

R10-1 read the Round 9 committed owner documents and pull request records. This establishes the committed account of each result. It preserves the recorded test scope, readiness gaps and historical blockers.

The historical Codex task `6b0cccc5-0830-83e9-ab37-3e9457d6403f` was identified in the bundle. This session exposed no task-history reader or supplied export for that ID. Its independent task narrative remains unverified. The following quotations come from the GitHub sources cited for each item. A claim confined to the unavailable task history remains unestablished.

The Round 10 managed environment reported `observations_current=true`, `mode=restricted`, `state=enforced`, `allowed_hosts=[]` and preset `package_managers`. A read-only request to the named preview returned `curl: (56) CONNECT tunnel failed, response 403`, origin HTTP `000` and CONNECT `403`.

## Part A · Round 9 owner records

### i · Health Advocate Office

The four final Office register rows read as follows.

```text
Advocate Office hosted acceptance; R9-1; it is a hosted proof run awaiting the allowlist step
Office preview fixture readiness; R9-1; preview Auth read-back found zero exact alias matches, the Auth origin returned CONNECT 403, supported Auth Admin access was unavailable and the historical passing configuration is unestablished
Office candidate preflight evidence; R9-1; verified immutable deploy source writes production defaults and has zero tracked Office module paths, deployed preview bindings and Office bytes remain unverified, and the Deploy Preview cannot produce automatic scheduled invocations on Netlify
Office release artifact; R9-1; current locked production has no source ZIP or commit ref, the files endpoint returned CONNECT 403, and complete deployed static bytes and matching non-Office bundles or a canonical archive remain unavailable
```

[Final Office register and evidence](https://github.com/eaglevisiondigital/revitalizedacademy/blob/a1cfab8d0afcacf5270ee70d078bcdc62e78c643/docs/round9-r9-1-office-evidence.md)

> `node scripts/check-round9-office-staging.cjs --dry-run` exited 0 and stopped just before Route A step 2, the anonymous GET to `https://6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app/portal/?workspace=affiliate`. The shared procedure checker covers both routes and reports:
>
> ```text
> Deploy metadata match: 15 function names, 19 routes, 3 schedules
> Production-to-preview function digest matches: 0/15
> Candidate Git tree Office module paths: 0
> Round 9 procedure check: 12 anonymous GET rows, 3 passive schedule rows, 2 reserved aliases and 6 login captures
> Dry run stopped before curl. Fixture existence, candidate isolation and hosted evidence require separate read-back.
> ```
>
> `node scripts/check-round9-office-staging.cjs --probe` performed the named boundary request. It exited 56:
>
> ```text
> curl: (56) CONNECT tunnel failed, response 403
> origin_http=000 connect_http=403
> ```

[Staging dry run and first boundary](https://github.com/eaglevisiondigital/revitalizedacademy/blob/a1cfab8d0afcacf5270ee70d078bcdc62e78c643/docs/round9-r9-1-office-evidence.md)

The two procedures remain at the same evidence head. [Committed Route A](https://github.com/eaglevisiondigital/revitalizedacademy/blob/a1cfab8d0afcacf5270ee70d078bcdc62e78c643/docs/round9-r9-1-office-route-a.md) · [Committed Route B](https://github.com/eaglevisiondigital/revitalizedacademy/blob/a1cfab8d0afcacf5270ee70d078bcdc62e78c643/docs/round9-r9-1-office-route-b.md)

> Release status is **blocked**. The [Round 9 evidence](round9-r9-1-office-evidence.md) records the missing locked production bytes and unpublished release artifact independently of hosted acceptance. The capture and release order below is pinned to the currently published deployment.
>
> | Item | Verified identifier or state |
> | --- | --- |
> | Production site | `ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06` |
> | Current pointer and rollback reference | `6b08f18e7db6bef5873e5d1e`, ready and locked, no source ZIP or commit reference |
> | Recovery handler | `netlify/functions/affiliate-friday-office.mjs` at PR #92 `af1070f8b969960141b0183fce98e1b403f8b9b2` |
> | Preserved runtime | All static bytes and Office modules, the 14 other function bundles, effective headers and redirects, 19 routes and 3 schedules |
> | Approval-ready candidate | No immutable unpublished release candidate has been verified |

[Final Office release package](https://github.com/eaglevisiondigital/revitalizedacademy/blob/a1cfab8d0afcacf5270ee70d078bcdc62e78c643/docs/round9-r9-1-office-release.md)

> The Round 8 local regression command was rerun. It reproduced `tests 33`, `pass 33`, `fail 0`, `skipped 0`.
>
> ```sh
> NODE_PATH=/workspace/revitalizedacademy/node_modules node --test tests/affiliate-friday-office.test.mjs tests/affiliate-friday-referral.test.mjs tests/staff-session-runtime.cjs tests/payments-v1.test.mjs
> ```
>
> The release comparator passed with an Office-only synthetic digest change and rejected all three negative cases. No actual candidate artifact went through this comparator.
>
> ```text
> One changed function digest (affiliate-friday-office), with unchanged routes, schedules and static bytes
> Rejected non-Office digest (exit 1)
> Rejected unrelated static path (exit 1)
> Rejected missing Office module (exit 1)
> ```
>
> ## RepDB closure
>
> The [committed Round 3 build record](round3-r3-1-advocate-office-acceptance.md#repdb-and-chained-build) on PR #93 documents the original failed fetch, its underlying `getaddrinfo EAI_AGAIN raw.githubusercontent.com`, and the successful chain via the configured Node proxy. The chain exited 0. Preparation produced `609 licensed RepDB exercises` pinned to `a360f87f9064de42a9c90228cfebae941a5016d5`. The local build reported `files: 395`, `environment: production` and `projectRef: voalfpxiyznnqfcqcymd`. `NODE_USE_ENV_PROXY=1 npm run test:repdb` passed `16` with `0` failures. The verified predecessor execution closes RepDB.

[Local regressions, synthetic comparator and RepDB closure](https://github.com/eaglevisiondigital/revitalizedacademy/blob/a1cfab8d0afcacf5270ee70d078bcdc62e78c643/docs/round9-r9-1-office-evidence.md)

### ii · Founder Roadmap

The final consequence statement is reproduced verbatim.

> Nothing changes at Monday, November 30, 12:00 PM CT for the protected Founder Roadmap permissions. Both historical Founder reviewer roles are already outside the windows of their recorded grants. The latest grant for each expired November 13 at 5:00 PM CT. The read and cited-feedback guards reject expired grants with SQLSTATE 42501. The saved-review renderer code omits denied rows and clears private reports and unsaved feedback at expiry. The exact currently deployed browser wording still needs the deployed module bytes and a matching authenticated synthetic run.
>
> No live production Roadmap authority governs Monday noon. The date comes from the round's verification record. Production read-back found zero matching timing records across 42 authority columns, no Founder renewal job and no active direct grant. The Thursday schedule runs the Health & Hope calendar. The October helpers cannot renew either historical review scope, and V3 fresh issuance is held.
>
> `BUILD` to DT commissions R9-5's scoped restoration build. Access can return through a separately authorized release and exact grant issuance for the two approved reviewer roles after the preview proof. Adding the preview host to the allowlist allows requests to that host. R9-5 still needs an exact isolated candidate, synthetic authenticated identity and sample grant to run the two hosted checks. Neither proof itself changes production access.

[Final consequence statement](https://github.com/eaglevisiondigital/revitalizedacademy/blob/0c7d8f89cff8621202975b23599f94ec99b58619/docs/health-hope-live/R9-5-VERIFICATION.md#final-consequence-statement)

The committed consequence supports the bundle's settled position. No Monday-noon change or extension applies. The identified latest expiration was November 13 at 5:00 PM CT.

> **David's action:** send `BUILD` to DT in chat to commission the scoped build below. DT can forward this record as the work order. It authorizes source work, preview-only synthetic verification, and a draft PR. Subsequent production release and issuance require their own authorization.
>
> ## Mechanism and applicability
>
> Production has no executable extension for either historical Founder review scope. `private.roadmap_saved_review_renew(uuid,timestamptz,uuid,uuid,text)` and `private.roadmap_saved_review_restore_tuesday(uuid,timestamptz,uuid,uuid,text)` are constrained to October 2026. The independent exact-document grant constraint requires November 13 at 23:00 UTC. Both historical tables have immutable update and delete triggers. The generic V3 fresh-issuance function is installed but held in production, and its contract explicitly denies replacement or renewal. See the [current read-only determination](R9-5-VERIFICATION.md#production-determination).
>
> ## What `BUILD` commissions
>
> 1. Create `codex/rva-founder-roadmap-restoration` from the final R9-5 evidence head. Obtain the exact deployed staff review source and the corresponding RPC migration as build inputs. Record their provenance and preserve every historical grant and audit event. Create a forward migration through `supabase migration new founder_roadmap_review_restoration`.
> 2. Add an exact, append-only restoration issuance operation for a saved report version with the two supported permissions, saved-document read and cited feedback. Reuse the idempotent Owner issuance/revocation patterns in `public.roadmap_b4` → `private.roadmap_b4_saved_read_owner_api` and the existing saved, exact-document, and V3 scope checks. Keep the capability held by default and enforce it for an exact approved restoration scope. The general review setting and permission boundaries stay in their current state. At issue and before every protected operation require current verified Auth session, current consent, exact subject and immutable report/version/hash binding, and a finite prospective expiry. Require a fresh AAL2 Owner session for issuance and revocation. Persist one independent authorization reference, one source consent reference, the approver session and the unique request key in the guarded write path. Equal retries preserve the original outcome. Changed retries, overlap, expired requests, and revoked grants fail closed.
> 3. On preview `ferlxtisjxdvkjkgkqiy`, stage two synthetic reviewer accounts and one independent synthetic Owner, a synthetic source and published saved revision, synthetic consent authorizations, and an immutable hosted build from the resulting candidate. Verify fresh authenticator enrollment, successful open and valid cited-feedback save, cross-account and wrong-document denial, session switching, revocation, and expiry immediately before and at the supplied boundary. Exercise expiry while waiting on a lock and a changed-payload retry. Capture the read-back of grant counts, expiry, request status and role-only evidence. Keep the general review settings and content source decision outside the build.
> 4. Open a draft PR. Prepare a separate production issuance request with private inputs for the exact two approved historical reviewer roles and any approved subjects within those roles. For each authorized scope require `report_id`, `version_id`, `document_hash`, `source_fingerprint`, `source_authorization_reference`, the approved reviewer ID, new grant ID, and a finite explicitly approved `expires_at`. Use `authorization_reference`, an independent Owner's fresh authenticated session, and a new `request_id`. Keep the private key, session and account bindings out of the repository and chat. The release package must verify exact payload and read-back before asking for production authorization.
>
> ## Effect, rollback, risk and timing
>
> - **Effect.** `BUILD` starts source and isolated preview work. Potential restoration covers the two historical Founder reviewer roles only for the saved versions and consent actually authorized. A later issuance opens at its transaction-verified start and ends at its exact authorized `expires_at`. No new production expiry has been approved or created. The preview proof uses its own configured expiry and has no bearing on production access.
> - **Rollback.** A failed issuance rolls back atomically. After a successful authorized issuance, use the proposed reversal on the same `report_id`, `version_id`, `document_hash` and exact new `grant_ids` with a new revocation `request_id`, reason and fresh Owner session. The read/cited-feedback checks must deny each revoked grant while historical and new audit rows remain readable by the authorized audit path. A disabled rollout holds further issuance if the application needs to be rolled back.
> - **Risk.** Incorrect version, subject, consent, or deadline bindings could disclose a Roadmap or allow the wrong feedback. A stale session or switched account could expose cached state. An overly broad enablement could activate unrelated owner authority. Test the exact scope and repeated permission checks before requesting any release or issuance.
> - **Timing.** Monday, November 30 at 12:00 PM CT triggers no change for the expired grants. `BUILD` can commission restoration before or after that time. Access can return only after the approved build, preview proof, separately authorized release, exact issuance, and verified sign-in. The requested window must still be prospective when issuance commits.

[Full scoped restoration work order](https://github.com/eaglevisiondigital/revitalizedacademy/blob/0c7d8f89cff8621202975b23599f94ec99b58619/docs/health-hope-live/R9-5-FOUNDER-RESTORATION-BUILD.md)

> ## Content Library placement and tests
>
> `portal/portal-shell.js:35–36` exposes the top-level **Content Library** and the **Programs > Content Library** shortcut. Lines 137 and 218 target `program-content-panel` for both entries. The heading, Knowledge Base button and dialog are in `portal/index.html:2590`, `2600` and `1779`. This closes management placement by inspection. The knowledge content source remains an independent product decision. Both [hosted steps](R9-5-AAL2-PROOF.md) include the rendered tab.
>
> ```text
> node --test tests/portal-content-library.cjs
> ✔ Content Library and Programs shortcut open the same courses and knowledge tools
> tests 1, pass 1, fail 0
> node --test tests/roadmap-saved-review-renewal.cjs (archived historical review source)
> tests 6, pass 6, fail 0
> npm run build (explicit local configuration)
> { files: 321, environment: 'local' }
> built top-level Content Library: true
> npm run check:js
> 81 JavaScript files pass syntax checks.
> ```

[Content Library placement and local verification](https://github.com/eaglevisiondigital/revitalizedacademy/blob/0c7d8f89cff8621202975b23599f94ec99b58619/docs/health-hope-live/R9-5-VERIFICATION.md)

> ## Staging result
>
> **Both routes are incomplete.** The source inspected is `5cb73e74801a5b92b67fafb5d1b5b89494a83ed5` on the Founder line. Its Content Library regression passed. Its tree lacks `portal/portal-roadmap-saved-review.js`; the historical copy at `c93d1ae0bfee91399e289255f61ca38ee937b522` is explicitly production-only and cannot run as a preview fixture. The current linked preview guard also selects `bvooallokgfktssadsrv`, outside the approved fixtures project `ferlxtisjxdvkjkgkqiy`. The exact tested immutable preview containing both surfaces and the approved binding is missing.
>
> | Read-only candidate checked | Netlify source | Source and project result |
> | --- | --- | --- |
> | `6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app` | `af1070f8b969960141b0183fce98e1b403f8b9b2` | Ready deploy preview. Source lacks Content Library and the protected saved-review module. |
> | `6b0c1db9d084eddf86eb6790--revitalizedacademy.netlify.app` | `5016efd66f064ad8b1610a205ee75e5563233aec` | Ready deploy preview. Both surfaces are missing from source, no functions listed, and the source preview guard binds another staging project. |
> | `deploy-preview-81--revitalizedacademy.netlify.app` | Same preview lineage as the preceding deploy | Probe only. |
>
> Preview SQL returned no Auth rows across `rva-r4-2-mfa@example.invalid` (Route A shared fixture alias) and `rva-r9-5-route-b@example.invalid` (fresh Route B reservation), no direct review grant, and no fictional scope. R9-2 independently confirmed zero Auth matches for the shared alias and unavailable supported Auth Admin transport. The Supabase Auth health endpoint also failed before origin. A one-pass pack needs a matching immutable build, the exact safe sample URL and title, a synthetic grant, and a usable Auth identity for each route. Auth fixture creation must use the supported preview mechanism. A Netlify deploy write is unavailable through the configured connector. No successful preview change or hosted proof is recorded.
>
> ## Route A staging dry run
>
> 1. Local source inspection passed for the top-level Content Library and Programs shortcut, failed for the saved-review module, and identified the wrong linked-preview project. The explicit local artifact built 321 files and contained the top-level Content Library. The local DOM proof passed `1/1` and JavaScript syntax passed `81/81`.
> 2. Netlify metadata and preview SQL read-back ran. Active synthetic AAL2 fixture and eligible direct sample grant counts were zero. No sample title or URL was established on an eligible candidate.
> 3. The first hosted boundary was `curl --max-time 10` to the first approved immutable `/portal/` URL. The dry-run probe had no session or fixture data. Two authorized fallback hosts and the preview Auth health endpoint had the same boundary error.
>
> ```text
> https://6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app/portal/ origin=000 connect=403
> https://6b0c1db9d084eddf86eb6790--revitalizedacademy.netlify.app/portal/ origin=000 connect=403
> https://deploy-preview-81--revitalizedacademy.netlify.app/portal/ origin=000 connect=403
> https://ferlxtisjxdvkjkgkqiy.supabase.co/auth/v1/health origin=000 connect=403
> curl: (56) CONNECT tunnel failed, response 403
> ```
>
> The route stops at the preflight checks above until its inputs are in the record. After its exact immutable URL and eligible sample grant are verified, Route A uses the engineer-controlled preview Auth fixture and authenticator with the following evidence sequence.
>
> ## Route B DT browser request pack
>
> DT must be able to enroll `rva-r9-5-route-b@example.invalid` inside DT's own browser during the run. It must be a fresh preview-only identity with the eligible staff role, exact synthetic grant, and no shared or pre-enrolled factor. The route is unavailable until that condition is verified. A pre-enrolled engineer-only fixture can support Route A once its prerequisites land.

[Both carried Founder proof routes](https://github.com/eaglevisiondigital/revitalizedacademy/blob/0c7d8f89cff8621202975b23599f94ec99b58619/docs/health-hope-live/R9-5-AAL2-PROOF.md)

### iii · Portal password recovery

> ## App defect and fix
>
> The predecessor hardcoded the production Supabase project in the login and reset pages and hardcoded the production callback in the reset request. In an isolated preview this source would route the Auth operation or callback outside the test project. Commit `a517742fa7742a799e5714bc46164edff4f8abf1` uses the existing validated `RVA_ENV` binding and recovery URL in both pages, and wires the runtime scripts into the built reset page. Both pages decline to initialize Auth when that environment is unavailable. The success acknowledgement is the same for an accepted request on either email. The build retains its existing production mapping for the production host.
>
> The focused regression tests failed against the unmodified source and passed against the fixed source. The established staff session tests also passed.
>
> ```text
> Baseline #124: tests 4, pass 0, fail 4, BASELINE_EXIT=1
> Fixed source and staff-session regression: tests 11, pass 11, fail 0
> Local mock transport: request 1, recovery event 1, captured message 1, password update 1, fresh signed-in identity 1.
> Wrong email: approved generic acknowledgement, mock recovery events 0, captured messages 0.
> PASS built runtime scripts load on portal/index.html
> PASS built runtime scripts load on portal/password-reset.html
> {"files":395,"environment":"production","projectRef":"voalfpxiyznnqfcqcymd"}
> ```
>
> The build command generated files locally. The tests did not connect to production. No production access, changes or mail were performed.

[Corrected runtime binding and focused checks](https://github.com/eaglevisiondigital/revitalizedacademy/blob/6e9a3b0dad8c83ad4d59d12de6f6172cb4b2fc35/docs/R9-7-PORTAL-RECOVERY-EVIDENCE.md)

> The exact sequence returned:
>
> ```text
> GoTrue HTTP=200
> LOCAL fixture: invited, confirmed=false and has_password=false; generateLink(magiclink) HTTP 200; verify type=magiclink HTTP 303; confirmed=true, has_password=false.
> LOCAL exact email: POST /recover HTTP 200, user_recovery_requested=1, recovery_sent=true, Mailpit captured exactly 1 reset message.
> LOCAL recovery: GET /verify HTTP 303; callback form opened; PUT /user HTTP 200; has_password=true.
> LOCAL fresh password sign-in: POST /token?grant_type=password HTTP 200.
> LOCAL wrong email: POST /recover HTTP 200; recovery events +0, captured messages +0; same acknowledgement: If that email is on file, a reset link will be sent. Open the link to choose a new password.
> ```
>
> The wrong-email result came from the same 200 response at the Auth layer with zero new recovery events and captured messages. It reproduces no-enumeration behavior in the tested GoTrue version. The portal gives each accepted request the same acknowledgement. The evidence proves the mechanism on the corrected local candidate. The preview account and production incident require their own evidence. [Supabase Auth source](https://github.com/supabase/auth/tree/v2.177.0)

[Local provider chain and wrong-email control](https://github.com/eaglevisiondigital/revitalizedacademy/blob/6e9a3b0dad8c83ad4d59d12de6f6172cb4b2fc35/docs/R9-7-PORTAL-RECOVERY-EVIDENCE.md)

> | Requested hosted proof | Result and layer |
> | --- | --- |
> | A. Confirmed magic-link fixture without password | Unverified. Preview Auth rows for the exact fixture and control are zero. Auth Admin access and fixture provisioning were unavailable. |
> | B1. App request reached preview Auth | Unverified. Netlify document GET and preview Auth health GET stopped at proxy CONNECT 403 before origin. The available immutable candidate lacks the fix and targets the production Auth project. |
> | B2. Recovery event | Unverified. No exact-email application request ran. The opening fixture-filtered query returned zero matching Auth records. |
> | B3. Delivery or artifact | Unverified. No recovery event occurred and the preview mail transport is unknown. The recorded management error is `NotFoundException: Project not found`. |
> | B4. Recovery callback and password completion | Unverified. No hosted recovery artifact or fixed preview callback was reached. |
> | B5. Fresh password sign-in | Unverified. No hosted synthetic password was set. |
> | C. Wrong-email hosted control | Unverified. No live control request ran. Local provider behavior describes this mechanism, and the historical account attempt remains unobserved. |
>
> The [Route A and B pack](R9-7-PORTAL-RECOVERY-ROUTES.md) stages the exact connectivity candidate and the ordered steps and evidence fields. Its staging review verified zero fixtures and the candidate binding mismatch. The browser’s first boundary is the anonymous portal GET. The hosted procedure still fails the one-pass input requirement because the exact isolated deploy, confirmed fixture and preview capture path are absent or unverified.

[Hosted verdict for each link and control](https://github.com/eaglevisiondigital/revitalizedacademy/blob/6e9a3b0dad8c83ad4d59d12de6f6172cb4b2fc35/docs/R9-7-PORTAL-RECOVERY-EVIDENCE.md)

> Enter the exact email address on file in the portal and select **Forgot your password?**. Use the newest reset link to choose a password, then sign in with the same email address and new password.
>
> The tested portal source now uses the validated environment for both the reset request and password page. A wrong address can produce the same acknowledgement without generating a reset. The reported incident’s submitted address was never observed. The earlier absence of a matching recovery record supports checking the email address, and the preview end-to-end verification remains open.

[Part E fix statement](https://github.com/eaglevisiondigital/revitalizedacademy/blob/6e9a3b0dad8c83ad4d59d12de6f6172cb4b2fc35/docs/R9-7-DT-FIX-STATEMENT.md)

### iv · Health Spectrum

> Source is Justyn Oliver's November 29, 2026, 1:36 PM CT Basecamp post as quoted in the Round 9 engineer bundle. This is the founder's input for his own academy.
>
> > Also as i'm going through V3 of the roadmaps I'm realizing we need to put a much bigger emphasis on the health spectrum stage. This is definetily part of the VRs that can be a bit more standardized and can help prioritize what types of recommended steps each Vitality Roadmap needs to have to accomplish certain priorities depending on the leads current health stage.
>
> ## Part A · Verified current state
>
> The available repository baseline is GitHub `main` at `79debed92925b920f9052d9c522a796bbf929223`. The GitHub pull refs for [#117](https://github.com/eaglevisiondigital/revitalizedacademy/pull/117) at `92bba5b08dd7d108c9100b9bf742ff5a88cc2740` and [#128](https://github.com/eaglevisiondigital/revitalizedacademy/pull/128) at `5cb73e74801a5b92b67fafb5d1b5b89494a83ed5` describe Founder access and Content Library verification. They provide no V3 scoring, recommendation, or rendering change.
>
> | Element | Verified in available source | V3-specific finding |
> | --- | --- | --- |
> | Definition | The adult intake defines Peace, Impaired, Dysregulated, Chronic and Chaos as coaching framework stages in [`js/vitality55.js`](../js/vitality55.js#L75). “I'm not sure” is an intake response. The [scoring review workbook](../VITALITY-ROADMAP-FOUNDER-SCORING-WORKBOOK.md#L26) records provisional overall score bands, outstanding gates, and missing per-Driver mappings. | The exact V3 stage schema and any approved V3 mapping are unestablished. Issue #57 records that numerical scores and Spectrum remain outside its documented foundation slice. |
> | Assignment and storage | A respondent chooses `self_perceived_spectrum` on adult intake. [`capture()`](../js/vitality-resume.js#L16) stores it in the snapshot `fields` as radio rows with `checked` status. [The save/finalize migration](../supabase/migrations/20261008192530_vitality_start_delivery_reliability.sql#L140) persists the snapshot to `private.vitality_assessment_drafts`. The intake says the field is recorded separately and excluded from scoring. | No V3-specific automatic assignment rule, reviewer assignment operation, or stage storage was established. A remembered intake choice cannot establish a reviewed classification. |
> | Report surface | In the separate V2 Founder candidate, the [protected source adapter](https://github.com/eaglevisiondigital/revitalizedacademy/blob/19c07b532eb3a91b6d70dae9d9fdc768703408e2/js/vitality-roadmap-b6-adapter.cjs#L30) retains the choice as shared, unscored evidence. The [draft generator](https://github.com/eaglevisiondigital/revitalizedacademy/blob/19c07b532eb3a91b6d70dae9d9fdc768703408e2/js/vitality-roadmap-processing.cjs#L7) emits null overall and per-Driver stages. [The renderer](https://github.com/eaglevisiondigital/revitalizedacademy/blob/19c07b532eb3a91b6d70dae9d9fdc768703408e2/js/vitality-roadmap-view.js#L9) states that Spectrum stages are withheld and shows “Not scored · Stage not assigned” in Driver sections. | The November V3 Roadmap overview, Driver sections, and action-plan display could not be inspected from an exact V3 source or generated artifact. |
> | Present influence on steps | The [V2 Founder direction composer](https://github.com/eaglevisiondigital/revitalizedacademy/blob/19c07b532eb3a91b6d70dae9d9fdc768703408e2/js/vitality-roadmap-founder-direction.cjs) selects source-supported actions and orders discussion priorities using reported disruption, goal match and concerns. Two fictional runs changing only the self-perceived stage produced identical full Roadmap data and step order. | The available V3 preparation report describes preserving the parent plan. An active V3 stage-to-step input or prioritization relationship is unestablished. |
>
> ### Exact V3 source boundary
>
> [The Master checkpoint](https://github.com/eaglevisiondigital/revitalizedacademy/blob/fc6737415da36b4306afa0060a525eca2f1131ca/docs/RVA_MASTER_STATUS_2026-11-01.md) and [Issue #57's preparation record](https://github.com/eaglevisiondigital/revitalizedacademy/blob/fc6737415da36b4306afa0060a525eca2f1131ca/docs/orchestration/issue-57/REPORT.md) identify `codex/roadmap-v3-intelligence` at `cbc1a925913867dab27777bd28c3fc36c9b04b68`, with `js/vitality-roadmap-v3-intelligence.cjs`, `config/roadmap-v3/foundation.json` and `tests/roadmap-v3-intelligence.cjs`. The recorded engine is a fictional-only candidate that preserves parent narratives and plans. [The Wave 2 record](https://github.com/eaglevisiondigital/revitalizedacademy/blob/f097e207cb0e2b63331aa0c1151a9d5b2e35eedd/docs/orchestration/issue-57/wave2/REPORT.md) describes a detached educational lookup adapter and no reported push. [The separately pinned November entrypoint work](https://github.com/eaglevisiondigital/revitalizedacademy/blob/5425f09483c4964dbac5beba7a71c296f89fb8f6/docs/ALEX_R2_EXPLICIT_ENTRYPOINT_2026-10-31.md#L33) also describes V3 as a separate local candidate.
>
> ```text
> git ls-remote origin refs/heads/codex/roadmap-v3-intelligence refs/heads/codex/rva-wave2-v3-20261101 refs/tags/roadmap-v3
> [no output]
>
> git fetch --no-tags origin cbc1a925913867dab27777bd28c3fc36c9b04b68
> fatal: remote error: upload-pack: not our ref cbc1a925913867dab27777bd28c3fc36c9b04b68
>
> GitHub commit lookup
> HTTP 422 No commit found for SHA: cbc1a925913867dab27777bd28c3fc36c9b04b68
> ```
>
> The exact engine and test filenames were also absent from the workspace search. Issue #57's earlier 42 fictional checks remain historical evidence. Their code was unavailable for a Round 9 rerun. The November 29 V3 review could refer to a later local candidate. No Git SHA or generated artifact for that review was supplied in the engineer bundle.
>
> ## Part B · Standardization
>
> - Make the **current Health Spectrum stage** a more prominent, consistently defined part of the Vitality Roadmap. This follows “a much bigger emphasis” and “can be a bit more standardized.” The intake supplies existing vocabulary, and the scoring workbook supplies an existing distinction between overall and per-Driver stages. Their application to the V3 version requires confirmation. [Assessment vocabulary](../js/vitality55.js#L75) · [Founder decision J02](../VITALITY-ROADMAP-JUSTYN-DECISIONS-20261014.md#L18)
> - Prioritize the **types of recommended steps** using the lead's **current health stage** and the priorities associated with that stage. This follows “help prioritize what types of recommended steps each Vitality Roadmap needs to have” and “depending on the leads current health stage.” The existing composer demonstrates a distinction between an approved step's applicability and its order in a plan. The supplied text identifies no particular stage-to-step relationship or priority ordering. [Existing composer](https://github.com/eaglevisiondigital/revitalizedacademy/blob/19c07b532eb3a91b6d70dae9d9fdc768703408e2/js/vitality-roadmap-founder-direction.cjs)
> - The exact classification authority, display position, applicable stages, and stage-to-step table are the questions in [Questions for Justyn](r9-8-questions-for-justyn.md).
>
> ## Parts C and D · Evidence and remainder
>
> The worktree contains the definition and question list. Source verification stopped at the exact V3 revision. Applying a display change to the available V2 renderer would affect a separate candidate. An active ranking change requires both the current V3 source and the applicable stage and step rules.
>
> The following fresh local checks exercised the separately verified Founder V2 candidate at `19c07b532eb3a91b6d70dae9d9fdc768703408e2` using fictional inputs:
>
> ```text
> node --test tests/founder-coaching-voice.cjs tests/founder-direction-dom.cjs
> tests 24
> pass 24
> fail 0
>
> PASS fictional Peace and Chaos: both kept as shared source context; overall=null, 12/12 Driver stages=null; full rendered Roadmap data and recommendation order identical.
> ```
>
> Question 1 identifies the exact V3 source needed to complete Part A. Questions 2–4 govern whether and where an existing reviewed stage can be displayed. Questions 5–6 govern matching and ordering existing recommendations. There is no runtime change or hosted acceptance record.

[JUSTYN-SUPPLIED Part A current state, Part B definition, and Parts C/D evidence and remainder](https://github.com/eaglevisiondigital/revitalizedacademy/blob/dfbb83f06401362bbbf0457143622f307f540f28/docs/r9-8-health-spectrum-stage.md)

> These questions follow the founder's November 29 direction as recorded in the [Health Spectrum stage definition](r9-8-health-spectrum-stage.md). The list is for David through DT.
>
> | Order | Question | Decision it unblocks |
> | --- | --- | --- |
> | 1 | Which exact V3 source revision or safe export of the Roadmap you reviewed should engineering use, and can we use a fictional or de-identified example from that same build? | Verify the source, current stage assignment and report surface before changing V3. |
> | 2 | Should V3 retain Peace, Impaired, Dysregulated, Chronic and Chaos as the stage names and definitions already presented in the adult intake? Does this direction apply to the overall stage, per-Driver stages, or both? | Fix the stage vocabulary and model scope without creating labels or applying the overall stage to a Driver. |
> | 3 | What makes a lead's current stage authoritative for the Roadmap, and what should happen when the intake answer is “I'm not sure,” relevant information is missing, or the intake choice differs from the reviewer's assessment? | Establish the source and timing of the assigned stage and the handling of uncertain or conflicting evidence. |
> | 4 | Where in the generated Roadmap should the reader first see the current stage, and should it also appear in the action plan alongside the priorities it informs? | Place the stage consistently in the existing report structure. |
> | 5 | For each confirmed stage, which existing recommended step types should the Roadmap prioritize, and what priority is each type meant to address? | Use a founder-supplied stage-to-step mapping to select and order the existing recommendations. |
> | 6 | When a stage has no mapped step type, or its mapped priorities tie or conflict with existing goals and safety holds, which ordering or hold should the system apply? | Define fallback and tie handling for stage-based prioritization. |

[Exact question list](https://github.com/eaglevisiondigital/revitalizedacademy/blob/dfbb83f06401362bbbf0457143622f307f540f28/docs/r9-8-questions-for-justyn.md)

### v · Referral fix

> ## Preview database evidence
>
> Read-only Supabase connector queries targeted preview project `ferlxtisjxdvkjkgkqiy`. The privilege query returned `anon_can_execute: false`, `authenticated_can_execute: false` and `service_role_can_execute: true`. A count-only query matched one `@example.invalid` fixture in each of the revoked, suspended and pending states and verified that a fabricated valid-format code had zero matches. The selected fixture codes stayed inside query execution.
>
> Each negative case ran in its own `BEGIN READ ONLY` transaction with the stated local role. The SQL failing statement was the existing `public.affiliate_referral_touch(jsonb)` routine. The aggregate preview touch count was 6 before and after the negative cases.
>
> | Input | Local role | Exact error |
> | --- | --- | --- |
> | Wrong-format synthetic code | `service_role` | `22023: referral_unavailable`, routine line 9 |
> | Unknown destination | `service_role` | `22023: referral_unavailable`, routine line 9 |
> | Malformed `next_hash` | `service_role` | `22023: referral_unavailable`, routine line 9 |
> | Unexpected payload key | `service_role` | `22023: referral_unavailable`, routine line 9 |
> | Revoked preview fixture | `service_role` | `42501: referral_unavailable`, routine line 12 |
> | Suspended preview fixture | `service_role` | `42501: referral_unavailable`, routine line 12 |
> | Pending preview fixture | `service_role` | `42501: referral_unavailable`, routine line 12 |
> | Fabricated valid-format payload from an unauthorized role | `authenticated` | `42501: permission denied for function affiliate_referral_touch` |
>
> ## Visitor outcomes from the local handler
>
> Before the fix, a local invocation of the checked-in handler returned `404 {"error":"referral_unavailable"}` for each row below. The wrong-format code and unsupported destination were validated directly by the handler. The other rows injected responses for the corresponding preview database rejections. These are local visitor observations. The hosted preview never returned an origin response.
>
> The patched handler test verified `303`, empty body and no `Set-Cookie` for every row. An issued touch retains its secure, HTTP-only first-touch cookie, and an already retained touch does not receive a replacement cookie. The unchanged site, origin and deploy checks still guard all writes. The Vitality start API preserves the existing JSON response and signed proxy behavior.
>
> | Case | Patched `Location` | Server reason |
> | --- | --- | --- |
> | Wrong-format code | `/consult.html` | `invalid_code_format` |
> | Revoked fixture rejection | `/consult.html` | `rpc_role_or_authority_rejected` |
> | Suspended fixture rejection | `/health-hope-live` | `rpc_role_or_authority_rejected` |
> | Pending fixture rejection | `/` | `rpc_role_or_authority_rejected` |
> | Unsupported destination, including an external URL | `/` | `unsupported_destination` |
> | Malformed `next_hash` rejection | `/consult.html` | `rpc_payload_rejected` |
> | Unauthorized role rejected at the RPC grant | `/consult.html` | `rpc_execute_permission_denied` |
>
> The server emits `affiliate_referral_click_rejected` with the Netlify request ID, a fixed reason, a normalized destination key and the upstream status when present. The function recognizes the RPC grant error separately. The current RPC groups its internal role and membership denials under the same error and does not identify the membership state. The shared fixed reason preserves that ambiguity. Per-state classification needs a dedicated server-side result from the RPC without changing authority or exposing private state. [Netlify function request IDs](https://docs.netlify.com/build/functions/api/#requestid)

[Preview RPC categories, local before/after outcomes, and rejection logging](https://github.com/eaglevisiondigital/revitalizedacademy/blob/5b0ecdd8890f705d13afdcaf2ea6b530e7be9c35/docs/round9-r9-9-referral-evidence.md)

> The [Route A and Route B record](round9-r9-9-referral-hosted.md) covers the prepared sequence and identifies the missing inputs. There are no per-account hosted acceptance records for the eight named advocate inputs and two additional named inputs in the bundle. Both this branch and the historical candidate source omit the deployed Share Center modules. No account or generated production link was used.
>
> The release path for David's separate authorization is to put the verified referral handler bundle into the exact locked-deploy overlay when available, require preview proof, compare the full deployed artifact, and publish only that compared release. If it ships with the Office incident fix, include `affiliate-friday-referral` and `affiliate-friday-office` as the two explicit digest changes in the comparison. Preserve the other function bundles, static assets, redirects, headers and schedules. Retain the previous deploy ID and record both before and after pointers. No production traffic or release ran for R9-9. [Office release package](https://github.com/eaglevisiondigital/revitalizedacademy/blob/1028f5126143188e3a93853ceb19525df834e4f9/docs/round9-r9-1-office-release.md)

[Per-account proof status and the exact recorded production path](https://github.com/eaglevisiondigital/revitalizedacademy/blob/5b0ecdd8890f705d13afdcaf2ea6b530e7be9c35/docs/round9-r9-9-referral-evidence.md)

The cited release paragraph records this order.

1. Stage the verified referral handler in the exact locked-deploy overlay when available.
2. Require preview proof.
3. Compare the full deployed artifact. Include only the named referral digest, plus the named Office digest if the two ship together, and preserve the other deployed components.
4. Publish the exact compared release under authorization and retain the prior deploy ID and both pointer records.

The preceding numbered index follows the source paragraph quoted above. The RPC's unexpected-key case has a read-only database result. The visitor table does not name a separate browser outcome for that case. The predecessor source explicitly records zero per-account hosted acceptance records and an unavailable verbatim incident link.

[Committed referral proof routes](https://github.com/eaglevisiondigital/revitalizedacademy/blob/5b0ecdd8890f705d13afdcaf2ea6b530e7be9c35/docs/round9-r9-9-referral-hosted.md)

### vi · Social share graphics

> This branch was independently developed and tested from Round 8 Advocate Office [PR #124 at `4c780069278bd3130d33d7883a6f0f4876ea73dd`](https://github.com/eaglevisiondigital/revitalizedacademy/pull/124). That line contains the recovered Office and referral function sources from [PR #92 at `af1070f8b969960141b0183fce98e1b403f8b9b2`](https://github.com/eaglevisiondigital/revitalizedacademy/pull/92). The final draft is based on R9-9 [PR #136 at `5b0ecdd8890f705d13afdcaf2ea6b530e7be9c35`](https://github.com/eaglevisiondigital/revitalizedacademy/pull/136) because both changes edit the referral handler. The combined handler resolves one approved landing and uses it for issued, retained and rejected touches. The RPC receives its existing destination enum and the issued cookie is unchanged. Unsupported destination keys fall back to the existing website target.
>
> ## Current hosted audit
>
> On November 29, 2026, each of the nine public destination/page URLs in the table below was fetched with `facebookexternalhit/1.1` and `Twitterbot/1.0`. Separate probes used the isolated Health & Hope URL and the verified Round 8 preview host for the planned product and feature routes. All 24 HTML requests and 22 independent fetches of the planned isolated PNG URLs returned:
>
> ```text
> curl: (56) CONNECT tunnel failed, response 403
> origin=000 connect=403 content_type=
> curl_exit=56
> ```
>
> No origin HTML, metadata, image bytes, or crawler card could be read from those requests. Hosted baseline tags remain unestablished on all these pages. In the tracked baseline HTML for the nine public page routes, the six requested tags were absent. The base tree lacks `health-hope-live.html`; the Health & Hope source comparison uses [`codex/health-hope-live` at `42bfbd0cbd95b28ea5d27c17b3aecaf9fa99c8f9`](https://github.com/eaglevisiondigital/revitalizedacademy/blob/42bfbd0cbd95b28ea5d27c17b3aecaf9fa99c8f9/health-hope-live.html), which had its regular description and canonical link. The locked API-uploaded runtime HTML has no tracked Git source. Treat the source findings as independent from hosted behavior.
>
> ## Candidate behavior and catalog
>
> - [Share item catalog](../config/social-share.json) uses explicit public paths, approved raster assets and the approved wordmark. The [build template](../scripts/build-social-share.cjs) uses the Health & Hope dark green, cream and gold values, the approved `revitalized-logo-dark-approved-v69.png`, and “Live Longer. Live Better.” The Roadmap image uses the original published sample's embedded WebP. The approved founders PNG replaced a checked-in approved JPEG that the decoder rejected. Entries without item art use their own title and approved logo treatment.
> - The build produces one reusable PNG per item. Link issuance selects the item and creates its personal share HTML URL and card reference automatically. Any newly approved public item added to the catalog receives its own card at build time. PNGs are stable per item and shared between personal links. Generating a different referral does not rerender image bytes.
> - The preview catalog inspection confirmed `links.issue` accepts `destination_path` and recognizes `/`, `/health-hope-live` and `/consult.html`. The validated response carries `referral_code`, `destination_path` and `url`. The [Office handler](../netlify/functions/affiliate-friday-office.mjs) supports those existing calls and an additive `share_item` field for approved public items. The current link-issue caller receives the personal share page in its existing `url` field, plus the card and direct referral URL. Database authorization and attribution still run through the existing RPCs.
> - [The public share function](../netlify/functions/social-share.mjs) serves full HTML metadata before scripts, with an ordinary same-origin link for navigation. Personal links preserve their validated code in `og:url` and the canonical URL and use `private, no-store`. The image URL stays the same for all advocates sharing that item. Browsers follow the continuation through R9-9's `/r/` touch route. The metadata request itself does not record a touch. No caller-supplied destination URLs or image URLs are accepted.
> - Eight tracked direct source pages get their metadata in the publish build. [The narrow Health & Hope edge handler](../netlify/edge-functions/health-hope-social.ts) adds tags to the existing HTML response while preserving the deployed page body. It needs the real Health & Hope site artifact and generated assets during staged deployment. The current frozen isolated upload has neither the added middleware nor the generated cards verified.
> - The recovered repository does not contain the actual Share Center client bundle or a definitive live list of all items the advocates share. Existing three destination calls have matching candidate cards through their existing API. Product and feature issuance works from the authenticated API. The live Share Center picker for additional items remains unverified.
> - The catalog includes the public Holistic Foundations membership and Longevity Matrix feature. An approved public course landing URL/artwork, a published public product path for gated or private products, and a complete list of additional approved public shares are unestablished. No private course player, payment or roadmap-resume page is exposed by this candidate.
>
> ## Crawler evidence on the candidate
>
> The local loopback test served the built files, invoked the candidate share function, and ran the Health & Hope edge handler against the historical public HTML. It made 40 HTML GETs across 20 route cases, followed by 40 image GETs. Both crawler user agents got the same six requested tags, HTTP `200` `text/html` for HTML, and HTTP `200` `image/png` at `1200×630` for the image. No JavaScript was executed. The table transcribes the anonymous direct-page cases and the two item-only share routes. All 11 also passed the personal share route with a synthetic code. The origin below is the configured isolated preview origin in local execution, not a live response.
>
> | Route and item | `og:title` | `og:description` | `og:url` | `og:image` | `og:type` · `twitter:card` |
> | --- | --- | --- | --- | --- | --- |
> | `/` | `ReVitalized Academy` | `Get a clearer picture of your health with personalized longevity coaching, education, and practical support.` | `https://rva-affiliate-friday-20261124.netlify.app/` | `https://rva-affiliate-friday-20261124.netlify.app/assets/social-share/website.png` | `website · summary_large_image` |
> | `/health-hope-live` | `Health & Hope Live \| ReVitalized Academy` | `Real stories, practical insights, and fresh encouragement. Join the free live conversation on Thursdays.` | `https://rva-affiliate-friday-20261124.netlify.app/health-hope-live` | `https://rva-affiliate-friday-20261124.netlify.app/assets/social-share/health-hope-live.png` | `website · summary_large_image` |
> | `/consult.html` | `Free Vitality Roadmap \| ReVitalized Academy` | `Start your free assessment to understand your health across the 12 Drivers of Health.` | `https://rva-affiliate-friday-20261124.netlify.app/consult.html` | `https://rva-affiliate-friday-20261124.netlify.app/assets/social-share/vitality-roadmap.png` | `website · summary_large_image` |
> | `/founders.html` | `Our Founders \| ReVitalized Academy` | `Meet the founders of ReVitalized Academy and learn what led them to longevity-focused health coaching.` | `https://rva-affiliate-friday-20261124.netlify.app/founders.html` | `https://rva-affiliate-friday-20261124.netlify.app/assets/social-share/founders.png` | `website · summary_large_image` |
> | `/families.html` | `Family Health \| ReVitalized Academy` | `Explore healthier habits, a family longevity roadmap, and support for kids, teens, parents, and grandparents.` | `https://rva-affiliate-friday-20261124.netlify.app/families.html` | `https://rva-affiliate-friday-20261124.netlify.app/assets/social-share/family-health.png` | `website · summary_large_image` |
> | `/stories.html` | `Client Stories \| ReVitalized Academy` | `Hear ReVitalized Academy clients describe their experiences with personalized health coaching.` | `https://rva-affiliate-friday-20261124.netlify.app/stories.html` | `https://rva-affiliate-friday-20261124.netlify.app/assets/social-share/client-stories.png` | `website · summary_large_image` |
> | `/free-help.html` | `Free Help & Resources \| ReVitalized Academy` | `Find videos, articles, podcasts, and practical education to help you better understand your health.` | `https://rva-affiliate-friday-20261124.netlify.app/free-help.html` | `https://rva-affiliate-friday-20261124.netlify.app/assets/social-share/free-help.png` | `website · summary_large_image` |
> | `/plans.html` | `Coaching Programs \| ReVitalized Academy` | `Compare ReVitalized Academy programs to find the kind of support that fits your needs.` | `https://rva-affiliate-friday-20261124.netlify.app/plans.html` | `https://rva-affiliate-friday-20261124.netlify.app/assets/social-share/programs.png` | `website · summary_large_image` |
> | `/enroll.html` | `Start Your Journey \| ReVitalized Academy` | `Explore your first step with ReVitalized Academy and choose the kind of support you want.` | `https://rva-affiliate-friday-20261124.netlify.app/enroll.html` | `https://rva-affiliate-friday-20261124.netlify.app/assets/social-share/start-your-journey.png` | `website · summary_large_image` |
> | `/share/longevity-matrix?ref=RVA-0000000000` | `The ReVitalized Longevity Matrix \| ReVitalized Academy` | `Explore the four focus areas of the ReVitalized Longevity Matrix.` | `https://rva-affiliate-friday-20261124.netlify.app/share/longevity-matrix?ref=RVA-0000000000` | `https://rva-affiliate-friday-20261124.netlify.app/assets/social-share/longevity-matrix.png` | `website · summary_large_image` |
> | `/share/holistic-foundations?ref=RVA-0000000000` | `Holistic Foundations \| ReVitalized Academy` | `A self-paced ReVitalized Academy membership with education, tools, and family access.` | `https://rva-affiliate-friday-20261124.netlify.app/share/holistic-foundations?ref=RVA-0000000000` | `https://rva-affiliate-friday-20261124.netlify.app/assets/social-share/holistic-foundations.png` | `website · summary_large_image` |

[Exact crawler audit, metadata implementation and 11-item image inventory](https://github.com/eaglevisiondigital/revitalizedacademy/blob/c9fa02112070b38b4cade245a14815a2bca990d6/docs/round9-r9-10-social-share.md)

> The combined local tests ran with:
>
> ```sh
> DEPLOY_PRIME_URL=https://rva-affiliate-friday-20261124.netlify.app npm run build:production-vitality
> node --test tests/social-share.test.mjs tests/affiliate-friday-office.test.mjs tests/affiliate-friday-referral.test.mjs
> ```
>
> ```text
> "files":407
> "socialCards":11
> ✔ both crawler agents receive complete, distinct server HTML for every catalog item
> ✔ personal share canonical and cache behavior keep consecutive referrals distinct
> ✔ build emits distinct 1200x630 PNGs and injects HTML tags in published pages
> ✔ Health & Hope overlay replaces stale metadata and preserves registration markup
> ✔ ordinary Share Center issuance returns item card while preserving backend RPC inputs
> ✔ issued, retained and rejected referrals use the same allowlisted item landing
> tests 35
> pass 35
> fail 0
> ```
>
> The combined routing check exercises `/plans.html#holistic-foundations` with an issued cookie, with retained attribution, and with an upstream denial. Each case returns 303 to that anchored page. The denial has no cookie, and an unrecognized destination redirects to `/` without reaching the touch RPC. The destination anchors and nonblank sample artwork were also checked.

[Local test output and the verified generic website fallback](https://github.com/eaglevisiondigital/revitalizedacademy/blob/c9fa02112070b38b4cade245a14815a2bca990d6/docs/round9-r9-10-social-share.md)

```text
Social share hosted crawler verification; R9-10; origin HTML and image requests stopped at proxy CONNECT 403 and no immutable preview with the new functions and PNGs is verified
Full Health & Hope live-page metadata and Share Center item selection; R9-10; frozen site upload and live client bundle are missing from the repository source, so its edge binding and expanded item picking require a compatible isolated deploy and client source
Public course and additional item cards; R9-10; a verified approved public course route and the complete additional shared-item catalog are unavailable
```

[Candidate and audit remainders with recorded owners](https://github.com/eaglevisiondigital/revitalizedacademy/blob/c9fa02112070b38b4cade245a14815a2bca990d6/docs/round9-r9-10-social-share.md)

The audit names R9-10 for the three remainder rows. The generic website behavior is the explicitly documented unsupported-destination case. The approved public course and complete additional-item catalog are named as unestablished.

### vii · GitHub pull request map

Each actual head matched across connected PR metadata, the advertised PR head ref and the advertised branch ref. Each metadata record returned open and draft. The ten heads and line assignments agree with the Round 9 finish map.

| Pull request | Handoff | GitHub head branch | GitHub verified SHA |
| --- | --- | --- | --- |
| [#129](https://github.com/eaglevisiondigital/revitalizedacademy/pull/129) | R9-6 | `rva-round9-r9-6` | `5060f1901f3398a94e1c7ada8c00dc1a9df435aa` |
| [#130](https://github.com/eaglevisiondigital/revitalizedacademy/pull/130) | R9-4 | `rva-round9-r9-4` | `2d6aed838ed49d7d9ffdd7c8418029738319c984` |
| [#131](https://github.com/eaglevisiondigital/revitalizedacademy/pull/131) | R9-1 | `rva-round9-r9-1` | `a1cfab8d0afcacf5270ee70d078bcdc62e78c643` |
| [#132](https://github.com/eaglevisiondigital/revitalizedacademy/pull/132) | R9-3 | `rva-round9-r9-3` | `f35575ace543343bca22c869c1fb42719b3be2de` |
| [#133](https://github.com/eaglevisiondigital/revitalizedacademy/pull/133) | R9-2 | `rva-round9-r9-2` | `1e744e5946998b56327b48d064551c2d2e83558e` |
| [#134](https://github.com/eaglevisiondigital/revitalizedacademy/pull/134) | R9-5 | `codex/rva-round9-r9-5` | `0c7d8f89cff8621202975b23599f94ec99b58619` |
| [#135](https://github.com/eaglevisiondigital/revitalizedacademy/pull/135) | R9-8 | `rva-round9-r9-8` | `dfbb83f06401362bbbf0457143622f307f540f28` |
| [#136](https://github.com/eaglevisiondigital/revitalizedacademy/pull/136) | R9-9 | `rva-round9-r9-9` | `5b0ecdd8890f705d13afdcaf2ea6b530e7be9c35` |
| [#137](https://github.com/eaglevisiondigital/revitalizedacademy/pull/137) | R9-7 | `rva-round9-r9-7` | `6e9a3b0dad8c83ad4d59d12de6f6172cb4b2fc35` |
| [#138](https://github.com/eaglevisiondigital/revitalizedacademy/pull/138) | R9-10 | `rva-round9-r9-10` | `c9fa02112070b38b4cade245a14815a2bca990d6` |

### viii · Carried lines

#### Preview fixtures and portal migration

> GitHub advertised `codex/rva-client-migration-20261128` and open draft [PR #81](https://github.com/eaglevisiondigital/revitalizedacademy/pull/81) at `5016efd66f064ad8b1610a205ee75e5563233aec`. Netlify independently reported state Ready, context Deploy Preview, review 81, commit `5016efd66f064ad8b1610a205ee75e5563233aec`, `published_at=null` and `available_functions=[]` for `6b0c1db9d084eddf86eb6790`. It serves the [immutable URL](https://6b0c1db9d084eddf86eb6790--revitalizedacademy.netlify.app/portal/) and [review alias](https://deploy-preview-81--revitalizedacademy.netlify.app/portal/). The frozen source defaults to Supabase project `bvooallokgfktssadsrv`. The separately approved host `6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app` is ready Office-recovery Deploy Preview #92 at `af1070f8b969960141b0183fce98e1b403f8b9b2`.
>
> ## Preview fixtures
>
> The [fixture SQL](RVA_ROUND9_R9-2_FIXTURE_READBACK.sql) ran against connector project `ferlxtisjxdvkjkgkqiy`. It returned `auth_matches=0`, `confirmed=null` and `verified_totp_users=0` for every alias. The supported management lookup returned `NotFoundException: Project not found`. The preview Auth health GET returned `curl_exit=56 origin_http=000 connect_http=403` and no preview Admin credential is bound in this environment. The next blocked stage for each alias is confirmed synthetic account creation through the supported preview Auth Admin path. It requires access to that project through Auth Admin and an operator credential binding. The exact post-create readback remains below.
>
> | Fixture identifier | Auth matches | Configuration still to verify |
> | --- | ---: | --- |
> | `rva-r4-2-staff@example.invalid` | 0 | Active Staff role, signed applicable agreements, Staff workspace, Programs and Content Library grants, live AAL1 session. |
> | `rva-r4-2-advocate@example.invalid` | 0 | Active Health Advocate and applicable agreement, linked approved profile, active Office grant and workspace membership, live AAL1 session. |
> | `rva-r4-2-client@example.invalid` | 0 | Active Client workspace membership and paid-access eligibility on the synthetic fixture, live AAL1 session, active enrollment in **R4-2 Preview Course** with published **R4-2 Preview Lesson** and approved sample video. |
> | `rva-r4-2-multi@example.invalid` | 0 | One Auth identity with active Staff, Health Advocate and Client roles and grants, all three workspace memberships, live AAL1 session and all three named My Work tasks. |
> | `rva-r4-2-mfa@example.invalid` | 0 | Active Staff workspace, promised sample Roadmap grant, private synthetic TOTP enrollment and verified factor, normal challenge yielding live AAL2 with a redacted assurance readback. |
> | `rva-r4-office-incident@example.invalid` | 0 | Active Health Advocate workspace with linked profile and contact, signed NDA and applicable policy, approved role and permissions, active Office grant, live AAL1 session. |
> | `rva-r4-office-control@example.invalid` | 0 | Active Health Advocate workspace and Office grant with live AAL1, plus documented passing-cohort grant, agreement, permissions and cohort distinction supplied as synthetic configuration. That distinction remains unestablished. |
>
> The readback returned `lesson_workspace_relation=false`, `lesson_workspace_routine=false`, `sample_course_matches=0`, and `holistic_clarity_matches=0`. It confirmed `office_operation_rpc=true` and `office_membership_relation=true`. Those two database definitions exist independently of the frozen Netlify deployment's empty Functions inventory. With zero relevant Auth IDs, no enrollments, task ownership or Office grant configuration could be assigned and read back. The control fixture derives from the documented pattern only. Its prior Office record leaves the distinguishing configuration unestablished. [Round 8 Office evidence at PR #124](https://github.com/eaglevisiondigital/revitalizedacademy/blob/4c780069278bd3130d33d7883a6f0f4876ea73dd/docs/round8-r8-1-office-evidence.md)
>
> ## Route staging and hosted results
>
> The [Route A procedure](RVA_ROUND9_R9-2_ROUTE_A.md) and [Route B DT procedure](RVA_ROUND9_R9-2_ROUTE_B.md) share the [nine exact cases](RVA_ROUND9_R9-2_PORTAL_CASES.md). The dry run checked shell syntax and the exact local commit object; it prepared the immutable and alias entry and runtime checks, the approved Office host and preview Auth. Its last line and the first live probe result were:
>
> ```text
> STOP before first HTTPS GET https://6b0c1db9d084eddf86eb6790--revitalizedacademy.netlify.app/portal/
> curl: (56) CONNECT tunnel failed, response 403
> GET https://6b0c1db9d084eddf86eb6790--revitalizedacademy.netlify.app/portal/ curl_exit=56 origin_http=000 connect_http=403
> Network preflight failed. No hosted browser case was reached.
> ```
>
> All seven GETs returned the same transport result. The approved Office host was among them. The nine portal cases each ended NOT REACHED at the first HTTPS boundary, before sign-in. Even with transport enabled, the existing deploy cannot be used with the named fixtures until candidate binding, functions, identities and data are verified. Both packs therefore remain below the one-pass standard.
>
> ## Migration branch and course-player scope
>
> At `5016efd66f064ad8b1610a205ee75e5563233aec`, the course shell and authenticated generic workspace are present in `member/course-workspace.js` and `20261129015432_member_lesson_workspace.sql`. Nutrition is present in the member nutrition module and backend diary regressions. Habits use the existing member check-in RPC and idempotency tests. Client file uploads and messaging have member UI, Edge handlers and targeted persistence/attachment regressions. The tracked migration source has no authored Holistic Clarity Module 1 lesson draft. R9-3 owns the original curriculum, import ordering and Module 1-specific render. R9-2 covers only generic enrolled lesson navigation, desktop 1440×900 player on the left, mobile 390×844 player above, fixed geometry while information, Lesson Q&A and Personal notes scroll, and conversion of the lesson's YouTube link to an embedded video.
>
> The newer R9-2 candidate inherits the R7-2 top-level Content Library and Programs shortcut. Its opted-in preview build now accepts the matching Netlify immutable permalink alongside the PR alias, preserving the exact alias for callbacks. Mismatched deploy IDs, unrelated origins and wrong project bindings fail local validation. The source change does not advance the immutable PR #81 deploy. Publishing a new isolated review candidate also needs the preview-context public key and Office runtime, with matching backend schema and exact origin bindings.
>
> Local regression output for the current migration SHA and the separately identified R9-2 build follows.
>
> ```text
> 81 JavaScript files pass syntax checks.
> Full frontend: tests 537, pass 510, fail 0, skipped 27
> Targeted frontend: tests 71, pass 71, fail 0
> R9-2 environment and Content Library: tests 31, pass 31, fail 0
> Review artifact: { files: 321, environment: 'staging' }
> Review alias and immutable permalink: projectRef=ferlxtisjxdvkjkgkqiy paymentMode=synthetic
> Restored live baseline + forward migrations into an empty local database.
> Database: tests 242, pass 242, fail 0
> Staging bootstrap: tests 8, pass 8, fail 0
> Frozen Vitality Resume Edge subset: ok | 18 passed | 0 failed
> Frozen Edge suite: error: JSR package manifest for '@supabase/functions-js' failed to load.
>     at supabase/functions/staff-agreement-sign/handler.ts:3:8
> JSR GET: CONNECT tunnel failed, response 403
> ```
>
> GitHub returned an empty Actions workflow list for `5016efd66f064ad8b1610a205ee75e5563233aec`. Its combined status reports only `netlify/revitalizedacademy/deploy-preview: success`. The prior owner record associates passing regression gate #402 with `3f4b112e5a91a2129394333128c47a9dd9516ded`, not the current SHA. No current GitHub green backend gate was verified.

[R9-2 fixture and migration identity record](https://github.com/eaglevisiondigital/revitalizedacademy/blob/1e744e5946998b56327b48d064551c2d2e83558e/docs/RVA_ROUND9_R9-2_EVIDENCE.md)

The branch again advertised `5016efd66f064ad8b1610a205ee75e5563233aec` during Round 10. The R9-2 record confirms both the missing synthetic Auth rows and the divergent frozen preview project. The separate password-recovery, V3 and referral records above establish the scope of those respective interim findings.

[GitHub migration branch](https://github.com/eaglevisiondigital/revitalizedacademy/tree/codex/rva-client-migration-20261128)

#### Holistic Clarity

> ## Build, transport and population
>
> The Round 9 implementation and proof input is `780f436c0e1884aab95836e3a4eab28986b95178`. The [transport and population pack](HOLISTIC_CLARITY_R9_TRANSPORT_AND_POPULATION.md) updates the exact intake and output contract. The player source stays byte-identical on the three tracked paths `member/index.html`, `member/course-workspace.js` and `member/course-workspace.css` between the Round 9 input and historical deploy `5016efd66f064ad8b1610a205ee75e5563233aec` (`git diff --exit-code` returned 0). The local synthetic player flow opens, saves and restores a lesson at 390 px and 1440 px, and the player unit tests verify privacy-enhanced YouTube URL construction.
>
> The CSV-to-inventory check and original population command returned the following output.
>
> ```text
> PASS ledger matches all 44 pinned source IDs, filenames, positions, states and retrieval URLs
> Ledger: {'content-not-in-repo': 44}
> Destination: {'Pending original lesson or resource mapping': 43, 'Welcome To Holistic Clarity (source lesson heading; module position pending)': 1}
> Slot 39: 10454240767 M.O.M.E.N.T.U.M._Plan_Builder_Worksheet_MK3_Fillable.pdf
> Missing 44-record source manifest: /workspace/work/r9-3/.staging-private/holistic-clarity/manifest.json
> ```
>
> The committed list alone identifies all originals for retrieval. The original course outline and resource placements still supply all exact lesson coordinates and 43 destination titles. The workspace attachment and shared transfer directory contained no original archive or manifest. No row changed state and no original Module 1 lesson was available to build or verify. The 44-record ledger was retained. Images were accounted for by filename and count only.
>
> The actual population entry point at `780f436c0e1884aab95836e3a4eab28986b95178` stages and publishes with the same code in its dry run and supplied mode. Its outputs preserve source IDs and URLs, order, titles, authored content, recording links and resource placement. The completed synthetic run produced:
>
> ```text
> PASS rejects missing resource destination without leaving partial drafts
> PASS rejects incorrect source ID for a pinned inventory position
> PASS rejects mismatched original file checksum
> PASS preserves lesson order, authored questions, written content, recording URLs and resource placement
> PASS 44/44 synthetic records populated: 3 complete-draft rows, 41 structured-draft rows, 44 ledger and evidence rows
> PASS retry protects the existing draft and acceptance record
> ```
>
> The only input the Holistic Clarity transport and local population line still needs is the transported content itself, arriving through DT. That is a supply state, not a register blocker.
>
> ## Hosted proof
>
> The [engineer procedure](HOLISTIC_CLARITY_R9_ROUTE_A.md) and [DT browser procedure](HOLISTIC_CLARITY_R9_ROUTE_B.md) identify the historical player candidate, exact fixture alias, dimensions, ordered render checks and screenshot evidence. Netlify readback confirmed `state=ready`, `context=deploy-preview`, `review_id=81`, `commit_ref=5016efd66f064ad8b1610a205ee75e5563233aec`, site `ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06` and deploy `6b0c1db9d084eddf86eb6790`. Its source configuration specifies `https://bvooallokgfktssadsrv.supabase.co`. Allowlisted-host candidate `6b0c1f0ebd18819b88c1e767` is the separate PR #92 Office recovery preview at `af1070f8b969960141b0183fce98e1b403f8b9b2`. A preview-only authenticated run requires the verified binding to `ferlxtisjxdvkjkgkqiy`.
>
> Round 9 scoped SQL readback on `ferlxtisjxdvkjkgkqiy`, obtained in R9-2, returned 0 matching Auth rows for `rva-r4-2-client@example.invalid`, 0 matching Holistic Clarity or `R4-2 Preview Course` rows and 0 public lesson workspace routines. No matching isolated deploy, original Module 1 content or active enrollment was verified. Both hosted packs remain short of the one-pass standard.
>
> Route A was mechanically executed through its local preflight and into step 2, the first HTTPS GET of the immutable candidate `/member/`. The quoted focused tests, build, candidate readiness and boundary were:
>
> ```text
> ✔ authenticated course opens, saves and reopens at 390px
> ✔ authenticated course opens, saves and reopens at 1440px
> ℹ tests 14
> ℹ pass 14
> ℹ fail 0
> { files: 321, environment: 'local' }
> 82 JavaScript files pass syntax checks.
> READY https://6b0c1db9d084eddf86eb6790--revitalizedacademy.netlify.app/member/
> PREFLIGHT_EXIT 0
> CONNECT=403 HTTP=000 URL=https://6b0c1db9d084eddf86eb6790--revitalizedacademy.netlify.app/member/
> curl: (56) CONNECT tunnel failed, response 403
> BOUNDARY_EXIT 56
> ```
>
> The two comparison probes returned the same result.
>
> ```text
> CONNECT=403 HTTP=000 URL=https://6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app/member/
> CONNECT=403 HTTP=000 URL=https://deploy-preview-81--revitalizedacademy.netlify.app/member/
> ```
>
> Route B’s local staging reviewed the same exact candidate and fixture against provider metadata and fresh SQL readback. Its first boundary is the browser’s initial anonymous GET of the same candidate. An authenticated DT browser run has not been observed. No hosted rendering or changes to Netlify, Supabase or production occurred.

[Ledger, transport, population, and Module 1 proof records](https://github.com/eaglevisiondigital/revitalizedacademy/blob/f35575ace543343bca22c869c1fb42719b3be2de/docs/HOLISTIC_CLARITY_R9_EVIDENCE.md)

[Committed transport and population pack](https://github.com/eaglevisiondigital/revitalizedacademy/blob/f35575ace543343bca22c869c1fb42719b3be2de/docs/HOLISTIC_CLARITY_R9_TRANSPORT_AND_POPULATION.md)

#### Workspace Switch

> ## Local closure
>
> The documentation-only pack at `e9cc13c0445e5d20c989db897ce2f2048d380cf7` retains identical runtime bytes to `dcb24cf58d143264c666c551555d28f3233f3a73` for `portal/index.html` and `portal/portal.js`. The scoped `git diff --quiet` returned 0. The reconstructed patch hash was `2a8b85f75081929548104184ea37f04b46f5c7dd7f5b2a7ad6519181d954336f`.
>
> ```text
> npm run test:session
> workspace switch shows active client access and clears it on account change
> staff with inactive client access sees no additional workspace links
> same-user token renewal rechecks workspace grants
> verified Office link is cleared on non-renewing session changes
> a pending Office verification cannot restore the link after a non-renewing change
> tests 13
> pass 13
> fail 0
>
> RVA_BROWSER=chromium npm run test:session:browser
> chromium production staff session restore: passed
> Exact-built production session checks: 20 passed
> ```
>
> The unit suite verifies menu visibility and state clearing against synthetic account roles and session transitions. Playwright 1.57.0 and system Chromium ran the exact-built browser suite. Round 9 reproduced all 33 checks documented in the [Round 7 record](r7-4-switch-release.md). The bundle's stated 38/38 exceeds that record by five checks with no identified command or output. Two separate Chromium layout exercises using the built styles and representative long authenticator controls passed:
>
> ```text
> PASS viewport=390 auth-view and account-modal synthetic buttons fit their cards
> PASS viewport=1440 auth-view and account-modal synthetic buttons fit their cards
> ```
>
> The two exercises cover the wrapping change in `portal/index.html`. Hosted MFA completion and actual screen layout remain part of the independent acceptance.
>
> Separate local builds of the Switch and main `79debed92925b920f9052d9c522a796bbf929223` returned the same build count. Comparing digests and exercising the release comparator with local output, recorded frozen deployment metadata and synthetic candidate/rule inputs produced:
>
> ```text
> {"files":395,"environment":"production","projectRef":"voalfpxiyznnqfcqcymd"}
> {"publicFileCounts":[395,395],"changed":["portal/index.html","portal/portal.js"]}
> {"result":"PASS","publicFileCounts":[395,395],"changed":["portal/index.html","portal/portal.js"],"failures":[]}
> {"result":"FAIL","exitCode":1,"failures":["changed public paths","disallowed public change:index.html"]}
> ```
>
> The last line is a deliberate extra public-file change. These are local build and comparator results. Hosted inventory parity requires authoritative deploy exports.
>
> ## Hosted proof
>
> The opening read-only status reported current and enforced restricted policy, `allowed_hosts=[]` and `presets=["package_managers"]`. The named environment remedy covers a different host from the historical Switch alias. The [Route A](r9-4-switch-route-a.md) and [Route B](r9-4-switch-route-b.md) refresh binds the procedure to the tested runtime and identifies the intended host and all four planned inputs.
>
> ```text
> $ test -s docs/r9-4-switch-route-b.md && bash scripts/check-r7-4-switch-preview.sh --dry-run
> PASS switch_source=dcb24cf58d143264c666c551555d28f3233f3a73 pack_head=e9cc13c0445e5d20c989db897ce2f2048d380cf7 patch_sha256=2a8b85f75081929548104184ea37f04b46f5c7dd7f5b2a7ad6519181d954336f
> BOUNDARY first HTTPS request: curl --max-time 15 https://r4-workspace-switch--revitalizedacademy.netlify.app/portal/
> DRY RUN stopped before HTTP. No deploy or fixture verification performed.
>
> $ bash scripts/check-r7-4-switch-preview.sh
> probe_utc=2026-11-30T01:14:06Z
> curl: (56) CONNECT tunnel failed, response 403
> curl_exit=56 response=000 https://r4-workspace-switch--revitalizedacademy.netlify.app/portal/
> ```
>
> The historical PR #104 preview returned `origin=000 proxy=403`. The five latest ready Netlify results were Office function recovery, staff invoicing, Content Library knowledge base, staff referrals and availability. That bounded lookup did not establish a ready immutable Switch deploy with all three surfaces bound to `ferlxtisjxdvkjkgkqiy`. The Office recovery deploy is a distinct Git source and feature set.
>
> A read-only Supabase query for the four exact synthetic aliases on preview `ferlxtisjxdvkjkgkqiy` returned:
>
> ```text
> rva-r4-2-advocate@example.invalid auth_exists=false
> rva-r4-2-mfa@example.invalid auth_exists=false
> rva-r4-2-multi@example.invalid auth_exists=false
> rva-r4-2-staff@example.invalid auth_exists=false
> ```
>
> The supported Auth Admin origin returned `origin=000 proxy=403`, and the shell has no bound Supabase Auth Admin credential. The read-only connector path verified absence. No synthetic account was created or used. Both packs lack verified candidate and fixture inputs, so neither satisfies the one-pass standard. No hosted sign-in or acceptance case ran.
>
> ## Production release state
>
> The [ordered release package](r9-4-switch-release.md) preserves the exact patch, comparison command, run order and rollback procedure. Netlify project and deploy readbacks returned:
>
> ```text
> project=ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06 current=6b08f18e7db6bef5873e5d1e state=ready
> context=production locked=true published_at=2026-11-27T03:02:06.229Z commit_ref=null has_source_zip=false
> primary=https://revitalizedacademy.com returned_deploy_url=https://main--revitalizedacademy.netlify.app
> functions=15 routes=19 schedules=3 redirects=7 headers=23 edge_rules=0
> ```
>
> The current production deploy is the rollback reference. Its `/api/v1/deploys/6b08f18e7db6bef5873e5d1e/files` request returned `origin=000 proxy=403`. The connector supplied deploy metadata and aggregate counts. It exposed neither the full deployed byte inventory and effective rule arrays nor a candidate upload operation. The current deployment has no source ZIP or Git commit reference. The complete original source, frozen and candidate files and rules, and hosted preview proof remain separate release inputs. No production publish was attempted.

[Build, dry run, hosted proof and publish-package state](https://github.com/eaglevisiondigital/revitalizedacademy/blob/2d6aed838ed49d7d9ffdd7c8418029738319c984/docs/r9-4-switch-evidence.md)

[Route A](https://github.com/eaglevisiondigital/revitalizedacademy/blob/2d6aed838ed49d7d9ffdd7c8418029738319c984/docs/r9-4-switch-route-a.md) · [Route B](https://github.com/eaglevisiondigital/revitalizedacademy/blob/2d6aed838ed49d7d9ffdd7c8418029738319c984/docs/r9-4-switch-route-b.md) · [Release order](https://github.com/eaglevisiondigital/revitalizedacademy/blob/2d6aed838ed49d7d9ffdd7c8418029738319c984/docs/r9-4-switch-release.md)

#### Health & Hope Live item 4

> Before is “Choose an upcoming session.”, as supplied in Round 3. After is “Register for the next Thursday session.” PR #96 explicitly flagged the after line as a reconstruction from the next-Thursday-only picker. The historical tracked page used “Choose an upcoming session and join us for free. You’re welcome to register again each week.” The canonical overlay changes the exact earlier short sentence once in exported `health-hope-live.html` and leaves `js/health-hope-live.js` byte for byte. Both the handoff checkout and PR #96 returned SHA-256 `abc973919b9c109e36fa81a314c7500f1c8bf728434a97da2df4c655cfa31426` for that utility. [Canonical wording and overlay](../HEALTH_HOPE_LIVE_H14_RELEASE_PREPARATION.md) · [Round 8 pack](R8-6-DT-REQUEST-PACK.md) · [Round 8 register](R8-FINAL-BLOCKER-REGISTER.md)
>
> ## Executed preview publish and render boundaries
>
> On November 29, 2026, around 7:12 PM CT, managed environment status reported `observations_current=true`, restricted mode enforced at revision `1`, `allowed_hosts=[]`, and preset `package_managers`. Authenticated project lookup returned `current` deploy `6b09d8ee8167d47c76e6a66b`, state `ready`, on isolated project `a50104d8-243f-425a-a096-257ed1aca170`. Its deploy detail returned `deploy_source=api`, `commit_ref=null`, `branch=null`, `build_id=null`, `has_source_zip=false`. The summary reported “2 redirect rules processed”, “1 header rule processed”, “3 functions deployed” and “No edge functions deployed”. The three function entries have 11 routes in total and `function_schedules=[]`. The approved preview project is `ferlxtisjxdvkjkgkqiy`; effective configuration readback was unestablished. [Isolated deploy](https://app.netlify.com/projects/rva-affiliate-friday-20261124/deploys/6b09d8ee8167d47c76e6a66b)
>
> The engineer-side publish pipeline reached its first network prerequisite, GET `https://api.netlify.com/api/v1/sites/a50104d8-243f-425a-a096-257ed1aca170/files`. The independent render probe attempted GET `https://rva-affiliate-friday-20261124.netlify.app/health-hope-live#register`. Both emitted:
>
> ```text
> curl: (56) CONNECT tunnel failed, response 403
> origin=000 connect=403
> curl_exit=56
> ```
>
> Shell credential presence check returned `NETLIFY_AUTH_TOKEN=unset`. The Netlify connector read project and deploy metadata. Its exposed deploy operations cover metadata reads, with no authenticated manifest export, draft upload or publish operation. The hosted render request uses the isolated host listed in the bundle's supply note. The manifest export additionally needs approved connectivity to `api.netlify.com` and authenticated Netlify access for that isolated project. The publish attempt stopped before baseline file export and no candidate upload, alias update or rendered check executed. The adapter's metadata read established baseline identity and aggregate rule counts. The individual deployed file and rule bytes, live preview data wiring, and the new candidate's ID remain unverified.
>
> ## Local staging results
>
> `node --check docs/health-hope-live-h14/stage-registration-copy.cjs` exited 0. The fixture run exercised the overlay, a synthetic registration DOM and a fixture file-digest comparison up to the first live export prerequisite:
>
> ```text
> PASS single exact HTML copy delta with BOM, CRLF and baseline bytes preserved
> fixture baseline SHA-256 025815060cc096a4bf9947111762412e5eff97cde44ae6ae9c975734164c6086
> fixture candidate SHA-256 0a5d9a2b9bb2be5b85c5d885893416e0e83086032a88071cf570c1254c9d09fd
> PASS registration DOM copy and test fixture enabled-option evidence
> PASS fixture file-digest comparison keeps the JavaScript fingerprint and changes only HTML
> PASS reviewed baseline digest mismatch rejected
> PASS existing candidate output protected
> PASS duplicate original sentence rejected
> PASS invalid UTF-8 rejected
> ```
>
> The engineer Route A first export request stopped at CONNECT and the separate alias probe reached the same boundary. The public render segment is ordered, requires no credentials or fixture identity and has a fixed alias. Its exact corrected immutable deploy and verified one-pass inputs remain missing. The DT pack now pins the overlay, isolated site, baseline, exact export and upload procedure, draft and alias acceptance order, evidence per step and resume condition. [Round 9 request pack](R9-6-DT-REQUEST-PACK.md) · [Approval-ready production order](R9-6-PRODUCTION-RELEASE.md)

[R9-6 copy, staging checks and boundary](https://github.com/eaglevisiondigital/revitalizedacademy/blob/5060f1901f3398a94e1c7ada8c00dc1a9df435aa/docs/health-hope-live-h14/R9-6-EVIDENCE.md)

> This copy-only release requires David's separate production release word. The evidence set includes the [isolated preview acceptance record](R9-6-DT-REQUEST-PACK.md), the [PR #96 overlay](stage-registration-copy.cjs) at `8094bc952694958ad8f314f50a531672473cf056` and its provenance, a complete before/after manifest and the previous deploy ID used for recovery.

[Carried production release gate](https://github.com/eaglevisiondigital/revitalizedacademy/blob/5060f1901f3398a94e1c7ada8c00dc1a9df435aa/docs/health-hope-live-h14/R9-6-PRODUCTION-RELEASE.md)

The Round 9 final register and inventory are committed at `5060f1901f3398a94e1c7ada8c00dc1a9df435aa` on `rva-round9-r9-6`. The register's assembly basis cites R9-6's interim owner-evidence commit `88d03b1d8e35e7c78a842e9871a8e13e4878cdc5`. The branch and PR both advanced to the final SHA in the map.

[docs/health-hope-live-h14/R9-FINAL-BLOCKER-REGISTER.md](https://github.com/eaglevisiondigital/revitalizedacademy/blob/5060f1901f3398a94e1c7ada8c00dc1a9df435aa/docs/health-hope-live-h14/R9-FINAL-BLOCKER-REGISTER.md) · [docs/health-hope-live-h14/R9-STAGING-INVENTORY.md](https://github.com/eaglevisiondigital/revitalizedacademy/blob/5060f1901f3398a94e1c7ada8c00dc1a9df435aa/docs/health-hope-live-h14/R9-STAGING-INVENTORY.md)

### Absence findings and unavailable source

- The referral predecessor explicitly records the missing verbatim incident bio URL, the absence of the Share Center modules from the reviewed trees, and zero per-account hosted acceptance records. Its production release path is present.
- The health-spectrum predecessor explicitly records that no exact source revision or rendered artifact for the November 29 review was supplied. Its earlier historical SHA returned GitHub 422 in that predecessor's lookup.
- The Holistic Clarity predecessor explicitly records no original intake archive or manifest in its checked locations. The retrieval ledger and population outputs from synthetic input are present.
- The prior Codex task transcript is unavailable in this session. Presence or absence of additional details there remains unverified.

## Part B · Exact Round 9 blocker register

```text
Codex environment host allowlist; David; add host 6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app to the revitalizedacademy Codex environment's restricted HTTP custom host list
Founder Roadmap restoration build commission; David; send BUILD to DT in chat to commission the scoped build below
Advocate Office hosted acceptance; R9-1; it is a hosted proof run awaiting the allowlist step
Office preview fixture readiness; R9-1; preview Auth read-back found zero exact alias matches, the Auth origin returned CONNECT 403, supported Auth Admin access was unavailable and the historical passing configuration is unestablished
Office candidate preflight evidence; R9-1; verified immutable deploy source writes production defaults and has zero tracked Office module paths, deployed preview bindings and Office bytes remain unverified, and the Deploy Preview cannot produce automatic scheduled invocations on Netlify
Office release artifact; R9-1; current locked production has no source ZIP or commit ref, the files endpoint returned CONNECT 403, and complete deployed static bytes and matching non-Office bundles or a canonical archive remain unavailable
Portal hosted verification (nine cases); R9-2; it is a hosted proof run awaiting the allowlist step
rva-r4-2-staff@example.invalid; R9-2; Auth matches 0, Auth origin CONNECT 403 and no supported preview Auth Admin credential bound. Completion requires confirmed synthetic user and Staff role, agreement, grants, membership and AAL1 readback
rva-r4-2-advocate@example.invalid; R9-2; Auth matches 0, Auth origin CONNECT 403 and no supported preview Auth Admin credential bound. Completion requires confirmed synthetic user and Health Advocate profile, agreement, Office grant, membership and AAL1 readback
rva-r4-2-client@example.invalid; R9-2; Auth matches 0, Auth origin CONNECT 403 and no supported preview Auth Admin credential bound. Completion requires confirmed synthetic user and active Client membership, paid access, enrollment and AAL1 readback
rva-r4-2-multi@example.invalid; R9-2; Auth matches 0, Auth origin CONNECT 403 and no supported preview Auth Admin credential bound. Completion requires confirmed synthetic user and all three workspace memberships, task ownership and AAL1 readback
rva-r4-2-mfa@example.invalid; R9-2; Auth matches 0, verified TOTP users 0, Auth origin CONNECT 403 and no supported preview Auth Admin credential bound. Completion requires confirmed synthetic user, active Staff, sample Roadmap grant and private enrollment followed by verified AAL2
rva-r4-office-incident@example.invalid; R9-2; Auth matches 0, Auth origin CONNECT 403 and no supported preview Auth Admin credential bound. Completion requires confirmed synthetic user and signed NDA, approved role and permissions, active Office grant, membership and AAL1 readback
rva-r4-office-control@example.invalid; R9-2; Auth matches 0, Auth origin CONNECT 403, no supported preview Auth Admin credential bound and historical control distinction unestablished. Completion requires documented synthetic control configuration and confirmed account with configuration and AAL1 readback
Migration hosted candidate; R9-2; frozen 6b0c1db9d084eddf86eb6790 uses a different project in source and has zero Netlify functions. Completion requires a ready review deploy with approved preview binding, exact origin and registered Office runtime plus matching backend
Preview course and My Work data; R9-2; preview has zero sample course rows, no lesson-workspace relation or routines and no fixture Auth IDs for enrollment and open tasks. Completion requires scoped preview schema and owned synthetic records
Migration remote and Edge regression gate; R9-2; current SHA has no returned GitHub Actions run, and the full frozen Edge suite stops on the @supabase/functions-js JSR manifest CONNECT 403
Module 1 hosted render; R9-3; it is a hosted proof run awaiting the allowlist step
Module 1 hosted pack input verification; R9-3; the original Module 1 manifest is absent, the historical candidate source names a different Supabase project, and the approved preview project has zero matching course and synthetic Auth rows, so a matching immutable preview and active enrollment remain unverified independently of the allowlist
Switch hosted proof; R9-4; it is a hosted proof run awaiting the allowlist step
Switch isolated preview deployment; R9-4; no ready immutable deploy matching dcb24cf58d143264c666c551555d28f3233f3a73 and binding Staff Portal, Client Portal and Office to ferlxtisjxdvkjkgkqiy was established from the five ready deployments or blocked Switch probes
Switch fixtures; R9-4; preview Auth readback returned auth_exists=false for the four exact aliases, the supported Auth Admin endpoint returned CONNECT 403 before origin, and no Auth Admin credential was bound
Switch production inventory; R9-4; deploy 6b08f18e7db6bef5873e5d1e reports has_source_zip=false and commit_ref=null, its files endpoint returned CONNECT 403, and the connector supplied no complete original source, deployed byte inventories, effective rule arrays or candidate upload
Founder AAL2 and Content Library proof inputs; R9-5; no matching immutable deploy, preview Auth fixture, or synthetic saved grant was verified. Both alias reservations returned zero matches. Supported Auth Admin and deploy transport are unavailable and the approved candidates lack the required source.
Founder Roadmap AAL2 hosted run; R9-5; it is a hosted proof run awaiting the allowlist step
Content Library rendered-tab run; R9-5; it is a hosted proof run awaiting the allowlist step
Health & Hope Live item 4 rendered verification; R9-6; it is a hosted proof run awaiting the allowlist step
Health & Hope Live item 4 isolated preview publish and render staging; R9-6; exact baseline manifest GET on api.netlify.com returned curl 56 CONNECT 403 and origin 000, shell Netlify authorization was absent and the connector has no export/upload operation, so a corrected draft ID and full parity record remain unavailable
Portal forgot-password hosted chain and wrong-email control; R9-7; it is a hosted proof run awaiting the allowlist step
Portal recovery hosted candidate and fixture readiness; R9-7; the known immutable deploy binds production Auth and lacks the fixed code, and preview readback found zero exact and control fixture rows. Supported preview Auth Admin provisioning and an immutable preview with the corrected source and binding remain unavailable
Portal recovery preview Auth and mail configuration; R9-7; preview management returned NotFoundException: Project not found, so the exact callback allowlist and capture-only mail path could not be read and no recovery artifact was produced. The run needs the corrected candidate's exact preview recovery URL and a verified synthetic capture route or artifact-only mode
V3 source inspection and runtime advance; R9-8; current V3 generator and renderer are unavailable in the repository or workspace, the documented local source SHA cbc1a925913867dab27777bd28c3fc36c9b04b68 could not be fetched, and no exact source or rendered artifact for the November 29 review was supplied
```

[Final Round 9 register, exact source](https://github.com/eaglevisiondigital/revitalizedacademy/blob/5060f1901f3398a94e1c7ada8c00dc1a9df435aa/docs/health-hope-live-h14/R9-FINAL-BLOCKER-REGISTER.md)

The source contains 32 distinct opening rows, including 8 hosted runs and 2 David rows. The David rows are the host addition and the scoped restoration commission. No retired extension row exists in this committed register. The Round 9 readiness and other remainders are preserved as written for Round 10 ownership.

### Round 10 opening by owning line

| Handoff or carried line | Established predecessor input |
| --- | --- |
| R10-2 | R9-5's exact append-only saved-review restoration scope, separate commissioning word, and Founder AAL2/Content Library staging gaps. |
| R10-3 | R9-9's referral click handler landed in draft, local rejection behavior verified, per-account proof and locked artifact comparison outstanding. |
| R10-4 | R9-10's 11-item catalog and local HTML/image evidence, plus the hosted audit and documented catalog/Share Center gaps. |
| R10-5 | R9-1's four Office register rows, no publish-ready matched artifact and a closed RepDB chain. |
| R10-6 | R9-2's seven zero-match fixtures, wrong frozen environment, zero of nine hosted cases reached and pinned migration head. It also receives the R9-7 recovery and R9-8 revision findings. |
| R10-7 | R9-3's 44-row transport and test-verified dry run, the pinned client migration branch and R9-8's V3 finding and six questions. |
| Switch | R9-4's tested runtime and release package, with hosted proof and independently named staging gaps. |
| Health & Hope | R9-6's copy-only overlay, locally verified staging, and the missing immutable corrected preview and parity evidence. |

## Part C · R10-1 evidence and open item

The documentation check compared all ten PR and branch refs to connector metadata, resolved each local commit object, verified each selected quote against its pinned Git blob and asserted that the 32 register rows match their source. The two David rows above are historical restatements. This handoff adds a source-access remainder owned by R10-1.

```text
Round 9 historical Codex task transcript; R10-1; this session has no accessible task-history reader or supplied export for task 6b0cccc5-0830-83e9-ab37-3e9457d6403f, so transcript-only evidence remains unestablished
```
