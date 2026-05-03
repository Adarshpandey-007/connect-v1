-- Phase 10: Vault Storage Setup & RLS
-- Run this in your Supabase SQL Editor

-- 1. Ensure the 'vault' bucket exists and is PRIVATE
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types) 
VALUES (
  'vault', 
  'vault', 
  false, 
  5242880000, -- 5GB max file size for raw media
  ARRAY['image/*', 'video/*', 'application/pdf', 'application/zip', 'text/plain']
) 
ON CONFLICT (id) DO UPDATE SET 
  file_size_limit = 5242880000,
  allowed_mime_types = ARRAY['image/*', 'video/*', 'application/pdf', 'application/zip', 'text/plain'];

-- 2. Helper functions for Storage RLS

-- Check if user is the owner of the vault
CREATE OR REPLACE FUNCTION storage_is_vault_owner(check_vault_id UUID)
RETURNS BOOLEAN
LANGUAGE sql SECURITY DEFINER
AS $$
  SELECT EXISTS (
    SELECT 1 FROM vaults
    WHERE id = check_vault_id
    AND owner_id = auth.uid()
  );
$$;

-- Check if user has explicit permissions for the vault
CREATE OR REPLACE FUNCTION storage_has_vault_permission(check_vault_id UUID)
RETURNS BOOLEAN
LANGUAGE sql SECURITY DEFINER
AS $$
  SELECT EXISTS (
    SELECT 1 FROM vault_permissions
    WHERE vault_id = check_vault_id
    AND user_id = auth.uid()
  );
$$;

-- Check if the vault belongs to a group the user is in
CREATE OR REPLACE FUNCTION storage_is_group_vault_member(check_vault_id UUID)
RETURNS BOOLEAN
LANGUAGE sql SECURITY DEFINER
AS $$
  SELECT EXISTS (
    SELECT 1 FROM vaults v
    JOIN group_members gm ON v.group_id = gm.group_id
    WHERE v.id = check_vault_id
    AND gm.user_id = auth.uid()
    AND gm.status = 'accepted'
    AND v.type = 'group'
  );
$$;

-- Unified check
CREATE OR REPLACE FUNCTION storage_can_access_vault(check_vault_id UUID)
RETURNS BOOLEAN
LANGUAGE sql SECURITY DEFINER
AS $$
  SELECT storage_is_vault_owner(check_vault_id) 
      OR storage_has_vault_permission(check_vault_id)
      OR storage_is_group_vault_member(check_vault_id);
$$;

-- 3. Storage Policies

-- Drop existing if any
DROP POLICY IF EXISTS "Vault Read Access" ON storage.objects;
DROP POLICY IF EXISTS "Vault Insert Access" ON storage.objects;
DROP POLICY IF EXISTS "Vault Update Access" ON storage.objects;
DROP POLICY IF EXISTS "Vault Delete Access" ON storage.objects;

-- Note: Storage objects use path format: 'vault_id/filename.ext'
-- So (storage.foldername(name))[1] gets the vault_id

-- READ
CREATE POLICY "Vault Read Access"
ON storage.objects FOR SELECT
USING (
  bucket_id = 'vault' 
  AND storage_can_access_vault( (storage.foldername(name))[1]::uuid )
);

-- INSERT
CREATE POLICY "Vault Insert Access"
ON storage.objects FOR INSERT
WITH CHECK (
  bucket_id = 'vault' 
  AND storage_can_access_vault( (storage.foldername(name))[1]::uuid )
);

-- UPDATE
CREATE POLICY "Vault Update Access"
ON storage.objects FOR UPDATE
USING (
  bucket_id = 'vault' 
  AND storage_can_access_vault( (storage.foldername(name))[1]::uuid )
);

-- DELETE
CREATE POLICY "Vault Delete Access"
ON storage.objects FOR DELETE
USING (
  bucket_id = 'vault' 
  AND storage_can_access_vault( (storage.foldername(name))[1]::uuid )
);
