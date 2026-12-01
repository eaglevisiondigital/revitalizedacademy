# S16-6 Scheduling Next16 consolidation

**MODE L: NOT PRODUCTION READY**

Hosted scheduling acceptance is **0/18 carried and 0/24 total**. All 24 hosted steps were unrun. The Next16 local remainder records **18 CLOSED LOCAL, 2 HOSTED-ONLY and 4 DIAGNOSED-AND-OWNED**. The standing verification package carries the ordered actions, fixture inputs and output forms. The production switch-over remains unexecuted in every part. [24-row acceptance record][local] · [One-pass verification][onepass] · [Release package](release-package.md)

## Gate and evidence surfaces

MODE L, the gate still stands CLOSED and this round closes the non-hosted remainder.

The opening HOSTED PREVIEW provider check returned these fields for the exact candidate. GitHub's combined status reported `netlify/revitalizedacademy/deploy-preview: failure`. [Opening gate][gate] · [Netlify deploy][deploy]

```json
{"id":"6b0e7d6e8dbb5c8f46eb8ffa","state":"error","error_message":"Failed during stage 'building site': Build script returned non-zero exit code: 2","commit_ref":"93be693f7890cf553fb70293ca43dcef34361ead","review_id":160,"branch":"codex/rva-r12-6","published_at":null,"context":"deploy-preview"}
```

Netlify's deployment listing read back the same candidate deploy as the newest site deploy with `"state":"error"`, `"deployUrl":null` and `"hasActiveDeploys":false`. The provider response includes no binding field for `RVA_R12_PREVIEW_PUBLISHABLE_KEY`. The matching `/scheduling-build.json` check is conditional on publication and was unrun. The designated host's provider identity is PR #92. Scheduling Release Engineering owns recording the approved immutable review-160 origin and matching marker once the exact candidate publishes. The Netlify project maintainer owns the failed command and first exception transcript for current build `6b0e7d6e8dbb5c8f46eb8ff8` and historical failure `6b0de8fe8b8f006bc8804f53` at `dfc7290`. [Preview publication, origin and binding][checks]

S16-2's direct HOSTED PREVIEW route check ran the following command and returned exit 56. The Managed Cloud Environment admin owns restoring the approved direct route and verifying an origin response. The preview Supabase administrator then owns confirmed-unapplied migrations, ledger, catalog, scheduler and controlled hosted booking receipts. [Direct route evidence][gate] · [Preview migration receipt][schema]

```sh
curl -sS -o /dev/null -w 'HTTP %{http_code} CONNECT %{http_connect}\n' --connect-timeout 10 --max-time 15 https://ferlxtisjxdvkjkgkqiy.supabase.co
```

```text
curl: (56) CONNECT tunnel failed, response 403
HTTP 000 CONNECT 403
curl exit 56
```

## GitHub handoff heads

`git ls-remote origin 'refs/heads/codex/rva-sn16-*' refs/heads/main refs/pull/160/head` verified S16-1 through S16-5 before consolidation. GitHub supplied the branch and draft evidence. LOCAL and HOSTED PREVIEW outcomes retain their named surfaces. [GitHub draft PR][pr]

