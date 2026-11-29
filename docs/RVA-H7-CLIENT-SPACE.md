# H7 · Client space, uploads and messaging

Package A is present in the application baseline `3f4b112e5a91a2129394333128c47a9dd9516ded` on `codex/rva-client-migration-20261128`. Continue through the existing authenticated member workspace and staff inbox.

| Path | Verified contract |
| --- | --- |
| Member document upload | Paid member authentication; allowed category, size, MIME and signatures; idempotent retry and compensating metadata deletion when the object upload fails |
| Member message attachment | Authenticated ownership and conversation participation; file size, MIME and signature; idempotent retry and cleanup for failed row insertion |
| Private message send | Same ID is accepted only for the same sender, conversation and body; form preserves message and attachment IDs on retry; repeat submit is prevented while a request is pending |
| Account isolation | Member dashboard clears cached goals before loading another account; sign-out replaces the member document |

`node --test tests/member-document-upload.cjs tests/member-message-attachment-upload.cjs tests/member-message-idempotency.cjs tests/member-state-isolation.cjs` passed 12 checks. These are source/contract checks. The isolated staging project reports `member-document-upload` and `member-message-attachment-upload` active, both version 13. The current preview still needs a file upload and a message round-trip using approved synthetic staging members and staff, followed by an account switch proving the second member cannot see the first member's private content.
