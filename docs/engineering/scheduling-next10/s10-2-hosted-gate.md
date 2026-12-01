# S10-2 hosted scheduling gate

MODE A, hosted work CAN run now (the readback is non-empty and both corrected Netlify preview probes return origin status lines).

## R26-1 opening evidence

GATE OPEN.

Required evidence surface is HOSTED PREVIEW for preview transport and the Cloud Environment control plane for the allowlist. [R26-1’s opening network diagnostic](https://github.com/eaglevisiondigital/revitalizedacademy/blob/e2a5307edc8f6994ad9dd3ad818216e69f68ea35/docs/operations/r26g-1-reconciliation-20261201.md#opening-network-diagnostic) provides the qualifying starting evidence.

R26-1’s `network_policy.allowed_hosts` as quoted, host by host.

```text
6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app
6b0dbeff3a693f25d01bec26--revitalizedacademy.netlify.app
```

| CST | Surface | Exact result |
| --- | --- | --- |
| 01:28:06 | HOSTED PREVIEW `6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app` | Proxy `HTTP/1.1 200 OK`, origin `HTTP/2 200`, `http=200 connect=200 redirect= exit=0`, Netlify request `01M8R81WD6RVVNA92Q4W7NP7YJ`. |
| 01:28:06 | HOSTED PREVIEW `6b0dbeff3a693f25d01bec26--revitalizedacademy.netlify.app` | Proxy `HTTP/1.1 200 OK`, origin `HTTP/2 500`, `http=500 connect=200 redirect= exit=0`, Netlify request `01M8R81WVQPBQ3NCKGV6FTX8GJ`. Earlier December 1 01:07:16 CST GET body: `Error - Request ID: 01M8R6VR41WA9V3Y0Z9889E13Z`. |

R26-1 located the failing layer for Scheduling and recorded ownership.

> The 500 origin is a distinct `deploy-preview` build, PR #160, branch `codex/rva-r12-6`, commit `b6aa796d5ece46bf8fa55d4ebe032d9bdaa10cf1`, `state=error`, zero available functions. Its deploy error states “Failed during stage 'building site': Build script returned non-zero exit code: 2”.

> Scheduling Release Engineering owns opening failed Netlify Deploy #160 → Build log → building site, locating the exit-2 command, and repairing it under Scheduling's charter.

## Current execution environment readback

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

## Fresh confirmation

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

Both corrected Netlify probes confirmed R26-1’s transport and application status. The Supabase probe was additional, since R26-1 measured only the two Netlify origins for Scheduling. Preview Supabase is absent from the enforced effective list and returned a CONNECT 403 before an application request. Managed Cloud Environment administration owns adding that exact preview Supabase hostname to the approved restricted route and publishing the correction. Scheduling Release Engineering (S10-4) owns the separate exact-candidate preview publication receipt. The first historical host’s 200 and the second historical host’s 500 establish transport only.

These are transport probes. This opening record scores zero hosted acceptance steps. Hosted booking work requires the S10-4 exact-head publication receipt and the designated preview origin before the anonymous-to-signed-in fixture run.
