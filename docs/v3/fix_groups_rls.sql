-- Fix Recursive RLS Policies for Groups

-- 1. Create a Security Definer function to check membership without triggering RLS loops
CREATE OR REPLACE FUNCTION is_group_member(check_group_id UUID)
RETURNS BOOLEAN
LANGUAGE sql SECURITY DEFINER
AS $$
  SELECT EXISTS (
    SELECT 1 FROM group_members 
    WHERE group_id = check_group_id AND user_id = auth.uid()
  );
$$;

-- 2. Drop the broken recursive policies
DROP POLICY IF EXISTS "Group creators/admins can manage members" ON group_members;
DROP POLICY IF EXISTS "Users can view members of their groups" ON group_members;
DROP POLICY IF EXISTS "Users can view groups they are members of" ON groups;
DROP POLICY IF EXISTS "Users can view messages in their groups" ON group_messages;
DROP POLICY IF EXISTS "Users can insert messages in their groups" ON group_messages;

-- 3. Apply safe policies using the helper function
-- groups
CREATE POLICY "Users can view groups they are members of"
ON groups FOR SELECT
USING ( is_group_member(id) );

-- group_members
CREATE POLICY "Users can view members of their groups"
ON group_members FOR SELECT
USING ( is_group_member(group_id) );

CREATE POLICY "Authenticated users can insert group_members"
ON group_members FOR INSERT
WITH CHECK ( auth.role() = 'authenticated' );

-- group_messages
CREATE POLICY "Users can view messages in their groups"
ON group_messages FOR SELECT
USING ( is_group_member(group_id) );

CREATE POLICY "Users can insert messages in their groups"
ON group_messages FOR INSERT
WITH CHECK ( is_group_member(group_id) AND auth.uid() = sender_id );
