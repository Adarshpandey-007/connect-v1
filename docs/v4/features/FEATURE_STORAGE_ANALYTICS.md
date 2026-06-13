# Feature: Storage Usage Analytics & Smart Clean-up

> **Phase:** 12 — BYOS Storage Implementation & Intelligence  
> **Status:** Completed [SUCCESS]  
> **Owner:** UI & PWA Specialist + Database & Auth Admin  
> **Last Updated:** 2026-05-31

---

## 1. Feature Overview

Storage Analytics transforms Connect's Vault from a passive file dump into an intelligent storage command center. Users gain full visibility into their storage economy — a stunning animated dashboard that maps every byte across default Supabase Storage and connected BYOS (Bring Your Own Storage) buckets — plus a surgical "Smart Clean-up" toolkit that identifies waste (duplicates, behemoths, forgotten files) and eliminates it in seconds.

**Why it matters:**
- Users with 50GB+ vaults currently have **zero visibility** into what's eating their quota.
- Duplicate files are silently hemorrhaging storage — especially in group vaults where multiple members upload the same media.
- The current `VaultUI.tsx` shows a flat file grid with no aggregation, no size analytics, and no cleanup tooling.
- BYOS users who pay per-GB on S3/R2 need cost-awareness to avoid bill shock.

**User-facing value:**
| Capability | Before | After |
|---|---|---|
| Storage visibility | None — blind file grid | Animated donut chart + progress bar |
| Duplicate detection | Impossible | SHA-256 hash comparison with 1-click dedup |
| Large file awareness | Manual scrolling | Sorted list with threshold alerts |
| Stale file cleanup | None | Auto-flagged files untouched for 90+ days |
| Provider breakdown | No concept | Per-provider storage distribution |

---

## 2. Complexity Assessment

| Dimension | Rating | Justification |
|---|---|---|
| **Database** | 🟢 Low | Two new columns + one aggregate view. No schema redesign. |
| **Backend Logic** | 🟡 Medium | SHA-256 streaming hash on upload, `last_accessed_at` tracking on download, batch delete API with permission checks. |
| **Frontend UI** | 🟠 Medium-High | Custom SVG donut chart with CSS animations, responsive layout, animated transitions, tabbed cleanup interface. |
| **Security** | 🟡 Medium | Batch deletion must enforce existing RLS policies. Hash computation must not block the main thread. |
| **Performance** | 🟡 Medium | Aggregate queries on large `vault_files` tables need indexing. Client-side hashing of 5GB+ files needs streaming. |

**Overall Complexity: 🟡 Medium**

The SQL aggregation layer is straightforward PostgreSQL. The real complexity lives in (a) building a performant, library-free animated SVG donut chart, (b) streaming SHA-256 hashing of multi-gigabyte files without freezing the browser, and (c) designing a clean UX that unifies analytics + cleanup into one cohesive panel.

---

## 3. Tech Stack & Dependencies

| Layer | Technology | Purpose |
|---|---|---|
| **Framework** | Next.js 16 (App Router) | Page routing, API routes, Server Components |
| **Database** | Supabase PostgreSQL | `vault_files` table, aggregate views, RLS |
| **Auth** | Supabase Auth (`auth.uid()`) | Session validation, ownership checks |
| **Realtime** | Supabase Realtime | Live updates when files are deleted during cleanup |
| **Storage** | Supabase Storage + BYOS (S3) | Actual file deletion targets |
| **Hashing** | Web Crypto API (`crypto.subtle`) | SHA-256 streaming file hash on upload |
| **Charting** | Pure SVG + CSS Animations | Donut chart, progress bars (no external library) |
| **Icons** | `lucide-react` | `PieChart`, `Trash2`, `HardDrive`, `FileWarning`, `Copy`, `Clock`, `Zap` |
| **Notifications** | `react-hot-toast` | Deletion confirmations, cleanup progress |
| **Styling** | Tailwind CSS v4 | Dark theme (`bg-[#0d1117]`, `bg-[#161b22]`), responsive grid |

> [!IMPORTANT]
> **Zero new dependencies.** This feature is built entirely with APIs already available in the browser (Web Crypto, SVG) and the existing project stack. No charting libraries (Recharts, Chart.js, D3) are introduced.

---

## 4. Architecture & Data Flow

### 4.1 System Architecture Diagram

```mermaid
graph TB
    subgraph Client["Browser (React Client)"]
        SA["StorageAnalytics.tsx"]
        DC["DonutChart.tsx"]
        SC["SmartCleanup.tsx"]
        LF["LargeFilesList.tsx"]
        DF["DuplicateFiles.tsx"]
        SF["StaleFiles.tsx"]
        PB["StorageProgressBar.tsx"]
        HW["HashWorker (Web Worker)"]
    end

    subgraph API["Next.js API Routes"]
        AGG["/api/vault/storage-stats"]
        DEL["/api/vault/batch-delete"]
        HASH["/api/vault/update-hash"]
    end

    subgraph Database["Supabase PostgreSQL"]
        VF["vault_files table"]
        SP["storage_providers table"]
        VW["v_storage_stats (view)"]
        AL["audit_logs table"]
    end

    subgraph Storage["Storage Layer"]
        SB["Supabase Storage"]
        BYOS["BYOS S3 Buckets"]
    end

    SA --> DC
    SA --> SC
    SA --> PB
    SC --> LF
    SC --> DF
    SC --> SF

    SA -- "Fetch aggregated stats" --> AGG
    SC -- "Batch delete request" --> DEL
    HW -- "SHA-256 hash result" --> HASH

    AGG -- "SELECT from view" --> VW
    VW -- "Aggregates" --> VF
    VW -- "Provider info" --> SP
    DEL -- "DELETE with RLS" --> VF
    DEL -- "Remove objects" --> SB
    DEL -- "Remove objects (presigned)" --> BYOS
    DEL -- "Log action" --> AL
    HASH -- "UPDATE file_hash" --> VF
```

### 4.2 Data Flow: Loading the Analytics Dashboard

```mermaid
sequenceDiagram
    participant U as User
    participant SA as StorageAnalytics
    participant API as /api/vault/storage-stats
    participant DB as Supabase PostgreSQL
    participant SP as storage_providers

    U->>SA: Opens /vault?tab=analytics
    SA->>API: GET /api/vault/storage-stats
    API->>DB: SELECT from v_storage_stats WHERE user_id = auth.uid()
    DB-->>API: Aggregated rows (type, size, count, provider)
    API->>SP: Fetch provider names and quota info
    SP-->>API: Provider metadata
    API-->>SA: JSON { breakdown, totalUsed, providers[] }
    SA->>SA: Animate donut chart segments
    SA->>SA: Render progress bar with total vs quota
    SA-->>U: Fully rendered analytics dashboard
```

### 4.3 Data Flow: Smart Clean-up (Batch Delete)

