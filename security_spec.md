# Security Specification (Phase 0)

## 1. Data Invariants
1. **User Profile Ownership & PII Isolation**: `/users/{userId}` contains `email` (PII). Only the authenticated, email-verified user whose `request.auth.uid == userId` may `get`, `create`, or `update` their profile. `list` and `delete` on `/users` are strictly denied.
2. **Leaderboard Stats Integrity**: `/playerStats/{userId}` contains zero PII. Only the authenticated, email-verified owner (`request.auth.uid == userId`) may create or update their stats document, and numeric counters must remain non-negative bounded integers (`0 <= val <= 1000000`).
3. **Match History Ownership & Immutability**: `/matchHistory/{matchId}` documents belong strictly to `ownerId == request.auth.uid`. Users may only read/list/create/delete their own match records (`resource.data.ownerId == request.auth.uid`), and updates are denied to preserve match audit integrity.
4. **Strict Temporal & Schema Bounds**: Every `createdAt` and `updatedAt` timestamp must equal `request.time`. All strings enforce explicit `.size()` bounds, IDs match `^[a-zA-Z0-9_\\-]+$`, and `hasOnly` prevents shadow fields.

## 2. Dirty Dozen Adversarial Payloads
1. **Unauthenticated Profile Create**: Anonymous request writing to `/users/user_1` -> `PERMISSION_DENIED`.
2. **Unverified Email Write**: Signed-in user with `email_verified: false` creating `/users/{uid}` -> `PERMISSION_DENIED`.
3. **Identity Spoofing on Profile**: User A (`uidA`) creating `/users/uidB` or setting `data.uid = "uidB"` -> `PERMISSION_DENIED`.
4. **Shadow Field Injection on Profile**: Valid user creating `/users/{uid}` with extra field `isAdmin: true` -> `PERMISSION_DENIED`.
5. **PII Cross-User Read**: User A calling `get` on `/users/uidB` -> `PERMISSION_DENIED`.
6. **Profile Enumeration (List)**: Signed-in user calling `list` on `/users` -> `PERMISSION_DENIED`.
7. **Client Timestamp Forgery**: User creating `/users/{uid}` with `createdAt` != `request.time` -> `PERMISSION_DENIED`.
8. **Immutable Field Tampering**: User updating `/users/{uid}` and changing `uid` or `createdAt` -> `PERMISSION_DENIED`.
9. **Stats Resource Poisoning**: User writing `/playerStats/{uid}` with `displayName` exceeding 24 chars or `totalPoints: -50` -> `PERMISSION_DENIED`.
10. **Cross-User Stats Hijack**: User A updating `/playerStats/uidB` -> `PERMISSION_DENIED`.
11. **Match History Cross-User Query**: User A calling `list` on `/matchHistory` without filtering `ownerId == uidA` (or reading User B's match) -> `PERMISSION_DENIED`.
12. **Match History Tampering / Oversized ID**: User updating an existing `/matchHistory/{matchId}` or creating with invalid `roomCode: "INVALID_LONG"` -> `PERMISSION_DENIED`.
