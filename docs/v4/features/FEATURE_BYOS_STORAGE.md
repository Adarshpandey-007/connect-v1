# Phase 12 — Bring Your Own Storage (BYOS)

> **Status:** Completed [SUCCESS] · **Complexity:** High · **Owner:** Database & Auth Admin + Lead Architect  
> **Last Updated:** 2026-05-31 · **Target:** Connect V4

---

## 1. Feature Overview

**Bring Your Own Storage (BYOS)** decouples heavy binary storage from the central Supabase infrastructure. Users and organizations can plug in their own S3-compatible storage buckets — **Cloudflare R2, AWS S3, Backblaze B2, or DigitalOcean Spaces** — so that DSLR photos, 4K video masters, RAW files, and other large assets upload directly from the browser into the user's private bucket.

The central Supabase PostgreSQL database continues to own **all metadata, chat messages, authentication state, and access control**. Only the binary blob storage is offloaded.

### Why This Matters

| Problem (V3) | Solution (V4 BYOS) |
|---|---|
| Supabase free tier caps at **1 GB** storage; Pro at **100 GB** | Users bring unlimited storage at their own provider's rates |
| All egress passes through Supabase, incurring bandwidth fees | Direct client-to-bucket uploads; zero egress through our backend |
| Single point of failure for file availability | Distributed across user-chosen providers with independent SLAs |
| No user autonomy over data residency | Users choose their bucket region (EU, US-West, APAC, etc.) |
| Large file uploads block the Node.js event loop | Presigned URLs offload the transfer entirely to the browser ↔ bucket |

> [!IMPORTANT]
> The user's raw S3 Secret Access Key **never** reaches the browser. The React client only ever receives an ephemeral presigned PUT URL valid for 5 minutes. All cryptographic operations happen server-side inside the Next.js API route.

---

## 2. Complexity Assessment

| Dimension | Rating | Rationale |
|---|---|---|
| **Cryptography** | 🔴 High | AES-256-GCM encryption/decryption of credentials at rest; IV management; key rotation strategy |
| **Multi-Provider SDK** | 🟠 Medium-High | S3-compatible API surface is shared, but each provider has quirks (path-style vs. virtual-hosted, endpoint formats, region handling) |
| **CORS Configuration** | 🟠 Medium | Users must manually configure CORS on their buckets; misconfiguration silently blocks uploads with opaque browser errors |
| **Presigned URL Security** | 🔴 High | URL leakage = unauthorized upload capability; short TTL and single-use design are critical |
| **Fallback Logic** | 🟡 Medium | Graceful degradation to Supabase Storage when no custom provider is configured or when the custom provider fails |
| **Database Migrations** | 🟡 Medium | New table with FK relationships to existing `vault_files`; RLS policies for credential isolation |
| **UX Surface Area** | 🟡 Medium | Settings form, test connection flow, CORS instruction panel, error state handling |

**Overall: 🔴 HIGH** — This feature spans cryptography, multi-cloud SDK integration, browser-to-bucket CORS, presigned URL generation, and graceful fallback orchestration.

---

## 3. Tech Stack & Dependencies

### New Dependencies

```bash
npm install @aws-sdk/client-s3 @aws-sdk/s3-request-presigner
```

| Package | Version | Purpose |
|---|---|---|
| `@aws-sdk/client-s3` | `^3.x` | S3Client, PutObjectCommand, DeleteObjectCommand, HeadBucketCommand |
| `@aws-sdk/s3-request-presigner` | `^3.x` | `getSignedUrl()` for generating ephemeral PUT URLs |

### Existing Stack (No Changes)

| Layer | Technology | Role in BYOS |
|---|---|---|
| Runtime | Next.js 16 (App Router) | API Routes for presigned URL generation |
| Database | Supabase PostgreSQL | `storage_providers` table, `vault_files` metadata |
| Auth | Supabase Auth | Session verification in API routes |
| Encryption | Node.js `crypto` (built-in) | AES-256-GCM for secret key encryption at rest |
| Frontend | React 19 + Tailwind CSS v4 | Settings UI, upload flow, error states |
| Icons | `lucide-react` | UI icons for provider selection, status indicators |
| Notifications | `react-hot-toast` | Upload success/failure toasts |
| Default Storage | Supabase Storage | Fallback bucket when no BYOS provider is configured |

### Environment Variables

```env
# .env.local — NEVER commit this file
STORAGE_ENCRYPTION_KEY=<64-char hex string, 32 bytes for AES-256>
```

> [!CAUTION]
> The `STORAGE_ENCRYPTION_KEY` is the **master secret** that protects every user's S3 credentials. If this key is lost, all encrypted credentials become irrecoverable. If this key leaks, every user's bucket is compromised. Store it in a secrets manager (Vercel Environment Variables, AWS Secrets Manager) and **never** in source control.

Generate a cryptographically secure key:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

---

## 4. Architecture & Data Flow

### 4.1 High-Level Architecture

```mermaid
graph TB
    subgraph Browser["Browser (React Client)"]
        UI["Vault Upload UI"]
        Settings["Settings / BYOS Config"]
    end

    subgraph NextJS["Next.js Backend (Server)"]
        APIUpload["/api/vault/upload-request"]
        APIProvider["/api/vault/storage-provider"]
        APITest["/api/vault/test-connection"]
        Crypto["AES-256-GCM Engine"]
    end

    subgraph Supabase["Supabase (Central)"]
        Auth["Supabase Auth"]
        DB["PostgreSQL"]
        DefaultBucket["Supabase Storage (Fallback)"]
    end

    subgraph UserBucket["User's S3 Bucket"]
        S3["Cloudflare R2 / AWS S3 / B2 / DO Spaces"]
    end

    Settings -->|"Save encrypted credentials"| APIProvider
    APIProvider --> Crypto
    Crypto -->|"Encrypted secret_key + IV"| DB

    UI -->|"1. Request presigned URL"| APIUpload
    APIUpload -->|"2. Verify session"| Auth
    APIUpload -->|"3. Fetch encrypted creds"| DB
    APIUpload --> Crypto
    Crypto -->|"4. Decrypt secret_key in memory"| APIUpload
    APIUpload -->|"5. Generate presigned PUT URL"| APIUpload
    APIUpload -->|"6. Return presigned URL (5 min TTL)"| UI
    UI -->|"7. Direct PUT upload"| S3
    UI -->|"8. Register metadata"| DB

    UI -.->|"Fallback: no provider"| DefaultBucket

    style Browser fill:#1a1a2e,stroke:#4a9eff,color:#fff
    style NextJS fill:#161b22,stroke:#f97316,color:#fff
    style Supabase fill:#161b22,stroke:#22c55e,color:#fff
    style UserBucket fill:#161b22,stroke:#a855f7,color:#fff
```

