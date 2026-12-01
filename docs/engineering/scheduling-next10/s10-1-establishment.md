# S10-1 · Scheduling Next Round 9 establishment · MODE A

Required evidence surfaces before collection are GitHub for source and branch records, the Codex task surface for the standalone next9 record, the Cloud Environment control plane and LOCAL for the by-name build input, and HOSTED PREVIEW for the opening transport results. The opening transport evidence is carried from the specified diagnostic and S10-2 confirmation.

## Opening gate

GATE OPEN.

R26-1’s named diagnostic was available and covered both corrected preview hosts. Its scheduling-relevant readback and receipt lines follow verbatim. [R26-1 opening network diagnostic](https://github.com/eaglevisiondigital/revitalizedacademy/blob/e2a5307edc8f6994ad9dd3ad818216e69f68ea35/docs/operations/r26g-1-reconciliation-20261201.md#opening-network-diagnostic)

At 01:28 CST on December 1, `cloud_environment.environment_status({})` for this executing instance reported `observations_current=true`, `observed_spec_revision=1`, and `network_policy.mode=restricted, network_policy.state=enforced`. The source version equaled the latest published version. The configured `network_policy.allowed_hosts` list is complete as quoted:

```text
6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app
6b0dbeff3a693f25d01bec26--revitalizedacademy.netlify.app
```

Each origin received an unauthenticated root GET with `curl -sS --max-time 20 --output /dev/null --dump-header - --write-out 'http=%{http_code} connect=%{http_connect} redirect=%{redirect_url} exit=%{exitcode}\\n' "https://$host/"`. The shell clock used `TZ=America/Chicago`.

| CST | Surface | Exact result |
| --- | --- | --- |
| 01:28:06 | HOSTED PREVIEW `6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app` | Proxy `HTTP/1.1 200 OK`, origin `HTTP/2 200`, `http=200 connect=200 redirect= exit=0`, Netlify request `01M8R81WD6RVVNA92Q4W7NP7YJ`. |
| 01:28:06 | HOSTED PREVIEW `6b0dbeff3a693f25d01bec26--revitalizedacademy.netlify.app` | Proxy `HTTP/1.1 200 OK`, origin `HTTP/2 500`, `http=500 connect=200 redirect= exit=0`, Netlify request `01M8R81WVQPBQ3NCKGV6FTX8GJ`. Earlier December 1 01:07:16 CST GET body: `Error - Request ID: 01M8R6VR41WA9V3Y0Z9889E13Z`. |

> The 500 origin is a distinct `deploy-preview` build, PR #160, branch `codex/rva-r12-6`, commit `b6aa796d5ece46bf8fa55d4ebe032d9bdaa10cf1`, `state=error`, zero available functions. Its deploy error states “Failed during stage 'building site': Build script returned non-zero exit code: 2”.

> Scheduling Release Engineering owns opening failed Netlify Deploy #160 → Build log → building site, locating the exit-2 command, and repairing it under Scheduling's charter.

S10-2 confirmed both corrected host results from this environment. Its effective list, command and full confirmation are recorded at the verified opening commit. [S10-2 gate evidence](https://github.com/eaglevisiondigital/revitalizedacademy/blob/3749c8ee33ee297a5f273d051a21929f8112a2c5/docs/engineering/scheduling-next10/s10-2-hosted-gate.md)

MODE A, hosted work CAN run now (the readback is non-empty and both corrected Netlify preview probes return origin status lines).

### Current execution environment readback

`cloud_environment.environment_status({})` returned these fields before the fresh probes. The array contents and order are verbatim.

```json
{
  "environment_id": "ccarenv_b64_Y2NhcmVudl8zZWNmZDY4NWYwZmM4MTkxYjU1Yjk2YzM5MjY3MWQ4NQ",
  "observations_current": true,
  "observed_spec_revision": "1",
  "network_policy": {
    "mode": "restricted",
    "state": "enforced",
    "allowed_hosts": [
      "6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app",
      "6b0dbeff3a693f25d01bec26--revitalizedacademy.netlify.app"
    ],
    "effective_allowed_hosts": [
      "6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app",
      "6b0dbeff3a693f25d01bec26--revitalizedacademy.netlify.app",
      "aka.ms",
      "api.nuget.org",
      "apt.buildkite.com",
      "apt.llvm.org",
      "archive.apache.org",
      "archive.ubuntu.com",
      "auth.docker.io",
      "azuresearch-usnc.nuget.org",
      "azuresearch-ussc.nuget.org",
      "bcr.bazel.build",
      "bitbucket.org",
      "buf.build",
      "builds.dotnet.microsoft.com",
      "builds.hex.pm",
      "cache.ruby-lang.org",
      "cdn.cocoapods.org",
      "cdn.jsdelivr.net",
      "cdn.quay.io",
      "cdn01.quay.io",
      "cdn02.quay.io",
      "cdn03.quay.io",
      "cdn04.quay.io",
      "cdn05.quay.io",
      "cdn06.quay.io",
      "codeload.github.com",
      "conda.anaconda.org",
      "cpan.metacpan.org",
      "cpan.org",
      "crates.io",
      "d3fo0g5hm7lbuv.cloudfront.net",
      "deb.debian.org",
      "deb.nodesource.com",
      "developer.download.nvidia.com",
      "dl.google.com",
      "dl.k8s.io",
      "dlcdn.apache.org",
      "dot.net",
      "download-r2.pytorch.org",
      "download.eclipse.org",
      "download.oracle.com",
      "download.pytorch.org",
      "download.swift.org",
      "downloads.gradle.org",
      "downloads.haskell.org",
      "downloads.sourceforge.net",
      "eu.git.appgardenapps.dev",
      "eu.git.chatgpt-team.site",
      "eu.git.chatgpt.site",
      "files.pythonhosted.org",
      "gcr.io",
      "get-ghcup.haskell.org",
      "get.rvm.io",
      "ghcr.io",
      "git.appgardenapps.com",
      "git.appgardenapps.dev",
      "git.chatgpt-team.site",
      "git.chatgpt.site",
      "github-cloud.githubusercontent.com",
      "github-cloud.s3.amazonaws.com",
      "github.com",
      "gitlab.com",
      "globalcdn.nuget.org",
      "go.dev",
      "goproxy.io",
      "hackage.haskell.org",
      "hex.pm",
      "index.crates.io",
      "jcenter.bintray.com",
      "lfs.github.com",
      "mcr.microsoft.com",
      "mirror.bazel.build",
      "nodejs.org",
      "nuget.org",
      "packagecloud.io",
      "packages.microsoft.com",
      "pkg-containers.githubusercontent.com",
      "pkgconfig.freedesktop.org",
      "pkgs.k8s.io",
      "plugins-artifacts.gradle.org",
      "plugins.gradle.org",
      "ports.ubuntu.com",
      "ppa.launchpad.net",
      "ppa.launchpadcontent.net",
      "prod-cdn.packages.k8s.io",
      "production.cloudfront.docker.com",
      "proxy.golang.org",
      "pub.dev",
      "pypi.org",
      "pypi.python.org",
      "quay.io",
      "raw.githubusercontent.com",
      "registry-1.docker.io",
      "registry.bower.io",
      "registry.npmjs.org",
      "registry.terraform.io",
      "registry.yarnpkg.com",
      "release-assets.githubusercontent.com",
      "releases.bazel.build",
      "releases.hashicorp.com",
      "repo.anaconda.com",
      "repo.hex.pm",
      "repo.maven.apache.org",
      "repo.packagist.org",
      "repo1.maven.org",
      "rubygems.org",
      "security.debian.org",
      "security.ubuntu.com",
      "services.gradle.org",
      "sh.rustup.rs",
      "sourceforge.net",
      "static.crates.io",
      "static.rust-lang.org",
      "sum.golang.org",
      "us.git.appgardenapps.dev",
      "us.git.chatgpt-team.site",
      "us.git.chatgpt.site",
      "www.6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app",
      "www.6b0dbeff3a693f25d01bec26--revitalizedacademy.netlify.app",
      "www.aka.ms",
      "www.bitbucket.org",
      "www.buf.build",
      "www.cpan.org",
      "www.crates.io",
      "www.d3fo0g5hm7lbuv.cloudfront.net",
      "www.dot.net",
      "www.gcr.io",
      "www.ghcr.io",
      "www.github-cloud.githubusercontent.com",
      "www.github-cloud.s3.amazonaws.com",
      "www.github.com",
      "www.gitlab.com",
      "www.go.dev",
      "www.goproxy.io",
      "www.hex.pm",
      "www.nodejs.org",
      "www.nuget.org",
      "www.packagecloud.io",
      "www.pkg-containers.githubusercontent.com",
      "www.pkgconfig.freedesktop.org",
      "www.pub.dev",
      "www.pypi.org",
      "www.quay.io",
      "www.raw.githubusercontent.com",
      "www.release-assets.githubusercontent.com",
      "www.rubygems.org",
      "www.sourceforge.net"
    ]
  }
}
```

### Fresh confirmation

Ran once per host on December 1, 2026 using the execution environment’s normal HTTPS route and the prior round’s HEAD method. The command writes the returned headers to a temporary path and reports the response and CONNECT codes. The status lines and request IDs are quoted below.

```sh
curl -sS -I --connect-timeout 8 --max-time 15 -o "$rva_probe_headers" \
  --write-out 'http=%{http_code} connect=%{http_connect} redirect=%{redirect_url} exit=%{exitcode}\n' \
  "https://$rva_probe_host/"
```

### 01:36:39 CST · `6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app`

```text
http=200 connect=200 redirect= exit=0
HTTP/1.1 200 OK
HTTP/2 200
x-nf-request-id: 01M8R8HHDGAW5NQRSHH7MN4HWB
```

### 01:36:39 CST · `6b0dbeff3a693f25d01bec26--revitalizedacademy.netlify.app`

```text
http=500 connect=200 redirect= exit=0
HTTP/1.1 200 OK
HTTP/2 500
x-nf-request-id: 01M8R8HJ29446M5MFBNA78ES4K
```

### 01:36:40 CST · `ferlxtisjxdvkjkgkqiy.supabase.co`

```text
curl: (56) CONNECT tunnel failed, response 403
http=000 connect=403 redirect= exit=56
HTTP/1.1 403 Forbidden
```

The exact preview Supabase host returned a CONNECT 403 under the enforced configuration. The two Netlify origins returned application status lines. The old #160 build’s HTTP 500 and the unpublished exact-head build are separate publication evidence. Scheduling Release Engineering owns the exact-head publication receipt. Preview database work remains dependent on a verified authorized route to the preview project.

## Round 9 task record and published close

On December 1 at 01:37:16 CST, a read-only HTTPS request to the direct next9 task used `curl --silent --show-error --max-time 12 --output <scratch-path> --write-out 'http=%{http_code} connect=%{http_connect} exit=%{exitcode}\n' https://chatgpt.com/codex/tasks/6b0e2b75-ab18-83ea-854e-ac3c6b6bf01c` and returned the lines below. [Original task](https://chatgpt.com/codex/tasks/6b0e2b75-ab18-83ea-854e-ac3c6b6bf01c)

~~~~text
http=403 connect=200 exit=0
Domain forbidden
~~~~

**Named record gap.** The direct Codex task transcript, verbatim standalone final reply, handoff messages outside the committed artifacts, and task-only timing, worked duration and agent completion evidence belong to the next9 task submission. The original task holder and DT as courier sweep owner hold that record. The attached next10 sweep reports a November 30, 2026 20:17 CST close and 11m 57s duration. GitHub independently establishes the committed engineering close and branch evidence. [Original task](https://chatgpt.com/codex/tasks/6b0e2b75-ab18-83ea-854e-ac3c6b6bf01c) · [Committed release package](https://github.com/eaglevisiondigital/revitalizedacademy/blob/95ca9057ed5b45c3da6ddaf5516d2bd70fd95d05/docs/engineering/scheduling-next9/release-package.md)

S9-6’s exact published verdict and lead paragraph follow.

~~~~markdown
**MODE B: NOT PRODUCTION READY**

The hosted booking proof is at **0/18**. Preview publication, the preview migration and concurrent-index receipts, and D10 native delivery and roster proof remain open. The candidate remains `629210135fc51db2b51797ad941467c0ddf90326`. GitHub reports open, draft, unmerged and mergeable against `main` at `79debed92925b920f9052d9c522a796bbf929223`. Both existing Actions workflows passed. Netlify reports an unpublished exact-head Deploy Preview. The round ends on the committed one-pass verification package. No scheduling round past next9 is chartered without a non-403 probe. [Draft PR #160][pr] · [Exact closing read-back][s9-4] · [One-pass verification][one-pass]
~~~~

[Committed Round 9 close](https://github.com/eaglevisiondigital/revitalizedacademy/blob/95ca9057ed5b45c3da6ddaf5516d2bd70fd95d05/docs/engineering/scheduling-next9/release-package.md)

## GitHub branch and PR state

`git ls-remote origin 'refs/heads/codex/rva-sn9-*' refs/heads/main refs/heads/codex/rva-r12-6 refs/pull/160/head refs/pull/160/merge` returned the following. The five SHAs in S9-6’s record match GitHub, and the S9-6 SHA matches the endpoint named in the sweep. [Draft PR #160](https://github.com/eaglevisiondigital/revitalizedacademy/pull/160) · [Round 9 branch register](https://github.com/eaglevisiondigital/revitalizedacademy/blob/95ca9057ed5b45c3da6ddaf5516d2bd70fd95d05/docs/engineering/scheduling-next9/release-package.md)

~~~~text
629210135fc51db2b51797ad941467c0ddf90326	refs/heads/codex/rva-r12-6
a0ac417f09767de37308db42414704ffce0ea8af	refs/heads/codex/rva-sn9-1
732016fec5c56cde8acd4aee36c1a1e5c4d5264a	refs/heads/codex/rva-sn9-2
981a9d1d949eeb486edaee492b12b852213b3716	refs/heads/codex/rva-sn9-3
5508c8690fb8114a862539a620037462fcd41704	refs/heads/codex/rva-sn9-4
e733854a92b3ceead85d85c3f2d8ac87392edd3b	refs/heads/codex/rva-sn9-5
95ca9057ed5b45c3da6ddaf5516d2bd70fd95d05	refs/heads/codex/rva-sn9-6
1c685b61afc511e24e4e410a9ade2608c8790c0c	refs/heads/main
629210135fc51db2b51797ad941467c0ddf90326	refs/pull/160/head
ccb3a7ac4ae98be46759e8b9c503a548d5d6eba4	refs/pull/160/merge
~~~~

| Handoff | GitHub-verified branch head | Published record |
| --- | --- | --- |
| S9-1 · `codex/rva-sn9-1` | `a0ac417f09767de37308db42414704ffce0ea8af` | [S9-1 original](https://github.com/eaglevisiondigital/revitalizedacademy/blob/a0ac417f09767de37308db42414704ffce0ea8af/docs/engineering/scheduling-next9/s9-1-establishment.md) |
| S9-2 · `codex/rva-sn9-2` | `732016fec5c56cde8acd4aee36c1a1e5c4d5264a` | [S9-2 original](https://github.com/eaglevisiondigital/revitalizedacademy/blob/732016fec5c56cde8acd4aee36c1a1e5c4d5264a/docs/engineering/scheduling-next9/s9-2-hosted-probe.md) |
| S9-3 · `codex/rva-sn9-3` | `981a9d1d949eeb486edaee492b12b852213b3716` | [S9-3 original](https://github.com/eaglevisiondigital/revitalizedacademy/blob/981a9d1d949eeb486edaee492b12b852213b3716/docs/engineering/scheduling-next9/s9-3-preview-migration-receipt.md) |
| S9-4 · `codex/rva-sn9-4` | `5508c8690fb8114a862539a620037462fcd41704` | [S9-4 original](https://github.com/eaglevisiondigital/revitalizedacademy/blob/5508c8690fb8114a862539a620037462fcd41704/docs/engineering/scheduling-next9/s9-4-merge-readiness.md) |
| S9-5 · `codex/rva-sn9-5` | `e733854a92b3ceead85d85c3f2d8ac87392edd3b` | [S9-5 original](https://github.com/eaglevisiondigital/revitalizedacademy/blob/e733854a92b3ceead85d85c3f2d8ac87392edd3b/docs/engineering/scheduling-next9/s9-5-d10-booking-policy.md) |
| S9-6 · `codex/rva-sn9-6` | `95ca9057ed5b45c3da6ddaf5516d2bd70fd95d05` | [S9-6 original](https://github.com/eaglevisiondigital/revitalizedacademy/blob/95ca9057ed5b45c3da6ddaf5516d2bd70fd95d05/docs/engineering/scheduling-next9/release-package.md) |

GitHub’s authenticated PR metadata and independently read remote refs establish the original review state. GitHub returns `mergeable: true` with the historical base in the PR response. The live `main` ref is `1c685b61afc511e24e4e410a9ade2608c8790c0c`. The published merge ref still points to the historical merge tree, so S10-4 owns conflict and exact-candidate check reconciliation against today’s `main`. [Draft PR #160](https://github.com/eaglevisiondigital/revitalizedacademy/pull/160) · [Live opening main](https://github.com/eaglevisiondigital/revitalizedacademy/commit/1c685b61afc511e24e4e410a9ade2608c8790c0c)

~~~~json
{
  "state": "open",
  "draft": true,
  "merged": false,
  "mergeable": true,
  "base": "main",
  "base_sha": "79debed92925b920f9052d9c522a796bbf929223",
  "head": "codex/rva-r12-6",
  "head_sha": "629210135fc51db2b51797ad941467c0ddf90326",
  "merge_commit_sha": "ccb3a7ac4ae98be46759e8b9c503a548d5d6eba4",
  "updated_at": "2026-12-01T07:02:39Z",
  "url": "https://github.com/eaglevisiondigital/revitalizedacademy/pull/160"
}
~~~~

The exact opening PR description is preserved as UTF-8 bytes with SHA-256 `0e4bc46ac917d0a509befa3b342813ea54ed1e85d5fffd972d7bf9b62fabbdcd`. Its leading sections are the December 1 at 00:47 CST D10-A ruling, then the Round 9 proof section carrying forward older history. [Exact opening description](s10-1-pr160-opening-description.txt) · [Current PR description](https://github.com/eaglevisiondigital/revitalizedacademy/pull/160)

## S9-1 · Opening establishment and count reconciliation

S9-1 recorded the Round 8 prior-task gap and each of the six independently verified Round 8 records. Its opening finding follows verbatim. [S9-1 full establishment](https://github.com/eaglevisiondigital/revitalizedacademy/blob/a0ac417f09767de37308db42414704ffce0ea8af/docs/engineering/scheduling-next9/s9-1-establishment.md)

~~~~markdown
**Named record gap.** The direct Codex task page for `6b0e1154-2750-83e9-8dfc-b88f99fe5004` returned HTTP `403` on a read-only request. The tool catalog exposes no prior Codex task transcript endpoint. The standalone task final reply, original bundle size, source-only timestamps, duration, agent count, and the direct 16:24 CST exchange about Publish are held by the task submitter and DT as courier sweep owner. The committed engineering verdict and handoff details are independently established below. The time on the committed first-action probe is independently quoted. [Task page][task8] · [Committed release package][s8-6]
~~~~

S9-1’s exact reconciliation carries the differing frontend selectors and explains each count movement. Counts are historical execution evidence for the original S9 candidate. [S9-1 count reconciliation](https://github.com/eaglevisiondigital/revitalizedacademy/blob/a0ac417f09767de37308db42414704ffce0ea8af/docs/engineering/scheduling-next9/s9-1-establishment.md#count-reconciliation)

```text
HEAD is now at ccb3a7a Merge 629210135fc51db2b51797ad941467c0ddf90326 into 79debed92925b920f9052d9c522a796bbf929223
Backend and public regression gate 46544701707, job 142292234191: status: completed, conclusion: success
Focused frontend
✔ a minimal purpose and default reminder follow database field constraints (295.312503ms)
ℹ tests 123
ℹ pass 123
ℹ fail 0
ℹ skipped 0
Database
✔ configured team host rosters can narrow across synthetic closer tiers (2333.158884ms)
✔ Both founders and authorized admin can configure, with host ownership and matching audit actors (187.905831ms)
✔ founder scheduling screen persists synthetic setup with the actual scheduling RPCs (1220.959677ms)
ℹ tests 280
ℹ pass 280
ℹ fail 0
ℹ skipped 0
Edge
ok | 40 passed | 0 failed (103ms)
Assessment regression checks 46544701717, job 142292234342: status: completed, conclusion: success
# tests 20
# pass 20
# fail 0
# skipped 0
```

| Suite | R12 | Next4 | Next5 | Next6 | Next7 | Next8 | Reconciliation |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| Database | 266 pass, 0 fail | 274 | 277 | 277 | 279 | 280 | The backend suite moved by +8 for pinned D10, +3 for provisioned host, meeting-length and explicit coach approval, +0 for the Next6 client-only fix, +2 for narrow host provisioning and manager authority, then +1 for the synthetic closer-tier case. |
| Frontend | 540 pass, 0 fail, 27 skipped | 118 | 119 | 120 | 121 | 123 | R12 used the broader `node --test tests/*.cjs` glob. Next4 through Next8 used the 12-file `npm run test:scheduling` suite. The focused suite added the editable-template check in Next5, standalone host booker controls in Next6, host-only workspace controls in Next7, and the two scoped recovery-link cases in Next8. |
| Edge | Historical all-functions type-check residual | 40 | 40 | 40 | 40 | 40 | Same frozen `tests/edge/` selector over Next4 through Next8. In Next8, the separate frozen all-functions type check ran green in CI. |
| Assessment | Separate workflow | 20 | 20 | 20 | 20 | 20 | Standalone assessment workflow held the same count. |
| Rollback | Separate local control | 12 | 13 | 13 carried | 14 | 14 | Next5 added the active booker policy guard. Next6 carried byte-identical inputs. Next7 added host-assignment preservation. Next8 extended the populated rollback case with notification URL function restoration and the count stayed at 14. |

## S9-2 · Mode, readback and hosted proof

The direct S9-2 record supplies its own mode sentence, host probe outputs, and closing. [S9-2 direct record](https://github.com/eaglevisiondigital/revitalizedacademy/blob/732016fec5c56cde8acd4aee36c1a1e5c4d5264a/docs/engineering/scheduling-next9/s9-2-hosted-probe.md)

MODE B, hosted work CANNOT run now (the readback is still empty, or the probes still return CONNECT 403).

## Round-first readback and probe

The Cloud allowlist was treated as possibly published since the Round 8 readback. The Cloud Environment provider reported the following current values before the probe.

```json
{
  "environment_id": "ccarenv_b64_Y2NhcmVudl9lNzE2OWJjNGFhMjg4MTkxOTBhZTdlZDM3Y2ZiMTIzYw",
  "observations_current": true,
  "network_policy": {
    "mode": "restricted",
    "state": "enforced",
    "allowed_hosts": []
  }
}
```

The provider's `effective_allowed_hosts` included package-manager presets. All three probe hosts were absent. On November 30, 2026 at 20:06:37 CST, the runner sent one request per HTTPS root using the environment's normal HTTPS path and `curl -sS -I --connect-timeout 8 --max-time 15`. Each command exited 56. The returned HTTP line belongs to the rejected CONNECT, before a target response.

### `6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app`

```text
curl: (56) CONNECT tunnel failed, response 403
HTTP/1.1 403 Forbidden
content-length: 16
content-type: text/plain
date: Tue, 01 Dec 2026 02:06:37 GMT
server: envoy
connection: close

```

### `6b0dbeff3a693f25d01bec26--revitalizedacademy.netlify.app`

```text
curl: (56) CONNECT tunnel failed, response 403
HTTP/1.1 403 Forbidden
content-length: 16
content-type: text/plain
date: Tue, 01 Dec 2026 02:06:37 GMT
server: envoy
connection: close

```

### `ferlxtisjxdvkjkgkqiy.supabase.co`

```text
curl: (56) CONNECT tunnel failed, response 403
HTTP/1.1 403 Forbidden
content-length: 16
content-type: text/plain
date: Tue, 01 Dec 2026 02:06:37 GMT
server: envoy
connection: close

```

## Diagnosed-and-owned closing

The enforced Cloud environment configuration blocks scheduling preview transport, as the readback and the three CONNECT failures show above. David owns the allowlist Publish action. The booking proof stands at **0/18**. No hosted step ran or is claimed.

The original one-pass artifact is at `c6acbdcc141775add328e18b30c49d52d14d46d4`, carried on S9-2 at `732016fec5c56cde8acd4aee36c1a1e5c4d5264a`, path `docs/engineering/scheduling-next8/s8-2-one-pass-hosted-verification.md`. `git show <commit>:<path> | sha256sum` returned this line for each revision. [Original S8-2 artifact](https://github.com/eaglevisiondigital/revitalizedacademy/blob/c6acbdcc141775add328e18b30c49d52d14d46d4/docs/engineering/scheduling-next8/s8-2-one-pass-hosted-verification.md) · [S9-2 carried artifact](https://github.com/eaglevisiondigital/revitalizedacademy/blob/732016fec5c56cde8acd4aee36c1a1e5c4d5264a/docs/engineering/scheduling-next8/s8-2-one-pass-hosted-verification.md)

~~~~text
f5850842550dbffb713d210f6333adc4a46eb3e3cedfd06ba5b992026f098fd2  -
~~~~

## S9-3 · Preview receipt and SQL comparison

The migration receipt began open. The exact S9-3 closing, source discrepancy and byte comparison follow. [S9-3 receipt and full provider history](https://github.com/eaglevisiondigital/revitalizedacademy/blob/981a9d1d949eeb486edaee492b12b852213b3716/docs/engineering/scheduling-next9/s9-3-preview-migration-receipt.md)

~~~~markdown
**Diagnosed-and-owned.** The holder of working Supabase access to `ferlxtisjxdvkjkgkqiy` owns the pending provider receipts, current ledger and index read-back, and three preview fixture results. The current connector identity cannot discover the project. The R12-2 and R12-5 migration owners hold the separate approved concurrent appointments index source gap. The index-backed part of S9-2 step 10 remains unproven. [Byte-verified migration SQL and rollbacks](s9-3-production-migration-set.md)
~~~~

~~~~markdown
The two outstanding receipt files remain `20261130051859_round12_scheduling_rules.sql` from `codex/rva-r12-2` at `c1c145e86c85a0009953d14ab35e5499dd7f8426`, followed by `20261130051918_round12_calendar_and_project_tasks.sql` from `codex/rva-r12-5` at `587eb30c69e5c8189d77ccf33a1cca61ba704f8e`. The complete forward SQL and same-name rollbacks are quoted in the migration set. [Full SQL and execution order](s9-3-production-migration-set.md)

Both pinned files operate on different relations or keys from the separately chartered `CREATE UNIQUE INDEX CONCURRENTLY` on `public.appointments (start_at, client_id) WHERE deleted_at IS NULL`. A new search checked distinct migration and rollback blobs at all 56 GitHub-verified scheduling refs for concurrent unique creation, concurrent drop and the appointments column pair, allowing whitespace and newlines between tokens. The complete approved concurrent-index migration remains unidentified. [S8-3 prior search and pinned sources](https://github.com/eaglevisiondigital/revitalizedacademy/blob/72ec7da0bb5fb8fa237a05ade67703c57b475869/docs/engineering/scheduling-next8/s8-3-preview-migration-receipt.md#pinned-source-discrepancy)

~~~text
Scheduling refs: 56; distinct migration and rollback SQL blobs: 63; statement/column-pair matches: 0
~~~

S8-3 verified the original pinned Git blobs and all carried release files. S8-3 gives the following S6-6 comparison verbatim and identifies its eight files as four forwards and four rollbacks. The comparison confirms agreement across packaged and repository sources. It supplies no provider apply receipt or concurrent-index source. [S6-6 release package](https://github.com/eaglevisiondigital/revitalizedacademy/blob/3b38b7bf94506f5f58b637699f500edcc4a988e3/docs/engineering/scheduling-next6/release-package.md) · [S8-3 package](https://github.com/eaglevisiondigital/revitalizedacademy/blob/72ec7da0bb5fb8fa237a05ade67703c57b475869/docs/engineering/scheduling-next8/s8-3-production-migration-set.md#closing-candidate-byte-comparison)

> The full six S6-3 SQL fences were compared character for character, including trailing newlines, against the candidate. The two S5-5 team-host Git blobs were compared against the candidate with the same byte check. The comparison baseline is the packaged SQL. The preview provider application and ledger remain unverified.

~~~text
8/8 exact matches, including trailing newlines
~~~

This round's comparison independently reproduced the following against the opening candidate. [Per-file checks and full SQL](s9-3-production-migration-set.md#round-9-byte-comparison)

~~~text
R12 original blobs and full S8-3 SQL fences: 4/4 exact byte matches, including final newlines
S8-3 packaged byte counts and SHA-256 digests: 12/12 matches
S8-3 opening candidate blobs: 10/10 exact byte matches, including final newlines
~~~

S8-3 carries the following prior closing verbatim. The current files and search support carrying it forward. [S8-3 pinned source discrepancy](https://github.com/eaglevisiondigital/revitalizedacademy/blob/72ec7da0bb5fb8fa237a05ade67703c57b475869/docs/engineering/scheduling-next8/s8-3-preview-migration-receipt.md#pinned-source-discrepancy)

> **Named record gap:** the approved old index name, exact `DROP`, complete concurrent replacement SQL, migration filename or version, and paired rollback are absent from the inspected branches and packages. The R12-2 and R12-5 migration owners hold the source and must supply it or reconcile the separate index criterion with the shipped exclusion constraint. The evidence leaves open whether the underlying discrepancy originated in the record, in a file, or in packaging. The historical SF-2 catalog response `"configured_project_ref":null` and `"appointments":null,"appointment_indexes":[]` had no verified preview binding.

The approved execution order for the separate index migration also remains absent. The migration owners hold it with the missing SQL and rollback. The byte comparisons cover the package contents as issued, so they cannot decide whether a recording, source-file, or packaging error caused the original discrepancy.

The preview applies, provider receipts, current ledger and index read-backs, same-client duplicate rejection and both control insert results remain open. The R12 ledger result is historical. S9-2 step 10 has no index-backed evidence.
~~~~

The same round’s consolidation compared the full forward and rollback package with the candidate. [S9-6 candidate byte comparison](https://github.com/eaglevisiondigital/revitalizedacademy/blob/95ca9057ed5b45c3da6ddaf5516d2bd70fd95d05/docs/engineering/scheduling-next9/release-package.md#preview-migration-receipt-and-production-sql)

~~~~text
12/12 exact candidate SQL files match S9-3 branch bytes and both S9-3 and S8-3 manifests
4/4 pinned file bytes match both complete SQL fences and the original Round 12 Git blobs
~~~~

## S9-4 · Preview publication and key at close

S9-4 distinguished the missing Netlify build input, the exact-head unpublished deploy and the missing first build exception. The original provider close and older failures are recorded verbatim below. [S9-4 provider and key record](https://github.com/eaglevisiondigital/revitalizedacademy/blob/5508c8690fb8114a862539a620037462fcd41704/docs/engineering/scheduling-next9/s9-4-merge-readiness.md)

```text
Site environment variables: {"listed":38,"matches":[]}
Team environment variable: No env var found matching key: RVA_R12_PREVIEW_PUBLISHABLE_KEY
```

```text
commit_ref: 629210135fc51db2b51797ad941467c0ddf90326
id: 6b0e1351a188bf3730108d1c
build_id: 6b0e1351a188bf3730108d1a
state: error
published_at: null
error_message: Failed during stage 'building site': Build script returned non-zero exit code: 2
summary: {"status":"unavailable","messages":[]}

commit_ref: 8755969591c92029a16731f534ec76ed5a2ab50b
id: 6b0dfe2ccfb85dae436c440e
state: error
published_at: null
error_message: Failed during stage 'building site': Build script returned non-zero exit code: 2

commit_ref: c4cf9e2de0fdebdf7c96e09adf4dec761b48697a
id: 6b0df2c967179585fa087737
state: error
published_at: null
error_message: Failed during stage 'building site': Build script returned non-zero exit code: 2

commit_ref: dfc729005e94b2665d1a5fa3d4d613b2dc9fb56c
id: 6b0de8fe8b8f006bc8804f55
state: error
published_at: null
error_message: Failed during stage 'building site': Build script returned non-zero exit code: 2
```

~~~~markdown
> **Diagnosed and owned.** The Netlify project maintainer opens the failed deploy's build log, captures the exact failed command and exception, and supplies the approved publishable client input for the preview Supabase project under `RVA_R12_PREVIEW_PUBLISHABLE_KEY` in the site's Deploy Preview Builds context. The maintainer rebuilds PR #160 with that changed input and returns the successful provider publication and `/scheduling-build.json` for the candidate SHA and preview project. The guarded preview build requires this scoped provider configuration.


The exact failed command and first detailed exception for build `6b0e1351a188bf3730108d1a` remain a named record gap with the Netlify project maintainer. The provider summary shows the stage and exit code. Unpublished status and the confirmed missing configuration are evidenced separately from S9-2's restricted network result. Publication remains diagnosed and owned under the standing key clearing action.
~~~~

## S9-5 · Exact policy table at close

The table and hosted conclusion below are verbatim historical evidence. The production minutes row reflects the pre-ruling state. [S9-5 closing policy table](https://github.com/eaglevisiondigital/revitalizedacademy/blob/e733854a92b3ceead85d85c3f2d8ac87392edd3b/docs/engineering/scheduling-next9/s9-5-d10-booking-policy.md#closing-policy-completeness-table)

### Part 4. Hosted proof

**MODE B, not run.** The preview outside-hours request, website and device notification observation, host approval with Calendar and to-do effects, and occupied-prep refusal remain unproven on the hosted surface. Managed pg_cron registration and firing remain unproven. [S9-2 probe and mode](https://github.com/eaglevisiondigital/revitalizedacademy/tree/codex/rva-sn9-2)

### Closing policy-completeness table

| Element | Closing state | Evidence or owner |
| --- | --- | --- |
| (a) Instant host open blocks | VERIFIED FROM S8-5 | `✔ D10 accepts instant booking inside a host open block without a configured request deadline (643.379704ms)` at `6292101`. Host-specific open window, slot mode and instant confirmation re-read. |
| (b) Pending outside-hours requests | VERIFIED FROM S8-5 | `✔ D10 request stays separate until its host approves, then generates one calendar entry and follow-up (282.786919ms)` at `6292101`. Scoped private payload and exclusion from Calendar with zero to-dos stand. |
| (c) Host decision and booker state | VERIFIED FROM S8-5 | `6292101` scoped outcome links stand. `✔ D10 manual decline returns the slot and creates no calendar entry or follow-up (518.771092ms)` and `✔ request outcome links select the original purpose and host and show only instant slots (45.425931ms)`. Approval, decline and booker status proofs are quoted in Part 1. |
| (d) Website and native app notice | OPEN | `✔ D10 new request creates one private website notice and routes push only to the host’s registered device (32.396954ms)` at `6292101`. The native app and push integration maintainer owns the app registration caller, provider dispatch, acknowledgment and actual host device receipt for the same preview request. |
| (e) Configurable scheduled expiry | VERIFIED FROM S8-5 | `✔ D10 expiry uses the configured deadline, releases the request slot, and directs the booker to open availability (288.455935ms)` at `6292101`. The named mechanism and scoped recovery stand locally. Preview database access holder owns managed cron registration and firing evidence. |
| (f) Coach structure, host controls and founder exception | VERIFIED FROM S8-5 | `✔ D10 rejects ineligible bookers at the coach RPC, honors the coach toggle, and allows both founders (290.338272ms)` at `6292101`. Verified client assignment and explicit coach approval proofs are quoted in Part 1. |
| (g) Matching-length prep for both modes | VERIFIED FROM S8-5 | `✔ D10 matching preparation blocks a 30-minute instant slot and a 60-minute request slot (564.921977ms)` at `6292101`. Both slot listing and booking submission implementations stand. |
| (h1) Customizable meeting types | VERIFIED FROM S8-5 | `✔ configured Meet and Greet and consultation lengths carry through slots and confirmed bookings (849.99171ms)` at `6292101`. The editable coaching and private meeting editor proof was carried from S7-5 as quoted in Part 1. |
| (h2) Bookable closers and tighter controls by tier | OPEN | `✔ configured team host rosters can narrow across synthetic closer tiers (2515.585459ms)` at `6292101`. The scheduling owner and authorized staff access administrator own approval of the real roster, identity matches and individual settings. The preview database access holder owns SQL receipts. |
| (h3) Monday–Saturday pattern | VERIFIED FROM S8-5 | S8-5 carried `✔ Justyn fixture previews and creates a purpose, saves Monday–Saturday windows and closes one date (810.134733ms)`. The editor and window implementation stand on re-read. |
| Production expiry minutes | OPEN | David and Justyn own the choice of 30, 45 or 60 for `private.scheduling_booking_policy.request_auto_decline_minutes`. Production value remains unset in the candidate. |

D10 policy completeness remains open on native delivery and approved closer roster configuration. Hosted policy and scheduled expiry evidence remain open under Mode B. [Standing exact-candidate evidence](https://github.com/eaglevisiondigital/revitalizedacademy/blob/cf327e19f84986bc40129f59e029bd3dffe01444/docs/engineering/scheduling-next8/s8-5-d10-booking-policy.md)

The opening live PR records the superseding ruling. [D10-A source](https://github.com/eaglevisiondigital/revitalizedacademy/pull/160) · [Exact opening PR text](s10-1-pr160-opening-description.txt)

~~~~markdown
- **RULING — David via DT, December 1, 2026 at 00:47 CST.** An unapproved booking request automatically declines 45 minutes after it is made. This closes the last open number in the D10 booking policy and supersedes the expiry options in the historical round summaries below.
~~~~

## S9-6 · Historical David list

S9-6’s quoted open list follows as it stood at that finish. The two entries are historical. Current R26-1 and S10-2 transport evidence establishes enforcement on the two named Netlify origins. The December 1 D10-A ruling sets 45 minutes. [S9-6 David list](https://github.com/eaglevisiondigital/revitalizedacademy/blob/95ca9057ed5b45c3da6ddaf5516d2bd70fd95d05/docs/engineering/scheduling-next9/release-package.md#david-list)

~~~~markdown
**OPEN · Publish the Codex environment allowlist.** [Exact S9-2 action][s9-2]

1. Open the ChatGPT Codex environment settings for the revitalizedacademy environment.
2. Open Public internet access.
3. In the field "Additional allowed domains" (the restricted HTTP custom host list), confirm these two entries are present, character for character: 6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app and 6b0dbeff3a693f25d01bec26--revitalizedacademy.netlify.app (note the double hyphen in each, between the hash and revitalizedacademy; and note the second host begins 6b0dbeff, with an e after the b: an entry spelled 6b0dbff3a693f25d01bec26--revitalizedacademy.netlify.app, if present, is the retired misspelling, returns 404, and does not satisfy this step).
4. Click Publish, not Save draft; a saved draft does not take effect.
5. Confirm the settings page shows the published state with both entries listed.

As the next proof attempt's first action, run a fresh probe and readback from the engineer environment. Quote the non-empty allowed-hosts state and a status line instead of CONNECT 403.

**OPEN · Set the production auto-decline timeout.** David and Justyn own the choice of **30, 45, or 60 minutes** for the production value of `private.scheduling_booking_policy.request_auto_decline_minutes`. The configuration value is owed at publish time and remains unset. [D10 closing table][s8-5]
~~~~

## Current preview build key readback

The preview Supabase publishable key belongs under `RVA_R12_PREVIEW_PUBLISHABLE_KEY` in the preview build environment. David owns the Cloud environment input, whose by-name binding is ready. DT’s entry steps are established in the delivered bundle. The Cloud Environment tool and a LOCAL name-only read independently returned these fields.

~~~~text
{"environment_variable":"RVA_R12_PREVIEW_PUBLISHABLE_KEY","optional":false,"state":"ready"}
RVA_R12_PREVIEW_PUBLISHABLE_KEY exported=True nonempty=True
~~~~

The ready Cloud input and the Netlify Deploy Preview Builds binding are distinct. S10-4 owns the provider readback and resulting build receipt. The next9 Netlify absence is a historical provider observation. [Historical Netlify by-name checks](https://github.com/eaglevisiondigital/revitalizedacademy/blob/5508c8690fb8114a862539a620037462fcd41704/docs/engineering/scheduling-next9/s9-4-merge-readiness.md#preview-publishable-key--diagnosed-and-owned)

## Round 10 base and remaining evidence

- **Candidate and hosted preview.** GitHub pins draft PR #160 to `629210135fc51db2b51797ad941467c0ddf90326` at opening. Next9’s exact-head provider record pins deploy `6b0e1351a188bf3730108d1c` with `state: error` and `published_at: null`. A published exact-head proof host is outstanding with S10-4. The two corrected hosts are transport evidence. The proof must use a published, exact-head deploy verified by S10-4. The first HTTP 200 host is a different candidate. [Opening candidate](https://github.com/eaglevisiondigital/revitalizedacademy/commit/629210135fc51db2b51797ad941467c0ddf90326) · [Exact-head historical deploy](https://github.com/eaglevisiondigital/revitalizedacademy/blob/5508c8690fb8114a862539a620037462fcd41704/docs/engineering/scheduling-next9/s9-4-merge-readiness.md#deploy-preview-publication)

- **Preview migration receipt.** The preview Supabase operator owns the pending provider migration receipts, current ledger and index readback and fixture controls. The R12-2 and R12-5 migration owners own the absent approved concurrent-index source and rollback. The historic R12 invocation and preview provider activity remain with the R12 engineer and preview administrator. S10-3 carries the pinned-source discrepancy alongside the independently matched package. [Receipt owners and source gap](https://github.com/eaglevisiondigital/revitalizedacademy/blob/981a9d1d949eeb486edaee492b12b852213b3716/docs/engineering/scheduling-next9/s9-3-preview-migration-receipt.md)

- **Policy.** The quoted S9-5 table is the starting state, with the ruled 45-minute value superseding the historical production expiry row; S10-5 owns implementation and verification. The native app maintainer owns provider/device delivery evidence, the scheduling owner and authorized staff access administrator own real roster and individual configuration, and the preview database access holder owns managed expiry firing evidence. [Policy evidence owners](https://github.com/eaglevisiondigital/revitalizedacademy/blob/e733854a92b3ceead85d85c3f2d8ac87392edd3b/docs/engineering/scheduling-next9/s9-5-d10-booking-policy.md#closing-policy-completeness-table)

- **Preview publication.** The Netlify project maintainer holds the exact failed command and first exception of the previously unpublished build `6b0e1351a188bf3730108d1a`. S10-4 owns the latest by-name provider binding and exact-head publication evidence. [Build evidence and gap](https://github.com/eaglevisiondigital/revitalizedacademy/blob/5508c8690fb8114a862539a620037462fcd41704/docs/engineering/scheduling-next9/s9-4-merge-readiness.md)

- **Task-only history.** The original next9 task holder and DT hold the standalone transcript and time and roster records; the direct read returned `Domain forbidden`. [Original task](https://chatgpt.com/codex/tasks/6b0e2b75-ab18-83ea-854e-ac3c6b6bf01c)
