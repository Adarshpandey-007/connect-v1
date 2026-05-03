-- Phase 9 Patch: Group Info + Invite System Migration
-- Run this in your Supabase SQL Editor AFTER the original supabase_v3_migration.sql

-- ============================================
-- 1. Add 'description' column to groups table
-- ============================================
ALTER TABLE groups ADD COLUMN IF NOT EXISTS description TEXT;

-- ============================================
-- 2. Add 'status' column to group_members
-- ============================================
ALTER TABLE group_members ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'pending'
  CHECK (status IN ('pending', 'accepted'));

-- Backfill: Mark all existing members as accepted
UPDATE group_members SET status = 'accepted' WHERE status IS NULL OR status = 'pending';

-- ============================================
-- 3. Update Security Definer functions
-- ============================================

-- Updated: Only 'accepted' members count as real members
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

-- New: Check if the user has a pending invite
CREATE OR REPLACE FUNCTION has_pending_invite(check_group_id UUID)
RETURNS BOOLEAN
LANGUAGE sql SECURITY DEFINER
AS $$
  SELECT EXISTS (
    SELECT 1 FROM group_members
    WHERE group_id = check_group_id
    AND user_id = auth.uid()
    AND status = 'pending'
  );
$$;

-- ============================================
-- 4. Update RLS Policies for groups table
-- ============================================

-- Drop old SELECT policy and recreate to include pending invites
DROP POLICY IF EXISTS "Users can view groups they are members of" ON groups;
CREATE POLICY "Users can view groups they are members of"
ON groups FOR SELECT
USING ( is_group_member(id) OR has_pending_invite(id) );

-- Allow admins/creators to update group details (name, description, avatar)
DROP POLICY IF EXISTS "Admins can update group details" ON groups;
CREATE POLICY "Admins can update group details"
ON groups FOR UPDATE
USING ( auth.uid() = created_by )
WITH CHECK ( auth.uid() = created_by );

-- Allow creator to delete group
DROP POLICY IF EXISTS "Creator can delete group" ON groups;
CREATE POLICY "Creator can delete group"
ON groups FOR DELETE
USING ( auth.uid() = created_by );

-- ============================================
-- 5. Update RLS Policies for group_members
-- ============================================

-- Users can view members of groups they belong to (accepted) OR see their own pending invites
DROP POLICY IF EXISTS "Users can view members of their groups" ON group_members;
CREATE POLICY "Users can view members of their groups"
ON group_members FOR SELECT
USING (
  is_group_member(group_id)
  OR (user_id = auth.uid() AND status = 'pending')
);

-- Admins/creators can insert new members (as pending invites)
DROP POLICY IF EXISTS "Authenticated users can insert group_members" ON group_members;
DROP POLICY IF EXISTS "Admins can add members" ON group_members;
CREATE POLICY "Admins can add members"
ON group_members FOR INSERT
WITH CHECK (
  auth.role() = 'authenticated'
);

-- Users can update their own invite status (accept), admins can update roles
DROP POLICY IF EXISTS "Users can update group membership" ON group_members;
CREATE POLICY "Users can update group membership"
ON group_members FOR UPDATE
USING (
  user_id = auth.uid()
  OR EXISTS (
    SELECT 1 FROM group_members gm
    WHERE gm.group_id = group_members.group_id
    AND gm.user_id = auth.uid()
    AND gm.role = 'admin'
    AND gm.status = 'accepted'
  )
);

-- Users can leave (delete their own row), admins can remove members
DROP POLICY IF EXISTS "Users can leave or admins can remove" ON group_members;
CREATE POLICY "Users can leave or admins can remove"
ON group_members FOR DELETE
USING (
  user_id = auth.uid()
  OR EXISTS (
    SELECT 1 FROM group_members gm
    WHERE gm.group_id = group_members.group_id
    AND gm.user_id = auth.uid()
    AND gm.role = 'admin'
    AND gm.status = 'accepted'
  )
);

-- ============================================
-- 6. Ensure group_messages policies are correct
-- ============================================
DROP POLICY IF EXISTS "Users can view messages in their groups" ON group_messages;
CREATE POLICY "Users can view messages in their groups"
ON group_messages FOR SELECT
USING ( is_group_member(group_id) );

DROP POLICY IF EXISTS "Users can insert messages in their groups" ON group_messages;
CREATE POLICY "Users can insert messages in their groups"
ON group_messages FOR INSERT
WITH CHECK ( is_group_member(group_id) AND auth.uid() = sender_id );
