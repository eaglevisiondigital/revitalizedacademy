# G12-3 Founder restoration source

**November 30 continuation.** The retained upload and exact serving image closed the static and gateway source gaps. The findings below preserve the earlier acquisition attempt. The authorized revision recovery and source-only V4 presentation are tracked in the [continuation record](R12G-3-V4-FOUNDER-REVIEW-PREPARATION.md).

**Source acquisition blocked.** The currently published Netlify deploy `6b08f18e7db6bef5873e5d1e` has a record for a generated portal document. The accessible records did not establish the exact bytes of that document or its staff-review assets.

## Netlify and managed environment

| Route | Observed output |
| --- | --- |
| Netlify project and exact deploy metadata | `current deploy=6b08f18e7db6bef5873e5d1e`, `state=ready`, `locked=true`, `context=production`, `manual_deploy=true`, `deploy_source=api`, `commit_ref=null`, `commit_url=null`, `build_id=null`, `has_source_zip=false`. The summary reported `1 generated page and 5 assets changed`, with `portal/index.html` named. |
| Netlify connector file listing and ZIP | The connector exposes deploy metadata. Its available operations provide neither file listing nor a deploy download. |
| Managed environment status | `restricted`, `enforced`, `observed_spec_revision=1`, `allowed_hosts=[]`. No Netlify shell credential binding or alternate outbound identity is configured. |
| Immutable deploy portal, live portal, deploy file API and portal preview | Every GET ended at the proxy with `origin=000 connect=403 exit=56` and `curl: (56) CONNECT tunnel failed, response 403`. |
| Netlify dashboard and Deploy File Browser | Shell GET ended at `origin=000 connect=403 exit=56`. Chromium opening the deploy details returned `net::ERR_TUNNEL_CONNECTION_FAILED` before the file browser or download control. |

The HTTP probes used `curl --silent --show-error --max-time 8 --output /dev/null --write-out '%{url_effective} origin=%{http_code} connect=%{http_connect} exit=%{exitcode}\n' URL`.

```text
https://6b08f18e7db6bef5873e5d1e--revitalizedacademy.netlify.app/portal/ origin=000 connect=403 exit=56
https://revitalizedacademy.com/portal/ origin=000 connect=403 exit=56
https://api.netlify.com/api/v1/deploys/6b08f18e7db6bef5873e5d1e/files origin=000 connect=403 exit=56
https://app.netlify.com/projects/revitalizedacademy/deploys/6b08f18e7db6bef5873e5d1e origin=000 connect=403 exit=56
https://6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app/portal/ origin=000 connect=403 exit=56
```

The allowlist gap is engineer-owned. The closing action is to verify enforcement on an approved runtime and retrieve the immutable deploy bytes using the supported file browser or Netlify files API. The probe did not reach Netlify's origin, so file availability and dashboard download permissions remain unverified.

## Repository and workspace provenance

- GitHub read-back verified [draft PR #141](https://github.com/eaglevisiondigital/revitalizedacademy/pull/141) at `ce2c40e9cb822ae8d9b3cd19d5e9754394054bf7` and [draft PR #149](https://github.com/eaglevisiondigital/revitalizedacademy/pull/149) at `6f09bef082b9e311f3ce7c862b319842e78b6c11`. `git diff --name-status ce2c40e9...6f09bef0` returned three Markdown files. `git diff --name-status 6f09bef0^ 6f09bef0` returned two Markdown files. The prior execution record describes an inherited checkout and historical renderer, with active-source acquisition stopped. The Round 12 establishment handoff verified the GitHub record and documented the unavailable task transcript. [Prior execution record](R11-2-FOUNDER-RESTORATION-COMMISSION-EXECUTION.md#independent-source-and-preview-checks) · [G12-1 establishment](https://github.com/eaglevisiondigital/revitalizedacademy/blob/7dafd5a46e47e09e55fc78c43ec97b8d6cad7636/docs/RVA_ROUND12_G12-1_ESTABLISHMENT.md)
- The final PR #149 tree, PR #141 tree and `main` each returned `missing` for `git rev-parse --verify REF:portal/portal-roadmap-saved-review.js`. Archived commit `c93d1ae0bfee91399e289255f61ca38ee937b522` returned blob `0ac954a467130172158dc8ffcb53911900512920` and `2e6b85412b6e75824ccf183d981ec3961732480a` returned `e4e9407ad478b84de7cf3988438416ff670588dd`.
- `git ls-remote --heads origin | wc -l` and a separate `git for-each-ref` returned `188` each. Scanning every branch tip with `git ls-tree -r` found 55 distinct portal documents and six variants of `portal/portal-roadmap-saved-review.js`. A branch-wide search found 14 portal documents referencing that filename. `git log --all --grep=6b08f18e7db6bef5873e5d1e` returned zero commits. A fixed-string `git grep` for the deploy ID at those tips returned zero tracked references outside documentation and build-state notes. No retrieved source matched a deploy-side identity record.
- The Git tree archive scan found three legacy Health & Hope Live function ZIPs. Reading each ZIP inventory returned `entries=5 portal paths=0`. `git ls-remote --tags origin | wc -l` returned `0` and GitHub's Releases page returned `There aren’t any releases here`. The workflow-run connector returned one completed regression run per prior PR head, [#480](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46338402673) and [#487](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46343168822). Their run pages returned HTTP 200 and exposed no artifact entry in the retrieved HTML. The GitHub Actions artifacts API stopped at `origin=000 connect=403 exit=56`.
- A workspace search outside dependency, cache and Git internals found no release archive. The ignored local `production-dist` has 395 files and no staff-review renderer or deploy provenance manifest. Its portal SHA-256 was `0346e116b761ef2b6d094c92ce27b0f7a9df2157df34d9e110f028259cd3a81b` and differed from the checkout's `7e5689c44ec8407a15816a66d9bc7ab555d8db29180768894c5a5232fcb1bfe3`. It matched zero remote branch portal blobs, and a deploy-ID search in the built files returned zero matches.

## Missing record and next step

**David input.** Please provide one private export of the active `portal/index.html` and every staff-review asset it loads from the Netlify Deploy File Browser for locked deploy `6b08f18e7db6bef5873e5d1e`, or the retained manual-release artifact for that exact deploy. Include the deploy ID and paths, and a deploy file listing or hashes if available. The export will be checked against the locked deployment and reconciled with PR #149 before a local build and scoped preview proof.

No matched source was acquired in this handoff. Candidate build, candidate regression tests, forward migration and synthetic preview proof were skipped pending source acquisition. Production publication and grant issuance were outside the evidence-gathering work.
