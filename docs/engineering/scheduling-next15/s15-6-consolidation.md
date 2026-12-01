# Scheduling Next15 consolidation

**MODE L: NOT PRODUCTION READY**

Hosted scheduling acceptance stands at **0/18 carried and 0/24 total**. All 24 steps were unrun because the exact candidate preview is unpublished. The local remainder records **18 CLOSED LOCAL, 2 HOSTED-ONLY and 4 DIAGNOSED-AND-OWNED**. The production switch-over on David's word is packaged and unexecuted. [Gate evidence][gate] · [Remainder and execution evidence][local] · [One-pass verification][onepass] · [Release package](release-package.md)

## Opening gate

The gate still stands closed because the exact PR #160 candidate has no published Deploy Preview.

S15-2 performed the opening check and committed its mode determination first at `85605b14e5ef8916af74404af272382e1e24ed67`. The Netlify site-scoped deploy receipt returned the following. The latest deploy listing put this record first with `"hasActiveDeploys":false`. [Opening gate][gate] · [Netlify deploy][deploy]

```json
{
  "id": "6b0e7d6e8dbb5c8f46eb8ffa",
  "site_id": "ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06",
  "build_id": "6b0e7d6e8dbb5c8f46eb8ff8",
  "state": "error",
  "name": "revitalizedacademy",
  "created_at": "2026-12-01T07:55:26.291Z",
  "updated_at": "2026-12-01T07:55:38.871Z",
  "error_message": "Failed during stage 'building site': Build script returned non-zero exit code: 2",
  "commit_ref": "93be693f7890cf553fb70293ca43dcef34361ead",
  "review_id": 160,
  "branch": "codex/rva-r12-6",
  "published_at": null,
  "context": "deploy-preview",
  "summary": {"status":"unavailable","messages":[]}
}
```

GitHub reported the corresponding exact-head context and outcome. [Draft PR][pr]

```json
{"context":"netlify/revitalizedacademy/deploy-preview","state":"failure","target_url":"https://app.netlify.com/projects/revitalizedacademy/deploys/6b0e7d6e8dbb5c8f46eb8ffa"}
```

The `/scheduling-build.json` read awaits publication. The recorded origin `6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app` is a separate provider receipt with `"review_id":92`, `"commit_ref":"af1070f8b969960141b0183fce98e1b403f8b9b2"`, `"state":"ready"` and `"published_at":null`. Scheduling Release Engineering owns reconciling the approved immutable origin and matching marker when PR #160 publishes. The earlier `dfc7290` candidate also returned `state: error`, `published_at: null` and a stage-level exit code of 2. The Netlify project maintainer owns the missing failed command and first exception for both builds. [Origin receipt][origin] · [Publication and build transcripts][checks]

The live deploy receipt exposes no binding field for `RVA_R12_PREVIEW_PUBLISHABLE_KEY`, the preview Supabase publishable key used by the tracked Deploy Previews build. Next14's team name-only result was `No env var found matching key` and its site lookup returned `isError: true`. David's existing item 11 owns the Netlify binding and rebuild. [Build configuration and binding evidence][checks]

The direct preview database probe exited `56`. The Managed Cloud Environment admin owns restoring the approved direct route to the preview Supabase host and verifying an origin response. [Direct route evidence][gate]

```text
$ curl --silent --show-error --max-time 12 --output /dev/null --write-out 'HTTP %{http_code} CONNECT %{http_connect}\n' https://ferlxtisjxdvkjkgkqiy.supabase.co/
curl: (56) CONNECT tunnel failed, response 403
HTTP 000 CONNECT 403
```

## Verified handoffs

The consolidation ran `git ls-remote origin 'refs/heads/codex/rva-sn15-*' refs/pull/160/head refs/heads/main` after the first five closures. It returned the following branch heads, plus the live candidate and main shown below.

| Handoff branch | GitHub head | Evidence and closing |
| --- | --- | --- |
| `codex/rva-sn15-1` | `e9becf7b0c58a7cf9cb990fe5c9e485c835bcabe` | Located six Next14 GitHub heads and reproduced the committed proof and policy tables. The standalone task request returned HTTP `403`, `Domain forbidden`. The task submitter and DT own the exact task replies, timing, complete David list and composer state. [Establishment][establishment] |
| `codex/rva-sn15-2` | `fb45f291ae96f58350cb93b901eeb502615db7cf` | Recorded the closed gate first. The new LOCAL website notice regression returned `pass 1`, `fail 0`, `skipped 0`, with superseded responses ignored in the host session and after a session change. [Gate][gate] · [24 proof rows][local] · [One-pass continuation][onepass] |
| `codex/rva-sn15-3` | `7cbb07646a4823ca7d9807bc9764272b75752a60` | Preview applies and provider receipts remain at zero. Exact-candidate LOCAL PostgreSQL rehearsal returned `5 pass / 0 fail / 0 skip`. A distinct booker on the same host and time received `23P01`, and the identical time succeeded for a different host. [Migration receipt][schema] |
| `codex/rva-sn15-4` | `28952da7c0bcec3f3e222aeddb64f4c30bcc305a` | GitHub reported `mergeable:true` and both exact-head Actions runs returned `completed, success`. The five newly executed local suites passed with zero failures and skips. The separate Netlify status returned `failure`. [Merge-readiness evidence][checks] |
| `codex/rva-sn15-5` | `56c1990df321d0f1e1750ee55fdbfcd44e2601c0` | Reissued all 13 D10 rows and reproduced a mixed-zone copy defect on PR #160. The isolated fix passed `12/0/0` focused and `127/0/0` scheduling tests. Scheduling Release Engineering owns approved candidate integration and exact-head verification. [D10 policy and repair][policy] |
| `codex/rva-sn15-6` | This document's branch | Reissued the release package and recorded the independently verified draft PR proof. [Release package](release-package.md) |

