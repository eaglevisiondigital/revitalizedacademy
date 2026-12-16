# Preview an import into Community Wins

**Yes, approved post text can be copied in batches from an authorized export.** There was no Mighty Networks connector in the codebase. The [member composer](../../../member/community/actions.mjs) publishes one post at a time. [Wins policies](../../../supabase/migrations/20261215171317_community_wins_feed.sql) tie posts to the signed-in author and destination group. Manager moderation access alone does not grant the right to post as another member.

This [preview tool](../../../previews/wins-import/) runs in one browser tab with a sample group and preview host. It uses no credentials, scraper, network APIs or persistent storage. The import populates a temporary Wins feed. Reload or **Clear preview** discards it. The separate PostgreSQL test below proves that the same rows fit the real Wins schema and membership policies. There is no connection from the preview page to a live database.

## Try it

1. Open `/previews/wins-import/` in the preview build and choose **Try sample posts**.
2. Select both eligible posts. The third is a duplicate and the fourth has no permission. Check the confirmation for the sample group and click **Import 2 into preview**.
3. Review **Community · Wins**. Both posts appear under **Preview host · Saturday Walks** with a line crediting the original source. Choose **Try sample posts** again. No additional posts qualify.

| Local Chromium view | Mobile | Desktop |
| --- | --- | --- |
| Select approved posts | [390 px](review-390.png) | [1280 px](review-1280.png) |
| Review imported wins | [390 px](wins-390.png) | [1280 px](wins-1280.png) |

## Prepare an authorized export

Use **Choose CSV** with synthetic or de-identified text only. Map the export to a UTF-8 CSV with the following columns. This is a review template. Actual export column names and availability have not been verified.

```csv
post_id,body,permission
104,"I took the stairs all week, even on Friday!",yes
107,"I finished my first three-mile walk.",yes
```

- Supply stable IDs of 1–96 letters, digits, underscores or hyphens, starting with a letter or digit. Use a single source network per run. Keep IDs stable on retry.
- Use the literal `yes` only after the author approves sharing that exact text with the intended group and its community managers. The browser cannot establish consent or automatically remove sensitive details. Review the text manually. Remove names, links and private health information. Photos, comments, reactions, source users and original dates are outside the import.
- Limit each batch to 100 data rows and 1 MiB. Quote fields containing commas, quotes or line breaks, doubling internal quotes. The tool skips unsafe text, missing permission, duplicate IDs, duplicate text and bodies over 12,000 characters including attribution. Conflicting text or permission for one source ID holds all its copies. Malformed CSV fails before import.
- Selecting a different set of posts clears confirmation. Stable source-derived IDs prevent overwriting or moving an imported post. The preview checks only posts loaded in this tab.

**If no export is available**, the original author can paste their win in **Community → Wins → Share a win or testimonial**, confirm the group and choose **Share with group**. Without permission, leave the post out. A real staff-assisted import still needs an agreed destination and posting identity, verifiable authorization for each post, and a separately reviewed server path that enforces those choices. No production workflow or schema changed.

## Verification

The [preview modules](../../../previews/wins-import/) use an explicit file input and render plain text. A content security policy blocks data connections and forms. The tool is absent from production file lists. For local testing, copy only the four preview assets into an isolated preview build, serve over HTTPS or loopback, and use the sample.

- `node --test tests/wins-import.test.mjs` passed six checks for parsing, consent, conflicts, group access, replay and isolation.
- `node --test tests/wins-import-browser.cjs tests/community-wins-browser.cjs` passed both browser tests with Playwright and Chromium. Only the four static files were requested during the import walkthrough. Local browser tests used intercepted preview origins and synthetic data.
- The [backend check](../../../tests/backend/community-wins.test.cjs) passed both parent and batch tests in a disposable loopback PostgreSQL 17 database restored from the repository baseline and migrations. It uses the existing synthetic eligibility fixture. Under real authenticated row security, two rows appeared in Wins and the manager view. Replaying the batch inserted zero. Hiding one and replaying left it hidden. An unauthorized destination or author rejected the whole statement. Anonymous, expired and muted writers were denied. All fixture writes rolled back. This test runs under `npm run test:backend`.
