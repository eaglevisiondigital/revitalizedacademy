# Member Advisor · TEST preview

[Draft #429](https://github.com/eaglevisiondigital/revitalizedacademy/pull/429) starts at main `f7def17`. [Open the isolated Advisor](https://deploy-preview-429--revitalizedacademy.netlify.app/member/ai-coach/). Use a synthetic TEST account with paid access and an active Advisor entitlement. The existing production shell, provisioning, database and Founder review route are unchanged.

## What can answer

The December 18 V4 Verified Knowledge Base register identifies the source articles by KB row and original HTML digest. The December 23 member brief describes a wider private archive of 310 records. Only the following nine client-facing Knowledge Base articles are indexed here. The 25 selected passages cover introductory education and everyday habits. The selection omits Wins, individualized plans, assessments, scoring, private examples, Founder material and member records.

| V4 row | Subject | Passages |
| --- | --- | ---: |
| KB-075 | Functional fitness | 3 |
| KB-076 | Gut health | 4 |
| KB-077 | Breathing | 2 |
| KB-078 | Honesty | 1 |
| KB-081 | Gratitude | 1 |
| KB-082 | Morning encouragement | 1 |
| KB-087 | Chronic stress | 2 |
| KB-088 | Self-talk | 2 |
| KB-163 | Daily habits | 9 |

[The index](../../../config/member-assistant.json) commits to each original, range, section and answer with SHA-256. Search phrases are retrieval metadata. They cannot supply an answer. The server maps normalized terms to a single passage only if the question covers a reviewed phrase and every meaningful term belongs to that passage's topic vocabulary. Unrecognized or ambiguous requests receive “I can’t answer that from the RVA knowledge base.” The response contains the verified excerpt, title, KB row and locator. It has no external links, similarity values, full documents or generated additions. Questions are independent. There is no provider, web search, history retrieval for answers or personal health interpretation. This intentionally conservative approach may decline valid questions, including those covered by other parts of V4.

Each access check and question requires a confirmed Supabase TEST user, `member_paid_access_allowed` and the existing `get_my_ai_coach_chat` entitlement check. The latter's two known unavailable states describe the older knowledge and generation pipeline. Only a separately verified package can supply excerpts. The function drops the legacy history and never forwards questions to Supabase. Question history belongs to the current document and clears on reload, sign-out or session change. Responses are private and uncached.

## Reproduce

Run `node --test tests/member-assistant*` on Node 24. The public suite uses synthetic excerpts with the same retrieval phrases. To include the private verification, place the nine exact UTF-8 Basecamp HTML bodies under `.staging-private/member-assistant/KB-NNN.html`, using the IDs in the index. Run `node scripts/staging/member-assistant/prepare.cjs` once, then rerun the suite. The preparer refuses different originals, changed passages or an existing output. Keep all private inputs, results and screenshots out of Git.

Only the PR 429 Deploy Preview may run the builder. It expects the normal TEST publishable key and the private file `.staging-private/member-assistant.b64` as the build-only input named in [build.cjs](../../../scripts/staging/member-assistant/build.cjs). Do not place that file in dist. The builder checks every excerpt, binds the function to the preview origins, and copies only the Advisor shell, styles, scripts, SDK, brand and fonts. The browser receives excerpts only in authenticated responses. Later rebuilds require the private input again.

The [post-deploy walk](../../../scripts/staging/member-assistant/walk/index.js) checks the immutable deployment against the commit, verifies missing routes and tests signed-out access. For signed-in verification it requires a temporary build-only JSON value with that commit, two single-use synthetic TEST sign-ins and a signed private receipt upload. It compares all three visible answers with the indexed digests, checks four refusals, verifies denied access and signs out both sessions. No privileged key belongs in the build. Remove temporary inputs after the walk and retain the private receipt separately.

No merge, production deployment or migration is part of this preview. Extending coverage requires additional member-eligible, reviewed KB ranges and new verification. No bulk archive or community feed should be added to the public tree.
