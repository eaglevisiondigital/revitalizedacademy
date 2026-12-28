# Coaching and Founder review on TEST

## 40 Day Health Mission

From People, open the assigned client, choose Manage Coaching and expand 40 Day Health Mission. The current ten-day milestone has four non-negotiable habits, Focus areas and Recommendations. Save Health Mission keeps the dates, progress and habit identities. The member sees the saved text on the same dashboard card. Empty notes take no space.

The active editor depends on the existing TEST migration `20261227180520_active_health_mission`. Do not replay it. The existing staff RPC checks assignments, current membership, coaching and private access, locks the same mission and compares its revision. The browser submits all four milestones with the original revision. A conflict requires reopening the client. Upcoming missions use the existing payload. Members keep their check-in controls.

## Held V4 Roadmap

Open People, Vitality Assessments, Founder Roadmap review and the saved Roadmap. Choose Edit sections. Overview, each of the 12 Drivers and Recommendations have their own tabs. Use Save section or Undo changes before editing another field. The read-only heading identifies the Driver. Where present, submitted answers remain read-only and the coaching steps appear under Recommendations. That tab also shows the existing action plan when the edition has no standalone recommendations section.

The forward migration `20261228010101_held_roadmap_sections.sql` depends on the saved queue migration. The existing RPC checks the live sign-in, grant, held state, report binding and current revision under a case lock. It takes one section at a time. Each edit is stored privately against the source event and section. The server applies the exact ranges in reverse order when reading the document. The revision advances to reject stale saves. The version, decision rows and original history stay intact. An approval makes that version's sections read-only. The separate score and review-item forms still use the existing version workflow. Existing versions with ambiguous or missing headings stay readable without a whole-document edit fallback.

Remove the frontend entry point first if the feature must be paused. Retain the section table and enhanced read path. Reverting to old reads would hide saved edits. No production migration, notification, report release or approval is part of this work.

## Verification

Run `node --test tests/health-mission.cjs tests/founder-queue.cjs tests/v4-driver-cards.cjs tests/release-338-assets.cjs`. The standalone PostgreSQL tests in `tests/backend/held-roadmap-sections.cjs` describe their isolated PGlite setup. The TEST builder in `scripts/staging/mission-editor` packages only the review and member routes plus dependencies. Supply the TEST publishable key through the environment. Keep credentials, private text and account evidence outside the repository.

See [editable preview scope](mission-editor-preview.md).
