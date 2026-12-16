# Coaching workflow review

## Client Files · item 5

The released coach shortcut set `client_workspace = true` and `member_visible = false` in the first insert. The workspace path constraint rejects this combination before Storage can receive bytes. The coach shortcut now uses the contact and generated document ID in the object path, marks the file member-visible and stages it using a separate pending flag. The normal staff-only vault remains available.

The restrictive read policy hides pending metadata from other users. The uploader can finish or archive the transfer but the list omits pending rows. The upload trigger checks the private Storage object, owner and size before releasing the row. Existing contact, care-team and category permissions still apply. A browser interruption can leave a hidden pending upload. Clean up only rows still pending and owned by the uploader. A failed HTTP response alone does not establish that a publish failed.

Verify with an assigned coach in People Directory. Open a client, choose Upload, submit a document, reopen the record and download it. Sign in as that client and use More → Client Files. Compare both downloads to the source bytes.

## Conversation history · item 6

The contact record and Message dialog read the active coach conversation in timestamp and ID order. The staff inbox preview is a summary. Each history page excludes deleted messages, and an access reset clears both views. The client page uses the existing paid member view or the existing migration-specific read and send functions. The latter return a single current-coach text conversation and enforce participation server-side. Their read cursor uses both timestamp and ID. Attachment controls remain on the paid route.

Verify by sending from a client record. Read the message and reply as the client in More → Coach Messages. Reopen the client view and the staff contact record to verify persisted history on each side.

## Work Desk · items 10 and 11

The existing queue stores stand-alone and staff work as `desk` and client assignments as `desk_client`. Other task types still require a contact. Staff need CRM read and manage permissions to create tasks. Only explicit client assignments appear under Tasks from your team in Messages with full member access. Completion takes the actor and time from the database. For older rows the history can recover an actor only when an activity identifies the same task. Missing historical details remain labeled as unavailable.

Verify all three assignments with Create Task in Coaching → Work Desk. Reload and inspect Team Work. Complete a task, reload and check the staff name and time in Task History.

Task creation and completion check staff session, CRM permissions and recipient eligibility on the server. Direct table writes are unnecessary for these actions. The task audit record and verified upload receipt each commit with the related write.

## Dependencies and tests

Apply `20261214173519_coaching_work_desk.sql`, `20261214173822_coach_file_delivery.sql`, `20261214181400_work_desk_commands.sql` and `20261214181500_staff_file_receipt.sql` before shipping the portal changes. The old September database baseline alone lacks the released Client Files and Coach Messages APIs. The target environment must already have the private client-documents bucket and workspace policies, `my_client_files`, `get_my_client_file_access`, the scoped `my_client_coach_conversations` view and the corresponding authorized messaging functions. Migrated clients also require `get_my_client_migration_access`, `get_my_client_migration_messages` and `send_my_client_migration_message`. The preview’s read-only client file capability covers migrated clients. It does not enable member uploads.

- `node --test tests/coaching-review.cjs` exercises both paged transcripts, guarded upload rollback, assignments and history.
- `node --test tests/post-logout-module-guards.cjs tests/staff-session-runtime.cjs` checks session boundaries.
- `npm run test:backend` includes `tests/backend/coaching-review.test.cjs` in the disposable local database suite. It checks task permissions, historical attribution, file staging, storage verification and cross-account isolation.