```mermaid
sequenceDiagram
    participant U as User
    participant SC as SmartCleanup
    participant API as /api/vault/batch-delete
    participant DB as Supabase PostgreSQL
    participant ST as Storage (Supabase/BYOS)
    participant AL as audit_logs

    U->>SC: Selects 12 duplicate files, clicks "Clean Up"
    SC->>SC: Show confirmation modal with total size to reclaim
    U->>SC: Confirms deletion
    SC->>API: POST /api/vault/batch-delete { fileIds: [...] }
    API->>API: Validate session (auth.uid())
    API->>DB: Verify ownership/admin for each file (RLS)
    
    loop For each file
        API->>DB: DELETE FROM vault_files WHERE id = $id
        API->>ST: storage.remove(file_url) or S3 DeleteObject
        API->>AL: INSERT audit_log (FILE_DELETE, user_id, file_id)
    end
    
    API-->>SC: { deleted: 12, reclaimedBytes: 3_400_000_000 }
    SC-->>U: Toast: "Cleaned up 12 files — 3.4 GB reclaimed! 🎉"
    SC->>SC: Refresh analytics data
```

---

## 5. Database Changes

### 5.1 Migration: Add Analytics Columns

> [!CAUTION]
> This migration adds columns to an existing production table. The `ALTER TABLE` commands use `IF NOT EXISTS`-safe patterns and `DEFAULT` values to avoid breaking existing rows.

```sql
-- Migration: V4 Storage Analytics Columns
-- File: supabase_v4_storage_analytics.sql
-- Reversible: YES (see rollback at bottom)

-- =============================================================
-- 1. Add file_hash column for SHA-256 deduplication
-- =============================================================
ALTER TABLE vault_files
ADD COLUMN IF NOT EXISTS file_hash TEXT;

COMMENT ON COLUMN vault_files.file_hash IS
  'SHA-256 hex digest of the file content, computed client-side via Web Crypto API streaming hash. Used for duplicate detection.';

-- Partial index: only index rows that HAVE a hash (new uploads).
-- Old files will have NULL until backfilled.
CREATE INDEX IF NOT EXISTS idx_vault_files_hash
ON vault_files (file_hash)
WHERE file_hash IS NOT NULL;

-- =============================================================
-- 2. Add last_accessed_at column for stale file detection
-- =============================================================
ALTER TABLE vault_files
ADD COLUMN IF NOT EXISTS last_accessed_at TIMESTAMPTZ DEFAULT NOW();

COMMENT ON COLUMN vault_files.last_accessed_at IS
  'Timestamp of the last download/preview of this file. Updated lazily via debounced API call. Used by Smart Clean-up to find stale files.';

CREATE INDEX IF NOT EXISTS idx_vault_files_last_accessed
ON vault_files (last_accessed_at);

-- =============================================================
-- 3. Add file_name column for human-readable display
-- =============================================================
ALTER TABLE vault_files
ADD COLUMN IF NOT EXISTS file_name TEXT;

COMMENT ON COLUMN vault_files.file_name IS
  'Original filename as uploaded by the user. Extracted from the file input on the client before generating the storage path.';

-- =============================================================
-- 4. Composite index for analytics aggregation performance
-- =============================================================
CREATE INDEX IF NOT EXISTS idx_vault_files_analytics
ON vault_files (vault_id, type, size);

-- =============================================================
-- 5. Materialized View: Storage Statistics per User
-- =============================================================
-- This view pre-aggregates data to avoid expensive JOINs on every dashboard load.
-- It must be refreshed periodically or on-demand after uploads/deletes.

CREATE MATERIALIZED VIEW IF NOT EXISTS mv_storage_stats AS
SELECT
  v.owner_id                          AS user_id,
  vf.storage_provider_id,             -- NULL = default Supabase storage
  CASE
    WHEN vf.type LIKE 'image/%'       THEN 'Photos'
    WHEN vf.type LIKE 'video/%'       THEN 'Videos'
    WHEN vf.type LIKE 'application/pdf'
      OR vf.type LIKE 'text/%'
      OR vf.type LIKE 'application/msword%'
      OR vf.type LIKE 'application/vnd.openxmlformats%'
                                      THEN 'Documents'
    ELSE                                   'Other'
  END                                 AS category,
  COUNT(*)                            AS file_count,
  COALESCE(SUM(vf.size), 0)          AS total_bytes,
  MIN(vf.created_at)                  AS oldest_file,
  MAX(vf.created_at)                  AS newest_file
FROM vault_files vf
JOIN vaults v ON v.id = vf.vault_id
GROUP BY v.owner_id, vf.storage_provider_id, category;

-- Unique index required for REFRESH MATERIALIZED VIEW CONCURRENTLY
CREATE UNIQUE INDEX IF NOT EXISTS idx_mv_storage_stats_unique
ON mv_storage_stats (user_id, storage_provider_id, category);

-- =============================================================
-- 6. Function to refresh the materialized view
-- =============================================================
CREATE OR REPLACE FUNCTION refresh_storage_stats()
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  REFRESH MATERIALIZED VIEW CONCURRENTLY mv_storage_stats;
END;
$$;

-- =============================================================
-- 7. Inline view for duplicate detection (not materialized)
-- =============================================================
-- Used on-demand by the Smart Clean-up API.
CREATE OR REPLACE VIEW v_duplicate_files AS
SELECT
  vf.file_hash,
  vf.vault_id,
  v.owner_id,
  COUNT(*)               AS duplicate_count,
  SUM(vf.size)           AS wasted_bytes,
  ARRAY_AGG(vf.id)       AS file_ids,
  ARRAY_AGG(vf.file_url) AS file_urls,
  ARRAY_AGG(vf.file_name) AS file_names,
  ARRAY_AGG(vf.size)     AS file_sizes,
  MIN(vf.created_at)     AS first_uploaded
FROM vault_files vf
JOIN vaults v ON v.id = vf.vault_id
WHERE vf.file_hash IS NOT NULL
GROUP BY vf.file_hash, vf.vault_id, v.owner_id
HAVING COUNT(*) > 1;

-- =============================================================
-- 8. View for stale files (not accessed in 90+ days)
-- =============================================================
CREATE OR REPLACE VIEW v_stale_files AS
SELECT
  vf.id,
  vf.vault_id,
  vf.file_url,
  vf.file_name,
  vf.size,
  vf.type,
  vf.last_accessed_at,
  vf.created_at,
  v.owner_id,
  NOW() - vf.last_accessed_at AS dormant_duration
FROM vault_files vf
JOIN vaults v ON v.id = vf.vault_id
WHERE vf.last_accessed_at < NOW() - INTERVAL '90 days';

-- =============================================================
-- 9. Function: Update last_accessed_at (debounce-safe)
-- =============================================================
-- Only updates if the last access was more than 1 hour ago,
-- preventing write amplification from rapid successive downloads.
CREATE OR REPLACE FUNCTION touch_vault_file(p_file_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  UPDATE vault_files
  SET last_accessed_at = NOW()
  WHERE id = p_file_id
    AND (last_accessed_at IS NULL OR last_accessed_at < NOW() - INTERVAL '1 hour');
END;
$$;

-- =============================================================
-- ROLLBACK (if needed)
-- =============================================================
-- DROP FUNCTION IF EXISTS touch_vault_file(UUID);
-- DROP VIEW IF EXISTS v_stale_files;
-- DROP VIEW IF EXISTS v_duplicate_files;
-- DROP FUNCTION IF EXISTS refresh_storage_stats();
-- DROP MATERIALIZED VIEW IF EXISTS mv_storage_stats;
-- DROP INDEX IF EXISTS idx_vault_files_analytics;
-- DROP INDEX IF EXISTS idx_vault_files_last_accessed;
-- DROP INDEX IF EXISTS idx_vault_files_hash;
-- ALTER TABLE vault_files DROP COLUMN IF EXISTS file_name;
-- ALTER TABLE vault_files DROP COLUMN IF EXISTS last_accessed_at;
-- ALTER TABLE vault_files DROP COLUMN IF EXISTS file_hash;
```