## Next14 starting record

The GitHub heads were `289b39c714b7a940fdc125b4e0e222ad8b4c8f2b`, `86c6df8e69f61701e92cd1678bd1c4100f239955`, `b4e1a36a9909607da5d5d6d826251cc0dd7d4718`, `41754e5ce737f9d46e5cd2ea9f367bfdc7e81ad1`, `84386abf7977a81bd91ebc60408929e8f4afd7d7` and `031aa799505d0e1c1bccb728db9af9fa0a4b8ec2` for S14-1 through S14-6 in order. S15-1 quotes the available committed closing, the 24 initial proof states and 13 initial policy rows, historical counts and source gaps. Next14 carried actual Next12 local execution on the same candidate, reported the closed gate and zero provider receipts, and verified the standing release package's `18/18` SQL bodies and `4/4` originals with the separate index gap open. [Established Next14 record][establishment] · [Next14 release package][prior]

## Draft candidate and exact-head checks

GitHub reported PR #160 as `open`, `draft:true`, `merged:false` and `mergeable:true`. The live candidate is `93be693f7890cf553fb70293ca43dcef34361ead` and live `main` is `1c685b61afc511e24e4e410a9ade2608c8790c0c`. The GitHub comparison `18dcd66181b7578791d6327e08201fec1a2afe77` has live main and the candidate as its parents. Its tree `fb2fc22e7fbe12ed4470ef09f8993f87c0a0a84f` exactly matches `git merge-tree --write-tree`. The connector's `base_sha` value `79debed92925b920f9052d9c522a796bbf929223` matches the local common ancestor. [Candidate and comparison evidence][checks]

On December 1, 2026, the five LOCAL commands independently ran on that clean candidate. All exited zero. GitHub Actions `46602393204` and `46602393299` each returned `completed, success`. [Exact commands and outputs][checks] · [Regression run][regression] · [Assessment run][assessment]

| Suite | Pass / fail / skip |
| --- | --- |
| Database | 282 / 0 / 0 |
| Focused frontend | 124 / 0 / 0 |
| Edge | 40 / 0 / 0 |
| Assessment | 20 / 0 / 0 |
| Rollback | 14 / 0 / 0 |

The conflict-free comparison, green standing suites and independently read back Next15 proof on the draft PR satisfy the bundle's three merge-readiness criteria. The separate Netlify publication is still gated, and the availability-copy fix is confined to the handoff branch. [Draft PR][pr] · [Copy regression and fix][policy]

## Mode L proof and migration closing

The exact-head proof remains unrun for every step. LOCAL prerequisites and carried evidence are recorded in the 24-row table keyed to Next14, alongside named owners for steps 2, 10, 18 and 20. Rows 1 and 24 remain hosted-only. The one-pass continuation preserves the exact candidate and approval conditions, fixture identities and authorization sources, ordered steps, timing requirement and step 10's receipt dependency. [All 24 local remainder rows][local] · [One-pass verification][onepass]

The preview receipt is **diagnosed-and-owned**. The Managed Cloud Environment admin owns restoring the direct preview route and verifying an origin response. The preview Supabase administrator then owns exact-project catalog and ledger reads, ordered verified-unapplied forward applies, and matching per-file receipt and control reads. The local PostgreSQL rehearsal restored 46 SQL files with nine exact forward overlays. The GiST exclusion rejected a same-host duplicate with `23P01 conflicting key value violates exclusion constraint "scheduling_host_no_overlap"`, admitted a different host at the same time and left one original booking, one reservation and zero rejected rows. [Apply set, output and receipt forms][schema]

The standing production package matched all 18 forward and rollback SQL bodies and all four original pinned blobs byte for byte. All nine forward migrations and nine paired rollbacks remain unapplied. The exact concurrent `public.appointments` index and rollback are a separate source gap owned by R12-2/R12-5 migration owners. [SQL verification and index ownership][schema] · [Prepared SQL bodies][sql]

## D10 policy closing

