-- DEFINITIVE FIX: Drop ALL group_members policies and recreate cleanly
-- Run this in Supabase SQL Editor

-- Step 1: Drop every existing policy on group_members
DO $$
DECLARE
  pol RECORD;
BEGIN
  FOR pol IN
    SELECT policyname FROM pg_policies WHERE tablename = 'group_members'
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON group_members', pol.policyname);
  END LOOP;
END $$;

-- Step 2: Ensure helper functions exist
CREATE OR REPLACE FUNCTION is_group_member(check_group_id UUID)
RETURNS BOOLEAN
LANGUAGE sql SECURITY DEFINER
AS $$
  SELECT EXISTS (
    SELECT 1 FROM group_members
    WHERE group_id = check_group_id
    AND user_id = auth.uid()
    AND status = 'accepted'
  );
$$;

CREATE OR REPLACE FUNCTION is_group_admin(check_group_id UUID)
RETURNS BOOLEAN
LANGUAGE sql SECURITY DEFINER
AS $$
  SELECT EXISTS (
    SELECT 1 FROM group_members
    WHERE group_id = check_group_id
    AND user_id = auth.uid()
    AND role = 'admin'
    AND status = 'accepted'
  );
$$;

-- Step 3: Recreate all policies cleanly

-- SELECT: Accepted members see all group members. Pending users see their own row.
CREATE POLICY "gm_select" ON group_members FOR SELECT
USING (
  is_group_member(group_id)
  OR (user_id = auth.uid())
);

-- INSERT: Any authenticated user can be inserted (controlled by app logic)
CREATE POLICY "gm_insert" ON group_members FOR INSERT
WITH CHECK ( auth.role() = 'authenticated' );

-- UPDATE: Users can update their OWN row (accept invite), admins can update others
CREATE POLICY "gm_update" ON group_members FOR UPDATE
USING ( user_id = auth.uid() OR is_group_admin(group_id) )
WITH CHECK ( user_id = auth.uid() OR is_group_admin(group_id) );

-- DELETE: Users can delete their OWN row (leave), admins can delete others
CREATE POLICY "gm_delete" ON group_members FOR DELETE
USING ( user_id = auth.uid() OR is_group_admin(group_id) );
