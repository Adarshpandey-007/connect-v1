-- Migration: Connect V4 Decentralized Storage Architecture & Storage Insights
-- Description: Integrates Bring Your Own Storage (BYOS) configurations enabling custom S3 backends,
--              implements audit logging for asset actions, establishes a materialized view for storage analytics,
--              and sets up views for cleanup mechanisms (duplicate and stale files).

-- -------------------------------------------------------------
-- 1. Zero-Trust Audit Logging Setup
-- -------------------------------------------------------------

-- Create forensic audit logs table
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_type TEXT NOT NULL,
  user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  target_id UUID, -- References either vault_files.id or vaults.id
  ip_address TEXT,
  metadata JSONB DEFAULT '{}'::jsonb NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL
);

-- Indexes for auditing queries and incident response
CREATE INDEX IF NOT EXISTS idx_audit_logs_target_id ON public.audit_logs(target_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_user_id ON public.audit_logs(user_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_event_type ON public.audit_logs(event_type);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON public.audit_logs(created_at DESC);

-- Enable RLS for audit logging
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- Select policy: Users can see logs relating to their own vaults or files
DROP POLICY IF EXISTS "audit_logs_select_authorized" ON public.audit_logs;
CREATE POLICY "audit_logs_select_authorized"
  ON public.audit_logs FOR SELECT TO authenticated
  USING (
    auth.uid() = user_id OR 
    EXISTS (
      SELECT 1 FROM public.vaults v 
      WHERE v.owner_id = auth.uid() AND v.id = target_id
    )
  );

-- Insert policy: Restrict inserts to the authenticated user's context
DROP POLICY IF EXISTS "audit_logs_insert_own" ON public.audit_logs;
CREATE POLICY "audit_logs_insert_own"
  ON public.audit_logs FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id OR user_id IS NULL);

-- -------------------------------------------------------------
-- 2. BYOS (Bring Your Own Storage) Infrastructure
-- -------------------------------------------------------------

-- Table to store user-specific custom S3-compatible providers
CREATE TABLE IF NOT EXISTS public.storage_providers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
  provider_type TEXT NOT NULL CHECK (
    provider_type IN ('aws', 'cloudflare_r2', 'backblaze_b2', 'digitalocean_spaces', 'custom_s3')
  ),
  bucket_name TEXT NOT NULL,
  region TEXT,                        -- Nullable for providers like Cloudflare R2
  endpoint_url TEXT,                  -- Required for non-AWS custom providers
  access_key_id TEXT NOT NULL,
  secret_key_encrypted TEXT NOT NULL, -- Encrypted credentials (AES-256-GCM)
  iv TEXT NOT NULL,                   -- Cipher Initialization Vector
  is_active BOOLEAN DEFAULT false NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT NOW() NOT NULL
);

-- Index for fetching all storage configurations owned by a user
CREATE INDEX IF NOT EXISTS idx_storage_providers_user_id
  ON public.storage_providers(user_id);

-- Enforce that a user can have at most ONE active custom S3 provider
CREATE UNIQUE INDEX IF NOT EXISTS unique_active_provider_per_user
  ON public.storage_providers (user_id)
  WHERE is_active = true;

-- Fast active provider lookup index for file upload middleware routing
CREATE INDEX IF NOT EXISTS idx_storage_providers_user_active
  ON public.storage_providers (user_id)
  WHERE is_active = true;

-- Auto-update updated_at trigger function
CREATE OR REPLACE FUNCTION public.update_storage_providers_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Recreate trigger cleanly
DROP TRIGGER IF EXISTS trg_storage_providers_updated_at ON public.storage_providers;
CREATE TRIGGER trg_storage_providers_updated_at
  BEFORE UPDATE ON public.storage_providers
  FOR EACH ROW
  EXECUTE FUNCTION public.update_storage_providers_updated_at();

-- Enable RLS on storage_providers
ALTER TABLE public.storage_providers ENABLE ROW LEVEL SECURITY;

-- Owner isolated policies
DROP POLICY IF EXISTS "Users can view own providers" ON public.storage_providers;
CREATE POLICY "Users can view own providers"
  ON public.storage_providers FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own providers" ON public.storage_providers;
