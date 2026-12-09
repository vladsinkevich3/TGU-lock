# Firestore Security Specification (`security_spec.md`)

## 1. Data Invariants & Split Collection Design

1. **Global Default-Deny**: All paths not explicitly matched are denied for reads and writes (`match /{document=**} { allow read, write: if false; }`).
2. **PII & Plaintext Key Isolation (Split Collection)**:
   - `/admin_licenses/{keyHash}` stores student names (`ownerName`), contacts (`telegram`, `phone`), plaintext license keys (`keyCode`), and admin notes. Only verified administrators (`isAdmin()`) may `get`, `list`, `create`, `update`, or `delete`.
   - `/licenses/{keyHash}` stores **zero PII and zero plaintext keys** (no `ownerName`, `telegram`, `phone`, `keyCode`); it holds only operational state (`scope`, `active`, `activated`, `locked`, `enabledCalculations`, `allowedModules`, `masterApps`, `rawCipherPreview`, `cipherSnapshot` / `basementOverrides`, `adminRevision`, timestamps).
3. **No Public Enumeration**: `allow list` on `/licenses/{keyHash}`, `/admin_licenses/{keyHash}`, and `/change_requests/{requestId}` is restricted strictly to `isAdmin()`.
4. **Verified Admin Identity**: `isAdmin()` requires `request.auth != null`, `request.auth.token.email_verified == true`, and either bootstrapped admin email (`vladsinkevich3@gmail.com` or `vladautodesk2024@gmail.com`) or an existing `/admins/$(request.auth.uid)` document.
5. **Capability Lookup by 256-bit Hash**: Single-document `get` on `/licenses/{keyHash}` requires a valid 64-character lowercase SHA-256 hex ID (`^[a-f0-9]{64}$`).
6. **Granular Unified Permissions (`enabledCalculations` & `allowedModules`) & Per-App Master Keys (`masterApps`)**:
   - `enabledCalculations` is a strictly validated map with optional boolean keys from the 5-calculation set (`thermophysics_1`, `thermophysics_2`, `ecology_1`, `ecology_2`, `tgu_1`).
   - `allowedModules` is a synchronized strictly validated map with optional boolean keys from `calc_1..calc_5` (`calc_1: thermophysics_1`, `calc_2: thermophysics_2`, `calc_3: ecology_1`, `calc_4: ecology_2`, `calc_5: tgu_1`).
   - `masterApps` is a list of max 3 valid app IDs (`thermophysics`, `ecology`, `tgu`) indicating in which applications a key has master privileges (up to 3 master keys per app enforced on admin UI/service). Only admins may mutate `enabledCalculations`, `allowedModules`, or `masterApps` (with `adminRevision` increment).
7. **Change Requests (`/change_requests/{requestId}`)**:
   - Clients across any of the 3 apps may `create` a request only when `status == 'new'`, `id == requestId`, valid `appId` (`thermophysics | ecology | tgu`), valid `requesterName` (1..120), `message` (5..1000), optional validated `telegram` / `phone` / `keyHash`, bounded `requestedChanges` (up to 15 validated `{fieldKey, fieldLabel, currentValue, targetValue}` items), no admin fields (`adminComment`, `resolvedBy`, `resolvedAt`), and `createdAt == request.time && updatedAt == request.time`.
   - Reading (`get`, `list`), updating status/comments, and deleting requests are strictly restricted to `isAdmin()`.
8. **License Change History (`/license_change_history/{entryId}`)**:
   - Immutable audit log of changes applied by admins (max 20 diff items per entry). Only `isAdmin()` may `get`, `list`, `create`, or `delete`; `update` is strictly forbidden (`allow update: if false`).
9. **Admin Notification Credentials Isolation (`/admin_settings/{docId}` vs `/app_settings/{docId}`)**:
   - Telegram Bot Token and Chat ID live strictly in `/admin_settings/notifications` (admin-only read/write, `list: false`). Non-secret email/webhook dispatch flags live in `/app_settings/notification_dispatch` (`get` only, admin-only writes).
10. **Terminal State Locking & Disabled License Immutability**:
    - Once `locked == true` on `/licenses/{keyHash}`, only an admin can unlock it (`locked: false`) or change immutable core cipher/variant fields.
    - If `existing().active == false`, non-admin clients cannot perform any update action (`activate`, `lock`, or `tuneAllowedParams`).
    - Every `create` and `update` uses `hasOnly` + `affectedKeys().hasOnly(...)` and server timestamps (`request.time`).

## 2. Adversarial Payloads (Must Return PERMISSION_DENIED)

1. **Unauthenticated List Scraping**: `LIST /licenses`, `LIST /change_requests`, or `LIST /license_change_history` without admin auth -> DENIED.
2. **Student Reading Admin Metadata, History, Credentials, or Requests**: `GET /admin_licenses/{validHash}`, `GET /change_requests/{id}`, `GET /admin_settings/notifications`, or `GET /license_change_history/{id}` as non-admin -> DENIED.
3. **Spoofed Admin Email (Unverified)**: `LIST /admin_licenses` with `email: "vladsinkevich3@gmail.com"` and `email_verified: false` -> DENIED.
4. **Self-Creating a License or Spoofing Resolved Change Request**: `CREATE /licenses/{fakeHash}` or `CREATE /change_requests/{id}` with `status: 'resolved'` -> DENIED.
5. **Self-Re-Enabling Disabled License or Escalating Calculations/Modules/Master**: `UPDATE /licenses/{validHash}` changing `active`, `enabledCalculations`, `allowedModules`, `masterApps`, `adminRevision`, or `isMaster` as non-admin -> DENIED (`affectedKeys().hasOnly`).
6. **Unlocking a Locked Cipher / Variant**: `UPDATE /licenses/{validHash}` changing `locked: true -> false` as non-admin -> DENIED.
7. **Swapping Locked Cipher via Tune Action**: `UPDATE /licenses/{validHash}` changing immutable cipher/variant parameters -> DENIED.
8. **Injecting PII into `/licenses/{validHash}`**: `CREATE` or `UPDATE /licenses/{validHash}` containing `telegram`, `phone`, or `ownerName` -> DENIED (`hasOnly`).
9. **Path ID Poisoning**: `GET /licenses/not-a-valid-sha256-hash...` -> DENIED (`isValidKeyHash`).
10. **Client Timestamp Forgery**: Any `CREATE` or `UPDATE` with `updatedAt != request.time` -> DENIED.
11. **Self-Granting Admin Role**: `CREATE /admins/{myUid}` -> DENIED (`allow write: if false`).
12. **Mutating Immutable History**: `UPDATE /license_change_history/{entryId}` even by admin -> DENIED (`allow update: if false`).
