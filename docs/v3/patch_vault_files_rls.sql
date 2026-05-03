-- Fix vault_files policies to allow shared users to see and upload files

-- Helper to check if a user has a specific access level
CREATE OR REPLACE FUNCTION has_vault_access_level(check_vault_id UUID, allowed_levels TEXT[])
RETURNS BOOLEAN
LANGUAGE sql SECURITY DEFINER STABLE
AS $$
  SELECT EXISTS (
    SELECT 1 FROM vault_permissions 
    WHERE vault_id = check_vault_id 
    AND user_id = auth.uid()
    AND access_level = ANY(allowed_levels)
  );
$$;

-- UPDATE SELECT POLICY
DROP POLICY IF EXISTS "vault_files_select" ON vault_files;
CREATE POLICY "vault_files_select" ON vault_files FOR SELECT
USING (
  get_vault_owner(vault_id) = auth.uid()
  OR is_group_member(get_vault_group(vault_id))
  OR has_vault_permission(vault_id)
);

-- UPDATE INSERT POLICY
DROP POLICY IF EXISTS "vault_files_insert" ON vault_files;
CREATE POLICY "vault_files_insert" ON vault_files FOR INSERT
WITH CHECK (
  uploaded_by = auth.uid()
  AND (
    get_vault_owner(vault_id) = auth.uid()
    OR is_group_member(get_vault_group(vault_id))
    OR has_vault_access_level(vault_id, ARRAY['contributor', 'admin'])
  )
);

-- UPDATE DELETE POLICY
DROP POLICY IF EXISTS "vault_files_delete" ON vault_files;
CREATE POLICY "vault_files_delete" ON vault_files FOR DELETE
USING (
  uploaded_by = auth.uid()
  OR get_vault_owner(vault_id) = auth.uid()
  OR is_group_admin(get_vault_group(vault_id))
  OR has_vault_access_level(vault_id, ARRAY['admin'])
  OR (uploaded_by = auth.uid() AND has_vault_access_level(vault_id, ARRAY['contributor']))
);
