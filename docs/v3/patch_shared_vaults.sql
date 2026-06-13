-- Patch: Shared Vaults Permissions
-- Description: Adds a permission validation helper to check explicit permissions
--              and updates the vaults SELECT policy to grant access based on it.

-- Helper: Verify if a user has explicit permissions granted for a vault
CREATE OR REPLACE FUNCTION public.has_vault_permission(check_vault_id UUID)
RETURNS BOOLEAN
LANGUAGE sql SECURITY DEFINER STABLE
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.vault_permissions 
    WHERE vault_id = check_vault_id 
    AND user_id = auth.uid()
  );
$$;

-- Update SELECT policy for vaults: check owner, group membership, or explicit permissions
DROP POLICY IF EXISTS "vaults_select" ON public.vaults;
CREATE POLICY "vaults_select" ON public.vaults FOR SELECT TO authenticated
USING (
  owner_id = auth.uid()
  OR (type = 'group' AND public.is_group_member(group_id))
  OR public.has_vault_permission(id)
);
