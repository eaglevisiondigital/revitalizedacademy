# S-3 hosted scheduling acceptance

## Closing diagnosis

Hosted work CANNOT run now.

S-1 observed `mode: restricted`, `state: enforced`, `allowed_hosts: []`, and `observations_current: true`. Both the bundle-named host and the PR #160 staging alias stopped at the CONNECT proxy with curl exit 56. [S-1 allowlist probe](https://github.com/eaglevisiondigital/revitalizedacademy/blob/codex/rva-sn-1/docs/engineering/scheduling-next/s-1-allowlist-probe.md)

`https://6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app/`

```text
curl: (56) CONNECT tunnel failed, response 403
0 000
```

`https://deploy-preview-160--revitalizedacademy-staging.netlify.app/`

```text
curl: (56) CONNECT tunnel failed, response 403
0 000
```

The opening candidate was PR #160 head `afed8496a80338aa81476397c75654c30f923e5a`. Netlify metadata identifies the bundle-named permalink as `review_id: 92` with `commit_ref: af1070f8b969960141b0183fce98e1b403f8b9b2`. The other URL is the PR #160 staging alias. The immutable preview deploy ID and exact hostname serving the candidate SHA remain a named Netlify metadata gap. The scheduling engineer owns obtaining that evidence from the Netlify project owner and matching it to the current draft PR head before any fixture activity. [PR #160](https://github.com/eaglevisiondigital/revitalizedacademy/pull/160) · [S-1 allowlist probe](https://github.com/eaglevisiondigital/revitalizedacademy/blob/codex/rva-sn-1/docs/engineering/scheduling-next/s-1-allowlist-probe.md)

## Packaged David step

1. Open the ChatGPT Codex environment settings for the revitalizedacademy environment.
2. Open Public internet access.
3. In the field "Additional allowed domains" (the restricted HTTP custom host list), confirm this exact entry is present, character for character: 6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app (note the double hyphen between e767 and revitalizedacademy).
4. Click Publish, not Save draft; a saved draft does not take effect.
5. Confirm the settings page shows the published state with the entry listed.

Verify afterward with a fresh engineer-environment probe returning a status line instead of CONNECT 403, and quote that status line. The five clicks above cover the named PR #92 hostname. For scheduling acceptance, the scheduling engineer separately verifies transport and the preview Supabase binding at the provider-confirmed PR #160 hostname, and confirms synthetic fixture authority and outbound notification isolation before sign-in.

## Acceptance record

The S-1 result closed this handoff in the blocked form. No live acceptance step ran. S-2 reported no provider receipt. Its exact-project lookup returned `{"error":{"name":"NotFoundException","message":"Project not found"}}`. The holder of working Supabase access to `ferlxtisjxdvkjkgkqiy` owns the preview index receipt for step 10. S-2 separately records a source gap for the requested `public.appointments` index with the Round 12 migration owners. [S-2 preview migration proof](https://github.com/eaglevisiondigital/revitalizedacademy/blob/codex/rva-sn-2/docs/engineering/scheduling-next/s-2-preview-migrations.md)

| Step | Hosted result | Evidence state |
| --- | --- | --- |
| 1. Anonymous landing | FAIL (not run) | CONNECT 403 prevented reaching the Netlify origin. |
| 2. Founder fixture sign-in | FAIL (not run) | No preview fixture session. |
| 3. Founder one saves a call purpose | FAIL (not run) | No hosted purpose fields or record ID. |
| 4. Founder one configures recurring and date-specific windows | FAIL (not run) | No hosted window settings or record IDs. |
| 5. Founder two saves a limited window | FAIL (not run) | No hosted founder two window ID. |
| 6. Founder capability with no active windows | FAIL (not run) | No hosted empty-availability observation. |
| 7. Preview as advocate and active purpose visibility | FAIL (not run) | No hosted founder preview, purpose list, or slot observations. |
| 8. Health Advocate books a three-way call | FAIL (not run) | No hosted booking confirmation or ID. |
| 9. Generated Team Calendar entry | FAIL (not run) | No hosted calendar entry or ID. |
| 10. Competing booking returns `SLOT_TAKEN` and creates no duplicate | FAIL (not run) | No hosted rejection or duplicate count. No S-2 index receipt. |
| 11. Generated follow-up to-dos in My Work | FAIL (not run) | No hosted follow-up task IDs. |
| 12. Appointment board status | FAIL (not run) | No hosted column or booking observation. |
| 13. Meet and greet and consultation bookings | FAIL (not run) | No hosted booking IDs. |
| 14. Future-only availability change and named conflict | FAIL (not run) | No hosted conflict label or before-and-after booking observation. |
| 15. Configuration change audit log | FAIL (not run) | No hosted audit event ID. |
| 16. Advocate booking isolation and configuration permissions | FAIL (not run) | No hosted role, booking, or permission responses. |
| 17. Assigned Kanban task in combined My Work | FAIL (not run) | No hosted task ID or assignee observation. |
| 18. Sign-out | FAIL (not run) | No preview fixture session was opened. |
