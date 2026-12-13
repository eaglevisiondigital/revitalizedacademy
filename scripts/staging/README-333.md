# Hosted acceptance for PR 333

This draft is a disposable Netlify deploy-preview browser runner. Keep it out of main.
The application under test is an unpublished immutable preview of commit
`0b0b79980db77d263e5a55da6e29e3f190c296ce`.
A branch-scoped build secret supplies only synthetic credentials for the existing TEST project and an expiring evidence upload capability.
The browser uses the isolated PR 333 API adapters. The runner serves a static status page.
No release files, customer data, payment providers or production configuration are needed.

The workflow check uses a verified staff login and four existing synthetic contacts. It checks the People list, enrollment card and staff guidance for Grove and Willow (active access with a missing workflow), Birch (missing agreement assignment) and Lake (no enrollment). Only staff access, enrollment state and plan options RPCs are allowed during this check. No member login or application write is permitted. Lake's control evidence uses the existing Grove folder with a `lake-` prefix.
