-- Add permission check back to Vaults table safely
CREATE OR REPLACE FUNCTION has_vault_permission(check_vault_id UUID)
RETURNS BOOLEAN
LANGUAGE sql SECURITY DEFINER STABLE
AS $$
  SELECT EXISTS (SELECT 1 FROM vault_permissions WHERE vault_id = check_vault_id AND user_id = auth.uid());
$$;

DROP POLICY IF EXISTS "vaults_select" ON vaults;
CREATE POLICY "vaults_select" ON vaults FOR SELECT
USING (
  owner_id = auth.uid()
  OR (type = 'group' AND is_group_member(group_id))
  OR has_vault_permission(id)
);
