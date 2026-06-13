-- Phase 9 Patch: Group Description & Invite System Migration
-- Description: Extends group structures to support optional descriptions and pending invitation states,
--              implements membership/invite check functions, and configures corresponding RLS rules.

-- -------------------------------------------------------------
-- 1. Schema Extensions (Groups & Invites)
-- -------------------------------------------------------------

-- Add optional description metadata to groups
ALTER TABLE public.groups 
  ADD COLUMN IF NOT EXISTS description TEXT;

-- Add pending/accepted invitation status to group membership records
ALTER TABLE public.group_members 
  ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'pending' NOT NULL
  CONSTRAINT group_members_status_check CHECK (status IN ('pending', 'accepted'));

-- Backfill: Upgrade existing memberships to accepted status
UPDATE public.group_members 
SET status = 'accepted' 
WHERE status IS NULL OR status = 'pending';

-- -------------------------------------------------------------
-- 2. Security Definer Helper Functions
-- -------------------------------------------------------------

-- Helper: Verify if a user is an active (accepted) member of a group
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

-- Helper: Verify if a user has a pending invitation to join a group
CREATE OR REPLACE FUNCTION public.has_pending_invite(check_group_id UUID)
RETURNS BOOLEAN
LANGUAGE sql SECURITY DEFINER STABLE
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.group_members
    WHERE group_id = check_group_id
    AND user_id = auth.uid()
    AND status = 'pending'
  );
$$;

-- -------------------------------------------------------------
-- 3. Row Level Security Policies
-- -------------------------------------------------------------

-- Groups select: View active groups or groups where user has a pending invitation
DROP POLICY IF EXISTS "Users can view groups they are members of" ON public.groups;
CREATE POLICY "Users can view groups they are members of"
  ON public.groups FOR SELECT TO authenticated
  USING ( public.is_group_member(id) OR public.has_pending_invite(id) );

-- Groups update: Restrict updates to the group creator
DROP POLICY IF EXISTS "Admins can update group details" ON public.groups;
CREATE POLICY "Admins can update group details"
  ON public.groups FOR UPDATE TO authenticated
  USING ( auth.uid() = created_by )
  WITH CHECK ( auth.uid() = created_by );

-- Groups delete: Restrict deletion to the group creator
DROP POLICY IF EXISTS "Creator can delete group" ON public.groups;
CREATE POLICY "Creator can delete group"
  ON public.groups FOR DELETE TO authenticated
  USING ( auth.uid() = created_by );

-- Group members: View group members of accepted groups, or see own pending invitations
DROP POLICY IF EXISTS "Users can view members of their groups" ON public.group_members;
CREATE POLICY "Users can view members of their groups"
  ON public.group_members FOR SELECT TO authenticated
  USING (
    public.is_group_member(group_id)
    OR (user_id = auth.uid() AND status = 'pending')
  );

-- Group members insert: Allow invitations to be created by authenticated users
DROP POLICY IF EXISTS "Authenticated users can insert group_members" ON public.group_members;
DROP POLICY IF EXISTS "Admins can add members" ON public.group_members;
CREATE POLICY "Admins can add members"
  ON public.group_members FOR INSERT TO authenticated
  WITH CHECK ( auth.role() = 'authenticated' );

-- Group members update: Users can accept invites (status update), admins can modify roles
DROP POLICY IF EXISTS "Users can update group membership" ON public.group_members;
CREATE POLICY "Users can update group membership"
  ON public.group_members FOR UPDATE TO authenticated
  USING (
    user_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.group_members gm
      WHERE gm.group_id = group_members.group_id
      AND gm.user_id = auth.uid()
      AND gm.role = 'admin'
      AND gm.status = 'accepted'
    )
  );

-- Group members delete: Users can leave, admins can remove members
DROP POLICY IF EXISTS "Users can leave or admins can remove" ON public.group_members;
CREATE POLICY "Users can leave or admins can remove"
  ON public.group_members FOR DELETE TO authenticated
  USING (
    user_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.group_members gm
      WHERE gm.group_id = group_members.group_id
      AND gm.user_id = auth.uid()
      AND gm.role = 'admin'
      AND gm.status = 'accepted'
    )
  );

-- Group messages: Standard select and insert RLS routing via membership check
DROP POLICY IF EXISTS "Users can view messages in their groups" ON public.group_messages;
CREATE POLICY "Users can view messages in their groups"
  ON public.group_messages FOR SELECT TO authenticated
  USING ( public.is_group_member(group_id) );

DROP POLICY IF EXISTS "Users can insert messages in their groups" ON public.group_messages;
CREATE POLICY "Users can insert messages in their groups"
  ON public.group_messages FOR INSERT TO authenticated
  WITH CHECK ( public.is_group_member(group_id) AND auth.uid() = sender_id );
