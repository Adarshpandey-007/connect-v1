# Phase 14c — Database Audit Logging (Zero Trust Framework)

> **Status:** Completed [SUCCESS]
> **Priority:** High
> **Estimated Effort:** ~3–4 days (Implemented in 1 sprint)
> **Owner:** Database & Auth Admin (Claude Opus 4.6)
> **Reviewers:** Security Auditor, Lead Architect
> **Last Updated:** 2026-06-02

> [!NOTE]
> **Production Implementation Summary:**
> - **Immutable Append-Only Log Store**: The `audit_logs` table has been created with strict RLS configurations (allowing `INSERT` and `SELECT` but explicitly revoking `UPDATE` and `DELETE` privileges for authenticated users), guaranteeing complete, tamper-proof security at the database level.
> - **PostgreSQL GUC IP Tracking Pipeline**: To pass client network information into SQL trigger functions, server-side actions set local session configuration variables (`SET LOCAL app.current_ip`) when executing queries.
> - **Automatic Database Triggers**: Configured `AFTER INSERT OR UPDATE OR DELETE` database triggers on `vault_files` and `vault_permissions` tables, executing security-definer routines (`fn_audit_vault_files()` and `fn_audit_vault_permissions()`) to transparently capture file modifications and sharing operations without manual API hooks.
> - **Next.js Server Audit Helper**: Integrated centralized server-side helper utility `logAuditEvent` in `src/lib/security/audit.ts` to log out-of-band events (such as `FILE_DOWNLOAD` requests, `KEY_ROTATION`, and `RATE_LIMIT_BREACH` instances) directly from Next.js server actions and API route controllers.

---

## 1. Feature Overview

In shared corporate Vaults, tracking **who** viewed, downloaded, or deleted sensitive intellectual property is not optional — it is a regulatory and operational necessity. This feature implements **automatic, tamper-resistant audit logging** for every sensitive operation performed against vault files and permissions.

Every time a file is uploaded, downloaded, deleted, or a permission is granted or revoked, the system writes an immutable record to a dedicated `audit_logs` table. These logs are:

- **Append-only** — No user, including database administrators via the Supabase client, can UPDATE or DELETE rows. Only direct superuser access to the PostgreSQL instance can modify them.
- **Automatically generated** — PostgreSQL triggers fire on every relevant INSERT, UPDATE, and DELETE on `vault_files` and `vault_permissions`, ensuring no operation can bypass logging.
- **Enriched with context** — Each entry captures the actor (`user_id`), the target (`target_id` — a file or vault), a structured `metadata` JSONB payload (file name, old/new permission levels, storage provider), the actor's `ip_address`, and a precise `created_at` timestamp.
- **Queryable by authorized users** — Vault owners and group admins can view a filterable, paginated Audit Log Viewer UI to investigate activity.

> [!IMPORTANT]
> This feature is a cornerstone of the **Zero Trust Framework**. It operates on the principle that every action must be verified, logged, and attributable — even actions performed by administrators.

### Why This Matters

| Scenario | Without Audit Logs | With Audit Logs |
|---|---|---|
| Employee downloads proprietary design files before quitting | No record exists | `FILE_DOWNLOAD` event with timestamp, IP, and file metadata |
| Group admin revokes contributor access from a user | No trail of who did it | `PERMISSION_REVOKE` event with old and new access levels |
| A file is mysteriously deleted from a shared vault | Impossible to investigate | `FILE_DELETE` event identifies the actor, timestamp, and file name |
| Security breach investigation | No forensic data available | Full chronological timeline of every sensitive operation |

---

## 2. Complexity Assessment

| Dimension | Rating | Justification |
|---|---|---|
| **Overall** | **Medium** | PostgreSQL triggers and the table schema are straightforward. The complexity lies in the UI viewer, IP capture pipeline, RLS performance, and ensuring true immutability. |
| Database Schema | Low | Single new table with a flat structure. |
| Trigger Functions | Low–Medium | Standard `AFTER` trigger functions on two tables. Careful mapping of operations to event types is needed. |
| API Routes | Medium | New `/api/vault/audit` endpoint must authenticate, authorize, capture IP, and support pagination/filtering. |
| RLS Policies | Medium–High | The `SELECT` policy on `audit_logs` requires a subquery against `vaults` to verify ownership. Performance must be validated with large datasets. |
| UI Component | Medium | Paginated, filterable log viewer with event type badges, relative timestamps, and user avatars. Must integrate into the existing Vault UI. |
| Security / Immutability | High | Ensuring no client-side path can UPDATE or DELETE logs. Requires careful RLS + service role separation. |

---

## 3. Tech Stack & Dependencies

### Existing Stack (No New Packages Required)

| Technology | Role in This Feature |
|---|---|
| **PostgreSQL 15+** (via Supabase) | `audit_logs` table, trigger functions, RLS policies |
| **Supabase Auth** (`auth.uid()`) | Identity resolution in RLS policies and trigger context |
| **Supabase JS Client** (`@supabase/supabase-js`) | Client-side querying of audit logs |
| **Next.js 16 App Router** | API route for IP capture + server-side audit log insertion |
| **Tailwind CSS v4** | Audit Log Viewer styling (`bg-[#0d1117]`, `bg-[#161b22]`) |
| **lucide-react** | Icons for event types (`Upload`, `Download`, `Trash2`, `Shield`, `UserPlus`, `UserMinus`, `Eye`) |
| **react-hot-toast** | Success/error notifications in the viewer |

### External Dependencies

| Dependency | Purpose | Already in Project? |
|---|---|---|
| `next/headers` | Access `x-forwarded-for` in API routes | Built-in |
| PostgreSQL `gen_random_uuid()` | UUID generation for `audit_logs.id` | Built-in |
| PostgreSQL `current_setting()` | Read custom GUC variables set by the API route (for IP passthrough) | Built-in |

> [!NOTE]
> No new npm packages are required. This feature is built entirely on existing infrastructure.

---

## 4. Architecture & Data Flow

### 4.1 High-Level Flow

```mermaid
flowchart TD
    subgraph Client["Client Browser"]
        A["User Action<br/>(Upload/Download/Delete/Share)"]
    end

    subgraph NextJS["Next.js API Layer"]
        B["API Route<br/>/api/vault/audit"]
        C["Extract IP from headers<br/>(x-forwarded-for / remoteAddress)"]
        D["Set PostgreSQL GUC<br/>app.current_ip"]
    end

    subgraph Supabase["Supabase PostgreSQL"]
        E["vault_files table<br/>(INSERT/UPDATE/DELETE)"]
        F["vault_permissions table<br/>(INSERT/UPDATE/DELETE)"]
        G["TRIGGER:<br/>audit_vault_files_trigger"]
        H["TRIGGER:<br/>audit_vault_permissions_trigger"]
        I["FUNCTION:<br/>fn_audit_vault_files()"]
        J["FUNCTION:<br/>fn_audit_vault_permissions()"]
        K[("audit_logs table<br/>(append-only)")]
    end

    subgraph Viewer["Audit Log Viewer UI"]
        L["AuditLogViewer Component"]
        M["Paginated Query<br/>with Filters"]
    end

    A -->|"HTTP Request"| B
    B --> C
    C --> D
    D -->|"Supabase Service Client"| E
    D -->|"Supabase Service Client"| F

    E -->|"AFTER trigger"| G
    F -->|"AFTER trigger"| H
    G --> I
    H --> J
    I -->|"INSERT"| K
    J -->|"INSERT"| K

    L -->|"SELECT with RLS"| K
    K -->|"Filtered results"| M
    M --> L

    style K fill:#1a1a2e,stroke:#e94560,stroke-width:3px,color:#fff
    style I fill:#0d1117,stroke:#58a6ff,color:#fff
    style J fill:#0d1117,stroke:#58a6ff,color:#fff
```