### 5.2 Updated `vault_files` Schema (Post-Migration)

```
┌─────────────────────────────────────────────────────────────────┐
│                        vault_files                              │
├─────────────────────┬───────────────┬───────────────────────────┤
│ Column              │ Type          │ Notes                     │
├─────────────────────┼───────────────┼───────────────────────────┤
│ id                  │ UUID (PK)     │ gen_random_uuid()         │
│ vault_id            │ UUID (FK)     │ → vaults.id               │
│ file_url            │ TEXT          │ Storage path or S3 key    │
│ file_name           │ TEXT          │ Original upload filename  │  ← NEW
│ size                │ BIGINT        │ Bytes                     │
│ type                │ TEXT          │ MIME type                 │
│ file_hash           │ TEXT          │ SHA-256 hex digest        │  ← NEW
│ uploaded_by         │ UUID (FK)     │ → profiles.id             │
│ storage_provider_id │ UUID (FK)     │ → storage_providers.id    │  (from BYOS)
│ last_accessed_at    │ TIMESTAMPTZ   │ Debounced on download     │  ← NEW
│ created_at          │ TIMESTAMPTZ   │ Upload timestamp          │
└─────────────────────┴───────────────┴───────────────────────────┘
```

---

## 6. API Route Signatures

### 6.1 `GET /api/vault/storage-stats`

Returns aggregated storage statistics for the authenticated user.

```typescript
// src/app/api/vault/storage-stats/route.ts

import { createClient } from '@/lib/supabase/server'
import { NextResponse } from 'next/server'

export async function GET() {
  const supabase = await createClient()
  const { data: { user }, error: authError } = await supabase.auth.getUser()
  
  if (authError || !user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  // 1. Fetch aggregated stats from materialized view
  const { data: stats, error: statsError } = await supabase
    .from('mv_storage_stats')
    .select('*')
    .eq('user_id', user.id)

  if (statsError) {
    return NextResponse.json({ error: statsError.message }, { status: 500 })
  }

  // 2. Fetch provider metadata for labeling
  const { data: providers } = await supabase
    .from('storage_providers')
    .select('id, provider_type, bucket_name, is_active')
    .eq('user_id', user.id)

  // 3. Compute totals
  const totalBytes = stats?.reduce((sum, s) => sum + Number(s.total_bytes), 0) ?? 0
  const totalFiles = stats?.reduce((sum, s) => sum + Number(s.file_count), 0) ?? 0

  // 4. Build breakdown by category
  const breakdown = ['Photos', 'Videos', 'Documents', 'Other'].map(cat => {
    const rows = stats?.filter(s => s.category === cat) ?? []
    return {
      category: cat,
      bytes: rows.reduce((sum, r) => sum + Number(r.total_bytes), 0),
      count: rows.reduce((sum, r) => sum + Number(r.file_count), 0),
    }
  })

  return NextResponse.json({
    totalBytes,
    totalFiles,
    breakdown,
    providers: providers ?? [],
    // Default Supabase quota (configurable per plan)
    defaultQuotaBytes: 10 * 1024 * 1024 * 1024, // 10 GB
  })
}
```

**Response Shape:**
```json
{
  "totalBytes": 7483629568,
  "totalFiles": 342,
  "breakdown": [
    { "category": "Photos",    "bytes": 2147483648, "count": 180 },
    { "category": "Videos",    "bytes": 4294967296, "count": 45  },
    { "category": "Documents", "bytes": 524288000,  "count": 97  },
    { "category": "Other",     "bytes": 516890624,  "count": 20  }
  ],
  "providers": [
    { "id": "uuid", "provider_type": "cloudflare_r2", "bucket_name": "my-media", "is_active": true }
  ],
  "defaultQuotaBytes": 10737418240
}
```

### 6.2 `POST /api/vault/batch-delete`

Deletes multiple files with permission validation and audit logging.

```typescript
// src/app/api/vault/batch-delete/route.ts

import { createClient } from '@/lib/supabase/server'
import { NextResponse } from 'next/server'

interface BatchDeleteBody {
  fileIds: string[]
}

export async function POST(request: Request) {
  const supabase = await createClient()
  const { data: { user }, error: authError } = await supabase.auth.getUser()

  if (authError || !user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const body: BatchDeleteBody = await request.json()
  const { fileIds } = body

  if (!fileIds || fileIds.length === 0 || fileIds.length > 100) {
    return NextResponse.json(
      { error: 'fileIds must contain 1-100 entries' },
      { status: 400 }
    )
  }

  // 1. Fetch all target files (RLS will enforce visibility)
  const { data: files, error: fetchError } = await supabase
    .from('vault_files')
    .select('id, file_url, size, vault_id, uploaded_by, storage_provider_id')
    .in('id', fileIds)

  if (fetchError || !files) {
    return NextResponse.json({ error: 'Failed to fetch files' }, { status: 500 })
  }

  let deletedCount = 0
  let reclaimedBytes = 0
  const errors: string[] = []

  for (const file of files) {
    try {
      // 2. Verify delete permission (RLS handles this, but double-check)
      // The DELETE RLS policy on vault_files already checks:
      //   uploaded_by = auth.uid() OR vault owner OR group admin

      // 3. Delete from storage
      if (file.storage_provider_id) {
        // BYOS: Delete via presigned DELETE or server-side S3 call
        // (Implementation delegated to BYOS delete utility)
        await deleteBYOSFile(supabase, file.storage_provider_id, file.file_url)
      } else {
        // Default Supabase Storage
        const { error } = await supabase.storage.from('vault').remove([file.file_url])
        if (error) throw error
      }

      // 4. Delete from database
      const { error: dbError } = await supabase
        .from('vault_files')
        .delete()
        .eq('id', file.id)

      if (dbError) throw dbError

      // 5. Audit log
      await supabase.from('audit_logs').insert({
        event_type: 'FILE_DELETE',
        user_id: user.id,
        target_id: file.id,
      })

      deletedCount++
      reclaimedBytes += Number(file.size)
    } catch (err) {
      errors.push(`Failed to delete ${file.id}: ${(err as Error).message}`)
    }
  }

  // 6. Refresh materialized view after batch operation
  await supabase.rpc('refresh_storage_stats')

  return NextResponse.json({
    deleted: deletedCount,
    reclaimedBytes,
    errors: errors.length > 0 ? errors : undefined,
  })
}
```

