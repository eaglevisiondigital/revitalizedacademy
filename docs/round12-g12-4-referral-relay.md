# G12-4 follow-up on issued referral links

**Partial.** The protected issuance and traffic records establish that some issued links received historical redirects and that decorated browser URLs also received JSON errors on the locked production deploy. The fresh signed-out browser and destination-flow check remains **NOT PROVEN** for the real links. Checklist item 2 remains **NOT PROVEN**.

## Issued URL inventory

A read-only production database transaction joined the nine in-scope profiles to `private.affiliate_memberships`, evaluated the existing referral authority predicate, and read `private.affiliate_request_receipts` filtered to `action='links.issue'`. The live issuance routine applies its authority checks, puts the returned destination and exact URL into the receipt, and records it by caller and idempotency key. That establishes the backend-issued value while allowing for separately distributed links whose exact text never entered the receipt store.

```json
{"authorized_profiles":9,"destination_slots":27,"issue_receipts":27,"distinct_backend_issued_urls":11,"profiles_with_receipts":4,"destination_slots_without_receipt":16}
```

The source came from the receipt record itself. The protected correlation joined returned URLs byte-for-byte against existing Netlify GET URLs, with a second comparison on the verified profile code and destination to identify decorated variants. Individual IDs, link values, query values, and request identifiers stay in the restricted evidence.

## Existing production outcomes

Netlify site observability queried the locked-deploy window from November 26, 2026 at 9:02:07 p.m. Central to November 30 at 7:00 a.m. Central. The request list used `FunctionName=affiliate-friday-referral` and `Method=GET`. The list contained 100 distinct request IDs, all for `/r/` URLs at the production origin, and its next page was empty. The separate content-type query added `StatusCode=404`. One existing exact 303 and one decorated 404 were verified independently through request detail.

```json
{"request_list":{"303":55,"404":45},"status_404_content_types":[{"key":"application/json","count":45}]}
{"exact_issued_urls_with_303":5,"exact_issued_url_303_requests":51,"exact_issued_url_404_requests":0,"exact_issued_urls_without_a_matching_request":6}
{"404_approved_code_and_destination_plus_fbclid_only":27,"404_approved_code_and_destination_plus_fbclid_and_utm":6,"404_malformed_code":12}
{"request_detail_examples":[{"method":"GET","status_code":303},{"method":"GET","status_code":404,"content_type":"application/json"}]}
```

The decorated 404s had codes and destination keys linked to in-scope records. Their extra keys were Facebook click tracking or that key plus three ordinary UTM parameters. This describes the observed request patterns. The connector did not return a response body, a Location header, a correlated destination navigation, or the exact rejection reason. Follow-up evidence must come from the deployed function's denial diagnostics or a candidate browser run. None of the observed URL variants can be identified as the exact reported bio link. Scoped incident searches returned zero matching Drive documents and Gmail messages.

The protected database continuity query joined pre-existing, non-revoked touches from the deploy start through November 30 at 6:25 a.m. Central to form pins by touch ID and then to conversions by pin ID. The private per-profile, per-destination analysis kept these separately from exact URLs because the touch record has no exact Netlify request identifier.

```json
{"existing_nonrevoked_touches":44,"profile_destination_pairs_with_touches":7,"downstream_form_pins":1,"linked_conversions":0}
```

## Candidate regression

The scoped regression exercised both historical decoration patterns with synthetic inputs. Each received HTTP 303 to `/consult.html`, with an issued attribution cookie and only the valid server-generated fields passed to the mocked RPC. The same end-to-end browser proof remains open. [Regression test](../tests/affiliate-friday-referral.test.mjs)

```text
node --test tests/affiliate-friday-referral.test.mjs
ℹ pass 28
ℹ fail 0
ℹ skipped 0

node --test tests/social-share.test.mjs tests/affiliate-friday-referral.test.mjs tests/affiliate-friday-office.test.mjs tests/staff-session-runtime.cjs tests/payments-v1.test.mjs
ℹ pass 64
ℹ fail 0
ℹ skipped 0

node scripts/verify-referral-visitor-local.mjs
{"passed":19,"failed":0,"skipped":0}
```

## Fresh browser acceptance and owners

Fresh signed-out verification remains at 0 passed, 0 failed, 11 known exact issued URLs unrun. Sixteen more profile and destination slots lack an issued URL in the receipt store. Existing telemetry shows redirects and one historical attribution continuation. It does not establish full browser rendering or continuity for a new visit.

```text
curl -sS -I --max-time 12 -o /dev/null -w 'origin_http=%{http_code} connect_http=%{http_connect}\n' https://revitalizedacademy.com/
curl: (56) CONNECT tunnel failed, response 403
origin_http=000 connect_http=403

curl -sS -I --max-time 12 -o /dev/null -w 'origin_http=%{http_code} connect_http=%{http_connect}\n' https://6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app/
curl: (56) CONNECT tunnel failed, response 403
origin_http=000 connect_http=403
```

- **Environment owner.** The enforced custom host list was empty and both requests ended at proxy CONNECT. Confirm the precise approved candidate host appears in the enforced list and is reachable.
- **Preview policy and Netlify release owners.** Bind the immutable candidate and its frontend to the preview project, and use synthetic accounts under current approved policies to verify signed-out rendering and attribution. The four linked synthetic policies found previously are expired. The safe proof needs an authorized disposable path since a live production referral click can insert a real touch.
- **Share Center owner.** Where the receipt store has no endpoint-issued URL, establish whether the destination was ever issued or shared out of band and record the exact value in the private incident evidence. Preserve actual destination offers separately from the three possible destinations.
- **Incident owner.** Provide the exact reported bio link through its owner and the established private coordinator. A tracked variant in historical traffic does not identify the verbatim reported link.
- **Referral runtime owner.** Correlate the historical JSON denials with the protected runtime reason and verify the candidate with both observed social-parameter patterns on disposable preview records.

Production work in this follow-up used existing protected logs and read-only database metadata and records. No fresh request to a real referral URL was sent, and no production changes were made. [Original candidate evidence](round12-g12-4-referral-visitor.md)