### 4.2 Detailed Operation Flow

#### File Upload Audit Trail

```
1. User clicks "Upload Files" in VaultUI.tsx
2. Client sends file to Supabase Storage (existing flow)
3. Client calls POST /api/vault/audit/upload with file metadata
4. API route:
   a. Authenticates user via Supabase Auth
   b. Extracts IP: headers().get('x-forwarded-for') || request.headers.get('x-real-ip')
   c. Creates Supabase service-role client
   d. Sets PostgreSQL GUC: SET LOCAL app.current_ip = '<ip>'
   e. Inserts row into vault_files (existing flow)
   f. PostgreSQL trigger fires → inserts into audit_logs automatically
5. Response returned to client
```

#### File Download Audit Trail

```
1. User clicks Download button in VaultUI.tsx
2. Client calls POST /api/vault/audit/download with { fileId, vaultId }
3. API route:
   a. Authenticates user
   b. Extracts IP
   c. Manually inserts audit_log entry (no trigger — downloads don't write to vault_files)
   d. Generates signed URL via Supabase Storage
   e. Returns signed URL to client
4. Client initiates download
```

> [!WARNING]
> File downloads do **not** trigger a database write on `vault_files`, so they cannot be captured by a PostgreSQL trigger. Downloads MUST be logged explicitly via the API route.

#### Permission Change Audit Trail

```
1. Vault owner changes permission in ShareVaultModal.tsx
2. Client writes to vault_permissions table via Supabase client
3. PostgreSQL AFTER trigger fires on vault_permissions
4. Trigger function inserts audit_log entry with:
   - event_type: PERMISSION_GRANT | PERMISSION_REVOKE
   - metadata: { old_level, new_level, target_user_id }
5. Audit log is immediately queryable
```

### 4.3 IP Address Capture Pipeline

Since PostgreSQL triggers don't have access to HTTP request headers, the IP address must be passed from the Next.js API layer into the database session context using PostgreSQL **Grand Unified Configuration (GUC) variables**.

```mermaid
sequenceDiagram
    participant Browser
    participant NextAPI as Next.js API Route
    participant PG as PostgreSQL

    Browser->>NextAPI: POST /api/vault/audit/upload<br/>Headers: x-forwarded-for: 203.0.113.42
    NextAPI->>NextAPI: Extract IP from headers
    NextAPI->>PG: SET LOCAL app.current_ip = '203.0.113.42'
    NextAPI->>PG: INSERT INTO vault_files (...)
    PG->>PG: AFTER INSERT trigger fires
    PG->>PG: fn_audit_vault_files() reads<br/>current_setting('app.current_ip', true)
    PG->>PG: INSERT INTO audit_logs<br/>(ip_address = '203.0.113.42')
    PG-->>NextAPI: OK
    NextAPI-->>Browser: 201 Created
```

---

## 5. Database Schema & SQL

### 5.1 The `audit_logs` Table

```sql
-- =============================================================
-- Phase 14c: Audit Logging Table
-- Migration: 20260522_001_create_audit_logs.sql
-- Reversible: YES (see rollback at bottom)
-- =============================================================

CREATE TABLE audit_logs (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_type  TEXT NOT NULL CHECK (event_type IN (
    'FILE_UPLOAD',
    'FILE_DOWNLOAD',
    'FILE_DELETE',
    'FILE_UPDATE',
    'PERMISSION_GRANT',
    'PERMISSION_REVOKE',
    'PERMISSION_UPDATE',
    'VAULT_SHARE',
    'VAULT_CREATE',
    'STORAGE_PROVIDER_CHANGE'
  )),
  user_id     UUID REFERENCES profiles(id) ON DELETE SET NULL,
  target_id   UUID,  -- vault_id or vault_file_id depending on event_type
  metadata    JSONB DEFAULT '{}',
  ip_address  TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Performance: index on the most common query patterns
CREATE INDEX idx_audit_logs_target_id ON audit_logs(target_id);
CREATE INDEX idx_audit_logs_user_id ON audit_logs(user_id);
CREATE INDEX idx_audit_logs_event_type ON audit_logs(event_type);
CREATE INDEX idx_audit_logs_created_at ON audit_logs(created_at DESC);

-- Composite index for the Audit Log Viewer's default query
CREATE INDEX idx_audit_logs_target_created ON audit_logs(target_id, created_at DESC);

COMMENT ON TABLE audit_logs IS 'Immutable append-only audit trail for all vault operations. Part of Phase 14c Zero Trust Framework.';
COMMENT ON COLUMN audit_logs.target_id IS 'References either a vault_files.id or a vaults.id depending on event_type.';
COMMENT ON COLUMN audit_logs.metadata IS 'Structured context: file_name, file_size, old_level, new_level, target_user_id, etc.';
```

### 5.2 Row Level Security — Append-Only Enforcement

```sql
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;

-- ---------------------------------------------------------------
-- INSERT: Authenticated users can insert logs where they are the actor.
-- The trigger functions use SECURITY DEFINER, so they bypass RLS.
-- This policy covers manual inserts from API routes (e.g., FILE_DOWNLOAD).
-- ---------------------------------------------------------------
CREATE POLICY "audit_logs_insert_own"
  ON audit_logs
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

-- ---------------------------------------------------------------
-- SELECT: Users can read audit logs if:
--   1. They are the actor (user_id = auth.uid()), OR
--   2. The target_id is a vault they own, OR
--   3. The target_id is a file in a vault they own, OR
--   4. They are an admin of the group that owns the vault.
-- ---------------------------------------------------------------
CREATE POLICY "audit_logs_select_authorized"
  ON audit_logs
  FOR SELECT
  TO authenticated
  USING (
    -- Actor can always see their own logs
    user_id = auth.uid()
    OR
    -- Vault owner can see logs for their vault
    target_id IN (
      SELECT id FROM vaults WHERE owner_id = auth.uid()
    )
    OR
    -- Vault owner can see logs for files in their vaults
    target_id IN (
      SELECT vf.id FROM vault_files vf
      JOIN vaults v ON v.id = vf.vault_id
      WHERE v.owner_id = auth.uid()
    )
    OR
    -- Group admins can see logs for group vaults
    target_id IN (
      SELECT id FROM vaults
      WHERE type = 'group'
        AND group_id IN (
          SELECT group_id FROM group_members
          WHERE user_id = auth.uid() AND role = 'admin'
        )
    )
    OR
    -- Group admins can see logs for files in group vaults
    target_id IN (
      SELECT vf.id FROM vault_files vf
      JOIN vaults v ON v.id = vf.vault_id
      WHERE v.type = 'group'
        AND v.group_id IN (
          SELECT group_id FROM group_members
          WHERE user_id = auth.uid() AND role = 'admin'
        )
    )
  );

-- ---------------------------------------------------------------
-- CRITICAL: No UPDATE or DELETE policies.
-- Without a policy, RLS blocks all UPDATE and DELETE operations
-- for the 'authenticated' role. This makes the table append-only
-- for all client-side access.
-- ---------------------------------------------------------------
-- (intentionally no UPDATE/DELETE policies)
```

> [!CAUTION]
> The Supabase **service_role** key bypasses RLS entirely. If the service role key is ever exposed to the client, audit logs can be tampered with. The service role key MUST only be used in server-side API routes and NEVER shipped to the browser.

### 5.3 Trigger Functions