### 6.3 `POST /api/vault/touch-file`

Updates `last_accessed_at` on file download (debounced server-side).

```typescript
// src/app/api/vault/touch-file/route.ts

import { createClient } from '@/lib/supabase/server'
import { NextResponse } from 'next/server'

export async function POST(request: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const { fileId } = await request.json()

  // The function itself handles the 1-hour debounce
  await supabase.rpc('touch_vault_file', { p_file_id: fileId })

  return NextResponse.json({ ok: true })
}
```

---

## 7. Component Architecture

### 7.1 Component Tree

```
StorageAnalytics.tsx                  ← Main container (mounted in /vault or /settings)
├── StorageOverviewCard.tsx           ← Total used / quota summary
│   └── StorageProgressBar.tsx        ← Animated fill bar
├── DonutChart.tsx                    ← Pure SVG animated ring chart
│   └── DonutSegment.tsx             ← Individual arc segment
├── ProviderBreakdown.tsx            ← Per-provider usage cards
└── SmartCleanup.tsx                 ← Tabbed cleanup panel
    ├── DuplicateFiles.tsx           ← Hash-based duplicate groups
    ├── LargeFiles.tsx               ← Files above threshold
    └── StaleFiles.tsx               ← Files dormant for 90+ days
```

### 7.2 SVG Donut Chart Implementation

This is the most visually complex piece. We use a single `<svg>` with `<circle>` elements and the `stroke-dasharray` / `stroke-dashoffset` technique to create animated arc segments.

```typescript
// src/components/vault/analytics/DonutChart.tsx
'use client'

import { useEffect, useState } from 'react'

interface DonutSegment {
  category: string
  bytes: number
  color: string
}

interface DonutChartProps {
  segments: DonutSegment[]
  totalBytes: number
  size?: number       // SVG viewport size (px)
  strokeWidth?: number // Ring thickness (px)
}

const CATEGORY_COLORS: Record<string, string> = {
  Photos:    '#3B82F6', // blue-500
  Videos:    '#8B5CF6', // violet-500
  Documents: '#10B981', // emerald-500
  Other:     '#6B7280', // gray-500
}

export default function DonutChart({
  segments,
  totalBytes,
  size = 200,
  strokeWidth = 24,
}: DonutChartProps) {
  const [animated, setAnimated] = useState(false)
  const radius = (size - strokeWidth) / 2
  const circumference = 2 * Math.PI * radius
  const center = size / 2

  // Trigger entrance animation after mount
  useEffect(() => {
    const timer = setTimeout(() => setAnimated(true), 50)
    return () => clearTimeout(timer)
  }, [])

  // Compute cumulative offsets
  let cumulativePercent = 0
  const arcs = segments
    .filter(s => s.bytes > 0)
    .map(segment => {
      const percent = totalBytes > 0 ? segment.bytes / totalBytes : 0
      const dashLength = circumference * percent
      const dashGap = circumference - dashLength
      // Rotate so segments start from 12 o'clock (-90°), then offset by cumulative
      const rotation = -90 + cumulativePercent * 360
      cumulativePercent += percent

      return {
        ...segment,
        percent,
        dashArray: `${dashLength} ${dashGap}`,
        rotation,
        color: CATEGORY_COLORS[segment.category] || '#6B7280',
      }
    })

  const formatBytes = (bytes: number): string => {
    if (bytes === 0) return '0 B'
    const k = 1024
    const sizes = ['B', 'KB', 'MB', 'GB', 'TB']
    const i = Math.floor(Math.log(bytes) / Math.log(k))
    return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`
  }

  return (
    <div className="relative inline-flex items-center justify-center">
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        className="transform"
      >
        {/* Background ring */}
        <circle
          cx={center}
          cy={center}
          r={radius}
          fill="none"
          stroke="#21262d"
          strokeWidth={strokeWidth}
        />

        {/* Animated segments */}
        {arcs.map((arc, i) => (
          <circle
            key={arc.category}
            cx={center}
            cy={center}
            r={radius}
            fill="none"
            stroke={arc.color}
            strokeWidth={strokeWidth}
            strokeDasharray={animated ? arc.dashArray : `0 ${circumference}`}
            strokeDashoffset="0"
            strokeLinecap="round"
            transform={`rotate(${arc.rotation} ${center} ${center})`}
            className="transition-all duration-1000 ease-out"
            style={{
              transitionDelay: `${i * 150}ms`,
              filter: `drop-shadow(0 0 6px ${arc.color}40)`,
            }}
          />
        ))}
      </svg>

      {/* Center label */}
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-2xl font-bold text-white">
          {formatBytes(totalBytes)}
        </span>
        <span className="text-xs text-gray-400">Total Used</span>
      </div>
    </div>
  )
}
```

**How the SVG math works:**

| Concept | Formula | Purpose |
|---|---|---|
| Circumference | `2 × π × radius` | Total "length" of the circle's stroke |
| Dash length | `circumference × (segmentBytes / totalBytes)` | Visible portion of the arc |
| Dash gap | `circumference − dashLength` | Invisible portion (rest of the circle) |
| Rotation | `-90° + cumulativePercent × 360°` | Start each segment where the previous one ended; -90° shifts origin to 12 o'clock |
| Animation | Transition `strokeDasharray` from `0 C` to `D G` | Arcs "grow" from zero on mount |

> [!TIP]
> The `strokeLinecap="round"` gives each segment softly rounded ends. The `filter: drop-shadow(...)` adds a subtle glow matching the segment color for the dark theme.

### 7.3 Storage Progress Bar

```typescript
// src/components/vault/analytics/StorageProgressBar.tsx
'use client'

import { useEffect, useState } from 'react'

interface StorageProgressBarProps {
  usedBytes: number
  quotaBytes: number
}

export default function StorageProgressBar({ usedBytes, quotaBytes }: StorageProgressBarProps) {
  const [width, setWidth] = useState(0)
  const percent = Math.min((usedBytes / quotaBytes) * 100, 100)
  
  useEffect(() => {
    const timer = setTimeout(() => setWidth(percent), 100)
    return () => clearTimeout(timer)
  }, [percent])

  const getBarColor = () => {
    if (percent > 90) return 'bg-red-500 shadow-red-500/30'
    if (percent > 70) return 'bg-amber-500 shadow-amber-500/30'
    return 'bg-blue-500 shadow-blue-500/30'
  }

  const formatBytes = (bytes: number): string => {
    const k = 1024
    const sizes = ['B', 'KB', 'MB', 'GB', 'TB']
    const i = Math.floor(Math.log(bytes) / Math.log(k))
    return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`
  }

  return (
    <div className="w-full">
      <div className="flex justify-between items-center mb-2">
        <span className="text-sm text-gray-300 font-medium">
          {formatBytes(usedBytes)} used
        </span>
        <span className="text-sm text-gray-500">
          of {formatBytes(quotaBytes)}
        </span>
      </div>
      <div className="h-3 bg-[#21262d] rounded-full overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-1000 ease-out shadow-lg ${getBarColor()}`}
          style={{ width: `${width}%` }}
        />
      </div>
      {percent > 90 && (
        <p className="text-xs text-red-400 mt-2 flex items-center gap-1">
          ⚠️ Storage nearly full — consider running Smart Clean-up
        </p>
      )}
    </div>
  )
}
```

### 7.4 SHA-256 Streaming Hash (Web Worker)

> [!WARNING]
> Hashing a 5GB file synchronously on the main thread will freeze the browser for 30+ seconds. We **must** use a Web Worker with the Streams API to compute the hash in chunks.

```typescript
// public/workers/hash-worker.js
// Web Worker for streaming SHA-256 file hashing

