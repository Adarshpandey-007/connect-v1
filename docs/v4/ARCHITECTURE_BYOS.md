# Architecture: Bring Your Own Storage (BYOS)

## 1. Concept Overview
The BYOS architecture allows users to provide API keys for their own S3-compatible cloud storage (AWS S3, Cloudflare R2, DigitalOcean Spaces, Backblaze). 

To ensure seamless operation regardless of the provider's CORS configuration, the system implements a dual-mode upload pipeline:
1. **Server-Side Proxy Upload (Default/Fallback Bypass):** Routes the upload stream through `/api/vault/upload-proxy` directly to the S3 bucket using the server-side S3 SDK, completely bypassing CORS issues.
2. **Direct Client Upload (Optional):** Can be used when bucket CORS rules are fully configured, allowing direct client-to-bucket uploads via presigned PUT URLs.

---

## 2. Database Schema (PostgreSQL)

We must protect user API keys using encryption at rest.

```sql
-- Enable cryptographic extensions
CREATE EXTENSION IF NOT EXISTS pgsodium; -- or pgcrypto

-- The Storage Providers Table
CREATE TABLE storage_providers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
  provider_type TEXT NOT NULL, -- 'aws', 'cloudflare_r2', 'custom_s3'
  bucket_name TEXT NOT NULL,
  region TEXT,
  endpoint_url TEXT,
  access_key_id TEXT NOT NULL,
  -- Encrypted Secret Key (Using pgsodium/pgcrypto)
  secret_key_encrypted BYTEA NOT NULL,
  is_active BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Update Vault Files Table
ALTER TABLE vault_files 
ADD COLUMN storage_provider_id UUID REFERENCES storage_providers(id) NULL;
```

---

## 3. The Server-Side Proxy Upload Flow (Default)

To eliminate browser CORS preflight limitations (specifically on Backblaze B2 and similar S3 providers), uploads go through our secure server-side proxy:

1. **Client Intention:** User selects a file. The browser calculates the SHA-256 hash and requests metadata/key from `/api/vault/upload-request`.
2. **Backend Authentication:** Next.js confirms the user's session and retrieves their active storage provider metadata.
3. **Form Upload:** The React client uploads the file as a `FormData` multipart body to `/api/vault/upload-proxy`.
4. **Decryption & Streaming:** Next.js decrypts the user's secret access key in server memory, instantiates the S3 client, and streams the file buffer directly to the provider bucket via `PutObjectCommand`.
5. **Metadata Insertion:** Upon success, the client inserts the file record into the `vault_files` table, linking the `storage_provider_id` and the client-calculated SHA-256 hash.

---

## 4. Secure File Preview & Streaming System

Because files are stored in private buckets (both BYOS and default Supabase Storage), they cannot be accessed via static public URLs. 

Instead of generating slow, short-lived signed URLs for every file on every page load (which degrades performance and fails after expiration), the system uses a **secure streaming preview route**:

1. **Route Endpoint:** `/api/vault/preview?fileId=[id]`
2. **Permission Check:** The backend retrieves the user session and validates that the caller has access to the vault containing the file.
3. **S3/Supabase Retrieval:**
   - For BYOS files: Next.js decrypts the active bucket credentials, fetches the file stream from S3, and streams it back.
   - For default Supabase storage: Downloads the file block using the Supabase Server Client.
4. **Caching & Delivery:** The response is delivered with the exact MIME type (e.g., `image/png`) and optimal browser caching headers (`public, max-age=3600`), enabling fast, beautiful direct image previews and animations (`group-hover:scale-110`) in the Grid gallery.

---

## 5. Security Considerations
- **No Keys in Browser:** The React client **never** handles or sees the S3 Secret Key.
- **Ephemeral Access:** In-memory credentials are discarded immediately after request completion.
- **Zero-Trust Validation:** The server re-validates the user session and vault access permissions on every upload, download, and preview request.
- **No CORS Dependency:** The server-side upload proxy bypasses the need for complex, manual CORS setups on custom user buckets, guaranteeing 100% success rate on upload actions.