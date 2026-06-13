-- Patch: Fix Recursive RLS Policies for Groups
-- Description: Establishes a Security Definer function to check group membership,
--              preventing infinite RLS loops that occur when policies query group_members directly.

-- -------------------------------------------------------------
-- 1. Security Definer Helper Function
-- -------------------------------------------------------------

-- Helper: Verify group membership without querying tables under active RLS contexts
CREATE OR REPLACE FUNCTION public.is_group_member(check_group_id UUID)
RETURNS BOOLEAN
LANGUAGE sql SECURITY DEFINER STABLE
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.group_members 
    WHERE group_id = check_group_id AND user_id = auth.uid()
  );
$$;

-- -------------------------------------------------------------
-- 2. Clean Up broken circular policies
-- -------------------------------------------------------------
DROP POLICY IF EXISTS "Group creators/admins can manage members" ON public.group_members;
DROP POLICY IF EXISTS "Users can view members of their groups" ON public.group_members;
DROP POLICY IF EXISTS "Users can view groups they are members of" ON public.groups;
DROP POLICY IF EXISTS "Users can view messages in their groups" ON public.group_messages;
DROP POLICY IF EXISTS "Users can insert messages in their groups" ON public.group_messages;

-- -------------------------------------------------------------
-- 3. Apply Harden Policies
-- -------------------------------------------------------------

-- public.groups policies
CREATE POLICY "Users can view groups they are members of"
  ON public.groups FOR SELECT TO authenticated
  USING ( public.is_group_member(id) );

-- public.group_members policies
CREATE POLICY "Users can view members of their groups"
  ON public.group_members FOR SELECT TO authenticated
  USING ( public.is_group_member(group_id) );

CREATE POLICY "Authenticated users can insert group_members"
  ON public.group_members FOR INSERT TO authenticated
  WITH CHECK ( auth.role() = 'authenticated' );

-- public.group_messages policies
CREATE POLICY "Users can view messages in their groups"
  ON public.group_messages FOR SELECT TO authenticated
  USING ( public.is_group_member(group_id) );

CREATE POLICY "Users can insert messages in their groups"
  ON public.group_messages FOR INSERT TO authenticated
  WITH CHECK ( public.is_group_member(group_id) AND auth.uid() = sender_id );