| Handoff branch | Verified head | Evidence and closing |
| --- | --- | --- |
| `codex/rva-sn16-1` | `27dc08ce9689f62879eb03ae8382ae4dd821d7bf` | Pinned-source comparison returned `24/24 proof rows and 13/13 policy rows, with one relative anchor made absolute`. It verified all six Next15 branch heads, prior suite counts and committed closing records. The standalone task direct read returned `HTTP 403 CONNECT 200`, `curl exit 0`, `Domain forbidden`. The task submitter and DT own the exact transcript, timings, complete prior David list and composer verification. [Establishment][establishment] |
| `codex/rva-sn16-2` | `0ada7396a8bcd377583ee72a22adce75893e3fa6` | Opening gate was committed first at `6667c6ea516cb7df0d7855b636ec05a8f25682c2`. The 24 ordered steps retain their Next15 local classifications. The fresh isolated PostgreSQL step 20 run returned `summary: 5 pass / 0 fail / 0 skip` for device lifecycle and queue recipient controls, with zero delivery attempts. [Gate][gate] · [Local proof rows][local] · [One-pass verification][onepass] |
| `codex/rva-sn16-3` | `06e0688677d568e68a275414980d3681f2ba3daf` | Preview applies and provider receipts are zero. The local isolated PostgreSQL rehearsal returned `5 pass / 0 fail / 0 skip`. It coalesced linked journey and coaching records, rejected an independent same-slot booking with `23P01`, admitted an adjacent booking and left zero rejected booking or reservation rows. SQL source verification returned `18/18` exact candidate bodies and `4/4` original pinned blobs. [Migration receipt and runner][schema] |
| `codex/rva-sn16-4` | `ad3e210eb87b585ec0f5085a37ce75fa66664c44` | GitHub reported `mergeable:true` and `mergeable_state:"unstable"`. Current exact-candidate Actions `46602393204` and `46602393299` returned `completed, success`. It carried the five unchanged-head local suites and the distinct Netlify failure, retained the origin mismatch and recorded the key action. [Merge evidence][checks] |
| `codex/rva-sn16-5` | `c61e13e5b84333d29e5ce055818c1d1294ee72a6` | Reissued all 13 D10 rows, reproduced a Berlin clock-change copy defect on the exact candidate at `0/1/0` and verified handoff repair `fb9e9722347862352cf5f214cb360a9abf802827` at `13/0/0` focused and `128/0/0` scheduling. Scheduling Release Engineering owns integration into an approved candidate. [Policy table and local differential][policy] |
| `codex/rva-sn16-6` | This document's branch | Consolidation, release package and draft description readback. [Release package](release-package.md) · [Draft PR][pr] |

Next15 GitHub heads verified by S16-1 in handoff order are `e9becf7b0c58a7cf9cb990fe5c9e485c835bcabe`, `fb45f291ae96f58350cb93b901eeb502615db7cf`, `7cbb07646a4823ca7d9807bc9764272b75752a60`, `28952da7c0bcec3f3e222aeddb64f4c30bcc305a`, `56c1990df321d0f1e1750ee55fdbfcd44e2601c0` and `c21743a754dae4a5a5cc4f2b731138622d4c6189`. The first Next15 consolidation commit `b187af0f52a9eb99840c663954ff99d16b51fed4`, linked from the PR, is an ancestor of its final head. S16-1 quotes the prior mode, all 24 local remainder rows, the 13 policy rows, preview and migration states, and exact source runs. It reconciles the prior count provenance and carries the pinned SQL gap and unavailable standalone record at their established scope. [Next15 source reconstruction][establishment] · [Next15 release package][prior]

## PR #160 and standing suites

The draft candidate remains `93be693f7890cf553fb70293ca43dcef34361ead` against live `main` `1c685b61afc511e24e4e410a9ade2608c8790c0c`. GitHub comparison `18dcd66181b7578791d6327e08201fec1a2afe77` has both heads as parents and establishes conflict-free comparison. The draft proof section and green standing suites satisfy the round's scoped merge-readiness criteria. GitHub's actual `mergeable_state: unstable` remains, and Netlify's exact-head status is `failure`. [GitHub draft][pr] · [Commands and quoted check outputs][checks]

| LOCAL exact-head suite carried from Next15 | Pass / fail / skip |
| --- | --- |
| Database | 282 / 0 / 0 |
| Focused scheduling frontend | 124 / 0 / 0 |
| Edge | 40 / 0 / 0 |
| Assessment | 20 / 0 / 0 |
| Rollback rehearsal | 14 / 0 / 0 |

## Draft PR description readback

The S16-6 release and consolidation records first landed at `a77be201aba74a881d78a286990d925d2be5608a`. After the update, a separate GitHub `get_pr_info` read returned the submitted 64,037-byte body exactly. The single 3,760-byte Next16 proof section appears directly before Next15. Removing that insertion reproduces the 60,277-byte historical description byte for byte. [Draft PR][pr]

```json
{"headingOccurrences":1,"bodyMatches":true,"historicalBodyMatches":true,"sectionImmediatelyBeforeNext15":true,"head":"93be693f7890cf553fb70293ca43dcef34361ead","base":"main","mergeComparison":"18dcd66181b7578791d6327e08201fec1a2afe77","draft":true,"state":"open","merged":false,"mergeable":true,"updated_at":"2026-12-01T12:53:18Z"}
```