CREATE POLICY "Users can insert own providers"
  ON public.storage_providers FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own providers" ON public.storage_providers;
CREATE POLICY "Users can update own providers"
  ON public.storage_providers FOR UPDATE TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete own providers" ON public.storage_providers;
CREATE POLICY "Users can delete own providers"
  ON public.storage_providers FOR DELETE TO authenticated
  USING (auth.uid() = user_id);

-- -------------------------------------------------------------
-- 3. Extend Vault Schema for Custom Storage Targets
-- -------------------------------------------------------------

-- Alter vault_files to reference custom providers and hold file deduplication hashes
ALTER TABLE public.vault_files
  ADD COLUMN IF NOT EXISTS storage_provider_id UUID REFERENCES public.storage_providers(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS object_key TEXT,
  ADD COLUMN IF NOT EXISTS file_name TEXT,
  ADD COLUMN IF NOT EXISTS file_hash TEXT,
  ADD COLUMN IF NOT EXISTS last_accessed_at TIMESTAMPTZ DEFAULT NOW() NOT NULL;

-- Index custom provider links
CREATE INDEX IF NOT EXISTS idx_vault_files_provider
  ON public.vault_files (storage_provider_id)
  WHERE storage_provider_id IS NOT NULL;

-- Index file hash for fast duplicate detection
CREATE INDEX IF NOT EXISTS idx_vault_files_hash
  ON public.vault_files (file_hash)
  WHERE file_hash IS NOT NULL;

-- Index last access time to optimize stale storage cleanup routines
CREATE INDEX IF NOT EXISTS idx_vault_files_last_accessed
  ON public.vault_files (last_accessed_at);

-- Combined analytics query index
CREATE INDEX IF NOT EXISTS idx_vault_files_analytics
  ON public.vault_files (vault_id, type, size);

-- -------------------------------------------------------------
-- 4. Materialized Views (Storage Analytics Summary)
-- -------------------------------------------------------------

-- Materialize size metrics per user and category for dashboard loading optimization
CREATE MATERIALIZED VIEW IF NOT EXISTS public.mv_storage_stats AS
SELECT
  v.owner_id                          AS user_id,
  vf.storage_provider_id,             -- Null signifies default Supabase storage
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
FROM public.vault_files vf
JOIN public.vaults v ON v.id = vf.vault_id
GROUP BY v.owner_id, vf.storage_provider_id, category;

-- Create unique index to allow CONCURRENT refreshes of the materialized view
CREATE UNIQUE INDEX IF NOT EXISTS idx_mv_storage_stats_unique
ON public.mv_storage_stats (user_id, storage_provider_id, category);

-- Security Definer routine to safely refresh statistics
CREATE OR REPLACE FUNCTION public.refresh_storage_stats()
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  REFRESH MATERIALIZED VIEW CONCURRENTLY public.mv_storage_stats;
END;
$$;

-- -------------------------------------------------------------
-- 5. Helper Views (Deduplication and Stale Storage Audits)
-- -------------------------------------------------------------

-- Helper view to search for duplicate files (SHA-256 match) within the same vault
CREATE OR REPLACE VIEW public.v_duplicate_files 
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
FROM public.vault_files vf
JOIN public.vaults v ON v.id = vf.vault_id
WHERE vf.file_hash IS NOT NULL
GROUP BY vf.file_hash, vf.vault_id, v.owner_id
HAVING COUNT(*) > 1;

-- Helper view to identify files dormant (not accessed) for over 90 days
CREATE OR REPLACE VIEW public.v_stale_files 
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
FROM public.vault_files vf
JOIN public.vaults v ON v.id = vf.vault_id
WHERE vf.last_accessed_at < NOW() - INTERVAL '90 days';

-- -------------------------------------------------------------
-- 6. Helper Functions (Debounced Access Touching)
-- -------------------------------------------------------------

-- Touch function to record file read events with an hour-level write throttle
CREATE OR REPLACE FUNCTION public.touch_vault_file(p_file_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  UPDATE public.vault_files
  SET last_accessed_at = NOW()
  WHERE id = p_file_id
    AND (last_accessed_at IS NULL OR last_accessed_at < NOW() - INTERVAL '1 hour');
END;
$$;
