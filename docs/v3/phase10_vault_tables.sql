-- Phase 10: Vault Tables & RLS Migration
-- Run this in your Supabase SQL Editor BEFORE phase10_vault_storage.sql

-- 1. Create vaults table
CREATE TABLE IF NOT EXISTS vaults (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN ('personal', 'group')),
  group_id UUID REFERENCES groups(id) ON DELETE CASCADE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 2. Create vault_files table
CREATE TABLE IF NOT EXISTS vault_files (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vault_id UUID REFERENCES vaults(id) ON DELETE CASCADE,
  file_url TEXT NOT NULL,
  size BIGINT NOT NULL,
  type TEXT NOT NULL,
  uploaded_by UUID REFERENCES profiles(id) ON DELETE CASCADE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 3. Create vault_permissions table
CREATE TABLE IF NOT EXISTS vault_permissions (
  vault_id UUID REFERENCES vaults(id) ON DELETE CASCADE,
  user_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
  access_level TEXT NOT NULL CHECK (access_level IN ('viewer', 'contributor', 'admin')),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  PRIMARY KEY (vault_id, user_id)
);

-- 4. Enable RLS
ALTER TABLE vaults ENABLE ROW LEVEL SECURITY;
ALTER TABLE vault_files ENABLE ROW LEVEL SECURITY;
ALTER TABLE vault_permissions ENABLE ROW LEVEL SECURITY;

-- 5. RLS Policies for Vaults

-- Users can see their personal vault, or group vaults they are members of
CREATE POLICY "Users can view relevant vaults"
ON vaults FOR SELECT
USING (
  owner_id = auth.uid() 
  OR 
  (type = 'group' AND is_group_member(group_id))
  OR
  EXISTS (SELECT 1 FROM vault_permissions WHERE vault_id = id AND user_id = auth.uid())
);

-- Users can create their own personal vaults
CREATE POLICY "Users can create personal vaults"
ON vaults FOR INSERT
WITH CHECK (
  owner_id = auth.uid() AND type = 'personal'
);

-- Group admins can create group vaults
CREATE POLICY "Admins can create group vaults"
ON vaults FOR INSERT
WITH CHECK (
  type = 'group' AND is_group_admin(group_id)
);

-- 6. RLS Policies for Vault Files
CREATE POLICY "Users can view files in their accessible vaults"
ON vault_files FOR SELECT
USING (
  EXISTS (
    SELECT 1 FROM vaults v WHERE v.id = vault_id AND (
      v.owner_id = auth.uid() OR
      (v.type = 'group' AND is_group_member(v.group_id)) OR
      EXISTS (SELECT 1 FROM vault_permissions vp WHERE vp.vault_id = v.id AND vp.user_id = auth.uid())
    )
  )
);

CREATE POLICY "Users can upload to vaults they have access to"
ON vault_files FOR INSERT
WITH CHECK (
  uploaded_by = auth.uid() AND
  EXISTS (
    SELECT 1 FROM vaults v WHERE v.id = vault_id AND (
      v.owner_id = auth.uid() OR
      (v.type = 'group' AND is_group_member(v.group_id)) OR
      EXISTS (SELECT 1 FROM vault_permissions vp WHERE vp.vault_id = v.id AND vp.user_id = auth.uid() AND vp.access_level IN ('contributor', 'admin'))
    )
  )
);

CREATE POLICY "Users can delete their own files or admins can delete any"
ON vault_files FOR DELETE
USING (
  uploaded_by = auth.uid() OR
  EXISTS (
    SELECT 1 FROM vaults v WHERE v.id = vault_id AND (
      v.owner_id = auth.uid() OR
      (v.type = 'group' AND is_group_admin(v.group_id)) OR
      EXISTS (SELECT 1 FROM vault_permissions vp WHERE vp.vault_id = v.id AND vp.user_id = auth.uid() AND vp.access_level = 'admin')
    )
  )
);

-- 7. RLS Policies for Vault Permissions
CREATE POLICY "Users can view permissions for accessible vaults"
ON vault_permissions FOR SELECT
USING (
  user_id = auth.uid() OR
  EXISTS (
    SELECT 1 FROM vaults v WHERE v.id = vault_id AND (
      v.owner_id = auth.uid() OR
      (v.type = 'group' AND is_group_member(v.group_id))
    )
  )
);

CREATE POLICY "Vault owners and admins can manage permissions"
ON vault_permissions FOR ALL
USING (
  EXISTS (
    SELECT 1 FROM vaults v WHERE v.id = vault_id AND (
      v.owner_id = auth.uid() OR
      (v.type = 'group' AND is_group_admin(v.group_id)) OR
      EXISTS (SELECT 1 FROM vault_permissions vp WHERE vp.vault_id = v.id AND vp.user_id = auth.uid() AND vp.access_level = 'admin')
    )
  )
);
