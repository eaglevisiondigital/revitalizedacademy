# Mobile menus and My Program · December 16, 2026

These captures use local Chromium with synthetic accounts and data at 390 × 844. Hosted review and DT grading are separate.

## Menu visibility

| Control | Before at `8eded8b` | After |
|---|---|---|
| Staff portal header | ![Original white menu on cream](original-portal.png) | ![Cream menu on a dark green button](portal.png) |
| Member Home dock | ![Original muted nine dots and Learn](original-dock.png) | ![Green nine dots on a cream tile and My Program](dock.png) |

| Resting icon | Before | After |
|---|---|---|
| Staff menu | White on cream, 1.11∶1 | Cream on emerald, 11.11∶1 |
| Member More on Home | Muted green on emerald, 6.86∶1 | Emerald on cream, 11.11∶1 |

Ratios use WCAG relative luminance from computed CSS colors. Cream is `#F7F3E9`, emerald is `#073D27` and muted green is `#A9C9B4`. The nine dots also have a larger diameter. The header, dock background and other controls retain their colors.

## Member walk

[Home](home.png) → [My Program](my-program.png) → [More](more.png) → [Learn](learn.png)

No existing member label conflicted with **My Program**. It now opens `/member/program-library/` from the fourth slot on the bottom dock. Learn occupies the former Program Library row in More, between Workouts and Progress, and opens `/member/courses/`. My Courses remains a separate link to `?view=mine`. The current-page marker tracks the selected view. These changes leave permissions and route URLs intact.

## Local checks

- The member walk passed at 320, 390, 440, 768 and 1440 px. It checked label separation, icon colors, menu opening and dismissal, focus return, selected destinations and switching to My Courses.
- The portal dashboard suite passed 64 states at 320, 390, 768 and 1440 px. It checked the menu in Account, Advocate and Health & Hope headers and verified Escape and focus return on Account.
- The six edited UI files were already present in the reviewed release manifest.

With Playwright and Chromium available, run these browser checks from the repository root. Use `RVA_PLAYWRIGHT_PATH` and `RVA_CHROMIUM_EXECUTABLE` for custom installations. Set `RVA_MENU_CAPTURE` to an output directory to save the current screenshots.

```sh
node tests/member-navigation-browser.cjs
node tests/portal-dashboard-switcher-browser.cjs
```
