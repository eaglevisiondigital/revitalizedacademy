# H6 · Assignment flow proof

Application baseline: `3f4b112e5a91a2129394333128c47a9dd9516ded` on `codex/rva-client-migration-20261128`.

| Evidence | Result |
| --- | --- |
| `node --test tests/beta-core-runtime.cjs` | 23 passed; no failures or skips |
| Local allowlisted build | 321 files; isolated synthetic configuration |
| `RVA_BETA_ASSET_ROOT=dist node --test tests/beta-core-runtime.cjs` | 23 passed against built assets; no failures or skips |
| Native PostgreSQL 17, disposable loopback database | 36 passed; no failures or skips. Includes scoped staff assignment, Client A detail, wrong-client and revoked access denial. |
| Prior hosted acceptance (2026-10-06) | Owner saw both active assignments. Client A saw one assigned meal and workout. Client B saw zero and neither private assignment. Five account-switch transitions passed. |

The local runtime suite exercises composition, scoped assignment controls, member detail, late results across account changes, and staff permission refresh. JSDOM emits its navigation limitation during intentional full-document replacement. The isolated staging ledger still lists the assignment boundary migration as `20261004214656`. The historical hosted results apply to the October deployment only. A new hosted create/assign/view cycle on the migration candidate still requires the H2 preview and authorized test sessions for a staff operator and two synthetic members.

[Hosted assignment receipt](../deployment-evidence/2026-10-06-beta-assignments/client-a-assignment.json) · [Hosted account-transition receipt](../deployment-evidence/2026-10-06-beta-assignments/account-transition-matrix.json)
