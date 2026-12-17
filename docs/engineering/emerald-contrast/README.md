# Dashboard contrast · December 17, 2026

The staff and Advocate Office backgrounds now run from `#04271B` to `#073D27`. Member Home uses the same two colors in the opposite order, preserving the direction of its existing gradient and the gold rings. The darker emerald comes from the existing [Advocate mobile navigation](../../../portal/affiliate-office/office.css). The sidebars and member dock still use `#073D27`. The masthead, portrait, hero, cards, logo, login screen and splash retain their colors.

## Before and after

These local Chromium captures use the same synthetic accounts and page markup in both runs. Only [review-standard.css](../../../css/review-standard.css) and [member-dock.css](../../../member/navigation/member-dock.css) switch between the versions from `8eded8b` and the candidate.

| Surface | 390 × 844 | 1440 × 960 |
| --- | --- | --- |
| Staff dashboard and workspace shortcuts | [Before](staff-before-390.png) · [After](staff-after-390.png) | [Before](staff-before-1440.png) · [After](staff-after-1440.png) |
| Advocate dashboard | [Before](advocate-before-390.png) · [After](advocate-after-390.png) | [Before](advocate-before-1440.png) · [After](advocate-after-1440.png) |
| Advocate Add task | [Before](add-task-before-390.png) · [After](add-task-after-390.png) | [Before](advocate-before-1440.png) · [After](advocate-after-1440.png) |
| Advocate Add contact | [Before](referrals-before-390.png) · [After](referrals-after-390.png) | [Before](referrals-before-1440.png) · [After](referrals-after-1440.png) |
| Member Home | [Before](member-before-390.png) · [After](member-after-390.png) | [Before](member-before-1440.png) · [After](member-after-1440.png) |

## Measurements

| Check | Before | After |
| --- | --- | --- |
| Staff shortcut edge against page, minimum of both gradient endpoints | 1.13:1 | 6.86:1 |
| Advocate primary button label against its lightest gradient stop | 4.17:1 | 5.51:1 |
| Lowest text contrast across the sampled controls | 4.17:1 | 4.60:1 |

Only the existing 1 px borders of the staff workspace shortcuts change to the member navigation’s pale green `#A9C9B4`. The corresponding menu entries keep their original borders. Advocate primary buttons keep their white labels and darker gradient stop. The lighter stop uses the existing staff button green `#1F7750`. The sampled member controls passed on both backgrounds, so they retain their existing colors.

The [contrast test](../../../tests/emerald-contrast-browser.cjs) checks 24 states at each width. It reads 219 mobile and 229 desktop text samples from visible enabled buttons, links and summaries outside the main navigation, including repeated controls. It checks the computed foreground against the underlying solid color or both gradient endpoints. It compares menu paint and the positions and dimensions of controls, headers, images, panels and navigation across the two runs. All comparisons passed. The [switcher regression](../../../tests/portal-dashboard-switcher-browser.cjs) also exercises hover and keyboard focus and checks 64 states across four widths.

Coverage includes all ten Advocate tabs, staff Dashboard, People, Journey, Coaching, Calendar, Messages, Programs, Content Library, Community, Team and Reports, plus Member Home, the photo dialog and More. The staff fixture loads the shell with synthetic records. Backend-specific populated states, decorative overlays, icon-only buttons, other browsers and physical devices remain outside the text contrast measurements. The white mobile menu icon over a cream header remains unchanged under the requested green-on-green scope.

## Reproduce

Use the project dependencies, Playwright 1.58.2 and Chromium 156. From the repository root, run the following commands with Playwright on the Node module path. All browser requests are intercepted. No hosted account, data or credentials are needed.

```sh
RVA_CHROMIUM_EXECUTABLE=/usr/bin/chromium \
RVA_CONTRAST_SCREENSHOTS=docs/engineering/emerald-contrast \
node tests/emerald-contrast-browser.cjs
RVA_CHROMIUM_EXECUTABLE=/usr/bin/chromium node tests/portal-dashboard-switcher-browser.cjs
```