### 4.2 Upload Flow — Step-by-Step Sequence

```mermaid
sequenceDiagram
    participant C as React Client
    participant API as /api/vault/upload-request
    participant Auth as Supabase Auth
    participant DB as PostgreSQL
    participant Crypto as AES-256-GCM
    participant S3 as User's S3 Bucket

    C->>API: POST { fileName, fileType, fileSize, vaultId }
    API->>Auth: Verify session (getUser())
    Auth-->>API: User Verified { id, email }

    API->>DB: SELECT * FROM storage_providers WHERE user_id = $1 AND is_active = true
    alt Has active BYOS provider
        DB-->>API: { provider_type, bucket_name, region, endpoint_url, access_key_id, secret_key_encrypted, iv }
        API->>Crypto: decrypt(secret_key_encrypted, iv, STORAGE_ENCRYPTION_KEY)
        Crypto-->>API: plaintext secretAccessKey (in-memory only)
        API->>API: Initialize S3Client with decrypted credentials
        API->>API: Generate presigned PUT URL (5 min TTL)
        API-->>C: 200 { presignedUrl, objectKey, provider: 'byos' }

        C->>S3: PUT file body to presignedUrl (direct upload)
        S3-->>C: 200 OK

        C->>DB: INSERT INTO vault_files { vault_id, file_url: objectKey, storage_provider_id, size, type }
    else No BYOS provider configured
        DB-->>API: null
        API-->>C: 200 { provider: 'supabase', bucketName: 'vault' }

        C->>C: Upload via supabase.storage.from('vault').upload()
        C->>DB: INSERT INTO vault_files { vault_id, file_url: filePath, storage_provider_id: null, size, type }
    end
```

### 4.3 Credential Encryption Flow

```mermaid
flowchart LR
    A["User enters S3 Secret Key<br/>(plaintext, in browser form)"] -->|"HTTPS POST"| B["API Route receives key<br/>(server memory only)"]
    B --> C["crypto.randomBytes(16)<br/>→ Generate IV"]
    C --> D["crypto.createCipheriv<br/>('aes-256-gcm', masterKey, iv)"]
    D --> E["cipher.update(secretKey) + cipher.final()<br/>→ ciphertext"]
    E --> F["cipher.getAuthTag()<br/>→ 16-byte auth tag"]
    F --> G["Store in PostgreSQL:<br/>secret_key_encrypted = ciphertext:authTag<br/>iv = hex(iv)"]

    style A fill:#1e3a5f,stroke:#4a9eff,color:#fff
    style G fill:#1e3a5f,stroke:#22c55e,color:#fff
```

---

## 5. Database Schema

### 5.1 New Table: `storage_providers`

```sql
-- Migration: 20260522_create_storage_providers.sql
-- Reversible: YES (see rollback at bottom)

CREATE TABLE storage_providers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES profiles(id) ON DELETE CASCADE NOT NULL,
  provider_type TEXT NOT NULL CHECK (
    provider_type IN ('aws', 'cloudflare_r2', 'backblaze_b2', 'digitalocean_spaces', 'custom_s3')
  ),
  bucket_name TEXT NOT NULL,
  region TEXT,                        -- NULL for Cloudflare R2 (regionless)
  endpoint_url TEXT,                  -- Required for non-AWS providers
  access_key_id TEXT NOT NULL,
  secret_key_encrypted TEXT NOT NULL, -- AES-256-GCM ciphertext + auth tag (hex)
  iv TEXT NOT NULL,                   -- Initialization vector (hex)
  is_active BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now(),

  -- Each user can only have ONE active provider
  CONSTRAINT unique_active_provider_per_user
    EXCLUDE USING btree (user_id WITH =) WHERE (is_active = true)
);

-- Index for fast lookups during upload flow
CREATE INDEX idx_storage_providers_user_active
  ON storage_providers (user_id)
  WHERE is_active = true;

-- Updated timestamp trigger
CREATE OR REPLACE FUNCTION update_storage_providers_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_storage_providers_updated_at
  BEFORE UPDATE ON storage_providers
  FOR EACH ROW
  EXECUTE FUNCTION update_storage_providers_updated_at();
```

### 5.2 Alter Table: `vault_files`

```sql
-- Migration: 20260522_alter_vault_files_add_provider.sql

-- Add FK to storage_providers (NULL = default Supabase Storage)
ALTER TABLE vault_files
  ADD COLUMN storage_provider_id UUID REFERENCES storage_providers(id) ON DELETE SET NULL;

-- Add a column to store the full object key for BYOS files
ALTER TABLE vault_files
  ADD COLUMN object_key TEXT;

-- Index for provider-based queries (storage analytics)
CREATE INDEX idx_vault_files_provider
  ON vault_files (storage_provider_id)
  WHERE storage_provider_id IS NOT NULL;
```

### 5.3 Row Level Security (RLS)

```sql
-- Enable RLS
ALTER TABLE storage_providers ENABLE ROW LEVEL SECURITY;

-- Users can ONLY see their own storage providers
CREATE POLICY "Users can view own providers"
  ON storage_providers FOR SELECT
  USING (auth.uid() = user_id);

-- Users can ONLY insert their own storage providers
CREATE POLICY "Users can insert own providers"
  ON storage_providers FOR INSERT
  WITH CHECK (auth.uid() = user_id);

-- Users can ONLY update their own storage providers
CREATE POLICY "Users can update own providers"
  ON storage_providers FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- Users can ONLY delete their own storage providers
CREATE POLICY "Users can delete own providers"
  ON storage_providers FOR DELETE
  USING (auth.uid() = user_id);
```

### 5.4 Rollback Migration

```sql
-- Rollback: 20260522_rollback_byos.sql

-- Remove vault_files columns
ALTER TABLE vault_files DROP COLUMN IF EXISTS storage_provider_id;
ALTER TABLE vault_files DROP COLUMN IF EXISTS object_key;

-- Drop trigger and function
DROP TRIGGER IF EXISTS trg_storage_providers_updated_at ON storage_providers;
DROP FUNCTION IF EXISTS update_storage_providers_updated_at();

-- Drop table (CASCADE removes index and constraints)
DROP TABLE IF EXISTS storage_providers CASCADE;
```

---

## 6. Implementation Details

### 6.1 Encryption Utility — `src/lib/crypto/storage-encryption.ts`

