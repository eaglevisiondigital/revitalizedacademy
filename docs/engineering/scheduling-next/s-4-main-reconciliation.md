# S-4 main reconciliation

## Opening GitHub state

GitHub returned `state: open`, `draft: true`, `merged: false`, and `mergeable: true` for [PR #160](https://github.com/eaglevisiondigital/revitalizedacademy/pull/160) at `afed8496a80338aa81476397c75654c30f923e5a` against its configured base `codex/rva-h09-availability-kanban` at `61c74e40c5eada1af0c095514f9d47a091c6267a`. The PR’s description reported “40 conflicted paths” against `main`. The advertised main ref was `79debed92925b920f9052d9c522a796bbf929223` and a separate three-way merge against that exact ref reproduced the count.

```text
$ git merge-tree --write-tree --name-only afed8496a80338aa81476397c75654c30f923e5a 79debed92925b920f9052d9c522a796bbf929223
exit 1
$ rg -c '^CONFLICT ' s4-open-merge-tree.txt
40
```

The opening GitHub checks record reported `conclusion: success` for the [regression push](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46376805539), [regression pull request](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46376813756), and [assessment pull request](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46376813709).

## Integrated scope

The merge preserves both parents. The shared tree starts with current main and uses the reviewed scheduling-only port as the application patch, then carries forward the scheduling proof, fixture tests and guarded preview configuration. The previous preview lineage’s unrelated frontend, Edge, and migration history remain addressable in the opening merge parent. Mixing that historical migration directory into the production migration set would change which migrations an operator could apply.

```text
Resolved staff portal script tags for portal-coaching.js, portal-work-desk.js
Resolved staff portal script tags for portal-coach-capacity.js, portal-shell.js
Restored the H9 capacity request required by the production coaching loader
Candidate afed8496a80338aa81476397c75654c30f923e5a ported onto 79debed92925b920f9052d9c522a796bbf929223
b4bd74a5001736c10ac9e895ffd81dc3980c73e7917abc3ef6b715d203ad4b07  s4-reviewed-port.patch
```

### Conflict decisions

| Path | Resolution | Main-side commits touching the path |
| --- | --- | --- |
| `.gitignore` | Keep main’s private RepDB, production output, and dependency exclusions. Add the isolated preview output exclusion. | `862f4b6`, `cfd9e75` |
| `ARCHITECTURE.md` | Keep main’s production architecture record. Link the candidate architecture through the separate Round 12 evidence. | `5098d4c`, `0d0c9f7`, `4fe1e81`, `54d3cb9`, `670bd73`, `2748528`, `862f4b6`, `c206301`, `33f67b2`, `cfd9e75`, `77dbe98` |
| `CURRENT_BUILD_STATE.md` | Keep every main build-history entry. Add the candidate’s feature summary and links to its Round 12 and next-round evidence. | `7574177`, `5098d4c`, `3dee78c`, `83ad058`, `d4c3465`, `0d0c9f7`, `457d8a9`, `4fe1e81`, `af143fd`, `54d3cb9`, `670bd73`, `2748528`, `862f4b6`, `c206301`, `33f67b2`, `3ea87b1`, `9901664`, `cfd9e75`, `e6aa1b0`, `7f71827`, `9b3aab1`, `77dbe98`, `c72e328`, `4a2d293`, `7f4b80c`, `5dab61f`, `653c6f5`, `df611af` |
| `DECISIONS.md` | Keep the main production decision log. Retain the scheduling decisions in the pinned establishment and release documents. | `5098d4c`, `3dee78c`, `0d0c9f7`, `4fe1e81`, `af143fd`, `54d3cb9`, `670bd73`, `2748528`, `862f4b6`, `c206301`, `33f67b2`, `cfd9e75`, `77dbe98` |
| `SECURITY_MODEL.md` | Keep main’s production security model. Keep scheduling authorization definitions and test evidence in the Round 12 documents and SQL. | `5098d4c`, `0d0c9f7`, `4fe1e81`, `54d3cb9`, `670bd73`, `2748528`, `862f4b6`, `c206301`, `33f67b2`, `cfd9e75`, `77dbe98` |
| `consult.html` | Keep main’s current public Roadmap and production intake markup. The scoped scheduling UI adds no changes to this page. | `b6efcd0`, `6004523`, `ff6a895`, `975a05e`, `2748528`, `a79102c`, `df611af` |
| `css/vitality55.css` | Keep main’s current Roadmap and assessment styling. Scheduling ships its own stylesheet. | `2748528`, `a79102c`, `df611af` |
| `js/environment.js` | Keep main’s project and origin validation and add the candidate’s validated immutable-preview fallback origins. | `df611af` |
| `js/revitalized-data.js` | Keep main’s assessment transport. The preview artifact excludes the assessment page and its CSP restricts connections. | `df611af` |
| `js/vitality-resume.js` | Keep main’s production Vitality resume behavior and reliability fixes. | `975a05e`, `2748528`, `df611af` |
| `js/vitality55.js` | Keep main’s production assessment and referral behavior. Scheduling does not change the assessment flow. | `975a05e`, `2748528`, `a79102c`, `df611af` |
| `member/activate/activate112.js` | Keep main’s production enrollment and activation flow. | `54d3cb9` |
| `member/index.html` | Keep main’s production member access and navigation. Scheduling has dedicated staff and Health Advocate entry points. | `54d3cb9` |
| `member/onboarding/index.html` | Keep main’s production onboarding markup and lifecycle controls. | `54d3cb9` |
| `member/onboarding/onboarding.css` | Keep main’s production onboarding design. | `54d3cb9` |
| `member/onboarding/onboarding.js` | Keep main’s production onboarding claims and agreement behavior. | `54d3cb9` |
| `member/password-reset.html` | Keep main’s production member recovery page and its token handling. | `54d3cb9` |
| `netlify.toml` | Keep main’s production build, headers, redirects, and functions. Add an explicit Deploy Preview build and a separate preview functions directory. | `5098d4c`, `862f4b6`, `cfd9e75` |
| `package.json` | Keep all main scripts and add scoped scheduling frontend and database commands. Preserve the shared dependency lock. | `5098d4c`, `0d0c9f7`, `54d3cb9`, `862f4b6`, `cfd9e75`, `77dbe98`, `df611af` |
| `portal/index.html` | Use main’s operational portal and script order. The reviewed port adds scheduling setup, the appointment board, Health Advocate Scheduling, and project task work. Keep the production staff session and NDA bootstrap script with a new asset revision. | `79debed`, `a428b56`, `975a05e`, `5098d4c`, `83ad058`, `d4c3465`, `0d0c9f7`, `af143fd`, `54d3cb9`, `862f4b6`, `33f67b2`, `9901664`, `cfd9e75`, `77dbe98`, `e1e14d3` |
| `portal/portal-agreements.js` | Keep main’s staff NDA and production agreement lifecycle. Scheduling does not alter signature handling. | `5098d4c`, `af143fd`, `54d3cb9` |
| `portal/portal-permissions.js` | Keep main’s capability loading and session-reset semantics. Scheduling uses the existing portal session plus server-side scheduling checks. | `83ad058`, `77dbe98` |
| `portal/portal-programs.css` | Keep main’s production program and durable-content styles. | `9901664`, `77dbe98` |
| `portal/portal-programs.js` | Keep main’s production program and durable-content workflow. | `862f4b6`, `33f67b2`, `cfd9e75`, `77dbe98` |
| `portal/portal-recipe-builder.js` | Keep main’s production composition and FoodData recipe behavior. | `cfd9e75`, `77dbe98` |
| `portal/portal.js` | Keep main’s staff session restoration, logout, and pending NDA sequence. Bind only the browser client and its redirects to validated runtime configuration so the isolated preview can sign in. | `79debed`, `975a05e`, `83ad058`, `0d0c9f7`, `54d3cb9`, `77dbe98` |
| `supabase/functions/_shared/environment.ts` | Keep main’s production Edge environment and origin contract. The preview browser build has its own exact host check and makes no Edge deployment. | `df611af` |
| `supabase/functions/agreement-sign/handler.ts` | Keep main’s production agreement signature rules. | `54d3cb9` |
| `supabase/functions/agreement-sign/index.ts` | Keep main’s production agreement transport and Edge composition. | `54d3cb9` |
| `supabase/functions/deno.lock` | Keep main’s entries and add the candidate’s four-line fflate lock entry. Deno dependency versions shared by both trees stay pinned. | `df611af` |
| `supabase/functions/member-account/handler.ts` | Keep main’s production membership lifecycle and account mutations. | `54d3cb9` |
| `supabase/functions/member-account/index.ts` | Keep main’s production account Edge entry and dependencies. | `54d3cb9` |
| `supabase/functions/member-password-reset/handler.ts` | Keep main’s production recovery authorization and delivery rules. | `54d3cb9` |
| `supabase/functions/member-password-reset/index.ts` | Keep main’s production recovery Edge composition. | `54d3cb9` |
| `supabase/functions/notification-delivery/index.ts` | Keep main’s production notification delivery handlers and provider gates. Scheduling SQL remains byte-identical. | `54d3cb9` |
| `supabase/functions/vitality-resume/handler.ts` | Keep main’s production resume and delivery reliability behavior. | `2748528`, `a79102c`, `df611af` |
| `supabase/functions/vitality-resume/index.ts` | Keep main’s production assessment Edge binding. | `2748528`, `df611af` |
| `tests/backend/vitality-resume.test.cjs` | Keep main’s production reliability test on the production line. The pinned Round 12 fixture retains its own baseline test because it restores a different historical migration chain. | `2748528`, `99d1ed4`, `a79102c`, `df611af` |
| `tests/edge/vitality_resume_test.ts` | Keep main’s production resume and delivery test with its production handler. The historical candidate test remains at the pinned opening head. | `2748528`, `a79102c`, `df611af` |
| `tests/vitality-resume.cjs` | Keep main’s production Vitality resume regression on the reconciled head. | `2748528`, `a79102c`, `df611af` |

### Main-only commits preserved

```text
79debed Fix pending staff NDA login deadlock without bypassing signature
a428b56 Add safe Roadmap preparation gate to back office and staging-only release foundation
7f39969 Record Justyn's approved roadmap direction and scoring review backlog
b6efcd0 Fix broken Vitality Roadmap sample popup and remove smiley
6004523 Shorten Roadmap preview links and expose popup link directly below CTA
ff6a895 Prominently display sample Vitality Roadmap links on public site
07e968b Launch rotating approved testimonial gallery
034efb2 Display approved emerald testimonial images in social proof gallery
362f9b0 Restore approved emerald Claudia and Rodney testimonials
d2f5e75 Restore all 24 approved emerald member testimonials on homepage and Stories
975a05e Publish approved Vitality Roadmap wording and sample preview
7574177 Reconcile Pricing v2 with production session release
5098d4c Implement Holistic Foundations pricing v2
3dee78c Document Holistic Foundations pricing architecture v2
83ad058 Stop portal modules after staff logout
d4c3465 Fix production logout lifecycle cleanup
0d0c9f7 Repair production staff session restoration [skip netlify]
457d8a9 Document production lifecycle foundation release
4fe1e81 Reconcile lifecycle foundation with Vitality production release
af143fd Hold production agreements behind legal gate
54d3cb9 Prepare verified production client lifecycle; hold legal and hosted release gates [skip netlify]
670bd73 Prepare production client lifecycle database draft; release gates pending [skip netlify]
2748528 Harden Vitality start delivery and Safari resume reliability
692da65 Retain already-applied RepDB DELETE repair source
862f4b6 Add licensed RepDB exercise library and compatible content sync [skip netlify]
c206301 Record accepted FoodData and one-way beta sync release
f5eabc1 Bootstrap production portal runtime for content sync
33f67b2 Add audited one-way reusable content sync to beta
3ea87b1 Audit unchanged USDA refresh without mutating composition [skip netlify]
9901664 Repair content mobile width and USDA refresh confirmation [skip netlify]
cfd9e75 Add FoodData Central authoring and measured recipe nutrition
e6aa1b0 Record hosted historical review and lead coverage
7f71827 Reconcile historical Vitality review sources without duplicates
9b3aab1 Prevent completed Vitality review decoder timeouts
77dbe98 Prepare production durable content authoring release
c72e328 Document Vitality review production release
4a2d293 Document pending production Vitality review release
e1e14d3 Add secure production Vitality assessment review
7f4b80c Record Vitality referral production release [skip netlify]
99d1ed4 Keep Vitality referral rollout backward compatible [skip netlify]
a79102c Add Vitality referral source capture [skip netlify]
5dab61f Record Vitality production readiness [skip netlify]
653c6f5 Record Vitality production deployment acceptance [skip netlify]
df611af Prepare isolated Vitality production promotion [skip netlify]
d9eb428 Finish removing cohort from program comparison
afd53d1 Remove cohort from enrollment program comparison
73d6584 Remove cohort plan from enrollment query handling
868ebad Remove cohort option from enrollment
e5c9e1a Remove $1,000 cohort plan and rebalance programs page
```

## Integration commits and exact main comparison

- `0ccc035219755716f87525ea774308bc08f18d11` is the conflict resolution commit. Its parents are the opening draft head and current main.
- `b76d4251ccfa58131278acf1cd0d62400d33e572` aligns the logout regression with the preserved NDA module's published asset version.

The first integration QA run reproduced an asset cache assertion expecting `/portal\.js\?v=193/`. After aligning the changed runtime's asset pin at 194, the same test surfaced a preserved NDA asset constraint expecting 145. Main's NDA fix publishes 146. The fixture expectations now match both maintained assets.

```text
✔ cache versions publish the guarded core and all five repaired modules (2.709434ms)
ℹ tests 5
ℹ pass 5
ℹ fail 0
```

GitHub returned `draft: true`, `state: open`, `base: main`, `base_sha: 79debed92925b920f9052d9c522a796bbf929223` when the existing PR was retargeted. Its generated merge ref then proved a clean comparison for the first retargeted head.

```text
$ git ls-remote origin refs/pull/160/head refs/pull/160/merge
b76d4251ccfa58131278acf1cd0d62400d33e572  refs/pull/160/head
53d4cc743e28608d6a15fa49a9441ee7d5935e63  refs/pull/160/merge
$ git show -s --format='%H%n%P%n%T' refs/remotes/origin/rva-sn-4/gh-merge
53d4cc743e28608d6a15fa49a9441ee7d5935e63
79debed92925b920f9052d9c522a796bbf929223 b76d4251ccfa58131278acf1cd0d62400d33e572
881d16bb039322f77b9847258f8e04f7421b3044
$ git diff --exit-code HEAD refs/remotes/origin/rva-sn-4/gh-merge
exit 0
```

Immediately before the retarget, GitHub had queued [Enrollment Build 82 QA](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46483364852/job/142076314485) comparing the new head to the old H9 base. Its exact failure was `AssertionError [ERR_ASSERTION]: Missing plan: Vitality Accelerator Cohort`. Main intentionally removed the cohort in the commits itemized above. The new comparison to main shows zero changed paths matching that workflow's trigger. The enrollment static check's historical cohort assertion is owned by the Enrollment Build 82 workflow maintainer.

## Offline preview artifact

The Deploy Preview builder validates the PR number, source branch, site, immutable host, full Git SHA and exact preview project. On its bundled pages, the content security policy permits external connections only to that isolated Supabase project. The Netlify config resolver and packaged schema reported distinct build and function directories for the two contexts.

```text
production    production-dist   netlify/functions
deploy-preview    preview-dist   netlify/preview-functions
netlify.toml valid against Netlify schema
ℹ tests 2
ℹ pass 2
ℹ fail 0
```

This was an offline candidate build. The immutable successor preview hostname and hosted acceptance remain open. The hosted operator must record Netlify's deploy URL, compare its `/scheduling-build.json` head to the exact candidate, confirm the runtime project and preview-only CSP, and then use the fixture procedure in S-3. The original Netlify host named in the bundle served PR #92.
