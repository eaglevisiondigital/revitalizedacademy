# S-1 · Scheduling Follow-Up establishment

The Scheduling Follow-Up release package at SF-5 concludes:

> NOT PRODUCTION READY

It records open preview migration receipts, double-booking proof, the candidate preview and transport, fixture and delivery isolation, the hosted run, and reconciliation against `main`. [SF-5 release package](https://github.com/eaglevisiondigital/revitalizedacademy/blob/0dae096e27628502a32e7d0e77a2123c1e3873b0/docs/engineering/scheduling-followup/release-package.md)

**Named record gap — task transcript and sweep record.** The attachment gives task `6b0d6b58`, a November 30, 2026 final reply, and a sweep finish of 06:41 CST with elapsed time `15m 1s`. The connected Pages search for the task ID, title, and repository returned only `Your guide to pages` with no next cursor. Workspace sources contain the attachment's short task ID and no source transcript or sweep. A fresh read-only request to the Codex task surface `https://chatgpt.com/codex` returned `HTTP/2 403` with `Domain forbidden`. The submitter holds the final reply in the original Codex task and the sweep record owner holds the finish timing. Those are the sources needed for verbatim transcript and timing confirmation. GitHub independently dates the SF-5 consolidation commit `2026-11-30T06:39:52-06:00`. [SF-5 consolidation commit](https://github.com/eaglevisiondigital/revitalizedacademy/commit/0dae096e27628502a32e7d0e77a2123c1e3873b0)

## Follow-Up branches

`git ls-remote origin 'refs/heads/codex/rva-sf-*'` returned these GitHub refs. The records at these full SHAs were read from the fetched Git objects.

| Handoff | GitHub-advertised head and primary record |
| --- | --- |
| SF-1 | `34b1ef63ee496139026ffd29de7e1749f12e09f4` · `refs/heads/codex/rva-sf-1` · [Establishment](https://github.com/eaglevisiondigital/revitalizedacademy/blob/34b1ef63ee496139026ffd29de7e1749f12e09f4/docs/engineering/scheduling-followup/sf-1-establishment.md) |
| SF-2 | `0628455e6cc522120757f9888dc8eeceba816cc6` · `refs/heads/codex/rva-sf-2` · [Preview migration disposition](https://github.com/eaglevisiondigital/revitalizedacademy/blob/0628455e6cc522120757f9888dc8eeceba816cc6/docs/engineering/scheduling-followup/sf-2-preview-migrations.md) |
| SF-3 | `bd41da9ac7436a1e092a33944379c9b176e266c2` · `refs/heads/codex/rva-sf-3` · [Hosted proof](https://github.com/eaglevisiondigital/revitalizedacademy/blob/bd41da9ac7436a1e092a33944379c9b176e266c2/docs/engineering/scheduling-followup/sf-3-hosted-proof.md) |
| SF-4 | `1be38f554505db2d5f54081f2bb9e6e41aa50f25` · `refs/heads/codex/rva-sf-4` · [PR dispositions](https://github.com/eaglevisiondigital/revitalizedacademy/blob/1be38f554505db2d5f54081f2bb9e6e41aa50f25/docs/engineering/scheduling-followup/sf-4-pr-disposition.md) |
| SF-5 | `0dae096e27628502a32e7d0e77a2123c1e3873b0` · `refs/heads/codex/rva-sf-5` · [Release package](https://github.com/eaglevisiondigital/revitalizedacademy/blob/0dae096e27628502a32e7d0e77a2123c1e3873b0/docs/engineering/scheduling-followup/release-package.md) |

## Follow-Up gate state

The SF-2 preview record quotes the connected Supabase management responses for `ferlxtisjxdvkjkgkqiy`. `get_project` returned:

```json
{"error":{"name":"NotFoundException","message":"Project not found"}}
```

`list_branches` returned:

```json
{"error":{"name":"ProtocolError","message":"MCP error -32600: You do not have permission to perform this action"}}
```

The read-back had `"configured_project_ref":null`, `"appointments":null`, `"queried_history_versions":[]`, and `"appointment_indexes":[]`. SF-2 says, “Neither migration was submitted in SF-2.” Both preview receipts and all three double-booking insert cases remained open. The pinned forward files use a host-reservation exclusion constraint, while the specified concurrent appointments-index source and rollback remained a named record gap. [SF-2 receipt and catalog record](https://github.com/eaglevisiondigital/revitalizedacademy/blob/0628455e6cc522120757f9888dc8eeceba816cc6/docs/engineering/scheduling-followup/sf-2-preview-migrations.md#managed-preview-route-and-receipt-state)

SF-3 quotes `"observations_current": true`, `"state": "enforced"`, and `"allowed_hosts": []`. Both the requested hostname and the PR #160 staging alias gave this output and exited 56:

```text
HTTP/1.1 403 Forbidden
curl: (56) CONNECT tunnel failed, response 403
```

The follow-up record says, “No preview user signed in and no fixture operation ran.” The prior `PRE-01 PASS plan=16 steps` was local plan validation. All 16 live acceptance items remained open. Netlify metadata identified the attachment's deployment as PR #92. An immutable deploy and fixture/notification isolation for the scheduling candidate remained open. [SF-3 hosted record](https://github.com/eaglevisiondigital/revitalizedacademy/blob/bd41da9ac7436a1e092a33944379c9b176e266c2/docs/engineering/scheduling-followup/sf-3-hosted-proof.md)

## PR #160 at this round's opening

The GitHub PR connector returned the following opening fields:

```json
{
  "state": "open",
  "merged": false,
  "mergeable": true,
  "draft": true,
  "base": "codex/rva-h09-availability-kanban",
  "base_sha": "61c74e40c5eada1af0c095514f9d47a091c6267a",
  "head": "codex/rva-r12-6",
  "head_sha": "afed8496a80338aa81476397c75654c30f923e5a",
  "merge_commit_sha": "b892f9d5251338465a0e6696e2c617be6a773e30"
}
```

The GitHub-advertised refs returned:

```text
79debed92925b920f9052d9c522a796bbf929223	refs/heads/main
afed8496a80338aa81476397c75654c30f923e5a	refs/pull/160/head
b892f9d5251338465a0e6696e2c617be6a773e30	refs/pull/160/merge
```

GitHub's `mergeable: true` applies to the configured H9 base. The PR's opening body says, “A three-way merge check against `main` at `79debed92925b920f9052d9c522a796bbf929223` found 40 conflicted paths.” An independent `git merge-tree --write-tree --name-only` comparison of the two advertised heads re-established that count. The command exited 1 and `rg -c '^CONFLICT ' "$merge_log"` printed:

```text
merge-tree exit 1
40
```

[PR #160](https://github.com/eaglevisiondigital/revitalizedacademy/pull/160) · [SF-4 previous comparison](https://github.com/eaglevisiondigital/revitalizedacademy/blob/1be38f554505db2d5f54081f2bb9e6e41aa50f25/docs/engineering/scheduling-followup/sf-4-pr-disposition.md#main-reconciliation-and-hosted-gates)

Three opening check jobs were independently re-read from GitHub Actions. The provider job objects contain:

```json
{"id":141706127311,"name":"regression","status":"completed","conclusion":"success"}
{"id":141706152525,"name":"assessment","status":"completed","conclusion":"success"}
{"id":141706152782,"name":"regression","status":"completed","conclusion":"success"}
```

The assessment and later regression workflow runs also returned `"status":"completed","conclusion":"success"` when queried by the full candidate SHA. The SHA query is limited to pull-request runs, so the earlier push regression was read from its run ID separately. [Push regression](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46376805539/job/141706127311) · [Assessment](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46376813709/job/141706152525) · [PR regression](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46376813756/job/141706152782)

## R12 residuals at the Follow-Up finish

| Residual | Disposition from SF-5 and quoted execution |
| --- | --- |
| Edge suite stopped at JSR | “Closed on the integrated head in GitHub CI.” SF-4 quotes `ok \| 51 passed \| 0 failed (343ms)` for the frozen Edge suite at `afed8496a80338aa81476397c75654c30f923e5a`. The local JSR repeat was diagnosed and owned by the Codex environment networking administrator. The JSR manifest probe returned `curl: (56) CONNECT tunnel failed, response 403`. The next local action is restore and verify `jsr.io` manifest egress before a repeat. |
| Ambiguous SQL when editing a seeded purpose | “Behavior closed on the integrated head.” SF-4 quotes `✔ Both founders and authorized admin can configure, with host ownership and matching audit actors (159.768713ms)`, including a seeded-purpose edit by ID and audit actor check. The earlier incident's original failure and linked fix/rerun remain a named record gap held by R12-2/R12-6. |
| Blank form defaults against DB validation | “Behavior closed on the integrated head.” SF-4 quotes `✔ a minimal purpose and default reminder follow database field constraints (147.454002ms)` and `✔ founder scheduling screen persists synthetic setup with the actual scheduling RPCs (1153.089322ms)`. The earlier incident's failure output and issue-level closure remain a named record gap held by R12-3/R12-6. |

[SF-5 residual dispositions](https://github.com/eaglevisiondigital/revitalizedacademy/blob/0dae096e27628502a32e7d0e77a2123c1e3873b0/docs/engineering/scheduling-followup/release-package.md#closing-state-and-owners) · [SF-4 quoted CI evidence](https://github.com/eaglevisiondigital/revitalizedacademy/blob/1be38f554505db2d5f54081f2bb9e6e41aa50f25/docs/engineering/scheduling-followup/sf-4-pr-disposition.md) · [GitHub CI](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46376813756/job/141706152782)
