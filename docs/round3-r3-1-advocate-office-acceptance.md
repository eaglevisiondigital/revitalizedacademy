# Round 3 Advocate Office recovery acceptance

## PR #92 and preview

Git returned `af1070f8b969960141b0183fce98e1b403f8b9b2` for `refs/pull/92/head`. Netlify reported the same source commit, state `ready`, context `deploy-preview`, review ID 92, and 15 function names, 19 routes, and three schedules for deployment `6b0c1f0ebd18819b88c1e767`. Round 2's local recovery verification was not repeated.

## The allowlist gap

The affected running environment was `ccarenv_b64_Y2NhcmVudl8yNTZhN2FlY2U2NWM4MTkxYWNjMjQ2YzFiNzZkYTlmMA`. The approval changed in Round 2 was supposed to populate the running environment's managed HTTP egress policy. Round 3 cannot inspect the prior task's approval transaction.

The initial `cloud_environment.environment_status({})` call reported `"allowed_hosts": []`, `"mode": "restricted"`, `"presets": ["package_managers"]`, `"state": "enforced"`, `"observations_current": true`, `"observed_spec_revision": "1"`, and `"spec_revision": "1"`. The exact preview host was absent from the effective policy.

The single `cloud_environment.request_changes` call submitted `{"network_policy":{"type":"restricted","presets":["package_managers"],"egress_rules":[{"host":"6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app"}]}}`. The response was `Could not verify the selected instance. No settings changed.` with error code `INVALID_ARGUMENT`. The next status read returned the same custom list, preset, enforced state, and revisions. No change was in progress.

A read-only HTTPS request to `https://6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app/portal/` returned `curl: (56) CONNECT tunnel failed, response 403` and `http=000 connect=403`. The shell received no origin HTTP status or Netlify request ID.

In the environment editor, add `6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app` to the custom allowed hosts list for restricted HTTP networking, currently empty. Keep the package-manager preset enabled. The API identifies this editor field as `network_policy.allowed_hosts` on read and `network_policy.egress_rules` on write. The visible editor label was unavailable in this session.

Hosted acceptance remains open for the 15 functions and both synthetic login patterns, including session response and request-to-log correlation. The production release gate was not met, so production was untouched.

## RepDB and chained build

On Node v24.22.3, the unmodified build ran `node scripts/prepare-repdb.cjs` and exited 1 with `fetch failed`, skipping `node scripts/build-production-vitality.cjs`. The exact fetch was `https://raw.githubusercontent.com/RepDB/exercise-dataset/a360f87f9064de42a9c90228cfebae941a5016d5/exercises.json`. The underlying error was `getaddrinfo EAI_AGAIN raw.githubusercontent.com` because this Node process did not opt into the environment's proxy. The same URL returned HTTP 200 with curl through the inherited proxy.

From an isolated checkout of the PR head, `NODE_USE_ENV_PROXY=1 node scripts/prepare-repdb.cjs && node scripts/build-production-vitality.cjs` exited 0. Preparation printed `Prepared 609 licensed RepDB exercises, a360f87f9064de42a9c90228cfebae941a5016d5; server-only, no API secret`. The local build printed `{"files":395,"environment":"production","projectRef":"voalfpxiyznnqfcqcymd"}`. The build wrote local files with production configuration.

With development dependencies installed into the isolated checkout, `NODE_USE_ENV_PROXY=1 npm run test:repdb` passed 16 tests with zero failures.