The policy table records each of the 13 rows at its required surface. D10-A carries the installed `request_auto_decline_minutes = 45` and the local job's recorded `44:59` pending and `45:00` auto-declined boundary. Hosted policy evidence awaits the gate. The native app and push maintainer owns the authenticated registrar, sender and preview delivery receipt. Preview Scheduling and authorized staff access administration own the approved closer roster and permissions. The preview database administrator owns managed expiry registration and firing receipts. [All 13 policy rows][policy]

The new mixed-zone regression on the exact PR candidate returned `0 pass / 1 fail / 0 skip`. The isolated fix retains the source opening's timezone when copying and preserves the untouched destination exception. The handoff branch returned `12 pass / 0 fail / 0 skip` in the founder suite and `127 pass / 0 fail / 0 skip` in the scheduling suite. Scheduling Release Engineering owns including the repair in an approved candidate and verifying that exact head. [Branch and candidate transcripts][policy]

## Production baseline and switch-over

The provider readback returned deploy `6b08f18e7db6bef5873e5d1e`, `state:ready`, `locked:true`, `context:production`, `branch:main` and `published_at:2026-11-27T03:02:06.229Z` (November 26, 2026 at 21:02 CST). The named production switch-over remains unexecuted in every part. [Production baseline][production] · [Switch-over sequence](release-package.md#production-switch-over-on-davids-word)

## David list

Existing action-board item 11, carried for the record.

> 1. Open the revitalizedacademy project in Netlify.
> 2. Under Builds > Deploy Previews, add the variable named exactly RVA_R12_PREVIEW_PUBLISHABLE_KEY, with the same preview publishable key value David entered in the Codex environment.
> 3. Rebuild the PR #160 deploy preview.
> 4. The published deploy receipt, with a matching /scheduling-build.json at the candidate head, is the evidence the gate has lifted.

## Draft PR proof readback

GitHub inserted `Scheduling Next Round 15 proof · MODE L` immediately before the historical Next14 section of the PR description. An independent GitHub read matched the submitted description. Removing the insertion recovered all 56,192 historical bytes. The title, base, head, open draft status and comparison remained intact. The proof section links the initially verified handoff commit `b187af0f52a9eb99840c663954ff99d16b51fed4`. [Draft PR #160][pr] · [Initial evidence commit](https://github.com/eaglevisiondigital/revitalizedacademy/commit/b187af0f52a9eb99840c663954ff99d16b51fed4)

```json
{"body_match":true,"old_bytes_preserved":true,"metadata_unchanged":true,"old_body_bytes":56192,"new_body_bytes":60277,"insert_bytes":4085,"state":"open","draft":true,"merged":false,"mergeable":true,"base":"main","head_sha":"93be693f7890cf553fb70293ca43dcef34361ead","updated_at":"2026-12-01T11:56:08Z"}
```

`git ls-remote origin refs/heads/main refs/pull/160/head refs/pull/160/merge` independently returned the unchanged GitHub refs.

```text
1c685b61afc511e24e4e410a9ade2608c8790c0c    refs/heads/main
93be693f7890cf553fb70293ca43dcef34361ead    refs/pull/160/head
18dcd66181b7578791d6327e08201fec1a2afe77    refs/pull/160/merge
```

[establishment]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/e9becf7b0c58a7cf9cb990fe5c9e485c835bcabe/docs/engineering/scheduling-next15/s15-1-establishment.md
[gate]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/fb45f291ae96f58350cb93b901eeb502615db7cf/docs/engineering/scheduling-next15/s15-2-gate.md
[local]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/fb45f291ae96f58350cb93b901eeb502615db7cf/docs/engineering/scheduling-next15/s15-2-local-remainder.md
[onepass]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/fb45f291ae96f58350cb93b901eeb502615db7cf/docs/engineering/scheduling-next15/s15-2-one-pass-verification.md
[schema]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/7cbb07646a4823ca7d9807bc9764272b75752a60/docs/engineering/scheduling-next15/s15-3-preview-migration-receipt.md
[checks]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/28952da7c0bcec3f3e222aeddb64f4c30bcc305a/docs/engineering/scheduling-next15/s15-4-merge-readiness.md
[policy]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/56c1990df321d0f1e1750ee55fdbfcd44e2601c0/docs/engineering/scheduling-next15/s15-5-d10-booking-policy.md
[pr]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/160
[deploy]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b0e7d6e8dbb5c8f46eb8ffa
[origin]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b0c1f0ebd18819b88c1e767
[production]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b08f18e7db6bef5873e5d1e
[sql]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/7c453ad845e21e6d75074579ae67104240e9c339/docs/engineering/scheduling-next12/s12-3-production-migration-set.md
[prior]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/031aa799505d0e1c1bccb728db9af9fa0a4b8ec2/docs/engineering/scheduling-next14/release-package.md
[regression]: https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46602393204
[assessment]: https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46602393299