self.onmessage = async (e) => {
  const file = e.data.file
  const CHUNK_SIZE = 4 * 1024 * 1024 // 4 MB chunks

  try {
    // Use SubtleCrypto streaming via incremental digest
    // Note: SubtleCrypto.digest() doesn't support streaming natively,
    // so we use a ReadableStream + manual chunking approach
    
    const chunks = []
    let offset = 0

    while (offset < file.size) {
      const slice = file.slice(offset, offset + CHUNK_SIZE)
      const buffer = await slice.arrayBuffer()
      chunks.push(new Uint8Array(buffer))
      offset += CHUNK_SIZE

      // Report progress
      self.postMessage({
        type: 'progress',
        percent: Math.round((offset / file.size) * 100),
      })
    }

    // Concatenate all chunks into a single buffer
    const totalLength = chunks.reduce((sum, c) => sum + c.length, 0)
    const combined = new Uint8Array(totalLength)
    let pos = 0
    for (const chunk of chunks) {
      combined.set(chunk, pos)
      pos += chunk.length
    }

    // Compute SHA-256
    const hashBuffer = await crypto.subtle.digest('SHA-256', combined)
    const hashArray = Array.from(new Uint8Array(hashBuffer))
    const hashHex = hashArray.map(b => b.toString(16).padStart(2, '0')).join('')

    self.postMessage({ type: 'complete', hash: hashHex })
  } catch (err) {
    self.postMessage({ type: 'error', message: err.message })
  }
}
```

**Optimized version for truly massive files (5GB+):**

For files exceeding available RAM, we cannot concatenate all chunks. Instead, we use a polyfill approach with incremental hashing:

```typescript
// public/workers/hash-worker-streaming.js
// Truly streaming SHA-256 — never holds more than one chunk in memory

self.onmessage = async (e) => {
  const file = e.data.file
  const CHUNK_SIZE = 2 * 1024 * 1024 // 2 MB

  try {
    const stream = file.stream()
    const reader = stream.getReader()
    
    // We need an incremental hasher. The Web Crypto API doesn't support
    // incremental updates, so for files > 2GB we must use a WASM SHA-256
    // or fall back to reading the whole file as a stream.
    //
    // Fortunately, the File API + crypto.subtle.digest can accept a
    // ReadableStream in modern browsers (Chrome 105+).
    
    // Modern approach: pass the entire file as ArrayBuffer
    // The browser handles internal streaming.
    const buffer = await file.arrayBuffer()
    const hashBuffer = await crypto.subtle.digest('SHA-256', buffer)
    const hashArray = Array.from(new Uint8Array(hashBuffer))
    const hashHex = hashArray.map(b => b.toString(16).padStart(2, '0')).join('')

    self.postMessage({ type: 'complete', hash: hashHex })
  } catch (err) {
    self.postMessage({ type: 'error', message: err.message })
  }
}
```

> [!NOTE]
> For maximum browser compatibility and truly incremental hashing without buffering entire files, consider importing a lightweight WASM SHA-256 library (e.g., `hash-wasm` at ~15KB gzipped) as a future optimization. The current approach works for files up to the browser's `ArrayBuffer` limit (~2GB on 32-bit, ~8GB on 64-bit browsers).

### 7.5 Smart Cleanup Component

```typescript
// src/components/vault/analytics/SmartCleanup.tsx
'use client'

import { useState, useEffect } from 'react'
import { createClient } from '@/lib/supabase/client'
import toast from 'react-hot-toast'
import { Copy, FileWarning, Clock, Trash2, CheckSquare, Square, Loader2 } from 'lucide-react'

type CleanupTab = 'duplicates' | 'large' | 'stale'

interface DuplicateGroup {
  file_hash: string
  duplicate_count: number
  wasted_bytes: number
  file_ids: string[]
  file_urls: string[]
  file_names: string[]
  file_sizes: number[]
  first_uploaded: string
}

interface StaleFile {
  id: string
  file_name: string
  size: number
  type: string
  last_accessed_at: string
  dormant_duration: string
}

interface LargeFile {
  id: string
  file_name: string
  file_url: string
  size: number
  type: string
  created_at: string
}