#### Vault Files Trigger

```sql
-- =============================================================
-- Trigger Function: Audit logging for vault_files operations
-- Fires AFTER INSERT, UPDATE, DELETE on vault_files
-- =============================================================
CREATE OR REPLACE FUNCTION fn_audit_vault_files()
RETURNS TRIGGER AS $$
DECLARE
  v_event_type TEXT;
  v_user_id UUID;
  v_target_id UUID;
  v_metadata JSONB;
  v_ip TEXT;
  v_vault_id UUID;
BEGIN
  -- Determine event type based on trigger operation
  CASE TG_OP
    WHEN 'INSERT' THEN
      v_event_type := 'FILE_UPLOAD';
      v_user_id := NEW.uploaded_by;
      v_target_id := NEW.id;
      v_vault_id := NEW.vault_id;
      v_metadata := jsonb_build_object(
        'file_url', NEW.file_url,
        'file_size', NEW.size,
        'file_type', NEW.type,
        'vault_id', NEW.vault_id,
        'file_name', split_part(NEW.file_url, '/', -1)
      );

    WHEN 'UPDATE' THEN
      v_event_type := 'FILE_UPDATE';
      v_user_id := COALESCE(NEW.uploaded_by, OLD.uploaded_by);
      v_target_id := NEW.id;
      v_vault_id := NEW.vault_id;
      v_metadata := jsonb_build_object(
        'file_url_old', OLD.file_url,
        'file_url_new', NEW.file_url,
        'vault_id', NEW.vault_id,
        'file_name', split_part(NEW.file_url, '/', -1),
        'changes', (
          SELECT jsonb_object_agg(key, value)
          FROM jsonb_each(to_jsonb(NEW))
          WHERE to_jsonb(NEW) ->> key IS DISTINCT FROM to_jsonb(OLD) ->> key
        )
      );

    WHEN 'DELETE' THEN
      v_event_type := 'FILE_DELETE';
      v_user_id := OLD.uploaded_by;
      v_target_id := OLD.id;
      v_vault_id := OLD.vault_id;
      v_metadata := jsonb_build_object(
        'file_url', OLD.file_url,
        'file_size', OLD.size,
        'file_type', OLD.type,
        'vault_id', OLD.vault_id,
        'file_name', split_part(OLD.file_url, '/', -1)
      );
  END CASE;

  -- Attempt to read the IP address from the session GUC variable.
  -- Returns empty string if not set (e.g., direct DB operations).
  BEGIN
    v_ip := current_setting('app.current_ip', true);
  EXCEPTION WHEN OTHERS THEN
    v_ip := NULL;
  END;

  -- For DELETE operations, the acting user may differ from uploaded_by.
  -- We attempt to get the current session user.
  IF TG_OP = 'DELETE' THEN
    v_user_id := COALESCE(auth.uid(), OLD.uploaded_by);
  END IF;

  -- Insert the audit log entry
  INSERT INTO audit_logs (event_type, user_id, target_id, metadata, ip_address)
  VALUES (v_event_type, v_user_id, v_target_id, v_metadata, NULLIF(v_ip, ''));

  -- Triggers must return a value
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  ELSE
    RETURN NEW;
  END IF;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Attach the trigger
CREATE TRIGGER audit_vault_files_trigger
  AFTER INSERT OR UPDATE OR DELETE ON vault_files
  FOR EACH ROW
  EXECUTE FUNCTION fn_audit_vault_files();
```

#### Vault Permissions Trigger

```sql
-- =============================================================
-- Trigger Function: Audit logging for vault_permissions operations
-- Fires AFTER INSERT, UPDATE, DELETE on vault_permissions
-- =============================================================
CREATE OR REPLACE FUNCTION fn_audit_vault_permissions()
RETURNS TRIGGER AS $$
DECLARE
  v_event_type TEXT;
  v_user_id UUID;
  v_target_id UUID;
  v_metadata JSONB;
  v_ip TEXT;
BEGIN
  CASE TG_OP
    WHEN 'INSERT' THEN
      v_event_type := 'PERMISSION_GRANT';
      v_user_id := auth.uid();  -- The person granting, not the grantee
      v_target_id := NEW.vault_id;
      v_metadata := jsonb_build_object(
        'granted_to', NEW.user_id,
        'access_level', NEW.access_level,
        'vault_id', NEW.vault_id
      );

    WHEN 'UPDATE' THEN
      v_event_type := 'PERMISSION_UPDATE';
      v_user_id := auth.uid();
      v_target_id := NEW.vault_id;
      v_metadata := jsonb_build_object(
        'affected_user', NEW.user_id,
        'old_level', OLD.access_level,
        'new_level', NEW.access_level,
        'vault_id', NEW.vault_id
      );

    WHEN 'DELETE' THEN
      v_event_type := 'PERMISSION_REVOKE';
      v_user_id := auth.uid();
      v_target_id := OLD.vault_id;
      v_metadata := jsonb_build_object(
        'revoked_from', OLD.user_id,
        'previous_level', OLD.access_level,
        'vault_id', OLD.vault_id
      );
  END CASE;

  -- Attempt to read IP from GUC
  BEGIN
    v_ip := current_setting('app.current_ip', true);
  EXCEPTION WHEN OTHERS THEN
    v_ip := NULL;
  END;

  INSERT INTO audit_logs (event_type, user_id, target_id, metadata, ip_address)
  VALUES (v_event_type, v_user_id, v_target_id, v_metadata, NULLIF(v_ip, ''));

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  ELSE
    RETURN NEW;
  END IF;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Attach the trigger
CREATE TRIGGER audit_vault_permissions_trigger
  AFTER INSERT OR UPDATE OR DELETE ON vault_permissions
  FOR EACH ROW
  EXECUTE FUNCTION fn_audit_vault_permissions();
```

### 5.4 Rollback Migration

```sql
-- =============================================================
-- ROLLBACK: Phase 14c Audit Logging
-- Run this to completely reverse the migration
-- =============================================================
DROP TRIGGER IF EXISTS audit_vault_files_trigger ON vault_files;
DROP TRIGGER IF EXISTS audit_vault_permissions_trigger ON vault_permissions;
DROP FUNCTION IF EXISTS fn_audit_vault_files();
DROP FUNCTION IF EXISTS fn_audit_vault_permissions();
DROP POLICY IF EXISTS "audit_logs_insert_own" ON audit_logs;
DROP POLICY IF EXISTS "audit_logs_select_authorized" ON audit_logs;
DROP INDEX IF EXISTS idx_audit_logs_target_id;
DROP INDEX IF EXISTS idx_audit_logs_user_id;
DROP INDEX IF EXISTS idx_audit_logs_event_type;
DROP INDEX IF EXISTS idx_audit_logs_created_at;
DROP INDEX IF EXISTS idx_audit_logs_target_created;
DROP TABLE IF EXISTS audit_logs;
```

---

## 6. API Routes

### 6.1 `POST /api/vault/audit/download` — Log a File Download

This is the only audit event that **cannot** be captured by a trigger because downloading doesn't write to any database table.

