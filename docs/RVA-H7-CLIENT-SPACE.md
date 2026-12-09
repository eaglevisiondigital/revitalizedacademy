# H7 · Client space, uploads and messaging

Package A is present in the application baseline `3f4b112e5a91a2129394333128c47a9dd9516ded` on `codex/rva-client-migration-20261128`. Continue through the existing authenticated member workspace and staff inbox.

| Path | Verified contract |
| --- | --- |
| Member document upload | Paid member authentication; allowed category, size, MIME and signatures; idempotent retry and compensating metadata deletion when the object upload fails |
| Member message attachment | Authenticated ownership and conversation participation; file size, MIME and signature; idempotent retry and cleanup for failed row insertion |
| Private message send | Same ID is accepted only for the same sender, conversation and body; form preserves message and attachment IDs on retry; repeat submit is prevented while a request is pending |
| Account isolation | Member dashboard clears cached goals before loading another account; sign-out replaces the member document |

`node --test tests/member-document-upload.cjs tests/member-message-attachment-upload.cjs tests/member-message-idempotency.cjs tests/member-state-isolation.cjs` passed 12 source and contract checks at the pinned H2 preview source. The original staging project reports `member-document-upload` and `member-message-attachment-upload` active, both version 13.

## CL-16 hosted file acceptance on December 9, 2026

**Function PASS on the current client workspace preview.** At 9:24 a.m. Central, two eligible synthetic members used separate browser sessions to open Files on the [#277 preview](https://deploy-preview-277--revitalizedacademy.netlify.app/member/app/#files). Both uploaded a synthetic PDF and received HTTP 201. The first member reloaded the file list and downloaded the same filename and bytes with HTTP 200. The second member could see and download their own file. Their file list did not return the first member's file, and a direct private Storage read for it returned HTTP 400 with provider status 404. The two sessions were issued without sending email.

Netlify reported [deploy `6b1970909dd09a8c393c7d2f`](https://app.netlify.com/projects/revitalizedacademy/deploys/6b1970909dd09a8c393c7d2f) before and after proof. The deploy is an unpublished manual preview titled `RVA JPG conformance staging review 14b9eee`. The served `member/client-files.js` matched the reviewed source at SHA-256 `e5ccbcfbb81d2dc39ef60845c56fe337a66cfec30aa56ee89029e914a3037ed2`. Seven focused browser-module and upload-handler tests passed locally.

The tested workspace uses `client-file-upload` and `my_client_files` on isolated Supabase `ferlxtisjxdvkjkgkqiy`. The preview already recorded source migration `20261204143338_client_migration_files.sql` as hosted ledger entry `20261204190751`. The workspace view, restrictive read policy and private bucket were present. This PR contains no SQL. The original [H2 preview](https://deploy-preview-81--revitalizedacademy.netlify.app/member/) at deploy `6b0c1db9d084eddf86eb6790` remained blocked before the origin responded (`CONNECT 403`, origin HTTP 000). Its exact Document Vault and message walkthrough are still unverified.

**First visual comparison.** The signed-in Files screen showed a dark-green title bar, cream cards, a file row with a Download button and an upload form. The approved `rva-app-target-board-20261127.jpg` has no dedicated Files panel. This comparison left the visual score open.

### Round 2 retest

At 10:45 a.m. Central, the [#277 preview deploy `6b19858aacb507c120dfa178`](https://app.netlify.com/projects/revitalizedacademy/deploys/6b19858aacb507c120dfa178) served combined source `7fce20924f99bb836d6cac75260d331fd5b52dd2` before and after the retest. **Function PASS.** Both synthetic member sessions uploaded their own PDFs with HTTP 201. The first member downloaded the same bytes with HTTP 200 after reload. The second member's file list excluded the first file, and a private Storage read returned HTTP 400 with provider status 404.

**Visual MATCH for the approved design language.** The signed-in screen was compared side by side with the board's Meal Plans panel for its shared evergreen title bar, cream cards, text hierarchy, full-width green mobile action and five-item dock. The Files update also incorporates the native picker into those form styles and retains 44-pixel actions. The board provides shared component guidance for Files. CSS commit `07dcb00a31a97c34e43d996e486fc07aa13cf726` was verified in the hosted build.

The production environment still needs the client workspace access RPC, `my_client_files` view and `client-file-upload` Edge Function. This docs-only draft targets the older H2 branch. A Files production release requires a separately scoped implementation with an immediate production verification and restore path.
