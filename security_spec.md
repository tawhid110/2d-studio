# 2D Forge Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Strict Private Ownership (`/users/{userId}/projects/{projectId}`):** A cloud project belongs strictly to `userId` (`ownerId == userId == request.auth.uid`). No other user can read, list, create, update, or delete it.
2. **Verified Writes Only:** Every create, update, and delete requires `request.auth != null && request.auth.token.email_verified == true`.
3. **Zero Shadow Fields & Bounded Sizes:** All documents must pass `hasAll` + `hasOnly` key checks, every string has explicit `.size()` bounds matching `firebase-blueprint.json`, and every document ID matches `^[a-zA-Z0-9_\-]+$` (`<= 128` chars).
4. **Immutable Ownership & Server Timestamps:** `ownerId` and `createdAt` can never change after creation; `createdAt` on create and `updatedAt` on create/update must strictly equal `request.time`.
5. **Scoped Public Remix Feed (`/remixes/{remixId}`):** Public reads and list queries are explicitly gated on `resource.data.isPublic == true` (no blanket reads). Only the owner can edit or delete their remix; other verified users can only increment `remixCount` by exactly `+1`.
6. **Zero PII in Firestore:** No user emails, phone numbers, or addresses are stored in any collection.

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Cross-User Project Read:** User B attempts `get` / `list` on `/users/userA/projects/*`.
2. **Identity Spoofing on Project Create:** User A writes `/users/userA/projects/p1` with `ownerId: "userB"`.
3. **Shadow Field Injection (Project):** User A writes `/users/userA/projects/p1` with extra field `isAdmin: true`.
4. **Client Timestamp Forgery:** User A writes `/users/userA/projects/p1` with client `createdAt` != `request.time`.
5. **Unverified Email Write:** Authenticated user with `email_verified: false` tries to create a project or remix.
6. **Oversized Script DoS (Resource Poisoning):** User A writes `source` > 65,536 characters.
7. **Poisoned Document ID:** User A writes `/users/userA/projects/bad..id!$` failing `isValidId()`.
8. **Immutable Field Tampering:** User A updates `/users/userA/projects/p1` modifying `ownerId` or `createdAt`.
9. **Unauthorized Remix Edit:** User B tries to edit `title` or `source` on User A's `/remixes/r1`.
10. **Remix Count Manipulation:** User B updates `/remixes/r1` setting `remixCount: existing + 999` or negative.
11. **Shadow Field on Remix Update:** User B updates `/remixes/r1` changing `remixCount` AND `authorName`.
12. **Unscoped Private Remix Creation / Read:** User A attempts to publish `/remixes/r1` with `isPublic: false` or read an unknown top-level collection `/secrets/doc1`.
