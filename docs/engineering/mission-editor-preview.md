# Editable Founder preview scope

**Decision for this round**
Keep the reading preview read-only. The chart replaces a saved score table. The cards move source answers, trim whitespace and group coaching steps. Plan controls split the text into days and phases. Saving the rendered text could silently change or omit parts of a held Roadmap.

## Implementation

1. In `portal/v3-founder-review/saved-case.js`, give each editable paragraph in `savedViewer`, `savedDriverCards` and `savedPlan` its original section, field and exact span. Extend the same mapping used by `driverRanges`. Keep score graphics, submitted answers, review notes, structural headings and reading checkboxes read-only. Disable editing if the text cannot be matched uniquely.
2. Put one draft in the dialog, shared by the tabs and preview. Editing a paragraph opens a text field in place. Switching views keeps that draft. Undo discards it. Allow one changed field at a time. Prevent navigation into history or another report from applying the old draft.
3. Use the existing `roadmap_saved_case` action `save_section` and the same private section row as the tab editor. Send the expected version, review revision and report binding. Recheck authorization and reject stale or approved versions. Keep one database transaction per save. A later multi-section option would require a new atomic batch operation.
4. Confirm the exact change by reading the saved document again. On a timeout, distinguish a lost response from a rejected write by reopening the report before offering a retry. Never retry a write automatically.

## Risks and acceptance

A repeated phrase, pasted markup, line ending change or hidden source row can make the screen differ from storage. Test both report editions, reordered Drivers, duplicate sentences, Unicode and mixed line endings. Test a second reviewer, expired access, history navigation, an interrupted response and a failed transaction. Check every untouched byte, score, answer, version, approval and the release hold after reload. Repeat with keyboard navigation and phone layouts on synthetic TEST records.

**Estimate**
Allow four to six engineering days for one-field editing. Mapping takes one to two days, shared controls and save handling take two days, and browser and database proof take one to two days. Multi-section editing and approval changes are outside this estimate.
