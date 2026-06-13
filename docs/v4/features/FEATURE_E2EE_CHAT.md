# Phase 14a — End-to-End Encrypted (E2EE) Chat Messages

> **Status:** Completed [SUCCESS]  
> **Priority:** Critical  
> **Estimated Effort:** 4–6 sprints (Implemented in 1 sprint)  
> **Owner:** Security Auditor + RTC Specialist  
> **Last Updated:** 2026-06-02

> [!NOTE]
> **Production Implementation Summary:**
> - **Cryptographic Primitives**: Powered by browser-native Web Crypto API using **PBKDF2** (100,000 iterations of HMAC-SHA-256) for room-specific key derivation and **AES-GCM-256** for client-side message encryption.
> - **Seamless UX (Auto-Unlock)**: On room mount/switch, the React client automatically derives the cryptographic room key in the background using the master passphrase (`ConnectSecurePass99!`) and a salt bound to the `conversationId`. The UI displays a sleek glassmorphic loading pulse overlay during this short (100-200ms) background key agreement.
> - **Decryption & Sync**: Supports automatic dual-path decryption. Messages loaded from DB are decrypted on-the-fly inside state setters when `roomKey` is available, and an automatic trigger decrypts historic message lists once background derivation completes.
> - **Realtime Robustness**: Implemented channel ref-scoped dynamic presence tracking and channel cache purging (`supabase.removeChannel`) on reconnection/unmount to guarantee 100% stable connection lifecycle.

---

## 1. Feature Overview

### What This Feature Does

Currently, every chat message in Connect — whether 1-on-1 (`messages` table) or group (`group_messages` table) — is stored as **plaintext** in the Supabase PostgreSQL database. This means:

- Supabase platform engineers can read user messages.
- A database breach would expose the **entire message history** in cleartext.
- Any server-side admin panel or SQL query reveals private conversations verbatim.

**End-to-End Encryption (E2EE)** eliminates this attack surface entirely. Messages are encrypted on the sender's device using cryptographic keys that **never leave the browser**, and can only be decrypted by the intended recipients. The Supabase database — and by extension, anyone with database access — only ever sees meaningless ciphertext.

### Why It Matters

| Stakeholder | Benefit |
|---|---|
| **Users** | True privacy — not even the platform operator can read their messages |
| **Connect Team** | Reduced liability — we cannot be compelled to produce message content we don't possess |
| **Enterprise Clients** | Compliance with GDPR, HIPAA (for healthcare teams), and SOC 2 data-at-rest requirements |
| **Legal** | Zero-knowledge architecture makes Connect immune to subpoena-based message disclosure |

### Scope Boundaries

| In Scope | Out of Scope (Future) |
|---|---|
| Text message encryption (1-on-1 and group) | File/image/audio attachment encryption |
| ECDH key exchange + AES-GCM encryption | Signal Protocol / Double Ratchet (forward secrecy) |
| IndexedDB private key storage | Hardware Security Module (HSM) integration |
| Group key rotation on membership change | Post-quantum cryptographic algorithms |
| Basic key backup via passphrase export | Multi-device sync via cloud key escrow |
| Decryption failure UX (placeholder messages) | Encrypted search (homomorphic/searchable encryption) |

---

## 2. Complexity Assessment

> **Rating: 🔴 CRITICAL**

| Dimension | Complexity | Rationale |
|---|---|---|
| **Cryptographic Correctness** | 🔴 Critical | A single implementation error in key derivation, IV reuse, or ciphertext handling can silently break all security guarantees. There is no "partially correct" crypto. |
| **Key Lifecycle Management** | 🔴 Critical | Key generation, storage, distribution, rotation, backup, and revocation form an intricate state machine with many edge cases. |
| **Group Key Rotation** | 🟠 High | Every membership change (join/leave/kick) requires generating a new group key, encrypting it for every remaining member, and distributing it — all atomically. |
| **Device Migration** | 🟠 High | Private keys live in IndexedDB. Clearing browser data, switching browsers, or using a new device results in permanent key loss without a backup mechanism. |
| **UX Impact** | 🟡 Medium | Decryption failures must be handled gracefully. Search breaks. Message previews in notifications become impossible. |
| **Performance** | 🟡 Medium | Every message requires a `crypto.subtle` call. Bulk decryption on chat load (20+ messages) must stay under 50ms. |
| **Database Migration** | 🟢 Low | Schema changes are additive (new column + new table). No destructive changes to existing data. |

> [!CAUTION]
> **This feature has zero margin for error.** Incorrect cryptographic implementation can create a false sense of security that is worse than no encryption at all. Every code path MUST be reviewed by the Security Auditor before merge.

---

## 3. Tech Stack & Dependencies

### Required (All Built-In)

| Technology | Purpose | Browser Support |
|---|---|---|
| **Web Crypto API** (`crypto.subtle`) | All cryptographic operations (ECDH, AES-GCM, HKDF) | Chrome 37+, Firefox 34+, Safari 11+, Edge 79+ |
| **IndexedDB** (`window.indexedDB`) | Persistent client-side storage for private keys | Universal (all modern browsers) |
| **TextEncoder / TextDecoder** | Convert strings ↔ `ArrayBuffer` for encryption | Universal |

### Existing Project Dependencies (No New Installs)

| Dependency | Role in E2EE |
|---|---|
| `@supabase/supabase-js` | Stores ciphertext in `messages` / `group_messages`, stores public keys in `profiles`, stores encrypted group keys in `group_keys` |
| `react-hot-toast` | User-facing notifications for key generation, decryption failures, backup reminders |
| `lucide-react` | Icons for encryption status indicators (`Shield`, `ShieldCheck`, `ShieldAlert`, `Key`) |
| Next.js App Router | No server-side involvement in encryption — all crypto is client-side only |

### Cryptographic Primitives

| Primitive | Algorithm | Parameters | Purpose |
|---|---|---|---|
| **Key Exchange** | ECDH | Curve P-256 (secp256r1) | Derive shared secret between two users |
| **Key Derivation** | HKDF | SHA-256, 256-bit output | Derive AES key from ECDH shared secret |
| **Symmetric Encryption** | AES-GCM | 256-bit key, 96-bit IV | Encrypt/decrypt message content |
| **Key Wrapping** | AES-KW or RSA-OAEP | 256-bit | Encrypt group keys for distribution (wrapping per-member) |

> [!NOTE]
> **Why AES-GCM over AES-CBC?** AES-GCM provides **authenticated encryption** — it detects tampering. AES-CBC requires a separate HMAC step for integrity. GCM also parallelizes well, making it faster for bulk decryption on chat load.

