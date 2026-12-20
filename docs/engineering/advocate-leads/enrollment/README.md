# Enrollment first login · TEST read-only review

**The flow is split.** A new member can type a password in the first screen’s shared Password field. They must choose **Create My Account**, then verify their email and reopen the original invitation to reach the contract. The TEST delivery services also reject preview requests.

## Member steps

1. **Review My Agreement** in the invitation is designed to open the **Enrollment & Signature Center**. A new primary member’s URL carries an enrollment code in its fragment. This review used no real code.
2. Enter the invited **Email address** and a new **Password** of at least 10 characters. Select **Create My Account**. **Sign In** expects an existing password.
3. The next panel says **Check your email to confirm your account**. Open the separate verification email. TEST Auth has email sign-up enabled and automatic confirmation disabled.
4. The application asks the confirmation link to return to `/member/onboarding/`. The bare return path lacks the enrollment code. Until the invitation is claimed the account can show **Open your enrollment invitation** and no issued agreements.
5. Reopen **Review My Agreement** from the original email. If prompted, sign in with the same verified email and password. The claim checks the invitation, verified email, contact, profile and eligibility. Once claimed, the current page puts the unsigned agreement first in **Required Agreements** and expands **Review Full Agreement**.
6. Read the contract, enter **Your full legal name**, tick the personal acceptance checkbox and select **Sign Agreement**. The expected message is **Your signature was recorded.** Any other required adult signs separately. Full access has its own eligibility requirements.

**Forgot Your Password?** is a separate optional recovery route. Enter the email and choose **Email My Reset Link**. An eligible account would use **Change My Password** in that email, fill **New Password** and **Confirm New Password**, select **Save New Password**, then sign in again. A reset email is not required during normal sign-up. The reported three-email sequence was not reproduced or confirmed.

## Breakpoints for DT

- **Confirmation loses the enrollment handoff.** [The member script](https://github.com/eaglevisiondigital/revitalizedacademy/blob/8eded8b01179752f5d551e80dce8168b6961e45f/member/onboarding/onboarding.js#L5-L8) removes the fragment from the URL and keeps the code only in the current page's memory. [The sign-up handler](https://github.com/eaglevisiondigital/revitalizedacademy/blob/8eded8b01179752f5d551e80dce8168b6961e45f/member/onboarding/onboarding.js#L189-L193) requests a bare confirmation redirect. In TEST, `provision_client_foundation` initially sets `needs_onboarding_claim`. Linking an account leaves that flag set. `client_onboarding_context` withholds the primary agreement until `claim_onboarding_enrollment` clears it.
- **TEST routes and mail are blocked independently.** The active TEST `client_onboarding` setting targets the production host. The primary agreement queue enforces that destination. Both deployed TEST handlers, `client-lifecycle-delivery` v3 and `member-password-reset` v3, returned HTTP 503 on safe OPTIONS checks with “Production lifecycle configuration required.” No invitation was opened or sent.
- **Preview packaging.** Netlify recorded [#394 at ea6528b](https://github.com/eaglevisiondigital/revitalizedacademy/blob/ea6528bc0c35e78b6f56cefdd6767de842ca1413/scripts/build-justyn-preview.cjs#L18-L40) as ready. Its build includes the member entry point and onboarding JS and CSS but omits the onboarding index and password reset HTML. This is a build-source finding. Network policy excluded that preview host from direct checks. Its member page and script match the main checkout at `8eded8b`.

## Capture guide

| Capture | Evidence |
| --- | --- |
| [Sign-in screen](01-test-sign-in.png) and [recovery option](02-test-recovery.png) | Hosted TEST [#299](https://deploy-preview-299--revitalizedacademy.netlify.app/member/onboarding/) static assets fetched using HTTPS GET. Chromium opened the recovery panel without submitting anything. This older preview shares the sign-up and confirmation behavior. |
| [Current sign-in screen](03-current-sign-in.png) and [confirmation instructions](04-confirmation-copy.png) | Current member HTML rendered offline. The confirmation panel was displayed directly with a synthetic address to avoid submitting a sign-up. |
| [Invitation still required](05-invitation-required.png) and [agreement ready](06-review-and-sign.png) | Offline renders of the current UI using synthetic account states. These illustrate the two responses and do not show a live account or signature. |
| [Read-only checks](read-only-checks.json) | Host, request statuses, asset hashes, deployment reference, Auth settings, TEST routine fingerprints and preflight results. |

No enrollment files were changed. No account was created or authenticated, no verification link was consumed, no reset or mail was requested, no agreement was claimed or signed, and no production site was opened.
