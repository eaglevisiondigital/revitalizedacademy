# Round 12 login-path evidence

G12-5 is partial. Production account and grant readback completed under a read-only connection. The hosted Office session and hosted recovery acceptance remain open. The prior-round source and hosted results follow the [G12-1 establishment record](https://github.com/eaglevisiondigital/revitalizedacademy/blob/7dafd5a46e47e09e55fc78c43ec97b8d6cad7636/docs/RVA_ROUND12_G12-1_ESTABLISHMENT.md).

## Per-person login proof continuation

On November 30 at 9:03:16 a.m. CST, the production Supabase connector rechecked the nine scoped roster entries. Each resolved to one confirmed Auth account with an active membership, current authority, and valid Office policy. The expected outcome for each eligible account is an Office render after normal authenticated sign-in. The follow-up found **0 of 9 account-holder renders or signed-in access outcomes**. Individual account evidence belongs in the private record.

Netlify `get_project` and `get_deploy` pinned production at `6b08f18e7db6bef5873e5d1e`, `state=ready`, `locked=true`, `context=production`. Netlify `get_request_logs`, scoped to the production Office session route and `GET` from midnight to 9:02 a.m. CST on November 30, returned `requests=9, HTTP 200=4, HTTP 403=5, function_invocations=9, function_log_lines=0`. An exact request-ID lookup independently returned the prior `GET 403` from November 28 at 1:33:15 p.m. CST. These logs record the function responses and provide no account attribution or browser-render event. A scoped Pages search surfaced no matching account-holder evidence record.

Each missing private receipt requires the account holder's ordinary signed-in session, recorded time and time zone, environment and immutable deploy, the Office session response status and redacted request ID when available, and the visible Office or access outcome. G12-2 owns Office acceptance and the production incident. The roster's account holders or an operator observing their authorized sessions own the nine account-specific receipts.

The separate production password-recovery sequence remains supported by the prior Auth and API-edge evidence below. The external delivery receipt remains open with the mail provider. No further reset request was initiated.

## Current authorization readback

The production Supabase connector ran SELECT-only joins across the handoff's named Auth, referral profile, and Health Advocate membership records. It evaluated the existing stable read-only authority and policy-template predicates. Of 10 scoped identities, 10 had one confirmed Auth match. Nine had active profiles and memberships and passed both the current authority and Office policy template predicates. The remaining identity is scoped to account recovery and returned no membership row and `current_authority=false`. The production migration version used for two of the scoped grants returned `migration_matches=1`.

The Office session route forwards the caller's bearer token to `affiliate_friday_operation`. The database routine requires the subject's live session, the current membership authority, the policy template, and a confirmed, eligible Auth record. Membership readback proves the grant portion. A separate live sign-in and Office render remain open for all nine accounts. G12-2 owns the hosted Office incident closure. The portal's signed-agreement screen also remains a G12-2 issue until a hosted authorized session reaches the appropriate UI. [Office route source](https://github.com/eaglevisiondigital/revitalizedacademy/blob/5e95ea9491437696da957084bdb33209236bf939/netlify/functions/affiliate-friday-office.mjs)

An anonymous production session-route connectivity probe exited with code 56 and returned `CONNECT tunnel failed, response 403` and `connect_http=403 origin_http=000`. A future account-controlled session and its matching Office-render evidence close these rows. The per-account verification records were withheld from this public document.

## Recovery proof

Round 9's recovery replay ran a disposable local provider and capture inbox. The opening and closing recovery source in the Round 10 and Round 11 branches is byte-identical for `portal/portal.js`, `portal/password-reset.html`, and `tests/portal-password-recovery.cjs`. The fresh replay used the GitHub-verified R11 head `e756ddfdece1c353fd24e27d78556a1773b830e1`. [Round 9 replay](https://github.com/eaglevisiondigital/revitalizedacademy/pull/137) · [Round 10 replay](https://github.com/eaglevisiondigital/revitalizedacademy/pull/144) · [Round 11 replay](https://github.com/eaglevisiondigital/revitalizedacademy/pull/153)

```text
$ node --check portal/portal.js
exit 0
$ node --test tests/portal-password-recovery.cjs tests/environment.cjs tests/staff-email-reconciliation.cjs
Local mock transport: request 1, recovery event 1, captured message 1, password update 1, fresh signed-in identity 1.
Wrong email: approved generic acknowledgement, mock recovery events 0, captured messages 0.
tests 41, pass 41, fail 0, skip 0
```

A fresh disposable replay used GoTrue `v2.177.0`, Mailpit `v1.26.0`, and the browser SDK `2.57.4` with the pinned portal source. A private internal container network held the Auth provider, temporary database, capture inbox, and JSDOM runner. The exact and control addresses were synthetic. The runner used the browser SDK for Auth and mocked unrelated portal RPCs. The local package cache supplied the initial missing dependency. The disposable setup pre-created the Auth schema, set its search path, put the runner on the same internal network, and let the invite mail interval elapse before the replay.

```text
$ bash run-local-auth.sh
GoTrue health HTTP 200
Fixture: invite HTTP 200, generate magic link HTTP 200, verify HTTP 303, confirmed=true, password=false.
Exact email: POST /recover HTTP 200, recovery events +1, captured messages +1, verification HTTP 303, reset form rendered, PUT /user HTTP 200, password=true.
Fresh exact-email password sign-in: POST /token HTTP 200.
Wrong email: POST /recover HTTP 200, same acknowledgement, recovery events +0, captured messages +0, Auth rows 0.
tests 1, pass 1, fail 0, skip 0
```

The production Auth and API-edge readback supports a completed recovery sequence on November 29. Auth recorded the accepted recovery request, verification sign-in, and successful account updates. The corresponding edge window contained a single verification redirect explicitly classified as recovery. The Auth record reports a password credential present. The external mail delivery receipt remains a named record gap with the mail provider.

## Hosted recovery blockers

The anonymous historical portal and preview Auth health probes were read-only and neither reached origin. The historical deploy is a transport target from the prior record. It predates the fixed runtime binding.

```text
$ curl --silent --show-error --max-time 15 --output /dev/null --head --write-out 'preview status=%{http_code}\n' https://6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app/portal/
curl: (56) CONNECT tunnel failed, response 403
preview status=000
$ curl --silent --show-error --max-time 15 --output /dev/null --write-out 'connect_http=%{http_connect} origin_http=%{http_code}\n' https://ferlxtisjxdvkjkgkqiy.supabase.co/auth/v1/health
curl: (56) CONNECT tunnel failed, response 403
connect_http=403 origin_http=000
```

| Open proof | Owner and closing action |
| --- | --- |
| Preview connectivity | Working-environment and preview engineers verify enforced egress for the exact compatible portal and preview Auth hosts. The probe stopped at the allowlist gap. |
| Exact and control preview fixtures | Preview Auth owner provisions a synthetic confirmed passwordless user through an approved Auth Admin route. The SELECT-only fixture readback returned `exact_user_rows=0, wrong_user_rows=0, confirmed_without_password=0`. |
| Fixed portal, callback, and capture | Preview deployment and Auth owners publish an immutable corrected candidate with the approved Auth binding and verify its callback and capture-only SMTP configuration. The supported project metadata read returned `NotFoundException: Project not found`. The recovery POST and wrong-address control remained unrun on hosted preview. |
| Per-account production Office acceptance | G12-2 and account holders provide authenticated session status and Office render evidence for each scoped login path. |
| External mail receipt | The mail provider holds delivery-event evidence for the historical recovery request. |
