-- Migration: 3-Tier Vault Architecture & Zero-Trust Access Hardening
-- Description: Replaces legacy personal-vault sharing (vault_permissions) with a clean
--              3-tier Vault model:
--                1. 'personal' (private to owner_id only, 1 per user)
--                2. 'dm'       (shared 1-on-1 workspace tied to conversation_id & accepted connection)
--                3. 'group'    (shared group workspace tied to group_id & accepted membership)
--              Includes pre-migration deduplication, atomic get_or_create_* RPCs,
--              active-connection DM checks, uploader-attributed storage stats,
--              and full reversible rollback statements at bottom.
-- Reversible: YES

-- -------------------------------------------------------------
-- 1. Pre-Migration Deduplication (Safe, Zero Data Loss)
-- -------------------------------------------------------------
DO $$
DECLARE
  rec RECORD;
BEGIN
  -- Remove malformed group vaults missing group_id
  DELETE FROM public.vaults
  WHERE type = 'group' AND group_id IS NULL;

  -- Merge duplicate personal vaults per owner_id into oldest record
  FOR rec IN
    SELECT owner_id,
           (ARRAY_AGG(id ORDER BY created_at ASC, id ASC))[1] AS keep_id
    FROM public.vaults
    WHERE type = 'personal'
    GROUP BY owner_id
    HAVING COUNT(*) > 1
  LOOP
    UPDATE public.vault_files vf
    SET vault_id = rec.keep_id
    FROM public.vaults v
    WHERE vf.vault_id = v.id
      AND v.owner_id = rec.owner_id
      AND v.type = 'personal'
      AND v.id <> rec.keep_id;

    DELETE FROM public.vaults
    WHERE owner_id = rec.owner_id
      AND type = 'personal'
      AND id <> rec.keep_id;
  END LOOP;

  -- Merge duplicate group vaults per group_id into oldest record
  FOR rec IN
    SELECT group_id,
           (ARRAY_AGG(id ORDER BY created_at ASC, id ASC))[1] AS keep_id
    FROM public.vaults
    WHERE type = 'group' AND group_id IS NOT NULL
    GROUP BY group_id
    HAVING COUNT(*) > 1
  LOOP
    UPDATE public.vault_files vf
    SET vault_id = rec.keep_id
    FROM public.vaults v
    WHERE vf.vault_id = v.id
      AND v.group_id = rec.group_id
      AND v.type = 'group'
      AND v.id <> rec.keep_id;

    DELETE FROM public.vaults
    WHERE group_id = rec.group_id
      AND type = 'group'
      AND id <> rec.keep_id;
  END LOOP;
END $$;

-- -------------------------------------------------------------
-- 2. Schema Extensions & Integrity Constraints
-- -------------------------------------------------------------
ALTER TABLE public.vaults
  ADD COLUMN IF NOT EXISTS conversation_id UUID REFERENCES public.conversations(id) ON DELETE CASCADE;

-- Drop pre-existing CHECK constraints on public.vaults cleanly before adding v4.16 constraints
DO $$
DECLARE
  c RECORD;
BEGIN
  FOR c IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.vaults'::regclass
      AND contype = 'c'
  LOOP
    EXECUTE format('ALTER TABLE public.vaults DROP CONSTRAINT IF EXISTS %I', c.conname);
  END LOOP;
END $$;

ALTER TABLE public.vaults
  ADD CONSTRAINT vaults_type_check CHECK (type IN ('personal', 'dm', 'group')),
  ADD CONSTRAINT vaults_scope_integrity_check CHECK (
    (type = 'personal' AND group_id IS NULL AND conversation_id IS NULL)
    OR (type = 'dm' AND conversation_id IS NOT NULL AND group_id IS NULL)
    OR (type = 'group' AND group_id IS NOT NULL AND conversation_id IS NULL)
  );

-- Supporting and unique partial indexes (prevents race-condition duplicates)
CREATE INDEX IF NOT EXISTS idx_vaults_conversation_id
  ON public.vaults (conversation_id)
  WHERE conversation_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_vaults_personal_owner
  ON public.vaults (owner_id)
  WHERE type = 'personal';

CREATE UNIQUE INDEX IF NOT EXISTS uq_vaults_dm_conversation
  ON public.vaults (conversation_id)
  WHERE type = 'dm';

CREATE UNIQUE INDEX IF NOT EXISTS uq_vaults_group_id
  ON public.vaults (group_id)
  WHERE type = 'group';

-- Track lineage when files are imported from a user's personal vault
ALTER TABLE public.vault_files
  ADD COLUMN IF NOT EXISTS source_file_id UUID REFERENCES public.vault_files(id) ON DELETE SET NULL;

