# Security Specification — SGTB Platinum School ERP Free Cloud Sync

## Phase 0: Data Invariants
1. **Default-Deny Baseline**: Every Firestore path is denied by default unless explicitly permitted.
2. **Master Gate**: No document under `/schools/{schoolId}/members`, `/invites`, or `/snapshots` can exist or be accessed unless the parent `/schools/{schoolId}` document exists.
3. **Zero Self-Escalation**: No user may write to `/admins/{uid}` or set `role: 'Admin'` unless already verified as a global admin (`email_verified == true` and bootstrapped email `DalwinderJaTT@gmail.com` or existing `/admins/{uid}`).
4. **Verified Email Requirement**: All authenticated writes require `request.auth.token.email_verified == true`.
5. **Principal Claim Atomicity**: A Principal claiming an invite at `/schools/{schoolId}/invites/{inviteId}` can only create their own `/schools/{schoolId}/members/{uid}` document (`role == 'Principal'`, `status == 'Active'`) atomically with updating the invite status to `'Claimed'` and matching `request.auth.token.email == invite.email`.
6. **PII Isolation**: Member emails are only readable by the member themselves (`uid == request.auth.uid`), the school owner, or a global admin. Invites are only readable by the school owner, global admin, or the exact verified invitee email.
7. **Compact Quota-Safe Snapshots**: `classStats.size() <= 25`, `teacherStats.size() <= 40`, `examStatusList.size() <= 12`. No raw student PII lists or base64 blobs are stored in Cloud snapshots.
8. **Immutable Ownership & Temporal Integrity**: `ownerUid`, `schoolId`, `addedByUid`, `createdByUid`, and `createdAt` cannot be modified after creation. `createdAt == request.time` on create; `updatedAt == request.time` on update.

## Phase 0: The "Dirty Dozen" Adversarial Payloads
1. **Admin Spoof via Unverified Email**: `{ email: "DalwinderJaTT@gmail.com", email_verified: false }` attempting to write `/schools/sgtb-platinum` -> **DENIED**.
2. **Self-Assigned Admin Member**: Regular user writing `/schools/sgtb-platinum/members/{uid}` with `{ role: "Admin" }` -> **DENIED**.
3. **Ghost / Shadow Field Injection**: Creating snapshot with extra field `{ isVerified: true }` -> **DENIED** by `hasOnly(...)`.
4. **ID Poisoning Attack**: Writing document ID `'a'.repeat(500)` or `'bad$id!'` -> **DENIED** by `isValidId()`.
5. **Orphaned Snapshot Creation**: Writing `/schools/nonexistent/snapshots/latest` -> **DENIED** by `exists()` parent gate.
6. **Snapshot Tampering by Principal**: Active Principal attempting `update` on `/schools/sgtb-platinum/snapshots/latest` -> **DENIED** (Principal is read-only for snapshots).
7. **PII Blanket Read**: Non-member user calling `list` on `/schools/sgtb-platinum/members` -> **DENIED**.
8. **Client Timestamp Forgery**: Creating snapshot with `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time` -> **DENIED**.
9. **Owner Hijack on Update**: Changing `ownerUid` in `/schools/sgtb-platinum` -> **DENIED** (`incoming().ownerUid == existing().ownerUid`).
10. **Unbounded Array Poisoning**: Pushing `classStats` array of 500 items -> **DENIED** (`size() <= 25`).
11. **Invite Claim for Wrong Email**: User `other@example.com` attempting to claim invite created for `principal@school.com` -> **DENIED**.
12. **Terminal State Bypass**: Re-claiming an already `'Claimed'` or `'Revoked'` invite -> **DENIED**.

## Full Cloud Backup & Restore Invariants
13. **Admin/Operator-Only PII Isolation**: `/schools/{schoolId}/backups/{backupId}` and `/chunks/{chunkId}` are strictly readable/writable only by verified Global Admin, School Owner, or active School Operator (`role == 'Admin'`). Read-only Principals and non-members are denied.
14. **Immutable Backups (Zero Update Gaps)**: `allow update: if false;` on both backup metadata headers and chunk documents.
15. **Allowlisted Tables & Bounded Chunks**: Only explicitly allowlisted ERP tables (`school_profile`, `students`, `marks_entries`, etc.; never `users` or `sessions_auth`) are accepted in `tableName`. Each chunk is capped at `rows.size() <= 200` and `chunkIndex <= 1000`.
16. **Parent Gate & Identity Integrity**: Chunk creation requires parent backup doc existence (`exists()`), `createdByUid == request.auth.uid`, and `createdAt == request.time`.

