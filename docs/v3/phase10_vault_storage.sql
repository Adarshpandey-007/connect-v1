-- Phase 10: Vault Storage Setup & RLS Policies
-- Description: Registers a private 'vault' storage bucket and configures security policies
--              on storage.objects to validate folder ownership prior to reads/writes.

-- -------------------------------------------------------------
-- 1. Storage Bucket Creation
-- -------------------------------------------------------------

-- Create private storage bucket for secure group/personal vaults
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types) 
VALUES (
  'vault', 
  'vault', 
  false, 
  5242880000, -- 5GB max file size
  ARRAY['image/*', 'video/*', 'application/pdf', 'application/zip', 'text/plain']
) 
ON CONFLICT (id) DO UPDATE SET 
  file_size_limit = 5242880000,
  allowed_mime_types = ARRAY['image/*', 'video/*', 'application/pdf', 'application/zip', 'text/plain'];

-- -------------------------------------------------------------
-- 2. Security Definer helper functions
-- -------------------------------------------------------------

-- Check if user is the owner of the vault
CREATE OR REPLACE FUNCTION public.storage_is_vault_owner(check_vault_id UUID)
RETURNS BOOLEAN
LANGUAGE sql SECURITY DEFINER STABLE
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.vaults
    WHERE id = check_vault_id
    AND owner_id = auth.uid()
  );
$$;

-- Check if user has explicit permissions for the vault
CREATE OR REPLACE FUNCTION public.storage_has_vault_permission(check_vault_id UUID)
RETURNS BOOLEAN
LANGUAGE sql SECURITY DEFINER STABLE
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.vault_permissions
    WHERE vault_id = check_vault_id
    AND user_id = auth.uid()
  );
$$;

-- Check if the vault belongs to a group the user is in
CREATE OR REPLACE FUNCTION public.storage_is_group_vault_member(check_vault_id UUID)
RETURNS BOOLEAN
LANGUAGE sql SECURITY DEFINER STABLE
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.vaults v
    JOIN public.group_members gm ON v.group_id = gm.group_id
    WHERE v.id = check_vault_id
    AND gm.user_id = auth.uid()
    AND gm.status = 'accepted'
    AND v.type = 'group'
  );
$$;

-- Unified check aggregating owner, permissions, and group membership checks
CREATE OR REPLACE FUNCTION public.storage_can_access_vault(check_vault_id UUID)
RETURNS BOOLEAN
LANGUAGE sql SECURITY DEFINER STABLE
AS $$
  SELECT public.storage_is_vault_owner(check_vault_id) 
      OR public.storage_has_vault_permission(check_vault_id)
      OR public.storage_is_group_vault_member(check_vault_id);
$$;

-- -------------------------------------------------------------
-- 3. Storage Policies on storage.objects
-- -------------------------------------------------------------

-- Drop pre-existing vault storage policies
DROP POLICY IF EXISTS "Vault Read Access" ON storage.objects;
DROP POLICY IF EXISTS "Vault Insert Access" ON storage.objects;
DROP POLICY IF EXISTS "Vault Update Access" ON storage.objects;
DROP POLICY IF EXISTS "Vault Delete Access" ON storage.objects;

-- Note: Storage paths are structured as 'vault_id/filename.ext'
-- (storage.foldername(name))[1] retrieves the vault UUID segment

-- SELECT: Read access
CREATE POLICY "Vault Read Access"
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'vault' 
    AND public.storage_can_access_vault( (storage.foldername(name))[1]::uuid )
  );

-- INSERT: Write access
CREATE POLICY "Vault Insert Access"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'vault' 
    AND public.storage_can_access_vault( (storage.foldername(name))[1]::uuid )
  );

-- UPDATE: Replacement access
CREATE POLICY "Vault Update Access"
  ON storage.objects FOR UPDATE TO authenticated
  USING (
    bucket_id = 'vault' 
    AND public.storage_can_access_vault( (storage.foldername(name))[1]::uuid )
  );

-- DELETE: Removal access
CREATE POLICY "Vault Delete Access"
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'vault' 
    AND public.storage_can_access_vault( (storage.foldername(name))[1]::uuid )
  );