## Hosted proof and local remainder

All 24 rows carry `FAIL — not run` at the HOSTED PREVIEW surface. The classifications below compare Next15's local closure to Next16's. Exact commands, outputs, fixture names and gaps for each row are in the linked record and one-pass package. [Per-step evidence][local] · [One-pass verification][onepass]

| Step | Proof | Next15 local close | Next16 local close |
| --- | --- | --- | --- |
| 1 | Anonymous landing | HOSTED-ONLY | HOSTED-ONLY |
| 2 | Founder sign-in | DIAGNOSED-AND-OWNED | DIAGNOSED-AND-OWNED |
| 3 | Fully configured purpose | CLOSED LOCAL | CLOSED LOCAL |
| 4 | Weekly and dated opening controls | CLOSED LOCAL | CLOSED LOCAL |
| 5 | Separate founder window | CLOSED LOCAL | CLOSED LOCAL |
| 6 | Capability with no windows | CLOSED LOCAL | CLOSED LOCAL |
| 7 | Advocate preview before activation | CLOSED LOCAL | CLOSED LOCAL |
| 8 | Instant three-way call | CLOSED LOCAL | CLOSED LOCAL |
| 9 | Team Calendar entry | CLOSED LOCAL | CLOSED LOCAL |
| 10 | Duplicate-slot protection | DIAGNOSED-AND-OWNED | DIAGNOSED-AND-OWNED |
| 11 | Booking follow-up in My Work | CLOSED LOCAL | CLOSED LOCAL |
| 12 | Appointment board placement | CLOSED LOCAL | CLOSED LOCAL |
| 13 | Meet and Greet, Consultation and B control | CLOSED LOCAL | CLOSED LOCAL |
| 14 | Preserve and name existing booking during an edit | CLOSED LOCAL | CLOSED LOCAL |
| 15 | Audit entry | CLOSED LOCAL | CLOSED LOCAL |
| 16 | Permission scoping | CLOSED LOCAL | CLOSED LOCAL |
| 17 | Assigned task and combined My Work | CLOSED LOCAL | CLOSED LOCAL |
| 18 | Meeting types and approved closer roster | DIAGNOSED-AND-OWNED | DIAGNOSED-AND-OWNED |
| 19 | Outside-opening request | CLOSED LOCAL | CLOSED LOCAL |
| 20 | Both host notification channels | DIAGNOSED-AND-OWNED | DIAGNOSED-AND-OWNED |
| 21 | Approval, calendar and follow-up | CLOSED LOCAL | CLOSED LOCAL |
| 22 | Equal-length prep boundary | CLOSED LOCAL | CLOSED LOCAL |
| 23 | Timed D10-A expiry and return path | CLOSED LOCAL | CLOSED LOCAL |
| 24 | Sign-out | HOSTED-ONLY | HOSTED-ONLY |

The four diagnosed-and-owned rows are founder sign-in fixture receipts (2), hosted index-backed collision controls (10), approved closer roster (18), and native device delivery (20). The designated preview fixture administrator owns exact-project Auth mapping, roles, seed and synthetic isolation receipts. Preview Scheduling and authorized staff access administration own the approved closer fixtures and booker relationships. S16-3 names the preview route, administrator and SQL source gaps for step 10. The native app and push maintainer owns app-side device registration, the approved sender and correlated hosted delivery. S16-2's local runner established queued device eligibility even though hosted delivery remains unproved. [Local proof rows and owner actions][local] · [Migration receipt][schema]

## Migration receipt and release SQL

Zero preview migrations were applied and zero provider receipts were obtained. The prepared nine-forward sequence starts with `20261130051859_round12_scheduling_rules.sql` and `20261130051918_round12_calendar_and_project_tasks.sql`, the absent preview migrations identified from R12-2 and R12-5. All nine reverse pairs carry forward in reverse order. The source comparison returned `18/18 SQL bodies match candidate Git blobs, including final newlines`, `4/4 exact bytes` for original pinned blobs, and `Candidate package bodies containing public.appointments: 0/18`. R12-2/R12-5 migration owners hold the record gap for the independent concurrent `public.appointments` index and rollback. The nine production SQL pairs remain verified and unapplied. [Prepared applies, receipt form and owner actions][schema] · [Full production forward and rollback SQL][sql]

