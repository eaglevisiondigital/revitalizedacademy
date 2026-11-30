# S2-1 scheduling-next finish and current candidate

## Prior task record

The bundle reports that Scheduling Next task `6b0dbc28-c0bc-83ea-83d7-4664befe2011` was submitted at 12:10:51 p.m. CST on November 30, 2026 and finished at 12:32 p.m. CST. It attributes `21m 55s`, `7 subagents done` and “scheduling ready but cannot be proven without booking proof” to the sweep record. The GitHub release package opens with `**NOT PRODUCTION READY**`. Its branch head has author and commit timestamp `2026-11-30T12:31:28-06:00`. [Prior release package][s5] · [S-5 commit](https://github.com/eaglevisiondigital/revitalizedacademy/commit/38a98e28825a399488d43bc7658536c1d0213582)

**Named record gap — original final reply and sweep.** Both candidate Codex task URLs, `/codex/tasks/6b0dbc28-c0bc-83ea-83d7-4664befe2011` and `/codex/tasks/task_6b0dbc28-c0bc-83ea-83d7-4664befe2011`, returned `HTTP/2 403` from this environment. Reading the `/codex` surface returned `Domain forbidden`. Connected Pages searches for the full task ID and `ReVitalized Academy Scheduling Next` each returned `Your guide to pages` and `next_cursor: null`. The verbatim final reply, submission and finish times, runtime, subagent count, and the sweep's wording are absent from the independent records available here. The task submitter holds the original reply in the Codex task. The sweep record owner holds the independent timing and discrepancy notes. The following sections quote the GitHub handoff evidence independently.

## Prior handoff heads and outcomes

`git ls-remote origin 'refs/heads/codex/rva-sn*'` returned the following five prior handoff refs. All recorded abbreviations match the full GitHub heads. I read the files directly from each fetched Git object.

```text
2672c403429b11a86376b0816187b2a393408660	refs/heads/codex/rva-sn-1
6658e4ff47b00f490b67c686b28a6e3467238008	refs/heads/codex/rva-sn-2
3f645bdc38ceede3595a7e0276bf2badaf337783	refs/heads/codex/rva-sn-3
544c9bb683659762adb3ea4e41624910434f83cd	refs/heads/codex/rva-sn-4
38a98e28825a399488d43bc7658536c1d0213582	refs/heads/codex/rva-sn-5
```

| Handoff | Outcome as recorded |
| --- | --- |
| S-1 | “Hosted work CANNOT run now.” The earlier Follow-Up reply and sweep were also recorded as a named record gap. [Establishment][s1] · [Allowlist][s1-probe] |
| S-2 | “This round submitted no migration or test insert and obtained no provider receipt.” The source filenames and full SQL were pinned, and the specified concurrent index was recorded as a separate source gap. [Migration receipt and owner action][s2] |
| S-3 | “The S-1 result closed this handoff in the blocked form. No live acceptance step ran. S-2 reported no provider receipt.” [Hosted steps and owner action][s3] |
| S-4 | “The close count is zero. The advertised merge ref joins both expected heads and its tree exactly matches the candidate.” The exact-head Netlify status was `failure`. [PR reconciliation][s4] |
| S-5 | `**NOT PRODUCTION READY**`. The single release package combines all five evidence records, proof ownership, preview unblock actions, the matched SQL and rollback set, and the ordered future production release. [Release package][s5] |

## Prior allowlist conclusion and verbatim probes

> Hosted work CANNOT run now.

The S-1 record quotes `"observations_current": true`, `"mode": "restricted"`, `"state": "enforced"`, `"allowed_hosts": []`, `"presets": ["package_managers"]`, and an exact/wildcard effective-host match of `[]`. It reports that each command exited 56 and carries this output for every host. [Prior allowlist evidence][s1-probe]

```text
curl: (56) CONNECT tunnel failed, response 403
0 000
```

| Host in the prior record | Exact error and status output |
| --- | --- |
| `6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app` | `curl: (56) CONNECT tunnel failed, response 403` / `0 000` |
| `deploy-preview-160--revitalizedacademy-staging.netlify.app` | `curl: (56) CONNECT tunnel failed, response 403` / `0 000` |
| `ferlxtisjxdvkjkgkqiy.supabase.co` | `curl: (56) CONNECT tunnel failed, response 403` / `0 000` |
| `r12g2-recovery--revitalizedacademy.netlify.app` | `curl: (56) CONNECT tunnel failed, response 403` / `0 000` |
| `6b0d7f3eac2b1998e8274e29--revitalizedacademy.netlify.app` | `curl: (56) CONNECT tunnel failed, response 403` / `0 000` |
| `deploy-preview-160--revitalizedacademy.netlify.app` | `curl: (56) CONNECT tunnel failed, response 403` / `0 000` |

The prior S-1 record calls the first host PR #92, identifies the second as the historical candidate-related staging alias, and says “No candidate association for this hostname was established” of the sixth at S-1. The prior S-4 record later identifies the sixth as the alias of the failed exact-head build. The prior S-1 record gives no probe to that build's later immutable permalink. [Prior allowlist evidence][s1-probe] · [S-4 provider evidence][s4]

## Prior migration receipt

Both forward files were named and pinned. The source states, “The SF-2 record names the files verbatim as `20261130051859_round12_scheduling_rules.sql` and `20261130051918_round12_calendar_and_project_tasks.sql`.” [Prior S-2 naming][s2] · [Full prior SQL](https://github.com/eaglevisiondigital/revitalizedacademy/blob/6658e4ff47b00f490b67c686b28a6e3467238008/docs/engineering/scheduling-next/s-2-migration-sql.md)

Prior S-2 quotes R12-6 on the original route and read-back:

> Two managed applications of the pinned rules migration to `ferlxtisjxdvkjkgkqiy` ended when the execution runtime reset before returning a provider receipt. The subsequent read-back at 1:49 a.m. CST on November 30 found the same 213 ledger entries ending at `20261128142526`. Both Round 12 tables and both configuration/task RPCs were absent. The dependent calendar and task migration awaits the rules migration.

Prior S-2 identifies the original exact write invocation and provider response as absent. SF-2's read-only management preflight used `get_project` and `list_branches`. S-2's own discovery called `get_project({"id":"ferlxtisjxdvkjkgkqiy"})`, returned the first result again, and did not find the project ref among 12 visible projects. [Prior S-2 route record][s2]

```json
{"error":{"name":"NotFoundException","message":"Project not found"}}
{"error":{"name":"ProtocolError","message":"MCP error -32600: You do not have permission to perform this action"}}
```

The prior catalog returned `"configured_project_ref":null`, `"appointments":null`, `"queried_history_versions":[]`, and `"appointment_indexes":[]`. Prior S-2 states, “This round submitted no migration or test insert and obtained no provider receipt.” The two pinned scheduling files contain a host-reservation exclusion constraint. The `public.appointments` concurrent-index file, old index name and rollback remain unnamed and absent. The receipt and all three insert cases remained open. [Prior S-2 source gap and receipt][s2]

## Prior hosted acceptance by step

The S-3 record says “No live acceptance step ran.” Its evidence column is quoted below. [Prior S-3 acceptance][s3]

| Step | Hosted result | Evidence state |
| --- | --- | --- |
| 1. Anonymous landing | FAIL (not run) | CONNECT 403 prevented reaching the Netlify origin. |
| 2. Founder fixture sign-in | FAIL (not run) | No preview fixture session. |
| 3. Founder one saves a call purpose | FAIL (not run) | No hosted purpose fields or record ID. |
| 4. Founder one configures recurring and date-specific windows | FAIL (not run) | No hosted window settings or record IDs. |
| 5. Founder two saves a limited window | FAIL (not run) | No hosted founder two window ID. |
| 6. Founder capability with no active windows | FAIL (not run) | No hosted empty-availability observation. |
| 7. Preview as advocate and active purpose visibility | FAIL (not run) | No hosted founder preview, purpose list, or slot observations. |
| 8. Health Advocate books a three-way call | FAIL (not run) | No hosted booking confirmation or ID. |
| 9. Generated Team Calendar entry | FAIL (not run) | No hosted calendar entry or ID. |
| 10. Competing booking returns `SLOT_TAKEN` and creates no duplicate | FAIL (not run) | No hosted rejection or duplicate count. No S-2 index receipt. |
| 11. Generated follow-up to-dos in My Work | FAIL (not run) | No hosted follow-up task IDs. |
| 12. Appointment board status | FAIL (not run) | No hosted column or booking observation. |
| 13. Meet and greet and consultation bookings | FAIL (not run) | No hosted booking IDs. |
| 14. Future-only availability change and named conflict | FAIL (not run) | No hosted conflict label or before-and-after booking observation. |
| 15. Configuration change audit log | FAIL (not run) | No hosted audit event ID. |
| 16. Advocate booking isolation and configuration permissions | FAIL (not run) | No hosted role, booking, or permission responses. |
| 17. Assigned Kanban task in combined My Work | FAIL (not run) | No hosted task ID or assignee observation. |
| 18. Sign-out | FAIL (not run) | No preview fixture session was opened. |

## Prior candidate finish and release package

Prior S-4 states, “GitHub returned `state: open`, `draft: true`, `mergeable: true`, `base: main`, `head_sha: b6aa796d5ece46bf8fa55d4ebe032d9bdaa10cf1` and `merge_commit_sha: c5856c2c5534a52ced2e4dcb4f55a9a2788aa464`. The close count is zero.” It reconciled 40 opening paths from head `afed8496a80338aa81476397c75654c30f923e5a` against main. Main remained `79debed92925b920f9052d9c522a796bbf929223`. [Prior S-4 merge evidence][s4]

| Prior exact-head check | Prior release package output |
| --- | --- |
| Backend and public regression gate `46483666446` | `status: completed`, `conclusion: success`. Frontend `ℹ pass 113`, `ℹ fail 0`, `ℹ skipped 0`. Database `ℹ pass 266`, `ℹ fail 0`, `ℹ skipped 0`. Frozen Deno `ok \| 40 passed \| 0 failed (112ms)`. [Job][regression] |
| Assessment regression checks `46483666417` | `status: completed`, `conclusion: success`. `# tests 20`, `# pass 20`, `# fail 0`, `# skipped 0`. [Job][assessment] |
| Netlify Deploy Preview | `"context":"netlify/revitalizedacademy/deploy-preview","state":"failure"`. [Deploy][deploy] |

The prior Netlify record for deploy `6b0dbeff3a693f25d01bec26` gives `updated_at: 2026-11-30T18:23:08.328Z` (12:23:08 p.m. CST), `state: error`, `published_at: null`, and `Failed during stage 'building site': Build script returned non-zero exit code: 2`. Prior S-4 says the exact provider-side exception was absent from the connected deploy record and cites the lookup `No env var found matching key: RVA_R12_PREVIEW_PUBLISHABLE_KEY`. [Prior build disposition][s4] · [Deploy][deploy]

The prior package is `docs/engineering/scheduling-next/release-package.md` at `38a98e28825a399488d43bc7658536c1d0213582`. It contains the closing state table, per-handoff evidence, David's exact environment action, the preview receipt owner's exact action and queries, a four-file migration/rollback match, and the ordered release steps. It uses the negative verdict shown above. It describes the frozen Edge behavior as “Closed in exact-head CI” and the two local acceptance behaviors as “Behavior closed.” It preserves named gaps for the original residual incident receipts, distinguishes transport from build state, and assigns owners for the open hosted and migration work. [Prior release package][s5]

**The sweep's R12 conflict is unspecified.** The supplied bundle does not identify what the sweep called a conflict and neither the original sweep nor the prior final reply was available. Independent GitHub records do show scope changes. The Round 12 record has frontend `pass 540`, `fail 0`, `skipped 27` and DB `pass 266`. Prior S-4 reports frontend 113/0/0 and DB 266/0, and attributes the frontend delta to the reviewed 12-file production port. This difference has its own explanation and the sweep's intended discrepancy remains a named gap held by the sweep record owner. [Round 12 acceptance][r12] · [Prior S-4 check reconciliation][s4]

## PR #160 re-read at the opening of this round

The GitHub PR metadata returned the following selected fields.

```json
{
  "number": 160,
  "state": "open",
  "merged": false,
  "mergeable": true,
  "draft": true,
  "base": "main",
  "base_sha": "79debed92925b920f9052d9c522a796bbf929223",
  "head": "codex/rva-r12-6",
  "head_sha": "b6aa796d5ece46bf8fa55d4ebe032d9bdaa10cf1",
  "merge_commit_sha": "c5856c2c5534a52ced2e4dcb4f55a9a2788aa464"
}
```

GitHub advertised the PR head and merge ref. The fetched merge parents were the exact `main` and candidate heads above. `git merge-tree --write-tree --name-only origin/main origin/codex/rva-r12-6` completed with tree `35b019460d80f0b9ffffd5e5ecd13125eff059f7` and zero conflicted paths. `git merge-base --is-ancestor origin/main origin/codex/rva-r12-6` printed `ancestor exit=0`. `git diff --exit-code origin/codex/rva-r12-6 origin/pr/160/merge` printed `merge ref tree diff exit=0`. [PR #160][pr]

```text
b6aa796d5ece46bf8fa55d4ebe032d9bdaa10cf1	refs/pull/160/head
c5856c2c5534a52ced2e4dcb4f55a9a2788aa464	refs/pull/160/merge
```

The GitHub Actions workflow and job read-backs returned the following fields. The separate combined commit status reported the exact-head preview failure.

```json
{"id":46483666446,"name":"Backend and public regression gate","status":"completed","conclusion":"success"}
{"id":46483666417,"name":"Assessment regression checks","status":"completed","conclusion":"success"}
{"id":142077384900,"name":"regression","status":"completed","conclusion":"success"}
{"id":142077384849,"name":"assessment","status":"completed","conclusion":"success"}
{"context":"netlify/revitalizedacademy/deploy-preview","state":"failure","target_url":"https://app.netlify.com/projects/revitalizedacademy/deploys/6b0dbeff3a693f25d01bec26"}
```

[Regression job][regression] · [Assessment job][assessment] · [Deploy][deploy]

Netlify re-read deploy `6b0dbeff3a693f25d01bec26` with `review_id: 160`, `commit_ref: b6aa796d5ece46bf8fa55d4ebe032d9bdaa10cf1`, `context: deploy-preview`, `state: error`, `published_at: null`, `updated_at: 2026-11-30T18:23:08.328Z`, and `error_message: Failed during stage 'building site': Build script returned non-zero exit code: 2`. It names `6b0dbeff3a693f25d01bec26--revitalizedacademy.netlify.app` as the exact deploy permalink and `deploy-preview-160--revitalizedacademy.netlify.app` as its alias. [Deploy][deploy] · [Current probe record](s2-1-allowlist-probe.md)

[s1]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/2672c403429b11a86376b0816187b2a393408660/docs/engineering/scheduling-next/s-1-establishment.md
[s1-probe]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/2672c403429b11a86376b0816187b2a393408660/docs/engineering/scheduling-next/s-1-allowlist-probe.md
[s2]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/6658e4ff47b00f490b67c686b28a6e3467238008/docs/engineering/scheduling-next/s-2-preview-migrations.md
[s3]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/3f645bdc38ceede3595a7e0276bf2badaf337783/docs/engineering/scheduling-next/s-3-hosted-acceptance.md
[s4]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/544c9bb683659762adb3ea4e41624910434f83cd/docs/engineering/scheduling-next/s-4-main-reconciliation.md
[s5]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/38a98e28825a399488d43bc7658536c1d0213582/docs/engineering/scheduling-next/release-package.md
[r12]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/b6aa796d5ece46bf8fa55d4ebe032d9bdaa10cf1/docs/engineering/scheduling-round12/acceptance-record.md
[pr]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/160
[regression]: https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46483666446/job/142077384900
[assessment]: https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46483666417/job/142077384849
[deploy]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b0dbeff3a693f25d01bec26
