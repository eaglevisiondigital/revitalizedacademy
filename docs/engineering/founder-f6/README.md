# F6 · 40 Day Health Mission text fields

**RVA F6 local** runs the coaching dialog from `portal/index.html` in Chromium at 390 × 844 and 1440 × 960. Find this editor under People → Directory → client → Manage Coaching → 40 Day Health Mission. The [browser test](../../../tests/founder-mission-browser.cjs) opens the dialog directly and intercepts all requests at `http://127.0.0.1:4176/portal/`. It serves the local styles, mission editor and bundled Noto Sans font. A synthetic client saves and reopens records in memory.

| Check | 390 px | Desktop |
|---|---|---|
| Automatic growth in the current editor | [Before typing](empty-390.png) · [After typing](expanded-390.png) | [Before typing](empty-1440.png) · [After typing](expanded-1440.png) |
| Delayed font in the fallback editor | [Before fix](font-before-390.png) · [After fix](font-after-390.png) | [Before fix](font-before-1440.png) · [After fix](font-after-1440.png) |

## Results

[PR #342](https://github.com/eaglevisiondigital/revitalizedacademy/pull/342) already added automatic growth on input. In browsers without CSS `field-sizing: content`, the script calculates the height of each field. If a web font arrived after typing, an extra line could wrap below the visible area without changing the width of the editor. The script now measures the visible fields again when fonts finish loading.

- At both widths, the delayed font clipped four of 20 fields on [48d0a0d](https://github.com/eaglevisiondigital/revitalizedacademy/commit/48d0a0d3059b3a5a099b7fbee091875a9bbc12aa) and zero on this branch. The last line of the Day 10 target is visible after the fix.
- In both native and fallback modes, all four targets and 16 habits grew with multiline input. All 20 retained their values and line breaks after saving and reopening, then fit after switching between widths. Shortening the first target reduced its height.
- All four [editor tests](../../../tests/health-mission.cjs) passed, including the delayed font event, validation, and closing the record while a save is pending.

## Repeat the check

Use Playwright with Chromium at `/usr/bin/chromium` or set `CHROMIUM_PATH`. Screenshot comparison needs the baseline commit locally and Liberation Sans for the initial fallback.

```sh
node --test tests/health-mission.cjs
RVA_F6_SCREENSHOTS=docs/engineering/founder-f6 node tests/founder-mission-browser.cjs
```

Playwright disables native field sizing to exercise the fallback in Chromium. Actual legacy browsers, hosted authentication and database persistence were outside this check. No deployment, production packaging or data changes. Any future release must include the updated `portal/portal-health-mission.js` in its reviewed assets.