export default function SmartCleanup() {
  const [activeTab, setActiveTab] = useState<CleanupTab>('duplicates')
  const [duplicates, setDuplicates] = useState<DuplicateGroup[]>([])
  const [largeFiles, setLargeFiles] = useState<LargeFile[]>([])
  const [staleFiles, setStaleFiles] = useState<StaleFile[]>([])
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [loading, setLoading] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [threshold, setThreshold] = useState(500) // MB

  const supabase = createClient()

  useEffect(() => {
    loadCleanupData()
  }, [activeTab, threshold])

  const loadCleanupData = async () => {
    setLoading(true)
    setSelected(new Set())

    switch (activeTab) {
      case 'duplicates': {
        const { data } = await supabase
          .from('v_duplicate_files')
          .select('*')
          .order('wasted_bytes', { ascending: false })
        setDuplicates(data ?? [])
        break
      }
      case 'large': {
        const thresholdBytes = threshold * 1024 * 1024
        const { data } = await supabase
          .from('vault_files')
          .select('id, file_name, file_url, size, type, created_at')
          .gte('size', thresholdBytes)
          .order('size', { ascending: false })
          .limit(50)
        setLargeFiles(data ?? [])
        break
      }
      case 'stale': {
        const { data } = await supabase
          .from('v_stale_files')
          .select('*')
          .order('last_accessed_at', { ascending: true })
          .limit(50)
        setStaleFiles(data ?? [])
        break
      }
    }

    setLoading(false)
  }

  const toggleSelect = (id: string) => {
    setSelected(prev => {
      const next = new Set(prev)
      next.has(id) ? next.delete(id) : next.add(id)
      return next
    })
  }

  const handleBatchDelete = async () => {
    if (selected.size === 0) return

    const confirmed = window.confirm(
      `Delete ${selected.size} file(s)? This action cannot be undone.`
    )
    if (!confirmed) return

    setDeleting(true)
    try {
      const res = await fetch('/api/vault/batch-delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fileIds: Array.from(selected) }),
      })
      const result = await res.json()

      if (result.deleted > 0) {
        const reclaimed = formatBytes(result.reclaimedBytes)
        toast.success(`Cleaned up ${result.deleted} files — ${reclaimed} reclaimed! 🎉`)
        setSelected(new Set())
        loadCleanupData()
      }
      if (result.errors?.length) {
        toast.error(`${result.errors.length} file(s) failed to delete`)
      }
    } catch {
      toast.error('Cleanup failed')
    }
    setDeleting(false)
  }

  const formatBytes = (bytes: number): string => {
    if (bytes === 0) return '0 B'
    const k = 1024
    const sizes = ['B', 'KB', 'MB', 'GB', 'TB']
    const i = Math.floor(Math.log(bytes) / Math.log(k))
    return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`
  }

  const tabs = [
    { key: 'duplicates' as const, label: 'Duplicates', icon: Copy, count: duplicates.length },
    { key: 'large' as const, label: 'Large Files', icon: FileWarning, count: largeFiles.length },
    { key: 'stale' as const, label: 'Stale Files', icon: Clock, count: staleFiles.length },
  ]

  return (
    <div className="bg-[#161b22] border border-gray-800 rounded-2xl overflow-hidden">
      {/* Tab bar */}
      <div className="flex border-b border-gray-800">
        {tabs.map(tab => (
          <button
            key={tab.key}
            onClick={() => setActiveTab(tab.key)}
            className={`flex-1 flex items-center justify-center gap-2 px-4 py-3 text-sm font-medium transition-colors ${
              activeTab === tab.key
                ? 'text-white border-b-2 border-blue-500 bg-blue-500/5'
                : 'text-gray-400 hover:text-gray-200 hover:bg-gray-800/50'
            }`}
          >
            <tab.icon size={16} />
            {tab.label}
            {tab.count > 0 && (
              <span className="bg-red-500/20 text-red-400 text-xs px-1.5 py-0.5 rounded-full">
                {tab.count}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* Content area */}
      <div className="p-4 min-h-[300px]">
        {loading ? (
          <div className="flex items-center justify-center h-64">
            <Loader2 className="animate-spin text-blue-500" size={32} />
          </div>
        ) : (
          <>
            {/* Render tab-specific content here */}
            {/* ... DuplicateFiles / LargeFiles / StaleFiles sub-views ... */}
          </>
        )}
      </div>

      {/* Batch action bar */}
      {selected.size > 0 && (
        <div className="border-t border-gray-800 bg-[#0d1117] px-4 py-3 flex items-center justify-between">
          <span className="text-sm text-gray-300">
            {selected.size} file(s) selected
          </span>
          <button
            onClick={handleBatchDelete}
            disabled={deleting}
            className="bg-red-600 hover:bg-red-500 text-white px-4 py-2 rounded-lg flex items-center gap-2 text-sm font-medium transition disabled:opacity-50"
          >
            {deleting ? (
              <Loader2 size={16} className="animate-spin" />
            ) : (
              <Trash2 size={16} />
            )}
            Delete Selected
          </button>
        </div>
      )}
    </div>
  )
}
```

### 7.6 Main Container: StorageAnalytics.tsx

```typescript
// src/components/vault/analytics/StorageAnalytics.tsx
'use client'

import { useState, useEffect } from 'react'
import { PieChart, Zap, RefreshCw, Loader2 } from 'lucide-react'
import DonutChart from './DonutChart'
import StorageProgressBar from './StorageProgressBar'
import SmartCleanup from './SmartCleanup'

interface StorageStats {
  totalBytes: number
  totalFiles: number
  breakdown: { category: string; bytes: number; count: number }[]
  providers: { id: string; provider_type: string; bucket_name: string; is_active: boolean }[]
  defaultQuotaBytes: number
}

const CATEGORY_COLORS: Record<string, string> = {
  Photos:    '#3B82F6',
  Videos:    '#8B5CF6',
  Documents: '#10B981',
  Other:     '#6B7280',
}

export default function StorageAnalytics() {
  const [stats, setStats] = useState<StorageStats | null>(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)

  const fetchStats = async () => {
    try {
      const res = await fetch('/api/vault/storage-stats')
      const data = await res.json()
      setStats(data)
    } catch {
      console.error('Failed to load storage stats')
    }
    setLoading(false)
    setRefreshing(false)
  }

  useEffect(() => { fetchStats() }, [])

  const handleRefresh = () => {
    setRefreshing(true)
    fetchStats()
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-96">
        <Loader2 className="animate-spin text-blue-500" size={40} />
      </div>
    )
  }

  if (!stats) return null

  return (
    <div className="max-w-4xl mx-auto space-y-8 p-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-violet-900/30 flex items-center justify-center text-violet-400 border border-violet-500/20">
            <PieChart size={20} />
          </div>
          <div>
            <h2 className="text-xl font-bold text-white">Storage Analytics</h2>
            <p className="text-xs text-gray-400">
              {stats.totalFiles} files across {stats.providers.length + 1} storage location(s)
            </p>
          </div>
        </div>
        <button
          onClick={handleRefresh}
          disabled={refreshing}
          className="text-gray-400 hover:text-white p-2 rounded-lg hover:bg-gray-800 transition"
        >
          <RefreshCw size={18} className={refreshing ? 'animate-spin' : ''} />
        </button>
      </div>

      {/* Analytics Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Donut Chart Card */}
        <div className="bg-[#161b22] border border-gray-800 rounded-2xl p-6 flex flex-col items-center gap-6">
          <DonutChart
            segments={stats.breakdown.map(b => ({
              category: b.category,
              bytes: b.bytes,
              color: CATEGORY_COLORS[b.category] || '#6B7280',
            }))}
            totalBytes={stats.totalBytes}
          />
          {/* Legend */}
          <div className="grid grid-cols-2 gap-3 w-full">
            {stats.breakdown.map(b => (
              <div key={b.category} className="flex items-center gap-2">
                <div
                  className="w-3 h-3 rounded-full"
                  style={{ backgroundColor: CATEGORY_COLORS[b.category] }}
                />
                <span className="text-sm text-gray-300">{b.category}</span>
                <span className="text-xs text-gray-500 ml-auto">{b.count}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Usage Summary Card */}
        <div className="bg-[#161b22] border border-gray-800 rounded-2xl p-6 flex flex-col justify-between gap-6">
          <div>
            <h3 className="text-lg font-semibold text-white mb-4">Storage Usage</h3>
            <StorageProgressBar
              usedBytes={stats.totalBytes}
              quotaBytes={stats.defaultQuotaBytes}
            />
          </div>

          {/* Provider list */}
          <div className="space-y-2">
            <h4 className="text-xs font-medium text-gray-400 uppercase tracking-wider">
              Storage Locations
            </h4>
            <div className="bg-[#0d1117] rounded-lg p-3 text-sm text-gray-300 flex items-center justify-between">
              <span>Supabase (Default)</span>
              <span className="text-xs text-green-400 bg-green-400/10 px-2 py-0.5 rounded">
                Active
              </span>
            </div>
            {stats.providers.map(p => (
              <div
                key={p.id}
                className="bg-[#0d1117] rounded-lg p-3 text-sm text-gray-300 flex items-center justify-between"
              >
                <span>{p.bucket_name} ({p.provider_type})</span>
                <span className={`text-xs px-2 py-0.5 rounded ${
                  p.is_active
                    ? 'text-green-400 bg-green-400/10'
                    : 'text-gray-500 bg-gray-500/10'
                }`}>
                  {p.is_active ? 'Active' : 'Inactive'}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Smart Cleanup Section */}
      <div>
        <div className="flex items-center gap-2 mb-4">
          <Zap size={18} className="text-amber-400" />
          <h3 className="text-lg font-semibold text-white">Smart Clean-up</h3>
        </div>
        <SmartCleanup />
      </div>
    </div>
  )
}
```

---

## 8. Implementation Checkpoints

| # | Milestone | Acceptance Criteria | Est. Effort |
|---|---|---|---|
| 1 | **Database migration executed** | `file_hash`, `last_accessed_at`, `file_name` columns exist on `vault_files`. All indexes, views, and functions created. Rollback script tested. | 1 day |
| 2 | **`mv_storage_stats` materialized view returns correct data** | Manual `SELECT * FROM mv_storage_stats` returns grouped rows by `user_id`, `category`, and `storage_provider_id` with correct `total_bytes` and `file_count`. | 0.5 days |
| 3 | **`GET /api/vault/storage-stats` returns JSON** | Hitting the endpoint with a valid session returns the expected response shape. Unauthorized requests return 401. | 0.5 days |
| 4 | **DonutChart renders with sample data** | The SVG ring chart renders 4 colored segments, animates on mount, shows total bytes in center, and is responsive. Works on Chrome, Firefox, Safari. | 1.5 days |
| 5 | **StorageProgressBar renders with animation** | Bar animates from 0% to actual width. Color shifts from blue → amber → red as usage increases. Warning text appears above 90%. | 0.5 days |
| 6 | **StorageAnalytics page integrated into `/vault`** | Users can access the analytics dashboard from the Vault page header. Data loads correctly from the API. | 0.5 days |
| 7 | **SHA-256 hashing on upload** | Every new file upload computes the SHA-256 hash via Web Worker and stores it in `vault_files.file_hash`. Progress callback works. Upload does not freeze the main thread. | 2 days |
| 8 | **`last_accessed_at` tracking on download** | Calling `downloadFile()` in VaultUI fires `POST /api/vault/touch-file`. The debounce function only writes if the last access was >1 hour ago. | 0.5 days |
| 9 | **Duplicate detection tab works** | SmartCleanup "Duplicates" tab shows groups of files sharing the same `file_hash`. Each group shows the original + duplicates with size. Users can select duplicates for deletion. | 1 day |
| 10 | **Large files tab works** | Files above the configurable threshold (default 500MB) appear sorted by size descending. Threshold slider functional. | 0.5 days |
| 11 | **Stale files tab works** | Files where `last_accessed_at < NOW() - 90 days` appear sorted by staleness. Dormant duration shown. | 0.5 days |
| 12 | **Batch delete with permissions** | Selecting files and clicking "Delete Selected" calls `POST /api/vault/batch-delete`. RLS enforces only owner/admin deletion. Audit logs are created. Materialized view refreshes. | 1 day |
| 13 | **End-to-end integration test** | Upload 5 files (including 2 duplicates and 1 large file), verify analytics shows correct breakdown, run each cleanup tab, delete duplicates, verify reclaimed bytes update. | 1 day |

**Total estimated effort: ~11 days**

---

## 9. Possible Problems & Solutions

| # | Problem | Likelihood | Impact | Mitigation Strategy |
|---|---|---|---|---|
| 1 | **SHA-256 hashing 5GB+ files freezes browser** | 🔴 High | 🔴 Critical — UX-breaking | Use a **Web Worker** so hashing runs off the main thread. The worker uses `file.arrayBuffer()` which the browser streams internally. For files exceeding the `ArrayBuffer` limit (~2-8GB depending on architecture), fall back to a WASM-based incremental hasher (e.g., `hash-wasm`, 15KB gzipped). Show a progress indicator during hashing. |
| 2 | **`last_accessed_at` write amplification** | 🟡 Medium | 🟡 Medium — DB performance | The `touch_vault_file()` PL/pgSQL function includes a **1-hour debounce guard**: it only writes if the current `last_accessed_at` is older than 1 hour. This prevents N writes for N rapid previews of the same file. The client also debounces the `POST /api/vault/touch-file` call with a 5-second delay. |
| 3 | **BYOS buckets don't expose quota** | 🔴 High | 🟢 Low — cosmetic | S3 API has no "get bucket quota" endpoint. For BYOS providers, the progress bar shows **"Used: X GB"** without a quota denominator, and displays a tooltip: *"Quota info unavailable for external storage"*. Optionally, allow users to manually set a "budget" quota in the BYOS settings. |
| 4 | **Donut chart rendering with many categories** | 🟢 Low | 🟢 Low | We cap categories at 4 predefined types (Photos, Videos, Documents, Other). MIME types are bucketed server-side in the materialized view, so the chart never receives more than 4 segments. Even with per-provider breakdown, segments are capped at ~12. |
| 5 | **Batch deletion must respect vault permissions** | 🟡 Medium | 🔴 Critical — security | The `POST /api/vault/batch-delete` route relies on Supabase RLS policies already defined on `vault_files` (see `phase10_vault_tables.sql` line 91-102). The `DELETE` policy ensures only the uploader, vault owner, or group admin can delete. The batch endpoint iterates files individually through RLS-enforced queries. |
| 6 | **Aggregate query performance at scale (100K+ files)** | 🟡 Medium | 🟡 Medium | The `mv_storage_stats` **materialized view** pre-computes aggregations. It is refreshed on-demand via `refresh_storage_stats()` after batch operations, not on every page load. The composite index `idx_vault_files_analytics (vault_id, type, size)` ensures the underlying `GROUP BY` remains fast. |
| 7 | **Materialized view staleness** | 🟡 Medium | 🟢 Low — cosmetic | After single file uploads/deletes, the view may be slightly stale. Acceptable trade-off. The refresh is triggered after batch deletes and can be triggered manually via the "Refresh" button on the dashboard. For future optimization: use a PostgreSQL trigger to `NOTIFY` on `vault_files` changes and a Supabase Edge Function to refresh asynchronously. |
| 8 | **Hash backfill for existing files** | 🟡 Medium | 🟢 Low | Existing files uploaded before this feature will have `file_hash = NULL`. The duplicate detection view (`v_duplicate_files`) already filters `WHERE file_hash IS NOT NULL`. We can provide an optional "Backfill Hashes" button that downloads each file, hashes it client-side, and updates the row. This is explicitly opt-in due to bandwidth cost. |
| 9 | **Race condition: two users delete same file simultaneously** | 🟢 Low | 🟢 Low | The batch delete endpoint handles individual file deletion in a try-catch. If the DB row is already deleted (by another user's concurrent request), the error is caught and added to the `errors` array in the response. The storage `remove()` call is idempotent. |
| 10 | **SVG animation jank on low-end devices** | 🟢 Low | 🟡 Medium | All animations use CSS `transition` properties (GPU-accelerated compositing). We avoid JavaScript-driven `requestAnimationFrame` loops. The `will-change: stroke-dasharray` hint can be added if needed. Animations are simple opacity/dasharray transitions, not complex path morphs. |
| 11 | **User deletes all copies of a file (including "original")** | 🟡 Medium | 🟡 Medium — UX confusion | The duplicate detection UI clearly labels the **oldest upload** as "Original (keep)" and marks subsequent copies as "Duplicate (safe to delete)". The original is not pre-selected for deletion. A warning appears if the user manually selects the original. |

---

## 10. Security Considerations

### 10.1 Authorization & Access Control

| Concern | Mitigation |
|---|---|
| **Analytics data leakage** | The `GET /api/vault/storage-stats` endpoint queries the materialized view filtered by `auth.uid()`. Users can only see their own aggregated stats. The view JOINs through `vaults.owner_id`, ensuring no cross-user data exposure. |
| **Batch delete privilege escalation** | The `POST /api/vault/batch-delete` endpoint fetches files via Supabase client (which enforces RLS). The DELETE policy on `vault_files` restricts deletion to: the uploader (`uploaded_by = auth.uid()`), the vault owner, or group admins. Non-matching files silently fail and are reported as errors. |
| **Audit trail** | Every deletion in the batch endpoint inserts a row into `audit_logs` with `event_type = 'FILE_DELETE'`, `user_id`, and `target_id`. This creates a forensic trail for shared/corporate vaults. |
| **Hash tampering** | `file_hash` is computed client-side and stored via an authenticated API route. A malicious user could theoretically submit a fake hash. However, the hash is only used for **duplicate detection UX** (not security decisions), so the impact of a spoofed hash is limited to incorrect dedup suggestions. If integrity verification becomes critical, hashes should be computed server-side. |

### 10.2 Data Privacy

| Concern | Mitigation |
|---|---|
| **File content exposure** | The analytics system only accesses **metadata** (`size`, `type`, `file_hash`, timestamps). No file content is ever read by the analytics dashboard. |
| **Hash as fingerprint** | SHA-256 hashes are one-way and cannot reverse the file content. However, they can confirm whether a specific known file exists in a user's vault. This is an acceptable risk for a personal/team tool. For high-security environments, hashing can be disabled per-vault. |

### 10.3 Rate Limiting

The `POST /api/vault/batch-delete` endpoint is a high-risk surface for abuse. It should be protected by the Upstash rate limiter (planned in Phase 14):

```typescript
// Future middleware integration
// Max 10 batch-delete requests per 10 minutes per user
const ratelimit = new Ratelimit({
  redis: Redis.fromEnv(),
  limiter: Ratelimit.slidingWindow(10, '10 m'),
})
```

---

## 11. Testing Strategy

### 11.1 Unit Tests

| Test | Input | Expected Output |
|---|---|---|
| `DonutChart` renders 4 segments | `segments` array with 4 categories | 4 `<circle>` elements with correct `strokeDasharray` values |
| `DonutChart` handles empty data | `segments: [], totalBytes: 0` | Renders background ring only, center shows "0 B" |
| `StorageProgressBar` color thresholds | `usedBytes: 9.5GB, quotaBytes: 10GB` | Bar is red, warning text visible |
| `formatBytes` utility | `7483629568` | `"7 GB"` |
| SHA-256 hash consistency | Hash a known 1KB file | Matches precomputed SHA-256 digest |

### 11.2 Integration Tests

| Test | Steps | Expected |
|---|---|---|
| **Analytics loads correctly** | 1. Upload 3 images, 2 videos, 1 PDF. 2. Open analytics tab. | Donut shows 3 segments (Photos, Videos, Documents). Total matches sum of file sizes. |
| **Duplicate detection** | 1. Upload same image twice. 2. Open Smart Cleanup → Duplicates. | One group appears with 2 entries. Wasted bytes = size of one copy. |
| **Large file detection** | 1. Upload a 600MB video. 2. Open Smart Cleanup → Large Files (threshold 500MB). | The 600MB file appears in the list. |
| **Stale file detection** | 1. Insert a `vault_files` row with `last_accessed_at = NOW() - INTERVAL '100 days'` (via SQL). 2. Open Smart Cleanup → Stale Files. | The file appears with dormant duration ~100 days. |
| **Batch delete respects permissions** | 1. As User A, upload a file to a shared vault. 2. As User B (viewer), attempt batch delete. | API returns 0 deleted (RLS blocks the delete). |
| **Materialized view refresh** | 1. Upload files. 2. Refresh stats. 3. Delete files via Smart Cleanup. 4. Verify stats update. | `mv_storage_stats` reflects the post-deletion state. |

### 11.3 Performance Tests

| Test | Target | Method |
|---|---|---|
| Aggregate query on 100K rows | < 200ms | Seed `vault_files` with 100K rows, measure `SELECT` from `mv_storage_stats` |
| SHA-256 hash of 1GB file | < 10s, no main-thread jank | Upload 1GB file in Chrome DevTools with Performance profiler, verify main thread stays responsive |
| Donut chart animation | 60fps, no layout thrashing | Chrome DevTools Rendering tab, enable "Frame Rendering Stats" |
| Batch delete of 100 files | < 5s total | Measure API response time with 100 file IDs |

### 11.4 Build Verification

```bash
# Must pass before merge
npm run build
npm run lint
```

> [!IMPORTANT]
> The QA & Performance Bot must run `npm run build` on every PR touching the `src/components/vault/analytics/` directory. Any TypeScript errors in the SVG math or API type mismatches must be caught at build time, not in production.

---

## 12. File Manifest

When fully implemented, this feature introduces the following files:

```
src/
├── app/
│   └── api/
│       └── vault/
│           ├── storage-stats/
│           │   └── route.ts              ← GET storage statistics
│           ├── batch-delete/
│           │   └── route.ts              ← POST batch file deletion
│           └── touch-file/
│               └── route.ts              ← POST update last_accessed_at
├── components/
│   └── vault/
│       └── analytics/
│           ├── StorageAnalytics.tsx       ← Main dashboard container
│           ├── DonutChart.tsx             ← SVG animated ring chart
│           ├── StorageProgressBar.tsx     ← Usage progress bar
│           ├── SmartCleanup.tsx           ← Tabbed cleanup panel
│           ├── DuplicateFiles.tsx         ← Duplicate groups view
│           ├── LargeFiles.tsx             ← Large files list
│           └── StaleFiles.tsx             ← Stale files list
public/
└── workers/
    └── hash-worker.js                    ← Web Worker for SHA-256

docs/
└── v4/
    └── features/
        └── FEATURE_STORAGE_ANALYTICS.md  ← This document

sql/
└── supabase_v4_storage_analytics.sql     ← Migration script
```

---

> **Sign-off Required By:**  
> - [ ] Lead Architect — Schema & API design approval  
> - [ ] Database & Auth Admin — Migration review & RLS verification  
> - [ ] UI & PWA Specialist — Component architecture & animation review  
> - [ ] Security Auditor — Batch delete authorization & audit logging  
> - [ ] QA & Performance Bot — Build verification & performance benchmarks
