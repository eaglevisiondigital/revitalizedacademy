# Scheduling Next Round 12 release package

**MODE L: NOT PRODUCTION READY**

Hosted scheduling acceptance stands at **0/18 carried and 0/24 total**, all 24 unrun. The exact-head Deploy Preview is unpublished, and the direct preview database route returned CONNECT 403. The 24 local remainder rows stand at **18 CLOSED LOCAL, 2 HOSTED-ONLY and 4 DIAGNOSED-AND-OWNED**. [Consolidation](s12-6-consolidation.md) · [Opening gate][gate] · [Local remainder][local]

## Candidate and release evidence

| Item | Verified state |
| --- | --- |
| Candidate | Draft PR #160 at `93be693f7890cf553fb70293ca43dcef34361ead`, open, unmerged and conflict-free against live main `1c685b61afc511e24e4e410a9ade2608c8790c0c`. Exact-head checks and the draft proof record supply the bundle's merge-readiness evidence. [Draft PR #160][pr] · [Merge evidence][checks] |
| Exact-head checks | Fresh local DB **282/0/0**, focused frontend **124/0/0**, Edge **40/0/0**, assessment **20/0/0** and rollback **14/0/0**. GitHub Actions regression `46602393204` and assessment `46602393299` both returned `completed, success`. The separate exact-head Netlify check returned `failure`. [Commands and output][checks] |
| Preview publication | Netlify deploy `6b0e7d6e8dbb5c8f46eb8ffa` returned `state:error`, `published_at:null` and `Failed during stage 'building site': Build script returned non-zero exit code: 2`. Deploy Previews lacks the by-name Netlify build binding. Scheduling Release Engineering owns recording and reconciling the approved exact-head origin and matching `/scheduling-build.json`; provider metadata binds the historical hostname to PR #92. [Netlify deploy][deploy] · [Gate][gate] · [Binding and item 11][checks] |
| Preview migration receipt | Zero applies, provider receipts or hosted fixtures. Managed Cloud Environment administration owns restoring and verifying the approved direct route to `ferlxtisjxdvkjkgkqiy.supabase.co` after `curl: (56) CONNECT tunnel failed, response 403` and `http_code=000`. The preview Supabase administrator then owns committed provider, migration ledger, catalog, cron and fixture evidence. [Receipt and ordered actions][schema] |
| Production migrations and rollbacks | Nine forward SQL files and nine paired rollbacks are prepared in dependency order and remain unapplied. All **18/18** files match candidate bytes, with **4/4** pinned original matches. R12-2/R12-5 migration owners own the separate approved `public.appointments` index, its paired rollback and ordering gap. [Full forward and rollback SQL][sql] · [Pinned source and gap][schema] |
| One-pass hosted verification | The runbook specifies the gate, fixture and isolation readbacks, the fixed input table, all 24 ordered actions, exact evidence, pass/fail form and dependency owners. [Updated one-pass package][onepass] |
| D10 policy | Local installed configuration and the actual expiry job proved the ruled 45-minute setting, independent deadlines and return to available open slots. Native registrar, provider, sender and receipt, the actual approved closer roster and all hosted policy behavior remain owned and unresolved. [Policy rows and outputs][policy] |
| Production baseline | Netlify readback identifies current deploy `6b08f18e7db6bef5873e5d1e`, `state:ready`, `locked:true`, `context:production`, `branch:main`, `published_at:2026-11-27T03:02:06.229Z` (November 26, 2026 at 21:02 CST). [Locked production baseline][production] |

## Production switch-over on David's word

**Status in Next12: unexecuted in every part.** Preconditions are David's express authorization, all 24 hosted proof steps passed on the same published exact-head candidate, a closed preview migration and index receipt, and a verified production migration set with paired rollbacks. Release Engineering reconfirms current main, the tested candidate and check status, production lock and baseline, validated recovery point, production catalog and migration ledger, and the approved index and rollback ordering. [Merge evidence][checks] · [Preview migration receipt][schema] · [SQL and rollbacks][sql] · [Locked baseline][production]

1. With the preconditions evidenced and on David's word, merge PR #160 to main and record the resulting release SHA.
2. Apply the confirmed-unapplied production migration set in package order with the paired rollbacks and validated recovery point on hand. Record each provider receipt and migration ledger result. Apply the separately approved index in its reconciled order after obtaining and verifying the exact forward and rollback SQL.
3. Deliberately publish the release from the locked November 26 baseline. Record both deploy IDs, the release SHA and production runtime identity.
4. On production, set and evidence one founder availability window. Make and evidence one open-block booking and one request-mode booking through host approval. Record the generated booking effects before directing the team to use scheduling.

## David list

The existing Netlify Deploy Previews build binding and PR #160 rebuild remain action-board item 11. [Exact action-board wording](s12-6-consolidation.md#david-list)

[pr]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/160
[gate]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/bf2a9e0243da91758f25eb1b49df58c75b726c2b/docs/engineering/scheduling-next12/s12-2-gate.md
[local]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/bf2a9e0243da91758f25eb1b49df58c75b726c2b/docs/engineering/scheduling-next12/s12-2-local-remainder.md
[onepass]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/bf2a9e0243da91758f25eb1b49df58c75b726c2b/docs/engineering/scheduling-next12/s12-2-one-pass-verification.md
[schema]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/7c453ad845e21e6d75074579ae67104240e9c339/docs/engineering/scheduling-next12/s12-3-preview-migration-receipt.md
[sql]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/7c453ad845e21e6d75074579ae67104240e9c339/docs/engineering/scheduling-next12/s12-3-production-migration-set.md
[checks]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/b81c280fa64e6932738a8cada5670229aff64a6f/docs/engineering/scheduling-next12/s12-4-merge-readiness.md
[policy]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/65651ca605bfc2c8376bf756be7c315c04864f39/docs/engineering/scheduling-next12/s12-5-d10-booking-policy.md
[deploy]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b0e7d6e8dbb5c8f46eb8ffa
[production]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b08f18e7db6bef5873e5d1e
