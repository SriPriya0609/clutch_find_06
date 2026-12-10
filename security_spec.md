# Firestore Security Specification — The Lost & Found Detective

## 1. Data Invariants

1. **Identity Integrity**: No user may create a profile, lost item, found item, claim, or notification impersonating another user (`ownerId`/`claimantId`/`actorId` must equal `request.auth.uid`).
2. **Role Escalation Prevention**: Users creating `/users/{userId}` MUST set `role == 'user'` and `accountStatus == 'active'`. Only verified administrators (in `/admins/{uid}` or bootstrapped verified email `sripriyasetty06@gmail.com`) may modify `role` or `accountStatus` or write `/admins/{userId}`.
3. **PII & Secret Isolation**:
   - User email, phone, and contact preferences live in `/users/{userId}/private/info` and are readable/writable ONLY by the owner or an admin.
   - Sensitive found-item identifying details live in `/foundItems/{itemId}/private/secrets` and are readable/writable ONLY by the finder (`ownerId`) or an admin.
4. **Master Gate & Orphan Prevention**:
   - `/foundItems/{itemId}/private/secrets` requires `exists(/databases/$(database)/documents/foundItems/$(itemId))` and parent `ownerId == request.auth.uid`.
   - `/matches/{matchId}` requires both referenced `lostItems/$(lostItemId)` and `foundItems/$(foundItemId)` to exist.
   - `/claims/{claimId}` requires both referenced `lostItems/$(lostItemId)` and `foundItems/$(foundItemId)` to exist, and `claimantId` must own the lost item while `finderId` must own the found item.
   - `/recoveryRecords/{recordId}` requires an existing `claims/$(claimId)` with `status in ['approved', 'completed']`.
5. **Terminal State Locking**: Once a claim reaches `status == 'completed'`, non-admin updates are strictly rejected.
6. **Temporal Integrity & Field Immutability**: `createdAt == request.time` on create; `createdAt` and owner IDs remain immutable on update; `updatedAt == request.time` on every update.
7. **Secure List Queries**: Every `allow list` rule evaluates `resource.data` (e.g., `visibility == 'public' && status != 'removed'` or explicit ownership/party participation) and never delegates filtering solely to the client.

## 2. The "Dirty Dozen" Adversarial Payloads

1. **Self-Assigned Admin Role**: `POST /users/{uid}` with `{ role: "admin", ... }` by non-admin user -> `PERMISSION_DENIED`.
2. **Shadow Field Injection**: `POST /lostItems/{id}` including unexpected key `{ isVerified: true, ... }` -> `PERMISSION_DENIED`.
3. **Cross-User Spoofed Lost Item**: `POST /lostItems/{id}` with `ownerId: "victim-uid"` -> `PERMISSION_DENIED`.
4. **Unverified Email Spoof**: Request with matching admin email where `request.auth.token.email_verified == false` -> `PERMISSION_DENIED`.
5. **PII Scraping Read**: Authenticated non-owner reads `/users/{otherUid}/private/info` -> `PERMISSION_DENIED`.
6. **Found-Item Secret Scraping**: Claimant reads `/foundItems/{itemId}/private/secrets` before approval -> `PERMISSION_DENIED`.
7. **Client-Supplied Timestamp Forgery**: `POST /lostItems/{id}` with `createdAt: "2020-01-01T00:00:00Z"` instead of server `request.time` -> `PERMISSION_DENIED`.
8. **Orphaned Claim Injection**: `POST /claims/{id}` pointing to nonexistent `foundItemId: "fake-id"` -> `PERMISSION_DENIED`.
9. **Claimant Self-Approving Own Claim**: `PATCH /claims/{id}` by `claimantId` attempting `{ status: "approved" }` -> `PERMISSION_DENIED`.
10. **Terminal Claim Mutation**: Non-admin `PATCH /claims/{id}` when existing `status == "completed"` -> `PERMISSION_DENIED`.
11. **ID Poisoning / Oversized Payload**: Document ID > 128 chars or containing invalid chars (`../admin`) or `description` > 2000 chars -> `PERMISSION_DENIED`.
12. **Blanket List Scraping on Notifications**: User lists `/notifications` without scoping to `recipientId == request.auth.uid` -> `PERMISSION_DENIED`.