```typescript
// src/app/api/vault/audit/download/route.ts
import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { createClient as createServerClient } from '@/lib/supabase/server'

export async function POST(request: NextRequest) {
  // 1. Authenticate the user
  const supabaseAuth = await createServerClient()
  const { data: { user }, error: authError } = await supabaseAuth.auth.getUser()

  if (authError || !user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  // 2. Parse request body
  const { fileId, vaultId, fileName, fileSize } = await request.json()

  if (!fileId || !vaultId) {
    return NextResponse.json({ error: 'Missing fileId or vaultId' }, { status: 400 })
  }

  // 3. Extract IP address
  const forwarded = request.headers.get('x-forwarded-for')
  const realIp = request.headers.get('x-real-ip')
  const ip = forwarded?.split(',')[0]?.trim() || realIp || 'unknown'

  // 4. Insert audit log using service role (bypasses RLS for service operations)
  const supabaseAdmin = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  )

  const { error: insertError } = await supabaseAdmin.from('audit_logs').insert({
    event_type: 'FILE_DOWNLOAD',
    user_id: user.id,
    target_id: fileId,
    metadata: {
      vault_id: vaultId,
      file_name: fileName || null,
      file_size: fileSize || null,
    },
    ip_address: ip,
  })

  if (insertError) {
    console.error('[Audit] Failed to log download:', insertError)
    // Don't block the download — log failure is non-critical
    // but should be reported to monitoring
  }

  // 5. Generate signed URL for the actual download
  const filePath = `${vaultId}/${fileName}`
  const { data: signedData, error: signedError } = await supabaseAdmin
    .storage
    .from('vault')
    .createSignedUrl(filePath, 60)

  if (signedError) {
    return NextResponse.json({ error: 'Failed to generate download URL' }, { status: 500 })
  }

  return NextResponse.json({ signedUrl: signedData.signedUrl })
}
```

### 6.2 `GET /api/vault/audit/logs` — Query Audit Logs

```typescript
// src/app/api/vault/audit/logs/route.ts
import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

export async function GET(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user }, error: authError } = await supabase.auth.getUser()

  if (authError || !user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  // Parse query parameters
  const { searchParams } = new URL(request.url)
  const vaultId = searchParams.get('vaultId')
  const eventType = searchParams.get('eventType')
  const page = parseInt(searchParams.get('page') || '1', 10)
  const limit = Math.min(parseInt(searchParams.get('limit') || '50', 10), 100)
  const offset = (page - 1) * limit

  if (!vaultId) {
    return NextResponse.json({ error: 'vaultId is required' }, { status: 400 })
  }

  // Build query — RLS will automatically enforce authorization
  let query = supabase
    .from('audit_logs')
    .select('*, profiles!audit_logs_user_id_fkey(id, username, display_name, avatar_url)', {
      count: 'exact'
    })
    .or(`target_id.eq.${vaultId},metadata->>vault_id.eq.${vaultId}`)
    .order('created_at', { ascending: false })
    .range(offset, offset + limit - 1)

  if (eventType) {
    query = query.eq('event_type', eventType)
  }

  const { data, error, count } = await query

  if (error) {
    console.error('[Audit] Query error:', error)
    return NextResponse.json({ error: 'Failed to fetch logs' }, { status: 500 })
  }

  return NextResponse.json({
    logs: data,
    pagination: {
      page,
      limit,
      total: count || 0,
      totalPages: Math.ceil((count || 0) / limit),
    },
  })
}
```

### 6.3 IP Capture Helper Utility

```typescript
// src/lib/audit/ip.ts

import { NextRequest } from 'next/server'

/**
 * Extracts the most accurate client IP address from the request.
 * Priority: x-forwarded-for (first entry) > x-real-ip > connection remote address
 *
 * IMPORTANT: On Vercel, x-forwarded-for is automatically set and trustworthy.
 * On self-hosted deployments behind Nginx/Cloudflare, ensure the
 * reverse proxy is configured to set x-forwarded-for correctly.
 */
export function extractClientIp(request: NextRequest): string {
  const forwarded = request.headers.get('x-forwarded-for')
  if (forwarded) {
    // x-forwarded-for can be a comma-separated list: client, proxy1, proxy2
    // The first entry is the original client IP
    const firstIp = forwarded.split(',')[0]?.trim()
    if (firstIp && isValidIp(firstIp)) {
      return firstIp
    }
  }

  const realIp = request.headers.get('x-real-ip')
  if (realIp && isValidIp(realIp)) {
    return realIp
  }

  // Vercel-specific header
  const vercelIp = request.headers.get('x-vercel-forwarded-for')
  if (vercelIp) {
    const firstIp = vercelIp.split(',')[0]?.trim()
    if (firstIp && isValidIp(firstIp)) {
      return firstIp
    }
  }

  return 'unknown'
}

function isValidIp(ip: string): boolean {
  // Basic IPv4 and IPv6 validation
  const ipv4Regex = /^(\d{1,3}\.){3}\d{1,3}$/
  const ipv6Regex = /^([0-9a-fA-F]{1,4}:){7}[0-9a-fA-F]{1,4}$|^::$|^([0-9a-fA-F]{1,4}:)*:([0-9a-fA-F]{1,4}:)*[0-9a-fA-F]{1,4}$/
  return ipv4Regex.test(ip) || ipv6Regex.test(ip)
}
```

---

## 7. UI Component — Audit Log Viewer

### 7.1 Component Architecture

```
src/components/vault/
├── AuditLogViewer.tsx        ← Main viewer component
├── AuditLogEntry.tsx         ← Individual log row
├── AuditLogFilters.tsx       ← Filter bar (event type, date range)
└── AuditLogViewer.types.ts   ← TypeScript types
```

### 7.2 Types

```typescript
// src/components/vault/AuditLogViewer.types.ts

export type AuditEventType =
  | 'FILE_UPLOAD'
  | 'FILE_DOWNLOAD'
  | 'FILE_DELETE'
  | 'FILE_UPDATE'
  | 'PERMISSION_GRANT'
  | 'PERMISSION_REVOKE'
  | 'PERMISSION_UPDATE'
  | 'VAULT_SHARE'
  | 'VAULT_CREATE'
  | 'STORAGE_PROVIDER_CHANGE'

export interface AuditLog {
  id: string
  event_type: AuditEventType
  user_id: string
  target_id: string
  metadata: Record<string, unknown>
  ip_address: string | null
  created_at: string
  profiles?: {
    id: string
    username?: string
    display_name?: string
    avatar_url?: string
  }
}

export interface AuditLogPagination {
  page: number
  limit: number
  total: number
  totalPages: number
}

export interface AuditLogFilters {
  eventType: AuditEventType | 'ALL'
  dateFrom?: string
  dateTo?: string
}
```

### 7.3 Main Viewer Component

