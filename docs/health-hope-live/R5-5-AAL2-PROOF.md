# Founder Roadmap AAL2 and Content Library hosted proof

## Route A readiness result

The applicable source revision for this proof is `cc2b913d9fd11e9f022460a876f273c59be8ce39` from [PR #100](https://github.com/eaglevisiondigital/revitalizedacademy/pull/100). The verified state from [Round 4](R4-5-AAL2-PROOF.md) named deploy `6b0c1db9d084eddf86eb6790` at migration commit `5016efd66f064ad8b1610a205ee75e5563233aec` and Deploy Preview 90 at the Content Library branch's parent commit `abcf446d05fd4c100af3cb9300ba4252c3284e79`. Neither establishes an isolated preview of the applicable source revision. The Round 5 engineer probes returned the following output:

```text
curl: (56) CONNECT tunnel failed, response 403
https://6b0c1db9d084eddf86eb6790--revitalizedacademy.netlify.app/portal/ origin=000 connect=403
https://deploy-preview-81--revitalizedacademy.netlify.app/portal/ origin=000 connect=403
https://deploy-preview-90--revitalizedacademy.netlify.app/portal/ origin=000 connect=403
https://ferlxtisjxdvkjkgkqiy.supabase.co/auth/v1/health origin=000 connect=403
```

One-pass verification failed on exact inputs. The missing inputs are an immutable Netlify deployment of the applicable portal source bound to preview `ferlxtisjxdvkjkgkqiy`, an exact authorized synthetic Roadmap sample URL/title with its verified grant, and a verified AAL2-capable preview account with staff access. A portal reachability probe does not verify any of those inputs. No hosted acceptance result was produced.

## Route B readiness result

DT requires an authorized synthetic preview account with a verified sample grant and no enrolled authenticator so enrollment can be completed in the same browser session. There is no confirmed account meeting that condition, and the deploy and sample URL gaps above apply. Route B remains unavailable, with Route A as the only option if the available fixture is pre-enrolled and its authenticator belongs to the engineer. These are prerequisites for making the browser request exact.

## Ordered evidence steps for both routes

1. Record the immutable preview deployment, its source SHA and binding to `ferlxtisjxdvkjkgkqiy`. Record the authorized synthetic account identifier and exact sample title. Use a clean browser profile.
2. Sign in as the synthetic account and open its exact sample URL. Capture the authenticator requirement while access is gated.
3. Complete the enrollment or verification prompt in the same session. Capture the successful AAL2 state and both desktop and narrow mobile authenticator controls. Every action fits inside its container and verification finishes without errors. Exclude passwords, QR setup data, one-time codes and tokens from the record.
4. Reopen the same sample and capture its rendered title, URL and the successful request status and request ID when present.
5. In the same authorized staff workspace open the top-level **Content Library** tab. Capture **Knowledge Base** and **Courses** on that panel. Open **Knowledge Base** and capture the existing management dialog. Close it and use **Programs > Content Library** to capture the same panel.
