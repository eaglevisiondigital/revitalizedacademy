# V4 next steps for a non-client

## Where they appear

The existing staff action is **Action Center → Secure client journey link**. The recipient opens that link and finds **Your Vitality Roadmap → Recommended next steps** on their Journey. There is no second login, public report lookup or separate report page. The link is a private credential. Do not put real links in test output.

All Journey links get at most the same limited report, even with member parameters or an existing member session. The paid member route and staff review route stay separate. This change removes file signing and free-text report messages from the bearer-link response. A PDF-only recipient will see no Roadmap through this link. The other Journey sections continue to work.

## Read contract

1. The existing `journey-link` Edge entry checks configuration and origin. The GET handler checks a single 64-character token against the active, unexpired link and its real contact and journey. No report, version, role or contact from URL parameters selects what is returned.
2. Only the service role can execute `public.journey_lead_roadmap`. In one SQL statement the reader rechecks the link, recipient, completed Vitality assessment and latest report and version. A cancelled journey, conflicting report, newer draft, held case, future send or missing approval denies the report. The function cannot release anything.
3. The issued record must be sent and its V4.0 version approved and released. The reader expects the following fields in the private immutable `approved_snapshot`. The delivery link ID must match exactly. The two approval receipts must identify different actors in the Justyn Oliver and Elle Sherwood seats at the version being read. This trusts the issuer to authenticate the actors when recording the receipts.
   * `journey_link_id` is the authorized delivery link UUID. A different link to the same journey does not confer access.
   * `founder_approvals` is an array of two objects with `actor` (UUID), `seat` and `version` (number).
   * `lead_preview` is the reviewed output of the V4 steps generator for that version. Its only key is `drivers`, in canonical order. Each entry contains only `driver` and `steps`.
4. SQL rebuilds the steps from allowed fields. It rejects invalid names, wrong counts, nested fields, markup, links, extra lists, private headings, day numbers and direct copies of unlabeled day actions when the private calendar is present. The Edge handler checks again and constructs a new `report` object with only `available: true` and `drivers`. Missing or malformed data returns `report: null`. It never serializes the source document, plan, approval history, PDF link or an error from the database.
5. The page makes one uncached GET. It checks the object before rendering plain text, clears the panel on navigation or error, and prints the steps locally. No full document is fetched or kept hidden.

## Boundaries

This draft adds no issuer, grant, release or backfill. The legacy PDF workflow cannot populate this contract. A future authorized issuer must bind the verified delivery link to the correct person, take both approvals from the trusted review history and write the final version's checked projection. It must never use a draft, browser-supplied identity, or older projection. The private Founder queue remains HELD. The preview does not connect to production.

## Verification

Run with Node 24 from the repository root after `npm ci --ignore-scripts`.

```sh
node --test tests/v4-journey-server.mjs
node --test tests/nmi-release-lock.cjs tests/release-338-assets.cjs
deno check --frozen --config=supabase/functions/deno.json supabase/functions/journey-link/index.ts
python3 -B tests/v4_journey_hosted.py "$DRAFT_ORIGIN" "$PRIVATE_EVIDENCE_DIR"
```

The branch preview packages only the real Journey page, assets and isolated runtime binding. Its Netlify function runs the same GET and migration with a disposable in-memory PostgreSQL database. Non-report contact data and activity logging are simulated. The approved synthetic Driver choices are pinned to the exact output tested in draft #452. There is no live Supabase URL or credential.

The server test replaces all 40 private day actions and requires a byte-identical full response. The hosted test checks the actual desktop, mobile, print and direct HTTP results, including an attempted member override. The workflow compares the hosted response hashes to both server results. The release and checkout tests cover the existing package and payment link rules.
