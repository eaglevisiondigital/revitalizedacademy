# R4-1 Advocate Office acceptance and Route A

[PR #93](https://github.com/eaglevisiondigital/revitalizedacademy/pull/93) is draft at `a330ead383b9be398e3d46c5a1eee26c5a6997a8`. Its completed diagnosis recorded `"allowed_hosts": []` and `"state": "enforced"`. Its hosted finding was “The shell received no origin HTTP status or Netlify request ID.” Its RepDB record states the proxied chain “exited 0”; preparation produced 609 licensed exercises from `a360f87f9064de42a9c90228cfebae941a5016d5`, the build produced 395 local files using production configuration, and `npm run test:repdb` passed 16 tests with zero failures. The original unproxied preparation error was `getaddrinfo EAI_AGAIN raw.githubusercontent.com`. This closes RepDB on the cited run.

## Round 4 evidence

- Opening Cloud Environment observation showed enforced restricted networking, `allowed_hosts=[]`, and the `package_managers` preset. The initial curl request to the exact portal host returned exit 56, HTTP 000 and “CONNECT tunnel failed, response 403.” Hosted function and authenticated browser acceptance are **unreached**.
- Netlify reports [PR #92 deploy](https://app.netlify.com/projects/revitalizedacademy/deploys/6b0c1f0ebd18819b88c1e767) ready at `af1070f8b969960141b0183fce98e1b403f8b9b2`. The 15 function names, 19 route entries and three schedules are inventory evidence. Function invocation evidence is pending.
- [PR #94](https://github.com/eaglevisiondigital/revitalizedacademy/pull/94) at `acfb3b3789096ba5ab5ece4f79f4263420b5690f` recorded the staff and Health Advocate fixture configurations as **Unprovisioned**. Read-only queries against preview confirmed that the Office RPC and private memberships exist and that the two exact reserved R4-1 account IDs by email resolve to zero users. The preview Auth HTTPS health route returned CONNECT 403 and the authenticated SQL connector has no Auth admin operation. No fixture credentials were created.
- The checked-in PR #92 build writes production `voalfpxiyznnqfcqcymd` into `runtime-config.js` and has no tracked `portal/affiliate-office/` modules. The manifest lists an API-created deploy with a source ZIP, so the checked-in build does not establish the hosted bytes. The hosted frontend and server-side preview bindings and the Office modules must be positively verified before any sign-in. If the deployed candidate lacks those properties, the two-pattern check is blocked on the exact candidate.

## Single pass

Open an evidence record using the template below. Run the following in order in one session, keeping the exact immutable host.

1. Run this reachability preflight from the engineer environment. Record UTC timestamp, exit code, connection status and origin status. An origin redirect or successful response permits the remaining checks, subject to the preview boundary in step 2.

   ```sh
   date -u +'%Y-%m-%dT%H:%M:%SZ'
   curl --silent --show-error --max-time 15 --output /dev/null \
     --write-out 'origin_http=%{http_code} connect_http=%{http_connect}\n' \
     'https://6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app/portal/?workspace=affiliate'
   ```

2. Follow **Preview and fixture preflight** in [Route B](round4-r4-1-office-route-b.md). Perform unauthenticated probes in step 3 even if account checks are blocked, provided the exact host is reachable.
3. Run each row of **Function liveness** in Route B. For the 12 HTTP rows, use GET without authentication and record the exact status, sanitized handler signature and `x-nf-request-id`. Use the Netlify Functions log for the remaining three rows as specified there.
4. If step 2 passes, use a local clean browser to run **Both login patterns** in Route B twice, once per fixture. Check both session requests in Netlify Observability by exact request ID. Use a 120-second log search window centered on each browser timestamp.
5. Attach the completed record. Full PASS requires the 15 function proofs and both log-correlated browser successes on the immutable candidate. A valid synthetic fixture reaching the candidate and receiving a failing response is a hosted failure. A proxy refusal, unprovisioned fixture, missing binding or inaccessible log is a blocked check and gives no release authorization.

## Acceptance record template

| Field | Evidence |
| --- | --- |
| Run time and operator | UTC timestamp and engineer or DT |
| Deploy | Immutable host, deploy ID, revision and reason for any mismatch |
| Reachability | curl exit, CONNECT and origin status on Route A or browser outcome on Route B |
| Preview boundaries | Frontend Supabase hostname, Office function Supabase hostname and same-origin portal modules present |
| Fixtures | Synthetic account alias; preview project; AAL; active role and permission readiness; signed matching NDA; active Office authority and policy-template checks |
| Functions | 15 rows filed against the function table, with method, timestamp, status, safe response marker, request ID and invocation/log evidence as applicable |
| Incident pattern | Visible title, feature labels, session HTTP status and ID, Netlify function operation, redacted screenshot file names and outcome |
| Control pattern | Visible title, feature labels, session HTTP status and ID, Netlify function operation, redacted screenshot file names and outcome |
| Overall result | PASS, FAIL or BLOCKED with the exact first failed prerequisite and any independent completed checks |

Do not include passwords, browser tokens, cookies, personal data or response bodies that contain profile details.
