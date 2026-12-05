# CL-22 Community verification

December 5, 2026

[Draft PR #289](https://github.com/eaglevisiondigital/revitalizedacademy/pull/289) has **32 changed files** and 6,892 additions across 16 commits. GitHub’s pull request file list and the three-dot diff from `main` at `feb6c96ca8a46febcab54e946eda27a38114c373` to `3aa05842d703bef0a3445419b6783d3de4422048` agree.

The narrower comparison `157b3ea2eca2b5be210884194244cac36cfea02b..3aa05842d703bef0a3445419b6783d3de4422048` reproduces the **four-file** count. It starts at the preview posting-hold commit and includes the final three commits. Those commits change the hosted acceptance script, its runner test, this release’s consolidation record, and `CURRENT_BUILD_STATE.md`. The original four-file query was not available. The reproducible comparison explains how the shorter scope yields four while GitHub’s PR comparison includes the full consolidation.

## PR #289 changed files

```text
CURRENT_BUILD_STATE.md
css/rva-community-groups.css
css/rva-community-messages.css
css/rva-community-peer.css
css/rva-community-preview.css
docs/RVA_COMMUNITY_DESIGN_CONTRACT.md
docs/RVA_COMMUNITY_DIRECT_MESSAGING.md
docs/engineering/CL22_COMMUNITY_CONSOLIDATION_2026-12-05.md
js/rva-community-groups.js
js/rva-community-messages.js
js/rva-community-peer.js
js/rva-community-preview-routes.js
js/rva-community-safety.js
member/messages/index.html
member/messages/messages.js
scripts/accept-rva-community-preview.cjs
scripts/build-rva-community-preview.cjs
scripts/test-rva-community-postgres.sh
supabase/environment-migrations/preview/20261130131523_rva_community_data.sql
supabase/environment-migrations/preview/20261130131531_rva_community_safety.sql
supabase/environment-migrations/preview/20261205144106_rva_community_posting_hold.sql
tests/backend/rva-community-data.sql
tests/backend/rva-community-peer.sql
tests/backend/rva-community-platform.sql
tests/backend/rva-community-posting-hold.sql
tests/backend/rva-community-safety.sql
tests/rva-community-direct.cjs
tests/rva-community-groups.cjs
tests/rva-community-peer.cjs
tests/rva-community-preview-browser.cjs
tests/rva-community-preview-runner.cjs
tests/rva-community-preview.cjs
```

## Checks at the consolidated head

| Check | Result |
| --- | --- |
| GitHub checks for #289 | Assessment and both regression checks passed. [Assessment](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/47532695749/job/145713200506) · [Branch regression](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/47532692835/job/145713190776) · [PR regression](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/47532695766/job/145713200538) |
| Community Node suites | 39/39 passed. |
| Community PostgreSQL suites | 114/114 assertions passed on a disposable, network-disabled PostgreSQL 17.12 fixture. Foundation 54, peer and household 7, S-13 safety 44, and posting hold 9. |
| Exact-built Chromium fixture | Passed staff inbox, Announcements and moderation, mobile member feed and group chat, closed posting, and sign-out. |
| Dedicated static candidate build | Generated 124 files with the dedicated staging hostname and project `ferlxtisjxdvkjkgkqiy`. |
| Source drafts #167–#172 | GitHub confirmed all six are open drafts with their original branch heads. |

## Hosted walkthrough

Netlify reports the [linked Deploy Preview attempt](https://app.netlify.com/projects/revitalizedacademy/deploys/6b1423c574e47bb56d6ce0c6) for PR #289 at `53a651ef53b42e104830c6fa5f65e8e4cfc9ad9e` as `error`, with build exit code 2 and `published_at: null`. The dedicated staging site deploy list returned older baseline builds. Its [release runbook](../STAGING_RELEASE_RUNBOOK.md) calls for Deploy Previews to be disabled on that site. Cloud requests to the dedicated preview alias, the failed attempt’s immutable URL, and the isolated Supabase Auth health endpoint returned `CONNECT 403` and HTTP status `000`.

A read-only query through the Supabase SQL connector on the exact preview ref returned zero eligible Community clients and zero Community groups. It found one synthetic account with some Community role and no posting-hold trigger. The two historical migration statements matched their checkout bytes, with MD5 `a48302ac06c0ef042a9dfc5d751b11be` for data and `e8e9d02de41ec4cfff2825ff3439a830` for safety. The [consolidation record](./CL22_COMMUNITY_CONSOLIDATION_2026-12-05.md) reports that the nominated account lacked an eligible Community client role.

| Item | Hosted result | Evidence or prerequisite |
| --- | --- | --- |
| Immutable candidate and exact preview binding | **Blocked** | Linked attempt failed and the dedicated alias was unreachable. The local static build succeeded. |
| Posting hold denies new content | **Blocked** | Auth endpoint unreachable. The 9 local posting-hold assertions passed. |
| Signed-in client reads a private discussion and replies | **Blocked** | Needs reachable Auth, the eligible Community role, and a joined synthetic discussion. |
| Signed-in client reads private group chat | **Blocked** | Needs a reachable candidate and a joined synthetic chat. |
| Pending group invite exposes invitation only | **Blocked** | Needs a reachable candidate and a pending synthetic invite. |
| Member posts and second member reports | **Blocked** | Needs an isolated hosted fixture with synthetic participants and posting enabled inside that fixture. |
| Authorized moderator hides the reported post | **Blocked** | Needs the isolated fixture and an owner or admin account. |
| Member feed removes the hidden post and moderation records the disposition | **Blocked** | Needs the actual hosted report and recorded moderation action. |
| Bilateral peer block denies reads and sends | **Blocked** | Needs the isolated hosted fixture and two eligible synthetic peers. |
| Non-participant cannot see the peer inbox, row or messages | **Blocked** | Needs a reachable candidate and a separate synthetic account. |
| Another household cannot reach the family space or messages | **Blocked** | Needs a reachable candidate and separate synthetic household accounts. |

Hosted acceptance has **0 passes across 11 checks**. The candidate asset verification and hosted read runner require an immutable dedicated staging deployment. The mutation walkthrough requires a disposable hosted fixture with the same candidate assets. The shared preview must retain the posting hold. No preview migration, fixture mutation, merge, or production publication was made in this verification.