```typescript
import { createCipheriv, createDecipheriv, randomBytes } from 'crypto';

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 16;       // 128-bit IV for GCM
const AUTH_TAG_LENGTH = 16;  // 128-bit authentication tag

/**
 * Returns the 32-byte master encryption key from the environment.
 * Throws immediately if the key is missing or malformed.
 */
function getMasterKey(): Buffer {
  const hex = process.env.STORAGE_ENCRYPTION_KEY;
  if (!hex || hex.length !== 64) {
    throw new Error(
      'STORAGE_ENCRYPTION_KEY must be a 64-character hex string (32 bytes). ' +
      'Generate one with: node -e "console.log(require(\'crypto\').randomBytes(32).toString(\'hex\'))"'
    );
  }
  return Buffer.from(hex, 'hex');
}

export interface EncryptedPayload {
  /** Hex-encoded ciphertext concatenated with the GCM auth tag */
  encrypted: string;
  /** Hex-encoded initialization vector */
  iv: string;
}

/**
 * Encrypts a plaintext secret using AES-256-GCM.
 *
 * @param plaintext - The raw secret access key to encrypt
 * @returns The encrypted payload (ciphertext + authTag) and IV, both hex-encoded
 */
export function encryptSecret(plaintext: string): EncryptedPayload {
  const masterKey = getMasterKey();
  const iv = randomBytes(IV_LENGTH);

  const cipher = createCipheriv(ALGORITHM, masterKey, iv, {
    authTagLength: AUTH_TAG_LENGTH,
  });

  const encrypted = Buffer.concat([
    cipher.update(plaintext, 'utf8'),
    cipher.final(),
  ]);

  const authTag = cipher.getAuthTag();

  // Store ciphertext + authTag together so they are never separated
  const combined = Buffer.concat([encrypted, authTag]);

  return {
    encrypted: combined.toString('hex'),
    iv: iv.toString('hex'),
  };
}

/**
 * Decrypts an AES-256-GCM encrypted secret.
 *
 * @param encryptedHex - Hex-encoded ciphertext + authTag (from `encryptSecret`)
 * @param ivHex        - Hex-encoded IV (from `encryptSecret`)
 * @returns The original plaintext secret access key
 * @throws If the auth tag verification fails (tampered data)
 */
export function decryptSecret(encryptedHex: string, ivHex: string): string {
  const masterKey = getMasterKey();
  const iv = Buffer.from(ivHex, 'hex');
  const combined = Buffer.from(encryptedHex, 'hex');

  // Split: everything except last 16 bytes is ciphertext; last 16 bytes is authTag
  const ciphertext = combined.subarray(0, combined.length - AUTH_TAG_LENGTH);
  const authTag = combined.subarray(combined.length - AUTH_TAG_LENGTH);

  const decipher = createDecipheriv(ALGORITHM, masterKey, iv, {
    authTagLength: AUTH_TAG_LENGTH,
  });
  decipher.setAuthTag(authTag);

  const decrypted = Buffer.concat([
    decipher.update(ciphertext),
    decipher.final(), // Throws if auth tag verification fails
  ]);

  return decrypted.toString('utf8');
}
```

> [!NOTE]
> The `authTag` is concatenated with the ciphertext before hex-encoding. This ensures the authentication tag is **never** accidentally separated from its ciphertext, which would make tamper detection impossible. On decryption, the last 16 bytes are sliced off as the auth tag.

### 6.2 S3 Client Factory — `src/lib/s3/client-factory.ts`

```typescript
import { S3Client } from '@aws-sdk/client-s3';

export interface S3ProviderConfig {
  providerType: 'aws' | 'cloudflare_r2' | 'backblaze_b2' | 'digitalocean_spaces' | 'custom_s3';
  region: string | null;
  endpointUrl: string | null;
  accessKeyId: string;
  secretAccessKey: string; // Already decrypted, in-memory only
}

/**
 * Creates an S3Client configured for the user's chosen provider.
 * Handles provider-specific quirks (path-style, region defaults, endpoints).
 */
export function createS3Client(config: S3ProviderConfig): S3Client {
  const { providerType, region, endpointUrl, accessKeyId, secretAccessKey } = config;

  // Provider-specific defaults
  const resolvedRegion = region || getDefaultRegion(providerType);
  const resolvedEndpoint = endpointUrl || getDefaultEndpoint(providerType);

  return new S3Client({
    region: resolvedRegion,
    endpoint: resolvedEndpoint,
    credentials: {
      accessKeyId,
      secretAccessKey,
    },
    // Backblaze B2 and some providers require path-style addressing
    forcePathStyle: requiresPathStyle(providerType),
  });
}

function getDefaultRegion(provider: string): string {
  switch (provider) {
    case 'cloudflare_r2':
      return 'auto'; // R2 is regionless; 'auto' is the conventional value
    case 'backblaze_b2':
      return 'us-west-002'; // Common default; overridden by user config
    default:
      return 'us-east-1';
  }
}

function getDefaultEndpoint(provider: string): string | undefined {
  // AWS S3 uses default SDK endpoint resolution; others need explicit endpoints
  switch (provider) {
    case 'aws':
      return undefined; // SDK resolves automatically
    default:
      return undefined; // Must be provided by user for non-AWS
  }
}

function requiresPathStyle(provider: string): boolean {
  // Backblaze B2 requires path-style; R2 supports both but virtual-hosted is preferred
  return provider === 'backblaze_b2';
}
```

### 6.3 API Route: `/api/vault/upload-request` — `src/app/api/vault/upload-request/route.ts`