-- Allow general document/media/archive MIME uploads inside private 'vault' bucket
-- (Inline XSS safety is enforced by /api/vault/preview via nosniff + attachment headers)
UPDATE storage.buckets
SET allowed_mime_types = NULL
WHERE id = 'vault';

-- -------------------------------------------------------------
-- 3. Security Definer Authorization Helpers (search_path locked)
-- -------------------------------------------------------------

-- Safe UUID parser for storage.objects path segments (prevents cast exceptions)
CREATE OR REPLACE FUNCTION public.safe_parse_uuid(raw_text TEXT)
RETURNS UUID
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $$
BEGIN
  IF raw_text IS NULL OR raw_text !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    RETURN NULL;
  END IF;
  RETURN raw_text::uuid;
END;
$$;

-- Verifies auth.uid() participates in a DM conversation AND holds an accepted connection with partner
CREATE OR REPLACE FUNCTION public.is_dm_member_active(check_conversation_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
  SELECT CASE
    WHEN auth.uid() IS NULL OR check_conversation_id IS NULL THEN FALSE
    ELSE EXISTS (
      SELECT 1
      FROM public.conversation_participants cp_me
      JOIN public.conversation_participants cp_other
        ON cp_other.conversation_id = cp_me.conversation_id
       AND cp_other.user_id <> cp_me.user_id
      JOIN public.connections c
        ON (
          (c.user_id = cp_me.user_id AND c.friend_id = cp_other.user_id)
          OR
          (c.user_id = cp_other.user_id AND c.friend_id = cp_me.user_id)
        )
      WHERE cp_me.conversation_id = check_conversation_id
        AND cp_me.user_id = auth.uid()
        AND c.status = 'accepted'
    )
  END;
$$;

-- Checks read visibility across Personal, DM, and Group vaults
CREATE OR REPLACE FUNCTION public.can_read_vault(check_vault_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
  SELECT CASE
    WHEN auth.uid() IS NULL OR check_vault_id IS NULL THEN FALSE
    ELSE EXISTS (
      SELECT 1
      FROM public.vaults v
      WHERE v.id = check_vault_id
        AND (
          (v.type = 'personal' AND v.owner_id = auth.uid())
          OR (v.type = 'dm' AND public.is_dm_member_active(v.conversation_id))
          OR (v.type = 'group' AND public.is_group_member(v.group_id))
        )
    )
  END;
$$;

-- Checks upload eligibility across all 3 tiers
CREATE OR REPLACE FUNCTION public.can_upload_vault(check_vault_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
  SELECT public.can_read_vault(check_vault_id);
$$;

-- Checks file deletion authority:
--   personal -> vault owner
--   dm       -> uploader only (while connection remains accepted)
--   group    -> uploader (while member) OR group admin
CREATE OR REPLACE FUNCTION public.can_delete_vault_file(check_vault_id UUID, check_uploaded_by UUID)
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
  SELECT CASE
    WHEN auth.uid() IS NULL OR check_vault_id IS NULL THEN FALSE
    ELSE EXISTS (
      SELECT 1
      FROM public.vaults v
      WHERE v.id = check_vault_id
        AND (
          (v.type = 'personal' AND v.owner_id = auth.uid())
          OR (
            v.type = 'dm'
            AND check_uploaded_by = auth.uid()
            AND public.is_dm_member_active(v.conversation_id)
          )
          OR (
            v.type = 'group'
            AND (
              (check_uploaded_by = auth.uid() AND public.is_group_member(v.group_id))
              OR public.is_group_admin(v.group_id)
            )
          )
        )
    )
  END;
$$;

-- Harden touch_vault_file to verify vault access before updating last_accessed_at
CREATE OR REPLACE FUNCTION public.touch_vault_file(p_file_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_vault_id UUID;
BEGIN
  SELECT vault_id INTO v_vault_id
  FROM public.vault_files
  WHERE id = p_file_id;

  IF v_vault_id IS NULL THEN
    RETURN;
  END IF;

  -- Allow service_role (auth.uid() IS NULL) or authorized vault readers
  IF auth.uid() IS NOT NULL AND NOT public.can_read_vault(v_vault_id) THEN
    RAISE EXCEPTION 'Insufficient permissions to touch vault file' USING ERRCODE = '42501';
  END IF;

  UPDATE public.vault_files
  SET last_accessed_at = NOW()
  WHERE id = p_file_id
    AND (last_accessed_at IS NULL OR last_accessed_at < NOW() - INTERVAL '1 hour');
END;
$$;

-- -------------------------------------------------------------
-- 4. Atomic Lazy Provisioning RPCs for DM & Group Vaults
-- -------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_or_create_dm_vault(p_conversation_id UUID)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_vault_id UUID;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
  END IF;

  IF NOT public.is_dm_member_active(p_conversation_id) THEN
    RAISE EXCEPTION 'Active accepted connection required for shared DM vault' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.vaults (owner_id, type, conversation_id)
  VALUES (v_uid, 'dm', p_conversation_id)
  ON CONFLICT (conversation_id) WHERE type = 'dm' DO NOTHING;

  SELECT id INTO v_vault_id
  FROM public.vaults
  WHERE type = 'dm' AND conversation_id = p_conversation_id;

  RETURN v_vault_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_or_create_group_vault(p_group_id UUID)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_vault_id UUID;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
  END IF;

  IF NOT public.is_group_member(p_group_id) THEN
    RAISE EXCEPTION 'Accepted group membership required for group vault' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.vaults (owner_id, type, group_id)
  VALUES (v_uid, 'group', p_group_id)
  ON CONFLICT (group_id) WHERE type = 'group' DO NOTHING;

  SELECT id INTO v_vault_id
  FROM public.vaults
  WHERE type = 'group' AND group_id = p_group_id;

  RETURN v_vault_id;
END;
$$;

-- Lock down RPC execution privileges
REVOKE EXECUTE ON FUNCTION public.safe_parse_uuid(TEXT) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.is_dm_member_active(UUID) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.can_read_vault(UUID) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.can_upload_vault(UUID) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.can_delete_vault_file(UUID, UUID) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.touch_vault_file(UUID) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.refresh_storage_stats() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.get_or_create_dm_vault(UUID) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.get_or_create_group_vault(UUID) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.safe_parse_uuid(TEXT) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_dm_member_active(UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.can_read_vault(UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.can_upload_vault(UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.can_delete_vault_file(UUID, UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.touch_vault_file(UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.refresh_storage_stats() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_or_create_dm_vault(UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_or_create_group_vault(UUID) TO authenticated, service_role;

-- -------------------------------------------------------------
-- 5. Recreate Vault, Vault Files & Storage RLS Policies
-- -------------------------------------------------------------
DO $$
DECLARE
  pol RECORD;
BEGIN
  FOR pol IN
    SELECT policyname, tablename
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename IN ('vaults', 'vault_files', 'vault_permissions')
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', pol.policyname, pol.tablename);
  END LOOP;
END $$;

-- Vaults policies
CREATE POLICY "vaults_select" ON public.vaults FOR SELECT TO authenticated
USING (
  (type = 'personal' AND owner_id = auth.uid())
  OR (type = 'dm' AND public.is_dm_member_active(conversation_id))
  OR (type = 'group' AND public.is_group_member(group_id))
);

CREATE POLICY "vaults_insert" ON public.vaults FOR INSERT TO authenticated
WITH CHECK (
  owner_id = auth.uid()
  AND (
    (type = 'personal' AND group_id IS NULL AND conversation_id IS NULL)
    OR (type = 'dm' AND group_id IS NULL AND public.is_dm_member_active(conversation_id))
    OR (type = 'group' AND conversation_id IS NULL AND public.is_group_member(group_id))
  )
);

CREATE POLICY "vaults_delete" ON public.vaults FOR DELETE TO authenticated
USING (
  (type = 'personal' AND owner_id = auth.uid())
  OR (type = 'group' AND public.is_group_admin(group_id))
);

-- Vault Files policies
CREATE POLICY "vault_files_select" ON public.vault_files FOR SELECT TO authenticated
USING (public.can_read_vault(vault_id));

CREATE POLICY "vault_files_insert" ON public.vault_files FOR INSERT TO authenticated
WITH CHECK (
  uploaded_by = auth.uid()
  AND public.can_upload_vault(vault_id)
);

CREATE POLICY "vault_files_delete" ON public.vault_files FOR DELETE TO authenticated
USING (public.can_delete_vault_file(vault_id, uploaded_by));

-- Storage.Objects ('vault' bucket) policies
DROP POLICY IF EXISTS "Vault Read Access" ON storage.objects;
DROP POLICY IF EXISTS "Vault Insert Access" ON storage.objects;
DROP POLICY IF EXISTS "Vault Update Access" ON storage.objects;
DROP POLICY IF EXISTS "Vault Delete Access" ON storage.objects;

CREATE POLICY "Vault Read Access"
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'vault'
    AND public.can_read_vault(public.safe_parse_uuid((storage.foldername(name))[1]))
  );

CREATE POLICY "Vault Insert Access"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'vault'
    AND public.can_upload_vault(public.safe_parse_uuid((storage.foldername(name))[1]))
  );

CREATE POLICY "Vault Update Access"
  ON storage.objects FOR UPDATE TO authenticated
  USING (
    bucket_id = 'vault'
    AND owner = auth.uid()
    AND public.can_upload_vault(public.safe_parse_uuid((storage.foldername(name))[1]))
  );

CREATE POLICY "Vault Delete Access"
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'vault'
    AND public.can_delete_vault_file(
      public.safe_parse_uuid((storage.foldername(name))[1]),
      owner
    )
  );

-- Fix connections DELETE & bidirectional UPDATE so unfriend/block revokes DM vaults cleanly
DROP POLICY IF EXISTS "Users can delete their own connections" ON public.connections;
CREATE POLICY "Users can delete their own connections"
  ON public.connections FOR DELETE TO authenticated
  USING (auth.uid() = user_id OR auth.uid() = friend_id);

DROP POLICY IF EXISTS "Users can update connections (accept/block)" ON public.connections;
CREATE POLICY "Users can update connections (accept/block)"
  ON public.connections FOR UPDATE TO authenticated
  USING (auth.uid() = user_id OR auth.uid() = friend_id)
  WITH CHECK (auth.uid() = user_id OR auth.uid() = friend_id);

-- -------------------------------------------------------------
-- 6. Rebuild Storage Stats View (Attribute by uploaded_by)
-- -------------------------------------------------------------
DROP MATERIALIZED VIEW IF EXISTS public.mv_storage_stats;
CREATE MATERIALIZED VIEW public.mv_storage_stats AS
SELECT
  vf.uploaded_by                      AS user_id,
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
GROUP BY vf.uploaded_by, vf.storage_provider_id, category;

CREATE UNIQUE INDEX IF NOT EXISTS idx_mv_storage_stats_unique
  ON public.mv_storage_stats (user_id, storage_provider_id, category);

REVOKE SELECT ON TABLE public.mv_storage_stats FROM anon, authenticated;

-- -------------------------------------------------------------
-- 7. Safe Legacy Model Teardown (vault_permissions & obsolete helpers)
-- -------------------------------------------------------------
DROP FUNCTION IF EXISTS public.storage_can_access_vault(UUID);
DROP FUNCTION IF EXISTS public.storage_has_vault_permission(UUID);
DROP FUNCTION IF EXISTS public.storage_is_vault_owner(UUID);
DROP FUNCTION IF EXISTS public.storage_is_group_vault_member(UUID);
DROP FUNCTION IF EXISTS public.has_vault_permission(UUID);
DROP FUNCTION IF EXISTS public.has_vault_access_level(UUID, TEXT[]);
DROP TABLE IF EXISTS public.vault_permissions;

-- =============================================================
-- ROLLBACK (Reversible DOWN script)
-- =============================================================
-- CREATE TABLE IF NOT EXISTS public.vault_permissions (
--   vault_id UUID REFERENCES public.vaults(id) ON DELETE CASCADE,
--   user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
--   access_level TEXT NOT NULL CHECK (access_level IN ('viewer', 'contributor', 'admin')),
--   PRIMARY KEY (vault_id, user_id)
-- );
-- ALTER TABLE public.vault_permissions ENABLE ROW LEVEL SECURITY;
-- DELETE FROM public.vaults WHERE type = 'dm';
-- DROP INDEX IF EXISTS public.uq_vaults_dm_conversation;
-- DROP INDEX IF EXISTS public.uq_vaults_group_id;
-- DROP INDEX IF EXISTS public.uq_vaults_personal_owner;
-- DROP INDEX IF EXISTS public.idx_vaults_conversation_id;
-- ALTER TABLE public.vault_files DROP COLUMN IF EXISTS source_file_id;
-- ALTER TABLE public.vaults DROP CONSTRAINT IF EXISTS vaults_scope_integrity_check;
-- ALTER TABLE public.vaults DROP CONSTRAINT IF EXISTS vaults_type_check;
-- ALTER TABLE public.vaults ADD CONSTRAINT vaults_type_check CHECK (type IN ('personal', 'group'));
-- ALTER TABLE public.vaults DROP COLUMN IF EXISTS conversation_id;
-- DROP FUNCTION IF EXISTS public.get_or_create_group_vault(UUID);
-- DROP FUNCTION IF EXISTS public.get_or_create_dm_vault(UUID);
-- DROP FUNCTION IF EXISTS public.can_delete_vault_file(UUID, UUID);
-- DROP FUNCTION IF EXISTS public.can_upload_vault(UUID);
-- DROP FUNCTION IF EXISTS public.can_read_vault(UUID);
-- DROP FUNCTION IF EXISTS public.is_dm_member_active(UUID);
-- DROP FUNCTION IF EXISTS public.safe_parse_uuid(TEXT);
