-- Migration: Fix Views Security Definer (Phase 13 Patch)
-- File: supabase_v4_views_security_patch.sql
-- Reversible: YES
-- Reason: Fix Supabase Security Advisor linter error "0010_security_definer_view"

-- =============================================================
-- UP MIGRATION (Apply fix)
-- =============================================================

-- Drop existing views so we can recreate them with WITH parameters
DROP VIEW IF EXISTS v_duplicate_files;
DROP VIEW IF EXISTS v_stale_files;

-- 1. Recreate v_duplicate_files with SECURITY INVOKER
CREATE VIEW v_duplicate_files 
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

-- 2. Recreate v_stale_files with SECURITY INVOKER
CREATE VIEW v_stale_files 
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
-- DOWN MIGRATION (Rollback fix)
-- =============================================================
/*
-- To rollback, uncomment and run:

DROP VIEW IF EXISTS v_duplicate_files;
DROP VIEW IF EXISTS v_stale_files;

-- Recreate v_duplicate_files back as default SECURITY DEFINER views
CREATE VIEW v_duplicate_files AS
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

CREATE VIEW v_stale_files AS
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
*/
