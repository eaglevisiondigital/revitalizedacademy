# PR 338 hosted walkthroughs

Local Netlify onSuccess plugin for the isolated PR 338 preview. The plugin is inert without a build-only RVA338_ACCEPTANCE value. Scope it to this review only and remove it after the run. Keep the plugin outside the published file list.

The private input is a JSON object with these fields.

| Field | Purpose |
| --- | --- |
| fixtures | Map of synthetic role names to email, password, and optional TEST auth ID. Valid roles are owner, member, member2, advocate and coach. The runner checks each signed-in ID against the assigned TEST UUID. |
| token | Run marker, 64 lowercase hex digits. This confers no permissions. |
| cases | Ordered array of case names. The default runs coaching, calendar, nutrition, live, health, habits, reports and advocate. |
| only | Optional array of item numbers. It selects matching cases and is passed to each walkthrough. Related steps can run together. |
| retry | Optional boolean for a focused rerun. A repeated browser action requires a new run. Upload retries only resend identical bytes. |

A login smoke check uses the case name login:owner, login:member, login:member2 or login:advocate. Use health.afterRelease separately after the synthetic Roadmap release. Supply only the TEST accounts needed by the selected cases.

The plugin validates the public preview configuration, commit receipt, site, origin, branch, TEST project and synthetic payment mode. It installs pinned browser dependencies in private temporary storage before writing a short-lived login file. Each case runs in an isolated process with its own browser, with the Netlify environment excluded. A failed case does not stop later cases. AUTH POST responses establish login success and the TEST identity. Screenshots require a signed-in page on the expected origin.

Only the authenticated synthetic TEST owner can insert private evidence, with a time-limited storage policy restricted to this review, PNG or JSON files and a maximum size of 1.5 MB. Boot/state.json and Finish/state.json record run status. Each case folder contains state.json with the sanitized log tail and diagnostics, ledger.json with exact paths and hashes, results.json, and approved PNGs. Login case folders use login-owner and similar names. The release folder is health-release. Debug screenshots, installer files, and browser state never enter the uploads.

Run the offline guards with `node --test guard.test.cjs`.

For follow-up checks on already populated fixtures, `retry` keeps the calendar, guest and profile checks read-only. The habits check reopens the whole-program plan option and confirms duplicate protection on the existing roster. Other cases perform their normal actions. The browser suppresses the optional Netlify review toolbar. Playwright masks sign-in addresses and unrelated directory names where visible. The saved image digest covers the captured pixels, including masks.
