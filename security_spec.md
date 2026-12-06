# Firestore Security Specification (`security_spec.md`)

## 1. Data Invariants & Split Collection Design

1. **Global Default-Deny**: All paths not explicitly matched are denied for reads and writes (`match /{document=**} { allow read, write: if false; }`).
2. **PII & Plaintext Key Isolation (Split Collection)**:
   - `/admin_licenses/{keyHash}` stores student names (`ownerName`), plaintext license keys (`keyCode`), and admin notes. Only verified administrators (`isAdmin()`) may `get`, `list`, `create`, `update`, or `delete`.
   - `/licenses/{keyHash}` stores **zero PII and zero plaintext keys**; it holds only operational state (`scope`, `active`, `activated`, `locked`, `rawCipherPreview`, `cipherSnapshot` / `basementOverrides`, `adminRevision`, timestamps).
3. **No Public Enumeration**: `allow list` on `/licenses/{keyHash}` and `/admin_licenses/{keyHash}` is restricted strictly to `isAdmin()`.
4. **Verified Admin Identity**: `isAdmin()` requires `request.auth != null`, `request.auth.token.email_verified == true`, and either bootstrapped admin email (`vladautodesk2024@gmail.com` or `vladsinkevich3@gmail.com`) or an existing `/admins/$(request.auth.uid)` document.
5. **Capability Lookup by 256-bit Hash**: Single-document `get` on `/licenses/{keyHash}` requires a valid 64-character lowercase SHA-256 hex ID (`^[a-f0-9]{64}$`).
6. **Terminal State Locking**: Once a license holder locks `locked == true` on `/licenses/{keyHash}`, only an admin can unlock it (`locked: false`) or change immutable core cipher fields (`rawCipher`, `cityCode`, `floorsCount`, `wallCode`, `roofCode`, `basementCode`, `insulationCode`, `windowCode`).
7. **Disabled License Immutability**: If `existing().active == false`, non-admin clients cannot perform any update action (`activate`, `lock`, or `tuneAllowedParams`).
8. **Strict Key & Timestamp Validation**: Every `create` enforces `hasAll` + `hasOnly` and `createdAt == request.time && updatedAt == request.time`. Every `update` wraps logic in `isValidLicenseState(incoming())` / `isValidAdminLicenseMeta(incoming())`, requires `affectedKeys().hasOnly(...)`, preserves immutable fields (`keyHash`, `scope`, `subject`, `pairId`, `createdBy`, `createdAt`), and enforces `updatedAt == request.time`.
9. **Subject Isolation (`teplofiz` / `tgu` / `ecology`)**: Every newly created license requires a valid `subject` (`'teplofiz' | 'tgu' | 'ecology'`). Once set, `subject` is immutable (`incoming().subject == existing().subject`) and non-admin actions cannot alter `subject`. Clients enforce strict cross-app rejection so TGU/Ecology keys (including master keys) cannot activate Теплофизика and vice versa.

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)

1. **Unauthenticated List Scraping**: `LIST /licenses` without admin auth -> DENIED.
2. **Student Reading Admin Metadata (PII & Keys)**: `GET /admin_licenses/{validHash}` as non-admin -> DENIED.
3. **Spoofed Admin Email (Unverified)**: `LIST /admin_licenses` with `email: "vladsinkevich3@gmail.com"` and `email_verified: false` -> DENIED.
4. **Self-Creating a License**: `CREATE /licenses/{fakeHash}` as non-admin -> DENIED.
5. **Self-Re-Enabling Disabled License**: `UPDATE /licenses/{validHash}` changing `active: false -> true` as non-admin -> DENIED.
6. **Unlocking a Locked Cipher**: `UPDATE /licenses/{validHash}` changing `locked: true -> false` as non-admin -> DENIED.
7. **Swapping Locked Cipher via Tune Action**: `UPDATE /licenses/{validHash}` with `locked: true` changing `cipherSnapshot.cityCode` (`Г15` -> `Г69`) as non-admin -> DENIED.
8. **Updating a Disabled License**: `UPDATE /licenses/{validHash}` setting `activated: true` while `existing().active == false` -> DENIED.
9. **Shadow / Ghost Field Injection**: `UPDATE /licenses/{validHash}` adding `isAdmin: true` -> DENIED (`hasOnly` check).
10. **Path ID Poisoning**: `GET /licenses/not-a-valid-sha256-hash-with-1kb-junk...` -> DENIED (`isValidKeyHash`).
11. **Backdated / Client Timestamp Forgery**: `UPDATE /licenses/{validHash}` with `updatedAt != request.time` -> DENIED.
12. **Self-Granting Admin Role**: `CREATE /admins/{myUid}` -> DENIED (`allow write: if false`).
13. **Cross-Subject Rebinding**: `UPDATE /licenses/{validHash}` changing `subject: 'tgu' -> 'teplofiz'` -> DENIED (`hasOnly` + `hasImmutableLicenseFieldsUnchanged`).
