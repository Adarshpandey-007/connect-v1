-- Patch: Fix circular dependencies in Vault, Vault Files, and Vault Permissions RLS Policies
-- Description: Establishes decoupled Security Definer helpers querying vaults directly without checking permissions,
--              breaking the recursive execution loops when evaluating RLS rules.

-- -------------------------------------------------------------
-- 1. Nuking broken circular dependencies
-- -------------------------------------------------------------
DO $$
DECLARE
  pol RECORD;
BEGIN
  FOR pol IN 
    SELECT policyname, tablename FROM pg_policies 
    WHERE tablename IN ('vaults', 'vault_files', 'vault_permissions') 
    AND schemaname = 'public'
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', pol.policyname, pol.tablename);
  END LOOP;
END $$;

-- Drop obsolete helper functions containing circular references
DROP FUNCTION IF EXISTS public.has_vault_access(UUID);
DROP FUNCTION IF EXISTS public.is_vault_owner_or_admin(UUID);
DROP FUNCTION IF EXISTS public.can_upload_to_vault(UUID);

-- -------------------------------------------------------------
-- 2. Decoupled Security Definer Helpers
-- -------------------------------------------------------------

-- Helper: Retrieve owner UUID of a vault (queries public.vaults directly without RLS lookup)
CREATE OR REPLACE FUNCTION public.get_vault_owner(check_vault_id UUID)
RETURNS UUID
LANGUAGE sql SECURITY DEFINER STABLE
AS $$
  SELECT owner_id FROM public.vaults WHERE id = check_vault_id;
$$;

-- Helper: Retrieve associated group UUID for group vaults
CREATE OR REPLACE FUNCTION public.get_vault_group(check_vault_id UUID)
RETURNS UUID
LANGUAGE sql SECURITY DEFINER STABLE
AS $$
  SELECT group_id FROM public.vaults WHERE id = check_vault_id AND type = 'group';
$$;

-- -------------------------------------------------------------
-- 3. Vaults Policies
-- -------------------------------------------------------------

-- SELECT: Vault owner sees personal vault, group members see group vaults
CREATE POLICY "vaults_select" ON public.vaults FOR SELECT TO authenticated
USING (
  owner_id = auth.uid()
  OR (type = 'group' AND public.is_group_member(group_id))
);

-- INSERT: Authenticated users create personal vaults, group admins create group vaults
CREATE POLICY "vaults_insert" ON public.vaults FOR INSERT TO authenticated
WITH CHECK (
  (owner_id = auth.uid() AND type = 'personal')
  OR (type = 'group' AND public.is_group_admin(group_id))
);

-- DELETE: Only vault owner or group admin
CREATE POLICY "vaults_delete" ON public.vaults FOR DELETE TO authenticated
USING (
  owner_id = auth.uid()
  OR (type = 'group' AND public.is_group_admin(group_id))
);

-- -------------------------------------------------------------
-- 4. Vault Files Policies (Resolve circular dependencies via helper functions)
-- -------------------------------------------------------------

-- SELECT: Vault owner, or group member of group vault
CREATE POLICY "vault_files_select" ON public.vault_files FOR SELECT TO authenticated
USING (
  public.get_vault_owner(vault_id) = auth.uid()
  OR public.is_group_member(public.get_vault_group(vault_id))
);

-- INSERT: Vault access holders who are also the file uploaders
CREATE POLICY "vault_files_insert" ON public.vault_files FOR INSERT TO authenticated
WITH CHECK (
  uploaded_by = auth.uid()
  AND (
    public.get_vault_owner(vault_id) = auth.uid()
    OR public.is_group_member(public.get_vault_group(vault_id))
  )
);

-- DELETE: File uploader, vault owner, or group admin
CREATE POLICY "vault_files_delete" ON public.vault_files FOR DELETE TO authenticated
USING (
  uploaded_by = auth.uid()
  OR public.get_vault_owner(vault_id) = auth.uid()
  OR public.is_group_admin(public.get_vault_group(vault_id))
);

-- -------------------------------------------------------------
-- 5. Vault Permissions Policies
-- -------------------------------------------------------------

-- SELECT: Users see their own permissions, or vault owners see all permissions
CREATE POLICY "vault_perms_select" ON public.vault_permissions FOR SELECT TO authenticated
USING (
  user_id = auth.uid()
  OR public.get_vault_owner(vault_id) = auth.uid()
);

-- ALL: Only the vault owner can manage vault permissions
CREATE POLICY "vault_perms_manage" ON public.vault_permissions FOR ALL TO authenticated
USING (
  public.get_vault_owner(vault_id) = auth.uid()
);