```typescript
import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { PutObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { decryptSecret } from '@/lib/crypto/storage-encryption';
import { createS3Client } from '@/lib/s3/client-factory';
import { cookies } from 'next/headers';
import { createServerClient } from '@supabase/ssr';

const PRESIGNED_URL_EXPIRY = 300; // 5 minutes in seconds
const MAX_FILE_SIZE = 10 * 1024 * 1024 * 1024; // 10 GB hard limit

interface UploadRequestBody {
  fileName: string;
  fileType: string;
  fileSize: number;
  vaultId: string;
}

export async function POST(req: NextRequest) {
  try {
    // ── 1. Parse & validate request body ──────────────────────
    const body: UploadRequestBody = await req.json();
    const { fileName, fileType, fileSize, vaultId } = body;

    if (!fileName || !fileType || !fileSize || !vaultId) {
      return NextResponse.json(
        { error: 'Missing required fields: fileName, fileType, fileSize, vaultId' },
        { status: 400 }
      );
    }

    if (fileSize > MAX_FILE_SIZE) {
      return NextResponse.json(
        { error: `File size exceeds maximum allowed size of 10 GB` },
        { status: 413 }
      );
    }

    // ── 2. Verify user session ────────────────────────────────
    const cookieStore = await cookies();
    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      { cookies: { getAll: () => cookieStore.getAll() } }
    );

    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // ── 3. Check vault access permissions ─────────────────────
    const { data: vault } = await supabase
      .from('vaults')
      .select('owner_id, type')
      .eq('id', vaultId)
      .single();

    if (!vault) {
      return NextResponse.json({ error: 'Vault not found' }, { status: 404 });
    }

    // Verify the user has upload permissions (owner, admin, or contributor)
    if (vault.owner_id !== user.id) {
      const { data: perm } = await supabase
        .from('vault_permissions')
        .select('access_level')
        .eq('vault_id', vaultId)
        .eq('user_id', user.id)
        .single();

      if (!perm || perm.access_level === 'viewer') {
        return NextResponse.json({ error: 'Insufficient permissions' }, { status: 403 });
      }
    }

    // ── 4. Fetch user's active BYOS provider ─────────────────
    // Use service-role client to bypass RLS for server-side credential access
    const supabaseAdmin = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    );

    const { data: provider } = await supabaseAdmin
      .from('storage_providers')
      .select('*')
      .eq('user_id', user.id)
      .eq('is_active', true)
      .single();

    // ── 5A. BYOS path: generate presigned URL ────────────────
    if (provider) {
      const secretAccessKey = decryptSecret(
        provider.secret_key_encrypted,
        provider.iv
      );

      const s3Client = createS3Client({
        providerType: provider.provider_type,
        region: provider.region,
        endpointUrl: provider.endpoint_url,
        accessKeyId: provider.access_key_id,
        secretAccessKey, // In-memory only; never logged or persisted
      });

      // Generate a unique object key with collision-resistant naming
      const timestamp = Date.now();
      const randomSuffix = Math.random().toString(36).substring(2, 10);
      const sanitizedName = fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
      const objectKey = `connect-vault/${vaultId}/${timestamp}_${randomSuffix}_${sanitizedName}`;

      const command = new PutObjectCommand({
        Bucket: provider.bucket_name,
        Key: objectKey,
        ContentType: fileType,
        ContentLength: fileSize,
      });

      const presignedUrl = await getSignedUrl(s3Client, command, {
        expiresIn: PRESIGNED_URL_EXPIRY,
      });

      // Destroy the client immediately — credentials should not linger
      s3Client.destroy();

      return NextResponse.json({
        provider: 'byos',
        presignedUrl,
        objectKey,
        storageProviderId: provider.id,
        expiresIn: PRESIGNED_URL_EXPIRY,
      });
    }

    // ── 5B. Fallback: Supabase Storage ───────────────────────
    return NextResponse.json({
      provider: 'supabase',
      bucketName: 'vault',
    });

  } catch (error) {
    console.error('[upload-request] Error:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
```

### 6.4 API Route: `/api/vault/storage-provider` — `src/app/api/vault/storage-provider/route.ts`

```typescript
import { NextRequest, NextResponse } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { encryptSecret } from '@/lib/crypto/storage-encryption';

export async function POST(req: NextRequest) {
  try {
    const cookieStore = await cookies();
    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      { cookies: { getAll: () => cookieStore.getAll() } }
    );

    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const {
      providerType,
      bucketName,
      region,
      endpointUrl,
      accessKeyId,
      secretAccessKey, // Plaintext — encrypt before storing
    } = body;

    // Validate required fields
    if (!providerType || !bucketName || !accessKeyId || !secretAccessKey) {
      return NextResponse.json(
        { error: 'Missing required fields' },
        { status: 400 }
      );
    }

    // Encrypt the secret access key
    const { encrypted, iv } = encryptSecret(secretAccessKey);

    // Deactivate any existing active provider for this user
    await supabase
      .from('storage_providers')
      .update({ is_active: false })
      .eq('user_id', user.id)
      .eq('is_active', true);

    // Insert the new provider
    const { data, error } = await supabase
      .from('storage_providers')
      .insert({
        user_id: user.id,
        provider_type: providerType,
        bucket_name: bucketName,
        region: region || null,
        endpoint_url: endpointUrl || null,
        access_key_id: accessKeyId,
        secret_key_encrypted: encrypted,
        iv,
        is_active: true,
      })
      .select()
      .single();

    if (error) throw error;

    return NextResponse.json({
      success: true,
      provider: {
        id: data.id,
        providerType: data.provider_type,
        bucketName: data.bucket_name,
        isActive: data.is_active,
      },
    });
  } catch (error) {
    console.error('[storage-provider] Error:', error);
    return NextResponse.json(
      { error: 'Failed to save storage provider' },
      { status: 500 }
    );
  }
}

export async function GET(req: NextRequest) {
  try {
    const cookieStore = await cookies();
    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      { cookies: { getAll: () => cookieStore.getAll() } }
    );

    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { data: providers } = await supabase
      .from('storage_providers')
      .select('id, provider_type, bucket_name, region, endpoint_url, is_active, created_at')
      // NEVER select secret_key_encrypted, iv, or access_key_id in GET responses
      .eq('user_id', user.id)
      .order('created_at', { ascending: false });

    return NextResponse.json({ providers: providers || [] });
  } catch (error) {
    return NextResponse.json(
      { error: 'Failed to fetch providers' },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const cookieStore = await cookies();
    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      { cookies: { getAll: () => cookieStore.getAll() } }
    );

    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const providerId = searchParams.get('id');

    if (!providerId) {
      return NextResponse.json({ error: 'Provider ID required' }, { status: 400 });
    }

    const { error } = await supabase
      .from('storage_providers')
      .delete()
      .eq('id', providerId)
      .eq('user_id', user.id); // RLS + explicit check

    if (error) throw error;

    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json(
      { error: 'Failed to delete provider' },
      { status: 500 }
    );
  }
}
```

### 6.5 API Route: `/api/vault/test-connection` — `src/app/api/vault/test-connection/route.ts`

