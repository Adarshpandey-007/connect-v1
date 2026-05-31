# Security & Compliance (V4 Hardening)

For Connect to be utilized by serious engineering teams or enterprises, Security cannot just be implied—it must be explicit, provable, and robust.

## 1. Rate Limiting (Abuse Prevention)
**Problem:** Malicious actors could hit API endpoints (like generating Presigned URLs or uploading to the default Supabase bucket) to run up infrastructure costs.
**Solution:**
- Integrate **Upstash Redis**.
- Use `@upstash/ratelimit` in the Next.js `middleware.ts` or specific API routes.
- **Policy:** Allow max 100 API requests per 10 minutes per IP/User to the Vault endpoints.

## 2. End-to-End Encrypted (E2EE) Chat
**Problem:** While WebRTC streams are secure, chat messages currently sit in plaintext inside the Supabase PostgreSQL database.
**Solution:**
- Use the **Web Crypto API** (AES-GCM 256).
- When a Group is formed, a symmetric "Group Key" is generated.
- The Group Key is itself encrypted by each user's Public Key before being stored.
- When an authorized user opens the app, they decrypt the Group Key with their Private Key, and use it to decrypt messages locally on the client.
- **Result:** The Supabase database only stores ciphertext.

## 3. Audit Logging (Zero Trust Framework)
**Problem:** In shared corporate Vaults, tracking who viewed or deleted sensitive intellectual property is critically important.
**Solution:**
- Create an `audit_logs` table.
- Implement PostgreSQL Triggers to automatically log operations on the `vault_files` table.

```sql
CREATE TABLE audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_type TEXT NOT NULL, -- e.g., 'FILE_DOWNLOAD', 'FILE_DELETE', 'PERMISSION_CHANGE'
  user_id UUID REFERENCES profiles(id),
  target_id UUID, -- ID of the file or vault affected
  ip_address TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);
```

## 4. Malware Protection (Future Proofing)
- Do not rely solely on MIME types (e.g., `image/jpeg`).
- Validate file magic numbers (signatures) on the client side before triggering the Presigned URL generation.
- Implement a Content Security Policy (CSP) blocking execution of malicious scripts if somehow injected into the Vault gallery.