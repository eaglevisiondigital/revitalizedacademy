# Advocate referral continuation

This continues DT task `01a0df6c-7089-7d21-9318-865f54ca8100` in draft [PR #163](https://github.com/eaglevisiondigital/revitalizedacademy/pull/163), from source head `ae1da9798c26b0ba9af1c711eb638042ae881009`. It does not create another task or PR. The new files belong to the referral repair handoff; scheduling, Community and V4 remain separate active work.

## Verified problem and public-link evidence

The recovered `netlify/functions/_shared/affiliate-public-referrals.mjs` rejects every query key except one `to`. Consequently, sharing-platform additions such as `fbclid` and `utm_source` produce a JSON error instead of opening the intended page. The focused test reproduces that behavior using the exact recovered source before applying the repair. The older reconstructed `netlify/functions/affiliate-friday-referral.mjs` in this branch does not have that strict parser, so modifying that reconstruction would not repair the recovered implementation.

The private per-person proof workbook records all nine Advocates marked eligible at the roster check and all 27 canonical destinations. The completed signed-out checks between `2026-11-30T15:38:11.123Z` and `2026-11-30T15:39:14.243Z` returned 303 redirects followed by expected HTML pages with status 200. Attribution cookies reached the destination in all 27 cases; first-touch retention passed on the 18 follow-on requests, while the nine initial requests had no prior cookie. Twenty historical production requests with appended tracking parameters returned 404. These are public-link observations, not signed-in Office proof or completed referral-form submissions. Names, individual links, request IDs and cookie details are not committed to this public repository.

Current deployment and separate Office proof limitations are recorded in [advocate-priority-continuation.json](advocate-priority-continuation.json). DT's existing preview receipt records an eligible preview session and visible Office; the unsigned and pending fixtures have endpoint denials without complete NDA interface proof. The previously failing real Advocate's production login remains unverified.

## Executable repair

`scripts/patch-recovered-referral.cjs` accepts only this exact recovered shared-source baseline:

| Binding | SHA-256 |
| --- | --- |
| Input shared source | `101d34fb05c7a6b7abd1c9f2a636a9ed83f8d4843306113580811d84a98fc9d9` |
| Repaired shared source | `a79a724da84563d2dc7c3c1a2cef3692ddb2b36f5020ae2cab9a731cc4f970f9` |
| Supplied Archive 3 ZIP | `4685cb240df80fadcac32dd7f69e7f4cbf8ab571f86f7ebe3365b65ca8283c8a` |

The output contains the one repaired shared-source file and a hash receipt. It leaves its input untouched, rejects a different or already-patched source, rejects symlink paths, verifies the written bytes and refuses to reuse an output directory.

```sh
node scripts/patch-recovered-referral.cjs \
  --source-root /private/verified-release-source \
  --output-root /private/new-referral-overlay

RVA_RECOVERED_REFERRAL_ROOT=/private/verified-release-source \
  node --test tests/recovered-referral-repair.test.mjs
```

The source root must contain the matching shared module and its unchanged dependencies. The patcher produces an overlay; it does not replace the branch's historical reconstruction or automatically modify a release package. The release custodian must confirm the exact package's input source hash before applying the overlay at the same relative path. A mismatch requires source reconciliation, not removal of the hash guard.

The repaired navigation accepts these explicit tracking keys and discards their values: `fbclid`, `gclid`, `dclid`, `gbraid`, `wbraid`, `msclkid`, `ttclid`, `twclid`, `li_fat_id`, `igshid`, `utm_source`, `utm_medium`, `utm_campaign`, `utm_term`, `utm_content`, `utm_id`, `utm_source_platform`, `utm_creative_format`, and `utm_marketing_tactic`. Unknown query keys still fail. There can be at most one `to`; only the existing website, Health Hope Live and Vitality Roadmap destinations are accepted. The existing omitted/empty `to` website default is preserved. Tracking values never enter the destination, RPC payload or error page.

Public `/r/` GET errors return a generic HTML page with an ordinary homepage link, retaining denial status, private/no-store headers and no reflected query values or internal error codes. Vitality API responses retain their JSON contract. The same server-side eligibility RPC, hashed token transport, first-touch handling and expiry validation remain in place. The HHL integration after the referral handler is byte-for-byte unchanged.

## Verification and remaining release work

Fourteen focused tests passed with the exact private recovered source, zero failures and zero skips. They cover the before/after reproduction, three destinations, explicit tracking keys, duplicate/invalid destinations, unknown keys, inactive/rejected referral and malformed-result failures, first-touch preservation, malformed cookies, public HTML errors, unchanged Vitality validation/proxy/signature behavior, unchanged HHL source, and fail-closed source/output custody. Without the private source input, the source-dependent tests explicitly skip and cannot establish acceptance.

This change has not been deployed. The source hash does not establish custody of the full current server release. Before promotion, integrate the one-file overlay into the approved matching release package; verify its rebuilt referral function, unchanged unrelated function digests/routes/schedules and static assets; complete hosted tracking-parameter and signed-in Office acceptance; then retain the production deploy ID and account-holder proof. The existing user authorization covers the scoped incident fix through that production proof. No additional permission is being requested by this source handoff.
