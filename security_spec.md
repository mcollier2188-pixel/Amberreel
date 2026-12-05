# AmberReel Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants

1. **Strict Owner Isolation**: Every user profile (`/users/{userId}`), track record (`/users/{userId}/tracks/{trackId}`), and playlist (`/users/{userId}/playlists/{playlistId}`) is strictly readable and writable only by the verified authenticated user whose `request.auth.uid == userId` and `resource.data.ownerId == request.auth.uid`.
2. **Parent Existence Master Gate**: A track or playlist document cannot be created under `/users/{userId}` unless the parent `/users/{userId}` profile document exists.
3. **Zero Shadow Fields & Strict Size Bounds**: Every write validates exact allowed keys via `hasAll` + `hasOnly` on create and `affectedKeys().hasOnly(...)` on update; every string and list enforces hard `.size()` limits to block Denial-of-Wallet payloads.
4. **Immutable Provenance & Server Timestamps**: `ownerId`, `createdAt`, and `licenseId` are immutable after creation; `createdAt == request.time` on create and `updatedAt == request.time` on both create and update.
5. **No PII Storage**: Email addresses are never stored in Firestore documents; only non-PII `displayName` and studio settings are persisted.

## 2. The "Dirty Dozen" Adversarial Payloads (Must All Return PERMISSION_DENIED)

1. **Cross-User Read (`GET /users/victimUid/tracks/t1` as `attackerUid`)**: Blocked by `isVerifiedOwner(userId)`.
2. **Cross-User List Scraping (`LIST /users/victimUid/tracks` as `attackerUid`)**: Blocked by `isVerifiedOwner(userId) && resource.data.ownerId == request.auth.uid`.
3. **Unverified Email Write (`CREATE /users/u1` with `email_verified: false`)**: Blocked by `request.auth.token.email_verified == true`.
4. **Owner Spoofing (`CREATE /users/u1/tracks/t1` with `ownerId: "victimUid"`)**: Blocked by `data.ownerId == request.auth.uid`.
5. **Shadow / Ghost Field Injection (`CREATE /users/u1` with extra key `isAdmin: true`)**: Blocked by `data.keys().hasOnly(...)`.
6. **Orphaned Subcollection Write (`CREATE /users/u1/tracks/t1` when `/users/u1` does not exist)**: Blocked by Master Gate `exists(/databases/$(database)/documents/users/$(userId))`.
7. **ID Poisoning (`CREATE /users/u1/tracks/../../../evil` or 200-char trackId)**: Blocked by `isValidId(trackId)`.
8. **Resource Exhaustion String (`CREATE /users/u1/tracks/t1` with 200KB `promptSummary`)**: Blocked by `data.promptSummary.size() <= 1500`.
9. **Unbounded Array Bomb (`CREATE /users/u1/playlists/p1` with 200 `trackIds`)**: Blocked by `data.trackIds.size() <= 50`.
10. **Immutable Field Tampering (`UPDATE /users/u1/tracks/t1` altering `createdAt` or `licenseId`)**: Blocked by action-based `affectedKeys().hasOnly(...)` and immutability equality checks.
11. **Backdated Client Timestamp (`CREATE /users/u1/playlists/p1` with client clock `createdAt`)**: Blocked by `incoming().createdAt == request.time`.
12. **Out-of-Range Value Poisoning (`UPDATE /users/u1/tracks/t1` setting `bpm: 9999` or `eqLowDb: "loud"`)**: Blocked by `isValidTrackRecord(incoming())` wrapping the update block.