## D10 policy and availability copy

D10-A's ruled release configuration is 45 minutes. The installed LOCAL job evidence reads `12:44:59 -> 0 (requested), 12:45:00 -> 1 (auto_declined), repeat -> 0` and the booker's resulting open-slot return path. Preview database administration owns the hosted scheduler registration and run receipt. The full standing D10 table retains separate LOCAL results and HOSTED PREVIEW requirements for all 13 rows. [All policy rows, quotes and run commands][policy]

| Policy row | S16-5 closing |
| --- | --- |
| 1a | Open blocks and first-come matching closed locally. |
| 1b | Pending outside-hours request closed locally. |
| 2a | Host choice and booker state closed locally. |
| 2b | Website notice and native queue closed locally. Native registration, sender and delivered device receipt are diagnosed-and-owned. |
| 2c | Manual follow-up documented as team practice. |
| 3 | 45-minute expiry and return path closed locally. Managed preview firing awaits its named evidence. |
| 4 | Oversight, toggled eligibility and founder access closed locally. |
| 5 | Equal-length prep buffer boundary closed locally. |
| 6a | Editable meeting types closed locally. |
| 6b | Synthetic roster capability closed locally. Approved closer roster diagnosed-and-owned. |
| 6c | Typical Monday–Saturday availability closed locally. |
| 7a | Persisted window settings closed locally. Copy diagnosed-and-fixed on its handoff and diagnosed-and-owned for the live candidate. |
| 7b | Purpose controls, changes, audit and empty-window state closed locally. |
| Recorded assignment scope | Board task assignment and My Work closed locally. |

The original copy repair was `3ec357d48edcb0f90d5074f399c8816af6a7a2c9` on `codex/rva-sn13-5` at `288ce706bb398985c12c9d6d2ebaafbf515d8d38`. Next16's verified handoff branch ports the change and adds the Berlin clock-change differential. The current PR still reproduces the bug. Scheduling Release Engineering owns a candidate incorporating the repair and new exact-head verification. [Original repair and Next16 differential][policy]

## David list

Existing action-board item 11, carried for the record. [S16-4 exact packaged action][checks]

> 1. Open the revitalizedacademy project in Netlify.
> 2. Under Builds > Deploy Previews, add the variable named exactly RVA_R12_PREVIEW_PUBLISHABLE_KEY, with the same preview publishable key value David entered in the Codex environment.
> 3. Rebuild the PR #160 deploy preview.
> 4. The published deploy receipt, with a matching /scheduling-build.json at the candidate head, is the evidence the gate has lifted.

[establishment]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/27dc08ce9689f62879eb03ae8382ae4dd821d7bf/docs/engineering/scheduling-next16/s16-1-establishment.md
[gate]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/6667c6ea516cb7df0d7855b636ec05a8f25682c2/docs/engineering/scheduling-next16/s16-2-gate.md
[local]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/0ada7396a8bcd377583ee72a22adce75893e3fa6/docs/engineering/scheduling-next16/s16-2-local-remainder.md
[onepass]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/0ada7396a8bcd377583ee72a22adce75893e3fa6/docs/engineering/scheduling-next16/s16-2-one-pass-verification.md
[schema]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/06e0688677d568e68a275414980d3681f2ba3daf/docs/engineering/scheduling-next16/s16-3-preview-migration-receipt.md
[checks]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/ad3e210eb87b585ec0f5085a37ce75fa66664c44/docs/engineering/scheduling-next16/s16-4-merge-readiness.md
[policy]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/c61e13e5b84333d29e5ce055818c1d1294ee72a6/docs/engineering/scheduling-next16/s16-5-d10-booking-policy.md
[pr]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/160
[deploy]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b0e7d6e8dbb5c8f46eb8ffa
[sql]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/7c453ad845e21e6d75074579ae67104240e9c339/docs/engineering/scheduling-next12/s12-3-production-migration-set.md
[prior]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/c21743a754dae4a5a5cc4f2b731138622d4c6189/docs/engineering/scheduling-next15/release-package.md