```typescript
import { NextRequest, NextResponse } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { S3Client, PutObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
import { createS3Client } from '@/lib/s3/client-factory';

const TEST_FILE_KEY = '.connect-test-probe';
const TEST_TIMEOUT_MS = 10_000; // 10 second timeout

export async function POST(req: NextRequest) {
  try {
    const cookieStore = await cookies();
    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      { cookies: { getAll: () => cookieStore.getAll() } }
    );

    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const {
      providerType,
      bucketName,
      region,
      endpointUrl,
      accessKeyId,
      secretAccessKey,
    } = await req.json();

    const s3Client = createS3Client({
      providerType,
      region,
      endpointUrl,
      accessKeyId,
      secretAccessKey,
    });

    // Step 1: Upload a tiny test file
    const testContent = `connect-byos-test-${Date.now()}`;
    const putCommand = new PutObjectCommand({
      Bucket: bucketName,
      Key: TEST_FILE_KEY,
      Body: testContent,
      ContentType: 'text/plain',
    });

    const abortController = new AbortController();
    const timeout = setTimeout(() => abortController.abort(), TEST_TIMEOUT_MS);

    try {
      await s3Client.send(putCommand, { abortSignal: abortController.signal });

      // Step 2: Delete the test file
      const deleteCommand = new DeleteObjectCommand({
        Bucket: bucketName,
        Key: TEST_FILE_KEY,
      });
      await s3Client.send(deleteCommand);

      clearTimeout(timeout);
      s3Client.destroy();

      return NextResponse.json({
        success: true,
        message: 'Connection verified. Bucket is accessible and writable.',
      });
    } catch (s3Error: any) {
      clearTimeout(timeout);
      s3Client.destroy();

      // Map common S3 errors to user-friendly messages
      const errorMap: Record<string, string> = {
        NoSuchBucket: `Bucket "${bucketName}" does not exist.`,
        AccessDenied: 'Access denied. Check your Access Key ID and Secret Access Key.',
        InvalidAccessKeyId: 'The Access Key ID is invalid.',
        SignatureDoesNotMatch: 'The Secret Access Key is incorrect.',
        RequestTimeTooSkewed: 'Server clock is skewed. Check your system time.',
      };

      const friendlyMessage = errorMap[s3Error.name] ||
        `S3 Error: ${s3Error.message || 'Unknown error'}`;

      return NextResponse.json(
        { success: false, error: friendlyMessage },
        { status: 400 }
      );
    }
  } catch (error) {
    return NextResponse.json(
      { error: 'Internal server error during connection test' },
      { status: 500 }
    );
  }
}
```

### 6.6 Client-Side Upload Logic (Modified `VaultUI.tsx`)

The existing `handleFileUpload` function in `VaultUI.tsx` must be updated to check for a BYOS provider before uploading:

```typescript
const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
  const selectedFiles = e.target.files;
  if (!selectedFiles || selectedFiles.length === 0) return;

  setUploading(true);
  setUploadProgress(0);

  for (let i = 0; i < selectedFiles.length; i++) {
    const file = selectedFiles[i];

    try {
      // Step 1: Request upload destination from backend
      const response = await fetch('/api/vault/upload-request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileName: file.name,
          fileType: file.type || 'application/octet-stream',
          fileSize: file.size,
          vaultId,
        }),
      });

      if (!response.ok) {
        const err = await response.json();
        throw new Error(err.error || 'Failed to get upload URL');
      }

      const uploadInfo = await response.json();

      if (uploadInfo.provider === 'byos') {
        // ── BYOS Path: Direct upload via presigned URL ──
        const uploadResponse = await fetch(uploadInfo.presignedUrl, {
          method: 'PUT',
          body: file,
          headers: {
            'Content-Type': file.type || 'application/octet-stream',
          },
        });

        if (!uploadResponse.ok) {
          throw new Error(`Direct upload failed: ${uploadResponse.status}`);
        }

        // Register metadata in central DB
        const { error: dbError } = await supabase
          .from('vault_files')
          .insert({
            vault_id: vaultId,
            file_url: uploadInfo.objectKey,
            object_key: uploadInfo.objectKey,
            storage_provider_id: uploadInfo.storageProviderId,
            size: file.size,
            type: file.type || 'application/octet-stream',
            uploaded_by: currentUser.id,
          });

        if (dbError) throw dbError;
      } else {
        // ── Fallback: Supabase Storage ──
        const fileExt = file.name.split('.').pop();
        const fileName = `${Math.random().toString(36).substring(2)}_${Date.now()}.${fileExt}`;
        const filePath = `${vaultId}/${fileName}`;

        const { error: uploadError } = await supabase.storage
          .from('vault')
          .upload(filePath, file, {
            cacheControl: '3600',
            upsert: false,
          });

        if (uploadError) throw uploadError;

        const { error: dbError } = await supabase
          .from('vault_files')
          .insert({
            vault_id: vaultId,
            file_url: filePath,
            storage_provider_id: null,
            size: file.size,
            type: file.type || 'application/octet-stream',
            uploaded_by: currentUser.id,
          });

        if (dbError) throw dbError;
      }

      setUploadProgress(Math.round(((i + 1) / selectedFiles.length) * 100));
    } catch (err: any) {
      console.error('Upload error:', err);
      toast.error(`Failed to upload ${file.name}: ${err.message}`);
    }
  }

  toast.success('Upload complete!');
  setUploading(false);
  setUploadProgress(0);
  fetchFiles();
  if (fileInputRef.current) fileInputRef.current.value = '';
};
```

### 6.7 CORS Configuration Templates

The settings UI must display provider-specific CORS configuration instructions. These JSON/XML configs should be shown in a copyable code block.

**AWS S3 (JSON — via AWS Console or CLI):**

```json
{
  "CORSRules": [
    {
      "AllowedOrigins": ["https://your-connect-domain.vercel.app"],
      "AllowedMethods": ["PUT", "GET", "HEAD"],
      "AllowedHeaders": ["*"],
      "ExposeHeaders": ["ETag"],
      "MaxAgeSeconds": 3600
    }
  ]
}
```

**Cloudflare R2 (JSON — via Dashboard or API):**

```json
[
  {
    "AllowedOrigins": ["https://your-connect-domain.vercel.app"],
    "AllowedMethods": ["PUT", "GET", "HEAD"],
    "AllowedHeaders": ["*"],
    "ExposeHeaders": ["ETag"],
    "MaxAgeSeconds": 3600
  }
]
```

**Backblaze B2 (JSON — via B2 CLI or API):**

```json
{
  "corsRules": [
    {
      "corsRuleName": "connect-uploads",
      "allowedOrigins": ["https://your-connect-domain.vercel.app"],
      "allowedOperations": ["s3_put", "s3_get", "s3_head"],
      "allowedHeaders": ["*"],
      "exposeHeaders": ["ETag"],
      "maxAgeSeconds": 3600
    }
  ]
}
```

**DigitalOcean Spaces (XML — via `s3cmd` or API):**

