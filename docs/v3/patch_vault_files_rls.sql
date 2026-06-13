-- Patch: Vault Files RLS Policy Fixes
-- Description: Establishes a helper function to validate granular user access levels (viewer, contributor, admin)
--              and updates SELECT, INSERT, and DELETE RLS policies on vault_files.

-- Helper: Verify if a user possesses one of the specified access levels for a vault
CREATE OR REPLACE FUNCTION public.has_vault_access_level(check_vault_id UUID, allowed_levels TEXT[])
RETURNS BOOLEAN
LANGUAGE sql SECURITY DEFINER STABLE
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.vault_permissions 
    WHERE vault_id = check_vault_id 
    AND user_id = auth.uid()
    AND access_level = ANY(allowed_levels)
  );
$$;

-- SELECT policy: Vault owner, group member, or shared vault permission holder
DROP POLICY IF EXISTS "vault_files_select" ON public.vault_files;
CREATE POLICY "vault_files_select" ON public.vault_files FOR SELECT TO authenticated
USING (
  public.get_vault_owner(vault_id) = auth.uid()
  OR public.is_group_member(public.get_vault_group(vault_id))
  OR public.has_vault_permission(vault_id)
);

-- INSERT policy: Uploaders can add files if owner, group member, or contributor/admin
DROP POLICY IF EXISTS "vault_files_insert" ON public.vault_files;
CREATE POLICY "vault_files_insert" ON public.vault_files FOR INSERT TO authenticated
WITH CHECK (
  uploaded_by = auth.uid()
  AND (
    public.get_vault_owner(vault_id) = auth.uid()
    OR public.is_group_member(public.get_vault_group(vault_id))
    OR public.has_vault_access_level(vault_id, ARRAY['contributor', 'admin'])
  )
);

-- DELETE policy: Uploaders, owners, group admins, or vault admins can delete files
DROP POLICY IF EXISTS "vault_files_delete" ON public.vault_files;
CREATE POLICY "vault_files_delete" ON public.vault_files FOR DELETE TO authenticated
USING (
  uploaded_by = auth.uid()
  OR public.get_vault_owner(vault_id) = auth.uid()
  OR public.is_group_admin(public.get_vault_group(vault_id))
  OR public.has_vault_access_level(vault_id, ARRAY['admin'])
  OR (uploaded_by = auth.uid() AND public.has_vault_access_level(vault_id, ARRAY['contributor']))
);
