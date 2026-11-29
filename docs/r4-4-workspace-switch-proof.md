# R4-4 Workspace Switch preview proof

## Round 3 record

[Draft PR #97](https://github.com/eaglevisiondigital/revitalizedacademy/pull/97) is at `16f63b8a2d3fdd3940e10dad2c01c31761af30e1` on `codex/rva-round3-workspace-switch`. Its release note says, “This branch reconstructs the patch against the available Git baseline.” The supplied original patch pin is SHA‑256 `6722e0ecb05ea29ceca5904c065521dc53e5e03140d2c9619a2e90703ec1fa81`. The checkout carries the reconstruction, so this run used the Git revision as its baseline. The dropdown requires the Office shell and live access verification. Its local auth and Account styles wrap button labels. Preview proof stopped before the real authenticator UI and hosted destinations.

Round 4 invalidates Office access visibility and any pending Office verification on a non-renewing session change, preserving the client entry and ordinary same-token sign-in notifications. A normal token renewal rechecks permission. Local results were 13/13 session unit checks, 20/20 Chromium checks, and a 395-file build. A comparison to the local `79debed` build changed exactly `portal/index.html` and `portal/portal.js`. The local build and fixture checks cannot certify a deployed runtime.

## Route A

1. Fetch the staged preview alias `https://r4-workspace-switch--revitalizedacademy.netlify.app/portal/`. Record the proxy or origin HTTP status, final URL, deploy ID, preview build source and timestamp (CT). The current run's probe returned curl exit 56, CONNECT 403 and HTTP 000. The observed custom host list was empty.
2. Use a browser with DevTools Network enabled and run the complete ordered [proof matrix](r4-4-workspace-switch-route-b.md), including its preflight. Use a fresh browser profile. Save the screenshots and per-case record under the corresponding case names. The same instructions and evidence apply to both routes.
3. Close the proof only after all cases pass on the same preview build. Put the evidence IDs in [the release record](r4-4-workspace-switch-release.md).

## Route B readiness

The Netlify alias in the companion pack is reserved by the deployment instructions. A candidate deploy at that alias has yet to be verified or created. PR #97 deliberately skipped Netlify. The recovery candidate `6b0c1f0ebd18819b88c1e767` belongs to PR #92 and cannot prove the Switch's revision.

The PR #94 record lists all fixtures as unprovisioned, and the environment has no Auth Admin or deploy-publish operation. No fixture or release write took place. The pack identifies exactly which fixtures to create in the permitted preview project and where to enter the evidence. The checked-out production build lacks the Office client shell and real authenticator controls and hardcodes the production project in both Staff and Client runtime entrypoints. The isolated preview must use the full deploy source with those surfaces and test bindings verified before sign-in.
