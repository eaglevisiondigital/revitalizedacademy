# Community Wins import, December 21 capture

This round used only the isolated Supabase TEST branch `ferlxtisjxdvkjkgkqiy`. The Git branch starts at `101f143` on main. No production write, deployment or merge ran.

## Source and access

Keep the original Markdown outside the checkout. The command accepts the exact capture by SHA-256. The database checks the file again and compares all parsed positions, names, date labels, UTC calendar dates and bodies with an independently calculated digest in the same transaction. A mismatch rolls the import back.

The only target is the active Holistic Foundations Community, identified by `program:holistic-foundations`. This is the existing program group on TEST. Every imported post uses the captured display name. There is no account matching, Auth creation, contact assignment or membership change. A database constraint allows a missing author ID only on an imported Win. Native posts cannot set imported attribution.

The public RPC runs with the caller's privileges. Only the service role can call the checked import. The inner parser has no API role grants. Both member and moderation views retain caller permissions. Members see published Wins through their own active spaces. The default discussion feed excludes them.

The unique index covers the exact author, original date label including any Updated prefix, and SHA-256 of the full body. Conflicts leave the existing row and moderation state alone. The date has no time of day. The database uses UTC midnight for ordering and the member tab displays the original label. The tab sorts newest first, then by capture position for ties and post ID for stable pagination. Pinned posts keep their badge.

## TEST procedure

Check the branch listing and confirm that the ref is a healthy non-default preview. Check the migration history, the active program space and the existing Wins view before applying anything. The TEST database lacked the prerequisite `20261215171317_community_wins_feed.sql`. It now has that migration and the final definitions in `20261222013945_mighty_wins_import.sql`. The hosted ledger records the prerequisite at `20261222014347`, the initial import schema at `20261222014359` and the parser correction at `20261222014607`. Do not replay those schema changes on this branch.

Use Node 24 with the preview service key in `RVA_PR277_PREVIEW_SERVICE_ROLE_KEY`. Run the first command to check the source, key scope, Supabase response header and endpoint without sending the file. The second command repeats those checks before sending the file to TEST. Neither prints the key or posts.

```sh
node --use-env-proxy scripts/import-mighty-wins.cjs "$CAPTURE"
node --use-env-proxy scripts/import-mighty-wins.cjs "$CAPTURE" --apply-test
```

Use an eligible TEST member's authenticated session for the count. The import role has no read grant on this view.

```sql
select count(*) as visible, count(*) filter (where post_type='win') as wins,
       count(distinct imported_position) as imported,
       count(*) filter (where imported_date_label like 'Updated %') as updated
from public.my_community_wins;
```

## TEST results

The Supabase branch list confirmed a non-default preview with a healthy database. The branch's earlier migration status was marked failed. Read-only catalog checks found no Wins and no Wins view. After installing the missing feed migration, a non-staff member with paid access saw zero rows in the view.

| Check | Inserted | Visible |
| --- | ---: | ---: |
| Before import | 0 | 0 |
| First import | 129 | 129 |
| Replay after correction | 0 | 129 |
| Second replay | 0 | 129 |

The first readback found 122 bodies ending in an extra Markdown separator. A guarded update corrected only those bodies in place after verifying the original batch and the exact expected result. All post IDs stayed the same. The corrected parser handles both the ordinary separator and the missing one before batch 7. The synthetic database test checks every body across both boundaries.

All 129 posts matched the capture individually through the authenticated member view. They contain 63,978 UTF-8 body bytes, 12 Updated labels and 129 distinct positions. The order matched the source dates with capture order for ties. The first and last lines matched at positions 1, 2, 108, 124 and 129. Another paid TEST member outside this group saw zero imported rows. No Win appeared in the discussion feed.

Chromium tested the member tab and moderation with synthetic data at 390 and 1440 pixels, including paging across a same-day boundary and showing the captured date in Honolulu. The hosted readback used the database view, with no frontend deployment.

Four source posts include photos. This import is text only. Retrieving and attaching those photos to the corresponding posts remains follow-up work.
