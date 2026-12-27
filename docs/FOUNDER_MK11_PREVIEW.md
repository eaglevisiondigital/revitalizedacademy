# Founder text editing and the MK11 Matrix

This draft covers items 6, 7, 8 and 9 of the December 26 round. The Founder changes run only in the isolated TEST preview. The production composer keeps its original adapter. The website changes are in the source pages and staging allowlist. They have no production release operation.

## What changed

The private V4 editor has an Overview tab, a tab for each Driver and a Recommendations tab. Choose **Edit in report** to edit recognized paragraphs in the rendered Overview and Driver cards. **Show saved report** returns to the original view without losing private draft changes. **Edit text** takes you to the same draft in tabs. The form shows a preview for each changed field. The existing reason, private version save, access expiry, historical view and score correction rules still apply.

The editor matches each block to its original position and checks that joining all the unedited blocks reproduces the complete original. Submitted answers, headings, saved scores and Founder notes stay out of the text fields. Only unambiguous matches get an inline field. Text with unfamiliar Driver headings or mixed line endings stays read-only. Keep one to three distinct numbered recommendations per Driver. The 40-day plan retains its separate existing editor. Approvals and member release remain separate.

Each Driver card has a closed **Source answers** disclosure. The original private copies in Overview remain available with Whole Person first. Older reports with a list in Overview only can show that list inside the corresponding Driver card too.

## Matrix order

Justyn’s MK11 artwork names the four focus areas. The round brief gives the four principle labels. The numbered key pairs them by clockwise position. The chart positions are display numbers. Existing questionnaire keys, scores and score calculations do not change.

| Position | Principle in the brief | Focus in the supplied art | Drivers clockwise |
| --- | --- | --- | --- |
| 1, top | Cellular Hydration | Energized, yellow | Cellular Hydration, Systemic Detoxification, Electrobiology Regulation |
| 2, right | Cellular Detoxification | Refined, rose | G.I. Renovation, Hormonal Balancing, Neural Repatterning |
| 3, bottom | Cellular Nourishment | Athletic, blue | The Living Diet, Functional Training, Holistic Recovery |
| 4, left | Cellular Regeneration | Organized, lilac | Momentum Regimens, Mentality Realignment, Wise Budgeting |

The homepage and webinar use the supplied transparent PNG with matching focus buttons and clickable arcs. The family page uses the same four existing icons in the new order. During review, the three isolated routes show the website sections with local assets. External actions and video playback are omitted. In the Founder chart the outer ring identifies the principles. The inner sectors use a continuous red to green scale with exact scores alongside, including Wise Budgeting. Colors have no effect on calculations.

## Tests

Run these from the repository root.

```sh
node --test tests/founder-queue.cjs
python3 -B tests/founder_review_fixture.py | node tests/v4-driver-cards.cjs
npm run check:js
```

The fixture uses the fictional garden intake and the existing V4 source formatter. The tests compare every source on all twelve cards, test keyboard navigation and inline synchronization, check exact version payloads, reject invalid steps and mixed score changes, and open every website focus area. These tests are local.

## Hosted acceptance

1. Attach the editor to the newly built TEST portal with `require('./scripts/staging/founder-queue/attach.cjs')(outputDirectory)`. The builder checks for the TEST project, synthetic mode and local portal dependencies. Keep generated reports and sign-in details outside the build and repository.
2. Use an authorized synthetic owner with the existing private health and CRM permissions and an unexpired Test founder seat on a new, isolated proof case. Use the title **V4.0 garden TEST**, the six-field document from `python3 -B tests/founder_review_fixture.py`, proof enabled, member release held and zero approvals.
3. Start a fresh Playwright page on the verified hosted revision. Run `await require('./tests/founder-tabs-walk.cjs')({page, origin, email, password, proof})` with a private screenshot callback `proof(name, page, locator)`. Keep the browser on the hosted origin and use real TEST authentication. Sign out through the portal after the walk and discard the browser context.
4. Check that the TEST seat opens the garden case, all four colors and labels are present, the sample low planning score is red and the old sentence is gone. Check the opened and closed source lists on all twelve Drivers. Edit the Overview, Hydration and its recommendations. Save one private revision and reload. Compare the entire text against the three intended edits. Confirm the unchanged plan, two pending approvals and held release.
5. Inspect `/matrix/home/`, `/matrix/webinar/` and `/matrix/families/`. Check the order against the table and open all four focus areas on both interactive pages. The same walk captures these three sections after Founder sign-in.

The test never approves, locks or releases a version. It returns a digest and step names without private report text. A local pass or a public screenshot alone does not prove Founder access.

## Visual review of the score chart

A synthetic TEST owner with private health and CRM permissions can open `/portal/?matrix=example` on preview 459. This read-only example renders the V4 chart and styles with fictional scores. It has no queue entry or editable report. It is useful for checking the order, colors and low-to-high scale before a Founder proof case is available. A screenshot of this example cannot prove access to a report, edits or source answers.