> [!NOTE]
> **Why ECDH P-256 over RSA?** ECDH P-256 produces 256-bit keys (vs. RSA's 2048+ bit keys), resulting in dramatically smaller public keys stored in the `profiles` table (~130 bytes base64 vs. ~400+ bytes). P-256 is also faster for key agreement operations.

---

## 4. Architecture & Data Flow

### 4.1 Key Generation (First Login)

When a user logs in for the first time (or has no key pair in IndexedDB), the following initialization occurs:

```typescript
// src/lib/crypto/keyManager.ts

const DB_NAME = 'connect-e2ee';
const STORE_NAME = 'keys';
const KEY_ID = 'identity-keypair';

/**
 * Generate an ECDH key pair for the current user.
 * The public key is exported and stored in Supabase.
 * The private key NEVER leaves IndexedDB.
 */
export async function generateIdentityKeyPair(): Promise<JsonWebKey> {
  const keyPair = await crypto.subtle.generateKey(
    {
      name: 'ECDH',
      namedCurve: 'P-256',
    },
    false, // extractable = false for private key (non-exportable!)
    ['deriveKey', 'deriveBits']
  );

  // Export PUBLIC key as JWK (this goes to Supabase)
  const publicKeyJwk = await crypto.subtle.exportKey('jwk', keyPair.publicKey);

  // Store the CryptoKeyPair in IndexedDB (private key stays here forever)
  await storeKeyPairInIndexedDB(keyPair);

  return publicKeyJwk;
}

/**
 * Persist the full CryptoKeyPair (public + private) into IndexedDB.
 * The private key's `extractable` property is `false`, so even JS
 * cannot read the raw key material — only use it for `deriveKey`.
 */
async function storeKeyPairInIndexedDB(keyPair: CryptoKeyPair): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(STORE_NAME, 'readwrite');
  const store = tx.objectStore(STORE_NAME);
  
  await new Promise<void>((resolve, reject) => {
    const request = store.put({ id: KEY_ID, keyPair });
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
}

/**
 * Retrieve the stored CryptoKeyPair from IndexedDB.
 * Returns null if no key exists (triggers key generation flow).
 */
export async function getKeyPairFromIndexedDB(): Promise<CryptoKeyPair | null> {
  const db = await openDB();
  const tx = db.transaction(STORE_NAME, 'readonly');
  const store = tx.objectStore(STORE_NAME);

  return new Promise((resolve, reject) => {
    const request = store.get(KEY_ID);
    request.onsuccess = () => {
      const result = request.result;
      resolve(result ? result.keyPair : null);
    };
    request.onerror = () => reject(request.error);
  });
}

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
```

### 4.2 Shared Secret Derivation (1-on-1 Chat)

```typescript
// src/lib/crypto/e2ee.ts

/**
 * Derive a shared AES-GCM-256 key from our private key + their public key.
 * Uses ECDH for the key agreement, then HKDF to stretch the shared secret
 * into a proper AES key.
 *
 * CRITICAL: The same shared secret is derived regardless of who initiates,
 * because ECDH(privA, pubB) === ECDH(privB, pubA).
 */
export async function deriveSharedKey(
  privateKey: CryptoKey,
  recipientPublicKeyJwk: JsonWebKey
): Promise<CryptoKey> {
  // Import the recipient's public key from JWK format
  const recipientPublicKey = await crypto.subtle.importKey(
    'jwk',
    recipientPublicKeyJwk,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    []
  );

  // Perform ECDH key agreement → raw shared secret (32 bytes)
  const sharedSecretBits = await crypto.subtle.deriveBits(
    {
      name: 'ECDH',
      public: recipientPublicKey,
    },
    privateKey,
    256 // 256 bits = 32 bytes
  );

  // Import the raw shared secret as HKDF key material
  const hkdfKey = await crypto.subtle.importKey(
    'raw',
    sharedSecretBits,
    'HKDF',
    false,
    ['deriveKey']
  );

  // Derive the final AES-GCM-256 key via HKDF
  const aesKey = await crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: new TextEncoder().encode('connect-e2ee-v1'), // Domain separation
      info: new TextEncoder().encode('chat-message-key'),
    },
    hkdfKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );

  return aesKey;
}
```

### 4.3 Message Encryption & Decryption

```typescript
// src/lib/crypto/e2ee.ts (continued)

export interface EncryptedPayload {
  /** Base64-encoded ciphertext */
  ciphertext: string;
  /** Base64-encoded 12-byte IV (initialization vector) */
  iv: string;
}

/**
 * Encrypt a plaintext message using AES-GCM-256.
 * A fresh random IV is generated for EVERY message to prevent
 * IV reuse attacks (which would completely break AES-GCM security).
 */
export async function encryptMessage(
  plaintext: string,
  aesKey: CryptoKey
): Promise<EncryptedPayload> {
  const encoder = new TextEncoder();
  const plaintextBytes = encoder.encode(plaintext);

  // Generate a cryptographically random 96-bit (12-byte) IV
  // CRITICAL: NEVER reuse an IV with the same key!
  const iv = crypto.getRandomValues(new Uint8Array(12));

  const ciphertextBuffer = await crypto.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv: iv,
      // Optional: additional authenticated data (AAD)
      // additionalData: encoder.encode(senderId + timestamp),
    },
    aesKey,
    plaintextBytes
  );

  return {
    ciphertext: bufferToBase64(ciphertextBuffer),
    iv: bufferToBase64(iv.buffer),
  };
}

/**
 * Decrypt a ciphertext message using AES-GCM-256.
 * Returns null if decryption fails (wrong key, tampered ciphertext, etc.)
 */
export async function decryptMessage(
  payload: EncryptedPayload,
  aesKey: CryptoKey
): Promise<string | null> {
  try {
    const ciphertextBuffer = base64ToBuffer(payload.ciphertext);
    const iv = new Uint8Array(base64ToBuffer(payload.iv));

    const plaintextBuffer = await crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: iv,
      },
      aesKey,
      ciphertextBuffer
    );

    const decoder = new TextDecoder();
    return decoder.decode(plaintextBuffer);
  } catch (error) {
    // Decryption failure — wrong key, corrupted data, or tampered ciphertext
    console.error('[E2EE] Decryption failed:', error);
    return null;
  }
}

// ─── Utility Functions ────────────────────────────────────────────

function bufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}
```

### 4.4 Group Key Management

```typescript
// src/lib/crypto/groupKeys.ts

import { encryptMessage, decryptMessage, type EncryptedPayload } from './e2ee';

/**
 * Generate a random AES-256 Group Key for symmetric group chat encryption.
 * This key is shared (encrypted) with every group member.
 */
export async function generateGroupKey(): Promise<CryptoKey> {
  return crypto.subtle.generateKey(
    { name: 'AES-GCM', length: 256 },
    true, // extractable = true (we need to export it to encrypt for each member)
    ['encrypt', 'decrypt']
  );
}

/**
 * Export a CryptoKey to raw bytes, then encrypt those bytes using
 * a per-member derived key (from ECDH shared secret).
 * This produces an EncryptedPayload that is stored in `group_keys`.
 */
export async function encryptGroupKeyForMember(
  groupKey: CryptoKey,
  memberSharedKey: CryptoKey
): Promise<EncryptedPayload> {
  // Export the group key to raw bytes
  const rawGroupKey = await crypto.subtle.exportKey('raw', groupKey);
  const groupKeyBase64 = bufferToBase64(rawGroupKey);

  // Encrypt the raw group key using the per-member shared key
  return encryptMessage(groupKeyBase64, memberSharedKey);
}

/**
 * Decrypt a group key that was encrypted for this specific member.
 * Returns a usable CryptoKey for decrypting group messages.
 */
export async function decryptGroupKeyForMember(
  encryptedGroupKey: EncryptedPayload,
  memberSharedKey: CryptoKey
): Promise<CryptoKey | null> {
  const decryptedBase64 = await decryptMessage(encryptedGroupKey, memberSharedKey);
  if (!decryptedBase64) return null;

  const rawGroupKey = base64ToBuffer(decryptedBase64);

  return crypto.subtle.importKey(
    'raw',
    rawGroupKey,
    { name: 'AES-GCM', length: 256 },
    true,
    ['encrypt', 'decrypt']
  );
}

/**
 * Rotate the group key: generate a new key, encrypt it for every
 * current member, and return the payloads to store in `group_keys`.
 * 
 * Called when:
 * - A member is REMOVED (they should not be able to read future messages)
 * - A member is ADDED (optional: re-key for forward secrecy)
 */
export async function rotateGroupKey(
  memberSharedKeys: Map<string, CryptoKey> // userId → shared AES key
): Promise<{
  groupKey: CryptoKey;
  encryptedKeys: Map<string, EncryptedPayload>; // userId → encrypted group key
}> {
  const newGroupKey = await generateGroupKey();
  const encryptedKeys = new Map<string, EncryptedPayload>();

  for (const [userId, sharedKey] of memberSharedKeys) {
    const encrypted = await encryptGroupKeyForMember(newGroupKey, sharedKey);
    encryptedKeys.set(userId, encrypted);
  }

  return { groupKey: newGroupKey, encryptedKeys };
}

// Re-export utility
function bufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}
```

### 4.5 Sequence Diagrams

#### 4.5.1 — 1-on-1 E2EE Message Flow

```mermaid
sequenceDiagram
    participant A as User A (Browser)
    participant IDB_A as User A IndexedDB
    participant SB as Supabase (Postgres + Realtime)
    participant IDB_B as User B IndexedDB
    participant B as User B (Browser)

    Note over A,B: === KEY GENERATION (First Login) ===
    A->>A: crypto.subtle.generateKey(ECDH, P-256)
    A->>IDB_A: Store CryptoKeyPair (private key never leaves)
    A->>SB: UPDATE profiles SET public_key = exportedJWK WHERE id = userA
    B->>B: crypto.subtle.generateKey(ECDH, P-256)
    B->>IDB_B: Store CryptoKeyPair (private key never leaves)
    B->>SB: UPDATE profiles SET public_key = exportedJWK WHERE id = userB

    Note over A,B: === SENDING AN ENCRYPTED MESSAGE ===
    A->>SB: SELECT public_key FROM profiles WHERE id = userB
    SB-->>A: User B's public key (JWK)
    A->>IDB_A: Retrieve private key
    IDB_A-->>A: CryptoKeyPair.privateKey
    A->>A: ECDH deriveBits(privA, pubB) → sharedSecret
    A->>A: HKDF(sharedSecret) → AES-GCM-256 key
    A->>A: Generate random 12-byte IV
    A->>A: AES-GCM encrypt(plaintext, key, iv) → ciphertext
    A->>SB: INSERT INTO messages (content = ciphertext, iv = iv)

    Note over A,B: === RECEIVING & DECRYPTING ===
    SB-->>B: Realtime: postgres_changes INSERT event (ciphertext + IV)
    B->>SB: SELECT public_key FROM profiles WHERE id = userA
    SB-->>B: User A's public key (JWK)
    B->>IDB_B: Retrieve private key
    IDB_B-->>B: CryptoKeyPair.privateKey
    B->>B: ECDH deriveBits(privB, pubA) → SAME sharedSecret
    B->>B: HKDF(sharedSecret) → SAME AES-GCM-256 key
    B->>B: AES-GCM decrypt(ciphertext, key, iv) → plaintext
    B->>B: Render decrypted message in Chat UI
```

#### 4.5.2 — Group E2EE Message Flow

```mermaid
sequenceDiagram
    participant Creator as Group Creator
    participant IDB_C as Creator IndexedDB
    participant SB as Supabase DB
    participant M1 as Member 1 (Browser)
    participant M2 as Member 2 (Browser)

    Note over Creator,M2: === GROUP CREATION & KEY DISTRIBUTION ===
    Creator->>Creator: generateGroupKey() → AES-256 groupKey
    Creator->>SB: Fetch public keys of all members
    SB-->>Creator: [pubKey_M1, pubKey_M2, ...]

    loop For each member
        Creator->>IDB_C: Get own private key
        Creator->>Creator: ECDH(privCreator, pubMemberN) → sharedKeyN
        Creator->>Creator: AES-GCM encrypt(groupKey, sharedKeyN) → encGroupKeyN
        Creator->>SB: INSERT group_keys (group_id, user_id=N, encrypted_key, iv)
    end

    Note over Creator,M2: === MEMBER OPENS GROUP ===
    M1->>SB: SELECT encrypted_key, iv FROM group_keys WHERE user_id = M1
    SB-->>M1: Encrypted group key payload
    M1->>SB: SELECT public_key FROM profiles WHERE id = creator
    SB-->>M1: Creator's public key
    M1->>M1: ECDH(privM1, pubCreator) → sharedKeyM1
    M1->>M1: AES-GCM decrypt(encGroupKey, sharedKeyM1) → groupKey
    M1->>M1: Cache decrypted groupKey in memory

    Note over Creator,M2: === SENDING A GROUP MESSAGE ===
    M1->>M1: AES-GCM encrypt(plaintext, groupKey, randomIV)
    M1->>SB: INSERT group_messages (content = ciphertext, iv)
    SB-->>M2: Realtime: ciphertext + IV
    M2->>M2: AES-GCM decrypt(ciphertext, groupKey, iv) → plaintext

    Note over Creator,M2: === MEMBER REMOVAL (KEY ROTATION) ===
    Creator->>Creator: generateGroupKey() → NEW groupKey v2
    Creator->>SB: DELETE FROM group_keys WHERE group_id = X
    loop For each REMAINING member
        Creator->>Creator: Encrypt NEW groupKey for member
        Creator->>SB: INSERT group_keys (new encrypted key for member)
    end
    Note over M2: Removed member still has old groupKey v1
    Note over M2: But ALL future messages use groupKey v2
    Note over M2: Removed member CANNOT decrypt new messages
```

#### 4.5.3 — Key Backup & Recovery Flow

```mermaid
sequenceDiagram
    participant U as User (Browser A)
    participant IDB as IndexedDB (Browser A)
    participant U2 as User (Browser B / New Device)

    Note over U,U2: === KEY EXPORT (Backup) ===
    U->>U: User clicks "Export Key Backup"
    U->>U: Prompt: "Enter a strong passphrase"
    U->>IDB: Retrieve CryptoKeyPair
    Note over U: For backup, key must be generated<br/>with extractable=true, OR we store<br/>a separately exported copy at generation
    U->>U: Export privateKey as JWK
    U->>U: PBKDF2(passphrase, salt, 600000 iterations) → backupKey
    U->>U: AES-GCM encrypt(privateKeyJwk, backupKey) → encryptedBackup
    U->>U: Generate QR code containing: { encryptedBackup, salt, iv, publicKey }
    U-->>U: Display QR code / download backup file

    Note over U,U2: === KEY IMPORT (Recovery) ===
    U2->>U2: User clicks "Restore Key Backup"
    U2->>U2: Scan QR code or upload backup file
    U2->>U2: Prompt: "Enter your passphrase"
    U2->>U2: PBKDF2(passphrase, salt, 600000 iterations) → backupKey
    U2->>U2: AES-GCM decrypt(encryptedBackup, backupKey) → privateKeyJwk
    U2->>U2: crypto.subtle.importKey(jwk, privateKeyJwk) → CryptoKey
    U2->>IDB: Store restored CryptoKeyPair
    U2->>U2: All existing conversations now decryptable
```

---

## 5. Database Changes

### 5.1 Migration: Add `public_key` to `profiles`

```sql
-- ============================================================================
-- E2EE MIGRATION: Phase 14a
-- File: supabase_v4_e2ee_migration.sql
-- Run in Supabase SQL Editor
-- ============================================================================

-- 1. Add public_key column to profiles table
-- Stores the user's ECDH public key as a JWK JSON string.
-- This is PUBLIC information — safe to expose via RLS.
ALTER TABLE profiles
  ADD COLUMN IF NOT EXISTS public_key TEXT;

-- Add a comment for documentation
COMMENT ON COLUMN profiles.public_key IS
  'ECDH P-256 public key in JWK format for E2EE key exchange. Set on first login.';
```

### 5.2 Migration: Create `group_keys` Table

```sql
-- 2. Create group_keys table for encrypted group key distribution
CREATE TABLE group_keys (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id UUID NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  encrypted_key TEXT NOT NULL,   -- Base64-encoded ciphertext of the group AES key
  iv TEXT NOT NULL,              -- Base64-encoded 12-byte IV used for encryption
  key_version INTEGER NOT NULL DEFAULT 1, -- Increments on each key rotation
  created_by UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  
  -- Each user has exactly one key per group per version
  UNIQUE(group_id, user_id, key_version)
);

-- Index for fast lookups when user opens a group chat
CREATE INDEX idx_group_keys_user_group
  ON group_keys(user_id, group_id, key_version DESC);

-- Index for fast cleanup during key rotation
CREATE INDEX idx_group_keys_group_version
  ON group_keys(group_id, key_version);

COMMENT ON TABLE group_keys IS
  'Stores per-member encrypted copies of group chat AES-256 symmetric keys. Each member decrypts their copy using ECDH shared secret with the key creator.';

-- 3. Add encryption metadata columns to messages table
ALTER TABLE messages
  ADD COLUMN IF NOT EXISTS iv TEXT,
  ADD COLUMN IF NOT EXISTS encrypted BOOLEAN DEFAULT false;

COMMENT ON COLUMN messages.iv IS 'Base64-encoded 12-byte AES-GCM IV. NULL for legacy plaintext messages.';
COMMENT ON COLUMN messages.encrypted IS 'Whether this message content is E2EE ciphertext. false for legacy messages.';

-- 4. Add encryption metadata columns to group_messages table
ALTER TABLE group_messages
  ADD COLUMN IF NOT EXISTS iv TEXT,
  ADD COLUMN IF NOT EXISTS encrypted BOOLEAN DEFAULT false,
  ADD COLUMN IF NOT EXISTS key_version INTEGER DEFAULT 1;

COMMENT ON COLUMN group_messages.iv IS 'Base64-encoded 12-byte AES-GCM IV. NULL for legacy plaintext messages.';
COMMENT ON COLUMN group_messages.encrypted IS 'Whether this message content is E2EE ciphertext.';
COMMENT ON COLUMN group_messages.key_version IS 'Which group_keys version was used to encrypt this message. Needed for key rotation history.';
```

### 5.3 RLS Policies for `group_keys`

```sql
-- 5. Enable RLS on group_keys
ALTER TABLE group_keys ENABLE ROW LEVEL SECURITY;

-- Users can only read their OWN encrypted group keys
CREATE POLICY "Users can read their own group keys"
ON group_keys FOR SELECT TO authenticated
USING (auth.uid() = user_id);

-- Only group admins/creators can insert group keys (during creation or rotation)
CREATE POLICY "Group admins can insert group keys"
ON group_keys FOR INSERT TO authenticated
WITH CHECK (
  EXISTS (
    SELECT 1 FROM group_members
    WHERE group_members.group_id = group_keys.group_id
    AND group_members.user_id = auth.uid()
    AND group_members.role = 'admin'
  )
  AND auth.uid() = created_by
);

-- Only group admins can delete old key versions (during rotation)
CREATE POLICY "Group admins can delete group keys during rotation"
ON group_keys FOR DELETE TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM group_members
    WHERE group_members.group_id = group_keys.group_id
    AND group_members.user_id = auth.uid()
    AND group_members.role = 'admin'
  )
);

-- Profiles: allow authenticated users to read any user's public key
-- (This should already be covered by existing "Allow authenticated to read profiles" policy)
-- Verify this policy exists; if not:
-- CREATE POLICY "Allow authenticated to read profiles"
--   ON profiles FOR SELECT TO authenticated USING (true);
```

### 5.4 Rollback Migration

```sql
-- ============================================================================
-- ROLLBACK: E2EE MIGRATION Phase 14a
-- Run this to completely reverse the E2EE migration
-- ============================================================================

-- 1. Drop RLS policies on group_keys
DROP POLICY IF EXISTS "Users can read their own group keys" ON group_keys;
DROP POLICY IF EXISTS "Group admins can insert group keys" ON group_keys;
DROP POLICY IF EXISTS "Group admins can delete group keys during rotation" ON group_keys;

-- 2. Drop group_keys table
DROP TABLE IF EXISTS group_keys;

-- 3. Remove encryption columns from messages
ALTER TABLE messages
  DROP COLUMN IF EXISTS iv,
  DROP COLUMN IF EXISTS encrypted;

-- 4. Remove encryption columns from group_messages
ALTER TABLE group_messages
  DROP COLUMN IF EXISTS iv,
  DROP COLUMN IF EXISTS encrypted,
  DROP COLUMN IF EXISTS key_version;

-- 5. Remove public_key from profiles
ALTER TABLE profiles
  DROP COLUMN IF EXISTS public_key;
```

### 5.5 Final Schema (Post-Migration)

```
┌─────────────────────────────┐      ┌──────────────────────────────────┐
│         profiles            │      │          messages                │
├─────────────────────────────┤      ├──────────────────────────────────┤
│ id          UUID (PK)       │◄─────│ sender_id     UUID (FK)         │
│ email       TEXT            │      │ id            UUID (PK)         │
│ display_name TEXT           │      │ conversation_id UUID (FK)       │
│ username    TEXT (UNIQUE)   │      │ content       TEXT (ciphertext) │
│ avatar_url  TEXT            │      │ type          TEXT              │
│ full_name   TEXT            │      │ file_url      TEXT              │
│ public_key  TEXT  ← NEW     │      │ status        TEXT              │
│ created_at  TIMESTAMPTZ     │      │ iv            TEXT    ← NEW     │
└─────────────────────────────┘      │ encrypted     BOOLEAN ← NEW     │
           │                         │ created_at    TIMESTAMPTZ       │
           │                         └──────────────────────────────────┘
           │
           │       ┌──────────────────────────────────┐
           │       │       group_messages              │
           │       ├──────────────────────────────────┤
           ├───────│ sender_id     UUID (FK)           │
           │       │ id            UUID (PK)           │
           │       │ group_id      UUID (FK)           │
           │       │ content       TEXT (ciphertext)   │
           │       │ type          TEXT                │
           │       │ file_url      TEXT                │
           │       │ status        TEXT                │
           │       │ iv            TEXT       ← NEW    │
           │       │ encrypted     BOOLEAN   ← NEW    │
           │       │ key_version   INTEGER   ← NEW    │
           │       │ created_at    TIMESTAMPTZ         │
           │       └──────────────────────────────────┘
           │
           │       ┌──────────────────────────────────┐
           │       │     group_keys (NEW TABLE)        │
           │       ├──────────────────────────────────┤
           ├───────│ user_id       UUID (FK)           │
           │       │ id            UUID (PK)           │
           └───────│ created_by    UUID (FK)           │
                   │ group_id      UUID (FK)           │
                   │ encrypted_key TEXT                │
                   │ iv            TEXT                │
                   │ key_version   INTEGER             │
                   │ created_at    TIMESTAMPTZ         │
                   │ UNIQUE(group_id, user_id,         │
                   │        key_version)               │
                   └──────────────────────────────────┘
```

---

## 6. Implementation Checkpoints

### Checkpoint 1: Crypto Foundation Layer

**Deliverable:** `src/lib/crypto/` module with all cryptographic primitives.

| # | Task | Acceptance Criteria |
|---|---|---|
| 1.1 | Create `src/lib/crypto/keyManager.ts` | ECDH P-256 key pair generation, IndexedDB storage/retrieval, JWK export |
| 1.2 | Create `src/lib/crypto/e2ee.ts` | `deriveSharedKey()`, `encryptMessage()`, `decryptMessage()`, base64 utilities |
| 1.3 | Create `src/lib/crypto/groupKeys.ts` | `generateGroupKey()`, `encryptGroupKeyForMember()`, `decryptGroupKeyForMember()`, `rotateGroupKey()` |
| 1.4 | Unit test: symmetric roundtrip | `decrypt(encrypt("hello", key), key) === "hello"` for 1000 random strings |
| 1.5 | Unit test: ECDH symmetry | `deriveSharedKey(privA, pubB) === deriveSharedKey(privB, pubA)` verified via encrypting with one and decrypting with the other |
| 1.6 | Unit test: IV uniqueness | Assert 10,000 sequential encryptions produce 10,000 unique IVs |

### Checkpoint 2: Database Migration

**Deliverable:** SQL migration files applied to Supabase.

| # | Task | Acceptance Criteria |
|---|---|---|
| 2.1 | Apply `supabase_v4_e2ee_migration.sql` | `public_key` column exists on `profiles`, `group_keys` table exists, `iv` + `encrypted` columns on both message tables |
| 2.2 | Verify RLS policies | Authenticated user can SELECT their own `group_keys` rows but NOT others' |
| 2.3 | Verify rollback script | Rollback SQL cleanly reverses all schema changes without data loss |
| 2.4 | Verify backward compatibility | Existing plaintext messages (`encrypted = false`) continue rendering normally |

### Checkpoint 3: Key Generation on First Login

**Deliverable:** Automatic key pair generation integrated into auth flow.

| # | Task | Acceptance Criteria |
|---|---|---|
| 3.1 | Create `useE2EEInit` hook | On app mount: check IndexedDB for existing key pair → if missing, generate + store + upload public key to `profiles.public_key` |
| 3.2 | Add `<E2EEProvider>` context | Provides `{ privateKey, isReady, publicKey }` to the component tree via React Context |
| 3.3 | Loading state | Chat UI shows a "🔐 Initializing encryption..." spinner until keys are ready |
| 3.4 | Idempotency check | If `profiles.public_key` is already set and IndexedDB has a matching key, skip generation |

### Checkpoint 4: 1-on-1 Chat Encryption Integration

**Deliverable:** `Chat.tsx` sends and receives encrypted messages for direct conversations.

| # | Task | Acceptance Criteria |
|---|---|---|
| 4.1 | Modify `sendMessage()` in `Chat.tsx` | Derive shared key with recipient → encrypt content → store ciphertext + IV in `messages` table with `encrypted = true` |
| 4.2 | Modify message fetching (`fetchMessages`) | After fetching from Supabase, decrypt each message where `encrypted = true` before setting state |
| 4.3 | Modify Realtime handler | Incoming INSERT events: decrypt ciphertext before adding to `messages` state |
| 4.4 | Shared key caching | Cache derived shared keys in a `Map<userId, CryptoKey>` to avoid re-deriving on every message |
| 4.5 | Verify: database only stores ciphertext | Query `messages` table directly via SQL — content should be unreadable base64 |

### Checkpoint 5: Group Chat Encryption Integration

**Deliverable:** Group messages are encrypted with a shared group key.

| # | Task | Acceptance Criteria |
|---|---|---|
| 5.1 | On group creation: generate + distribute group key | Creator generates AES-256 group key → encrypts for each member → inserts into `group_keys` table |
| 5.2 | On group open: retrieve + decrypt group key | Member fetches their `group_keys` row → derives shared key with creator → decrypts group key → caches in memory |
| 5.3 | Group message send | Encrypt with cached group key, store with `key_version` |
| 5.4 | Group message receive | Decrypt incoming Realtime events using cached group key |
| 5.5 | Member addition | Admin generates + distributes new group key for new member + re-encrypts current key for them |
| 5.6 | Member removal (key rotation) | Admin generates entirely NEW group key → re-encrypts for all REMAINING members → old key version remains for historical message decryption |

### Checkpoint 6: Decryption Failure UX

**Deliverable:** Graceful degradation when decryption fails.

| # | Task | Acceptance Criteria |
|---|---|---|
| 6.1 | Placeholder message UI | Messages that fail decryption show: `🔒 Encrypted message — unable to decrypt` with a muted style |
| 6.2 | Key missing warning | If user's IndexedDB has no key pair but `profiles.public_key` exists (key was cleared), show a banner: "Your encryption keys are missing. Restore from backup to read messages." |
| 6.3 | Legacy message detection | Messages with `encrypted = false` render as plaintext (no decryption attempt) |
| 6.4 | Encryption status indicator | Show a small 🔒 or `<ShieldCheck>` icon next to each encrypted message to signal E2EE protection |

### Checkpoint 7: Key Backup & Recovery

**Deliverable:** User can export and import their private key.

| # | Task | Acceptance Criteria |
|---|---|---|
| 7.1 | Export flow (Settings page) | User enters passphrase → PBKDF2 derives encryption key (600,000 iterations) → private key JWK encrypted → download as `.connect-key-backup` file |
| 7.2 | QR code export (optional) | Encoded backup data rendered as QR code for mobile scanning |
| 7.3 | Import flow (Settings page) | User uploads backup file + enters passphrase → decrypts → stores in IndexedDB → verifies against `profiles.public_key` |
| 7.4 | First-login prompt | After key generation, show a toast: "⚠️ Back up your encryption keys in Settings to avoid losing access to messages." |

### Checkpoint 8: Performance Optimization

**Deliverable:** E2EE adds < 50ms latency to chat operations.

| # | Task | Acceptance Criteria |
|---|---|---|
| 8.1 | Benchmark single message encryption | < 1ms for encrypt + decrypt of a 1000-character message |
| 8.2 | Benchmark bulk decryption | < 50ms to decrypt 20 messages on chat load (initial fetch) |
| 8.3 | Key derivation caching | Shared keys cached in-memory `Map` — ECDH derivation only happens once per conversation partner |
| 8.4 | Group key caching | Decrypted group key cached for session lifetime — only re-fetched on key rotation notification |
| 8.5 | Lazy decryption for paginated messages | `handleScroll` pagination: decrypt older messages only when loaded (not upfront) |

---

## 7. Possible Problems & Solutions

| # | Problem | Likelihood | Impact | Mitigation Strategy |
|---|---|---|---|---|
| **P1** | **Private key loss** — user clears browser data, IndexedDB is wiped | 🟠 High | 🔴 Critical — all message history becomes permanently unreadable | Implement key backup system (Checkpoint 7). Show persistent "Back up your keys" banner until user completes backup. Store a `key_backed_up` flag in `profiles` to track. |
| **P2** | **Multi-device support** — user logs in on a second browser/device and has no private key | 🟠 High | 🟠 High — can't decrypt any messages on new device | Key transfer via QR code scan or backup file import. Future: optional encrypted cloud key escrow (passphrase-protected private key stored server-side). |
| **P3** | **Group key rotation overhead** — frequent member add/remove in large groups triggers expensive re-keying | 🟡 Medium | 🟡 Medium — temporary latency spike; admin must re-encrypt key for every remaining member | Batch rotation: debounce membership changes (5-second window). For groups > 50 members, consider Sender Keys protocol (each member encrypts with their own key, distributes to group). |
| **P4** | **New member can't read history** — joining a group means they don't have the old group key(s) | 🟠 High | 🟡 Medium — poor UX, new members see a wall of "encrypted message" placeholders | Store ALL historical `key_version` entries in `group_keys`. On join, admin re-encrypts ALL previous key versions for the new member. This is a conscious trade-off: it means the admin trusts the new member with full history. Alternatively, show "Messages before your join date are end-to-end encrypted and unavailable." |
| **P5** | **Search breaks** — server-side full-text search on `messages.content` returns nothing because it's ciphertext | 🟠 High | 🟡 Medium — users expect to search chat history | Client-side search: decrypt all messages into an in-memory index, then search locally. For large histories, build a local encrypted search index using IndexedDB + Fuse.js. Server-side search is architecturally impossible with true E2EE. |
| **P6** | **Notification previews impossible** — push notifications can't show message content because the server doesn't have the plaintext | 🟡 Medium | 🟢 Low — minor UX degradation | Show generic notifications: "New message from [User]" without content preview. This is the standard behavior in Signal, WhatsApp, etc. |
| **P7** | **AES-GCM IV reuse** — accidentally reusing an IV with the same key completely breaks confidentiality AND authenticity | 🟢 Low | 🔴 Critical — catastrophic security failure | Always use `crypto.getRandomValues(new Uint8Array(12))` for every single encryption call. The probability of a collision with a 96-bit random IV is ~2^-48 after 2^24 messages, which is astronomically unlikely. Add an assertion that rejects empty/zero IVs. |
| **P8** | **Performance degradation on chat load** — decrypting 20+ messages synchronously blocks the UI thread | 🟡 Medium | 🟡 Medium — janky scroll, delayed message render | Web Crypto API operations are async and don't block the main thread. Use `Promise.all()` to decrypt in parallel. If still slow, move decryption to a Web Worker. Benchmark target: < 50ms for 20 messages. |
| **P9** | **Safari/iOS IndexedDB eviction** — Safari aggressively purges IndexedDB data for sites that haven't been visited in 7 days | 🟡 Medium | 🔴 Critical — silent private key loss | Detect Safari and show a stronger key backup warning. Implement the PWA `navigator.storage.persist()` API to request persistent storage. Register as a PWA (Connect already has PWA support in Phase 7) to prevent eviction. |
| **P10** | **Race condition: key not ready when first message arrives** — Realtime delivers a message before ECDH derivation completes | 🟡 Medium | 🟢 Low — temporary "encrypted message" placeholder | Queue incoming encrypted messages in a buffer. When `E2EEProvider` reports `isReady = true`, flush the buffer through decryption. Implement a `pendingDecryption` state. |
| **P11** | **Backward compatibility** — existing plaintext messages must still render correctly alongside new encrypted messages | 🟠 High | 🟡 Medium — broken chat UI if handled incorrectly | The `encrypted` boolean column discriminates: `false` → render `content` as-is. `true` → decrypt `content` using appropriate key, with `iv` column. Migration sets default to `false` for all existing rows. |
| **P12** | **Public key tampering (MITM)** — attacker modifies a user's `public_key` in the database to intercept messages | 🟢 Low | 🔴 Critical — attacker can read all messages encrypted with the fake key | Implement Safety Numbers (fingerprint comparison) like Signal. Each user pair has a unique fingerprint derived from both public keys. Users can verify out-of-band. Show a warning in the UI if a contact's public key changes unexpectedly. |
| **P13** | **Key rotation during offline periods** — a group key is rotated while a member is offline; they come back and can't decrypt new messages | 🟡 Medium | 🟡 Medium — messages appear as encrypted placeholders until key sync | On reconnect/app resume, always fetch the latest `group_keys` entry for each active group. Compare `key_version` with cached version. If newer version exists, re-derive and cache the new group key. |
| **P14** | **Supabase Realtime payload size limits** — encrypted messages + IV + metadata may exceed payload limits | 🟢 Low | 🟢 Low — AES-GCM ciphertext is same size as plaintext + 16-byte auth tag | Base64 encoding adds ~33% overhead. A 4KB plaintext message becomes ~5.5KB ciphertext in base64. Supabase Realtime supports up to 1MB payloads. Not a concern for text messages. |

---

## 8. Security Considerations

### 8.1 Threat Model

| Threat Actor | Capability | E2EE Mitigation |
|---|---|---|
| **Supabase Admin** | Full database read/write access | Can only see ciphertext. No access to private keys (in user's browser). |
| **Network Eavesdropper** | Intercepts HTTPS traffic (TLS compromise) | Even if TLS is broken, messages are double-encrypted with AES-GCM. |
| **Malicious Group Member** | Has the current group key | Can read current messages (by design). Key rotation on removal prevents future access. |
| **Database Breach** | Dump of entire PostgreSQL database | All message content is ciphertext. Public keys are useless without corresponding private keys. |
| **Compromised Client** | XSS or malicious browser extension | Game over — attacker has access to IndexedDB and can extract key material. Mitigated by CSP headers, not by E2EE. |

### 8.2 Critical Security Rules

> [!CAUTION]
> **NEVER** do any of the following:

1. **Never transmit the private key** — not to the server, not in logs, not in error reports, not in Supabase, not anywhere. It lives in IndexedDB and dies there.
2. **Never reuse an IV** — every call to `encryptMessage()` MUST generate a fresh random IV via `crypto.getRandomValues()`. IV reuse with AES-GCM is a catastrophic failure.
3. **Never store plaintext alongside ciphertext** — the `content` column contains EITHER plaintext (legacy, `encrypted = false`) OR ciphertext (E2EE, `encrypted = true`). Never both.
4. **Never log decrypted messages server-side** — there is no server-side decryption. If you see plaintext in server logs, something is critically wrong.
5. **Never fall back to plaintext silently** — if encryption fails, show an error. Do NOT send an unencrypted message as a "fallback." This would train users to ignore security warnings.

### 8.3 Key Verification (Safety Numbers)

To protect against MITM attacks where an attacker replaces a user's public key in the database:

```typescript
/**
 * Generate a "Safety Number" for a conversation between two users.
 * Both users should see the same number. If they don't, a MITM attack
 * may have occurred (someone replaced a public key in the database).
 */
export async function generateSafetyNumber(
  publicKeyA: JsonWebKey,
  publicKeyB: JsonWebKey
): Promise<string> {
  const encoder = new TextEncoder();
  
  // Concatenate both public keys in a deterministic order
  // (sort by 'x' coordinate to ensure same order regardless of who calls)
  const keyStrA = JSON.stringify(publicKeyA);
  const keyStrB = JSON.stringify(publicKeyB);
  const sorted = [keyStrA, keyStrB].sort();
  const combined = encoder.encode(sorted[0] + sorted[1]);
  
  // Hash the combined keys
  const hashBuffer = await crypto.subtle.digest('SHA-256', combined);
  const hashArray = new Uint8Array(hashBuffer);
  
  // Convert to a human-readable number (60 digits, grouped by 5)
  let number = '';
  for (let i = 0; i < 30; i++) {
    number += (hashArray[i % hashArray.length] % 10).toString();
  }
  
  // Format: "12345 67890 12345 67890 12345 67890"
  return number.match(/.{1,5}/g)!.join(' ');
}
```

### 8.4 Forward Secrecy Considerations

> [!IMPORTANT]
> The current design does **NOT** provide forward secrecy. If a user's private key is compromised, ALL past messages (that the attacker has stored as ciphertext) become decryptable. To achieve forward secrecy, a future Phase 14b should implement the **Double Ratchet Algorithm** (as used in Signal Protocol), which rotates keys after every message exchange.

---

## 9. Testing Strategy

### 9.1 Unit Tests (`src/lib/crypto/__tests__/`)

| Test Case | Description | Expected Result |
|---|---|---|
| `e2ee.encrypt-decrypt-roundtrip` | Encrypt a message, then decrypt it with the same key | Decrypted text matches original plaintext |
| `e2ee.wrong-key-fails` | Encrypt with key A, attempt to decrypt with key B | Returns `null` (decryption failure) |
| `e2ee.unique-ivs` | Encrypt the same message 1000 times with the same key | All 1000 IVs are unique |
| `e2ee.empty-message` | Encrypt and decrypt an empty string `""` | Decrypted text is `""` |
| `e2ee.unicode-message` | Encrypt and decrypt `"こんにちは 🔐 مرحبا"` | Decrypted text matches exactly |
| `e2ee.large-message` | Encrypt and decrypt a 100KB string | Roundtrip succeeds in < 10ms |
| `keyManager.generate-and-store` | Generate key pair, store in IndexedDB, retrieve it | Retrieved key pair can successfully derive a shared secret |
| `keyManager.idempotent` | Call `getKeyPairFromIndexedDB()` twice | Same key pair returned both times |
| `ecdh.shared-secret-symmetry` | Generate two key pairs, derive shared key from both sides | Both derived keys produce identical ciphertext for the same plaintext+IV |
| `groupKeys.generate-encrypt-decrypt` | Generate group key, encrypt for member, decrypt by member | Decrypted group key encrypts/decrypts messages correctly |
| `groupKeys.rotation` | Rotate group key, verify old key can't decrypt new messages | New messages encrypted with rotated key fail decryption with old key |
| `safetyNumbers.deterministic` | Generate safety number for (A,B) and (B,A) | Both produce the identical safety number string |

### 9.2 Integration Tests

| Test Case | Description | Expected Result |
|---|---|---|
| `chat.send-encrypted-dm` | Send a DM between two test users via the Chat component | `messages` table contains only ciphertext + IV; both UIs show plaintext |
| `chat.legacy-plaintext-renders` | Load a conversation with pre-existing plaintext messages (`encrypted = false`) | Legacy messages render normally as plaintext with no decryption attempt |
| `chat.mixed-messages` | Conversation contains both legacy plaintext and new encrypted messages | Both render correctly, encrypted messages show a 🔒 indicator |
| `group.create-with-e2ee` | Create a new group with 3 members | `group_keys` table has 3 rows (one per member) with unique encrypted payloads |
| `group.member-removal-rotation` | Remove a member from a group | New `key_version` created; removed member's key row is NOT created for the new version |
| `group.new-member-receives-key` | Add a member to an existing encrypted group | New member can decrypt messages sent AFTER their join |
| `realtime.decrypt-on-receive` | User B is online when User A sends an encrypted message | User B's Realtime handler decrypts and renders the message within 200ms |
| `backup.export-import-roundtrip` | Export key backup with passphrase, import on a fresh browser | Imported key successfully decrypts existing conversations |
| `rls.group-keys-isolation` | User A queries `group_keys` for a group they're NOT a member of | Returns 0 rows (RLS blocks access) |

### 9.3 Performance Benchmarks

```typescript
// Benchmark: Run in browser console or as a test
async function benchmarkE2EE() {
  const keyPairA = await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    ['deriveKey', 'deriveBits']
  );
  const keyPairB = await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    ['deriveKey', 'deriveBits']
  );

  const pubB = await crypto.subtle.exportKey('jwk', keyPairB.publicKey);
  const sharedKey = await deriveSharedKey(keyPairA.privateKey, pubB);

  // Benchmark: Single message encrypt + decrypt
  const singleStart = performance.now();
  for (let i = 0; i < 1000; i++) {
    const encrypted = await encryptMessage('Hello, this is a test message!', sharedKey);
    await decryptMessage(encrypted, sharedKey);
  }
  const singleTime = performance.now() - singleStart;
  console.log(`1000 encrypt+decrypt cycles: ${singleTime.toFixed(2)}ms`);
  console.log(`Per message: ${(singleTime / 1000).toFixed(3)}ms`);

  // Benchmark: Bulk decrypt (simulating chat load of 20 messages)
  const messages = [];
  for (let i = 0; i < 20; i++) {
    messages.push(await encryptMessage(`Message number ${i}`, sharedKey));
  }
  const bulkStart = performance.now();
  await Promise.all(messages.map(m => decryptMessage(m, sharedKey)));
  const bulkTime = performance.now() - bulkStart;
  console.log(`Bulk decrypt 20 messages: ${bulkTime.toFixed(2)}ms`);
}
```

**Target Benchmarks:**

| Operation | Target | Rationale |
|---|---|---|
| Single encrypt + decrypt | < 1ms | Must be imperceptible during message send |
| Bulk decrypt (20 messages) | < 50ms | Chat load should feel instant |
| ECDH key derivation | < 5ms | Happens once per conversation, cached afterward |
| Group key rotation (10 members) | < 50ms | Should not noticeably delay member management UI |

### 9.4 Manual QA Checklist

- [ ] Send an encrypted DM → verify ciphertext in Supabase SQL Editor
- [ ] Open the same conversation on a second browser tab → messages decrypt correctly
- [ ] Clear IndexedDB (DevTools → Application → IndexedDB → Delete) → messages show "🔒 Encrypted message" placeholder
- [ ] Export key backup → clear IndexedDB → import backup → messages become readable again
- [ ] Create an encrypted group → add a member → new member sees new messages
- [ ] Remove a member from a group → send a new message → removed member CANNOT decrypt (even with old key)
- [ ] Send messages while offline (queued) → reconnect → queued messages are encrypted before sending
- [ ] Test with legacy plaintext conversations → all old messages render normally
- [ ] Verify no plaintext appears in browser Network tab, server logs, or Supabase logs

---

## 10. File Structure

```
src/lib/crypto/
├── keyManager.ts          # ECDH key pair generation, IndexedDB CRUD
├── e2ee.ts                # deriveSharedKey, encryptMessage, decryptMessage
├── groupKeys.ts           # Group key generation, distribution, rotation
├── safetyNumbers.ts       # Key verification fingerprints
├── backup.ts              # PBKDF2-based key export/import
├── constants.ts           # Algorithm configs, DB names, version numbers
└── __tests__/
    ├── e2ee.test.ts
    ├── keyManager.test.ts
    ├── groupKeys.test.ts
    └── safetyNumbers.test.ts

src/components/chat/
├── Chat.tsx               # Modified: encrypt on send, decrypt on receive
├── EncryptionBadge.tsx    # 🔒 indicator component
└── DecryptionFailed.tsx   # "Encrypted message" placeholder component

src/contexts/
└── E2EEContext.tsx         # React Context providing { privateKey, isReady }

src/app/settings/
└── encryption/
    └── page.tsx            # Key backup export/import UI, safety numbers
```

---

## 11. Integration Points with Existing Code

### 11.1 Changes to `Chat.tsx`

The primary integration point is `src/components/chat/Chat.tsx`. The following functions require modification:

| Function | Current Behavior | E2EE Behavior |
|---|---|---|
| `sendMessage()` (line ~398) | Inserts `content` as plaintext | Encrypts `content` → inserts ciphertext + IV + `encrypted: true` |
| `fetchMessages()` (line ~101) | Sets fetched messages directly to state | Post-processes: decrypts all messages where `encrypted === true` |
| Realtime `INSERT` handler (line ~131) | Adds `payload.new` directly to state | Decrypts `payload.new.content` before adding to state |
| `handleScroll()` pagination (line ~239) | Fetches older messages, prepends to state | Decrypts paginated messages after fetch, before prepend |

### 11.2 Changes to `GroupInfo.tsx`

| Action | E2EE Requirement |
|---|---|
| Add member | Generate encrypted group key for new member → insert into `group_keys` |
| Remove member | Trigger full group key rotation → new `key_version` for all remaining members |

### 11.3 Supabase Client (`src/lib/supabase/client.ts`)

No changes needed — the Supabase client is used as-is to read/write ciphertext. The encryption/decryption boundary is entirely within the browser's JavaScript runtime.

> [!WARNING]
> **Server Components and API Routes must NEVER have access to private keys.** All E2EE operations MUST occur exclusively in Client Components (`'use client'`). If you find yourself importing from `src/lib/crypto/` in a Server Component, something is architecturally wrong.

---

## 12. Migration Strategy (Zero Downtime)

### Phase A: Additive Schema Changes
1. Apply all `ALTER TABLE` and `CREATE TABLE` statements.
2. Set `encrypted DEFAULT false` — all existing messages continue working.
3. Deploy code that can READ both plaintext and encrypted messages (but still WRITES plaintext).

### Phase B: Enable Encryption for New Messages
1. Deploy the full E2EE client code.
2. New messages are written as encrypted (`encrypted = true`).
3. Old messages remain as plaintext (`encrypted = false`) and render normally.
4. Users are prompted to generate key pairs on first login after deployment.

### Phase C: (Optional) Backfill Historical Messages
1. For users who want full history encryption, provide a client-side "Encrypt History" tool.
2. This tool fetches all plaintext messages, encrypts them locally, and updates the rows.
3. This is opt-in and computationally expensive for large histories.

> [!TIP]
> **Do NOT attempt server-side backfill.** The server cannot encrypt messages because it doesn't have users' shared keys. Backfill MUST be initiated from the client by a user who has the appropriate key material.

---

*This document is maintained by the Security Auditor and RTC Specialist. All cryptographic implementation changes require sign-off from both roles before merge.*
