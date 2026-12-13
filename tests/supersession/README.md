# Signed agreement replacement rehearsal

Run these tests only with a disposable, synthetic #333 rehearsal database on loopback. The database setup signs two real test agreements through the ordinary RPCs. Only the first member receives a correction. The second remains an independent signed control. The test owner, both members and every other contact must have addresses under `example.invalid`.

## Inputs

* Use an isolated PostgreSQL instance at `127.0.0.1:55439` with the local Supabase roles. Start from a restored **synthetic** #333 rehearsal template with the installed price matcher, agreement requirement backfill and membership provisioning definitions, test owner, two unrelated pending enrollments, published test agreements and disabled merchant routes. The browser rehearsal expects empty community spaces.
* Use local GoTrue, PostgREST, Chromium, Python Playwright, Node, the complete synthetic #333 static test tree and the unmodified input files pinned by `scripts/prepare-signed-supersession.cjs`. The script checks each input digest before building. Supply a local copy of the Supabase JS 2.57.4 UMD bundle from the npm package. The test checks its digest.
* The rehearsal used PostgreSQL 17.12, GoTrue 2.199.0, PostgREST 16.8, Chromium 156 and Playwright 1.62.0. The application, Auth and REST servers bind to loopback ports 3374, 55761 and 55762 respectively. Run one rehearsal at a time.

## Run each case separately

From the repository root, set the input paths and an existing scratch directory in your local environment. Use `CASE=interval6` for CAD 474 per six-month billing interval with monthly cadence. Use `CASE=monthly` for the separate literal CAD 474 each month case. Each creates a new database. A failed run must use a fresh clone on retry.

```bash
set -eu
unset PGHOSTADDR PGSERVICE PGOPTIONS
export PGHOST=127.0.0.1 PGPORT=55439 PGUSER=postgres
case "$CASE" in
  interval6) monthly=no ;;
  monthly) monthly=yes ;;
  *) exit 1 ;;
esac
db="rva_ss_browser_${CASE}_$(date -u +%Y%m%d%H%M%S)"
createdb --template="$SYNTHETIC_333_TEMPLATE" "$db"
psql -X -d "$db" -v ON_ERROR_STOP=1 \
  -c "SET rva_fixture.monthly='$monthly'" \
  -f tests/supersession/seed.sql -f tests/supersession/catalog.sql
psql -XqAt -d "$db" -v ON_ERROR_STOP=1 -f tests/supersession/signed-originals.sql > "$SCRATCH/$db.before.json"
psql -X -d "$db" -v ON_ERROR_STOP=1 --single-transaction \
  -f supabase/migrations/20261213220820_signed_enrollment_supersession.sql
python3 tests/supersession/proof.py --db "$db" --before "$SCRATCH/$db.before.json" \
  --gotrue "$GOTRUE_BINARY" --postgrest "$POSTGREST_BINARY" \
  --baseline "$SYNTHETIC_333_SITE" --locked "$LOCKED_STATIC_INPUT" \
  --sdk "$SUPABASE_JS_UMD" --out "$SCRATCH/$db"
```

`seed.sql` and `catalog.sql` are test fixtures. They use synthetic contract text with the published template ID, key, version and merge field names. The new requirement uses the same contract as Foundations with a CAD one-time catalog choice. The original six-month interval appears on the staff screen as CAD 79 per month and CAD 474 every six months. The older member screen labels that charge monthly. The separate monthly price fixture exercises an actual CAD 474 per month. Only the isolated test catalog is configured. Review the rendered legal text separately before any real correction.

## Evidence

* `events.json` records the generated asset digests, migration source digest, original signature, the rejected ordinary edit, staff preview and approval, external deposit, five monthly dates, exact reviewed text presented to the member, issued payment statement link and activation. A staff member generates and copies the link. A fresh mobile member login follows that same link. An anonymous viewer, a different authenticated identity and an unknown statement ID receive no statement. The first date is January 1, 2027 or the first of the next month if the run is later.
* PNG captures document the staff and member pages. Each login uses a fresh Chromium context and the real local GoTrue password flow. The portal uses PostgREST for the reviewed RPCs. Credentials stay local. The gateway refuses email, external payment and other provider traffic. Browser routing and the content security policy restrict requests to this loopback origin.
* `controls-*.json` contains counts and SHA-256 digests for unrelated rows in every public and private application table before correction, after assignment and after signing. On activation the standard flow creates the test member's household and program spaces in the empty community fixture. The test verifies those inserts and their ownership separately. Both signed agreements and their acceptance rows are also compared to the pre-migration capture. The raw signed text, canonical row hashes, tuple locations and inserting transaction IDs must match throughout. The cross-version comparison omits the new nullable relationship column. A separate post-installation digest includes it.
* `network.json` contains only HTTP method, path and status. Unrelated staff widgets can return 401 before login or 404 when their optional functions are absent from the test schema. External API calls to list payment or staff records are refused locally. The ordinary signed edit must fail. The workflow RPCs and real sign-ins must succeed. No processor checkout, payment collection or live email is involved.

Keep the local service logs, transient secrets and generated overlay outside the repository.

## Related database tests

Each test installs the migration itself. Start each on its own fresh loopback clone and prepare it as indicated. Use the same connection settings as the browser rehearsal.

| Test | Initial database | What it checks |
| --- | --- | --- |
| `regressions.sql` | `rva_ss_regression_*`, synthetic #333 before the two additional signers | Existing agreement behavior, privileges, trial and complimentary safeguards |
| `verification.sql` | `rva_ss_verification_*` after both fixture scripts | Staff restrictions, direct writes, stale terms, proof of payment and activation |
| `positive.sql` | `rva_ss_positive_*` after both fixture scripts | Positive amounts, duplicate protection and synthetic processor outcomes |
| `concurrency.cjs` | `rva_ss_concurrency_*` after both fixture scripts | Concurrent confirmations and immutable originals |

Run SQL files with `psql -X -v ON_ERROR_STOP=1 -d "$db" -f "tests/supersession/$test.sql"`. These tests roll back. Run the race test with `node tests/supersession/concurrency.cjs "$db"` using the local `pg` dependency. That test commits to its disposable clone.
