# Round 9 referral hosted acceptance

The historical comparison target is deploy `6b0c1f0ebd18819b88c1e767` from PR #92 at `af1070f8b969960141b0183fce98e1b403f8b9b2`. The Round 9 patch is based on PR #124 at `4c780069278bd3130d33d7883a6f0f4876ea73dd`. The available host serves the historical candidate. An immutable patched preview identity, verified preview-only attribution and the private per-account link fixture mapping are absent. The procedures are blocked at those inputs and are not one-pass ready. [Current evidence](round9-r9-9-referral-evidence.md)

## Route A engineer sequence

1. Record the checkout SHA and run `node --test tests/affiliate-friday-referral.test.mjs`. Capture its final test counts and the negative and positive subtest names. This is the local preflight.
2. Run the historical comparison origin probe below. Capture curl exit, proxy CONNECT and origin status. This is the first network operation. A successful connection may only provide historical evidence. The Round 9 attempt returned exit 56 and `origin_http=000 connect_http=403`.

   ```sh
   curl --silent --show-error --max-time 15 --output /dev/null \
     --write-out 'origin_http=%{http_code} connect_http=%{http_connect}\n' \
     'https://6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app/r/r9-invalid-synthetic?to=vitality-roadmap'
   ```

3. Once the patched immutable candidate is available and its environment is verified, execute the same negative-link matrix and Share Center positive sequence below against that candidate. Preserve each request ID and response status, Location and cookie-presence boolean. Correlate the rejected clicks with deployed function logs and verify the successful touches on preview readback. The checked-in handler's production URL, deployment-context and site gates are intact. A preview that points at that runtime context with production data is invalid for this acceptance.

## Route B DT browser sequence

1. Open the [exact historical malformed synthetic URL](https://6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app/r/r9-invalid-synthetic?to=vitality-roadmap) in a fresh anonymous session using DevTools Network with **Preserve log** enabled. Record the initial request's origin status, any `Location`, cookie-presence boolean and visible result. The deployed production-attribution guard can stop the historical preview before its RPC. Use the [read-only SQL and local visitor results](round9-r9-9-referral-evidence.md) for the already verified comparisons.
2. On the separately verified immutable patched candidate, open each negative link in a fresh private tab. Use the wrong-format synthetic path above, three existing preview-only denied fixtures scoped by membership state, and an unsupported destination. Expect an empty 303 response, no attribution cookie and a final landing consistent with the [outcome matrix](round9-r9-9-referral-evidence.md#visitor-outcomes-from-the-local-handler). Record the response and the final visible page. Capture the Netlify request ID and only the fixed reason from the matching function log. Malformed `next_hash` and non-service-role checks apply to direct RPC requests and were separately executed through the preview SQL connector. The browser click does not supply these server-controlled values.
3. For each bundle-listed account, use its authorized preview-only equivalent to generate the link through the actual Share Center. Open that link anonymously with a fresh cookie jar. Capture whether the correct landing opened, the pre-redirect status, an attribution-cookie presence boolean and the matching preview touch read-back linked to the intended fixture. Repeat in separate sessions for the three destination keys where issued. Share results under restricted identifiers and omit referral codes and link URLs.
4. When the original reported URL is available through the authorized private channel, inspect the verbatim URL without altering it. Replay only against an authorized isolated setup. Correlate its response with the same Netlify request ID and record the fixed reason in one line. Preserve the original text privately and keep any real code or identifying query value out of report artifacts.
