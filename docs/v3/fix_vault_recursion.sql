-- DEFINITIVE FIX: Vault RLS - Zero circular references
-- Run this in your Supabase SQL Editor

-- Step 1: Nuke ALL existing policies on all 3 tables
DO $$
DECLARE
  pol RECORD;
BEGIN
  FOR pol IN SELECT policyname, tablename FROM pg_policies WHERE tablename IN ('vaults', 'vault_files', 'vault_permissions')
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON %I', pol.policyname, pol.tablename);
  END LOOP;
END $$;

-- Drop old helper functions that had circular deps
DROP FUNCTION IF EXISTS has_vault_access(UUID);
DROP FUNCTION IF EXISTS is_vault_owner_or_admin(UUID);
DROP FUNCTION IF EXISTS can_upload_to_vault(UUID);

-- Step 2: Create ONE simple helper (queries only `vaults` - no vault_permissions!)
CREATE OR REPLACE FUNCTION get_vault_owner(check_vault_id UUID)
RETURNS UUID
LANGUAGE sql SECURITY DEFINER STABLE
AS $$
  SELECT owner_id FROM vaults WHERE id = check_vault_id;
$$;

CREATE OR REPLACE FUNCTION get_vault_group(check_vault_id UUID)
RETURNS UUID
LANGUAGE sql SECURITY DEFINER STABLE
AS $$
  SELECT group_id FROM vaults WHERE id = check_vault_id AND type = 'group';
$$;

-- =========================================
-- Step 3: VAULTS table policies (simple, no cross-table)
-- =========================================

-- SELECT: Owner sees personal vault, group members see group vaults
CREATE POLICY "vaults_select" ON vaults FOR SELECT
USING (
  owner_id = auth.uid()
  OR (type = 'group' AND is_group_member(group_id))
);

-- INSERT: Users create personal vaults, group admins create group vaults
CREATE POLICY "vaults_insert" ON vaults FOR INSERT
WITH CHECK (
  (owner_id = auth.uid() AND type = 'personal')
  OR (type = 'group' AND is_group_admin(group_id))
);

-- DELETE: Only vault owner or group admin
CREATE POLICY "vaults_delete" ON vaults FOR DELETE
USING (
  owner_id = auth.uid()
  OR (type = 'group' AND is_group_admin(group_id))
);

-- =========================================
-- Step 4: VAULT_FILES policies (reference vaults via SECURITY DEFINER)
-- =========================================

-- SELECT: Vault owner, or group member of group vault
CREATE POLICY "vault_files_select" ON vault_files FOR SELECT
USING (
  get_vault_owner(vault_id) = auth.uid()
  OR is_group_member(get_vault_group(vault_id))
);

-- INSERT: Same access + must be the uploader
CREATE POLICY "vault_files_insert" ON vault_files FOR INSERT
WITH CHECK (
  uploaded_by = auth.uid()
  AND (
    get_vault_owner(vault_id) = auth.uid()
    OR is_group_member(get_vault_group(vault_id))
  )
);

-- DELETE: Uploader or vault owner or group admin
CREATE POLICY "vault_files_delete" ON vault_files FOR DELETE
USING (
  uploaded_by = auth.uid()
  OR get_vault_owner(vault_id) = auth.uid()
  OR is_group_admin(get_vault_group(vault_id))
);

-- =========================================
-- Step 5: VAULT_PERMISSIONS policies (reference vaults ONLY, never self)
-- =========================================

-- SELECT: Users see their own permissions, or vault owner sees all
CREATE POLICY "vault_perms_select" ON vault_permissions FOR SELECT
USING (
  user_id = auth.uid()
  OR get_vault_owner(vault_id) = auth.uid()
);

-- INSERT/UPDATE/DELETE: Only the vault owner can manage permissions
CREATE POLICY "vault_perms_manage" ON vault_permissions
FOR ALL
USING (
  get_vault_owner(vault_id) = auth.uid()
);