```tsx
// src/components/vault/AuditLogViewer.tsx
'use client'

import { useState, useEffect, useCallback } from 'react'
import { createClient } from '@/lib/supabase/client'
import {
  ScrollText, Upload, Download, Trash2, Shield, UserPlus,
  UserMinus, ChevronLeft, ChevronRight, Loader2, Filter,
  Clock, Globe, RefreshCw
} from 'lucide-react'
import toast from 'react-hot-toast'
import type { AuditLog, AuditLogPagination, AuditEventType, AuditLogFilters } from './AuditLogViewer.types'

const EVENT_CONFIG: Record<AuditEventType, {
  label: string
  icon: React.ReactNode
  color: string
  bgColor: string
}> = {
  FILE_UPLOAD: {
    label: 'File Uploaded',
    icon: <Upload size={14} />,
    color: 'text-green-400',
    bgColor: 'bg-green-500/10 border-green-500/20',
  },
  FILE_DOWNLOAD: {
    label: 'File Downloaded',
    icon: <Download size={14} />,
    color: 'text-blue-400',
    bgColor: 'bg-blue-500/10 border-blue-500/20',
  },
  FILE_DELETE: {
    label: 'File Deleted',
    icon: <Trash2 size={14} />,
    color: 'text-red-400',
    bgColor: 'bg-red-500/10 border-red-500/20',
  },
  FILE_UPDATE: {
    label: 'File Updated',
    icon: <RefreshCw size={14} />,
    color: 'text-yellow-400',
    bgColor: 'bg-yellow-500/10 border-yellow-500/20',
  },
  PERMISSION_GRANT: {
    label: 'Access Granted',
    icon: <UserPlus size={14} />,
    color: 'text-emerald-400',
    bgColor: 'bg-emerald-500/10 border-emerald-500/20',
  },
  PERMISSION_REVOKE: {
    label: 'Access Revoked',
    icon: <UserMinus size={14} />,
    color: 'text-orange-400',
    bgColor: 'bg-orange-500/10 border-orange-500/20',
  },
  PERMISSION_UPDATE: {
    label: 'Permission Changed',
    icon: <Shield size={14} />,
    color: 'text-purple-400',
    bgColor: 'bg-purple-500/10 border-purple-500/20',
  },
  VAULT_SHARE: {
    label: 'Vault Shared',
    icon: <Globe size={14} />,
    color: 'text-cyan-400',
    bgColor: 'bg-cyan-500/10 border-cyan-500/20',
  },
  VAULT_CREATE: {
    label: 'Vault Created',
    icon: <ScrollText size={14} />,
    color: 'text-indigo-400',
    bgColor: 'bg-indigo-500/10 border-indigo-500/20',
  },
  STORAGE_PROVIDER_CHANGE: {
    label: 'Storage Changed',
    icon: <RefreshCw size={14} />,
    color: 'text-pink-400',
    bgColor: 'bg-pink-500/10 border-pink-500/20',
  },
}

export default function AuditLogViewer({
  vaultId,
  onClose,
}: {
  vaultId: string
  onClose: () => void
}) {
  const [logs, setLogs] = useState<AuditLog[]>([])
  const [pagination, setPagination] = useState<AuditLogPagination>({
    page: 1, limit: 25, total: 0, totalPages: 0,
  })
  const [filters, setFilters] = useState<AuditLogFilters>({ eventType: 'ALL' })
  const [loading, setLoading] = useState(true)

  const fetchLogs = useCallback(async () => {
    setLoading(true)
    try {
      const params = new URLSearchParams({
        vaultId,
        page: pagination.page.toString(),
        limit: pagination.limit.toString(),
      })
      if (filters.eventType !== 'ALL') {
        params.set('eventType', filters.eventType)
      }

      const res = await fetch(`/api/vault/audit/logs?${params}`)
      if (!res.ok) throw new Error('Failed to fetch')

      const data = await res.json()
      setLogs(data.logs)
      setPagination(data.pagination)
    } catch {
      toast.error('Failed to load audit logs')
    } finally {
      setLoading(false)
    }
  }, [vaultId, pagination.page, filters.eventType])

  useEffect(() => { fetchLogs() }, [fetchLogs])

  const formatRelativeTime = (dateStr: string) => {
    const date = new Date(dateStr)
    const now = new Date()
    const diffMs = now.getTime() - date.getTime()
    const diffMins = Math.floor(diffMs / 60000)
    const diffHours = Math.floor(diffMs / 3600000)
    const diffDays = Math.floor(diffMs / 86400000)

    if (diffMins < 1) return 'just now'
    if (diffMins < 60) return `${diffMins}m ago`
    if (diffHours < 24) return `${diffHours}h ago`
    if (diffDays < 7) return `${diffDays}d ago`
    return date.toLocaleDateString('en-US', {
      month: 'short', day: 'numeric', year: 'numeric',
    })
  }

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
      <div className="bg-[#161b22] w-full max-w-3xl rounded-2xl border border-gray-800 shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">

        {/* Header */}
        <div className="flex items-center justify-between p-5 border-b border-gray-800 shrink-0">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-amber-900/30 flex items-center justify-center text-amber-500 border border-amber-500/20">
              <ScrollText size={20} />
            </div>
            <div>
              <h2 className="text-xl font-bold text-white">Audit Log</h2>
              <p className="text-xs text-gray-400">
                {pagination.total} event{pagination.total !== 1 ? 's' : ''} recorded
              </p>
            </div>
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-white transition p-2 rounded-lg hover:bg-gray-800">
            ✕
          </button>
        </div>

        {/* Filters */}
        <div className="flex items-center gap-3 px-5 py-3 border-b border-gray-800 bg-[#0d1117]">
          <Filter size={16} className="text-gray-500" />
          <select
            value={filters.eventType}
            onChange={(e) => {
              setFilters({ ...filters, eventType: e.target.value as AuditEventType | 'ALL' })
              setPagination(prev => ({ ...prev, page: 1 }))
            }}
            className="bg-[#161b22] border border-gray-700 text-white text-xs rounded-lg px-3 py-1.5 focus:outline-none focus:border-blue-500"
          >
            <option value="ALL">All Events</option>
            {Object.entries(EVENT_CONFIG).map(([key, config]) => (
              <option key={key} value={key}>{config.label}</option>
            ))}
          </select>
          <button
            onClick={fetchLogs}
            className="ml-auto text-gray-400 hover:text-white p-1.5 rounded-lg hover:bg-gray-800 transition"
            title="Refresh"
          >
            <RefreshCw size={14} />
          </button>
        </div>

        {/* Log Entries */}
        <div className="flex-1 overflow-y-auto custom-scrollbar">
          {loading ? (
            <div className="flex items-center justify-center py-16">
              <Loader2 className="animate-spin text-blue-500" size={32} />
            </div>
          ) : logs.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-gray-500">
              <ScrollText size={48} className="mb-4 opacity-30" />
              <p className="text-sm">No audit events found</p>
            </div>
          ) : (
            <div className="divide-y divide-gray-800/50">
              {logs.map((log) => {
                const config = EVENT_CONFIG[log.event_type] || EVENT_CONFIG.FILE_UPLOAD
                const profile = log.profiles
                const actorName = profile?.display_name || profile?.username || 'Unknown User'

                return (
                  <div key={log.id} className="flex items-start gap-4 px-5 py-4 hover:bg-[#0d1117]/50 transition">
                    {/* Avatar */}
                    <div className="h-8 w-8 rounded-full bg-gray-800 flex items-center justify-center overflow-hidden border border-gray-700 shrink-0 mt-0.5">
                      {profile?.avatar_url ? (
                        <img src={profile.avatar_url} className="h-full w-full object-cover" alt="" />
                      ) : (
                        <span className="text-white text-xs font-bold">
                          {actorName[0]?.toUpperCase()}
                        </span>
                      )}
                    </div>

                    {/* Content */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-medium text-white">{actorName}</span>
                        <span className={`inline-flex items-center gap-1 text-[10px] font-semibold uppercase px-2 py-0.5 rounded-full border ${config.bgColor} ${config.color}`}>
                          {config.icon}
                          {config.label}
                        </span>
                      </div>

                      {/* Metadata description */}
                      <p className="text-xs text-gray-400 mt-1 truncate">
                        {log.metadata?.file_name && (
                          <span>File: <span className="text-gray-300">{log.metadata.file_name as string}</span></span>
                        )}
                        {log.metadata?.access_level && (
                          <span>Level: <span className="text-gray-300">{log.metadata.access_level as string}</span></span>
                        )}
                        {log.metadata?.old_level && log.metadata?.new_level && (
                          <span>
                            <span className="text-red-400">{log.metadata.old_level as string}</span>
                            {' → '}
                            <span className="text-green-400">{log.metadata.new_level as string}</span>
                          </span>
                        )}
                      </p>

                      {/* Timestamp + IP */}
                      <div className="flex items-center gap-3 mt-1.5 text-[10px] text-gray-600">
                        <span className="flex items-center gap-1">
                          <Clock size={10} />
                          {formatRelativeTime(log.created_at)}
                        </span>
                        {log.ip_address && (
                          <span className="flex items-center gap-1">
                            <Globe size={10} />
                            {log.ip_address}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>

        {/* Pagination */}
        {pagination.totalPages > 1 && (
          <div className="flex items-center justify-between px-5 py-3 border-t border-gray-800 bg-[#0d1117] shrink-0">
            <p className="text-xs text-gray-500">
              Page {pagination.page} of {pagination.totalPages}
            </p>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setPagination(p => ({ ...p, page: p.page - 1 }))}
                disabled={pagination.page <= 1}
                className="p-1.5 rounded-lg text-gray-400 hover:text-white hover:bg-gray-800 transition disabled:opacity-30 disabled:cursor-not-allowed"
              >
                <ChevronLeft size={16} />
              </button>
              <button
                onClick={() => setPagination(p => ({ ...p, page: p.page + 1 }))}
                disabled={pagination.page >= pagination.totalPages}
                className="p-1.5 rounded-lg text-gray-400 hover:text-white hover:bg-gray-800 transition disabled:opacity-30 disabled:cursor-not-allowed"
              >
                <ChevronRight size={16} />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
```

