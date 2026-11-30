# S7-2 hosted transport probe

MODE B, hosted work CANNOT run now.

The baseline was treated as possibly published. Round-first execution on November 30, 2026 at 16:42:26 CST was one HTTPS HEAD request to the root of each host. The environment returned the following before any origin response.

### `6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app`

```text
curl: (56) CONNECT tunnel failed, response 403
HTTP/1.1 403 Forbidden
content-length: 16
content-type: text/plain
date: Mon, 30 Nov 2026 22:42:26 GMT
server: envoy
connection: close
```

### `6b0dbeff3a693f25d01bec26--revitalizedacademy.netlify.app`

```text
curl: (56) CONNECT tunnel failed, response 403
HTTP/1.1 403 Forbidden
content-length: 16
content-type: text/plain
date: Mon, 30 Nov 2026 22:42:26 GMT
server: envoy
connection: close
```

### `ferlxtisjxdvkjkgkqiy.supabase.co`

```text
HTTP/1.1 403 Forbidden
content-length: 16
content-type: text/plain
date: Mon, 30 Nov 2026 22:42:26 GMT
server: envoy
connection: close

curl: (56) CONNECT tunnel failed, response 403
```

The environment status reported current observations and enforced restricted access. None of the three probed hosts appeared in the effective list. Relevant fields quoted from the provider response follow.

```json
{
  "environment_id": "ccarenv_b64_Y2NhcmVudl9lMzg3MTdkZTIwMzg4MTkxOTliZGY3NWEwMjM5MjExMA",
  "spec_revision": "1",
  "observed_spec_revision": "1",
  "observations_current": true,
  "network_policy": {
    "mode": "restricted",
    "state": "enforced",
    "allowed_hosts": [],
    "presets": [
      "package_managers"
    ],
    "effective_allowed_hosts": [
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
