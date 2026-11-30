# SF-3 hosted scheduling proof

## Part A · Effective allowlist and preview identity

At 6:27–6:28 a.m. CST on November 30, 2026, GitHub reported [draft PR #160](https://github.com/eaglevisiondigital/revitalizedacademy/pull/160) open with head `afed8496a80338aa81476397c75654c30f923e5a` on `codex/rva-r12-6`. The [Round 12 acceptance record](../scheduling-round12/acceptance-record.md) gives `deploy-preview-160--revitalizedacademy-staging.netlify.app` as the PR #160 staging alias. It records that the earlier request to that alias stopped at NET-01 and that the exact immutable candidate still needed verification.

The bundle-named host **is NOT in effect**. The PR #160 staging alias is also absent from the enforced allowlist. `cloud_environment.environment_status` returned these fields for the running engineer environment:

```json
{
  "observations_current": true,
  "spec_revision": "1",
  "observed_spec_revision": "1",
  "network_policy": {
    "mode": "restricted",
    "state": "enforced",
    "allowed_hosts": [],
    "presets": ["package_managers"]
  }
}
```

Filtering the reported `effective_allowed_hosts` for exact and wildcard rules that covered either probed host returned `[]`. The opening task describes a previous settings save. The current environment establishes that neither hostname is in effect here. The earlier settings page's publication history remains unverified.

Both HTTPS HEAD probes used the normal engineer shell and inherited proxy settings, no redirect following and no credentials. Each exited `56`. The status line came from the CONNECT proxy before TLS reached Netlify.

| Probe | Quoted output |
| --- | --- |
| `https://6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app/` | `HTTP/1.1 403 Forbidden` · `curl: (56) CONNECT tunnel failed, response 403` |
| `https://deploy-preview-160--revitalizedacademy-staging.netlify.app/` | `HTTP/1.1 403 Forbidden` · `curl: (56) CONNECT tunnel failed, response 403` |

Netlify `get_deploy` returned the following fields for the bundle-named hostname. Its commit and PR differ from the scheduling candidate.

```json
{
  "id": "6b0c1f0ebd18819b88c1e767",
  "state": "ready",
  "context": "deploy-preview",
  "review_id": 92,
  "branch": "codex/rva-h13-advocate-office-recovery",
  "commit_ref": "af1070f8b969960141b0183fce98e1b403f8b9b2",
  "links": {
    "permalink": "https://6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app"
  }
}
```

The five latest Netlify results on each of the RVA and RVA staging sites yielded no matching candidate branch. The GitHub combined status call at `afed8496a80338aa81476397c75654c30f923e5a` returned `{"statuses":[]}` and the commit subject was `[skip netlify] Record preview migration read-back and final hosted blocker`. The deploy ID and immutable host matching the current candidate remain a named record gap in Netlify deploy metadata, owned by SF-3 (R12-6). The PR #160 alias was the candidate-related transport probe. A provider receipt for the exact candidate SHA must establish the test target before proceeding.

## Part B · Hosted run

SF-2 reported that exact-project metadata returned `{"error":{"name":"NotFoundException","message":"Project not found"}}` and branch lookup returned `{"error":{"name":"ProtocolError","message":"MCP error -32600: You do not have permission to perform this action"}}`. The exact-ref catalog evidence showed `"queried_history_versions":[]` and `"appointment_indexes":[]`. Both migration receipts are outstanding, so the live sequence did not start. The Part A transport probes are separate from NET-01 and give no hosted runtime or project binding evidence. No preview user signed in and no fixture operation ran.

The local plan validation reproduced the checked-in order at the opening candidate SHA. It emitted:

```text
PRE-01 PASS plan=16 steps project=ferlxtisjxdvkjkgkqiy origin=https://deploy-preview-160--revitalizedacademy-staging.netlify.app candidate=afed8496a80338aa81476397c75654c30f923e5a
NET-01 BOUNDARY first outbound request is GET /runtime-config.js from the exact preview origin; no request or sign-in made
```

The hosted acceptance status below uses the exact step IDs in the [Round 12 plan](../scheduling-round12/hosted-acceptance.md).

| Step | Hosted result | Evidence state |
| --- | --- | --- |
| PRE-01 · Load the acceptance plan | FAIL — not run live | Local validation quoted above. |
| NET-01 · Check the deployed runtime binding | FAIL — not run | Part A only, CONNECT 403 before Netlify. No runtime config requested. |
| NET-02 · Check the preview Auth host | FAIL — not run | No hosted Auth request. |
| PRE-02 · Match deploy, migration, fixtures and outbound controls | FAIL — not run | Exact deploy and migration receipts missing. Fixture and notification isolation unverified. |
| RLS-01 · Start anonymous | FAIL — not run | No browser or API session opened. |
| FOUNDER-01 · Configure the first founder | FAIL — not run | No purpose, weekly window, closure or copy operation ran. |
| FOUNDER-02 · Configure the second founder | FAIL — not run | No limited window created. |
| RLS-02 · Verify configuration roles | FAIL — not run | No hosted access or denial result. |
| BOOK-01 · Book a Three-way call as a Health Advocate | FAIL — not run | No hosted booking. |
| CAL-01 · Check the same booking in the calendar and appointment board | FAIL — not run | No hosted calendar or status-column evidence. |
| BOOK-02 · Reject a stale competing booking | FAIL — not run | No hosted `SLOT_TAKEN` or duplicate-count evidence. |
| BOOK-03 · Book the other seeded purposes | FAIL — not run | No meet-and-greet, consultation or separation fixture bookings. |
| FOUNDER-03 · Warn before conflicting availability changes | FAIL — not run | No conflict-warning response or booking preservation evidence. |
| WORK-01 · Assign a task and verify combined My Work | FAIL — not run | No task assignment or follow-up observation. |
| RLS-03 · Verify cross-advocate appointment and task isolation | FAIL — not run | No hosted own, participant or cross-advocate observations. |
| CLOSE-01 · Record and close the fixture run | FAIL — not run | No hosted fixture records or sign-out events. |

## Part C · Packaged David step

1. Open the ChatGPT Codex environment settings for the revitalizedacademy environment.
2. Open Public internet access.
3. In the field "Additional allowed domains" (the restricted HTTP custom host list), confirm this exact entry is present, character for character: 6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app (note the double hyphen between e767 and revitalizedacademy).
4. Click Publish, not Save draft; a saved draft does not take effect.
5. Confirm the settings page shows the published state with the entry listed.

Verify afterward from the engineer environment with a fresh HTTPS probe. Quote the remote HTTP status line once it replaces `curl: (56) CONNECT tunnel failed, response 403`.

These clicks cover the PR #92 hostname. The PR #160 alias was separately denied. SF-3 owns binding the current candidate to a verified immutable Netlify preview and supplying its exact hostname for the published grant. A fresh engineer-environment probe to that host and the SF-2 migration receipts are needed ahead of the live acceptance sequence. SF-3 also owns verifying preview fixture identity and notification isolation before sign-in, as required by PRE-02.