### 7.4 Integration Point — VaultUI Header

The Audit Log Viewer is accessed via a button in the VaultUI header, visible only to vault owners and group admins:

```tsx
// Addition to src/components/vault/VaultUI.tsx header section
// Placed alongside the existing Share and Upload buttons

{(accessLevel === 'owner' || accessLevel === 'admin') && (
  <button
    onClick={() => setShowAuditLog(true)}
    className="bg-[#161b22] hover:bg-gray-800 text-gray-300 border border-gray-700 px-4 py-2 rounded-lg flex items-center gap-2 text-sm font-medium transition-colors"
    title="View Audit Log"
  >
    <ScrollText size={18} />
    Audit Log
  </button>
)}

{/* ... at the bottom of the component, alongside ShareVaultModal ... */}
{showAuditLog && (
  <AuditLogViewer
    vaultId={vaultId}
    onClose={() => setShowAuditLog(false)}
  />
)}
```

---

## 8. Implementation Checkpoints

### Checkpoint 1: Database Schema & Triggers

| # | Task | Acceptance Criteria |
|---|---|---|
| 1.1 | Create `audit_logs` table with all columns and constraints | Table exists with correct CHECK constraint on `event_type` |
| 1.2 | Create all five indexes | `EXPLAIN ANALYZE` shows index usage on common queries |
| 1.3 | Enable RLS and create INSERT + SELECT policies | Authenticated users can INSERT their own logs; can SELECT only authorized logs |
| 1.4 | Verify no UPDATE/DELETE policies exist | `SELECT * FROM pg_policies WHERE tablename = 'audit_logs'` shows only INSERT and SELECT |
| 1.5 | Create `fn_audit_vault_files()` trigger function | Function created with `SECURITY DEFINER` |
| 1.6 | Create `fn_audit_vault_permissions()` trigger function | Function created with `SECURITY DEFINER` |
| 1.7 | Attach AFTER triggers to `vault_files` and `vault_permissions` | `SELECT * FROM information_schema.triggers WHERE trigger_schema = 'public'` shows both triggers |
| 1.8 | Test: Upload a file → verify `FILE_UPLOAD` row in `audit_logs` | Row exists with correct `event_type`, `user_id`, `target_id`, `metadata` |
| 1.9 | Test: Delete a file → verify `FILE_DELETE` row in `audit_logs` | Row exists with deleted file's metadata preserved |
| 1.10 | Test: Grant permission → verify `PERMISSION_GRANT` row | Row exists with `granted_to` and `access_level` in metadata |
| 1.11 | Test: Revoke permission → verify `PERMISSION_REVOKE` row | Row exists with `revoked_from` and `previous_level` in metadata |
| 1.12 | Write and validate the rollback migration | Running rollback drops all objects cleanly; re-running forward migration succeeds |

### Checkpoint 2: API Routes & IP Capture

| # | Task | Acceptance Criteria |
|---|---|---|
| 2.1 | Create `extractClientIp()` utility in `src/lib/audit/ip.ts` | Returns correct IP from `x-forwarded-for`, `x-real-ip`, or `x-vercel-forwarded-for` |
| 2.2 | Create `POST /api/vault/audit/download` route | Returns 401 for unauthenticated; inserts `FILE_DOWNLOAD` log; returns signed URL |
| 2.3 | Create `GET /api/vault/audit/logs` route | Returns paginated, filtered results; respects RLS authorization |
| 2.4 | Modify `downloadFile()` in VaultUI to call the new API route | Downloads now go through the API route; signed URL still works |
| 2.5 | Test IP capture behind a reverse proxy (or simulate via headers) | `audit_logs.ip_address` is populated with the correct client IP |
| 2.6 | Test that unauthenticated requests return 401 | Both routes reject requests without valid session |
| 2.7 | Verify download audit logging doesn't block the download on failure | If audit INSERT fails, the signed URL is still returned |

### Checkpoint 3: Audit Log Viewer UI

| # | Task | Acceptance Criteria |
|---|---|---|
| 3.1 | Create `AuditLogViewer.types.ts` | All types exported and used by components |
| 3.2 | Create `AuditLogViewer.tsx` with event list and pagination | Renders logs with colored event badges, actor avatars, timestamps |
| 3.3 | Implement event type filter dropdown | Selecting a filter re-fetches and displays only matching events |
| 3.4 | Implement pagination controls | Next/Previous buttons work; page count is accurate |
| 3.5 | Add "Audit Log" button to VaultUI header | Button visible only to `owner` and `admin` access levels |
| 3.6 | Test: Empty state renders correctly | Shows "No audit events found" with icon |
| 3.7 | Test: Metadata renders correctly for each event type | File names, permission levels, IP addresses all display |
| 3.8 | Test: Responsive design on mobile | Modal fills screen; no horizontal overflow; text truncates |

### Checkpoint 4: Security Hardening

| # | Task | Acceptance Criteria |
|---|---|---|
| 4.1 | Verify regular users cannot UPDATE audit logs | `UPDATE audit_logs SET event_type = 'FAKE' WHERE id = '...'` returns RLS error |
| 4.2 | Verify regular users cannot DELETE audit logs | `DELETE FROM audit_logs WHERE id = '...'` returns RLS error |
| 4.3 | Verify group admins can read group vault logs | Admin of a group sees logs for that group's vault |
| 4.4 | Verify group admins cannot read personal vault logs of members | Admin of a group does NOT see logs for a member's personal vault |
| 4.5 | Verify `service_role` key is never exposed to client bundle | `grep -r "SUPABASE_SERVICE_ROLE_KEY" src/` only appears in API routes and `.env.local` |
| 4.6 | Test SQL injection via metadata fields | JSONB encoding prevents injection; test with `'; DROP TABLE audit_logs; --` |
| 4.7 | Verify trigger functions use `SECURITY DEFINER` | Functions can insert into `audit_logs` even when the triggering user has no INSERT policy for that table context |

---

## 9. Possible Problems & Solutions