```xml
<CORSConfiguration>
  <CORSRule>
    <AllowedOrigin>https://your-connect-domain.vercel.app</AllowedOrigin>
    <AllowedMethod>PUT</AllowedMethod>
    <AllowedMethod>GET</AllowedMethod>
    <AllowedMethod>HEAD</AllowedMethod>
    <AllowedHeader>*</AllowedHeader>
    <ExposeHeader>ETag</ExposeHeader>
    <MaxAgeSeconds>3600</MaxAgeSeconds>
  </CORSRule>
</CORSConfiguration>
```

> [!WARNING]
> Using `"AllowedOrigins": ["*"]` is **strongly discouraged**. Always restrict to the exact production domain to prevent cross-origin abuse of presigned URLs.

---

## 7. Implementation Checkpoints

### Checkpoint 1: Database Foundation

| # | Task | Acceptance Criteria |
|---|---|---|
| 1.1 | Run `20260522_create_storage_providers.sql` migration | Table exists; `\d storage_providers` shows all columns, constraints, and the partial unique index |
| 1.2 | Run `20260522_alter_vault_files_add_provider.sql` | `vault_files` has `storage_provider_id` (nullable UUID FK) and `object_key` columns |
| 1.3 | Enable RLS and create all 4 policies | `SELECT * FROM pg_policies WHERE tablename = 'storage_providers'` returns 4 rows |
| 1.4 | Test RLS isolation | User A cannot see User B's providers via the Supabase client |
| 1.5 | Verify rollback script | Running the rollback restores the DB to its pre-BYOS state cleanly |

### Checkpoint 2: Encryption Engine

| # | Task | Acceptance Criteria |
|---|---|---|
| 2.1 | Implement `encryptSecret()` and `decryptSecret()` | Unit test: `decryptSecret(encryptSecret(key))` === original key |
| 2.2 | Verify GCM auth tag integrity | Flipping a single bit in the ciphertext causes `decryptSecret()` to throw |
| 2.3 | Validate `STORAGE_ENCRYPTION_KEY` enforcement | Missing or malformed key throws a clear error on server startup |

### Checkpoint 3: API Routes

| # | Task | Acceptance Criteria |
|---|---|---|
| 3.1 | `POST /api/vault/storage-provider` | Saves encrypted credentials; raw secret never appears in DB |
| 3.2 | `GET /api/vault/storage-provider` | Returns provider metadata **without** `secret_key_encrypted`, `iv`, or `access_key_id` |
| 3.3 | `DELETE /api/vault/storage-provider` | Removes the provider; RLS prevents deleting another user's provider |
| 3.4 | `POST /api/vault/test-connection` | Uploads and deletes a test file; returns user-friendly error on failure |
| 3.5 | `POST /api/vault/upload-request` (BYOS) | Returns a presigned PUT URL; URL expires after 5 minutes |
| 3.6 | `POST /api/vault/upload-request` (Fallback) | Returns `{ provider: 'supabase' }` when no active BYOS provider exists |

### Checkpoint 4: Client-Side Integration

| # | Task | Acceptance Criteria |
|---|---|---|
| 4.1 | Modify `VaultUI.tsx` upload flow | BYOS users upload via presigned URL; non-BYOS users use Supabase Storage |
| 4.2 | Metadata registration after BYOS upload | `vault_files` row has correct `storage_provider_id` and `object_key` |
| 4.3 | Download flow for BYOS files | BYOS files generate a presigned GET URL; Supabase files use `createSignedUrl` |
| 4.4 | Delete flow for BYOS files | Deletes the object from the user's bucket AND the `vault_files` row |
| 4.5 | Upload progress indication | Progress bar works for both BYOS and Supabase uploads |

### Checkpoint 5: Settings UI

| # | Task | Acceptance Criteria |
|---|---|---|
| 5.1 | Provider configuration form in `/settings` | Fields: Provider Type (dropdown), Bucket Name, Region, Endpoint URL, Access Key ID, Secret Access Key |
| 5.2 | "Test Connection" button | Calls `/api/vault/test-connection`; shows success or error badge with error message |
| 5.3 | CORS instructions panel | Expandable panel with provider-specific CORS JSON/XML (copyable) |
| 5.4 | Active provider indicator | Shows which provider is active with a green badge |
| 5.5 | Delete/Deactivate provider | Confirmation modal; warns about existing files |

### Checkpoint 6: End-to-End Validation

| # | Task | Acceptance Criteria |
|---|---|---|
| 6.1 | Upload a 500 MB video via BYOS (R2) | File appears in the R2 bucket; metadata is in `vault_files` |
| 6.2 | Upload a 50 MB photo via Supabase fallback | File is in `vault` bucket; `storage_provider_id` is NULL |
| 6.3 | Download a BYOS file | Presigned GET URL works; file downloads correctly |
| 6.4 | Revoke bucket credentials and attempt upload | Clear error message shown; no silent failure |
| 6.5 | Test with all 4 providers | AWS S3, Cloudflare R2, Backblaze B2, DO Spaces all work |

---

## 8. Possible Problems & Solutions

