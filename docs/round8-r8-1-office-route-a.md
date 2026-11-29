# Round 8 Advocate Office engineer acceptance

The immutable candidate is deploy `6b0c1f0ebd18819b88c1e767` at `6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app`. Netlify reports source PR #92 at `af1070f8b969960141b0183fce98e1b403f8b9b2`. Round 8 checked the pack against GitHub PR #121 at `165b823e74840dfe5cef836dbc54fb6f3cb68db9`. Use this acceptance order and stop at the first setup or boundary failure. The current fixture and candidate gaps prevent a one-pass claim. [Current evidence and outstanding inputs](round8-r8-1-office-evidence.md)

1. Run `git rev-parse HEAD` and `node scripts/check-round8-office-staging.cjs` from this handoff branch. Record the checkout SHA, command output and timestamp. The dry-run boundary is immediately after this step.
2. Run the origin probe below. Record the curl exit code, proxy connection status and origin HTTP status. A connection failure leaves the hosted acceptance unreached.

   ~~~sh
   curl --silent --show-error --max-time 15 --output /dev/null \
     --write-out 'origin_http=%{http_code} connect_http=%{http_connect}\n' \
     'https://6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app/portal/?workspace=affiliate'
   ~~~

3. Perform the [Round 8 preview and fixture preflight](round8-r8-1-office-route-b.md#preview-and-fixture-preflight) against that exact deploy. Save the approved preview binding and deployed module evidence and read-back summaries for both synthetic accounts. A missing input blocks fixture sign-in.
4. Collect [all 15 function outcomes](round8-r8-1-office-route-b.md#function-evidence). Record the origin HTTP status, marker and request ID for the 12 safe GETs and deploy-scoped passive invocation evidence for the three schedules.
5. Perform the [two login checks](round8-r8-1-office-route-b.md#login-evidence) in separate sessions and attach the captures from both. A pass requires the Office to render and two separate 200 session requests positively correlated with the Office function operation. Record any observed failure text verbatim.
6. Complete the [acceptance record](round5-r5-1-office-route-a.md#acceptance-record) for this run. Confirm the candidate configuration, 15 function outcomes and both login records before reporting a full pass. Redact sensitive data.