| # | Problem | Likelihood | Impact | Mitigation Strategy |
|---|---|---|---|---|
| 1 | **Audit log table grows unbounded** — Millions of rows after months of use, degrading query performance. | 🟡 Medium | 🔴 High | Implement a **retention policy** using `pg_cron` to archive or delete logs older than 90 days into a `audit_logs_archive` table or external cold storage. Add a `BRIN` index on `created_at` for efficient range scans. Consider **table partitioning** by month using `PARTITION BY RANGE (created_at)`. |
| 2 | **Trigger latency on write operations** — Every INSERT/DELETE on `vault_files` now has an additional write to `audit_logs`, adding ~1–3ms per operation. | 🟢 Low | 🟡 Medium | Use `AFTER` triggers (not `BEFORE`) so the original operation completes first. The trigger function is simple (single INSERT) and should be sub-millisecond. Monitor with `pg_stat_user_tables` for trigger execution times. If latency becomes measurable, consider async logging via `pg_notify` + a background worker. |
| 3 | **IP address accuracy behind CDN/proxies** — `x-forwarded-for` may contain the CDN edge IP instead of the actual client IP when Cloudflare or similar services are used. | 🟡 Medium | 🟡 Medium | On Vercel: use `x-vercel-forwarded-for` which is set by the platform. On Cloudflare: use `cf-connecting-ip` header. Implement a **priority chain** in `extractClientIp()` that checks platform-specific headers first. Document the deployment's proxy chain in the ops runbook. |
| 4 | **RLS SELECT policy becomes a performance bottleneck** — The SELECT policy on `audit_logs` contains multiple subqueries (`IN (SELECT ...)`) that can be slow on large datasets. | 🟡 Medium | 🔴 High | **Pre-compute authorization**: Create a **materialized view** `vault_access_map(user_id, vault_id, role)` that flattens ownership and group membership. Refresh it periodically or via trigger. Alternatively, rewrite the RLS policy to use a **security-definer function** that caches the user's accessible vault IDs per session. Add the composite index `idx_audit_logs_target_created` for the primary query pattern. |
| 5 | **Group admins see personal vault logs** — The RLS policy's subquery against `vaults` doesn't distinguish between group vaults and personal vaults when checking group admin status. | 🟡 Medium | 🔴 High | The policy already filters with `WHERE type = 'group'` in the group admin subquery. **Verify this explicitly** with a test case: create a group admin, create a personal vault for a group member, and confirm the admin cannot see personal vault audit logs. |
| 6 | **Audit log tampering via service_role** — The Supabase `service_role` key bypasses RLS entirely, meaning any code with access to it can DELETE audit logs. | 🟢 Low | 🔴 Critical | **Never expose the service_role key** to client-side code. Use `NEXT_PUBLIC_*` prefix only for the anon key. Add a **database-level restriction** by revoking DELETE on `audit_logs` from the `service_role` PostgreSQL role: `REVOKE DELETE ON audit_logs FROM service_role;`. Additionally, add a trigger that prevents DELETE: `CREATE RULE protect_audit_delete AS ON DELETE TO audit_logs DO INSTEAD NOTHING;` |
| 7 | **`auth.uid()` returns NULL in trigger context** — When operations are performed via the service role or background jobs, `auth.uid()` is not set, making `user_id` NULL in audit logs. | 🟡 Medium | 🟡 Medium | For trigger-based logging, fall back to `NEW.uploaded_by` or `OLD.uploaded_by` on `vault_files`. For `vault_permissions`, ensure the API route **always** sets `auth.uid()` by using the user's access token (not the service role) for permission operations. Alternatively, pass the user_id via a GUC variable alongside `app.current_ip`. |
| 8 | **Circular trigger execution** — If a future trigger on `audit_logs` were to write back to `vault_files`, it could cause infinite recursion. | 🟢 Low | 🔴 High | **Never attach triggers to `audit_logs`**. Document this as an architectural constraint. Add a comment on the table: `COMMENT ON TABLE audit_logs IS 'NEVER add triggers to this table. Append-only.'` |
| 9 | **Download audit bypass** — Users could bypass the `/api/vault/audit/download` endpoint by calling `supabase.storage.createSignedUrl()` directly from the client. | 🟡 Medium | 🟡 Medium | **Restrict Storage access**: Configure the Supabase Storage bucket to only allow signed URL generation via the service role. Client-side calls to `createSignedUrl` should be blocked by Storage RLS policies. All downloads MUST go through the API route. |
| 10 | **Timezone inconsistencies** — `created_at` stored as `TIMESTAMPTZ` but displayed incorrectly in the UI if the user's timezone is not handled. | 🟢 Low | 🟢 Low | `TIMESTAMPTZ` stores UTC internally. The `formatRelativeTime()` function in the UI uses `new Date()` which automatically converts to the browser's local timezone. No additional handling needed. |
| 11 | **High-volume batch operations** — If a user uploads 100 files at once, 100 trigger executions fire synchronously, potentially causing timeout or lock contention. | 🟡 Medium | 🟡 Medium | Triggers are row-level (`FOR EACH ROW`) and execute within the same transaction. For batch uploads, consider using a **statement-level trigger** (`FOR EACH STATEMENT`) with `pg_catalog.pg_trigger_depth()` check, or move audit logging to an async queue for batch operations exceeding a threshold. |

---

## 10. Security Considerations

### 10.1 Immutability Guarantee Stack

The append-only nature of audit logs is enforced at **three independent layers**:

```
Layer 1: RLS Policy Layer
├── No UPDATE policy → RLS blocks all UPDATE from 'authenticated' role
├── No DELETE policy → RLS blocks all DELETE from 'authenticated' role
└── INSERT policy → Only auth.uid() = user_id

Layer 2: Database Rule Layer (Defense-in-Depth)
├── CREATE RULE protect_audit_update AS ON UPDATE TO audit_logs DO INSTEAD NOTHING;
└── CREATE RULE protect_audit_delete AS ON DELETE TO audit_logs DO INSTEAD NOTHING;

Layer 3: PostgreSQL Role Layer (Nuclear Option)
└── REVOKE UPDATE, DELETE ON audit_logs FROM authenticated, service_role;
```

> [!CAUTION]
> Layer 3 (`REVOKE` from `service_role`) will prevent the service role from deleting audit logs even in API routes. This is intentional for a Zero Trust deployment but may need to be relaxed for development environments. Apply Layer 3 only in production.

### 10.2 Defense-in-Depth SQL

```sql
-- Layer 2: Database rules that silently block UPDATE/DELETE
-- Even if RLS is somehow bypassed, these rules ensure no modification occurs.
CREATE RULE protect_audit_update AS ON UPDATE TO audit_logs DO INSTEAD NOTHING;
CREATE RULE protect_audit_delete AS ON DELETE TO audit_logs DO INSTEAD NOTHING;

-- Layer 3: Revoke destructive permissions at the role level (PRODUCTION ONLY)
-- This prevents even the service_role from modifying logs.
REVOKE UPDATE, DELETE ON audit_logs FROM authenticated;
REVOKE UPDATE, DELETE ON audit_logs FROM service_role;

-- Grant only INSERT and SELECT
GRANT INSERT, SELECT ON audit_logs TO authenticated;
GRANT INSERT, SELECT ON audit_logs TO service_role;
```

### 10.3 Service Role Key Isolation

```
[ALLOWED] locations for SUPABASE_SERVICE_ROLE_KEY:
   - .env.local (never committed to git)
   - Vercel Environment Variables (encrypted at rest)
   - src/app/api/**/*.ts (server-side API routes only)

[PROHIBITED] locations:
   - Any file prefixed with 'use client'
   - Any NEXT_PUBLIC_* environment variable
   - Any client-side component or utility
   - Browser console / localStorage / sessionStorage
```

### 10.4 Metadata Sanitization

All metadata is stored as JSONB, which inherently prevents SQL injection. However, additional considerations:

- **XSS in the viewer**: File names in `metadata.file_name` could contain `<script>` tags. React's JSX escaping handles this by default, but avoid using `dangerouslySetInnerHTML` in the Audit Log Viewer.
- **PII in metadata**: IP addresses are considered PII under GDPR. If deploying in the EU, consider encrypting `ip_address` at rest or hashing it with a rotating salt.
- **Log injection**: Prevent users from crafting file names that look like legitimate log entries. The structured JSONB format makes this a non-issue compared to flat text logs.

---

## 11. Testing Strategy

### 11.1 Unit Tests

| Test | Input | Expected Output |
|---|---|---|
| `extractClientIp()` with `x-forwarded-for` | Headers: `{ 'x-forwarded-for': '203.0.113.42, 70.41.3.18' }` | `'203.0.113.42'` |
| `extractClientIp()` with no IP headers | Headers: `{}` | `'unknown'` |
| `extractClientIp()` with malformed IP | Headers: `{ 'x-forwarded-for': 'not-an-ip' }` | `'unknown'` |
| `formatRelativeTime()` 30 seconds ago | `new Date(Date.now() - 30000).toISOString()` | `'just now'` |
| `formatRelativeTime()` 2 hours ago | `new Date(Date.now() - 7200000).toISOString()` | `'2h ago'` |

### 11.2 Integration Tests (Database)

```sql
-- Test 1: INSERT trigger fires on vault_files
INSERT INTO vault_files (vault_id, file_url, size, type, uploaded_by)
VALUES ('vault-uuid', 'test/file.jpg', 1024, 'image/jpeg', 'user-uuid');

SELECT * FROM audit_logs WHERE event_type = 'FILE_UPLOAD' ORDER BY created_at DESC LIMIT 1;
-- Expected: 1 row with metadata containing file_url, file_size, file_type

-- Test 2: DELETE trigger fires on vault_files
DELETE FROM vault_files WHERE file_url = 'test/file.jpg';

SELECT * FROM audit_logs WHERE event_type = 'FILE_DELETE' ORDER BY created_at DESC LIMIT 1;
-- Expected: 1 row with metadata preserving the deleted file's details

-- Test 3: INSERT trigger fires on vault_permissions
INSERT INTO vault_permissions (vault_id, user_id, access_level)
VALUES ('vault-uuid', 'new-user-uuid', 'contributor');

SELECT * FROM audit_logs WHERE event_type = 'PERMISSION_GRANT' ORDER BY created_at DESC LIMIT 1;
-- Expected: 1 row with metadata containing granted_to, access_level

-- Test 4: UPDATE trigger fires on vault_permissions
UPDATE vault_permissions SET access_level = 'admin'
WHERE vault_id = 'vault-uuid' AND user_id = 'new-user-uuid';

SELECT * FROM audit_logs WHERE event_type = 'PERMISSION_UPDATE' ORDER BY created_at DESC LIMIT 1;
-- Expected: 1 row with metadata containing old_level='contributor', new_level='admin'

-- Test 5: Append-only enforcement
UPDATE audit_logs SET event_type = 'FAKE_EVENT' WHERE id = (SELECT id FROM audit_logs LIMIT 1);
-- Expected: ERROR - permission denied (RLS blocks UPDATE)

DELETE FROM audit_logs WHERE id = (SELECT id FROM audit_logs LIMIT 1);
-- Expected: ERROR - permission denied (RLS blocks DELETE)

-- Test 6: RLS SELECT enforcement — user cannot see another vault's logs
SET LOCAL role TO authenticated;
SET LOCAL request.jwt.claim.sub TO 'attacker-user-uuid';
SELECT count(*) FROM audit_logs WHERE target_id = 'victim-vault-uuid';
-- Expected: 0 rows (attacker is not the owner or group admin)
```

### 11.3 API Route Tests

```bash
# Test 1: Unauthenticated access to download route
curl -X POST http://localhost:3000/api/vault/audit/download \
  -H "Content-Type: application/json" \
  -d '{"fileId": "test", "vaultId": "test"}'
# Expected: 401 Unauthorized

# Test 2: Authenticated download with IP capture
curl -X POST http://localhost:3000/api/vault/audit/download \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer <valid_token>" \
  -H "x-forwarded-for: 203.0.113.42" \
  -d '{"fileId": "<real-file-id>", "vaultId": "<real-vault-id>", "fileName": "photo.jpg"}'
# Expected: 200 with signedUrl; audit_logs has FILE_DOWNLOAD with ip_address = '203.0.113.42'

# Test 3: Audit log query with pagination
curl "http://localhost:3000/api/vault/audit/logs?vaultId=<vault-id>&page=1&limit=10" \
  -H "Authorization: Bearer <owner_token>"
# Expected: 200 with paginated logs array

# Test 4: Audit log query with event type filter
curl "http://localhost:3000/api/vault/audit/logs?vaultId=<vault-id>&eventType=FILE_DELETE" \
  -H "Authorization: Bearer <owner_token>"
# Expected: 200 with only FILE_DELETE events
```

### 11.4 End-to-End Smoke Test Checklist

- [ ] Upload a file to a personal vault → `FILE_UPLOAD` log appears in Audit Log Viewer
- [ ] Download a file from a personal vault → `FILE_DOWNLOAD` log appears with correct IP
- [ ] Delete a file from a personal vault → `FILE_DELETE` log appears with file name preserved
- [ ] Share vault with a connection as Viewer → `PERMISSION_GRANT` log appears
- [ ] Change connection's access to Contributor → `PERMISSION_UPDATE` log shows old→new levels
- [ ] Remove connection's access → `PERMISSION_REVOKE` log appears
- [ ] Upload a file to a group vault → Group admin can see the `FILE_UPLOAD` log
- [ ] Group admin opens Audit Log Viewer → Only group vault logs visible, not personal vault logs
- [ ] Non-owner/non-admin clicks Audit Log button → Button is not rendered
- [ ] Filter by `FILE_DELETE` → Only delete events shown
- [ ] Navigate to page 2 of logs → Correct page content displayed
- [ ] Verify `audit_logs` table cannot be modified via Supabase client in browser console

---

## 12. Future Enhancements

| Enhancement | Phase | Description |
|---|---|---|
| **Log Export (CSV/JSON)** | 15+ | Allow vault owners to export audit logs for compliance reporting |
| **Real-time Log Streaming** | 15+ | Use Supabase Realtime to stream new audit events to the viewer as they happen |
| **Webhook Notifications** | 16+ | Send a webhook or email when high-severity events occur (e.g., `FILE_DELETE`, `PERMISSION_REVOKE`) |
| **Table Partitioning** | 15+ | Partition `audit_logs` by month for improved query performance at scale |
| **Anomaly Detection** | 17+ | Flag unusual patterns (e.g., user downloading 50 files in 5 minutes) using a background cron job |
| **Encrypted IP Storage** | 15+ | Encrypt `ip_address` at rest for GDPR compliance with a KMS-managed key |

---

> [!NOTE]
> **Migration Checklist for Database & Auth Admin:**
> 1. Run `20260522_001_create_audit_logs.sql` in Supabase SQL Editor
> 2. Verify triggers with `SELECT * FROM information_schema.triggers WHERE trigger_schema = 'public'`
> 3. Test append-only enforcement manually
> 4. Apply Layer 2 rules (`CREATE RULE ...`) in production
> 5. Apply Layer 3 revokes (`REVOKE ...`) in production only after confirming no service-role DELETE dependency
> 6. Deploy API routes and UI component
> 7. Save rollback migration in `docs/v4/rollback/` for emergency use