| # | Problem | Likelihood | Impact | Mitigation Strategy |
|---|---|---|---|---|
| 1 | **CORS misconfiguration** blocks browser PUT to bucket | 🔴 High | 🔴 Critical — upload silently fails with opaque browser error | Show provider-specific CORS config in the settings UI with a "Copy" button. The "Test Connection" button validates write access server-side (bypasses CORS). Add client-side error handling that detects CORS failures and links to the CORS instructions. |
| 2 | **Expired/revoked credentials** cause upload failures | 🟠 Medium | 🔴 High — user loses ability to upload | Catch S3 `AccessDenied` / `InvalidAccessKeyId` errors in the upload-request route. Return a structured error that the UI shows as: "Your storage credentials are invalid. Please update them in Settings." Auto-deactivate the provider and fall back to Supabase. |
| 3 | **Large file upload timeout** on slow connections | 🟠 Medium | 🟠 Medium — partial upload, wasted bandwidth | Presigned URLs support multi-part upload. For files > 100 MB, generate presigned URLs for each part using `CreateMultipartUploadCommand` + `UploadPartCommand`. Implement client-side chunked upload with retry per chunk. |
| 4 | **Presigned URL leakage** allows unauthorized uploads | 🟡 Low | 🔴 High — attacker can upload arbitrary content to user's bucket | URLs expire in 5 minutes. `ContentType` and `ContentLength` are locked in the presigned URL. Log all presigned URL generations in the `audit_logs` table. Rate-limit the `/api/vault/upload-request` endpoint (max 50 req/10 min). |
| 5 | **Encryption key rotation** invalidates all stored credentials | 🟡 Low | 🔴 Critical — all BYOS users lose access | Implement a key rotation script: decrypt all credentials with the old key, re-encrypt with the new key in a single transaction. Support dual-key reads during the rotation window (try new key first, fall back to old key). |
| 6 | **Backblaze B2 path-style** vs virtual-hosted addressing | 🟠 Medium | 🟠 Medium — `NoSuchBucket` errors | S3 client factory sets `forcePathStyle: true` for Backblaze. Document this in the settings UI as automatic. |
| 7 | **Cloudflare R2 region** set incorrectly | 🟡 Low | 🟡 Low — connection works but may be suboptimal | Default R2 region to `'auto'`. Ignore user-provided region for R2 type. |
| 8 | **Service-role key** used to bypass RLS leaks via logs | 🟡 Low | 🔴 Critical — full DB access | Never log the service-role key. Use `supabaseAdmin` only in the upload-request route for credential decryption. Restrict service-role key to server-only environment variables (never `NEXT_PUBLIC_`). |
| 9 | **Race condition**: user deletes provider while upload is in-flight | 🟡 Low | 🟠 Medium — orphaned file in bucket | The presigned URL remains valid until expiry regardless of provider deletion. After upload, if `storage_provider_id` FK fails, catch the error and inform the user. Implement a cleanup job for orphaned files. |
| 10 | **Supabase Storage fallback quota exceeded** | 🟠 Medium | 🟠 Medium — uploads blocked for non-BYOS users | Show clear storage usage in the Vault UI. Promote BYOS setup when usage exceeds 80%. Return a specific error code (`STORAGE_QUOTA_EXCEEDED`) that the UI handles with a prompt to configure BYOS. |
| 11 | **Browser `fetch` doesn't report upload progress** for presigned URLs | 🟠 Medium | 🟡 Low — no progress bar for BYOS uploads | Use `XMLHttpRequest` instead of `fetch` for BYOS uploads to access the `upload.onprogress` event. Wrap in a Promise for async/await compatibility. |
| 12 | **IV reuse** across encryptions (catastrophic for GCM) | 🟡 Low | 🔴 Critical — complete loss of confidentiality | `encryptSecret()` generates a fresh `crypto.randomBytes(16)` IV for every call. Never accept user-provided IVs. Unit test verifies two successive encryptions produce different IVs. |

---

## 9. Security Considerations

### 9.1 Threat Model

```mermaid
graph LR
    subgraph Threats
        T1["Credential theft from DB"]
        T2["Presigned URL interception"]
        T3["Malicious file upload"]
        T4["Insider access to encryption key"]
        T5["Cross-user credential access"]
    end

    subgraph Mitigations
        M1["AES-256-GCM encryption at rest"]
        M2["5-min TTL + HTTPS-only"]
        M3["Content-Type locking + magic byte validation"]
        M4["Key stored in env only; audit logging"]
        M5["PostgreSQL RLS + application-level checks"]
    end

    T1 --> M1
    T2 --> M2
    T3 --> M3
    T4 --> M4
    T5 --> M5

    style Threats fill:#3b1a1a,stroke:#ef4444,color:#fff
    style Mitigations fill:#1a3b2a,stroke:#22c55e,color:#fff
```

### 9.2 Specific Security Controls

| Control | Implementation | Rationale |
|---|---|---|
| **Encryption at Rest** | AES-256-GCM with unique IV per credential | Secret keys are ciphertext in the DB; even a full DB dump reveals nothing without the master key |
| **Authentication Tag** | 16-byte GCM auth tag stored with ciphertext | Detects any tampering of encrypted data; decryption fails loudly if a single bit is modified |
| **Ephemeral Presigned URLs** | 5-minute TTL, locked `ContentType` + `ContentLength` | Minimizes the window for URL abuse; prevents uploading unexpected file types or sizes |
| **Session Verification** | `supabase.auth.getUser()` on every API call | Ensures only authenticated users can generate presigned URLs |
| **Permission Verification** | Vault ownership or explicit permission check | Prevents uploading to vaults the user doesn't have access to |
| **RLS on `storage_providers`** | 4 policies (SELECT, INSERT, UPDATE, DELETE) scoped to `auth.uid()` | Database-level guarantee that users cannot access other users' credentials |
| **No Credentials in GET Responses** | `GET /api/vault/storage-provider` excludes sensitive columns | Even if the API response is logged or cached, no secrets are exposed |
| **Service-Role Key Isolation** | Only used server-side for credential decryption; never exposed to client | Minimizes the blast radius of the admin key |
| **Rate Limiting** | 50 presigned URL requests per 10 minutes per user | Prevents abuse of the URL generation endpoint |
| **Input Sanitization** | `fileName.replace(/[^a-zA-Z0-9._-]/g, '_')` | Prevents path traversal and special character injection in S3 object keys |
| **No Key Logging** | Decrypted keys exist only in local variables; `s3Client.destroy()` called immediately | Prevents secrets from lingering in memory or appearing in logs |

### 9.3 Encryption Key Rotation Procedure

> [!CAUTION]
> Key rotation is a **destructive operation** if done incorrectly. Always test on a staging environment first.

```typescript
// scripts/rotate-encryption-key.ts
// Run manually: npx tsx scripts/rotate-encryption-key.ts

import { createClient } from '@supabase/supabase-js';
import { createCipheriv, createDecipheriv, randomBytes } from 'crypto';

const OLD_KEY = Buffer.from(process.env.OLD_STORAGE_ENCRYPTION_KEY!, 'hex');
const NEW_KEY = Buffer.from(process.env.NEW_STORAGE_ENCRYPTION_KEY!, 'hex');

async function rotateKeys() {
  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );

  const { data: providers, error } = await supabase
    .from('storage_providers')
    .select('id, secret_key_encrypted, iv');

  if (error) throw error;

  let rotated = 0;
  let failed = 0;

  for (const provider of providers || []) {
    try {
      // Decrypt with old key
      const combined = Buffer.from(provider.secret_key_encrypted, 'hex');
      const iv = Buffer.from(provider.iv, 'hex');
      const ciphertext = combined.subarray(0, combined.length - 16);
      const authTag = combined.subarray(combined.length - 16);

      const decipher = createDecipheriv('aes-256-gcm', OLD_KEY, iv);
      decipher.setAuthTag(authTag);
      const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);

      // Re-encrypt with new key
      const newIv = randomBytes(16);
      const cipher = createCipheriv('aes-256-gcm', NEW_KEY, newIv);
      const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
      const newAuthTag = cipher.getAuthTag();
      const newCombined = Buffer.concat([encrypted, newAuthTag]);

      // Update in DB
      await supabase
        .from('storage_providers')
        .update({
          secret_key_encrypted: newCombined.toString('hex'),
          iv: newIv.toString('hex'),
        })
        .eq('id', provider.id);

      rotated++;
    } catch (err) {
      console.error(`Failed to rotate key for provider ${provider.id}:`, err);
      failed++;
    }
  }

  console.log(`Key rotation complete. Rotated: ${rotated}, Failed: ${failed}`);
  if (failed > 0) {
    console.error('⚠️  Some providers failed rotation. Investigate before updating STORAGE_ENCRYPTION_KEY.');
  } else {
    console.log('✅  All providers rotated. Update STORAGE_ENCRYPTION_KEY in .env.local to the new key.');
  }
}

rotateKeys().catch(console.error);
```

