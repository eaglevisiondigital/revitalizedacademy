# Member navigation during a stalled portal request

December 16, 2026 · Local regression evidence combining the mobile fix (`66ab83a`) and dock changes (`4e334e5`)

In a 390 × 844 Chromium viewport, a member could leave Home but got stuck at **Checking member access…** on Events. Reloading the other tab released the wait and Events finished loading. The experiment establishes one reproducible cause consistent with the report. It cannot identify the exact network request on the founder’s device.

| Portal Account user lookup pending | Session locks held | Waiting | Member result |
| --- | ---: | ---: | --- |
| Both tabs on Supabase JS 2.57.4 | 1 | 1 | [Events blocked](01-blocked.png) before user or membership checks |
| Member on 2.120.1, portal on 2.57.4 | 1 | 0 | [Events loaded](02-loaded.png) after user and membership checks |

The [walk log](walk.json) includes individual checks and screenshot digests. The fixture runs the real portal bootstrap and Account module, member HTML, scripts and Supabase browser clients. Playwright intercepts all network requests and supplies synthetic HTTP responses. Unrelated portal modules and styles are omitted. The fixture deliberately holds the portal Account request to `GET /auth/v1/user`. Both runs use the same account and origin. The baseline substitutes the prior member SDK script.

## Cause and change

The portal Account panel calls `auth.getUser()`. Supabase JS 2.57.4 includes Auth JS 2.71.1, whose `getUser()` and initialization use `_acquireLock(-1, ...)`. The browser holds an exclusive lock keyed by the shared session while a user lookup is pending. A new member page can queue indefinitely before it can make its own request.

[scripts/member-browser-sdk.cjs](../../../scripts/member-browser-sdk.cjs) limits the updated SDK to signed-in member pages. It verifies the exact npm browser build and license before packaging, with subresource integrity on the script tag. Pages available only in the pinned snapshot receive the same script update after their original bytes pass verification. The portal, member entry, onboarding, activation, account, password recovery and checkout keep their existing clients. No membership checks, storage keys, permissions or billing logic changed.

Auth JS has used lockless coordination by default since 2.107.0. See `migrations/lockless-coordination.md` in the installed 2.120.1 Auth JS package. The new member client coalesces concurrent refreshes and checks storage before committing a response. Simultaneous cross-tab refreshes also depend on the server’s rotation behavior. Existing legacy clients lack the new response guard. Reload old tabs before acceptance testing.

## Repeat locally

Use Node 24, Playwright 1.62.1 on the Node module path and Chromium 156, or set `CHROMIUM_PATH` to a compatible browser. From the repository root with package-lock dependencies installed, run

```sh
RVA_MOBILE_EVIDENCE=.staging-private/member-mobile node --test tests/member-mobile-browser.cjs
node --test tests/release-338-assets.cjs tests/library-preview.cjs
```

The new client opened Home → Events → Community → Events → Learn → My Program → Home and completed reload and Back with the portal request still pending. Each destination rechecked the user and membership. Denied access and portal logout hid member content.

Separate tests delay refresh responses. The member client discarded a late response after the portal rotated tokens or signed out. Signing out from Home while a portal refresh was pending cleared the active portal and its stored session.

## Hosted acceptance

In a mobile browser on the isolated preview, use an approved test identity with both roles. Leave portal Account open in a second tab. Tap across the same member destinations, return to foreground, reload, go Back and verify account changes. Distinguish the local delayed-response experiment from normal hosted navigation. Physical-device suspension and the live server’s token rotation policy require independent verification.
