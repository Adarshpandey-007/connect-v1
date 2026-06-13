-- Migration: Connect V4 Phase 12 (BYOS Storage & Storage Intelligence)
-- File: supabase_v4_migration.sql
-- Reversible: YES

-- =============================================================
-- 1. Create audit_logs table (Zero-Trust Forensic Logging)
-- =============================================================
CREATE TABLE IF NOT EXISTS audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_type TEXT NOT NULL,
  user_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
  target_id UUID, -- References either vault_files.id or vaults.id
  ip_address TEXT,
  metadata JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Indices for audit_logs
CREATE INDEX IF NOT EXISTS idx_audit_logs_target_id ON audit_logs(target_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_user_id ON audit_logs(user_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_event_type ON audit_logs(event_type);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON audit_logs(created_at DESC);

-- Enable RLS for audit_logs
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;

-- Select RLS policy for audit_logs (authorized users can see their files' logs)
CREATE POLICY "audit_logs_select_authorized"
  ON audit_logs FOR SELECT
  USING (
    auth.uid() = user_id OR 
    EXISTS (
      SELECT 1 FROM vaults v 
      WHERE v.owner_id = auth.uid() AND v.id = target_id
    )
  );

-- Insert RLS policy for audit_logs (allow system/authenticated inserts)
CREATE POLICY "audit_logs_insert_own"
  ON audit_logs FOR INSERT
  WITH CHECK (auth.uid() = user_id OR user_id IS NULL);

-- =============================================================
-- 2. Create storage_providers table (BYOS Core)
-- =============================================================
CREATE TABLE IF NOT EXISTS storage_providers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES profiles(id) ON DELETE CASCADE NOT NULL,
  provider_type TEXT NOT NULL CHECK (
    provider_type IN ('aws', 'cloudflare_r2', 'backblaze_b2', 'digitalocean_spaces', 'custom_s3')
  ),
  bucket_name TEXT NOT NULL,
  region TEXT,                        -- NULL for Cloudflare R2
  endpoint_url TEXT,                  -- Required for non-AWS
  access_key_id TEXT NOT NULL,
  secret_key_encrypted TEXT NOT NULL, -- AES-256-GCM ciphertext + auth tag (hex)
  iv TEXT NOT NULL,                   -- Initialization vector (hex)
  is_active BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- Each user can only have ONE active provider (enforced via partial unique index)
CREATE UNIQUE INDEX IF NOT EXISTS unique_active_provider_per_user
  ON storage_providers (user_id)
  WHERE is_active = true;

-- Index for fast active provider lookup during upload flow
CREATE INDEX IF NOT EXISTS idx_storage_providers_user_active
  ON storage_providers (user_id)
  WHERE is_active = true;

-- Updated timestamp trigger function
CREATE OR REPLACE FUNCTION update_storage_providers_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Updated timestamp trigger
DROP TRIGGER IF EXISTS trg_storage_providers_updated_at ON storage_providers;
CREATE TRIGGER trg_storage_providers_updated_at
  BEFORE UPDATE ON storage_providers
  FOR EACH ROW
  EXECUTE FUNCTION update_storage_providers_updated_at();

-- Enable RLS for storage_providers
ALTER TABLE storage_providers ENABLE ROW LEVEL SECURITY;

-- RLS policies for storage_providers
CREATE POLICY "Users can view own providers"
  ON storage_providers FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own providers"
  ON storage_providers FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own providers"
  ON storage_providers FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can delete own providers"
  ON storage_providers FOR DELETE
  USING (auth.uid() = user_id);

-- =============================================================
-- 3. Alter vault_files to add provider, object_key, file_name, file_hash, and last_accessed_at
-- =============================================================
ALTER TABLE vault_files
  ADD COLUMN IF NOT EXISTS storage_provider_id UUID REFERENCES storage_providers(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS object_key TEXT,
  ADD COLUMN IF NOT EXISTS file_name TEXT,
  ADD COLUMN IF NOT EXISTS file_hash TEXT,
  ADD COLUMN IF NOT EXISTS last_accessed_at TIMESTAMPTZ DEFAULT NOW();

-- Indices for vault_files analytics and duplicates
CREATE INDEX IF NOT EXISTS idx_vault_files_provider
  ON vault_files (storage_provider_id)
  WHERE storage_provider_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_vault_files_hash
  ON vault_files (file_hash)
  WHERE file_hash IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_vault_files_last_accessed
  ON vault_files (last_accessed_at);

CREATE INDEX IF NOT EXISTS idx_vault_files_analytics
  ON vault_files (vault_id, type, size);

-- =============================================================
-- 4. Materialized View: Storage Statistics per User
-- =============================================================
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
  COALESCE(SUM(vf.size), 0)           AS total_bytes,
  MIN(vf.created_at)                  AS oldest_file,
  MAX(vf.created_at)                  AS newest_file
FROM vault_files vf
JOIN vaults v ON v.id = vf.vault_id
GROUP BY v.owner_id, vf.storage_provider_id, category;

-- Unique index required for REFRESH MATERIALIZED VIEW CONCURRENTLY
CREATE UNIQUE INDEX IF NOT EXISTS idx_mv_storage_stats_unique
ON mv_storage_stats (user_id, storage_provider_id, category);

-- =============================================================
-- 5. Function to refresh the materialized view
-- =============================================================
CREATE OR REPLACE FUNCTION refresh_storage_stats()
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  -- Refreshes the storage stats. Since the table might be small initially, we check if there's any index,
  -- but generally REFRESH MATERIALIZED VIEW CONCURRENTLY is standard.
  REFRESH MATERIALIZED VIEW CONCURRENTLY mv_storage_stats;
END;
$$;

-- =============================================================
-- 6. View for duplicate detection (on-demand by batch-delete/cleanup API)
-- =============================================================
CREATE OR REPLACE VIEW v_duplicate_files 
WITH (security_invoker = true) 
AS
SELECT
  vf.file_hash,
  vf.vault_id,
  v.owner_id,
  COUNT(*)               AS duplicate_count,
  SUM(vf.size)           AS wasted_bytes,
  ARRAY_AGG(vf.id)       AS file_ids,
  ARRAY_AGG(vf.file_url) AS file_urls,
  ARRAY_AGG(COALESCE(vf.file_name, vf.file_url)) AS file_names,
  ARRAY_AGG(vf.size)     AS file_sizes,
  MIN(vf.created_at)     AS first_uploaded
FROM vault_files vf
JOIN vaults v ON v.id = vf.vault_id
WHERE vf.file_hash IS NOT NULL
GROUP BY vf.file_hash, vf.vault_id, v.owner_id
HAVING COUNT(*) > 1;

-- =============================================================
-- 7. View for stale files (dormant for 90+ days)
-- =============================================================
CREATE OR REPLACE VIEW v_stale_files 
WITH (security_invoker = true) 
AS
SELECT
  vf.id,
  vf.vault_id,
  vf.file_url,
  COALESCE(vf.file_name, vf.file_url) AS file_name,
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
-- 8. Function: Update last_accessed_at (debounce-safe)
-- =============================================================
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
