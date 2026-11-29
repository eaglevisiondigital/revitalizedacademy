# R5-4 Workspace Switch Route A

Code revision `e77633c76f701a2e751f96bb6fec4af3b6360d53` on `codex/rva-r4-4-switch`. Intended preview host `r4-workspace-switch--revitalizedacademy.netlify.app`.

1. Run `curl -sS -L -o /dev/null --max-time 15 -w '%{http_code} %{url_effective}\n' https://r4-workspace-switch--revitalizedacademy.netlify.app/portal/`. Record UTC or CT time, curl exit, HTTP status and final URL. Expected HTTP 200 on the Switch preview. Stop on proxy error, non-200, or different host.
2. In the engineer browser execute steps 1–5 of the [shared browser proof matrix](r5-4-switch-route-b.md) in order against the same preview. Use an isolated browser context for each identity. Save only the sanitized evidence defined per step.
3. The acceptance record is the revision, exact deploy ID and URL, timestamp and per-case status and evidence from the matrix. A case that cannot be run gets a BLOCKED status and the last completed action. Publish requires a PASS for every case on one isolated Switch deploy.

## One-pass re-verification

The Round 4 runbook depended on staging the candidate and provisioning fixture accounts during its first three steps. Those actions now sit outside the acceptance sequence. The matrix pins candidate source, URLs, roles, steps and evidence. Its immutable deploy ID and fixture availability were not verified. Round 5 curl returned `curl: (56) CONNECT tunnel failed, response 403` and `000` for both the intended alias and the PR #104 preview host. The project's latest deploy listing showed recovery deploy `6b0c1f0ebd18819b88c1e767` from the Office recovery branch, which does not establish a deployed Switch candidate. The pack is blocked before hosted sign-in and does not meet the one-pass input-existence requirement.

The managed environment reported `mode=restricted`, `state=enforced`, `allowed_hosts=[]`, and `presets=["package_managers"]` in Round 5.
