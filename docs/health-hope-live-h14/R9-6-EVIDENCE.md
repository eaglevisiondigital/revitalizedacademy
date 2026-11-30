# Round 9 Health & Hope Live item 4 evidence

## Opening state

| Record | GitHub head | State |
| --- | --- | --- |
| [PR #123](https://github.com/eaglevisiondigital/revitalizedacademy/pull/123) | `71c6fb125692e97054f402aae5444371f85c8b88` | Open draft on `codex/rva-round8-health-hope-20261129`. The PR and branch refs agree. The prior export and render requests stopped at CONNECT 403. The DT pack, release package, staging inventory and final register are committed. A corrected candidate, manifest parity and rendered acceptance were outstanding. |
| [PR #119](https://github.com/eaglevisiondigital/revitalizedacademy/pull/119) | `765a88bbfbb9e3ba60b77e5a4edeaf2b600c6bc4` | R8-6's direct base on `codex/rva-r7-6-health-hope`. The PR and branch refs agree. Its R7 package and register named the same two open hosted items. |
| [PR #96](https://github.com/eaglevisiondigital/revitalizedacademy/pull/96) | `8094bc952694958ad8f314f50a531672473cf056` | The committed wording record and copy overlay. |

Before is “Choose an upcoming session.”, as supplied in Round 3. After is “Register for the next Thursday session.” PR #96 explicitly flagged the after line as a reconstruction from the next-Thursday-only picker. The historical tracked page used “Choose an upcoming session and join us for free. You’re welcome to register again each week.” The canonical overlay changes the exact earlier short sentence once in exported `health-hope-live.html` and leaves `js/health-hope-live.js` byte for byte. Both the handoff checkout and PR #96 returned SHA-256 `abc973919b9c109e36fa81a314c7500f1c8bf728434a97da2df4c655cfa31426` for that utility. [Canonical wording and overlay](../HEALTH_HOPE_LIVE_H14_RELEASE_PREPARATION.md) · [Round 8 pack](R8-6-DT-REQUEST-PACK.md) · [Round 8 register](R8-FINAL-BLOCKER-REGISTER.md)

## Executed preview publish and render boundaries

On November 29, 2026, around 7:12 PM CT, managed environment status reported `observations_current=true`, restricted mode enforced at revision `1`, `allowed_hosts=[]`, and preset `package_managers`. Authenticated project lookup returned `current` deploy `6b09d8ee8167d47c76e6a66b`, state `ready`, on isolated project `a50104d8-243f-425a-a096-257ed1aca170`. Its deploy detail returned `deploy_source=api`, `commit_ref=null`, `branch=null`, `build_id=null`, `has_source_zip=false`. The summary reported “2 redirect rules processed”, “1 header rule processed”, “3 functions deployed” and “No edge functions deployed”. The three function entries have 11 routes in total and `function_schedules=[]`. The approved preview project is `ferlxtisjxdvkjkgkqiy`; effective configuration readback was unestablished. [Isolated deploy](https://app.netlify.com/projects/rva-affiliate-friday-20261124/deploys/6b09d8ee8167d47c76e6a66b)

The engineer-side publish pipeline reached its first network prerequisite, GET `https://api.netlify.com/api/v1/sites/a50104d8-243f-425a-a096-257ed1aca170/files`. The independent render probe attempted GET `https://rva-affiliate-friday-20261124.netlify.app/health-hope-live#register`. Both emitted:

```text
curl: (56) CONNECT tunnel failed, response 403
origin=000 connect=403
curl_exit=56
```

Shell credential presence check returned `NETLIFY_AUTH_TOKEN=unset`. The Netlify connector read project and deploy metadata. Its exposed deploy operations cover metadata reads, with no authenticated manifest export, draft upload or publish operation. The hosted render request uses the isolated host listed in the bundle's supply note. The manifest export additionally needs approved connectivity to `api.netlify.com` and authenticated Netlify access for that isolated project. The publish attempt stopped before baseline file export and no candidate upload, alias update or rendered check executed. The adapter's metadata read established baseline identity and aggregate rule counts. The individual deployed file and rule bytes, live preview data wiring, and the new candidate's ID remain unverified.

## Local staging results

`node --check docs/health-hope-live-h14/stage-registration-copy.cjs` exited 0. The fixture run exercised the overlay, a synthetic registration DOM and a fixture file-digest comparison up to the first live export prerequisite:

```text
PASS single exact HTML copy delta with BOM, CRLF and baseline bytes preserved
fixture baseline SHA-256 025815060cc096a4bf9947111762412e5eff97cde44ae6ae9c975734164c6086
fixture candidate SHA-256 0a5d9a2b9bb2be5b85c5d885893416e0e83086032a88071cf570c1254c9d09fd
PASS registration DOM copy and test fixture enabled-option evidence
PASS fixture file-digest comparison keeps the JavaScript fingerprint and changes only HTML
PASS reviewed baseline digest mismatch rejected
PASS existing candidate output protected
PASS duplicate original sentence rejected
PASS invalid UTF-8 rejected
```

The engineer Route A first export request stopped at CONNECT and the separate alias probe reached the same boundary. The public render segment is ordered, requires no credentials or fixture identity and has a fixed alias. Its exact corrected immutable deploy and verified one-pass inputs remain missing. The DT pack now pins the overlay, isolated site, baseline, exact export and upload procedure, draft and alias acceptance order, evidence per step and resume condition. [Round 9 request pack](R9-6-DT-REQUEST-PACK.md) · [Approval-ready production order](R9-6-PRODUCTION-RELEASE.md)

```text
Health & Hope Live item 4 rendered verification; R9-6; it is a hosted proof run awaiting the allowlist step
Health & Hope Live item 4 isolated preview publish and render staging; R9-6; exact baseline manifest GET on api.netlify.com returned curl 56 CONNECT 403 and origin 000, shell Netlify authorization was absent and the connector has no export/upload operation, so a corrected draft ID and full parity record remain unavailable
```
