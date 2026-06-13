-- Migration: Connect V4 Views Security Definer Remediation
-- Description: Recreates helper views to resolve the "security_definer_view" warning.
--              By default, PostgreSQL views run with the privileges of the defining user (Security Definer).
--              Explicitly declaring WITH (security_invoker = true) ensures that views enforce the active 
--              querying user's RLS policies, preventing privilege escalation over HTTP APIs.

-- -------------------------------------------------------------
-- 1. Remediation: Recreate Views with Security Invoker Rights
-- -------------------------------------------------------------

-- Drop existing views to allow alteration of parameter properties
DROP VIEW IF EXISTS public.v_duplicate_files;
DROP VIEW IF EXISTS public.v_stale_files;

-- Recreate duplicate files detection view with strict caller rights
CREATE VIEW public.v_duplicate_files 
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

-- Recreate stale files cleanup view with strict caller rights
CREATE VIEW public.v_stale_files 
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
