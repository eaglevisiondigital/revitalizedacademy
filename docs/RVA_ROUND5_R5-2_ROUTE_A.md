# R5-2 Route A portal verification

The branch head under hosted test is `5016efd66f064ad8b1610a205ee75e5563233aec`, pinned to Netlify deploy `6b0c1db9d084eddf86eb6790`. Run the probe below, recording curl exit code, exact stderr and HTTP status for every URL. A proxy refusal marks all nine cases **NOT REACHED**. In this round the pinned portal and preview Auth health probes both returned exit 56, `CONNECT tunnel failed, response 403`, HTTP 000.

```sh
pinned=https://6b0c1db9d084eddf86eb6790--revitalizedacademy.netlify.app
alias=https://deploy-preview-81--revitalizedacademy.netlify.app
for origin in "$pinned" "$alias"; do
  for route in /portal/ /runtime-config.js; do
    curl --silent --show-error --max-time 15 --output /dev/null       --write-out '%{url_effective} %{http_code}\n' "$origin$route"
  done
done
curl --silent --show-error --max-time 15 --output /dev/null   --write-out '%{url_effective} %{http_code}\n'   https://ferlxtisjxdvkjkgkqiy.supabase.co/auth/v1/health
```

Use the engineer browser for the rest of this ordered pass. For the authenticator challenge use only the verified preview factor provided privately to the engineer.

1. Open the [Netlify deployment record](https://app.netlify.com/projects/revitalizedacademy/deploys/6b0c1db9d084eddf86eb6790). Record ready deploy-preview `6b0c1db9d084eddf86eb6790`, review #81 and exact head `5016efd66f064ad8b1610a205ee75e5563233aec`. Capture the deployment metadata and function inventory.
2. Open https://deploy-preview-81--revitalizedacademy.netlify.app/runtime-config.js. The required Auth host is `ferlxtisjxdvkjkgkqiy.supabase.co` with payment mode `synthetic`. Capture only the deploy identity, hostname, payment mode and request status. The verified source selects `bvooallokgfktssadsrv`. If that mismatch, the empty function inventory, a request failure or any missing fixture persists, record the exact preflight blocker and mark all nine cases **NOT REACHED** before sign-in.
3. Verify the [preview fixture record](RVA_ROUND5_R5-2_FIXTURE_EVIDENCE.md) against the [preview Auth user list](https://supabase.com/dashboard/project/ferlxtisjxdvkjkgkqiy/auth/users). Match the recorded Auth user IDs, roles, grants, workspace membership, AAL and course/lesson/task fixtures. Round 5 SQL returned zero identities for each proposed alias. The authenticator case requires a synthetic account whose factor can be enrolled by the browser operator and whose sample Roadmap grant was verified. Missing fixtures or sample IDs are a preflight failure.
4. Use a fresh private browser session for each fixture. Open DevTools Network, enable Preserve log and disable cache. Record the timestamp with UTC offset, URL and viewport. Exclude passwords, QR codes, tokens and cookies from evidence. For each Office action record the response status and `x-nf-request-id` from `/api/affiliate-office/session`. Record “no request” when the app sends none.

## Ordered browser cases

| Case | Exact entry and account | Ordered checks and pass evidence |
| --- | --- | --- |
| 1. Staff | https://deploy-preview-81--revitalizedacademy.netlify.app/portal/ · `rva-r4-2-staff@example.invalid` | Fill Email address and Password, then select **Sign In**. Wait for the session to resolve. Capture **Operations Dashboard**, the staff role chip and the authenticated staff navigation. The staff-pending screen is a failure with this verified fixture. |
| 2. Health Advocate | https://deploy-preview-81--revitalizedacademy.netlify.app/portal/ · `rva-r4-2-advocate@example.invalid` | Sign in with the same form at the bare portal URL. Capture automatic routing to **Advocate Office** with its primary navigation and a successful Office session request. Record any exact restriction text. |
| 3. Client | https://deploy-preview-81--revitalizedacademy.netlify.app/member/ · `rva-r4-2-client@example.invalid` | Fill Email and Password, then select **Sign In**. Capture the authenticated member landing with the member profile and **Courses** navigation. A sign-in loop or staff pending page is a failure for this fixture. |
| 4. My Work | https://deploy-preview-81--revitalizedacademy.netlify.app/portal/ · `rva-r4-2-multi@example.invalid` | Sign in. Open **Coaching → Work Desk → My Work**. Without switching workspaces, confirm `R4-2 Staff Task`, `R4-2 Health Advocate Task` and `R4-2 Client Task` appear together under **My Work**. Capture the heading and all three items, with a second scroll-position screenshot if needed. |
| 5. Content Library | https://deploy-preview-81--revitalizedacademy.netlify.app/portal/ · `rva-r4-2-staff@example.invalid` | Sign in. Capture portal navigation showing **Content Library** at the same hierarchy as **Programs**. Open **Content Library** and capture its heading. Return to **Programs → Content Library → Courses** and capture the active **Courses** tab and list. Record each path's result separately. |
| 6. Course player | https://deploy-preview-81--revitalizedacademy.netlify.app/member/ · `rva-r4-2-client@example.invalid` | Sign in and open **Courses → R4-2 Preview Course → R4-2 Preview Lesson**. At 1440×900, capture the YouTube video to the left of lesson information. Scroll inside the lesson pane until **Lesson Q&A** and **Personal notes** appear while the player remains in its original position. Capture both states and the rendered iframe's YouTube embed URL. Repeat at 390×844, with the video at the top and the scrolling lesson pane below. Record whether changing pane scroll position leaves the player fixed in view. |
| 7. Direct Office URL | https://deploy-preview-81--revitalizedacademy.netlify.app/portal/?workspace=affiliate · `rva-r4-2-advocate@example.invalid` | In a fresh session open that exact URL, then sign in without changing the query. Capture **Advocate Office** and its primary navigation along with status and request ID from the session request. |
| 8. Office via switcher | https://deploy-preview-81--revitalizedacademy.netlify.app/portal/ · `rva-r4-2-multi@example.invalid` | Sign in, open the header workspace control, and capture the option for **Health Advocate**. Select it. Capture the Office landing and the session request result. |
| 9. Header dropdown and authenticator | https://deploy-preview-81--revitalizedacademy.netlify.app/portal/ · `rva-r4-2-multi@example.invalid` then `rva-r4-2-mfa@example.invalid` | As multi-role, open the staff header dropdown, capture its placement and direction, then select Staff, Health Advocate and Client in turn, returning via the dropdown after each check. Capture each landing page. In the fresh MFA fixture's session, open the assigned sample Roadmap from the portal. At a 390×844 viewport capture the setup control and button bounds before the QR code appears, then complete enrollment and its first verification. Sign out and sign back in as the same synthetic account to capture the challenge step. Confirm every button and its text fit within the authenticator card at 390×844 and 1440×900. Verify with a fresh code and capture the unlocked Roadmap plus the permitted redacted verification result identifying AAL2. Record a missing Roadmap entry or missing authenticator step as reached failure if the compatible fixture and backend preflight succeeded. |

## Evidence form

For each item record: timestamp and UTC offset, viewport, deploy ID and SHA, effective URL, fixture identity and verified grants, first failed step or final successful step, exact visible text, screenshot name, HTTP status and request ID when applicable, and result (`PASS`, `FAIL with reproduction`, or `NOT REACHED`). Use screenshots named `r5-2-case-<number>-<viewport>-<step>.png`. Save the preflight observations alongside the nine results. Avoid a full HAR because it can contain authentication secrets.
