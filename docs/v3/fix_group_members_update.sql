-- Patch: Fix Group Members Update and Leave Policies
-- Description: Standardizes update and delete policies for group membership tracking.
--              Implements is_group_member and is_group_admin helper functions to prevent recursion.

-- -------------------------------------------------------------
-- 1. Clean Up existing policies
-- -------------------------------------------------------------
DO $$
DECLARE
  pol RECORD;
BEGIN
  FOR pol IN
    SELECT policyname FROM pg_policies WHERE tablename = 'group_members' AND schemaname = 'public'
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.group_members', pol.policyname);
  END LOOP;
END $$;

-- -------------------------------------------------------------
-- 2. Security Definer Helper Functions
-- -------------------------------------------------------------

-- Helper: Verify if a user is an accepted group member
CREATE OR REPLACE FUNCTION public.is_group_member(check_group_id UUID)
RETURNS BOOLEAN
LANGUAGE sql SECURITY DEFINER STABLE
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.group_members
    WHERE group_id = check_group_id
    AND user_id = auth.uid()
    AND status = 'accepted'
  );
$$;

-- Helper: Verify if a user is an accepted group admin
CREATE OR REPLACE FUNCTION public.is_group_admin(check_group_id UUID)
RETURNS BOOLEAN
LANGUAGE sql SECURITY DEFINER STABLE
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.group_members
    WHERE group_id = check_group_id
    AND user_id = auth.uid()
    AND role = 'admin'
    AND status = 'accepted'
  );
$$;

-- -------------------------------------------------------------
-- 3. Group Members Policies
-- -------------------------------------------------------------

-- SELECT: Accepted members see all group members; pending users see their own row
CREATE POLICY "gm_select" ON public.group_members FOR SELECT TO authenticated
USING (
  public.is_group_member(group_id)
  OR (user_id = auth.uid())
);

-- INSERT: Authenticated users can insert invitations (controlled via application endpoints)
CREATE POLICY "gm_insert" ON public.group_members FOR INSERT TO authenticated
WITH CHECK ( auth.role() = 'authenticated' );

-- UPDATE: Users can accept their own invitation; group admins can modify memberships/roles
CREATE POLICY "gm_update" ON public.group_members FOR UPDATE TO authenticated
USING ( user_id = auth.uid() OR public.is_group_admin(group_id) )
WITH CHECK ( user_id = auth.uid() OR public.is_group_admin(group_id) );

-- DELETE: Users can leave; group admins can remove members
CREATE POLICY "gm_delete" ON public.group_members FOR DELETE TO authenticated
USING ( user_id = auth.uid() OR public.is_group_admin(group_id) );