**Rotation Steps:**

1. Generate a new key: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`
2. Set `OLD_STORAGE_ENCRYPTION_KEY` and `NEW_STORAGE_ENCRYPTION_KEY` in the environment
3. Run the rotation script on a staging database first
4. Verify all providers can still decrypt (run test-connection for a sample)
5. Run on production
6. Update `STORAGE_ENCRYPTION_KEY` in `.env.local` / Vercel to the new key
7. Remove `OLD_STORAGE_ENCRYPTION_KEY` from the environment
8. Redeploy

---

## 10. Testing Strategy

### 10.1 Unit Tests

| Test Suite | What to Verify |
|---|---|
| `storage-encryption.test.ts` | Encrypt → Decrypt roundtrip returns original plaintext |
| | Two encryptions of the same plaintext produce different IVs and ciphertexts |
| | Tampered ciphertext (single bit flip) causes `decryptSecret` to throw |
| | Missing `STORAGE_ENCRYPTION_KEY` throws a descriptive error |
| | Malformed key (wrong length) throws a descriptive error |
| `client-factory.test.ts` | AWS provider creates client without explicit endpoint |
| | R2 provider defaults region to `'auto'` |
| | Backblaze provider sets `forcePathStyle: true` |
| | Custom S3 provider uses user-provided endpoint and region |

### 10.2 Integration Tests

| Test Case | Steps | Expected Outcome |
|---|---|---|
| **Save provider** | POST to `/api/vault/storage-provider` with valid creds | 200; DB row has encrypted secret, not plaintext |
| **Get providers** | GET from `/api/vault/storage-provider` | Response omits `secret_key_encrypted`, `iv`, `access_key_id` |
| **Test connection (valid)** | POST to `/api/vault/test-connection` with real R2 creds | `{ success: true }` |
| **Test connection (invalid bucket)** | POST with a non-existent bucket name | `{ success: false, error: "Bucket X does not exist" }` |
| **Test connection (invalid key)** | POST with wrong secret key | `{ success: false, error: "...incorrect..." }` |
| **Upload request (BYOS)** | POST to `/api/vault/upload-request` with active provider | Returns `presignedUrl` and `objectKey` |
| **Upload request (fallback)** | POST with no active provider | Returns `{ provider: 'supabase' }` |
| **Upload request (unauthed)** | POST without session cookie | 401 Unauthorized |
| **Upload request (viewer)** | POST as a vault viewer | 403 Insufficient permissions |
| **RLS isolation** | User A queries `storage_providers` | Only sees their own providers |

### 10.3 End-to-End Tests

| Scenario | Provider | File Size | Verification |
|---|---|---|---|
| Small image upload | Cloudflare R2 | 5 MB | File in R2 bucket; metadata in `vault_files` with correct `storage_provider_id` |
| Large video upload | AWS S3 | 500 MB | File in S3 bucket; download via presigned GET URL works |
| Multi-file upload | Backblaze B2 | 3 × 20 MB | All 3 files in bucket; all 3 metadata rows exist |
| Fallback upload | None configured | 10 MB | File in Supabase `vault` bucket; `storage_provider_id` is NULL |
| Delete BYOS file | DigitalOcean Spaces | 15 MB | Object deleted from DO Spaces; `vault_files` row deleted |
| Credential failure recovery | AWS S3 (revoked key) | 10 MB | Error toast shown; fallback to Supabase; provider auto-deactivated |

### 10.4 Security Tests

| Test | Method | Expected Outcome |
|---|---|---|
| **SQL injection in provider fields** | Insert `'; DROP TABLE storage_providers;--` as bucket name | Parameterized queries prevent execution; input stored as literal string |
| **XSS in object key** | Upload file named `<script>alert(1)</script>.jpg` | Filename sanitized to `scriptalert1script.jpg`; no XSS in Vault UI |
| **Presigned URL after expiry** | Wait 6 minutes, attempt PUT | S3 returns `403 AccessDenied` (URL expired) |
| **Cross-user provider access** | User B calls DELETE on User A's provider ID | RLS denies the operation; 404 or no rows affected |
| **Replay presigned URL** | Use the same presigned URL twice | Second PUT overwrites (S3 default); acceptable since same object key |
| **Path traversal in fileName** | Send `../../../etc/passwd` as fileName | Sanitized to `______etc_passwd`; stored safely in bucket |

---

## 11. File Manifest

After full implementation, the following files will be created or modified:

| Action | File Path | Purpose |
|---|---|---|
| ✨ Create | `src/lib/crypto/storage-encryption.ts` | AES-256-GCM encrypt/decrypt utility |
| ✨ Create | `src/lib/s3/client-factory.ts` | Multi-provider S3Client factory |
| ✨ Create | `src/app/api/vault/upload-request/route.ts` | Presigned URL generation + fallback |
| ✨ Create | `src/app/api/vault/storage-provider/route.ts` | CRUD for storage providers |
| ✨ Create | `src/app/api/vault/test-connection/route.ts` | Bucket connectivity validation |
| ✨ Create | `src/components/settings/StorageProviderForm.tsx` | BYOS config form + CORS instructions |
| ✨ Create | `scripts/rotate-encryption-key.ts` | Encryption key rotation script |
| ✨ Create | `supabase/migrations/20260522_create_storage_providers.sql` | Storage providers table |
| ✨ Create | `supabase/migrations/20260522_alter_vault_files_add_provider.sql` | Vault files FK column |
| ✏️ Modify | `src/components/vault/VaultUI.tsx` | Integrate BYOS upload/download/delete flow |
| ✏️ Modify | `src/components/settings/SettingsUI.tsx` | Add Storage Provider section |
| ✏️ Modify | `.env.local` | Add `STORAGE_ENCRYPTION_KEY` |

---

> [!TIP]
> **Recommended implementation order:** Schema migrations → Encryption utility → S3 client factory → API routes (test-connection → storage-provider → upload-request) → Client-side upload modification → Settings UI → E2E testing. Each layer builds on the previous one.
