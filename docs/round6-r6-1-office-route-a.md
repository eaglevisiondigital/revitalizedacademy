# Round 6 Advocate Office engineer acceptance

Candidate source is PR #92 at `af1070f8b969960141b0183fce98e1b403f8b9b2`. The immutable candidate is Netlify deploy `6b0c1f0ebd18819b88c1e767`, with the expected isolated Supabase ref `ferlxtisjxdvkjkgkqiy`. The prior handoff was PR #109 at `ff0159df4c9378ef5c363ec3eae5ac2dc4965220`. This procedure's staging and readiness are recorded in [the Round 6 evidence](round6-r6-1-office-evidence.md).

1. From the handoff checkout run `git rev-parse HEAD` and `node scripts/check-round6-office-staging.cjs`. Save the commit, output and UTC timestamp in the acceptance record. The dry run ends before step 2.
2. Request the portal origin and retain the connection and origin results. On a failed connection, stop hosted acceptance and mark the later rows unreached.

   ~~~sh
   curl --silent --show-error --max-time 15 --output /dev/null \
     --write-out 'origin_http=%{http_code} connect_http=%{http_connect}\n' \
     'https://6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app/portal/?workspace=affiliate'
   ~~~

3. Follow steps 1 and 2 in [the browser procedure](round6-r6-1-office-route-b.md) to verify deployed preview bindings, deployed Office modules, and both synthetic fixture identities. Preserve the exact preview project and deploy context. Any missing or unverified item blocks sign-in.
4. Follow step 3 in the browser procedure, collecting all 15 function results. Twelve are safe, unauthenticated GETs and three use passive scheduled logs. Compare against [the inventory](round6-r6-1-office-inventory.json). Do not manually invoke workers.
5. Follow steps 4 and 5 in the browser procedure for the eligible synthetic fixtures. Capture the exact rendered title, Contacts and Tasks, session status and request IDs, and match the request IDs to the Office function operation. Use a fresh browser session for each fixture.
6. Complete [the acceptance record](round5-r5-1-office-route-a.md#acceptance-record) with all evidence. A full pass requires confirmed candidate configuration, all 15 function results, and both login results correlated to the Office operation. Keep credentials, headers carrying credentials and private payloads out of the record.
