# Future owner-approved USDA load

No records were loaded on a hosted project. Production contains private member records. Keep this operation outside page code, deploy hooks, builds and Functions. Use the reviewed migration on an isolated staging copy first. Reconcile the project's migration history, nutrition membership helper, disk headroom (including GIN, WAL and backups) and read access before approval. A database missing the membership helper cannot serve these rows. Never grant members direct table access.

1. Review [the input evidence](usda-sources.md). Use fresh USDA archives, preserve hashes, and repeat [the rehearsal](usda-import.md) and the ten named source checks. Confirm counts with a second reviewer, including skipped foods. Resolve differences from the mirrored rehearsal.
2. Generate a new normalized NDJSON file with the converter's `--output` option. Protect it as read-only, record the SHA-256 of that exact file and keep the source archives with the signed-off release record. A per-release file makes interruption recovery simpler.
3. In a trusted operator process only, source `RVA_FOOD_DATABASE_SUPABASE_URL` and `RVA_FOOD_DATABASE_SUPABASE_SERVICE_ROLE_KEY` from the existing secure environment for the approved project. Pass the independently reviewed project URL and digest as arguments. Never place the credential in arguments, logs, a public asset or the shell history.

```sh
node scripts/load-usda.cjs --apply-to "$APPROVED_PROJECT_URL" --sha256 "$APPROVED_DIGEST" "$REVIEWED_NDJSON"
```

The loader accepts only a repository-configured Supabase project. It verifies the file before the first request and uploads at most 100 foods per transaction. Errors stop the job. Prior batches remain committed, so replay the same reviewed file after resolving the error. Repeated FDC IDs are skipped to protect prior records. On an existing catalog, compare source hashes for repeated IDs before sign-off. A corrected record with the same ID needs separate data review.

4. Reconcile counts per release and rerun the read-only SQL checks as a database administrator. Test a paid account, a paused account and anonymous access. Search for a Fuji apple and look up a known product by its full barcode. Confirm that the most recent matching release is returned, then log and read back the serving. Confirm the staff authoring list and publication flags did not change.
5. If checks fail, pause rollout. Preserve the failure counts and restore from the reviewed backup under the project's recovery procedure. No removal of original diet records is necessary.

The existing member Function reads via the project-matched `RVA_FOOD_DATABASE_SUPABASE_ANON_KEY` and the member bearer. It checks nutrition eligibility first. An empty reference result or unavailable reference service still allows live FoodData Central search using `USDA_FDC_API_KEY`. Authorization failures do not fall back.
